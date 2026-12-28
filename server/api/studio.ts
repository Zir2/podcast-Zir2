import { createHash } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { SESSION_COOKIE, getSessionAdmin, type AdminIdentity } from '../auth.ts';
import type { Sql, Tx } from '../db.ts';
import { fail, hasPgCode, readBody, uuid, type AppEnv, type Body } from '../http.ts';
import { buildOpenRouterBody, limitError, parseOpenRouterResponse } from '../../shared/studioAiCore.ts';
import { buildMail, isNotifyEvent, recipients } from '../../shared/studioNotifyCore.ts';
import {
  buildSocialWebhookPayload,
  formatWebhookCopyText,
  parseSocialWebhookResponse,
  WEBHOOK_PLATFORM_LABELS,
  type WebhookClipInput,
  type WebhookPostInput,
  type WebhookSocialPlatform,
  type WebhookSocialStatus,
  type WebhookTopicInput,
} from '../../shared/studioSocialWebhook.ts';
import {
  buildPostizDraft,
  driveDownloadUrl,
  matchIntegration,
  parseCreatedPostId,
  parseIntegrations,
  parseUpload,
  POSTIZ_IDENTIFIERS,
  POSTIZ_NEEDS_MEDIA,
  POSTIZ_TARGET,
  type PostizIntegration,
  type PostizMedia,
} from '../../shared/studioPostiz.ts';
import {
  buildStellaAsset,
  buildStellaCampaign,
  buildStellaPost,
  captionForClip,
  matchStellaChannel,
  postRef,
  STELLA_TARGET,
  stellaError,
  stellaTodoUrl,
  topicRef,
  type StellaChannel,
  type StudioClip,
} from '../../shared/studioStella.ts';
import { signSsoTicket, ssoSecretOk } from '../../shared/stellaSso.ts';
import { parsePostizPosts, postizWindow, publishedPatch, stellaPublishedInfo, type PublishedInfo } from '../../shared/studioHandoffStatus.ts';

// ---------------------------------------------------------------------------
// Studio-API unter /api/admin/studio
//
// Ersetzt, was unter Supabase RLS, Edge Functions und Storage erledigt haben:
//   POST /db            Lesen und Schreiben der Studio-Tabellen (Whitelist unten)
//   GET  /me            Angemeldete Person und ihr Studio-Mitglied
//   GET  /month-cost    KI-Kosten im laufenden Monat (fuer das Limit)
//   POST /ai/run        KI-Auftrag ueber OpenRouter ausfuehren
//   POST /notify        E-Mail-Hinweis an das andere Mitglied (Resend)
//   POST/GET/DELETE /files/:bucket/*   Einwilligungsformulare (Tabelle studio_files)
//   GET  /handoff/config  Welche Übergabe-Ziele (Postiz, Stella) sind eingerichtet? Welche Kanäle?
//   POST /handoff/send    Social-Media-Beiträge einer Folge an ein Ziel übergeben (target)
//
// Zugang: Admin-Session (Cookie) ODER ein Studio-Schluessel
// (Authorization: Bearer ...), siehe db/migrations/0003_studio_api_tokens.sql.
// Ein Schluessel gilt nur hier, nicht fuer den Rest von /api/admin.
// ---------------------------------------------------------------------------

type Op = 'select' | 'insert' | 'update' | 'delete';
const ALL: Op[] = ['select', 'insert', 'update', 'delete'];

// Entspricht den frueheren RLS-Policies der Studio-Migrationen.
export const STUDIO_TABLES: Record<string, Op[]> = {
  // Oeffentliche Daten der Webseite, im Studio nur gelesen (Archiv, Transkripte, Links)
  episodes: ['select'],
  episode_transcriptions: ['select'],
  episode_links: ['select'],
  // Mitglieder legt der Server an (siehe memberFor), der Verlauf entsteht per Trigger
  studio_members: ['select'],
  studio_topic_history: ['select'],
  // Einwilligungs-Protokoll schreibt nur der Trigger (0006)
  studio_guest_consent_log: ['select'],
  // Eine Zeile bzw. feste Vorlagen: nur aendern
  studio_ai_settings: ['select', 'update'],
  studio_prompt_templates: ['select', 'update'],
  // Kein Loeschen: das Protokoll ist die Grundlage fuer das Kostenlimit
  studio_runs: ['select', 'insert', 'update'],
  studio_topics: ALL,
  studio_approvals: ALL,
  studio_packages: ALL,
  studio_guides: ALL,
  studio_facts: ALL,
  studio_transcript_segments: ALL,
  studio_clips: ALL,
  studio_social_posts: ALL,
  studio_stats_daily: ALL,
  studio_guests: ALL,
  studio_appearances: ALL,
};

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
const MAX_ROWS = 20_000;
const CONSENT_BUCKET = 'studio-einwilligungen';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const AI_TIMEOUT_MS = 150_000;
const SOCIAL_WEBHOOK_TIMEOUT_MS = 30_000;
const POSTIZ_TIMEOUT_MS = 60_000;
const STELLA_TIMEOUT_MS = 30_000;
const VIDEO_TIMEOUT_MS = 120_000;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export interface StudioOptions {
  fetchFn?: typeof fetch;
  env?: Record<string, string | undefined>;
}

export function hashStudioToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Session wie in requireAdmin, alternativ ein Studio-Schluessel.
export function requireStudioAccess(sql: Sql): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    let admin = await getSessionAdmin(sql, getCookie(c, SESSION_COOKIE));
    const auth = c.req.header('authorization') ?? '';
    if (!admin && auth.startsWith('Bearer ')) {
      const token = auth.slice(7).trim();
      if (token.length >= 20 && token.length <= 200) {
        const [row] = await sql<AdminIdentity[]>`
          update studio_api_tokens t set last_used_at = now()
          from admin_users a
          where t.token_hash = ${hashStudioToken(token)} and t.revoked_at is null and a.id = t.admin_id
          returning a.id, a.email
        `;
        admin = row ?? null;
      }
    }
    if (!admin) fail(401, 'Nicht angemeldet.');
    c.set('admin', admin);
    await next();
  };
}

// Spalten und Typen der erlaubten Tabellen, einmal pro Prozess gelesen.
type Columns = Map<string, string>;
function columnCache(sql: Sql) {
  let cache: Promise<Map<string, Columns>> | null = null;
  return () => {
    cache ??= (async () => {
      const rows = await sql<{ table_name: string; column_name: string; data_type: string }[]>`
        select table_name, column_name, data_type from information_schema.columns
        where table_schema = current_schema() and table_name in ${sql(Object.keys(STUDIO_TABLES))}
      `;
      const map = new Map<string, Columns>();
      for (const r of rows) {
        if (!map.has(r.table_name)) map.set(r.table_name, new Map());
        map.get(r.table_name)!.set(r.column_name, r.data_type);
      }
      return map;
    })().catch((e) => {
      cache = null;
      throw e;
    });
    return cache;
  };
}

function plainObject(value: unknown, what: string): Body {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(400, `${what}: Objekt erwartet.`);
  return value as Body;
}

export function studioApi(sql: Sql, options: StudioOptions = {}) {
  const api = new Hono<AppEnv>();
  const env = options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;
  const columns = columnCache(sql);

  api.use('*', requireStudioAccess(sql));

  // Mitglied zur angemeldeten Person; beim ersten Besuch automatisch angelegt.
  // Den Anzeigenamen aendert `npm run studio:member -- <email> <Name>`.
  async function memberFor(db: Sql | Tx, email: string): Promise<{ id: string; email: string; name: string }> {
    const [existing] = await db<{ id: string; email: string; name: string }[]>`
      select id, email, name from studio_members where lower(email) = lower(${email})
    `;
    if (existing) return existing;
    const local = email.split('@')[0] ?? 'Mitglied';
    const name = local.charAt(0).toUpperCase() + local.slice(1);
    const [created] = await db<{ id: string; email: string; name: string }[]>`
      insert into studio_members (email, name) values (${email}, ${name})
      on conflict (email) do update set email = excluded.email
      returning id, email, name
    `;
    return created;
  }

  // Alles Schreibende in einer Transaktion, damit die Trigger wissen, wer es war.
  function asUser<T>(email: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return sql.begin(async (tx) => {
      await tx`select set_config('app.user_email', ${email}, true)`;
      return fn(tx);
    }) as Promise<T>;
  }

  api.get('/me', async (c) => {
    const admin = c.get('admin');
    const member = await memberFor(sql, admin.email);
    return c.json({ email: admin.email, member });
  });

  api.get('/month-cost', async (c) => {
    const [{ cost }] = await sql<{ cost: string }[]>`select studio_month_cost_usd()::text as cost`;
    return c.json({ cost_usd: Number(cost) });
  });

  // --- Tabellen ---------------------------------------------------------------

  api.post('/db', async (c) => {
    const body = await readBody(c);
    const op = body.op;
    const table = body.table;
    if (typeof table !== 'string' || !(table in STUDIO_TABLES)) fail(403, 'Diese Tabelle ist im Studio nicht freigegeben.');
    const allowed = STUDIO_TABLES[table];
    const cols = (await columns()).get(table);
    if (!cols) throw new Error(`Tabelle ${table} fehlt in der Datenbank. Erst migrieren.`);

    const col = (name: unknown): string => {
      if (typeof name !== 'string' || !IDENT.test(name) || !cols.has(name)) fail(400, `Unbekannte Spalte "${String(name)}".`);
      return name;
    };
    const value = (name: string, v: unknown) => {
      if (v === undefined) return null;
      if (v !== null && cols.get(name) === 'jsonb') return sql.json(v as Parameters<typeof sql.json>[0]);
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) fail(400, `Spalte "${name}": Objekt nicht erlaubt.`);
      return v;
    };
    const rowOf = (raw: unknown): Record<string, unknown> => {
      const obj = plainObject(raw, 'Zeile');
      const row: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) row[col(k)] = value(k, v);
      }
      if (Object.keys(row).length === 0) fail(400, 'Leere Zeile.');
      return row;
    };
    const eqOf = (raw: unknown): Record<string, unknown> => {
      if (raw === undefined || raw === null) return {};
      const obj = plainObject(raw, 'Filter');
      const eq: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) fail(400, `Filter "${k}": ungueltiger Wert.`);
        eq[col(k)] = v;
      }
      return eq;
    };
    const need = (o: Op) => {
      if (!allowed.includes(o)) fail(403, `${table}: "${o}" ist nicht erlaubt.`);
    };
    const where = (db: Sql | Tx, eq: Record<string, unknown>) => {
      const parts = Object.entries(eq).map(([k, v]) => (v === null ? db`${db(k)} is null` : db`${db(k)} = ${v as string}`));
      if (parts.length === 0) return db``;
      return db`where ${parts.reduce((a, b) => db`${a} and ${b}`)}`;
    };

    const admin = c.get('admin');
    // numeric und bigint liefert Postgres als Text; Supabase gab Zahlen zurueck,
    // und das Studio rechnet damit (Kosten, Limit).
    const numericCols = [...cols].filter(([, t]) => t === 'numeric' || t === 'bigint').map(([k]) => k);
    const norm = <T>(rows: T): T => {
      if (numericCols.length === 0) return rows;
      for (const r of rows as unknown as Record<string, unknown>[]) {
        for (const k of numericCols) if (r[k] !== null && r[k] !== undefined) r[k] = Number(r[k]);
      }
      return rows;
    };

    // Freigaben: jede Person nur die eigene Spalte (vorher RLS)
    const ownApproval = async (db: Sql | Tx, eq: Record<string, unknown>, rows: Record<string, unknown>[]) => {
      if (table !== 'studio_approvals') return;
      const me = await memberFor(db, admin.email);
      if (eq.member_id !== undefined && eq.member_id !== me.id) fail(403, 'Nur die eigene Freigabe darf geaendert werden.');
      eq.member_id = me.id;
      for (const r of rows) {
        if (r.member_id !== undefined && r.member_id !== me.id) fail(403, 'Nur die eigene Freigabe darf gesetzt werden.');
        r.member_id = me.id;
      }
    };

    try {
      switch (op) {
        case 'select': {
          need('select');
          const eq = eqOf(body.eq);
          const order = body.order === undefined ? null : col(body.order);
          const limit = typeof body.limit === 'number' && Number.isInteger(body.limit) && body.limit > 0
            ? Math.min(body.limit, MAX_ROWS) : MAX_ROWS;
          const dir = body.ascending === false ? sql`desc` : sql`asc`;
          const rows = await sql`
            select * from ${sql(table)} ${where(sql, eq)}
            ${order ? sql`order by ${sql(order)} ${dir}` : sql``}
            limit ${limit}
          `;
          return c.json(norm(rows));
        }
        case 'insert': {
          need('insert');
          const many = Array.isArray(body.rows);
          const rows = (many ? (body.rows as unknown[]) : [body.row]).map(rowOf);
          if (rows.length > MAX_ROWS) fail(413, 'Zu viele Zeilen auf einmal.');
          const result = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, {}, rows);
            const out: unknown[] = [];
            // Zeilen mit gleichen Spalten zusammen einfuegen; fehlende Spalten
            // bekommen so ihren Standardwert statt NULL.
            for (const group of groupByColumns(rows)) {
              const keys = Object.keys(group[0]);
              for (let i = 0; i < group.length; i += 500) {
                out.push(...(await tx`insert into ${tx(table)} ${tx(group.slice(i, i + 500), keys)} returning *`));
              }
            }
            return out;
          });
          return c.json(many ? { count: result.length } : norm(result)[0]);
        }
        case 'upsert': {
          need('insert');
          need('update');
          const many = Array.isArray(body.rows);
          const rows = (many ? (body.rows as unknown[]) : [body.row]).map(rowOf);
          if (rows.length > MAX_ROWS) fail(413, 'Zu viele Zeilen auf einmal.');
          if (typeof body.onConflict !== 'string') fail(400, 'onConflict fehlt.');
          const conflict = body.onConflict.split(',').map((s) => col(s.trim()));
          const result = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, {}, rows);
            const out: unknown[] = [];
            for (const group of groupByColumns(rows)) {
              const keys = Object.keys(group[0]);
              for (const k of conflict) if (!keys.includes(k)) fail(400, `onConflict-Spalte "${k}" fehlt in der Zeile.`);
              const rest = keys.filter((k) => !conflict.includes(k));
              const set = (rest.length > 0 ? rest : conflict.slice(0, 1))
                .map((k) => tx`${tx(k)} = excluded.${tx(k)}`)
                .reduce((a, b) => tx`${a}, ${b}`);
              for (let i = 0; i < group.length; i += 500) {
                out.push(...(await tx`
                  insert into ${tx(table)} ${tx(group.slice(i, i + 500), keys)}
                  on conflict (${tx(conflict)}) do update set ${set}
                  returning *
                `));
              }
            }
            return out;
          });
          return c.json(many ? { count: result.length } : norm(result)[0]);
        }
        case 'update': {
          need('update');
          const eq = eqOf(body.eq);
          if (Object.keys(eq).length === 0) fail(400, 'Aendern ohne Filter ist nicht erlaubt.');
          const patch = rowOf(body.patch);
          const rows = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, eq, [patch]);
            return tx`update ${tx(table)} set ${tx(patch, Object.keys(patch))} ${where(tx, eq)} returning *`;
          });
          if (rows.length === 0) fail(404, 'Eintrag nicht gefunden.');
          return c.json(norm(rows)[0]);
        }
        case 'delete': {
          need('delete');
          const eq = eqOf(body.eq);
          if (Object.keys(eq).length === 0) fail(400, 'Loeschen ohne Filter ist nicht erlaubt.');
          const rows = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, eq, []);
            if (table === 'studio_guests') {
              // Einwilligungsformulare des Gasts mit loeschen (kein Fremdschluessel, siehe 0004)
              await tx`delete from studio_files where guest_id in (select id from studio_guests ${where(tx, eq)})`;
            }
            return tx`delete from ${tx(table)} ${where(tx, eq)} returning 1`;
          });
          return c.json({ deleted: rows.length });
        }
        default:
          fail(400, 'Unbekannte Operation.');
      }
    } catch (error) {
      // Pruefungen der Datenbank als verstaendliche 400er statt 500
      if (hasPgCode(error, '23505')) fail(409, 'Eintrag existiert schon.');
      if (hasPgCode(error, '23503')) fail(400, 'Verweis auf einen Eintrag, den es nicht gibt.');
      if (hasPgCode(error, '23514') || hasPgCode(error, '23502')) {
        fail(400, `Ungueltige Eingabe: ${(error as { constraint_name?: string; column_name?: string }).constraint_name ?? (error as { column_name?: string }).column_name ?? 'Pruefung'}`);
      }
      if (hasPgCode(error, '22P02') || hasPgCode(error, '22007') || hasPgCode(error, '22008') || hasPgCode(error, '22003')) {
        fail(400, 'Ungueltiger Wert.');
      }
      if (hasPgCode(error, '42P10')) fail(400, 'onConflict passt zu keinem eindeutigen Schluessel.');
      throw error;
    }
  });

  // --- KI-Auftrag (vorher Edge Function studio-ai) ---------------------------

  api.post('/ai/run', async (c) => {
    const runId = uuid((await readBody(c)).run_id, 'Auftrags-ID');
    const apiKey = env.OPENROUTER_API_KEY;
    const email = c.get('admin').email;

    const [run] = await sql<{ id: string; mode: string; status: string; system_prompt: string | null; prompt: string }[]>`
      select id, mode, status, system_prompt, prompt from studio_runs where id = ${runId}
    `;
    if (!run) fail(404, 'Auftrag nicht gefunden.');
    if (run.mode !== 'server' || run.status !== 'offen') fail(409, 'Auftrag ist nicht offen.');

    const setRun = (patch: Record<string, unknown>) =>
      asUser(email, (tx) => tx`update studio_runs set ${tx(patch, Object.keys(patch))} where id = ${runId}`);
    const failRun = async (status: 400 | 409 | 429, message: string) => {
      await setRun({ status: 'fehler', error: message, finished_at: new Date().toISOString() });
      // 429 steht hier fuer "Limit erreicht" (Hono-fail kennt kein 402)
      fail(status, message);
    };

    if (!apiKey) {
      return failRun(400, 'OPENROUTER_API_KEY ist auf dem Server nicht gesetzt. Lokal in .env eintragen, in Coolify als Umgebungsvariable. Oder „kopieren und einfügen“ nutzen.');
    }

    const [settings] = await sql<{ model: string; monthly_limit_usd: string; web_search: boolean }[]>`
      select model, monthly_limit_usd::text, web_search from studio_ai_settings where id = 1
    `;
    if (!settings) return failRun(400, 'KI-Einstellungen fehlen.');
    if (!settings.model?.trim()) return failRun(400, 'Kein Modell gewaehlt (Studio > Einstellungen).');
    const [{ cost }] = await sql<{ cost: string }[]>`select studio_month_cost_usd()::text as cost`;
    const limitMsg = limitError(Number(cost), Number(settings.monthly_limit_usd));
    if (limitMsg) return failRun(429, limitMsg);

    // Atomar von "offen" auf "laeuft", damit ein Doppelklick nicht zweimal bezahlt
    const started = await asUser(email, (tx) => tx`
      update studio_runs set status = 'laeuft', model = ${settings.model}, web_search = ${settings.web_search}
      where id = ${runId} and status = 'offen' returning id
    `);
    if (started.length === 0) fail(409, 'Auftrag laeuft schon.');

    try {
      const res = await fetchFn('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': env.STUDIO_SITE_URL ?? 'https://www.zukunft-ist-relativ.de',
          'X-Title': 'Zukunft ist relativ Studio',
        },
        body: JSON.stringify(
          buildOpenRouterBody({
            model: settings.model,
            systemPrompt: run.system_prompt ?? '',
            prompt: run.prompt,
            webSearch: !!settings.web_search,
          })
        ),
      });
      const json = (await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }))) as Record<string, unknown>;
      if (!res.ok && !json.error) json.error = { message: `HTTP ${res.status}` };
      const result = parseOpenRouterResponse(json);
      await asUser(email, (tx) => tx`
        update studio_runs set
          status = 'fertig', result = ${result.text}, citations = ${tx.json(result.citations as unknown as Parameters<typeof tx.json>[0])},
          cost_usd = ${result.costUsd}, tokens_in = ${result.tokensIn}, tokens_out = ${result.tokensOut},
          finished_at = now(), error = null
        where id = ${runId}
      `);
      return c.json({ ok: true, cost_usd: result.costUsd });
    } catch (e) {
      const msg = e instanceof Error ? (e.name === 'TimeoutError' ? 'Zeitueberschreitung bei OpenRouter' : e.message) : 'Unbekannter Fehler';
      await setRun({ status: 'fehler', error: msg.slice(0, 2000), finished_at: new Date().toISOString() });
      return c.json({ error: msg }, 502);
    }
  });

  // --- E-Mail-Hinweis (vorher Edge Function studio-notify) -------------------

  api.post('/notify', async (c) => {
    const body = await readBody(c);
    const event = body.event;
    if (!isNotifyEvent(event)) fail(400, 'event fehlt.');
    const topicId = uuid(body.topic_id, 'Themen-ID');

    const [settings] = await sql<{ notify_email: boolean }[]>`select notify_email from studio_ai_settings where id = 1`;
    if (!settings?.notify_email) return c.json({ skipped: 'E-Mail-Hinweise sind aus' });
    const apiKey = env.RESEND_API_KEY;
    const from = env.STUDIO_MAIL_FROM;
    if (!apiKey || !from) return c.json({ skipped: 'RESEND_API_KEY oder STUDIO_MAIL_FROM fehlt' });

    const email = c.get('admin').email;
    const [topic] = await sql<{ id: string; title: string }[]>`select id, title from studio_topics where id = ${topicId}`;
    if (!topic) fail(404, 'Thema nicht gefunden.');
    const members = await sql<{ id: string; email: string; name: string }[]>`select id, email, name from studio_members`;
    const sender = members.find((m) => m.email.toLowerCase() === email.toLowerCase());
    if (!sender) fail(403, 'Nur Studio-Mitglieder.');

    let color: string | null = null;
    let comment: string | null = null;
    if (event === 'freigabe') {
      const [a] = await sql<{ color: string; comment: string | null }[]>`
        select color, comment from studio_approvals where topic_id = ${topicId} and member_id = ${sender.id}
      `;
      color = a?.color ?? null;
      comment = a?.comment ?? null;
    }
    const mail = buildMail({ event, topicTitle: topic.title, topicId, senderName: sender.name, color, comment, siteUrl: env.STUDIO_SITE_URL });
    if (!mail) return c.json({ skipped: 'Kein Anlass' });
    const to = recipients(members, email).map((m) => m.email);
    if (to.length === 0) return c.json({ skipped: 'Kein Empfaenger' });

    const res = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) return c.json({ error: `Versand fehlgeschlagen (${res.status})` }, 502);
    return c.json({ sent: to.length });
  });

  // --- Offene Social-Media-Schnittstelle (n8n / Postiz auf Coolify) ----------

  api.get('/social/config', (c) => {
    return c.json({ configured: Boolean(env.STUDIO_SOCIAL_WEBHOOK_URL?.trim()) });
  });

  api.post('/social/publish', async (c) => {
    const body = await readBody(c);
    const topicId = uuid(body.topic_id, 'Themen-ID');
    let postIds: string[] | null = null;
    if (body.post_ids !== undefined) {
      if (!Array.isArray(body.post_ids) || body.post_ids.length === 0) {
        fail(400, 'post_ids: nichtleere Liste erwartet.');
      }
      postIds = body.post_ids.map((id) => uuid(id, 'Beitrags-ID'));
    }
    const markPlanned = body.mark_planned !== false;

    const webhookUrl = env.STUDIO_SOCIAL_WEBHOOK_URL?.trim() ?? '';
    if (!webhookUrl) {
      fail(
        400,
        'STUDIO_SOCIAL_WEBHOOK_URL ist auf dem Server nicht gesetzt. Lokal in .env eintragen, in Coolify als Umgebungsvariable (z. B. n8n-Webhook oder Postiz-Adapter).'
      );
    }
    if (!/^https?:\/\//i.test(webhookUrl)) {
      fail(400, 'STUDIO_SOCIAL_WEBHOOK_URL muss mit http:// oder https:// beginnen.');
    }

    const [topic] = await sql<WebhookTopicInput[]>`
      select id, episode_number, title, publish_date from studio_topics where id = ${topicId}
    `;
    if (!topic) fail(404, 'Thema nicht gefunden.');

    const blockedGuests = await sql<{ id: string }[]>`
      select id from studio_guests where topic_id = ${topicId} and consent_status <> 'erteilt' limit 1
    `;
    if (blockedGuests.length > 0) {
      fail(409, 'Gesperrt: Einwilligung des Gasts fehlt oder wurde widerrufen.');
    }

    const posts = postIds
      ? await sql<WebhookPostInput[]>`
          select id, clip_id, platform, status, scheduled_date, hook, body, hashtags
          from studio_social_posts
          where topic_id = ${topicId} and id in ${sql(postIds)}
          order by scheduled_date asc nulls last, platform asc
        `
      : await sql<WebhookPostInput[]>`
          select id, clip_id, platform, status, scheduled_date, hook, body, hashtags
          from studio_social_posts
          where topic_id = ${topicId} and status <> 'veroeffentlicht'
          order by scheduled_date asc nulls last, platform asc
        `;
    if (posts.length === 0) {
      fail(400, 'Keine offenen oder geplanten Beiträge zum Senden vorhanden.');
    }

    const clips = await sql<WebhookClipInput[]>`
      select id, headline, start_ms, end_ms, quote, video_url
      from studio_clips
      where topic_id = ${topicId}
    `;

    const email = c.get('admin').email;
    const payload = buildSocialWebhookPayload({
      topic,
      posts,
      clips,
      sentBy: email,
      siteUrl: env.STUDIO_SITE_URL,
    });

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const secret = env.STUDIO_SOCIAL_WEBHOOK_SECRET?.trim();
    if (secret) {
      headers.Authorization = `Bearer ${secret}`;
      headers['X-Studio-Secret'] = secret;
    }

    let rawJson: unknown = null;
    try {
      const res = await fetchFn(webhookUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(SOCIAL_WEBHOOK_TIMEOUT_MS),
        headers,
        body: JSON.stringify(payload),
      });
      rawJson = await res.json().catch(() => null);
      if (!res.ok) {
        const detail =
          rawJson && typeof rawJson === 'object' && 'error' in rawJson && typeof (rawJson as { error: unknown }).error === 'string'
            ? `: ${(rawJson as { error: string }).error}`
            : '';
        return c.json({ error: `Webhook antwortete mit HTTP ${res.status}${detail}` }, 502);
      }
    } catch (e) {
      const msg = e instanceof Error
        ? (e.name === 'TimeoutError' ? 'Zeitueberschreitung beim Webhook' : e.message)
        : 'Webhook nicht erreichbar';
      return c.json({ error: msg }, 502);
    }

    const returnedUpdates = new Map(
      parseSocialWebhookResponse(rawJson, new Set(posts.map((p) => p.id))).map((u) => [u.post_id, u])
    );

    let updated = 0;
    await asUser(email, async (tx) => {
      for (const p of posts) {
        const ret = returnedUpdates.get(p.id);
        const nextStatus: WebhookSocialStatus | undefined =
          ret?.status ?? (markPlanned && p.status === 'entwurf' ? 'geplant' : undefined);
        const nextUrl = ret?.published_url;
        if (!nextStatus && !nextUrl) continue;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (nextStatus) patch.status = nextStatus;
        if (nextUrl) patch.published_url = nextUrl;
        await tx`update studio_social_posts set ${tx(patch, Object.keys(patch))} where id = ${p.id}`;
        updated++;
      }
    });

    return c.json({ ok: true, sent: posts.length, updated });
  });

  // --- Übergabe an ein Veröffentlichungs-Werkzeug (heute: Postiz) -------------
  // Das Studio funktioniert ohne Übergabe-Ziel vollständig; dann meldet
  // /handoff/config "configured: false" und die Oberfläche blendet den Knopf aus.
  // Ein späteres anderes Ziel (z. B. Stella) käme hier dazu; Oberfläche und
  // Spalten (handoff_*) bleiben gleich. Siehe specs/studio-postiz/.

  const postizConfig = () => {
    const url = env.POSTIZ_URL?.trim().replace(/\/+$/, '') ?? '';
    const key = env.POSTIZ_API_KEY?.trim() ?? '';
    if (!url || !key || !/^https?:\/\//i.test(url)) return null;
    const apiUrl = (env.POSTIZ_API_URL?.trim() || `${url}/api/public/v1`).replace(/\/+$/, '');
    return { url, apiUrl, key };
  };

  type PostizCfg = NonNullable<ReturnType<typeof postizConfig>>;

  async function postizCall(cfg: PostizCfg, path: string, init: RequestInit = {}): Promise<{ status: number; json: unknown }> {
    const res = await fetchFn(`${cfg.apiUrl}${path}`, {
      ...init,
      signal: AbortSignal.timeout(POSTIZ_TIMEOUT_MS),
      headers: { Authorization: cfg.key, ...(init.headers as Record<string, string> | undefined) },
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json };
  }

  const postizError = (json: unknown) => {
    if (json && typeof json === 'object' && !Array.isArray(json)) {
      const m = (json as Record<string, unknown>).message ?? (json as Record<string, unknown>).error;
      if (typeof m === 'string') return m.slice(0, 200);
      if (Array.isArray(m)) return m.filter((x) => typeof x === 'string').join('; ').slice(0, 200);
    }
    return typeof json === 'string' ? json.slice(0, 200) : '';
  };

  async function loadPostizIntegrations(cfg: PostizCfg): Promise<PostizIntegration[]> {
    let r: { status: number; json: unknown };
    try {
      r = await postizCall(cfg, '/integrations');
    } catch (e) {
      fail(502, `Postiz nicht erreichbar (${e instanceof Error ? e.message : 'unbekannter Fehler'}).`);
    }
    if (r.status === 401 || r.status === 403) fail(502, 'Postiz lehnt den Schlüssel ab (POSTIZ_API_KEY prüfen).');
    if (r.status === 429) fail(429, 'Postiz-Grenze für Anfragen erreicht. Bitte in einer Stunde erneut versuchen.');
    if (r.status < 200 || r.status >= 300) fail(502, `Postiz antwortete mit HTTP ${r.status}.`);
    return parseIntegrations(r.json);
  }

  // Lädt ein Video von Google Drive, aber nur, wenn wirklich eine Videodatei kommt
  // und sie nicht größer als die Grenze ist. Sonst: Hinweistext statt Datei.
  async function loadDriveVideo(shareUrl: string): Promise<{ blob: Blob; type: string } | { note: string }> {
    const direct = driveDownloadUrl(shareUrl);
    if (!direct) return { note: 'Video-Link ist kein Google-Drive-Dateilink – Video bitte in Postiz anhängen.' };
    let res: Response;
    try {
      res = await fetchFn(direct, { signal: AbortSignal.timeout(VIDEO_TIMEOUT_MS), redirect: 'follow' });
    } catch {
      return { note: 'Google Drive nicht erreichbar – Video bitte in Postiz anhängen.' };
    }
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!res.ok || !type.startsWith('video/')) {
      await res.body?.cancel().catch(() => {});
      return {
        note: 'Google Drive gibt die Datei nicht direkt heraus (Freigabe „Jeder mit dem Link“? sehr große Datei?) – Video bitte in Postiz anhängen.',
      };
    }
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > MAX_VIDEO_BYTES) {
      await res.body?.cancel().catch(() => {});
      return { note: 'Video ist größer als 100 MB – bitte in Postiz anhängen.' };
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body?.getReader();
    if (!reader) return { note: 'Video konnte nicht gelesen werden – bitte in Postiz anhängen.' };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_VIDEO_BYTES) {
        await reader.cancel().catch(() => {});
        return { note: 'Video ist größer als 100 MB – bitte in Postiz anhängen.' };
      }
      chunks.push(value);
    }
    return { blob: new Blob(chunks, { type }), type };
  }

  // --- Stella (eigener Dienst, stella/) ----------------------------------------
  // An nur mit STELLA_URL + STELLA_API_KEY (Projektschlüssel aus Stella →
  // Projekt-Einstellungen). STELLA_PROJECT_ID optional: ohne sie nimmt das Studio
  // das eine Projekt, das ein Projektschlüssel sieht.
  const stellaConfig = () => {
    const url = env.STELLA_URL?.trim().replace(/\/+$/, '') ?? '';
    const key = env.STELLA_API_KEY?.trim() ?? '';
    if (!url || !key || !/^https?:\/\//i.test(url)) return null;
    return { url, key, projectId: env.STELLA_PROJECT_ID?.trim() || null };
  };

  type StellaCfg = NonNullable<ReturnType<typeof stellaConfig>>;

  async function stellaCall(cfg: StellaCfg, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: unknown }> {
    const res = await fetchFn(`${cfg.url}/api${path}`, {
      method: init.method ?? 'GET',
      signal: AbortSignal.timeout(STELLA_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json };
  }

  // Wie stellaCall, aber Fehler werden zu einem Satz für die Oberfläche (502/429).
  async function stellaOk<T>(cfg: StellaCfg, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    let r: { status: number; json: unknown };
    try {
      r = await stellaCall(cfg, path, init);
    } catch (e) {
      fail(502, `Stella nicht erreichbar (${e instanceof Error ? e.message : 'unbekannter Fehler'}).`);
    }
    if (r.status === 401 || r.status === 403) fail(502, `Stella lehnt den Schlüssel ab (STELLA_API_KEY prüfen). ${stellaError(r.json)}`.trim());
    if (r.status < 200 || r.status >= 300) fail(502, `Stella antwortete mit HTTP ${r.status}${stellaError(r.json) ? `: ${stellaError(r.json)}` : ''}.`);
    return r.json as T;
  }

  // Satz aus fail() (steckt im Antwort-Body der HTTPException) oder aus einem normalen Fehler.
  async function errorSentence(e: unknown, fallback: string): Promise<string> {
    if (e instanceof HTTPException) {
      const body = await e.getResponse().clone().json().catch(() => null) as { error?: unknown } | null;
      if (typeof body?.error === 'string') return body.error;
    }
    return e instanceof Error && e.message ? e.message : fallback;
  }

  async function stellaProject(cfg: StellaCfg): Promise<{ id: string; name: string }> {
    if (cfg.projectId) {
      if (!/^[0-9a-f-]{36}$/i.test(cfg.projectId)) fail(502, 'STELLA_PROJECT_ID ist keine gültige ID.');
      return (await stellaOk<{ project: { id: string; name: string } }>(cfg, `/projects/${cfg.projectId}`)).project;
    }
    const list = (await stellaOk<{ projects: { id: string; name: string }[] }>(cfg, '/projects')).projects;
    if (list.length !== 1) {
      fail(502, list.length === 0
        ? 'Stella zeigt kein Projekt. Projektschlüssel in Stella anlegen (Projekt-Einstellungen).'
        : 'Der Stella-Schlüssel sieht mehrere Projekte. STELLA_PROJECT_ID setzen oder einen Projektschlüssel verwenden.');
    }
    return list[0];
  }

  const loadStellaChannels = async (cfg: StellaCfg, pid: string) =>
    (await stellaOk<{ channels: StellaChannel[] }>(cfg, `/projects/${pid}/channels`)).channels;

  async function postizTargetInfo() {
    const cfg = postizConfig();
    if (!cfg) return null;
    try {
      const integrations = await loadPostizIntegrations(cfg);
      const platforms = (Object.keys(POSTIZ_IDENTIFIERS) as WebhookSocialPlatform[]).map((platform) => {
        const hit = matchIntegration(platform, integrations);
        return { platform, connected: Boolean(hit), name: hit?.name ?? null };
      });
      return { configured: true, target: POSTIZ_TARGET, url: cfg.url, reachable: true, platforms };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Postiz nicht erreichbar.';
      return { configured: true, target: POSTIZ_TARGET, url: cfg.url, reachable: false, error: msg, platforms: [] };
    }
  }

  async function stellaTargetInfo() {
    const cfg = stellaConfig();
    if (!cfg) return null;
    try {
      const project = await stellaProject(cfg);
      const channels = await loadStellaChannels(cfg, project.id);
      // Ohne passenden Stella-Kanal wird trotzdem übergeben (Plattform als Absicht).
      const platforms = (Object.keys(POSTIZ_IDENTIFIERS) as WebhookSocialPlatform[]).map((platform) => {
        const hit = matchStellaChannel(platform, channels);
        return { platform, connected: Boolean(hit), name: hit?.name ?? null };
      });
      return { configured: true, target: STELLA_TARGET, url: cfg.url, reachable: true, project, open_url: stellaTodoUrl(cfg.url, project.id), sso: ssoSecretOk(env.STELLA_SSO_SECRET), platforms };
    } catch (e) {
      return { configured: true, target: STELLA_TARGET, url: cfg.url, reachable: false, error: await errorSentence(e, 'Stella nicht erreichbar.'), platforms: [] };
    }
  }

  // Einmal-Anmeldung in Stella: Schein für die angemeldete Person (60 s, einmal
  // nutzbar). Nur mit Sitzung - ein Studio-Schlüssel (Connector) darf das nicht.
  api.post('/stella/sso', async (c) => {
    if (c.req.header('authorization')) fail(403, 'Nur im Browser mit Anmeldung möglich.');
    const cfg = stellaConfig();
    const secret = env.STELLA_SSO_SECRET;
    if (!cfg || !ssoSecretOk(secret)) {
      fail(400, 'Die Anmeldung in Stella ist noch nicht eingerichtet: STELLA_URL und STELLA_SSO_SECRET (mindestens 32 Zeichen, auf beiden Seiten gleich) setzen.');
    }
    const body = await readBody(c);
    const ticket = signSsoTicket(secret, c.get('admin').email, typeof body.next === 'string' ? body.next : '/');
    return c.json({ url: `${cfg.url}/api/auth/sso?t=${encodeURIComponent(ticket)}` });
  });

  // Liste der eingerichteten Ziele; leer = Studio läuft ohne Übergabe.
  api.get('/handoff/config', async (c) => {
    const targets = (await Promise.all([postizTargetInfo(), stellaTargetInfo()])).filter((t) => t !== null);
    return c.json({ targets });
  });

  type StellaSendPost = WebhookPostInput & { handoff_target: string | null; handoff_ref: string | null };

  // Übergabe an Stella: Kampagne je Folge, Beitrag je Studio-Beitrag, Medium je Clip
  // mit Video-Link. Wiedergefunden wird alles über external_ref bzw. den
  // Varianten-Schlüssel - nichts wird doppelt angelegt.
  async function sendToStella(
    cfg: StellaCfg,
    topic: { id: string; title: string; episode_number: number | null; publish_date: string | null },
    posts: StellaSendPost[],
    clips: StudioClip[],
    email: string,
    resend: boolean,
  ) {
    const project = await stellaProject(cfg);
    const base = `/projects/${project.id}`;
    const channels = await loadStellaChannels(cfg, project.id);

    const found = await stellaOk<{ campaigns: { id: string }[] }>(cfg, `${base}/campaigns?external_ref=${encodeURIComponent(topicRef(topic.id))}`);
    const campaignId = found.campaigns[0]?.id
      ?? (await stellaOk<{ campaign: { id: string } }>(cfg, `${base}/campaigns`, { method: 'POST', body: buildStellaCampaign(topic) })).campaign.id;

    const clipById = new Map(clips.map((cl) => [cl.id, cl]));
    const assetFor = new Map<string, { id: string | null; note: string | null }>();
    async function ensureAsset(clipId: string | null): Promise<{ id: string | null; note: string | null }> {
      const clip = clipId ? clipById.get(clipId) : undefined;
      if (!clip || !clip.video_url?.trim()) return { id: null, note: null };
      const cached = assetFor.get(clip.id);
      if (cached) return cached;
      const body = buildStellaAsset(clip, campaignId, captionForClip(clip.id, posts));
      let out: { id: string | null; note: string | null };
      try {
        if (!('creative' in body)) {
          // Ohne Clip-Zeiten keine Variante: über den Link wiederfinden.
          const list = await stellaOk<{ assets: { id: string; url: string }[] }>(cfg, `${base}/assets?campaign_id=${campaignId}`);
          const hit = list.assets.find((a) => a.url === body.url);
          if (hit) {
            out = { id: hit.id, note: null };
            assetFor.set(clip.id, out);
            return out;
          }
        }
        const created = await stellaOk<{ asset: { id: string } }>(cfg, `${base}/assets`, { method: 'POST', body });
        out = { id: created.asset.id, note: null };
      } catch (e) {
        out = { id: null, note: `Video-Link nicht in Stella übernommen (${await errorSentence(e, 'Fehler')}).` };
      }
      assetFor.set(clip.id, out);
      return out;
    }

    type Result = { post_id: string; platform: string; result: 'angelegt' | 'uebersprungen' | 'fehler'; note: string | null };
    const results: Result[] = [];
    let stop: string | null = null;

    for (const p of posts) {
      const label = WEBHOOK_PLATFORM_LABELS[p.platform] ?? p.platform;
      if (stop) {
        results.push({ post_id: p.id, platform: p.platform, result: 'fehler', note: stop });
        continue;
      }
      if (p.handoff_ref && p.handoff_target === STELLA_TARGET && !resend) {
        results.push({ post_id: p.id, platform: p.platform, result: 'uebersprungen', note: 'Schon an Stella übergeben.' });
        continue;
      }
      const channel = matchStellaChannel(p.platform, channels);
      const stellaPost = buildStellaPost({ post: p, campaignId, channel });
      let postId: string;
      try {
        const existing = await stellaOk<{ posts: { id: string; status: string }[] }>(cfg, `${base}/posts?external_ref=${encodeURIComponent(postRef(p.id))}`);
        if (existing.posts[0]) {
          // external_ref ist beim Anlegen gesetzt und bleibt; beim Ändern nicht mitschicken.
          // Was in Stella schon auf „Veröffentlicht“ steht, setzt das Studio nicht zurück.
          const { external_ref: _ref, status, ...rest } = stellaPost;
          void _ref;
          const patch = existing.posts[0].status === 'published' ? rest : { ...rest, status };
          postId = (await stellaOk<{ post: { id: string } }>(cfg, `${base}/posts/${existing.posts[0].id}`, { method: 'PATCH', body: patch })).post.id;
        } else {
          postId = (await stellaOk<{ post: { id: string } }>(cfg, `${base}/posts`, { method: 'POST', body: stellaPost })).post.id;
        }
      } catch (e) {
        const msg = await errorSentence(e, 'Stella nicht erreichbar.');
        if (/Schlüssel|nicht erreichbar/.test(msg)) stop = msg;
        results.push({ post_id: p.id, platform: p.platform, result: 'fehler', note: msg });
        continue;
      }

      const notes: string[] = [];
      if (!channel) notes.push(`In Stella gibt es noch keinen ${label}-Kanal – Plattform als Absicht eingetragen.`);
      const asset = await ensureAsset(p.clip_id);
      if (asset.note) notes.push(asset.note);
      if (asset.id) {
        const r = await stellaCall(cfg, `${base}/posts/${postId}/assets`, { method: 'POST', body: { asset_id: asset.id } }).catch(() => null);
        // 409 = hängt schon dran (erneute Übergabe) - kein Fehler.
        if (!r || (r.status >= 300 && r.status !== 409)) notes.push('Video konnte nicht an den Stella-Beitrag gehängt werden.');
      }
      const note = notes.length ? notes.join(' ') : null;
      await asUser(email, async (tx) => {
        await tx`
          update studio_social_posts set
            handoff_target = ${STELLA_TARGET},
            handoff_ref = ${postId},
            handoff_at = now(),
            handoff_note = ${note},
            updated_at = now()
          where id = ${p.id}
        `;
      });
      results.push({ post_id: p.id, platform: p.platform, result: 'angelegt', note });
    }

    return {
      ok: true,
      target: STELLA_TARGET,
      open_url: stellaTodoUrl(cfg.url, project.id, topic.id),
      created: results.filter((r) => r.result === 'angelegt').length,
      stopped: stop,
      results,
    };
  }

  // Rückmeldung „gepostet“: fragt bei Postiz und Stella nach, welche übergebenen
  // Beiträge einer Folge erschienen sind, und setzt sie im Studio auf
  // „veröffentlicht“ (mit Link, wenn bekannt). Setzt nie zurück und
  // überschreibt keinen von Hand eingetragenen Link.
  api.post('/handoff/sync', async (c) => {
    const body = await readBody(c);
    const topicId = uuid(body.topic_id, 'Themen-ID');
    const email = c.get('admin').email;
    const posts = await sql<{ id: string; status: string; published_url: string | null; handoff_target: string; handoff_ref: string; handoff_at: string | null }[]>`
      select id, status, published_url, handoff_target, handoff_ref, handoff_at
      from studio_social_posts
      where topic_id = ${topicId} and handoff_target is not null and coalesce(handoff_ref, '') <> ''
        -- Schon fertige Beiträge (veröffentlicht mit Link) nicht erneut abfragen: schont die Postiz-Grenze.
        and (status <> 'veroeffentlicht' or coalesce(published_url, '') = '')
    `;
    const infos = new Map<string, PublishedInfo>();
    const problems: string[] = [];

    const postizPosts = posts.filter((p) => p.handoff_target === POSTIZ_TARGET);
    const pCfg = postizConfig();
    if (postizPosts.length && pCfg) {
      try {
        const w = postizWindow(postizPosts.map((p) => p.handoff_at ?? ''));
        const r = await postizCall(pCfg, `/posts?startDate=${encodeURIComponent(w.startDate)}&endDate=${encodeURIComponent(w.endDate)}`);
        if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
        const found = parsePostizPosts(r.json);
        for (const p of postizPosts) {
          const info = found.get(p.handoff_ref);
          if (info) infos.set(p.id, info);
        }
      } catch (e) {
        problems.push(`Postiz: ${e instanceof Error ? e.message : 'nicht erreichbar'}.`);
      }
    }

    const stellaPosts = posts.filter((p) => p.handoff_target === STELLA_TARGET);
    const sCfg = stellaConfig();
    if (stellaPosts.length && sCfg) {
      try {
        const project = await stellaProject(sCfg);
        for (const p of stellaPosts) {
          const base = `/projects/${project.id}/posts/${encodeURIComponent(p.handoff_ref)}`;
          const r = await stellaCall(sCfg, `${base}/publications`);
          if (r.status === 404) continue; // in Stella gelöscht
          if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
          const pubs = ((r.json as { publications?: { published_at?: unknown; url?: unknown }[] } | null)?.publications) ?? [];
          let status: string | null = null;
          if (pubs.length === 0) {
            const one = await stellaCall(sCfg, base);
            status = ((one.json as { post?: { status?: string } } | null)?.post?.status) ?? null;
          }
          infos.set(p.id, stellaPublishedInfo(pubs, status));
        }
      } catch (e) {
        problems.push(`Stella: ${await errorSentence(e, 'nicht erreichbar')}`);
      }
    }

    const results: { post_id: string; target: string; published: boolean; url: string | null; error: string | null; updated: boolean }[] = [];
    for (const p of posts) {
      const info = infos.get(p.id);
      if (!info) continue;
      const patch = publishedPatch(p, info);
      if (patch) {
        await asUser(email, async (tx) => {
          await tx`
            update studio_social_posts set status = ${patch.status}, published_url = ${patch.published_url}, updated_at = now()
            where id = ${p.id}
          `;
        });
      } else if (info.error && p.status !== 'veroeffentlicht') {
        await asUser(email, async (tx) => {
          await tx`update studio_social_posts set handoff_note = ${`Postiz meldet: ${info.error}`}, updated_at = now() where id = ${p.id}`;
        });
      }
      results.push({ post_id: p.id, target: p.handoff_target, published: info.published, url: info.url, error: info.error, updated: !!patch });
    }
    return c.json({ checked: posts.length, updated: results.filter((r) => r.updated).length, problems, results });
  });

  api.post('/handoff/send', async (c) => {
    const body = await readBody(c);
    const topicId = uuid(body.topic_id, 'Themen-ID');
    let postIds: string[] | null = null;
    if (body.post_ids !== undefined) {
      if (!Array.isArray(body.post_ids) || body.post_ids.length === 0) fail(400, 'post_ids: nichtleere Liste erwartet.');
      postIds = body.post_ids.map((id) => uuid(id, 'Beitrags-ID'));
    }
    const resend = body.resend === true;
    const target = body.target === undefined ? POSTIZ_TARGET : body.target;
    if (target !== POSTIZ_TARGET && target !== STELLA_TARGET) fail(400, 'Unbekanntes Übergabe-Ziel.');

    const cfg = postizConfig();
    const sCfg = stellaConfig();
    if (target === POSTIZ_TARGET && !cfg) {
      fail(400, 'Postiz ist noch nicht angebunden. POSTIZ_URL und POSTIZ_API_KEY auf dem Server setzen (lokal .env, sonst Coolify).');
    }
    if (target === STELLA_TARGET && !sCfg) {
      fail(400, 'Stella ist noch nicht angebunden. STELLA_URL und STELLA_API_KEY auf dem Server setzen (lokal .env, sonst Coolify).');
    }

    const [topic] = await sql<{ id: string; title: string; episode_number: number | null; publish_date: string | null }[]>`
      select id, title, episode_number, publish_date from studio_topics where id = ${topicId}
    `;
    if (!topic) fail(404, 'Thema nicht gefunden.');

    const blockedGuests = await sql<{ id: string }[]>`
      select id from studio_guests where topic_id = ${topicId} and consent_status <> 'erteilt' limit 1
    `;
    if (blockedGuests.length > 0) fail(409, 'Gesperrt: Einwilligung des Gasts fehlt oder wurde widerrufen.');

    type HandoffPost = WebhookPostInput & { handoff_target: string | null; handoff_ref: string | null };
    const posts = postIds
      ? await sql<HandoffPost[]>`
          select id, clip_id, platform, status, scheduled_date, hook, body, hashtags, handoff_target, handoff_ref
          from studio_social_posts
          where topic_id = ${topicId} and id in ${sql(postIds)}
          order by scheduled_date asc nulls last, platform asc
        `
      : await sql<HandoffPost[]>`
          select id, clip_id, platform, status, scheduled_date, hook, body, hashtags, handoff_target, handoff_ref
          from studio_social_posts
          where topic_id = ${topicId} and status <> 'veroeffentlicht'
          order by scheduled_date asc nulls last, platform asc
        `;
    if (posts.length === 0) fail(400, 'Keine offenen Beiträge zum Übergeben vorhanden.');

    if (target === STELLA_TARGET) {
      const clipRows = await sql<StudioClip[]>`
        select id, video_url, start_ms, end_ms, headline, hook from studio_clips where topic_id = ${topicId}
      `;
      return c.json(await sendToStella(sCfg!, topic, posts, clipRows, c.get('admin').email, resend));
    }
    if (!cfg) fail(400, 'Postiz ist noch nicht angebunden.');

    const integrations = await loadPostizIntegrations(cfg);
    const clips = new Map(
      (await sql<{ id: string; video_url: string | null }[]>`
        select id, video_url from studio_clips where topic_id = ${topicId}
      `).map((cl) => [cl.id, cl.video_url])
    );
    const email = c.get('admin').email;

    type Result = { post_id: string; platform: string; result: 'angelegt' | 'uebersprungen' | 'fehler'; note: string | null };
    const results: Result[] = [];
    const media = new Map<string, { media: PostizMedia | null; note: string | null }>();
    let stop: string | null = null;

    async function mediaFor(clipId: string | null): Promise<{ media: PostizMedia | null; note: string | null }> {
      const url = clipId ? clips.get(clipId)?.trim() : '';
      if (!clipId || !url) return { media: null, note: null };
      const cached = media.get(clipId);
      if (cached) return cached;
      let out: { media: PostizMedia | null; note: string | null };
      const loaded = await loadDriveVideo(url);
      if ('note' in loaded) {
        out = { media: null, note: loaded.note };
      } else {
        const form = new FormData();
        const ext = loaded.type === 'video/quicktime' ? 'mov' : 'mp4';
        form.append('file', loaded.blob, `clip-${clipId}.${ext}`);
        try {
          const up = await postizCall(cfg!, '/upload', { method: 'POST', body: form });
          if (up.status === 429) stop = 'Postiz-Grenze für Anfragen erreicht. Rest bitte in einer Stunde erneut senden.';
          const parsed = up.status >= 200 && up.status < 300 ? parseUpload(up.json) : null;
          out = parsed
            ? { media: parsed, note: null }
            : { media: null, note: `Video-Upload an Postiz fehlgeschlagen (HTTP ${up.status}) – bitte in Postiz anhängen.` };
        } catch {
          out = { media: null, note: 'Video-Upload an Postiz fehlgeschlagen – bitte in Postiz anhängen.' };
        }
      }
      media.set(clipId, out);
      return out;
    }

    for (const p of posts) {
      const label = WEBHOOK_PLATFORM_LABELS[p.platform] ?? p.platform;
      if (stop) {
        results.push({ post_id: p.id, platform: p.platform, result: 'fehler', note: stop });
        continue;
      }
      if (p.handoff_ref && p.handoff_target === POSTIZ_TARGET && !resend) {
        results.push({ post_id: p.id, platform: p.platform, result: 'uebersprungen', note: 'Schon an Postiz übergeben.' });
        continue;
      }
      const integration = matchIntegration(p.platform, integrations);
      if (!integration) {
        results.push({ post_id: p.id, platform: p.platform, result: 'uebersprungen', note: `${label} ist in Postiz nicht verbunden.` });
        continue;
      }

      const m = await mediaFor(p.clip_id);
      if (stop) {
        results.push({ post_id: p.id, platform: p.platform, result: 'fehler', note: stop });
        continue;
      }
      const draft = buildPostizDraft({
        integration,
        content: formatWebhookCopyText(p),
        title: p.hook?.trim() || topic.title,
        scheduledDate: p.scheduled_date,
        media: m.media,
      });

      let r: { status: number; json: unknown };
      try {
        r = await postizCall(cfg, '/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
      } catch (e) {
        results.push({
          post_id: p.id,
          platform: p.platform,
          result: 'fehler',
          note: `Postiz nicht erreichbar (${e instanceof Error ? e.message : 'unbekannter Fehler'}).`,
        });
        continue;
      }
      if (r.status === 401 || r.status === 403) {
        stop = 'Postiz lehnt den Schlüssel ab (POSTIZ_API_KEY prüfen).';
        results.push({ post_id: p.id, platform: p.platform, result: 'fehler', note: stop });
        continue;
      }
      if (r.status === 429) {
        stop = 'Postiz-Grenze für Anfragen erreicht. Rest bitte in einer Stunde erneut senden.';
        results.push({ post_id: p.id, platform: p.platform, result: 'fehler', note: stop });
        continue;
      }
      if (r.status < 200 || r.status >= 300) {
        const detail = postizError(r.json);
        const hint = !m.media && POSTIZ_NEEDS_MEDIA.has(p.platform)
          ? ` ${label} verlangt ein Video – Beitrag bitte in Postiz mit Video anlegen.`
          : '';
        results.push({
          post_id: p.id,
          platform: p.platform,
          result: 'fehler',
          note: `Postiz lehnte den Entwurf ab (HTTP ${r.status}${detail ? `: ${detail}` : ''}).${hint}`,
        });
        continue;
      }

      const ref = parseCreatedPostId(r.json) ?? '';
      const note = m.note;
      await asUser(email, async (tx) => {
        await tx`
          update studio_social_posts set
            handoff_target = ${POSTIZ_TARGET},
            handoff_ref = ${ref},
            handoff_at = now(),
            handoff_note = ${note},
            updated_at = now()
          where id = ${p.id}
        `;
      });
      results.push({ post_id: p.id, platform: p.platform, result: 'angelegt', note });
    }

    return c.json({
      ok: true,
      target: POSTIZ_TARGET,
      created: results.filter((r) => r.result === 'angelegt').length,
      stopped: stop,
      results,
    });
  });

  // --- Dateien (vorher privater Supabase-Bucket) -----------------------------
  // Liegen in der Tabelle studio_files (db/migrations/0004_studio_files.sql),
  // verknuepft mit Gast und Folge. Kein Volume noetig.

  const checkPath = (bucket: string, path: string) => {
    if (bucket !== CONSENT_BUCKET) fail(404, 'Unbekannter Speicher.');
    const parts = path.split('/');
    if (parts.length < 1 || parts.length > 2 || parts.some((p) => !/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/.test(p) || p.includes('..'))) {
      fail(400, 'Ungueltiger Dateipfad.');
    }
    return parts;
  };
  const pathParam = (c: { req: { path: string } }, bucket: string) =>
    decodeURIComponent(c.req.path.split(`/files/${bucket}/`)[1] ?? '');

  api.post('/files/:bucket/*', async (c) => {
    const bucket = c.req.param('bucket');
    const path = pathParam(c, bucket);
    const parts = checkPath(bucket, path);
    const body = await readBody(c);
    const type = body.content_type;
    if (typeof type !== 'string' || !FILE_TYPES.has(type)) fail(400, 'Bitte ein PDF, JPG oder PNG hochladen.');
    if (typeof body.data !== 'string') fail(400, 'Datei fehlt.');
    const bytes = Buffer.from(body.data, 'base64');
    if (bytes.length === 0) fail(400, 'Datei ist leer.');
    if (bytes.length > MAX_FILE_BYTES) fail(413, 'Die Datei ist groesser als 10 MB.');
    // Inhalt muss zum angegebenen Typ passen (keine umbenannten HTML-Dateien o. ae.)
    const magic: Record<string, number[]> = {
      'application/pdf': [0x25, 0x50, 0x44, 0x46],
      'image/jpeg': [0xff, 0xd8, 0xff],
      'image/png': [0x89, 0x50, 0x4e, 0x47],
    };
    if (!magic[type].every((b, i) => bytes[i] === b)) fail(400, 'Die Datei passt nicht zum Dateityp (PDF, JPG oder PNG).');

    // Pfad beginnt mit der Gast-ID (siehe src/studio/guests.ts) -> Gast und Folge zuordnen
    const guestId = /^[0-9a-f-]{36}$/i.test(parts[0]) && parts.length === 2 ? parts[0] : null;
    try {
      await asUser(c.get('admin').email, (tx) => tx`
        insert into studio_files (bucket, path, topic_id, guest_id, content_type, size_bytes, data)
        values (
          ${bucket}, ${path},
          (select topic_id from studio_guests where id = ${guestId}),
          (select id from studio_guests where id = ${guestId}),
          ${type}, ${bytes.length}, ${bytes}
        )
      `);
    } catch (e) {
      if (hasPgCode(e, '23505')) fail(409, 'Datei existiert schon.');
      throw e;
    }
    return c.json({ path }, 201);
  });

  api.get('/files/:bucket/*', async (c) => {
    const bucket = c.req.param('bucket');
    const path = pathParam(c, bucket);
    checkPath(bucket, path);
    const [file] = await sql<{ content_type: string; data: Buffer }[]>`
      select content_type, data from studio_files where bucket = ${bucket} and path = ${path}
    `;
    if (!file) fail(404, 'Datei nicht gefunden.');
    const type = FILE_TYPES.has(file.content_type) ? file.content_type : 'application/octet-stream';
    return c.body(new Uint8Array(file.data), 200, {
      'Content-Type': type,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      // Nur PDF/JPG/PNG (Typ und Inhalt beim Hochladen geprueft), dazu nosniff
      // aus app.ts. Bewusst keine CSP mit "sandbox": Damit zeigt Chrome PDFs
      // nicht mehr im Browser an.
    });
  });

  api.delete('/files/:bucket/*', async (c) => {
    const bucket = c.req.param('bucket');
    const path = pathParam(c, bucket);
    checkPath(bucket, path);
    await asUser(c.get('admin').email, (tx) => tx`delete from studio_files where bucket = ${bucket} and path = ${path}`);
    return c.json({ ok: true });
  });

  return api;
}

function groupByColumns(rows: Record<string, unknown>[]): Record<string, unknown>[][] {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const key = Object.keys(r).sort().join(',');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  return [...groups.values()];
}
