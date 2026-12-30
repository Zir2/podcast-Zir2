import { createHash } from 'node:crypto';
import { and, asc, desc, eq, getTableColumns, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { Hono, type MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { SESSION_COOKIE, getSessionAdmin } from '../auth.ts';
import { dbError, type Db, type Tx } from '../db.ts';
import * as schema from '../schema.ts';
import { fail, hasPgCode, readBody, uuid, type AppEnv, type Body } from '../http.ts';
import { buildOpenRouterBody, parseOpenRouterResponse } from '../../shared/studioAiCore.ts';
import { buildMail, isNotifyEvent, recipients } from '../../shared/studioNotifyCore.ts';
import {
  buildSocialWebhookPayload,
  parseSocialWebhookResponse,
  type WebhookClipInput,
  type WebhookPostInput,
  type WebhookSocialStatus,
} from '../../shared/studioSocialWebhook.ts';
import { acceptedPaidModels, countRequest, DAILY_REQUEST_LIMIT, fetchModels, modelCandidates, monthBudget, registerAiModelRoutes, requestsToday } from './studioAiModels.ts';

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
// (Authorization: Bearer ...), siehe studio_api_tokens in ../schema.ts.
// Ein Schluessel gilt nur hier, nicht fuer den Rest von /api/admin.
// ---------------------------------------------------------------------------

type Op = 'select' | 'insert' | 'update' | 'delete';
const ALL: Op[] = ['select', 'insert', 'update', 'delete'];

// Entspricht den frueheren RLS-Policies der Studio-Migrationen.
export const STUDIO_TABLES = {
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
} satisfies Partial<Record<keyof typeof schema, Op[]>>;

const MAX_ROWS = 20_000;
const CONSENT_BUCKET = 'studio-einwilligungen';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const AI_TIMEOUT_MS = 150_000;
const SOCIAL_WEBHOOK_TIMEOUT_MS = 30_000;

const {
  admin_users,
  studio_ai_settings,
  studio_api_tokens,
  studio_approvals,
  studio_clips,
  studio_files,
  studio_guests,
  studio_members,
  studio_runs,
  studio_social_posts,
  studio_topics,
} = schema;

export interface StudioOptions {
  fetchFn?: typeof fetch;
  env?: Record<string, string | undefined>;
}

export function hashStudioToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Session wie in requireAdmin, alternativ ein Studio-Schluessel.
export function requireStudioAccess(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    let admin = await getSessionAdmin(db, getCookie(c, SESSION_COOKIE));
    const auth = c.req.header('authorization') ?? '';
    if (!admin && auth.startsWith('Bearer ')) {
      const token = auth.slice(7).trim();
      if (token.length >= 20 && token.length <= 200) {
        const [row] = await db
          .update(studio_api_tokens)
          .set({ last_used_at: sql`now()` })
          .from(admin_users)
          .where(
            and(
              eq(studio_api_tokens.token_hash, hashStudioToken(token)),
              isNull(studio_api_tokens.revoked_at),
              eq(admin_users.id, studio_api_tokens.admin_id)
            )
          )
          .returning({ id: admin_users.id, email: admin_users.email });
        admin = row ?? null;
      }
    }
    if (!admin) fail(401, 'Nicht angemeldet.');
    c.set('admin', admin);
    await next();
  };
}

function plainObject(value: unknown, what: string): Body {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(400, `${what}: Objekt erwartet.`);
  return value as Body;
}

export function studioApi(db: Db, options: StudioOptions = {}) {
  const api = new Hono<AppEnv>();
  const env = options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;

  api.use('*', requireStudioAccess(db));

  const memberColumns = { id: studio_members.id, email: studio_members.email, name: studio_members.name };

  // Mitglied zur angemeldeten Person; beim ersten Besuch automatisch angelegt.
  // Den Anzeigenamen aendert `npm run studio:member -- <email> <Name>`.
  async function memberFor(from: Db | Tx, email: string): Promise<{ id: string; email: string; name: string }> {
    const [existing] = await from
      .select(memberColumns)
      .from(studio_members)
      .where(eq(sql`lower(${studio_members.email})`, email.toLowerCase()));
    if (existing) return existing;
    const local = email.split('@')[0] ?? 'Mitglied';
    const name = local.charAt(0).toUpperCase() + local.slice(1);
    const [created] = await from
      .insert(studio_members)
      .values({ email, name })
      .onConflictDoUpdate({ target: studio_members.email, set: { email } })
      .returning(memberColumns);
    return created;
  }

  // Alles Schreibende in einer Transaktion, damit die Trigger wissen, wer es war.
  function asUser<T>(email: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_email', ${email}, true)`);
      return fn(tx);
    });
  }

  api.get('/me', async (c) => {
    const admin = c.get('admin');
    const member = await memberFor(db, admin.email);
    return c.json({ email: admin.email, member });
  });

  api.get('/month-cost', async (c) => {
    const [{ cost }] = await db.execute<{ cost: string }>(sql`select studio_month_cost_usd()::text as cost`);
    return c.json({ cost_usd: Number(cost) });
  });

  // --- Tabellen ---------------------------------------------------------------

  api.post('/db', async (c) => {
    const body = await readBody(c);
    const op = body.op;
    const table = body.table;
    if (typeof table !== 'string' || !Object.hasOwn(STUDIO_TABLES, table)) {
      fail(403, 'Diese Tabelle ist im Studio nicht freigegeben.');
    }
    const name = table as keyof typeof STUDIO_TABLES;
    const allowed: Op[] = STUDIO_TABLES[name];
    const target = schema[name] as PgTable;
    const cols: Record<string, PgColumn> = getTableColumns(target);

    // Spaltennamen kommen nur aus dem Schema, Werte nur als Parameter.
    const col = (key: unknown): PgColumn => {
      if (typeof key !== 'string' || !Object.hasOwn(cols, key)) fail(400, `Unbekannte Spalte "${String(key)}".`);
      return cols[key];
    };
    const value = (column: PgColumn, v: unknown) => {
      if (v === null || column.dataType === 'json') return v;
      if (column.dataType === 'array') {
        if (!Array.isArray(v)) fail(400, `Spalte "${column.name}": Liste erwartet.`);
      } else if (typeof v === 'object') {
        fail(400, `Spalte "${column.name}": Objekt nicht erlaubt.`);
      }
      return v;
    };
    const rowOf = (raw: unknown): Record<string, unknown> => {
      const obj = plainObject(raw, 'Zeile');
      const row: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) row[k] = value(col(k), v);
      }
      if (Object.keys(row).length === 0) fail(400, 'Leere Zeile.');
      return row;
    };
    const eqOf = (raw: unknown): Record<string, unknown> => {
      if (raw === undefined || raw === null) return {};
      const obj = plainObject(raw, 'Filter');
      const filter: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) fail(400, `Filter "${k}": ungueltiger Wert.`);
        const { dataType } = col(k);
        if (v !== null && (dataType === 'array' || dataType === 'json')) fail(400, `Filter "${k}": ungueltiger Wert.`);
        filter[k] = v;
      }
      return filter;
    };
    const need = (o: Op) => {
      if (!allowed.includes(o)) fail(403, `${name}: "${o}" ist nicht erlaubt.`);
    };
    const where = (filter: Record<string, unknown>): SQL | undefined =>
      and(...Object.entries(filter).map(([k, v]) => (v === null ? isNull(cols[k]) : eq(cols[k], v))));

    const admin = c.get('admin');

    // Freigaben: jede Person nur die eigene Spalte (vorher RLS)
    const ownApproval = async (tx: Tx, filter: Record<string, unknown>, rows: Record<string, unknown>[]) => {
      if (name !== 'studio_approvals') return;
      const me = await memberFor(tx, admin.email);
      if (filter.member_id !== undefined && filter.member_id !== me.id) fail(403, 'Nur die eigene Freigabe darf geaendert werden.');
      filter.member_id = me.id;
      for (const r of rows) {
        if (r.member_id !== undefined && r.member_id !== me.id) fail(403, 'Nur die eigene Freigabe darf gesetzt werden.');
        r.member_id = me.id;
      }
    };

    try {
      switch (op) {
        case 'select': {
          need('select');
          const filter = eqOf(body.eq);
          const order = body.order === undefined ? null : col(body.order);
          const limit = typeof body.limit === 'number' && Number.isInteger(body.limit) && body.limit > 0
            ? Math.min(body.limit, MAX_ROWS) : MAX_ROWS;
          const direction = body.ascending === false ? desc : asc;
          let query = db.select().from(target).where(where(filter)).limit(limit).$dynamic();
          if (order) query = query.orderBy(direction(order));
          return c.json(await query);
        }
        case 'insert': {
          need('insert');
          const many = Array.isArray(body.rows);
          const rows = (many ? (body.rows as unknown[]) : [body.row]).map(rowOf);
          if (rows.length > MAX_ROWS) fail(413, 'Zu viele Zeilen auf einmal.');
          const result = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, {}, rows);
            const out: unknown[] = [];
            // Fehlende Spalten bekommen ihren Standardwert statt NULL.
            for (let i = 0; i < rows.length; i += 500) {
              out.push(...(await tx.insert(target).values(rows.slice(i, i + 500)).returning()));
            }
            return out;
          });
          return c.json(many ? { count: result.length } : result[0]);
        }
        case 'upsert': {
          need('insert');
          need('update');
          const many = Array.isArray(body.rows);
          const rows = (many ? (body.rows as unknown[]) : [body.row]).map(rowOf);
          if (rows.length > MAX_ROWS) fail(413, 'Zu viele Zeilen auf einmal.');
          if (typeof body.onConflict !== 'string') fail(400, 'onConflict fehlt.');
          const conflict = body.onConflict.split(',').map((part) => part.trim());
          const conflictColumns = conflict.map(col);
          const result = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, {}, rows);
            const out: unknown[] = [];
            // Nur die mitgeschickten Spalten ueberschreiben, deshalb je Spaltensatz.
            for (const group of groupByColumns(rows)) {
              const keys = Object.keys(group[0]);
              for (const k of conflict) if (!keys.includes(k)) fail(400, `onConflict-Spalte "${k}" fehlt in der Zeile.`);
              const rest = keys.filter((k) => !conflict.includes(k));
              const set = Object.fromEntries(
                (rest.length > 0 ? rest : conflict.slice(0, 1)).map((k) => [k, sql`excluded.${sql.identifier(cols[k].name)}`])
              );
              for (let i = 0; i < group.length; i += 500) {
                out.push(...(await tx
                  .insert(target)
                  .values(group.slice(i, i + 500))
                  .onConflictDoUpdate({ target: conflictColumns, set })
                  .returning()));
              }
            }
            return out;
          });
          return c.json(many ? { count: result.length } : result[0]);
        }
        case 'update': {
          need('update');
          const filter = eqOf(body.eq);
          if (Object.keys(filter).length === 0) fail(400, 'Aendern ohne Filter ist nicht erlaubt.');
          const patch = rowOf(body.patch);
          const rows = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, filter, [patch]);
            return tx.update(target).set(patch).where(where(filter)).returning();
          });
          if (rows.length === 0) fail(404, 'Eintrag nicht gefunden.');
          return c.json(rows[0]);
        }
        case 'delete': {
          need('delete');
          const filter = eqOf(body.eq);
          if (Object.keys(filter).length === 0) fail(400, 'Loeschen ohne Filter ist nicht erlaubt.');
          const rows = await asUser(admin.email, async (tx) => {
            await ownApproval(tx, filter, []);
            if (name === 'studio_guests') {
              // Einwilligungsformulare des Gasts mit loeschen (kein Fremdschluessel)
              const guests = tx.select({ id: studio_guests.id }).from(studio_guests).where(where(filter));
              await tx.delete(studio_files).where(inArray(studio_files.guest_id, guests));
            }
            return tx.delete(target).where(where(filter)).returning();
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
        const { constraint_name, column_name } = dbError(error) as { constraint_name?: string; column_name?: string };
        fail(400, `Ungueltige Eingabe: ${constraint_name ?? column_name ?? 'Pruefung'}`);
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

    const { id, mode, status, system_prompt, prompt } = studio_runs;
    const [run] = await db
      .select({ id, mode, status, system_prompt, prompt })
      .from(studio_runs)
      .where(eq(studio_runs.id, runId));
    if (!run) fail(404, 'Auftrag nicht gefunden.');
    if (run.mode !== 'server' || run.status !== 'offen') fail(409, 'Auftrag ist nicht offen.');

    const setRun = (patch: Partial<typeof studio_runs.$inferInsert>) =>
      asUser(email, (tx) => tx.update(studio_runs).set(patch).where(eq(studio_runs.id, runId)));
    const failRun = async (status: 400 | 409 | 429, message: string) => {
      await setRun({ status: 'fehler', error: message, finished_at: new Date().toISOString() });
      // 429 steht hier fuer "Limit erreicht" (Hono-fail kennt kein 402)
      fail(status, message);
    };

    if (!apiKey) {
      return failRun(400, 'OPENROUTER_API_KEY ist auf dem Server nicht gesetzt. Lokal in .env eintragen, in Coolify als Umgebungsvariable. Oder „kopieren und einfügen“ nutzen.');
    }

    const candidates = await modelCandidates(db);
    if (candidates.length === 0) return failRun(400, 'Kein Modell aktiv (Studio > Einstellungen > KI).');
    const limitMsg = `Tageslimit erreicht (${DAILY_REQUEST_LIMIT} KI-Aufrufe). Morgen wieder, oder „kopieren und einfügen“ nutzen.`;
    if ((await requestsToday(db)) >= DAILY_REQUEST_LIMIT) return failRun(429, limitMsg);

    // Atomar von "offen" auf "laeuft", damit ein Doppelklick nicht zweimal aufruft
    const started = await asUser(email, (tx) =>
      tx
        .update(studio_runs)
        .set({ status: 'laeuft', model: candidates[0], web_search: false })
        .where(and(eq(studio_runs.id, runId), eq(studio_runs.status, 'offen')))
        .returning({ id: studio_runs.id })
    );
    if (started.length === 0) fail(409, 'Auftrag laeuft schon.');

    try {
      // Preis unmittelbar vor dem Aufruf pruefen: Modelle werden ohne Vorwarnung kostenpflichtig.
      const offered = await fetchModels(fetchFn, apiKey);
      const free = new Set(offered.free.map((m) => m.id));
      const accepted = await acceptedPaidModels(db);
      // Bezahlt wird nur fuer das aktive Modell, nie fuer eine Ausweiche
      const usable = candidates.filter((m, i) => free.has(m) || (i === 0 && accepted.has(m) && offered.paid.some((p) => p.id === m)));
      let problem = 'Kein Modell auf der Liste ist gerade nutzbar. Bitte in den Einstellungen ein anderes wählen.';
      for (const model of usable) {
        if (!free.has(model)) {
          const { cost, limit } = await monthBudget(db);
          if (cost >= limit) {
            problem = `Monatslimit für kostenpflichtige KI erreicht (${cost.toFixed(2)} von ${limit.toFixed(2)} USD). Limit unter Einstellungen > KI anheben oder ein kostenloses Modell wählen.`;
            continue;
          }
        }
        if ((await requestsToday(db)) >= DAILY_REQUEST_LIMIT) throw new Error(limitMsg);
        await countRequest(db);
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
        await setRun({
          status: 'fertig',
          model,
          result: result.text,
          citations: result.citations,
          cost_usd: result.costUsd,
          tokens_in: result.tokensIn,
          tokens_out: result.tokensOut,
          finished_at: sql`now()` as unknown as string,
          error: null,
        });
        return c.json({ ok: true, cost_usd: result.costUsd });
      }
      throw new Error(problem);
    } catch (e) {
      const msg = e instanceof Error ? (e.name === 'TimeoutError' ? 'Zeitueberschreitung bei OpenRouter' : e.message) : 'Unbekannter Fehler';
      await setRun({ status: 'fehler', error: msg.slice(0, 2000), finished_at: new Date().toISOString() });
      return c.json({ error: msg }, 502);
    }
  });

  registerAiModelRoutes(api, db, env, fetchFn);

  // --- E-Mail-Hinweis (vorher Edge Function studio-notify) -------------------

  api.post('/notify', async (c) => {
    const body = await readBody(c);
    const event = body.event;
    if (!isNotifyEvent(event)) fail(400, 'event fehlt.');
    const topicId = uuid(body.topic_id, 'Themen-ID');

    const [settings] = await db
      .select({ notify_email: studio_ai_settings.notify_email })
      .from(studio_ai_settings)
      .where(eq(studio_ai_settings.id, 1));
    if (!settings?.notify_email) return c.json({ skipped: 'E-Mail-Hinweise sind aus' });
    const apiKey = env.RESEND_API_KEY;
    const from = env.STUDIO_MAIL_FROM;
    if (!apiKey || !from) return c.json({ skipped: 'RESEND_API_KEY oder STUDIO_MAIL_FROM fehlt' });

    const email = c.get('admin').email;
    const [topic] = await db
      .select({ id: studio_topics.id, title: studio_topics.title })
      .from(studio_topics)
      .where(eq(studio_topics.id, topicId));
    if (!topic) fail(404, 'Thema nicht gefunden.');
    const members = await db.select(memberColumns).from(studio_members);
    const sender = members.find((m) => m.email.toLowerCase() === email.toLowerCase());
    if (!sender) fail(403, 'Nur Studio-Mitglieder.');

    let color: string | null = null;
    let comment: string | null = null;
    if (event === 'freigabe') {
      const [a] = await db
        .select({ color: studio_approvals.color, comment: studio_approvals.comment })
        .from(studio_approvals)
        .where(and(eq(studio_approvals.topic_id, topicId), eq(studio_approvals.member_id, sender.id)));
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

    const [topic] = await db
      .select({
        id: studio_topics.id,
        episode_number: studio_topics.episode_number,
        title: studio_topics.title,
        publish_date: studio_topics.publish_date,
      })
      .from(studio_topics)
      .where(eq(studio_topics.id, topicId));
    if (!topic) fail(404, 'Thema nicht gefunden.');

    const blockedGuests = await db
      .select({ id: studio_guests.id })
      .from(studio_guests)
      .where(and(eq(studio_guests.topic_id, topicId), ne(studio_guests.consent_status, 'erteilt')))
      .limit(1);
    if (blockedGuests.length > 0) {
      fail(409, 'Gesperrt: Einwilligung des Gasts fehlt oder wurde widerrufen.');
    }

    const wanted = postIds
      ? inArray(studio_social_posts.id, postIds)
      : ne(studio_social_posts.status, 'veroeffentlicht');
    const posts: WebhookPostInput[] = await db
      .select({
        id: studio_social_posts.id,
        clip_id: studio_social_posts.clip_id,
        platform: studio_social_posts.platform,
        status: studio_social_posts.status,
        scheduled_date: studio_social_posts.scheduled_date,
        hook: studio_social_posts.hook,
        body: studio_social_posts.body,
        hashtags: studio_social_posts.hashtags,
      })
      .from(studio_social_posts)
      .where(and(eq(studio_social_posts.topic_id, topicId), wanted))
      .orderBy(sql`${studio_social_posts.scheduled_date} asc nulls last`, asc(studio_social_posts.platform)) as WebhookPostInput[];
    if (posts.length === 0) {
      fail(400, 'Keine offenen oder geplanten Beiträge zum Senden vorhanden.');
    }

    const clips: WebhookClipInput[] = await db
      .select({
        id: studio_clips.id,
        headline: studio_clips.headline,
        start_ms: studio_clips.start_ms,
        end_ms: studio_clips.end_ms,
        quote: studio_clips.quote,
        video_url: studio_clips.video_url,
      })
      .from(studio_clips)
      .where(eq(studio_clips.topic_id, topicId));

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
        await tx.update(studio_social_posts).set(patch).where(eq(studio_social_posts.id, p.id));
        updated++;
      }
    });

    return c.json({ ok: true, sent: posts.length, updated });
  });

  // --- Dateien (vorher privater Supabase-Bucket) -----------------------------
  // Liegen in der Tabelle studio_files (server/schema.ts),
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
      await asUser(c.get('admin').email, (tx) =>
        tx.insert(studio_files).values({
          bucket,
          path,
          topic_id: sql`(select topic_id from studio_guests where id = ${guestId})`,
          guest_id: sql`(select id from studio_guests where id = ${guestId})`,
          content_type: type,
          size_bytes: bytes.length,
          data: bytes,
        })
      );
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
    const [file] = await db
      .select({ content_type: studio_files.content_type, data: studio_files.data })
      .from(studio_files)
      .where(and(eq(studio_files.bucket, bucket), eq(studio_files.path, path)));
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
    await asUser(c.get('admin').email, (tx) =>
      tx.delete(studio_files).where(and(eq(studio_files.bucket, bucket), eq(studio_files.path, path)))
    );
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
