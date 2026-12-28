import type { Context, Hono } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, readBody, uuid } from '../../../server/http.ts';
import { buildOpenRouterBody, parseOpenRouterResponse } from '../../../shared/studioAiCore.ts';
import {
  PROMPT_KINDS,
  buildCampaignIdeasPrompt,
  buildCampaignPostsPrompt,
  buildMediaPrompt,
  monthLimitProblem,
  normalizeCampaignIdeas,
  normalizePostSuggestions,
  parseJsonLoose,
  resolveModel,
  type ChatPrompt,
  type GenerationJob,
  type JobKind,
  type ProfileRows,
  type PromptKind,
  type SavedPrompt,
} from '../../shared/ai.ts';
import { PLATFORMS, PROFILE_SPECS, type Platform, type ProfileKind } from '../../shared/planning.ts';
import type { Project } from '../../shared/types.ts';
import { audit, type StellaEnv, type StellaUser } from '../auth.ts';
import { httpUrlOrEmpty, oneOf, text } from '../validate.ts';
import { loadCampaign, loadPost } from './planning.ts';
import { loadProject } from './projects.ts';

type Ctx = Context<StellaEnv>;

export interface AiDeps {
  env: Record<string, string | undefined>;
  fetchFn: typeof fetch;
  log: (msg: string) => void;
}

const JOB_COLS = 'id, project_id, campaign_id, post_id, kind, status, model, input, result, error, created_at, started_at, finished_at';
const PROMPT_COLS = 'id, post_id, kind, text, asset_id, created_at';
const AI_TIMEOUT_MS = 120_000;
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

async function project(sql: Sql, c: Ctx) {
  return loadProject(sql, c.get('user').id, c.get('scopeProjectId'), c.req.param('pid') ?? '');
}

// KI kostet Geld und schreibt in die Planung: nur der Besitzer, kein Projektschluessel.
function ownerOnly(c: Ctx) {
  if (c.get('scopeProjectId')) fail(403, 'Dieser Projektschlüssel darf keine KI-Funktionen nutzen.');
}

function count(raw: unknown, fallback: number, max: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > max) fail(400, `Anzahl bitte als ganze Zahl von 1 bis ${max}.`);
  return n;
}

export async function loadProfiles(sql: Sql, p: Project): Promise<ProfileRows> {
  const kinds = (Object.keys(PROFILE_SPECS) as ProfileKind[]).filter((k) => PROFILE_SPECS[k].type === p.type);
  const rows: ProfileRows = {};
  for (const kind of kinds) {
    // Tabellenname kommt ausschliesslich aus PROFILE_SPECS.
    const [row] = await sql.unsafe(`select * from ${PROFILE_SPECS[kind].table} where project_id = $1`, [p.id]);
    rows[kind] = (row as Record<string, unknown> | undefined) ?? null;
  }
  return rows;
}

export async function aiSettings(sql: Sql, userId: string): Promise<{ default_model: string; monthly_limit_usd: number }> {
  const [row] = await sql<{ default_model: string; monthly_limit_usd: string }[]>`
    select default_model, monthly_limit_usd::text from ai_settings where user_id = ${userId}
  `;
  return { default_model: row?.default_model ?? '', monthly_limit_usd: row ? Number(row.monthly_limit_usd) : 5 };
}

export async function monthCost(sql: Sql, userId: string): Promise<number> {
  const [{ cost }] = await sql<{ cost: string }[]>`
    select coalesce(sum(cost_usd), 0)::text as cost from ai_usage
    where user_id = ${userId} and created_at >= date_trunc('month', now())
  `;
  return Number(cost);
}

// KI-Vorschlaege und manuelle Prompts unter /api/projects/:pid/...
export function registerAi(api: Hono<StellaEnv>, sql: Sql, deps: AiDeps) {
  // --- Manuelle Prompts (Spec 8, MANUAL) -------------------------------------
  api.get('/:pid/posts/:id/prompts', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const profiles = await loadProfiles(sql, p);
    const draft = Object.fromEntries(
      PROMPT_KINDS.map((kind) => [kind, buildMediaPrompt(kind, { projectName: p.name, type: p.type, profiles, post })])
    ) as Record<PromptKind, string>;
    const prompts = await sql<SavedPrompt[]>`
      select ${sql.unsafe(PROMPT_COLS)} from prompts where post_id = ${post.id} order by created_at desc limit 50
    `;
    return c.json({ draft, prompts });
  });

  // Gespeichert wird, was tatsaechlich kopiert wurde (ggf. von Hand angepasst).
  api.post('/:pid/posts/:id/prompts', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const kind = oneOf(body, 'kind', PROMPT_KINDS) as PromptKind;
    if (!kind) fail(400, 'Bitte "image" oder "video" angeben.');
    const promptText = (text(body, 'text', 20000) ?? '').trim();
    if (!promptText) fail(400, 'Der Prompt ist leer.');
    const [row] = await sql<SavedPrompt[]>`
      insert into prompts (project_id, post_id, kind, text) values (${p.id}, ${post.id}, ${kind}, ${promptText})
      returning ${sql.unsafe(PROMPT_COLS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'create', 'prompt', row.id, { post_id: post.id, kind });
    return c.json({ prompt: row }, 201);
  });

  // Ergebnis eintragen: Link wird Medium (Kampagne des Beitrags), haengt am Beitrag
  // und am Prompt. Alles in einer Transaktion.
  api.post('/:pid/posts/:id/prompts/:promptId/result', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const promptId = uuid(c.req.param('promptId'), 'Prompt-ID');
    const body = await readBody(c);
    const url = httpUrlOrEmpty(body, 'url');
    if (!url) fail(400, 'Bitte den Link zum Ergebnis eintragen (z. B. Google Drive).');
    const [pr] = await sql<SavedPrompt[]>`select ${sql.unsafe(PROMPT_COLS)} from prompts where id = ${promptId} and post_id = ${post.id}`;
    if (!pr) fail(404, 'Prompt nicht gefunden.');
    const title = (text(body, 'title', 300) ?? '').trim() || `${pr.kind === 'video' ? 'Video' : 'Bild'}: ${(post.title || post.body).slice(0, 80)}`;
    const assetId = await sql.begin(async (tx) => {
      const [asset] = await tx<{ id: string }[]>`
        insert into assets (project_id, campaign_id, title, url, source, format)
        values (${p.id}, ${post.campaign_id}, ${title}, ${url}, 'manual_upload', ${pr.kind === 'video' ? 'Video' : 'Bild'})
        returning id
      `;
      await tx`
        insert into post_assets (post_id, asset_id, caption, position)
        values (${post.id}, ${asset.id}, '', (select coalesce(max(position) + 1, 0) from post_assets where post_id = ${post.id}))
      `;
      await tx`update prompts set asset_id = ${asset.id} where id = ${pr.id}`;
      return asset.id;
    });
    await audit(sql, c.get('user'), c.get('via'), 'create', 'asset', assetId, { from_prompt: pr.id, post_id: post.id });
    return c.json({ asset_id: assetId }, 201);
  });

  // --- Vorschlaege ueber OpenRouter (Spec 8, AUTO) ------------------------------
  api.post('/:pid/campaign-ideas', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const body = await readBody(c);
    const n = count(body.count, 3, 10);
    const hint = text(body, 'hint', 2000) ?? '';
    const existing = (await sql<{ name: string }[]>`select name from campaigns where project_id = ${p.id} order by created_at desc limit 30`).map((r) => r.name);
    const profiles = await loadProfiles(sql, p);
    const prompt = buildCampaignIdeasPrompt({ projectName: p.name, type: p.type, profiles, count: n, hint, existing });
    const job = await startJob(c, p, 'campaign_ideas', { count: n, hint }, null, prompt);
    return c.json({ job }, 202);
  });

  api.post('/:pid/campaigns/:id/generate-posts', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const campaign = await loadCampaign(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const n = count(body.count, 5, 20);
    // Ohne Angabe: die Plattformen der angelegten Kanaele.
    let platforms: Platform[];
    if (Array.isArray(body.platforms)) {
      platforms = body.platforms.filter((x): x is Platform => typeof x === 'string' && (PLATFORMS as readonly string[]).includes(x));
    } else {
      platforms = (await sql<{ platform: Platform }[]>`select distinct platform from channels where project_id = ${p.id}`).map((r) => r.platform);
    }
    const profiles = await loadProfiles(sql, p);
    const prompt = buildCampaignPostsPrompt({ projectName: p.name, type: p.type, profiles, campaign, platforms, count: n });
    const job = await startJob(c, p, 'campaign_posts', { count: n, platforms }, campaign.id, prompt);
    return c.json({ job }, 202);
  });

  api.get('/:pid/jobs', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const campaign = c.req.query('campaign_id') ? uuid(c.req.query('campaign_id'), 'Kampagnen-ID') : null;
    const kind = c.req.query('kind') ?? null;
    const rows = await sql<GenerationJob[]>`
      select ${sql.unsafe(JOB_COLS)} from generation_jobs
      where project_id = ${p.id} and (${campaign}::uuid is null or campaign_id = ${campaign})
        and (${kind}::text is null or kind = ${kind})
      order by created_at desc limit 20
    `;
    return c.json({ jobs: rows });
  });

  api.get('/:pid/jobs/:jobId', async (c) => {
    ownerOnly(c);
    const p = await project(sql, c);
    const [job] = await sql<GenerationJob[]>`
      select ${sql.unsafe(JOB_COLS)} from generation_jobs where id = ${uuid(c.req.param('jobId'), 'Auftrags-ID')} and project_id = ${p.id}
    `;
    if (!job) fail(404, 'Auftrag nicht gefunden.');
    return c.json({ job });
  });

  // Prueft Schluessel, Modell und Monatsgrenze, legt den Auftrag an und laesst
  // ihn im Hintergrund laufen. Die Oberflaeche fragt den Stand ab.
  async function startJob(c: Ctx, p: Project, kind: JobKind, input: Record<string, unknown>, campaignId: string | null, prompt: ChatPrompt) {
    const user = c.get('user');
    if (!deps.env.OPENROUTER_API_KEY) {
      fail(400, 'OPENROUTER_API_KEY ist bei Stella nicht gesetzt. Lokal in stella/.env eintragen, in Coolify als Umgebungsvariable – oder die Prompts zum Kopieren nutzen.');
    }
    const settings = await aiSettings(sql, user.id);
    const model = resolveModel(p.llm_model, settings.default_model, deps.env.OPENROUTER_MODEL);
    if (!model) fail(400, 'Kein KI-Modell gewählt. Unter Admin ein Standardmodell eintragen oder in den Projekt-Einstellungen eins wählen.');
    const limit = monthLimitProblem(await monthCost(sql, user.id), settings.monthly_limit_usd);
    if (limit) fail(429, limit);
    const [job] = await sql<GenerationJob[]>`
      insert into generation_jobs (project_id, campaign_id, kind, model, input)
      values (${p.id}, ${campaignId}, ${kind}, ${model}, ${sql.json(input as never)})
      returning ${sql.unsafe(JOB_COLS)}
    `;
    await audit(sql, user, c.get('via'), 'generate', 'generation_job', job.id, { kind, model });
    void runJob(job, p, user, prompt).catch((e) => deps.log(`KI-Auftrag ${job.id}: ${e instanceof Error ? e.stack : String(e)}`));
    return job;
  }

  async function runJob(job: GenerationJob, p: Project, user: StellaUser, prompt: ChatPrompt) {
    await sql`update generation_jobs set status = 'running', started_at = now() where id = ${job.id} and status = 'pending'`;
    let usageLogged = false;
    try {
      const body = buildOpenRouterBody({ model: job.model, systemPrompt: prompt.system, prompt: prompt.prompt, webSearch: false });
      // JSON erzwingen (Spec 8); parseJsonLoose faengt Modelle ab, die das ignorieren.
      body.response_format = { type: 'json_object' };
      const res = await deps.fetchFn(OPENROUTER_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${deps.env.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          'X-Title': 'Stella',
        },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }))) as Record<string, unknown>;
      if (!res.ok && !json.error) json.error = { message: `HTTP ${res.status}` };
      const ai = parseOpenRouterResponse(json);
      await sql`
        insert into ai_usage (user_id, project_id, job_id, kind, model, tokens_in, tokens_out, cost_usd)
        values (${user.id}, ${p.id}, ${job.id}, ${job.kind}, ${job.model}, ${ai.tokensIn}, ${ai.tokensOut}, ${ai.costUsd})
      `;
      usageLogged = true;
      const parsed = parseJsonLoose(ai.text);
      if (parsed === null) throw new Error('Die KI-Antwort war kein lesbares JSON. Bitte erneut versuchen oder ein anderes Modell wählen.');

      if (job.kind === 'campaign_ideas') {
        const ideas = normalizeCampaignIdeas(parsed);
        if (!ideas.length) throw new Error('Die KI hat keine Kampagnen vorgeschlagen.');
        await finish(job.id, { ideas });
        return;
      }
      const allowed = Array.isArray(job.input.platforms) ? (job.input.platforms as Platform[]) : [];
      const suggestions = normalizePostSuggestions(parsed, allowed);
      if (!suggestions.length) throw new Error('Die KI hat keine Beiträge vorgeschlagen.');
      // Vorschlaege landen als „Idee“ in der Kampagne - nicht in „Zu posten“, bis
      // jemand sie zum Entwurf macht. Kanal: der erste Kanal der Plattform.
      const ids = await sql.begin(async (tx) => {
        const out: string[] = [];
        for (const s of suggestions) {
          const [row] = await tx<{ id: string }[]>`
            insert into posts (project_id, campaign_id, target_channel, channel_id, title, body, hashtags, status)
            values (${p.id}, ${job.campaign_id}, ${s.platform},
                    (select id from channels where project_id = ${p.id} and platform = ${s.platform} order by created_at limit 1),
                    ${s.title}, ${s.body}, ${s.hashtags}, 'idea')
            returning id
          `;
          out.push(row.id);
        }
        return out;
      });
      await finish(job.id, { post_ids: ids });
      await audit(sql, user, 'session', 'create', 'post', null, { from_job: job.id, count: ids.length });
    } catch (e) {
      const msg = e instanceof Error ? (e.name === 'TimeoutError' ? 'Zeitüberschreitung bei OpenRouter.' : e.message) : 'Unbekannter Fehler.';
      if (!usageLogged) {
        await sql`insert into ai_usage (user_id, project_id, job_id, kind, model, ok) values (${user.id}, ${p.id}, ${job.id}, ${job.kind}, ${job.model}, false)`;
      }
      await sql`update generation_jobs set status = 'failed', error = ${msg.slice(0, 2000)}, finished_at = now() where id = ${job.id}`;
    }
  }

  async function finish(jobId: string, result: Record<string, unknown>) {
    await sql`update generation_jobs set status = 'done', result = ${sql.json(result as never)}, error = null, finished_at = now() where id = ${jobId}`;
  }
}
