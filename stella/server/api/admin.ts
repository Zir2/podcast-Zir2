import { Hono, type Context } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, intParam, readBody, uuid } from '../../../server/http.ts';
import type { AiStatus, ModelProfile } from '../../shared/ai.ts';
import { audit, type StellaEnv } from '../auth.ts';
import { text } from '../validate.ts';
import { aiSettings, monthCost } from './ai.ts';

// Admin (Spec Etappe 5): Nutzung, Monatsgrenze, Modellprofile, Audit-Protokoll.
// Schluessel verwaltet /api/tokens. Ein Projektschluessel hat hier nichts verloren.
function noProjectToken(c: Context<StellaEnv>) {
  if (c.get('scopeProjectId')) fail(403, 'Dieser Projektschlüssel darf den Admin-Bereich nicht nutzen.');
}

export function adminApi(sql: Sql, env: Record<string, string | undefined>) {
  const api = new Hono<StellaEnv>();
  api.use('*', async (c, next) => {
    noProjectToken(c);
    await next();
  });

  // Fuer die Oberflaeche: was geht gerade mit KI?
  api.get('/ai-status', async (c) => {
    const user = c.get('user');
    const s = await aiSettings(sql, user.id);
    const status: AiStatus = {
      openrouter: !!env.OPENROUTER_API_KEY,
      default_model: s.default_model || env.OPENROUTER_MODEL?.trim() || '',
      monthly_limit_usd: s.monthly_limit_usd,
      month_cost_usd: await monthCost(sql, user.id),
      image_provider: null,
      video_provider: null,
    };
    return c.json(status);
  });

  api.get('/settings', async (c) => {
    return c.json({ settings: await aiSettings(sql, c.get('user').id), env_model: env.OPENROUTER_MODEL?.trim() || '' });
  });

  api.put('/settings', async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    const current = await aiSettings(sql, user.id);
    const model = text(body, 'default_model', 200)?.trim();
    let limit = current.monthly_limit_usd;
    if (body.monthly_limit_usd !== undefined) {
      const n = typeof body.monthly_limit_usd === 'string' ? Number(body.monthly_limit_usd.replace(',', '.')) : body.monthly_limit_usd;
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 10000) fail(400, 'Monatsgrenze bitte als Betrag von 0 bis 10000 USD.');
      limit = Math.round(n * 100) / 100;
    }
    await sql`
      insert into ai_settings (user_id, default_model, monthly_limit_usd)
      values (${user.id}, ${model ?? current.default_model}, ${limit})
      on conflict (user_id) do update set default_model = excluded.default_model,
        monthly_limit_usd = excluded.monthly_limit_usd, updated_at = now()
    `;
    await audit(sql, user, c.get('via'), 'update', 'ai_settings', null, { default_model: model ?? current.default_model, monthly_limit_usd: limit });
    return c.json({ settings: await aiSettings(sql, user.id) });
  });

  // Nutzung: Monatssumme, letzte 6 Monate, je Projekt, letzte Aufrufe.
  api.get('/usage', async (c) => {
    const user = c.get('user');
    const s = await aiSettings(sql, user.id);
    const months = await sql<{ month: string; calls: number; failed: number; cost_usd: string }[]>`
      select to_char(date_trunc('month', created_at), 'YYYY-MM') as month, count(*)::int as calls,
             count(*) filter (where not ok)::int as failed, coalesce(sum(cost_usd), 0)::text as cost_usd
      from ai_usage where user_id = ${user.id} and created_at >= date_trunc('month', now()) - interval '5 months'
      group by 1 order by 1 desc
    `;
    const projects = await sql<{ project_id: string | null; project_name: string | null; calls: number; cost_usd: string }[]>`
      select u.project_id, p.name as project_name, count(*)::int as calls, coalesce(sum(u.cost_usd), 0)::text as cost_usd
      from ai_usage u left join projects p on p.id = u.project_id
      where u.user_id = ${user.id} and u.created_at >= date_trunc('month', now())
      group by u.project_id, p.name order by sum(u.cost_usd) desc nulls last
    `;
    const recent = await sql<{ id: string; created_at: string; kind: string; model: string; tokens_in: number | null; tokens_out: number | null; cost_usd: string | null; ok: boolean; project_name: string | null }[]>`
      select u.id, u.created_at, u.kind, u.model, u.tokens_in, u.tokens_out, u.cost_usd::text, u.ok, p.name as project_name
      from ai_usage u left join projects p on p.id = u.project_id
      where u.user_id = ${user.id} order by u.created_at desc limit 20
    `;
    return c.json({
      month_cost_usd: await monthCost(sql, user.id),
      monthly_limit_usd: s.monthly_limit_usd,
      months,
      projects,
      recent,
    });
  });

  // --- Modellprofile ---------------------------------------------------------
  api.get('/models', async (c) => {
    const rows = await sql<ModelProfile[]>`
      select id, name, model, note, created_at from model_profiles where user_id = ${c.get('user').id} order by name
    `;
    return c.json({ models: rows });
  });

  api.post('/models', async (c) => {
    const body = await readBody(c);
    const name = (text(body, 'name', 120) ?? '').trim();
    const model = (text(body, 'model', 200) ?? '').trim();
    if (!name || !model) fail(400, 'Bitte Namen und Modell-Kennung eintragen, z. B. „Schnell“ und „openai/gpt-4o-mini“.');
    if (!/^[\w.:/@-]+$/.test(model)) fail(400, 'Die Modell-Kennung sieht nicht aus wie bei OpenRouter (z. B. „anthropic/claude-sonnet-4“).');
    const [row] = await sql<ModelProfile[]>`
      insert into model_profiles (user_id, name, model, note)
      values (${c.get('user').id}, ${name}, ${model}, ${(text(body, 'note', 2000) ?? '').trim()})
      returning id, name, model, note, created_at
    `;
    await audit(sql, c.get('user'), c.get('via'), 'create', 'model_profile', row.id, { model });
    return c.json({ model: row }, 201);
  });

  api.delete('/models/:id', async (c) => {
    const rows = await sql<{ id: string; model: string }[]>`
      delete from model_profiles where id = ${uuid(c.req.param('id'), 'Profil-ID')} and user_id = ${c.get('user').id}
      returning id, model
    `;
    if (!rows.length) fail(404, 'Modellprofil nicht gefunden.');
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'model_profile', rows[0].id, { model: rows[0].model });
    return c.json({ ok: true });
  });

  // --- Audit-Protokoll -------------------------------------------------------
  // Eintraege des Besitzers und solche ohne Person (z. B. CLI). Seitenweise
  // ueber ?before=<Zeitpunkt des letzten Eintrags>.
  api.get('/audit', async (c) => {
    const limit = intParam(c.req.query('limit'), 50, 1, 200);
    const beforeRaw = c.req.query('before');
    const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw).toISOString() : null;
    const entity = c.req.query('entity')?.slice(0, 40) || null;
    const rows = await sql<{ id: string; created_at: string; via: string; action: string; entity: string; entity_id: string | null; data: unknown; email: string | null }[]>`
      select a.id, a.created_at, a.via, a.action, a.entity, a.entity_id, a.data, u.email
      from audit_events a left join users u on u.id = a.user_id
      where (a.user_id = ${c.get('user').id} or a.user_id is null)
        and (${before}::timestamptz is null or a.created_at < ${before})
        and (${entity}::text is null or a.entity = ${entity})
      order by a.created_at desc limit ${limit}
    `;
    return c.json({ events: rows });
  });

  return api;
}
