import { createHash } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { SESSION_COOKIE, getSessionAdmin, type AdminIdentity } from '../auth.ts';
import type { Sql, Tx } from '../db.ts';
import { fail, hasPgCode, readBody, uuid, type AppEnv, type Body } from '../http.ts';
import { buildOpenRouterBody, parseOpenRouterResponse } from '../../shared/studioAiCore.ts';
import { buildMail, isNotifyEvent, recipients } from '../../shared/studioNotifyCore.ts';
import {
  buildSocialWebhookPayload,
  parseSocialWebhookResponse,
  type WebhookClipInput,
  type WebhookPostInput,
  type WebhookSocialStatus,
  type WebhookTopicInput,
} from '../../shared/studioSocialWebhook.ts';
import { countRequest, DAILY_REQUEST_LIMIT, fetchFreeModels, modelCandidates, registerAiModelRoutes, requestsToday } from './studioAiModels.ts';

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

    const candidates = await modelCandidates(sql);
    if (candidates.length === 0) return failRun(400, 'Kein Modell aktiv (Studio > Einstellungen > KI).');
    const limitMsg = `Tageslimit erreicht (${DAILY_REQUEST_LIMIT} KI-Aufrufe). Morgen wieder, oder „kopieren und einfügen“ nutzen.`;
    if ((await requestsToday(sql)) >= DAILY_REQUEST_LIMIT) return failRun(429, limitMsg);

    // Atomar von "offen" auf "laeuft", damit ein Doppelklick nicht zweimal aufruft
    const started = await asUser(email, (tx) => tx`
      update studio_runs set status = 'laeuft', model = ${candidates[0]}, web_search = false
      where id = ${runId} and status = 'offen' returning id
    `);
    if (started.length === 0) fail(409, 'Auftrag laeuft schon.');

    try {
      // Preis unmittelbar vor dem Aufruf pruefen: Modelle werden ohne Vorwarnung kostenpflichtig.
      const free = new Set((await fetchFreeModels(fetchFn, apiKey)).map((m) => m.id));
      let problem = 'Kein Modell auf der Liste ist bei OpenRouter noch kostenlos. Bitte in den Einstellungen ein anderes wählen.';
      for (const model of candidates.filter((m) => free.has(m))) {
        if ((await requestsToday(sql)) >= DAILY_REQUEST_LIMIT) throw new Error(limitMsg);
        await countRequest(sql);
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
            // Websuche bleibt aus: Sie kostet auch bei kostenlosen Modellen.
            buildOpenRouterBody({ model, systemPrompt: run.system_prompt ?? '', prompt: run.prompt, webSearch: false })
          ),
        });
        // Ueberlastung liegt am Anbieter - dann das naechste Modell der Liste.
        if (res.status === 429 || res.status >= 500) {
          problem = `Alle Modelle sind gerade überlastet (zuletzt ${model}, HTTP ${res.status}). Später noch einmal versuchen.`;
          continue;
        }
        const json = (await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }))) as Record<string, unknown>;
        if (!res.ok && !json.error) json.error = { message: `HTTP ${res.status}` };
        const result = parseOpenRouterResponse(json);
        await asUser(email, (tx) => tx`
          update studio_runs set
            status = 'fertig', model = ${model}, result = ${result.text},
            citations = ${tx.json(result.citations as unknown as Parameters<typeof tx.json>[0])},
            cost_usd = ${result.costUsd}, tokens_in = ${result.tokensIn}, tokens_out = ${result.tokensOut},
            finished_at = now(), error = null
          where id = ${runId}
        `);
        return c.json({ ok: true, cost_usd: result.costUsd });
      }
      throw new Error(problem);
    } catch (e) {
      const msg = e instanceof Error ? (e.name === 'TimeoutError' ? 'Zeitueberschreitung bei OpenRouter' : e.message) : 'Unbekannter Fehler';
      await setRun({ status: 'fehler', error: msg.slice(0, 2000), finished_at: new Date().toISOString() });
      return c.json({ error: msg }, 502);
    }
  });

  registerAiModelRoutes(api, sql, env, fetchFn);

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

  // --- Offene Social-Media-Schnittstelle (z. B. n8n auf Coolify) ----------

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
        'STUDIO_SOCIAL_WEBHOOK_URL ist auf dem Server nicht gesetzt. Lokal in .env eintragen, in Coolify als Umgebungsvariable (z. B. n8n-Webhook).'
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
