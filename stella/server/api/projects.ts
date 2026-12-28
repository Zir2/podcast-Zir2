import { Hono } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, optionalString, readBody, requiredString, uuid, type Body } from '../../../server/http.ts';
import { PROJECT_TYPES, type Project, type ProjectType } from '../../shared/types.ts';
import { audit, type StellaEnv } from '../auth.ts';
import { registerAi, type AiDeps } from './ai.ts';
import { registerInsights } from './insights.ts';
import { registerMedia } from './media.ts';
import { registerPlanning } from './planning.ts';

const COLUMNS = 'id, name, type, description, approval_required, llm_model, created_at, updated_at';

function optionalBool(body: Body, key: string): boolean | undefined {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') fail(400, `Feld "${key}" muss true oder false sein.`);
  return v;
}

// Projekte des angemeldeten Besitzers. Ein projektgebundener Schluessel
// (Etappe 4) sieht hier hoechstens sein eigenes Projekt.
export function projectsApi(sql: Sql, deps: AiDeps) {
  const api = new Hono<StellaEnv>();

  api.get('/', async (c) => {
    const scope = c.get('scopeProjectId');
    const rows = await sql<Project[]>`
      select ${sql.unsafe(COLUMNS)} from projects
      where owner_id = ${c.get('user').id} and (${scope}::uuid is null or id = ${scope})
      order by created_at
    `;
    return c.json({ projects: rows });
  });

  api.post('/', async (c) => {
    if (c.get('scopeProjectId')) fail(403, 'Dieser Schlüssel darf keine Projekte anlegen.');
    const body = await readBody(c);
    const name = requiredString(body, 'name', { max: 120 }).trim();
    if (!name) fail(400, 'Bitte einen Namen eingeben.');
    const type = requiredString(body, 'type', { max: 20 }) as ProjectType;
    if (!PROJECT_TYPES.includes(type)) fail(400, 'Typ muss "avatar" oder "brand" sein.');
    const description = optionalString(body, 'description', { max: 4000 }) ?? '';
    const [row] = await sql<Project[]>`
      insert into projects (owner_id, name, type, description)
      values (${c.get('user').id}, ${name}, ${type}, ${description})
      returning ${sql.unsafe(COLUMNS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'create', 'project', row.id, { name, type });
    return c.json({ project: row }, 201);
  });

  api.get('/:id', async (c) => {
    const project = await loadProject(sql, c.get('user').id, c.get('scopeProjectId'), c.req.param('id'));
    return c.json({ project });
  });

  api.patch('/:id', async (c) => {
    if (c.get('scopeProjectId')) fail(403, 'Dieser Schlüssel darf Projekte nicht ändern.');
    const current = await loadProject(sql, c.get('user').id, null, c.req.param('id'));
    const body = await readBody(c);
    if (body.type !== undefined && body.type !== current.type) {
      fail(409, 'Der Projekttyp kann nach der Anlage nicht mehr geändert werden. Lege dafür ein neues Projekt an.');
    }
    const name = optionalString(body, 'name', { min: 1, max: 120 })?.trim();
    const description = optionalString(body, 'description', { max: 4000 });
    const approval = optionalBool(body, 'approval_required');
    const llmModel = body.llm_model === null ? null : optionalString(body, 'llm_model', { max: 200 })?.trim();
    const [row] = await sql<Project[]>`
      update projects set
        name = ${name || current.name},
        description = ${description ?? current.description},
        approval_required = ${approval ?? current.approval_required},
        llm_model = ${llmModel === undefined ? current.llm_model : llmModel || null},
        updated_at = now()
      where id = ${current.id}
      returning ${sql.unsafe(COLUMNS)}
    `;
    await audit(sql, c.get('user'), c.get('via'), 'update', 'project', row.id);
    return c.json({ project: row });
  });

  api.delete('/:id', async (c) => {
    if (c.get('scopeProjectId')) fail(403, 'Dieser Schlüssel darf keine Projekte löschen.');
    const current = await loadProject(sql, c.get('user').id, null, c.req.param('id'));
    await sql`delete from projects where id = ${current.id}`;
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'project', current.id, { name: current.name });
    return c.json({ ok: true });
  });

  registerPlanning(api, sql);
  registerMedia(api, sql);
  registerAi(api, sql, deps);
  registerInsights(api, sql);
  return api;
}

export async function loadProject(sql: Sql, ownerId: string, scope: string | null, rawId: string): Promise<Project> {
  const id = uuid(rawId, 'Projekt-ID');
  if (scope && scope !== id) fail(403, 'Dieser Schlüssel gilt nur für ein anderes Projekt.');
  const [row] = await sql<Project[]>`
    select ${sql.unsafe(COLUMNS)} from projects where id = ${id} and owner_id = ${ownerId}
  `;
  if (!row) fail(404, 'Projekt nicht gefunden.');
  return row;
}
