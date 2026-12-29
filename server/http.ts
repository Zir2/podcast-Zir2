import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { AdminIdentity } from './auth.ts';
import { dbError } from './db.ts';

export type AppEnv = { Variables: { admin: AdminIdentity } };

export function fail(status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 502, message: string): never {
  throw new HTTPException(status, {
    res: new Response(JSON.stringify({ error: message }), {
      status,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    }),
  });
}

// ---------------------------------------------------------------------------
// Eingaben pruefen. Klein und ohne Bibliothek - es gibt nur eine Handvoll
// Endpunkte. Alles, was hier nicht durchkommt, endet als 400.
// ---------------------------------------------------------------------------

export type Body = Record<string, unknown>;

export async function readBody(c: Context): Promise<Body> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    fail(400, 'Ungueltiges JSON.');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) fail(400, 'JSON-Objekt erwartet.');
  return body as Body;
}

interface StringRule {
  min?: number;
  max: number;
}

export function requiredString(body: Body, key: string, rule: StringRule): string {
  const value = body[key];
  if (typeof value !== 'string') fail(400, `Feld "${key}" fehlt.`);
  if (value.length < (rule.min ?? 1) || value.length > rule.max) {
    fail(400, `Feld "${key}" muss ${rule.min ?? 1} bis ${rule.max} Zeichen lang sein.`);
  }
  return value;
}

export function optionalString(body: Body, key: string, rule: StringRule): string | undefined {
  if (body[key] === undefined || body[key] === null) return undefined;
  return requiredString(body, key, { min: rule.min ?? 0, max: rule.max });
}

// Kuerzt statt abzulehnen - fuer Tracking-Felder, bei denen ein ueberlanger
// Wert kein Grund ist, den ganzen Seitenaufruf zu verwerfen.
export function truncatedString(body: Body, key: string, max: number): string | null {
  const value = body[key];
  return typeof value === 'string' ? value.slice(0, max) : null;
}

export function optionalInt(body: Body, key: string, min: number, max: number): number | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(400, `Feld "${key}" muss eine ganze Zahl zwischen ${min} und ${max} sein.`);
  }
  return value;
}

export function intParam(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) fail(400, `Wert muss zwischen ${min} und ${max} liegen.`);
  return value;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuid(value: unknown, what = 'ID'): string {
  if (typeof value !== 'string' || !UUID_RE.test(value)) fail(400, `Ungueltige ${what}.`);
  return value;
}

// Nur http(s): Links werden auf der oeffentlichen Episodenseite als <a href>
// ausgegeben, ein "javascript:"-Link waere dort ausfuehrbar.
export function httpUrl(body: Body, key: string): string {
  const value = requiredString(body, key, { max: 2000 });
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(400, `Feld "${key}" ist keine gueltige URL.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') fail(400, `Feld "${key}" muss mit http(s):// beginnen.`);
  return value;
}

// ---------------------------------------------------------------------------
// Request-Infos hinter dem Proxy (Coolify/Caddy setzt X-Forwarded-*)
// ---------------------------------------------------------------------------

export function hostOf(c: Context): string {
  return (c.req.header('host') ?? '').toLowerCase().replace(/:\d+$/, '');
}

export function isHttps(c: Context): boolean {
  return c.req.header('x-forwarded-proto') === 'https' || new URL(c.req.url).protocol === 'https:';
}

// Der rechteste Eintrag stammt vom Proxy direkt vor uns; weiter links kann
// der Client beliebiges hineinschreiben.
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) return forwarded.split(',').pop()!.trim();
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

export function hasPgCode(error: unknown, code: string): boolean {
  const cause = dbError(error);
  return typeof cause === 'object' && cause !== null && (cause as { code?: string }).code === code;
}
