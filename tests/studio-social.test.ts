import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  applySocialRun,
  evaluateViews7d,
  formatPostForCopy,
  isPostOverdue,
  normalizePlatform,
  parseSocialResult,
  PLATFORM_LABELS,
  sortCalendarPosts,
  type StudioSocialPost,
} from '../src/studio/social';
import { setRepo, apiRepo, type Repo } from '../src/studio/repo';
import type { StudioClip } from '../src/studio/post';
import type { StudioTopic } from '../src/studio/types';
import type { StudioRun } from '../src/studio/ai';

describe('Social Media (Stufe 5)', () => {
  it('rechnet Veröffentlichungstage UTC-sicher auch über Monats- und Jahresgrenzen', () => {
    expect(addDaysIso('2027-01-30', 2)).toBe('2027-02-01');
    expect(addDaysIso('2026-12-30', 5)).toBe('2027-01-04');
    expect(addDaysIso(null, 2)).toBeNull();
    expect(addDaysIso('2027-02-30', 1)).toBeNull();
  });

  it('normalisiert Plattform-Bezeichnungen und weist unbekannte ab', () => {
    expect(normalizePlatform('YouTube Shorts')).toBe('youtube_shorts');
    expect(normalizePlatform('Instagram Reels')).toBe('instagram');
    expect(normalizePlatform('linkedin')).toBe('linkedin');
    expect(normalizePlatform('TikTok')).toBe('tiktok');
    expect(normalizePlatform('FB')).toBe('facebook');
    expect(normalizePlatform('MySpace')).toBeNull();
  });

  it('liest KI-Antworten aus Markdown-Blöcken, mappt clip_nr und staffelt Termine', () => {
    const raw = `Hier ist euer Paket:\n\`\`\`json\n{
      "video_prompts": [
        {"clip_nr": 1, "prompt": "9:16 Hook in den ersten 3s"},
        {"clip_nr": 99, "prompt": "existiert nicht"}
      ],
      "posts": [
        {"clip_nr": 1, "plattform": "linkedin", "tag_offset": 0, "aufhaenger": "Algorithmus-These", "text": "Kurze Einordnung", "hashtags": "#KI"},
        {"clip_nr": 2, "plattform": "Instagram Reels", "tag_offset": 2, "aufhaenger": "Reel-Start", "text": "Speichern!", "hashtags": "#Podcast"},
        {"clip_nr": 1, "plattform": "myspace", "tag_offset": 5, "aufhaenger": "Ignorieren", "text": "Ungültig"}
      ]
    }\n\`\`\``;
    const parsed = parseSocialResult(raw, [{ id: 'clip-a' }, { id: 'clip-b' }], '2027-01-12');
    expect(parsed.videoPrompts).toEqual([{ clipId: 'clip-a', prompt: '9:16 Hook in den ersten 3s' }]);
    expect(parsed.posts).toEqual([
      {
        clip_id: 'clip-a',
        platform: 'linkedin',
        scheduled_date: '2027-01-12',
        hook: 'Algorithmus-These',
        body: 'Kurze Einordnung',
        hashtags: '#KI',
      },
      {
        clip_id: 'clip-b',
        platform: 'instagram',
        scheduled_date: '2027-01-14',
        hook: 'Reel-Start',
        body: 'Speichern!',
        hashtags: '#Podcast',
      },
    ]);
  });

  it('schützt bei erneutem KI-Lauf geplante/veröffentlichte Posts und ausgefüllte Video-Prompts', async () => {
    const updatedClips: Record<string, unknown>[] = [];
    const removedIds: string[] = [];
    const insertedPosts: Record<string, unknown>[] = [];

    const mockRepo: Repo = {
      ...apiRepo,
      async update(_table, eq, patch) {
        updatedClips.push({ eq, patch });
        return {} as never;
      },
      async remove(_table, eq) {
        removedIds.push(String(eq.id));
      },
      async insertMany(_table, rows) {
        insertedPosts.push(...rows);
      },
    };
    setRepo(mockRepo);
    try {
      const topic = { id: 't-33', publish_date: '2027-01-12' } as StudioTopic;
      const clips = [
        { id: 'c-1', video_prompt: 'Handgeschriebener Prompt bleibt!' },
        { id: 'c-2', video_prompt: null },
      ] as StudioClip[];
      const existing = [
        { id: 'p-draft', status: 'entwurf' },
        { id: 'p-planned', status: 'geplant' },
        { id: 'p-live', status: 'veroeffentlicht' },
      ] as StudioSocialPost[];
      const run = {
        id: 'run-1',
        status: 'fertig',
        result: JSON.stringify({
          video_prompts: [
            { clip_nr: 1, prompt: 'KI wollte c-1 überschreiben' },
            { clip_nr: 2, prompt: 'Neuer Prompt für c-2' },
          ],
          posts: [
            { clip_nr: 2, plattform: 'youtube_shorts', tag_offset: 0, aufhaenger: 'Short-Titel', text: 'Beschreibung' },
          ],
        }),
      } as StudioRun;

      const summary = await applySocialRun(topic, run, clips, existing);
      expect(summary).toEqual({ promptsSet: 1, promptsPreserved: 1, postsCreated: 1, postsPreserved: 2 });
      expect(updatedClips).toEqual([{ eq: { id: 'c-2' }, patch: { video_prompt: 'Neuer Prompt für c-2' } }]);
      expect(removedIds).toEqual(['p-draft']);
      expect(insertedPosts).toHaveLength(1);
      expect(insertedPosts[0]).toMatchObject({ topic_id: 't-33', clip_id: 'c-2', platform: 'youtube_shorts', status: 'entwurf' });
    } finally {
      setRepo(apiRepo);
    }
  });

  it('bewertet 7-Tage-Abrufe gegen den Median und erkennt fällige Messungen', () => {
    const archive = [{ views_first_7_days: 10 }, { views_first_7_days: 14 }, { views_first_7_days: 24 }, { views_first_7_days: null }];
    const due = evaluateViews7d({ publish_date: '2027-01-12', views_first_7_days: null }, archive, '2027-01-19');
    expect(due).toEqual({ median: 14, rating: null, dueReminder: true });

    const notYet = evaluateViews7d({ publish_date: '2027-01-12', views_first_7_days: null }, archive, '2027-01-18');
    expect(notYet.dueReminder).toBe(false);

    const strong = evaluateViews7d({ publish_date: '2027-01-12', views_first_7_days: 22 }, archive, '2027-01-20');
    expect(strong).toEqual({ median: 14, rating: 'pushen', dueReminder: false });
  });

  it('sortiert Kalender-Beiträge nach Datum, erkennt Überfälligkeit und formatiert Copy-Text', () => {
    const list = [
      { id: '1', scheduled_date: null, platform: 'linkedin' as const, status: 'entwurf' as const },
      { id: '2', scheduled_date: '2027-01-14', platform: 'instagram' as const, status: 'geplant' as const },
      { id: '3', scheduled_date: '2027-01-10', platform: 'youtube_shorts' as const, status: 'geplant' as const },
    ];
    expect(sortCalendarPosts(list).map(p => p.id)).toEqual(['3', '2', '1']);
    expect(isPostOverdue(list[2], '2027-01-12')).toBe(true);
    expect(isPostOverdue({ ...list[2], status: 'veroeffentlicht' }, '2027-01-12')).toBe(false);
    expect(formatPostForCopy({ hook: 'These', body: 'Inhalt', hashtags: '#KI' })).toBe('These\n\nInhalt\n\n#KI');
  });
});

import { activePlatforms, activePlatformsText, buildSocialExportPayload, saveClipVideoUrl } from '../src/studio/social';
import { parseSocialWebhookResponse, SOCIAL_WEBHOOK_SCHEMA } from '../shared/studioSocialWebhook';

describe('Aktive Kanäle', () => {
  it('nimmt die Einstellung, sonst die Kanäle aus dem Plan', () => {
    expect(activePlatforms(null)).toEqual(['tiktok', 'instagram', 'facebook']);
    expect(activePlatforms({ active_platforms: ['linkedin', 'quatsch'] })).toEqual(['linkedin']);
    expect(activePlatformsText({ active_platforms: ['tiktok'] })).toBe('tiktok (TikTok)');
  });
});

describe('Cloud-Video-Links & offene Webhook-Schnittstelle (z. B. n8n)', () => {
  it('prüft http(s) beim Speichern des Cloud-Video-Links am Clip', async () => {
    let savedPatch: Record<string, unknown> | null = null;
    setRepo({
      ...apiRepo,
      async update(_table, _eq, patch) {
        savedPatch = patch;
        return { id: 'c-1', ...patch } as never;
      },
    });
    try {
      await expect(saveClipVideoUrl('c-1', 'ftp://drive.example/video.mp4')).rejects.toThrow(/http/);
      await saveClipVideoUrl('c-1', '  https://drive.google.com/file/d/abc/view  ');
      expect(savedPatch).toEqual({ video_url: 'https://drive.google.com/file/d/abc/view' });
      await saveClipVideoUrl('c-1', '   ');
      expect(savedPatch).toEqual({ video_url: null });
    } finally {
      setRepo(apiRepo);
    }
  });

  it('baut das offene Webhook-JSON inkl. Cloud-Video-Link und liest Rückmeldungen', () => {
    const topic = {
      id: 't-33',
      episode_number: 33,
      title: 'Der Algorithmus erzieht dich',
      publish_date: '2027-01-12',
    } as StudioTopic;
    const clips = [
      {
        id: 'c-1',
        headline: 'TikTok-Aufmerksamkeit',
        start_ms: 15000,
        end_ms: 48000,
        quote: 'Drei Sekunden entscheiden.',
        video_url: 'https://1drv.ms/v/s!BeispielVideo',
      },
    ] as StudioClip[];
    const posts = [
      {
        id: 'p-1',
        clip_id: 'c-1',
        platform: 'tiktok',
        status: 'entwurf',
        scheduled_date: '2027-01-12',
        hook: '3 Sekunden!',
        body: 'Wie stark formt uns der Feed?',
        hashtags: '#KI #TikTok',
      },
    ] as StudioSocialPost[];

    const payload = buildSocialExportPayload(topic, posts, clips);
    expect(payload.schema).toBe(SOCIAL_WEBHOOK_SCHEMA);
    expect(payload.topic).toEqual({
      id: 't-33',
      episode_number: 33,
      title: 'Der Algorithmus erzieht dich',
      publish_date: '2027-01-12',
    });
    expect(payload.posts).toHaveLength(1);
    expect(payload.posts[0]).toMatchObject({
      id: 'p-1',
      platform: 'tiktok',
      platform_label: 'TikTok',
      copy_text: '3 Sekunden!\n\nWie stark formt uns der Feed?\n\n#KI #TikTok',
      clip: {
        id: 'c-1',
        video_url: 'https://1drv.ms/v/s!BeispielVideo',
      },
    });

    const updates = parseSocialWebhookResponse(
      {
        results: [
          { post_id: 'p-1', status: 'veroeffentlicht', published_url: 'https://www.tiktok.com/@zir/video/123' },
          { post_id: 'unbekannt', status: 'geplant' },
          { post_id: 'p-1', status: 'entwurf' },
        ],
      },
      new Set(['p-1']),
    );
    expect(updates).toEqual([
      { post_id: 'p-1', status: 'veroeffentlicht', published_url: 'https://www.tiktok.com/@zir/video/123' },
    ]);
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
