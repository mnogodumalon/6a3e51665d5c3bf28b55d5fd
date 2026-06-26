import { useMemo, useState } from 'react';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Filialstammdaten } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatCurrency, lookupKey } from '@/lib/formatters';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatCard, StatCardRow } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import {
  KanbanWidget,
  type KanbanCard,
  type KanbanColumn,
  type KanbanTone,
} from '@/components/widgets/KanbanWidget';
import {
  RecordOverlay,
  RecordHeader,
  RecordSection,
  RecordField,
  RecordAttachments,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { FilialstammdatenDialog } from '@/components/dialogs/FilialstammdatenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  IconAlertCircle,
  IconTool,
  IconRefresh,
  IconCheck,
  IconBuildingStore,
  IconAlertTriangle,
  IconCurrencyEuro,
  IconPlus,
  IconMapPin,
  IconPhone,
  IconMail,
  IconStar,
} from '@tabler/icons-react';

const APPGROUP_ID = '6a3e51665d5c3bf28b55d5fd';
const REPAIR_ENDPOINT = '/claude/build/repair';
const CARD_PREFIX = 'filial';

function filialIdOf(card: KanbanCard): string {
  return card.id.split(':')[1] ?? '';
}

const COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['filialstammdaten']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(status: string | undefined): KanbanTone {
  if (status === 'in_betrieb') return 'success';
  if (status === 'in_umbau') return 'warning';
  if (status === 'geschlossen') return 'default';
  return 'default';
}

export default function DashboardOverview() {
  const {
    filialstammdaten,
    setFilialstammdaten,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<{ id: string }>();

  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDefaults, setCreateDefaults] = useState<Record<string, unknown> | undefined>(undefined);
  const [editRecord, setEditRecord] = useState<Filialstammdaten | null>(null);

  // KPI calculations
  const inBetrieb = useMemo(() => filialstammdaten.filter(f => lookupKey(f.fields.status) === 'in_betrieb'), [filialstammdaten]);
  const inUmbau = useMemo(() => filialstammdaten.filter(f => lookupKey(f.fields.status) === 'in_umbau'), [filialstammdaten]);
  const sumUmsatz = useMemo(() => filialstammdaten.reduce((sum, f) => sum + (f.fields.monatlicher_umsatz ?? 0), 0), [filialstammdaten]);

  // Top-Umsatz-Filialen für das Aside
  const topUmsatz = useMemo(() =>
    [...filialstammdaten]
      .filter(f => (f.fields.monatlicher_umsatz ?? 0) > 0)
      .sort((a, b) => (b.fields.monatlicher_umsatz ?? 0) - (a.fields.monatlicher_umsatz ?? 0))
      .slice(0, 5),
    [filialstammdaten]
  );

  // Filialen nach Typ aufgeteilt
  const byTyp = useMemo(() => {
    const counts: Record<string, number> = {};
    filialstammdaten.forEach(f => {
      const typ = lookupKey(f.fields.filialtyp) ?? 'unbekannt';
      counts[typ] = (counts[typ] ?? 0) + 1;
    });
    return counts;
  }, [filialstammdaten]);

  // Kanban-Karten
  const cards = useMemo<KanbanCard[]>(() =>
    filialstammdaten.map(f => {
      const status = lookupKey(f.fields.status) ?? COLUMNS[0]?.key ?? '';
      const ort = [f.fields.ort, f.fields.postleitzahl].filter(Boolean).join(', ');
      return {
        id: `${CARD_PREFIX}:${f.record_id}`,
        column: status,
        title: f.fields.filialname ?? 'Unbenannte Filiale',
        subtitle: ort || f.fields.filialtyp?.label,
        tone: toneForStatus(status),
      };
    }),
    [filialstammdaten]
  );

  const currentOverlayRecord = overlay.top
    ? filialstammdaten.find(f => f.record_id === overlay.top!.id)
    : undefined;

  const moveCard = async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const before = filialstammdaten.find(f => f.record_id === rid);
    if (!before) return;
    const prevStatus = lookupKey(before.fields.status) ?? '';
    // Optimistisch updaten
    setFilialstammdaten(prev =>
      prev.map(f =>
        f.record_id === rid
          ? { ...f, fields: { ...f.fields, status: { key: newColumn, label: newColumn } } }
          : f
      )
    );
    undoToast(
      `${before.fields.filialname ?? 'Filiale'} → ${COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn}`,
      () => {
        setFilialstammdaten(prev =>
          prev.map(f =>
            f.record_id === rid
              ? { ...f, fields: { ...f.fields, status: { key: prevStatus, label: prevStatus } } }
              : f
          )
        );
        void LivingAppsService.updateFilialstammdatenEntry(rid, { status: prevStatus }).catch(() => fetchAll());
      }
    );
    try {
      await LivingAppsService.updateFilialstammdatenEntry(rid, { status: newColumn });
    } catch {
      await fetchAll();
    }
  };

  const handleCreate = async (fields: Filialstammdaten['fields']) => {
    await LivingAppsService.createFilialstammdatenEntry(fields);
    fetchAll();
  };

  const handleEdit = async (fields: Filialstammdaten['fields']) => {
    if (!editRecord) return;
    await LivingAppsService.updateFilialstammdatenEntry(editRecord.record_id, fields);
    fetchAll();
  };

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // Context-Zeile mit echten Daten
  const contextLine = filialstammdaten.length === 0
    ? 'Noch keine Filialen erfasst — lege jetzt die erste an.'
    : inUmbau.length > 0
      ? `${namen(inUmbau.map(f => f.fields.filialname ?? ''))} im Umbau — ${inBetrieb.length} Filialen aktiv.`
      : `${inBetrieb.length} Filialen aktiv, ${sumUmsatz > 0 ? formatCurrency(sumUmsatz) + ' monatlicher Umsatz' : 'Umsätze noch nicht erfasst'}.`;

  const umbauFilialen = inUmbau;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <Button onClick={() => { setCreateDefaults(undefined); setCreateOpen(true); }} className="shrink-0">
          <IconPlus size={16} className="mr-1.5 shrink-0" />
          Neue Filiale
        </Button>
      </div>

      <DashboardGrid
        hero={umbauFilialen.length > 0 ? (
          <HeroBanner
            icon={<IconAlertTriangle size={18} />}
            tone="warning"
            action={{
              label: 'Als wiedereröffnet markieren',
              onClick: () => {
                const first = umbauFilialen[0];
                if (!first) return;
                const prevStatus = lookupKey(first.fields.status) ?? '';
                setFilialstammdaten(prev =>
                  prev.map(f =>
                    f.record_id === first.record_id
                      ? { ...f, fields: { ...f.fields, status: { key: 'in_betrieb', label: 'In Betrieb' } } }
                      : f
                  )
                );
                undoToast(
                  `${first.fields.filialname ?? 'Filiale'} wieder in Betrieb`,
                  () => {
                    setFilialstammdaten(prev =>
                      prev.map(f =>
                        f.record_id === first.record_id
                          ? { ...f, fields: { ...f.fields, status: { key: prevStatus, label: prevStatus } } }
                          : f
                      )
                    );
                    void LivingAppsService.updateFilialstammdatenEntry(first.record_id, { status: prevStatus }).catch(() => fetchAll());
                  }
                );
                void LivingAppsService.updateFilialstammdatenEntry(first.record_id, { status: 'in_betrieb' }).catch(() => fetchAll());
              },
            }}
          >
            <b>{namen(umbauFilialen.map(f => f.fields.filialname ?? ''))}</b>
            {umbauFilialen.length === 1 ? ' befindet sich im Umbau' : ` befinden sich im Umbau`}
            {umbauFilialen[0]?.fields.ort ? ` in ${umbauFilialen[0].fields.ort}` : ''}.
          </HeroBanner>
        ) : undefined}

        kpis={
          <StatCardRow>
            <StatCard
              title="In Betrieb"
              value={inBetrieb.length}
              description={inBetrieb.length > 0 ? 'Filialen aktiv' : 'Noch keine aktive Filiale'}
              icon={<IconBuildingStore size={18} className="text-muted-foreground" />}
              tone={inBetrieb.length > 0 ? 'success' : 'default'}
              onClick={() => setFilterStatus(s => s === 'in_betrieb' ? null : 'in_betrieb')}
              active={filterStatus === 'in_betrieb'}
            />
            <StatCard
              title="Im Umbau"
              value={inUmbau.length}
              description={inUmbau.length > 0 ? 'Vorübergehend geschlossen' : 'Kein laufender Umbau'}
              icon={<IconAlertTriangle size={18} className="text-muted-foreground" />}
              tone={inUmbau.length > 0 ? 'warning' : 'default'}
              onClick={() => setFilterStatus(s => s === 'in_umbau' ? null : 'in_umbau')}
              active={filterStatus === 'in_umbau'}
            />
            <StatCard
              title="Umsatz / Monat"
              value={sumUmsatz > 0 ? formatCurrency(sumUmsatz) : '—'}
              description={sumUmsatz > 0 ? `Aus ${filialstammdaten.filter(f => (f.fields.monatlicher_umsatz ?? 0) > 0).length} Filialen` : 'Noch keine Umsätze erfasst'}
              icon={<IconCurrencyEuro size={18} className="text-muted-foreground" />}
              tone="default"
            />
          </StatCardRow>
        }

        aside={
          <>
            <WorkList
              title="Top-Umsatz-Filialen"
              icon={<IconStar size={14} />}
              items={topUmsatz.map(f => ({
                id: f.record_id,
                title: f.fields.filialname ?? 'Unbenannte Filiale',
                secondLine: (
                  <>
                    <span className="font-medium text-foreground">
                      {formatCurrency(f.fields.monatlicher_umsatz ?? 0)}
                    </span>
                    <span className="text-muted-foreground"> · {f.fields.ort ?? f.fields.filialtyp?.label ?? '—'}</span>
                  </>
                ),
                action: {
                  label: 'Bearbeiten',
                  onClick: () => {
                    setEditRecord(f);
                  },
                },
              }))}
              onItemClick={id => overlay.replace({ id })}
              empty={{
                text: 'Noch keine Umsätze erfasst — trage monatliche Umsätze ein.',
                action: { label: 'Neue Filiale', onClick: () => { setCreateDefaults(undefined); setCreateOpen(true); } },
              }}
            />

            <div className="rounded-[27px] bg-card p-5 shadow-lg overflow-hidden">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <IconBuildingStore size={14} />
                Filialen nach Typ
              </h2>
              {Object.keys(byTyp).length === 0 ? (
                <p className="text-sm text-muted-foreground">Noch keine Filialen erfasst.</p>
              ) : (
                <ul className="space-y-2">
                  {(LOOKUP_OPTIONS['filialstammdaten']?.['filialtyp'] ?? []).map(opt => {
                    const count = byTyp[opt.key] ?? 0;
                    if (count === 0) return null;
                    return (
                      <li key={opt.key} className="flex items-center justify-between gap-2">
                        <span className="text-sm text-foreground truncate min-w-0">{opt.label}</span>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">
                          {count}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        }

        primary={
          <KanbanWidget
            cards={filterStatus ? cards.filter(c => c.column === filterStatus) : cards}
            columns={COLUMNS}
            defaultCollapsed={['geschlossen']}
            onCardClick={card => overlay.replace({ id: filialIdOf(card) })}
            onCardMove={moveCard}
            onAddCard={column => {
              setCreateDefaults({ status: column });
              setCreateOpen(true);
            }}
          />
        }
      />

      {/* Filiale erstellen */}
      <FilialstammdatenDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreate}
        defaultValues={createDefaults}
        enablePhotoScan={AI_PHOTO_SCAN['Filialstammdaten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Filialstammdaten']}
      />

      {/* Filiale bearbeiten (aus WorkList) */}
      <FilialstammdatenDialog
        open={!!editRecord}
        onClose={() => setEditRecord(null)}
        onSubmit={handleEdit}
        defaultValues={editRecord?.fields}
        recordId={editRecord?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Filialstammdaten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Filialstammdaten']}
      />

      {/* Record-Overlay bei Klick auf Karte */}
      <RecordOverlay
        open={overlay.open}
        onClose={overlay.close}
        onEdit={() => {
          if (currentOverlayRecord) {
            setEditRecord(currentOverlayRecord);
            overlay.close();
          }
        }}
        ariaLabel="Filiale"
        footer={
          currentOverlayRecord && lookupKey(currentOverlayRecord.fields.status) === 'in_umbau' ? (
            <Button
              size="sm"
              onClick={() => {
                if (!currentOverlayRecord) return;
                const prevStatus = lookupKey(currentOverlayRecord.fields.status) ?? '';
                setFilialstammdaten(prev =>
                  prev.map(f =>
                    f.record_id === currentOverlayRecord.record_id
                      ? { ...f, fields: { ...f.fields, status: { key: 'in_betrieb', label: 'In Betrieb' } } }
                      : f
                  )
                );
                undoToast(
                  `${currentOverlayRecord.fields.filialname ?? 'Filiale'} wieder in Betrieb`,
                  () => {
                    setFilialstammdaten(prev =>
                      prev.map(f =>
                        f.record_id === currentOverlayRecord.record_id
                          ? { ...f, fields: { ...f.fields, status: { key: prevStatus, label: prevStatus } } }
                          : f
                      )
                    );
                    void LivingAppsService.updateFilialstammdatenEntry(currentOverlayRecord.record_id, { status: prevStatus }).catch(() => fetchAll());
                  }
                );
                void LivingAppsService.updateFilialstammdatenEntry(currentOverlayRecord.record_id, { status: 'in_betrieb' }).catch(() => fetchAll());
                overlay.close();
              }}
            >
              Als wiedereröffnet markieren
            </Button>
          ) : undefined
        }
      >
        {currentOverlayRecord && (
          <>
            <RecordHeader
              title={currentOverlayRecord.fields.filialname ?? 'Unbenannte Filiale'}
              subtitle={currentOverlayRecord.fields.status?.label}
            />
            <RecordSection title="Adresse" cols={2}>
              <RecordField
                label="Straße & Hausnummer"
                value={[currentOverlayRecord.fields.strasse, currentOverlayRecord.fields.hausnummer].filter(Boolean).join(' ') || undefined}
              />
              <RecordField label="PLZ / Ort" value={[currentOverlayRecord.fields.postleitzahl, currentOverlayRecord.fields.ort].filter(Boolean).join(' ') || undefined} />
            </RecordSection>
            <RecordSection title="Filialdetails" cols={2}>
              <RecordField label="Status" value={currentOverlayRecord.fields.status} format="pill" />
              <RecordField label="Filialtyp" value={currentOverlayRecord.fields.filialtyp} format="pill" />
              <RecordField label="Eröffnungsdatum" value={currentOverlayRecord.fields.eroeffnungsdatum} format="date" />
              <RecordField label="Monatlicher Umsatz" value={currentOverlayRecord.fields.monatlicher_umsatz} format="currency" />
            </RecordSection>
            <RecordSection title="Ansprechpartner">
              <RecordField
                label="Name"
                value={[currentOverlayRecord.fields.ansprechpartner_vorname, currentOverlayRecord.fields.ansprechpartner_nachname].filter(Boolean).join(' ') || undefined}
              />
              <RecordField
                label="Telefon"
                value={currentOverlayRecord.fields.ansprechpartner_telefon}
                format="text"
              >
                {currentOverlayRecord.fields.ansprechpartner_telefon ? (
                  <a
                    href={`tel:${currentOverlayRecord.fields.ansprechpartner_telefon}`}
                    className="flex items-center gap-1 text-sm text-primary hover:underline"
                    onClick={e => e.stopPropagation()}
                  >
                    <IconPhone size={14} className="shrink-0" />
                    {currentOverlayRecord.fields.ansprechpartner_telefon}
                  </a>
                ) : undefined}
              </RecordField>
              <RecordField
                label="E-Mail"
                value={currentOverlayRecord.fields.ansprechpartner_email}
              >
                {currentOverlayRecord.fields.ansprechpartner_email ? (
                  <a
                    href={`mailto:${currentOverlayRecord.fields.ansprechpartner_email}`}
                    className="flex items-center gap-1 text-sm text-primary hover:underline"
                    onClick={e => e.stopPropagation()}
                  >
                    <IconMail size={14} className="shrink-0" />
                    {currentOverlayRecord.fields.ansprechpartner_email}
                  </a>
                ) : undefined}
              </RecordField>
              {currentOverlayRecord.fields.standort && (
                <RecordField label="Standort">
                  <a
                    href={`https://maps.google.com/?q=${currentOverlayRecord.fields.standort.lat},${currentOverlayRecord.fields.standort.long}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-sm text-primary hover:underline"
                    onClick={e => e.stopPropagation()}
                  >
                    <IconMapPin size={14} className="shrink-0" />
                    {currentOverlayRecord.fields.standort.info ?? 'Auf Karte anzeigen'}
                  </a>
                </RecordField>
              )}
            </RecordSection>
            <RecordAttachments appId={APP_IDS.FILIALSTAMMDATEN} recordId={currentOverlayRecord.record_id} />
          </>
        )}
      </RecordOverlay>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const [repairing, setRepairing] = useState(false);
  const [repairStatus, setRepairStatus] = useState('');
  const [repairDone, setRepairDone] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);

  const handleRepair = async () => {
    setRepairing(true);
    setRepairStatus('Reparatur wird gestartet...');
    setRepairFailed(false);

    const errorContext = JSON.stringify({
      type: 'data_loading',
      message: error.message,
      stack: (error.stack ?? '').split('\n').slice(0, 10).join('\n'),
      url: window.location.href,
    });

    try {
      const resp = await fetch(REPAIR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ appgroup_id: APPGROUP_ID, error_context: errorContext }),
      });

      if (!resp.ok || !resp.body) {
        setRepairing(false);
        setRepairFailed(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data: ')) continue;
          const content = line.slice(6);
          if (content.startsWith('[STATUS]')) setRepairStatus(content.replace(/^\[STATUS]\s*/, ''));
          if (content.startsWith('[DONE]')) { setRepairDone(true); setRepairing(false); }
          if (content.startsWith('[ERROR]') && !content.includes('Dashboard-Links')) setRepairFailed(true);
        }
      }
    } catch {
      setRepairing(false);
      setRepairFailed(true);
    }
  };

  if (repairDone) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center">
          <IconCheck size={22} className="text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="font-semibold text-foreground mb-1">Dashboard repariert</h3>
          <p className="text-sm text-muted-foreground max-w-xs">Das Problem wurde behoben. Bitte lade die Seite neu.</p>
        </div>
        <Button size="sm" onClick={() => window.location.reload()}>
          <IconRefresh size={14} className="mr-1" />Neu laden
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          {repairing ? repairStatus : error.message}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={repairing}>Erneut versuchen</Button>
        <Button size="sm" onClick={handleRepair} disabled={repairing}>
          {repairing
            ? <span className="inline-block w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin mr-1" />
            : <IconTool size={14} className="mr-1" />}
          {repairing ? 'Reparatur läuft...' : 'Dashboard reparieren'}
        </Button>
      </div>
      {repairFailed && <p className="text-sm text-destructive">Automatische Reparatur fehlgeschlagen. Bitte kontaktiere den Support.</p>}
    </div>
  );
}
