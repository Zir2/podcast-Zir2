import type { Context, Hono } from 'hono';
import type { Sql } from '../../../server/db.ts';
import { fail, hasPgCode, readBody, uuid, type Body } from '../../../server/http.ts';
import {
  ASSET_SOURCES,
  CREATIVE_PATTERN,
  LOCALE_PATTERN,
  captionText,
  normalizeTags,
  variantProblem,
  type Asset,
  type AssetSource,
  type PostAsset,
  type Publication,
  type TodoPost,
} from '../../shared/media.ts';
import { audit, type StellaEnv } from '../auth.ts';
import { httpUrlOrEmpty, nullableTimestamp, nullableUuid, oneOf, text } from '../validate.ts';
import { loadCampaign, loadChannel, loadPost } from './planning.ts';
import { loadProject } from './projects.ts';

type Ctx = Context<StellaEnv>;

const ASSET_COLS = ['id', 'project_id', 'campaign_id', 'title', 'tags', 'url', 'thumb_url', 'source', 'creative', 'length_s', 'locale', 'format', 'created_at', 'updated_at'];
const A = ASSET_COLS.map((col) => `a.${col}`).join(', ');
const PUB_COLS = 'id, post_id, channel_id, published_at, url, note, created_at';
const POST_TODO_COLS = ['id', 'project_id', 'campaign_id', 'target_channel', 'channel_id', 'title', 'body', 'hashtags', 'status', 'scheduled_at', 'external_ref', 'created_at', 'updated_at']
  .map((col) => `p.${col}`).join(', ');

const VARIANT_TAKEN = 'Diese Variante (Konzept, Länge, Sprache) gibt es in der Kampagne schon. Ein erneutes Eintragen über „Medium hinzufügen“ ersetzt sie.';
const ALREADY_POSTED = 'Auf diesem Kanal ist der Beitrag schon als gepostet eingetragen. Ändere oder entferne den Eintrag unter „Schon gepostet“.';

async function project(sql: Sql, c: Ctx) {
  return loadProject(sql, c.get('user').id, c.get('scopeProjectId'), c.req.param('pid') ?? '');
}

// --- Eingaben -----------------------------------------------------------------

interface AssetFields {
  campaign_id: string | null;
  title: string;
  tags: string[];
  url: string;
  thumb_url: string | null;
  source: AssetSource;
  creative: string | null;
  length_s: number | null;
  locale: string | null;
  format: string;
}

function lengthField(body: Body): number | null | undefined {
  const v = body.length_s;
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 36000) fail(400, 'Die Länge muss eine ganze Zahl in Sekunden sein (1 bis 36000).');
  return n;
}

function patternField(body: Body, key: string, pattern: RegExp, message: string, lower = false): string | null | undefined {
  const raw = text(body, key, 100);
  if (raw === undefined) return undefined;
  const v = lower ? raw.trim().toLowerCase() : raw.trim();
  if (!v) return null;
  if (!pattern.test(v)) fail(400, message);
  return v;
}

function assetFields(body: Body, current: Asset | null): AssetFields {
  const tags = body.tags === undefined ? undefined : normalizeTags(body.tags);
  if (tags === null) fail(400, 'Tags bitte als Liste oder durch Komma getrennt.');
  const url = httpUrlOrEmpty(body, 'url');
  const thumb = httpUrlOrEmpty(body, 'thumb_url');
  const campaignId = nullableUuid(body, 'campaign_id');
  const creative = patternField(body, 'creative', CREATIVE_PATTERN, 'Konzept: nur Kleinbuchstaben, Ziffern und Bindestriche, z. B. "clip-1".', true);
  const locale = patternField(body, 'locale', LOCALE_PATTERN, 'Sprache als Kürzel, z. B. "de" oder "en-US".');
  const length = lengthField(body);
  const pick = <T,>(v: T | undefined, fallback: T): T => (v === undefined ? fallback : v);
  return {
    campaign_id: pick(campaignId, current?.campaign_id ?? null),
    title: pick(text(body, 'title', 300)?.trim(), current?.title ?? ''),
    tags: pick(tags, current?.tags ?? []),
    url: pick(url, current?.url ?? ''),
    thumb_url: thumb === undefined ? current?.thumb_url ?? null : thumb || null,
    source: (oneOf(body, 'source', ASSET_SOURCES) ?? current?.source ?? 'manual_upload') as AssetSource,
    creative: pick(creative, current?.creative ?? null),
    length_s: pick(length, current?.length_s ?? null),
    locale: pick(locale, current?.locale ?? null),
    format: pick(text(body, 'format', 40)?.trim(), current?.format ?? ''),
  };
}

// --- Laden --------------------------------------------------------------------

function assetSelect(sql: Sql) {
  return sql.unsafe(`${A}, coalesce(c.text, '') as caption_text, coalesce(c.hashtags, '') as caption_hashtags,
    (select count(*)::int from post_assets pa where pa.asset_id = a.id) as post_count`);
}

export async function loadAsset(sql: Sql, projectId: string, rawId: string | undefined): Promise<Asset> {
  const [row] = await sql<Asset[]>`
    select ${assetSelect(sql)} from assets a left join captions c on c.asset_id = a.id
    where a.id = ${uuid(rawId, 'Medien-ID')} and a.project_id = ${projectId}
  `;
  if (!row) fail(404, 'Medium nicht gefunden.');
  return row;
}

async function translateConflict<T>(work: () => Promise<T>, message: string): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (hasPgCode(e, '23505')) fail(409, message);
    throw e;
  }
}

// Medien, Captions, Medien am Beitrag, Posting-Log unter /api/projects/:pid/...
// Diese Flaeche darf spaeter auch ein projektgebundener Schluessel (Spec 2).
export function registerMedia(api: Hono<StellaEnv>, sql: Sql) {
  // --- Mediathek ---------------------------------------------------------------
  api.get('/:pid/assets', async (c) => {
    const p = await project(sql, c);
    const q = c.req.query();
    const noCampaign = q.campaign_id === 'none';
    const campaign = q.campaign_id && !noCampaign ? uuid(q.campaign_id, 'Kampagnen-ID') : null;
    const creative = q.creative ? q.creative.slice(0, 80) : null;
    const tag = q.tag ? q.tag.trim().toLowerCase().slice(0, 50) : null;
    const search = q.q ? `%${q.q.slice(0, 100).replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
    const rows = await sql<Asset[]>`
      select ${assetSelect(sql)} from assets a left join captions c on c.asset_id = a.id
      where a.project_id = ${p.id}
        and (${campaign}::uuid is null or a.campaign_id = ${campaign})
        and (${noCampaign} = false or a.campaign_id is null)
        and (${creative}::text is null or a.creative = ${creative})
        and (${tag}::text is null or ${tag} = any(a.tags))
        and (${search}::text is null or a.title ilike ${search} or a.creative ilike ${search}
             or a.url ilike ${search} or array_to_string(a.tags, ' ') ilike ${search} or c.text ilike ${search})
      order by a.created_at desc, a.id
      limit 2000
    `;
    return c.json({ assets: rows });
  });

  api.get('/:pid/assets/:id', async (c) => {
    const p = await project(sql, c);
    return c.json({ asset: await loadAsset(sql, p.id, c.req.param('id')) });
  });

  // Anlegen. Ist es eine Variante, deren Zelle es schon gibt, wird sie ersetzt
  // (neuer Link) statt verdoppelt (Spec 4.2).
  api.post('/:pid/assets', async (c) => {
    const p = await project(sql, c);
    const body = await readBody(c);
    const f = assetFields(body, null);
    if (!f.url) fail(400, 'Bitte den Link zum Medium eintragen (z. B. Google Drive).');
    if (f.campaign_id) await loadCampaign(sql, p.id, f.campaign_id);
    const problem = variantProblem(f);
    if (problem) fail(409, problem);
    const conceptWide = body.title !== undefined || body.tags !== undefined;

    const { id, replaced } = await translateConflict(() => sql.begin(async (tx) => {
      let existing: { id: string } | undefined;
      if (f.creative) {
        [existing] = await tx<{ id: string }[]>`
          select id from assets where project_id = ${p.id} and campaign_id = ${f.campaign_id}
            and creative = ${f.creative} and length_s = ${f.length_s} and locale = ${f.locale}
          for update
        `;
      }
      let assetId: string;
      if (existing) {
        await tx`
          update assets set url = ${f.url}, thumb_url = ${f.thumb_url}, source = ${f.source}, format = ${f.format}, updated_at = now()
          where id = ${existing.id}
        `;
        assetId = existing.id;
      } else {
        const [row] = await tx<{ id: string }[]>`
          insert into assets (project_id, campaign_id, title, tags, url, thumb_url, source, creative, length_s, locale, format)
          values (${p.id}, ${f.campaign_id}, ${f.title}, ${f.tags}::text[], ${f.url}, ${f.thumb_url}, ${f.source},
                  ${f.creative}, ${f.length_s}, ${f.locale}, ${f.format})
          returning id
        `;
        assetId = row.id;
      }
      if (f.creative) {
        if (conceptWide) {
          // Titel/Tags gelten fuers ganze Konzept.
          if (body.title !== undefined) {
            await tx`update assets set title = ${f.title}, updated_at = now()
                     where project_id = ${p.id} and campaign_id = ${f.campaign_id} and creative = ${f.creative}`;
          }
          if (body.tags !== undefined) {
            await tx`update assets set tags = ${f.tags}::text[], updated_at = now()
                     where project_id = ${p.id} and campaign_id = ${f.campaign_id} and creative = ${f.creative}`;
          }
        } else if (!existing) {
          // Neue Zelle eines bestehenden Konzepts erbt Titel und Tags.
          await tx`
            update assets set title = s.title, tags = s.tags
            from (select title, tags from assets where project_id = ${p.id} and campaign_id = ${f.campaign_id}
                    and creative = ${f.creative} and id <> ${assetId} order by created_at limit 1) s
            where assets.id = ${assetId}
          `;
        }
      }
      if (body.caption !== undefined || body.caption_hashtags !== undefined) {
        await tx`
          insert into captions (asset_id, text, hashtags)
          values (${assetId}, ${text(body, 'caption', 20000) ?? ''}, ${text(body, 'caption_hashtags', 2000) ?? ''})
          on conflict (asset_id) do update set text = excluded.text, hashtags = excluded.hashtags, updated_at = now()
        `;
      }
      return { id: assetId, replaced: !!existing };
    }), VARIANT_TAKEN);

    await audit(sql, c.get('user'), c.get('via'), replaced ? 'replace' : 'create', 'asset', id, f.creative ? { creative: f.creative, length_s: f.length_s, locale: f.locale } : undefined);
    return c.json({ asset: await loadAsset(sql, p.id, id), replaced }, replaced ? 200 : 201);
  });

  api.patch('/:pid/assets/:id', async (c) => {
    const p = await project(sql, c);
    const cur = await loadAsset(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const f = assetFields(body, cur);
    if (!f.url) fail(400, 'Der Link darf nicht leer sein.');
    if (f.campaign_id && f.campaign_id !== cur.campaign_id) await loadCampaign(sql, p.id, f.campaign_id);
    const problem = variantProblem(f);
    if (problem) fail(409, problem);

    await translateConflict(() => sql.begin(async (tx) => {
      // Titel, Tags, Kampagne gelten fuers ganze Konzept (Spec 4.2) - auch fuer
      // die Geschwister, die mitwandern, wenn die Kampagne wechselt.
      if (cur.creative) {
        await tx`
          update assets set title = ${f.title}, tags = ${f.tags}::text[], campaign_id = ${f.campaign_id}, updated_at = now()
          where project_id = ${p.id} and campaign_id is not distinct from ${cur.campaign_id} and creative = ${cur.creative}
        `;
      }
      await tx`
        update assets set
          campaign_id = ${f.campaign_id}, title = ${f.title}, tags = ${f.tags}::text[], url = ${f.url},
          thumb_url = ${f.thumb_url}, source = ${f.source}, creative = ${f.creative}, length_s = ${f.length_s},
          locale = ${f.locale}, format = ${f.format}, updated_at = now()
        where id = ${cur.id}
      `;
      // In ein bestehendes anderes Konzept gewechselt: dessen Titel/Tags uebernehmen,
      // sofern nicht ausdruecklich mitgeschickt.
      const movedConcept = f.creative && (f.creative !== cur.creative || f.campaign_id !== cur.campaign_id);
      if (movedConcept && body.title === undefined && body.tags === undefined) {
        await tx`
          update assets set title = s.title, tags = s.tags
          from (select title, tags from assets where project_id = ${p.id} and campaign_id = ${f.campaign_id}
                  and creative = ${f.creative} and id <> ${cur.id} order by created_at limit 1) s
          where assets.id = ${cur.id}
        `;
      }
    }), VARIANT_TAKEN);

    await audit(sql, c.get('user'), c.get('via'), 'update', 'asset', cur.id);
    return c.json({ asset: await loadAsset(sql, p.id, cur.id) });
  });

  api.delete('/:pid/assets/:id', async (c) => {
    const p = await project(sql, c);
    const a = await loadAsset(sql, p.id, c.req.param('id'));
    await sql`delete from assets where id = ${a.id}`;
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'asset', a.id, { title: a.title, creative: a.creative });
    return c.json({ ok: true });
  });

  // Caption gehoert zum Medium (1:1).
  api.put('/:pid/assets/:id/caption', async (c) => {
    const p = await project(sql, c);
    const a = await loadAsset(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const captionValue = text(body, 'text', 20000) ?? '';
    const hashtags = text(body, 'hashtags', 2000) ?? '';
    await sql`
      insert into captions (asset_id, text, hashtags) values (${a.id}, ${captionValue}, ${hashtags})
      on conflict (asset_id) do update set text = excluded.text, hashtags = excluded.hashtags, updated_at = now()
    `;
    await audit(sql, c.get('user'), c.get('via'), 'update', 'caption', a.id);
    return c.json({ asset: await loadAsset(sql, p.id, a.id) });
  });

  // --- Medien am Beitrag -------------------------------------------------------
  const postAssets = async (postId: string) => sql<PostAsset[]>`
    select pa.post_id, pa.asset_id, pa.caption, pa.position, pa.created_at,
           to_jsonb(a.*) || jsonb_build_object('caption_text', coalesce(c.text, ''), 'caption_hashtags', coalesce(c.hashtags, '')) as asset
    from post_assets pa join assets a on a.id = pa.asset_id left join captions c on c.asset_id = a.id
    where pa.post_id = ${postId}
    order by pa.position, pa.created_at
  `;

  api.get('/:pid/posts/:id/assets', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    return c.json({ items: await postAssets(post.id) });
  });

  // Anhaengen kopiert die Caption des Mediums als Startwert (Spec 4.2).
  api.post('/:pid/posts/:id/assets', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const asset = await loadAsset(sql, p.id, typeof body.asset_id === 'string' ? body.asset_id : undefined);
    await translateConflict(() => sql`
      insert into post_assets (post_id, asset_id, caption, position)
      values (${post.id}, ${asset.id}, ${captionText(asset.caption_text ?? '', asset.caption_hashtags ?? '')},
              (select coalesce(max(position) + 1, 0) from post_assets where post_id = ${post.id}))
    `, 'Dieses Medium hängt schon an diesem Beitrag.');
    await audit(sql, c.get('user'), c.get('via'), 'attach', 'post_asset', post.id, { asset_id: asset.id });
    return c.json({ items: await postAssets(post.id) }, 201);
  });

  api.patch('/:pid/posts/:id/assets/:assetId', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const caption = text(body, 'caption', 22000);
    if (caption === undefined) fail(400, 'Feld "caption" fehlt.');
    const rows = await sql`
      update post_assets set caption = ${caption}
      where post_id = ${post.id} and asset_id = ${uuid(c.req.param('assetId'), 'Medien-ID')}
      returning post_id
    `;
    if (!rows.length) fail(404, 'Dieses Medium hängt nicht an diesem Beitrag.');
    return c.json({ items: await postAssets(post.id) });
  });

  api.delete('/:pid/posts/:id/assets/:assetId', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const assetId = uuid(c.req.param('assetId'), 'Medien-ID');
    await sql`delete from post_assets where post_id = ${post.id} and asset_id = ${assetId}`;
    await audit(sql, c.get('user'), c.get('via'), 'detach', 'post_asset', post.id, { asset_id: assetId });
    return c.json({ items: await postAssets(post.id) });
  });

  // --- Posting-Log -------------------------------------------------------------
  const publications = (postId: string) =>
    sql<Publication[]>`select ${sql.unsafe(PUB_COLS)} from post_publications where post_id = ${postId} order by published_at, created_at`;

  api.get('/:pid/posts/:id/publications', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    return c.json({ publications: await publications(post.id) });
  });

  // „Gepostet“: Zeitpunkt ist Pflicht - die Oberflaeche bietet „jetzt“ an, die
  // Datenbank nimmt ihn nie selbst an (Spec 4.1). Je Kanal nur einmal.
  api.post('/:pid/posts/:id/publications', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const channel = await loadChannel(sql, p.id, typeof body.channel_id === 'string' ? body.channel_id : undefined);
    const publishedAt = nullableTimestamp(body, 'published_at');
    if (!publishedAt) fail(400, 'Bitte den Zeitpunkt angeben, an dem gepostet wurde („jetzt“ oder ein Datum).');
    const url = httpUrlOrEmpty(body, 'url') ?? '';
    const note = text(body, 'note', 2000) ?? '';
    const [pub] = await translateConflict(() => sql<Publication[]>`
      insert into post_publications (post_id, channel_id, published_at, url, note)
      values (${post.id}, ${channel.id}, ${publishedAt}, ${url}, ${note})
      returning ${sql.unsafe(PUB_COLS)}
    `, ALREADY_POSTED);
    // Der Status ist eine Spalte, die jemand von Hand umlegt - hier nur auf Wunsch.
    if (body.set_published === true && post.status !== 'published') {
      await sql`update posts set status = 'published', updated_at = now() where id = ${post.id}`;
    }
    const updated = await loadPost(sql, p.id, post.id);
    await audit(sql, c.get('user'), c.get('via'), 'create', 'publication', pub.id, { post_id: post.id, channel_id: channel.id });
    return c.json({ publication: pub, post: updated }, 201);
  });

  api.patch('/:pid/posts/:id/publications/:pubId', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const body = await readBody(c);
    const publishedAt = nullableTimestamp(body, 'published_at');
    if (publishedAt === null) fail(400, 'Der Zeitpunkt darf nicht leer sein.');
    const url = httpUrlOrEmpty(body, 'url');
    const note = text(body, 'note', 2000);
    const [pub] = await sql<Publication[]>`
      update post_publications set
        published_at = coalesce(${publishedAt ?? null}::timestamptz, published_at),
        url = coalesce(${url ?? null}::text, url),
        note = coalesce(${note ?? null}::text, note)
      where id = ${uuid(c.req.param('pubId'), 'Eintrags-ID')} and post_id = ${post.id}
      returning ${sql.unsafe(PUB_COLS)}
    `;
    if (!pub) fail(404, 'Eintrag nicht gefunden.');
    await audit(sql, c.get('user'), c.get('via'), 'update', 'publication', pub.id);
    return c.json({ publication: pub });
  });

  api.delete('/:pid/posts/:id/publications/:pubId', async (c) => {
    const p = await project(sql, c);
    const post = await loadPost(sql, p.id, c.req.param('id'));
    const rows = await sql<{ id: string }[]>`
      delete from post_publications where id = ${uuid(c.req.param('pubId'), 'Eintrags-ID')} and post_id = ${post.id} returning id
    `;
    if (!rows.length) fail(404, 'Eintrag nicht gefunden.');
    await audit(sql, c.get('user'), c.get('via'), 'delete', 'publication', rows[0].id, { post_id: post.id });
    return c.json({ ok: true });
  });

  // „Zu posten“: alles, was gepostet werden soll, aber noch nicht im Posting-Log
  // steht - Ueberfaelliges zuerst, ohne Termin am Ende. Ideen und schon
  // Veroeffentlichtes bleiben draussen. Medien gleich mit, damit die Liste ohne
  // weitere Abrufe „Video oeffnen“ anbieten kann.
  api.get('/:pid/todo', async (c) => {
    const p = await project(sql, c);
    const q = c.req.query();
    const campaign = q.campaign_id ? uuid(q.campaign_id, 'Kampagnen-ID') : null;
    // Alternativ die Kampagne ueber ihre externe Kennung (z. B. „zir-topic:…“ aus dem Studio).
    const campaignRef = q.campaign_ref?.trim().slice(0, 300) || null;
    const rows = await sql<TodoPost[]>`
      select ${sql.unsafe(POST_TODO_COLS)},
        coalesce((
          select json_agg(json_build_object('id', a.id, 'title', a.title, 'url', a.url, 'creative', a.creative)
                          order by pa.position, pa.created_at)
          from post_assets pa join assets a on a.id = pa.asset_id
          where pa.post_id = p.id
        ), '[]'::json) as assets
      from posts p
      where p.project_id = ${p.id}
        and p.status not in ('idea', 'published')
        and not exists (select 1 from post_publications pp where pp.post_id = p.id)
        and (${campaign}::uuid is null or p.campaign_id = ${campaign})
        and (${campaignRef}::text is null or p.campaign_id in (
          select id from campaigns where project_id = ${p.id} and external_ref = ${campaignRef}))
      order by p.scheduled_at nulls last, p.created_at
      limit 500
    `;
    return c.json({ posts: rows });
  });

  // Fuer den Kalender: alle Log-Eintraege im Zeitraum (Markierungen nur daraus).
  api.get('/:pid/publications', async (c) => {
    const p = await project(sql, c);
    const q = c.req.query();
    const channel = q.channel_id ? uuid(q.channel_id, 'Kanal-ID') : null;
    const from = q.from && !Number.isNaN(Date.parse(q.from)) ? new Date(q.from).toISOString() : null;
    const to = q.to && !Number.isNaN(Date.parse(q.to)) ? new Date(q.to).toISOString() : null;
    const rows = await sql<Publication[]>`
      select ${sql.unsafe(PUB_COLS.split(', ').map((col) => `pp.${col}`).join(', '))},
             coalesce(nullif(po.title, ''), left(po.body, 60)) as post_title, ch.platform
      from post_publications pp join posts po on po.id = pp.post_id join channels ch on ch.id = pp.channel_id
      where po.project_id = ${p.id}
        and (${channel}::uuid is null or pp.channel_id = ${channel})
        and (${from}::timestamptz is null or pp.published_at >= ${from})
        and (${to}::timestamptz is null or pp.published_at < ${to})
      order by pp.published_at
      limit 5000
    `;
    return c.json({ publications: rows });
  });
}
