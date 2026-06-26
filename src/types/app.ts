// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Filialstammdaten {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    filialname?: string;
    strasse?: string;
    hausnummer?: string;
    postleitzahl?: string;
    ort?: string;
    standort?: GeoLocation; // { lat, long, info }
    status?: LookupValue;
    filialtyp?: LookupValue;
    eroeffnungsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    monatlicher_umsatz?: number;
    ansprechpartner_vorname?: string;
    ansprechpartner_nachname?: string;
    ansprechpartner_telefon?: string;
    ansprechpartner_email?: string;
  };
}

export const APP_IDS = {
  FILIALSTAMMDATEN: '6a3e515aff2a93b73cedddea',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'filialstammdaten': {
    status: [{ key: "in_betrieb", label: "In Betrieb" }, { key: "in_umbau", label: "In Umbau" }, { key: "geschlossen", label: "Geschlossen" }],
    filialtyp: [{ key: "flagship", label: "Flagship" }, { key: "standard", label: "Standard" }, { key: "express", label: "Express" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'filialstammdaten': {
    'filialname': 'string/text',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'postleitzahl': 'string/text',
    'ort': 'string/text',
    'standort': 'geo',
    'status': 'lookup/radio',
    'filialtyp': 'lookup/radio',
    'eroeffnungsdatum': 'date/date',
    'monatlicher_umsatz': 'number',
    'ansprechpartner_vorname': 'string/text',
    'ansprechpartner_nachname': 'string/text',
    'ansprechpartner_telefon': 'string/tel',
    'ansprechpartner_email': 'string/email',
  },
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateFilialstammdaten = StripLookup<Filialstammdaten['fields']>;