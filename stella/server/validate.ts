import { fail, uuid, type Body } from '../../server/http.ts';

// Kleine Pruefhelfer fuer Stella. Konvention fuer PATCH: undefined = Feld nicht
// mitgeschickt (unveraendert), null = leeren.

export function text(body: Body, key: string, max: number): string | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (v === null) return '';
  if (typeof v !== 'string') fail(400, `Feld "${key}" muss Text sein.`);
  if (v.length > max) fail(400, `Feld "${key}" darf höchstens ${max} Zeichen lang sein.`);
  return v;
}

export function oneOf<T extends string>(body: Body, key: string, allowed: readonly T[], nullable = false): T | null | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') {
    if (nullable) return null;
    fail(400, `Feld "${key}" fehlt.`);
  }
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) fail(400, `Feld "${key}" hat einen ungültigen Wert.`);
  return v as T;
}

export function nullableUuid(body: Body, key: string): string | null | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  return uuid(v, key);
}

export function nullableDate(body: Body, key: string): string | null | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
    fail(400, `Feld "${key}" muss ein Datum (JJJJ-MM-TT) sein.`);
  }
  return v;
}

export function nullableTimestamp(body: Body, key: string): string | null | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || v.length > 40 || Number.isNaN(Date.parse(v))) fail(400, `Feld "${key}" muss ein Zeitpunkt sein.`);
  return new Date(v).toISOString();
}

export function httpUrlOrEmpty(body: Body, key: string): string | undefined {
  const v = text(body, key, 2000);
  if (v === undefined || v === '') return v;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    fail(400, `Feld "${key}" ist kein gültiger Link.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') fail(400, `Feld "${key}" muss mit http(s):// beginnen.`);
  return v;
}

export function bool(body: Body, key: string): boolean | undefined {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') fail(400, `Feld "${key}" muss true oder false sein.`);
  return v;
}
