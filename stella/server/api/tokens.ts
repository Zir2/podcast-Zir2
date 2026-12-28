import { Hono, type Context } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, readBody, uuid } from '../../../server/http.ts';
import type { ApiToken } from '../../shared/types.ts';
import { audit, issueToken, type StellaEnv } from '../auth.ts';
import { nullableUuid, text } from '../validate.ts';
import { loadProject } from './projects.ts';

// Schluessel verwalten: nur im Browser mit Passwort-Sitzung. Ein Schluessel
// darf keine weiteren Schluessel ausstellen - sonst waere ein geleakter
// Projektschluessel der Weg zum ganzen Konto.
function sessionOnly(c: Context<StellaEnv>) {
  if (c.get('via') !== 'session') fail(403, 'Schlüssel lassen sich nur angemeldet im Browser verwalten.');
}

export function tokensApi(sql: Sql) {
  const api = new Hono<StellaEnv>();

  api.get('/', async (c) => {
    sessionOnly(c);
    const project = c.req.query('project_id') ? uuid(c.req.query('project_id'), 'Projekt-ID') : null;
    const rows = await sql<ApiToken[]>`
      select t.id, t.name, t.project_id, p.name as project_name, t.prefix, t.created_at, t.last_used_at
      from api_tokens t left join projects p on p.id = t.project_id
      where t.user_id = ${c.get('user').id} and (${project}::uuid is null or t.project_id = ${project})
      order by t.created_at desc
    `;
    return c.json({ tokens: rows });
  });

  // Klartext steht nur in dieser einen Antwort.
  api.post('/', async (c) => {
    sessionOnly(c);
    const body = await readBody(c);
    const name = (text(body, 'name', 120) ?? '').trim();
    if (!name) fail(400, 'Bitte einen Namen für den Schlüssel eingeben, z. B. „Studio“.');
    const projectId = nullableUuid(body, 'project_id') ?? null;
    if (projectId) await loadProject(sql, c.get('user').id, null, projectId);
    const { token, row } = await issueToken(sql, c.get('user').id, name, projectId);
    await audit(sql, c.get('user'), 'session', 'create', 'api_token', row.id, { name, project_id: projectId });
    return c.json({ token, api_token: row }, 201);
  });

  api.delete('/:id', async (c) => {
    sessionOnly(c);
    const rows = await sql<{ id: string; name: string }[]>`
      delete from api_tokens where id = ${uuid(c.req.param('id'), 'Schlüssel-ID')} and user_id = ${c.get('user').id}
      returning id, name
    `;
    if (!rows.length) fail(404, 'Schlüssel nicht gefunden.');
    await audit(sql, c.get('user'), 'session', 'delete', 'api_token', rows[0].id, { name: rows[0].name });
    return c.json({ ok: true });
  });

  return api;
}
