import { describe, expect, it } from 'vitest';
import {
  buildPostizDraft,
  driveDownloadUrl,
  matchIntegration,
  parseCreatedPostId,
  parseIntegrations,
  parseUpload,
  postizDateFor,
  postizSettings,
} from '../shared/studioPostiz.ts';
import { normalizePlatform, PLATFORM_LABELS } from '../src/studio/social';

describe('Postiz: Google-Drive-Links', () => {
  it('macht aus Freigabelinks eine Direkt-Ladeadresse mit der Datei-ID', () => {
    const id = '1AbCdEfGhIjKlMnOp_q-rs';
    expect(driveDownloadUrl(`https://drive.google.com/file/d/${id}/view?usp=sharing`)).toBe(
      `https://drive.google.com/uc?export=download&id=${id}`
    );
    expect(driveDownloadUrl(`https://drive.google.com/open?id=${id}`)).toContain(id);
    expect(driveDownloadUrl(`https://drive.google.com/uc?export=download&id=${id}`)).toContain(id);
  });

  it('lehnt fremde Adressen, http und kaputte IDs ab', () => {
    expect(driveDownloadUrl('https://evil.example/file/d/1AbCdEfGhIjKlMnOp/view')).toBeNull();
    expect(driveDownloadUrl('http://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view')).toBeNull();
    expect(driveDownloadUrl('https://drive.google.com/file/d/kurz/view')).toBeNull();
    expect(driveDownloadUrl('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp')).toBeNull();
    expect(driveDownloadUrl('kein link')).toBeNull();
    expect(driveDownloadUrl(null)).toBeNull();
  });
});

describe('Postiz: Kanal-Zuordnung', () => {
  const integrations = parseIntegrations([
    { id: 'k1', name: 'ZiR', identifier: 'linkedin', disabled: false },
    { id: 'k2', name: 'ZiR Seite', identifier: 'linkedin-page', disabled: false },
    { id: 'k3', name: 'ZiR', identifier: 'instagram-standalone' },
    { id: 'k4', name: 'alt', identifier: 'x', disabled: true },
    { kaputt: true },
  ]);

  it('liest nur gültige Kanäle', () => {
    expect(integrations.map((i) => i.id)).toEqual(['k1', 'k2', 'k3', 'k4']);
    expect(parseIntegrations({ nicht: 'array' })).toEqual([]);
  });

  it('bevorzugt die LinkedIn-Seite, nimmt Instagram Standalone und ignoriert deaktivierte Kanäle', () => {
    expect(matchIntegration('linkedin', integrations)?.id).toBe('k2');
    expect(matchIntegration('instagram', integrations)?.id).toBe('k3');
    expect(matchIntegration('x', integrations)).toBeNull();
    expect(matchIntegration('tiktok', integrations)).toBeNull();
  });
});

describe('Postiz: Entwurf bauen', () => {
  it('legt immer einen Entwurf an, mit Text, Video und Pflicht-Einstellungen', () => {
    const body = buildPostizDraft({
      integration: { id: 'yt1', name: 'ZiR', identifier: 'youtube' },
      content: 'Aufhänger\n\nText\n\n#KI',
      title: 'Aufhänger',
      scheduledDate: '2027-01-12',
      media: { id: 'm1', path: 'https://postiz.test/uploads/a.mp4' },
    });
    expect(body.type).toBe('draft');
    expect(body.date).toBe('2027-01-12T09:00:00.000Z');
    expect(body.posts[0].integration).toEqual({ id: 'yt1' });
    expect(body.posts[0].value[0]).toEqual({
      content: 'Aufhänger\n\nText\n\n#KI',
      image: [{ id: 'm1', path: 'https://postiz.test/uploads/a.mp4' }],
    });
    expect(body.posts[0].settings).toEqual({ __type: 'youtube', title: 'Aufhänger', type: 'public' });
  });

  it('setzt die Pflichtfelder je Kanal laut Postiz-Doku', () => {
    expect(postizSettings('x', '')).toEqual({ __type: 'x', who_can_reply_post: 'everyone' });
    expect(postizSettings('instagram', '')).toEqual({ __type: 'instagram', post_type: 'post' });
    expect(postizSettings('linkedin-page', '')).toEqual({ __type: 'linkedin-page' });
    expect(postizSettings('tiktok', '')).toMatchObject({ __type: 'tiktok', privacy_level: 'PUBLIC_TO_EVERYONE' });
    expect((postizSettings('youtube', 'x'.repeat(150)) as { title: string }).title).toHaveLength(100);
    expect((postizSettings('youtube', '  ') as { title: string }).title).toBe('Zukunft ist relativ');
  });

  it('rechnet 10 Uhr deutscher Zeit in UTC um (Winter und Sommer), ohne Datum morgen', () => {
    expect(postizDateFor('2027-07-01')).toBe('2027-07-01T08:00:00.000Z');
    expect(postizDateFor('2027-01-05')).toBe('2027-01-05T09:00:00.000Z');
    expect(postizDateFor(null, new Date('2026-12-17T20:00:00Z'))).toBe('2026-12-18T09:00:00.000Z');
    expect(postizDateFor('kaputt', new Date('2026-12-17T20:00:00Z'))).toBe('2026-12-18T09:00:00.000Z');
  });

  it('liest Antworten von /posts und /upload', () => {
    expect(parseCreatedPostId([{ postId: 'p1', integration: 'k1' }])).toBe('p1');
    expect(parseCreatedPostId([])).toBeNull();
    expect(parseUpload({ id: 'm1', path: 'https://x.test/a.mp4', status: 'ready' })).toEqual({
      id: 'm1',
      path: 'https://x.test/a.mp4',
    });
    expect(parseUpload({ id: 'm1' })).toBeNull();
  });
});

describe('Kanal X', () => {
  it('ist im Studio bekannt und wird aus KI-Antworten erkannt', () => {
    expect(PLATFORM_LABELS.x).toBe('X');
    expect(normalizePlatform('X')).toBe('x');
    expect(normalizePlatform('Twitter')).toBe('x');
    expect(normalizePlatform('twitter/x')).toBeNull();
  });
});
