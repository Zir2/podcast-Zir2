import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Circle, CircleDot, Loader2 } from 'lucide-react';
import { loadStudio } from './studioService';
import { STATUS_LABELS, StudioApproval, StudioMember, StudioTopic, summarizeApprovals } from './types';
import { AiSettings, loadFacts, loadGuides, loadPackage, loadSettings, monthCostUsd } from './ai';
import { loadSegments } from './transcript';
import { loadClips, PackageExtra } from './post';
import { loadSocialPosts } from './social';
import { useCurrentMemberId } from './useCurrentMember';
import TopicEditor from './TopicEditor';
import PreparationStep from './steps/PreparationStep';
import RecordingStep from './steps/RecordingStep';
import PublishStep from './steps/PublishStep';
import SocialStep from './steps/SocialStep';
import { errorText } from './steps/ui';
import GuestsPanel from './steps/GuestsPanel';
import { consentBlock, loadGuests, type StudioGuest } from './guests';
import { firstOpenStep, STEPS, stepStates, type StepFacts, type StepKey, type StepState } from './steps/progress';

const ICON: Record<StepState, JSX.Element> = {
  fertig: <Check className="h-4 w-4 text-emerald-400" />,
  angefangen: <CircleDot className="h-4 w-4 text-amber-300" />,
  offen: <Circle className="h-4 w-4 text-slate-500" />,
  spaeter: <Circle className="h-4 w-4 text-slate-700" />,
};

export default function EpisodePage() {
  const { topicId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [topics, setTopics] = useState<StudioTopic[]>([]);
  const [members, setMembers] = useState<StudioMember[]>([]);
  const [approvals, setApprovals] = useState<StudioApproval[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [spent, setSpent] = useState(0);
  const [facts, setFacts] = useState<Omit<StepFacts, 'approval' | 'status'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currentMemberId = useCurrentMemberId(members);
  const [guests, setGuests] = useState<StudioGuest[]>([]);
  const block = useMemo(() => consentBlock(guests), [guests]);

  const topic = topics.find(t => t.id === topicId) ?? null;
  const archive = useMemo(() => topics.filter(t => t.status === 'veroeffentlicht'), [topics]);

  const refreshFacts = useCallback(async () => {
    const [p, f, s, c, sp, g, gd] = await Promise.all([
      loadPackage(topicId), loadFacts(topicId), loadSegments(topicId), loadClips(topicId), loadSocialPosts(topicId), loadGuests(topicId),
      loadGuides(topicId).catch(() => []),
    ]);
    setGuests(g);
    const pkg = p as (typeof p & Partial<PackageExtra>) | null;
    const approved = c.filter(x => x.status === 'freigegeben');
    setFacts({
      hasGuide: !!pkg?.guide?.trim() || gd.some(x => x.guide.trim()),
      facts: f.length,
      unchecked: f.filter(x => x.status === 'ungeprueft').length,
      segments: s.length,
      hasShownotes: !!(pkg?.description?.trim() || pkg?.chapters?.trim()),
      clips: c.length,
      clipsApproved: approved.length,
      clipsWithPrompt: approved.filter(x => !!x.video_prompt?.trim()).length,
      socialPosts: sp.length,
      socialScheduled: sp.filter(x => x.status === 'geplant' || x.status === 'veroeffentlicht').length,
    });
  }, [topicId]);

  useEffect(() => {
    (async () => {
      try {
        const [studio, s, c] = await Promise.all([loadStudio(), loadSettings(), monthCostUsd()]);
        setTopics(studio.topics); setMembers(studio.members); setApprovals(studio.approvals);
        setSettings(s); setSpent(c);
        await refreshFacts();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshFacts]);

  const states = useMemo(() => (topic && facts ? stepStates({
    ...facts, status: topic.status, approval: summarizeApprovals(topic.id, members, approvals), consentBlocked: block.blocked,
  }) : null), [topic, facts, members, approvals, block.blocked]);

  const urlStep = params.get('schritt') as StepKey | null;
  const step = urlStep ?? (states ? firstOpenStep(states) : 'thema');
  const go = (k: StepKey) => setParams({ schritt: k }, { replace: true });

  useEffect(() => {
    if (!loading && topic && states && !urlStep) {
      setParams({ schritt: firstOpenStep(states) }, { replace: true });
    }
  }, [loading, topic, states, urlStep, setParams]);
  const refreshSpent = async () => setSpent(await monthCostUsd());

  if (loading) {
    return <div className="min-h-screen bg-page-bg flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>;
  }

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <main className="w-full px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Alle Themen
        </Link>
        {!topic || !states ? <p className="text-rose-200">{error ?? 'Thema nicht gefunden.'}</p> : (<>
          <div>
            <p className="text-sm text-slate-400">{STATUS_LABELS[topic.status]}</p>
            <h1 className="text-2xl md:text-3xl font-bold">
              {topic.episode_number !== null && <span className="text-slate-500 mr-2">#{topic.episode_number}</span>}{topic.title}
            </h1>
          </div>

          <nav aria-label="Schritte der Folge" className="overflow-x-auto">
            <ol className="flex min-w-max gap-2" data-testid="stepper">
              {STEPS.map((s, i) => (
                <li key={s.key}>
                  <button onClick={() => go(s.key)} aria-current={step === s.key ? 'step' : undefined}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${step === s.key ? 'border-cyan-400 bg-cyan-400/10' : 'border-white/10 hover:border-white/25'}`}>
                    {ICON[states[s.key]]}
                    <span>
                      <span className="block text-sm font-medium">{i + 1}. {s.label}</span>
                      <span className="block text-[11px] text-slate-400">{states[s.key] === 'spaeter' ? 'kommt bald' : s.hint}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          {step === 'thema' && (<>
            <TopicEditor topic={topic} members={members} approvals={approvals} currentMemberId={currentMemberId} archive={archive}
              onClose={() => navigate('/admin/studio')}
              onSaved={t => setTopics(l => l.map(x => (x.id === t.id ? t : x)))}
              onDeleted={() => navigate('/admin/studio')}
              onApprovalChanged={change => setApprovals(list => {
                const rest = list.filter(a => !(a.topic_id === change.topic_id && a.member_id === change.member_id));
                return 'removed' in change ? rest : [...rest, change];
              })} />
            <GuestsPanel topicId={topic.id} onChanged={setGuests} />
          </>)}
          {step === 'vorbereitung' && (
            <PreparationStep topic={topic} archive={archive} members={members} currentMemberId={currentMemberId} settings={settings} spent={spent} onSpentChanged={refreshSpent} onChanged={refreshFacts} />
          )}
          {step === 'aufnahme' && (
            <RecordingStep
              topic={topic}
              archive={archive}
              speakers={members.length ? members.map(m => m.name) : ['Patrick', 'Tobias']}
              onChanged={refreshFacts}
              onNextStep={() => go('veroeffentlichen')}
            />
          )}
          {/* Gäste mit Einwilligungsformular auch bei der Aufnahme, damit man sie dort findet */}
          {step === 'aufnahme' && <GuestsPanel topicId={topic.id} onChanged={setGuests} />}
          {step === 'veroeffentlichen' && (
            <PublishStep topic={topic} settings={settings} spent={spent} onSpentChanged={refreshSpent} onChanged={refreshFacts} consentReason={block.reason} />
          )}
          {step === 'social' && (
            <SocialStep
              topic={topic}
              archive={archive}
              settings={settings}
              spent={spent}
              onSpentChanged={refreshSpent}
              onChanged={refreshFacts}
              onTopicUpdated={t => setTopics(l => l.map(x => (x.id === t.id ? t : x)))}
              consentReason={block.reason}
            />
          )}
        </>)}
      </main>
    </div>
  );
}
