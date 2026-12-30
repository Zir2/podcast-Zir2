import type { Hono } from 'hono';
import { toFreeModels, toPaidModels, type FreeModel, type OpenRouterModel, type PaidModel } from '../../shared/openRouterModels.ts';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db.ts';
import { studio_ai_models, studio_ai_settings, studio_ai_usage } from '../schema.ts';
import { fail, readBody, type AppEnv } from '../http.ts';

// KI-Modelle wie in ownlevel: Schluessel nur als Umgebungsvariable, Modelle live
// von OpenRouter, ein aktives Modell, Tageslimit. Kostenpflichtige nur nach
// ausdruecklicher Zustimmung und bis zum Monatslimit.

export const DAILY_REQUEST_LIMIT = 45;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Alle Textmodelle von OpenRouter, getrennt nach Preis. Nicht gecacht, Preise aendern sich. */
export async function fetchModels(fetchFn: typeof fetch, apiKey: string): Promise<{ free: FreeModel[]; paid: PaidModel[] }> {
  const res = await fetchFn('https://openrouter.ai/api/v1/models', {
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`OpenRouter /models: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: OpenRouterModel[] };
  return { free: toFreeModels(body.data ?? []), paid: toPaidModels(body.data ?? []) };
}

/** KI-Kosten im laufenden Monat und die Grenze aus den Einstellungen, in USD. */
export async function monthBudget(db: Db): Promise<{ cost: number; limit: number }> {
  const [{ cost }] = await db.execute<{ cost: string }>(sql`select studio_month_cost_usd()::text as cost`);
  const [settings] = await db
    .select({ limit: studio_ai_settings.monthly_limit_usd })
    .from(studio_ai_settings)
    .where(eq(studio_ai_settings.id, 1));
  return { cost: Number(cost), limit: Number(settings?.limit ?? 0) };
}

/** Modelle, bei denen die Kosten bestaetigt wurden. */
export async function acceptedPaidModels(db: Db): Promise<Set<string>> {
  const rows = await db.select({ id: studio_ai_models.model_id }).from(studio_ai_models).where(eq(studio_ai_models.paid, true));
  return new Set(rows.map((r) => r.id));
}

const today = sql`(now() at time zone 'utc')::date`;
const isActive = sql<boolean>`${studio_ai_models.model_id} = ${studio_ai_settings.model}`;

export async function requestsToday(db: Db): Promise<number> {
  const [row] = await db
    .select({ requests: studio_ai_usage.requests })
    .from(studio_ai_usage)
    .where(eq(studio_ai_usage.day, today));
  return row?.requests ?? 0;
}

export async function countRequest(db: Db): Promise<void> {
  await db
    .insert(studio_ai_usage)
    .values({ day: today, requests: 1 })
    .onConflictDoUpdate({ target: studio_ai_usage.day, set: { requests: sql`${studio_ai_usage.requests} + 1` } });
}

/** Aktives Modell zuerst, dann der Rest der Liste als Ausweiche. Leer = Server-KI aus. */
export async function modelCandidates(db: Db): Promise<string[]> {
  const rows = await db
    .select({ model_id: studio_ai_models.model_id, active: isActive })
    .from(studio_ai_models)
    .innerJoin(studio_ai_settings, eq(studio_ai_settings.id, 1))
    .orderBy(desc(isActive), asc(studio_ai_models.label));
  return rows[0]?.active ? rows.map((r) => r.model_id) : [];
}

export function registerAiModelRoutes(
  api: Hono<AppEnv>,
  db: Db,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch
) {
  const offeredModels = async () => {
    const apiKey = env.OPENROUTER_API_KEY;
    if (!apiKey) fail(400, 'Ohne OpenRouter-Schlüssel geht das nicht: OPENROUTER_API_KEY fehlt auf dem Server.');
    try {
      return await fetchModels(fetchFn, apiKey);
    } catch (error) {
      console.error('[studio/ai] OpenRouter nicht erreichbar:', error);
      fail(502, 'OpenRouter antwortet gerade nicht. Bitte später noch einmal versuchen.');
    }
  };

  const setActive = (modelId: string, email: string) =>
    db
      .update(studio_ai_settings)
      .set({ model: modelId, updated_at: sql`now()`, updated_by_email: email })
      .where(eq(studio_ai_settings.id, 1));

  const byId = async (id: string) => {
    if (!UUID.test(id)) fail(400, 'Ungültige ID.');
    const [row] = await db
      .select({ model_id: studio_ai_models.model_id })
      .from(studio_ai_models)
      .where(eq(studio_ai_models.id, id));
    if (!row) fail(404, 'Modell nicht gefunden.');
    return row.model_id;
  };

  api.get('/ai/models', async (c) => {
    const { id, model_id, label, context_tokens, paid } = studio_ai_models;
    const models = await db
      .select({ id, model_id, label, context_tokens, paid, is_active: isActive })
      .from(studio_ai_models)
      .innerJoin(studio_ai_settings, eq(studio_ai_settings.id, 1))
      .orderBy(desc(isActive), asc(label));
    return c.json({
      models,
      // Der Schluessel selbst geht nie an den Browser.
      apiKeyConfigured: Boolean(env.OPENROUTER_API_KEY),
      requestsToday: await requestsToday(db),
      dailyLimit: DAILY_REQUEST_LIMIT,
      month: await monthBudget(db),
    });
  });

  api.get('/ai/models/available', async (c) => {
    const { free, paid } = await offeredModels();
    return c.json({ models: free, paid });
  });

  api.post('/ai/models/limit', async (c) => {
    const limit = (await readBody(c)).monthly_limit_usd;
    if (typeof limit !== 'number' || !(limit >= 0 && limit <= 1000)) fail(400, 'Das Monatslimit muss zwischen 0 und 1000 USD liegen.');
    await db
      .update(studio_ai_settings)
      .set({ monthly_limit_usd: limit, updated_at: sql`now()`, updated_by_email: c.get('admin').email })
      .where(eq(studio_ai_settings.id, 1));
    return c.json({ ok: true });
  });

  api.post('/ai/models', async (c) => {
    const body = await readBody(c);
    const modelId = typeof body.model_id === 'string' ? body.model_id.trim() : '';
    if (!modelId || modelId.length > 200) fail(400, 'Die Modell-Kennung fehlt.');
    const { free, paid } = await offeredModels();
    const freeFound = free.find((m) => m.id === modelId);
    const found = freeFound ?? paid.find((m) => m.id === modelId);
    if (!found) fail(400, `„${modelId}“ steht bei OpenRouter nicht als Textmodell.`);
    if (!freeFound && body.accept_cost !== true) fail(400, `„${found.name}“ kostet Geld. Bitte die Kosten ausdrücklich bestätigen.`);
    const email = c.get('admin').email;
    const [row] = await db
      .insert(studio_ai_models)
      .values({ model_id: modelId, label: found.name, context_tokens: found.contextTokens, paid: !freeFound, added_by_email: email })
      .onConflictDoNothing({ target: studio_ai_models.model_id })
      .returning({ id: studio_ai_models.id });
    if (!row) fail(409, 'Das Modell steht schon auf der Liste.');
    if (body.activate === true) await setActive(modelId, email);
    return c.json({ id: row.id }, 201);
  });

  api.post('/ai/models/:id/activate', async (c) => {
    await setActive(await byId(c.req.param('id')), c.get('admin').email);
    return c.json({ ok: true });
  });

  api.post('/ai/models/deactivate', async (c) => {
    await setActive('', c.get('admin').email);
    return c.json({ ok: true });
  });

  api.delete('/ai/models/:id', async (c) => {
    const id = c.req.param('id');
    const modelId = await byId(id);
    await db
      .update(studio_ai_settings)
      .set({ model: '' })
      .where(and(eq(studio_ai_settings.id, 1), eq(studio_ai_settings.model, modelId)));
    await db.delete(studio_ai_models).where(eq(studio_ai_models.id, id));
    return c.json({ ok: true });
  });
}
