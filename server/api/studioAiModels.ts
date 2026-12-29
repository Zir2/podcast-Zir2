import type { Hono } from 'hono';
import { toFreeModels, type FreeModel, type OpenRouterModel } from '../../shared/openRouterModels.ts';
import type { Sql } from '../db.ts';
import { fail, readBody, type AppEnv } from '../http.ts';

// KI-Modelle wie in ownlevel: Schluessel nur als Umgebungsvariable, Liste der
// kostenlosen Modelle live von OpenRouter, ein aktives Modell, Tageslimit.

export const DAILY_REQUEST_LIMIT = 45;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Alle Textmodelle, die OpenRouter gerade kostenlos anbietet. Nicht gecacht, Preise aendern sich. */
export async function fetchFreeModels(fetchFn: typeof fetch, apiKey: string): Promise<FreeModel[]> {
  const res = await fetchFn('https://openrouter.ai/api/v1/models', {
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`OpenRouter /models: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: OpenRouterModel[] };
  return toFreeModels(body.data ?? []);
}

export async function requestsToday(sql: Sql): Promise<number> {
  const [row] = await sql<{ requests: number }[]>`
    select requests from studio_ai_usage where day = (now() at time zone 'utc')::date
  `;
  return row?.requests ?? 0;
}

export async function countRequest(sql: Sql): Promise<void> {
  await sql`
    insert into studio_ai_usage (day, requests) values ((now() at time zone 'utc')::date, 1)
    on conflict (day) do update set requests = studio_ai_usage.requests + 1
  `;
}

/** Aktives Modell zuerst, dann der Rest der Liste als Ausweiche. Leer = Server-KI aus. */
export async function modelCandidates(sql: Sql): Promise<string[]> {
  const rows = await sql<{ model_id: string; active: boolean }[]>`
    select m.model_id, m.model_id = s.model as active
    from studio_ai_models m, studio_ai_settings s
    where s.id = 1
    order by active desc, m.label
  `;
  return rows[0]?.active ? rows.map((r) => r.model_id) : [];
}

export function registerAiModelRoutes(
  api: Hono<AppEnv>,
  sql: Sql,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch
) {
  const freeModels = async () => {
    const apiKey = env.OPENROUTER_API_KEY;
    if (!apiKey) fail(400, 'Ohne OpenRouter-Schlüssel geht das nicht: OPENROUTER_API_KEY fehlt auf dem Server.');
    try {
      return await fetchFreeModels(fetchFn, apiKey);
    } catch (error) {
      console.error('[studio/ai] OpenRouter nicht erreichbar:', error);
      fail(502, 'OpenRouter antwortet gerade nicht. Bitte später noch einmal versuchen.');
    }
  };

  const setActive = (modelId: string, email: string) => sql`
    update studio_ai_settings set model = ${modelId}, updated_at = now(), updated_by_email = ${email} where id = 1
  `;

  const byId = async (id: string) => {
    if (!UUID.test(id)) fail(400, 'Ungültige ID.');
    const [row] = await sql<{ model_id: string }[]>`select model_id from studio_ai_models where id = ${id}`;
    if (!row) fail(404, 'Modell nicht gefunden.');
    return row.model_id;
  };

  api.get('/ai/models', async (c) => {
    const models = await sql`
      select m.id, m.model_id, m.label, m.context_tokens, m.model_id = s.model as is_active
      from studio_ai_models m, studio_ai_settings s
      where s.id = 1
      order by is_active desc, m.label
    `;
    return c.json({
      models,
      // Der Schluessel selbst geht nie an den Browser.
      apiKeyConfigured: Boolean(env.OPENROUTER_API_KEY),
      requestsToday: await requestsToday(sql),
      dailyLimit: DAILY_REQUEST_LIMIT,
    });
  });

  api.get('/ai/models/available', async (c) => c.json({ models: await freeModels() }));

  api.post('/ai/models', async (c) => {
    const body = await readBody(c);
    const modelId = typeof body.model_id === 'string' ? body.model_id.trim() : '';
    if (!modelId || modelId.length > 200) fail(400, 'Die Modell-Kennung fehlt.');
    const found = (await freeModels()).find((m) => m.id === modelId);
    if (!found) fail(400, `„${modelId}“ steht bei OpenRouter nicht als kostenloses Textmodell.`);
    const email = c.get('admin').email;
    const [row] = await sql<{ id: string }[]>`
      insert into studio_ai_models (model_id, label, context_tokens, added_by_email)
      values (${modelId}, ${found.name}, ${found.contextTokens}, ${email})
      on conflict (model_id) do nothing returning id
    `;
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
    await sql`update studio_ai_settings set model = '' where id = 1 and model = ${modelId}`;
    await sql`delete from studio_ai_models where id = ${id}`;
    return c.json({ ok: true });
  });
}
