import { errorText } from './errorText';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calendar, Check, Copy, ExternalLink, FolderOpen, Plus, Send, Trash2 } from 'lucide-react';
import { AiSettings, loadPackage, loadRuns, StudioPackage, StudioRun } from '../ai';
import { loadClips, PackageExtra, StudioClip } from '../post';
import RunControls from '../RunControls';
import { AutoSave } from '../AutoSave';
import PostResult from './PostResult';
import {
  addDaysIso,
  applySocialRun,
  buildSocialExportPayload,
  createSocialPost,
  createSocialRun,
  deleteSocialPost,
  evaluateViews7d,
  formatPostForCopy,
  isPostOverdue,
  loadSocialPosts,
  loadSocialWebhookConfig,
  PLATFORM_LABELS,
  publishSocialPosts,
  saveClipVideoPrompt,
  saveClipVideoUrl,
  SOCIAL_STATUS_LABELS,
  SocialPlatform,
  SocialStatus,
  sortCalendarPosts,
  StudioSocialPost,
  updateSocialPost,
  activePlatforms,
} from '../social';
import { updateTopic } from '../studioService';
import { fmtTime } from '../transcript';
import type { StudioTopic, TopicDraft } from '../types';
import ToastMessages from './ToastMessages';
import { Notice, Tabs } from '../ui';
import { confirmDialog } from '../ui/confirm';
import { buttonClass, iconButtonClass, linkClass, fieldClass, labelClass, cardClass, sectionTitleClass } from '../ui/styles';

type Pkg = (StudioPackage & Partial<PackageExtra>) | null;

const STATUS_STYLE: Record<SocialStatus, string> = {
  entwurf: 'border-studio-line',
  geplant: 'border-studio-accent/40 bg-studio-accent/10',
  veroeffentlicht: 'border-studio-ok/40 bg-studio-ok/10',
};

const RATING_TEXT = {
  pushen: { badge: 'bg-studio-ok/10 text-studio-ok border-studio-ok/40', text: 'Über eurem Mittelwert – solches Thema pushen' },
  halten: { badge: 'bg-studio-field text-studio-ink border-studio-line', text: 'Im Normalbereich – Thema trägt stabil' },
  pausieren: { badge: 'bg-studio-wait/10 text-studio-wait border-studio-wait/40', text: 'Unter eurem Mittelwert – Winkel schärfen oder pausieren' },
} as const;

function toTopicDraft(t: StudioTopic): TopicDraft {
  return {
    episode_number: t.episode_number,
    title: t.title,
    status: t.status,
    recording_date: t.recording_date,
    publish_date: t.publish_date,
    summary: t.summary,
    notes: t.notes,
    duration_minutes: t.duration_minutes,
    transcript_state: t.transcript_state,
    views_first_7_days: t.views_first_7_days,
  };
}

interface Props {
  topic: StudioTopic;
  archive: StudioTopic[];
  settings: AiSettings | null;
  onChanged: () => void;
  onTopicUpdated: (topic: StudioTopic) => void;
  /** Fehlende oder widerrufene Gast-Einwilligung: sperrt die KI-Erstellung */
  consentReason?: string | null;
}

/** Schritt 5: 9:16-Video-Prompts, Social-Media-Beiträge und 7-Tage-Abrufe. */
export default function SocialStep({
  topic, archive, settings, onChanged, onTopicUpdated, consentReason,
}: Props) {
  const [area, setArea] = useState<'videos' | 'beitraege' | 'erfolg'>('videos');
  const [clips, setClips] = useState<StudioClip[]>([]);
  const [pkg, setPkg] = useState<Pkg>(null);
  const [posts, setPosts] = useState<StudioSocialPost[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [promptEdits, setPromptEdits] = useState<Record<string, string>>({});
  const [videoUrlEdits, setVideoUrlEdits] = useState<Record<string, string>>({});
  const [webhookConfigured, setWebhookConfigured] = useState(false);
  const [postEdits, setPostEdits] = useState<Record<string, {
    platform: SocialPlatform;
    scheduled_date: string;
    clip_id: string;
    hook: string;
    body: string;
    hashtags: string;
  }>>({});
  const [viewsInput, setViewsInput] = useState(topic.views_first_7_days !== null ? String(topic.views_first_7_days) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setViewsInput(topic.views_first_7_days !== null ? String(topic.views_first_7_days) : '');
  }, [topic.id, topic.views_first_7_days]);

  const syncEdits = (clipList: StudioClip[], postList: StudioSocialPost[]) => {
    setPromptEdits(Object.fromEntries(clipList.map(c => [c.id, c.video_prompt ?? ''])));
    setVideoUrlEdits(Object.fromEntries(clipList.map(c => [c.id, c.video_url ?? ''])));
    setPostEdits(Object.fromEntries(postList.map(p => [p.id, {
      platform: p.platform,
      scheduled_date: p.scheduled_date ?? '',
      clip_id: p.clip_id ?? '',
      hook: p.hook ?? '',
      body: p.body,
      hashtags: p.hashtags ?? '',
    }])));
  };

  const reload = useCallback(async () => {
    const [c, p, s, r, wh] = await Promise.all([
      loadClips(topic.id),
      loadPackage(topic.id),
      loadSocialPosts(topic.id),
      loadRuns(topic.id),
      loadSocialWebhookConfig(),
    ]);
    setClips(c);
    setPkg(p as Pkg);
    setPosts(s);
    setRuns(r);
    setWebhookConfigured(wh.configured);
    syncEdits(c, s);
  }, [topic.id]);

  useEffect(() => {
    reload().catch(e => setError(errorText(e)));
  }, [reload]);

  const approvedClips = useMemo(() => clips.filter(c => c.status === 'freigegeben'), [clips]);
  const sortedPosts = useMemo(() => sortCalendarPosts(posts), [posts]);
  const openLocalRun = useMemo(
    () => runs.find(r => r.kind === 'social' && r.mode === 'lokal' && r.status === 'offen') ?? null,
    [runs],
  );
  const eval7d = useMemo(() => evaluateViews7d(topic, archive), [topic, archive]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(curr => (curr === id ? null : curr)), 2000);
  };

  const handleAddPost = () => act(async () => {
    const offsets = [0, 2, 5];
    const scheduled = addDaysIso(topic.publish_date, offsets[posts.length % offsets.length]);
    const created = await createSocialPost(topic.id, {
      platform: activePlatforms(settings)[posts.length % activePlatforms(settings).length],
      scheduled_date: scheduled,
      clip_id: approvedClips[0]?.id ?? null,
      hook: '',
      body: '',
      hashtags: '',
    });
    const next = [...posts, created];
    setPosts(next);
    syncEdits(clips, next);
    setNotice('Neuer Beitrag angelegt.');
  });

  const handleAutoSchedule = () => act(async () => {
    if (!topic.publish_date) return;
    const offsets = [0, 2, 5];
    const unscheduled = sortedPosts.filter(p => !p.scheduled_date);
    const updated: StudioSocialPost[] = [];
    for (let i = 0; i < unscheduled.length; i++) {
      const date = addDaysIso(topic.publish_date, offsets[i % offsets.length]);
      updated.push(await updateSocialPost(unscheduled[i].id, { scheduled_date: date }));
    }
    const map = new Map(updated.map(u => [u.id, u]));
    const next = posts.map(p => map.get(p.id) ?? p);
    setPosts(next);
    syncEdits(clips, next);
    setNotice(`${updated.length} Termine ab Veröffentlichung gestaffelt.`);
  });

  const parseViews = (raw: string) => {
    const t = raw.trim();
    if (t === '') return null;
    const n = Number(t);
    if (!Number.isInteger(n) || n < 0) throw new Error('Abrufe bitte als ganze Zahl ab 0 eintragen.');
    return n;
  };
  const saveViews = async (raw: string) => {
    const draft = toTopicDraft(topic);
    draft.views_first_7_days = parseViews(raw);
    onTopicUpdated(await updateTopic(topic.id, draft));
  };
  const markTopicPublished = () => act(async () => {
    const draft = toTopicDraft(topic);
    draft.status = 'veroeffentlicht';
    onTopicUpdated(await updateTopic(topic.id, draft));
    setNotice('Folge steht jetzt auf „Veröffentlicht“.');
  });

  const promptsReady = approvedClips.filter(c => !!c.video_prompt?.trim()).length;
  const videosLinked = approvedClips.filter(c => !!c.video_url?.trim()).length;
  const scheduledCount = posts.filter(p => p.status === 'geplant' || p.status === 'veroeffentlicht').length;
  const sendablePosts = useMemo(() => sortedPosts.filter(p => p.status !== 'veroeffentlicht'), [sortedPosts]);
  const clipById = useMemo(() => new Map(clips.map(c => [c.id, c])), [clips]);
  const hasUnscheduled = !!topic.publish_date && posts.some(p => !p.scheduled_date);
  const cloudFolderUrl = settings?.cloud_folder_url?.trim() || null;

  const handlePublishWebhook = (postIds?: string[]) => act(async () => {
    const res = await publishSocialPosts(topic.id, postIds);
    await reload();
    setNotice(
      `${res.sent} ${res.sent === 1 ? 'Beitrag' : 'Beiträge'} an den Webhook (n8n) übergeben` +
      (res.updated > 0 ? ` (${res.updated} Status/Links aktualisiert).` : '.'),
    );
  });

  return (
    <div className="space-y-6">
      {consentReason && (
        <Notice kind="error">
          Gesperrt: {consentReason} Im Schritt „Thema“ die Einwilligung eintragen.
        </Notice>
      )}
      <ToastMessages error={error} notice={notice} />

      {approvedClips.length === 0 && (
        <Notice kind="warning">
          Im Schritt „Veröffentlichen“ ist noch kein Clip auf „Nehmen“ gesetzt. Sobald mindestens ein Clip freigegeben ist,
          erstellt die KI daraus die 9:16-Video-Prompts und Social-Media-Beiträge.
        </Notice>
      )}

      {/* 1. KI-Knopf & Video-Prompts pro freigegebenem Clip */}
      <Tabs label="Bereiche von Social Media" active={area} onChange={setArea}
        items={[
          { key: 'videos', label: 'Videos', count: approvedClips.length },
          { key: 'beitraege', label: 'Beiträge', count: posts.length },
          { key: 'erfolg', label: 'Erfolg' },
        ]} />

      <section className={cardClass} hidden={area !== 'videos'}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className={sectionTitleClass}>Video-Prompts & Cloud-Videos für eure Clips (9:16)</h2>
            <p className="text-xs text-studio-muted mt-0.5">
              {promptsReady} von {approvedClips.length} freigegebenen Clips mit Video-Prompt · {videosLinked} mit Cloud-Video verknüpft
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {cloudFolderUrl ? (
              <a
                href={cloudFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="cloud-folder-button"
                className={buttonClass('secondary', '', 'sm')}>
                <FolderOpen className="h-3.5 w-3.5" /> Cloud-Ordner öffnen
              </a>
            ) : (
              <Link
                to="/admin/studio/einstellungen"
                className={linkClass}>
                <FolderOpen className="h-3.5 w-3.5" /> Cloud-Ordner hinterlegen
              </Link>
            )}
          </div>
        </div>

        <RunControls
          label="Video-Prompts & Beiträge mit KI erstellen"
          settings={settings}
          disabled={approvedClips.length === 0 || !!consentReason}
          disabledHint={consentReason ? 'Gesperrt bis zur Einwilligung des Gasts.' : 'Erst im Schritt „Veröffentlichen“ mindestens einen Clip auf „Nehmen“ setzen.'}
          openLocalRun={openLocalRun}
          onError={setError}
          create={mode => createSocialRun(topic, approvedClips, pkg?.description ?? null, mode)}
          apply={async done => {
            const res = await applySocialRun(topic, done, approvedClips, posts);
            await reload();
            onChanged();
            const kept: string[] = [];
            if (res.promptsPreserved > 0) kept.push(`${res.promptsPreserved} vorhandener Video-Prompt blieb erhalten`);
            if (res.postsPreserved > 0) kept.push(`${res.postsPreserved} geplanter/veröffentlichter Beitrag blieb erhalten`);
            setNotice(
              `${res.promptsSet} Video-Prompts und ${res.postsCreated} Beitrags-Entwürfe übernommen` +
              (kept.length ? ` (${kept.join(', ')}).` : '.'),
            );
          }}
        />

        {approvedClips.length > 0 && (
          <ul className="space-y-3" data-testid="video-prompt-list">
            {approvedClips.map((c, idx) => {
              const current = promptEdits[c.id] ?? '';
              const currentVideoUrl = videoUrlEdits[c.id] ?? '';
              const validVideoUrl = /^https?:\/\//i.test(currentVideoUrl.trim()) ? currentVideoUrl.trim() : null;
              return (
                <li key={c.id} className="rounded-surface border border-studio-line bg-studio-page p-3 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-studio-ink text-sm">
                      Clip {idx + 1}: {c.headline ?? '(ohne Überschrift)'}
                      <span className="ml-2 text-xs font-normal text-studio-muted">
                        {c.start_ms !== null ? fmtTime(c.start_ms) : '?'}–{c.end_ms !== null ? fmtTime(c.end_ms) : '?'}
                      </span>
                    </p>
                    {current.trim() && (
                      <button
                        type="button"
                        onClick={() => copyText(`vp-${c.id}`, current.trim())}
                        className={linkClass}>
                        {copiedId === `vp-${c.id}` ? <Check className="h-3.5 w-3.5 text-studio-ok" /> : <Copy className="h-3.5 w-3.5" />}
                        Prompt kopieren
                      </button>
                    )}
                  </div>
                  {c.quote && <p className="text-xs text-studio-muted">Kernsatz: „{c.quote}“</p>}
                  <div>
                    <label className={labelClass} htmlFor={`vp-${c.id}`}>
                      9:16-Bildaufbau, B-Roll & Untertitel-Fokus <span className="normal-case">(leeren, falls die KI ihn neu schreiben soll)</span>
                    </label>
                    <textarea
                      id={`vp-${c.id}`}
                      rows={3}
                      className={fieldClass}
                      placeholder="Erste 3 Sekunden im Bild, B-Roll-/Schnitt-Idee, hervorgehobene Untertitel-Wörter, Überleitung zur Folge …"
                      value={current}
                      onChange={e => setPromptEdits(m => ({ ...m, [c.id]: e.target.value }))}
                    />
                  </div>
                  <AutoSave value={current.trim()} saved={(c.video_prompt ?? '').trim()}
                    save={async v => {
                      const saved = await saveClipVideoPrompt(c.id, v);
                      setClips(list => list.map(x => (x.id === saved.id ? saved : x)));
                    }} />
                  <div className="pt-1 border-t border-studio-line space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className={labelClass} htmlFor={`vu-${c.id}`}>
                        Fertiges Video in der Cloud <span className="normal-case">(Google Drive, OneDrive, Dropbox …)</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        {cloudFolderUrl && (
                          <a
                            href={cloudFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-studio-muted hover:text-studio-accent">
                            <FolderOpen className="h-3.5 w-3.5" /> Ordner öffnen
                          </a>
                        )}
                        {validVideoUrl && (
                          <a
                            href={validVideoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`clip-video-open-${c.id}`}
                            className={linkClass}>
                            <ExternalLink className="h-3.5 w-3.5" /> Video in Cloud öffnen
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id={`vu-${c.id}`}
                        className={`${fieldClass} flex-1 min-w-[14rem]`}
                        placeholder="https://drive.google.com/… oder https://1drv.ms/…"
                        value={currentVideoUrl}
                        onChange={e => setVideoUrlEdits(m => ({ ...m, [c.id]: e.target.value }))}
                      />
                      <AutoSave value={currentVideoUrl.trim()} saved={(c.video_url ?? '').trim()} className="self-center"
                        save={async v => {
                          const saved = await saveClipVideoUrl(c.id, v);
                          setClips(list => list.map(x => (x.id === saved.id ? saved : x)));
                        }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 2. Social-Media-Beiträge der Folge */}
      <section className={cardClass} hidden={area !== 'beitraege'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={sectionTitleClass}>Beiträge & Termine dieser Folge</h2>
            <p className="text-xs text-studio-muted mt-0.5">
              {scheduledCount} von {posts.length} Beiträgen geplant oder veröffentlicht
              {!topic.publish_date && ' · Tipp: Im Schritt „Thema“ ein Veröffentlichungsdatum eintragen, damit Termine automatisch gestaffelt werden'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {sortedPosts.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={busy || sendablePosts.length === 0 || !!consentReason}
                  title={
                    consentReason
                      ? 'Gesperrt bis zur Einwilligung des Gasts.'
                      : webhookConfigured
                        ? 'Sendet alle noch nicht veröffentlichten Beiträge samt Cloud-Video-Link an STUDIO_SOCIAL_WEBHOOK_URL'
                        : 'STUDIO_SOCIAL_WEBHOOK_URL in .env / Coolify setzen, um direkt an n8n zu senden'
                  }
                  onClick={() => handlePublishWebhook()}
                  data-testid="social-webhook-send"
                  className={buttonClass(webhookConfigured ? 'primary' : 'secondary')}>
                  <Send className="h-4 w-4" /> An Webhook senden (n8n)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = sendablePosts.length > 0 ? sendablePosts : sortedPosts;
                    const payload = buildSocialExportPayload(topic, target, clips);
                    void copyText('webhook-json', JSON.stringify(payload, null, 2));
                    setNotice('Schnittstellen-JSON (zir.social.publish.v1) in die Zwischenablage kopiert.');
                  }}
                  data-testid="social-webhook-copy"
                  className={buttonClass('secondary')}>
                  {copiedId === 'webhook-json' ? <Check className="h-4 w-4 text-studio-ok" /> : <Copy className="h-4 w-4" />}
                  Schnittstellen-JSON
                </button>
              </>
            )}
            {hasUnscheduled && (
              <button type="button" disabled={busy} onClick={handleAutoSchedule}
                className={buttonClass('secondary')}>
                <Calendar className="h-4 w-4" /> Termine ab Veröffentlichung staffeln
              </button>
            )}
            <button type="button" disabled={busy} onClick={handleAddPost}
              className={buttonClass('secondary')}>
              <Plus className="h-4 w-4" /> Eigener Beitrag
            </button>
          </div>
        </div>

        {sortedPosts.length === 0 ? (
          <p className="text-sm text-studio-muted py-4 text-center">
            Noch keine Beiträge vorhanden. Oben mit KI erstellen oder einen eigenen Beitrag anlegen.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="social-post-list">
            {sortedPosts.map(p => {
              const edit = postEdits[p.id] ?? {
                platform: p.platform,
                scheduled_date: p.scheduled_date ?? '',
                clip_id: p.clip_id ?? '',
                hook: p.hook ?? '',
                body: p.body,
                hashtags: p.hashtags ?? '',
              };
              const overdue = isPostOverdue(p);
              const isShorts = edit.platform === 'youtube_shorts';
              const linkedClip = edit.clip_id ? clipById.get(edit.clip_id) ?? null : null;
              const linkedVideoUrl = linkedClip?.video_url?.trim() || null;

              return (
                <li key={p.id} className={`rounded-surface border p-4 space-y-3 ${STATUS_STYLE[p.status]}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-studio-field px-2.5 py-0.5 text-xs font-medium text-studio-ink">
                        {PLATFORM_LABELS[edit.platform]}
                      </span>
                      <span className="text-xs text-studio-muted">{SOCIAL_STATUS_LABELS[p.status]}</span>
                      {linkedVideoUrl && (
                        <a
                          href={linkedVideoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonClass('secondary', '', 'sm')}>
                          <ExternalLink className="h-3 w-3" /> Clip-Video
                        </a>
                      )}
                      {overdue && (
                        <span className="rounded-full border border-studio-wait/40 bg-studio-wait/10 px-2 py-0.5 text-xs text-studio-wait">
                          Überfällig
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['entwurf', 'geplant', 'veroeffentlicht'] as SocialStatus[]).map(st => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy || p.status === st}
                          onClick={() => act(async () => {
                            const saved = await updateSocialPost(p.id, {
                              platform: edit.platform,
                              scheduled_date: edit.scheduled_date || null,
                              clip_id: edit.clip_id || null,
                              hook: edit.hook,
                              body: edit.body,
                              hashtags: edit.hashtags,
                              status: st,
                            });
                            setPosts(list => list.map(x => (x.id === saved.id ? saved : x)));
                          })}
                          className={`rounded-control px-2.5 py-1 text-xs transition-colors ${
                            p.status === st
                              ? 'bg-studio-accent text-studio-on-accent font-medium'
                              : 'border border-studio-line text-studio-ink hover:bg-studio-field'
                          }`}>
                          {SOCIAL_STATUS_LABELS[st]}
                        </button>
                      ))}
                      {webhookConfigured && p.status !== 'veroeffentlicht' && !consentReason && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePublishWebhook([p.id])}
                          className={buttonClass('secondary', '', 'sm')}>
                          <Send className="h-3.5 w-3.5" /> Senden
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => copyText(`post-${p.id}`, formatPostForCopy(edit))}
                        className={buttonClass('secondary', '', 'sm')}>
                        {copiedId === `post-${p.id}` ? <Check className="h-3.5 w-3.5 text-studio-ok" /> : <Copy className="h-3.5 w-3.5" />}
                        Kopieren
                      </button>
                      <button
                        type="button"
                        aria-label="Beitrag löschen"
                        disabled={busy}
                        onClick={async () => (await confirmDialog('Beitrag wirklich löschen?')) && act(async () => {
                          await deleteSocialPost(p.id);
                          setPosts(list => list.filter(x => x.id !== p.id));
                        })}
                        className={iconButtonClass(true)}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {p.status === 'veroeffentlicht' && (
                    <PostResult post={p} onError={setError}
                      onSaved={saved => setPosts(list => list.map(x => (x.id === saved.id ? saved : x)))} />
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className={labelClass} htmlFor={`sp-plat-${p.id}`}>Kanal</label>
                      <select
                        id={`sp-plat-${p.id}`}
                        className={fieldClass}
                        value={edit.platform}
                        onChange={e => setPostEdits(m => ({ ...m, [p.id]: { ...edit, platform: e.target.value as SocialPlatform } }))}>
                        {Object.entries(PLATFORM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`sp-date-${p.id}`}>Geplant am</label>
                      <input
                        id={`sp-date-${p.id}`}
                        type="date"
                        className={fieldClass}
                        value={edit.scheduled_date}
                        onChange={e => setPostEdits(m => ({ ...m, [p.id]: { ...edit, scheduled_date: e.target.value } }))}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`sp-clip-${p.id}`}>Zugehöriger Clip</label>
                      <select
                        id={`sp-clip-${p.id}`}
                        className={fieldClass}
                        value={edit.clip_id}
                        onChange={e => setPostEdits(m => ({ ...m, [p.id]: { ...edit, clip_id: e.target.value } }))}>
                        <option value="">Kein fester Clip</option>
                        {approvedClips.map((c, idx) => (
                          <option key={c.id} value={c.id}>Clip {idx + 1}: {c.headline ?? '(ohne Überschrift)'}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className={labelClass} htmlFor={`sp-hook-${p.id}`}>
                      {isShorts ? 'Shorts-Titel' : 'Aufhänger / Erste Zeile'}
                      {isShorts && (
                        <span className={`ml-2 normal-case ${edit.hook.length > 60 ? 'text-studio-wait' : 'text-studio-muted'}`}>
                          ({edit.hook.length}/60 Zeichen)
                        </span>
                      )}
                    </label>
                    <input
                      id={`sp-hook-${p.id}`}
                      className={fieldClass}
                      value={edit.hook}
                      onChange={e => setPostEdits(m => ({ ...m, [p.id]: { ...edit, hook: e.target.value } }))}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor={`sp-body-${p.id}`}>Beitragstext</label>
                    <textarea
                      id={`sp-body-${p.id}`}
                      rows={4}
                      className={fieldClass}
                      value={edit.body}
                      onChange={e => setPostEdits(m => ({ ...m, [p.id]: { ...edit, body: e.target.value } }))}
                    />
                  </div>

                  <div>
                    <label className={labelClass} htmlFor={`sp-tags-${p.id}`}>Hashtags</label>
                    <input
                      id={`sp-tags-${p.id}`}
                      className={fieldClass}
                      placeholder="#KI #Gesellschaft"
                      value={edit.hashtags}
                      onChange={e => setPostEdits(m => ({ ...m, [p.id]: { ...edit, hashtags: e.target.value } }))}
                    />
                  </div>

                  <AutoSave
                    value={{ ...edit, hook: edit.hook.trim(), body: edit.body.trim(), hashtags: edit.hashtags.trim() }}
                    saved={{
                      platform: p.platform, scheduled_date: p.scheduled_date ?? '', clip_id: p.clip_id ?? '',
                      hook: (p.hook ?? '').trim(), body: p.body.trim(), hashtags: (p.hashtags ?? '').trim(),
                    }}
                    save={async v => {
                      const saved = await updateSocialPost(p.id, {
                        platform: v.platform,
                        scheduled_date: v.scheduled_date || null,
                        clip_id: v.clip_id || null,
                        hook: v.hook,
                        body: v.body,
                        hashtags: v.hashtags,
                      });
                      setPosts(list => list.map(x => (x.id === saved.id ? saved : x)));
                    }} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. Erfolg nach 7 Tagen (Spotify for Creators) */}
      <section className={cardClass} hidden={area !== 'erfolg'} data-testid="views-7d-card">
        <div>
          <h2 className={sectionTitleClass}>Erfolg nach 7 Tagen (Spotify for Creators)</h2>
          <p className="text-xs text-studio-muted mt-0.5">
            Maßstab ohne Bot-Verzerrung: eine Woche nach Veröffentlichung die Abrufe der ersten 7 Tage eintragen.
            Der Themenfinder lernt direkt aus dieser Zahl.
          </p>
        </div>

        {eval7d.dueReminder && (
          <Notice kind="warning">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-studio-wait" />
            <span>Die Veröffentlichung liegt mindestens 7 Tage zurück – jetzt die 7-Tage-Abrufe aus Spotify for Creators nachtragen.</span>
          </Notice>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <label className={labelClass} htmlFor="s-views7d">Abrufe erste 7 Tage</label>
            <input
              id="s-views7d"
              inputMode="numeric"
              className={fieldClass}
              placeholder="z. B. 21"
              value={viewsInput}
              onChange={e => setViewsInput(e.target.value)}
            />
          </div>

          <AutoSave value={viewsInput.trim()} saved={topic.views_first_7_days !== null ? String(topic.views_first_7_days) : ''}
            save={saveViews} className="pb-2" />

          {topic.status !== 'veroeffentlicht' && (
            <button type="button" disabled={busy} onClick={markTopicPublished}
              className={buttonClass('secondary')}>
              <Check className="h-4 w-4" /> Folge auf „Veröffentlicht“ setzen
            </button>
          )}
        </div>

        {eval7d.median !== null && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-studio-ink">
            <span>Mittelwert (Median) eurer bisherigen Folgen: <strong className="text-studio-ink">{eval7d.median} Abrufe</strong></span>
            {eval7d.rating && (
              <span className={`rounded-full border px-2.5 py-0.5 text-xs ${RATING_TEXT[eval7d.rating].badge}`}>
                {RATING_TEXT[eval7d.rating].text}
              </span>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
