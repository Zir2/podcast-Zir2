import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, Search } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import { useDebounce } from '../hooks/useDebounce';
import { ArchiveEpisode, loadArchive, searchArchive } from './archive';

export default function ArchivePage() {
  const [episodes, setEpisodes] = useState<ArchiveEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const q = useDebounce(query, 250);

  useEffect(() => {
    loadArchive().then(setEpisodes).catch(e => setError(e?.message ?? 'Laden fehlgeschlagen')).finally(() => setLoading(false));
  }, []);

  const hits = useMemo(() => searchArchive(episodes, q), [episodes, q]);
  const withTranscript = episodes.filter(e => e.transcript.trim()).length;

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <AdminNav />
      <main className="mx-auto max-w-5xl px-4 md:px-8 py-8 space-y-6">
        <Link to="/admin/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Alle Themen
        </Link>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">In alten Folgen suchen</h1>
          <p className="text-slate-400 mt-1 text-sm">
            Durchsucht Titel, Beschreibung und Transkript aller {episodes.length} Folgen ({withTranscript} mit Transkript).
            Mehrere Wörter müssen alle vorkommen; "in Anführungszeichen" sucht die genaue Wortfolge.
          </p>
        </div>
        <label className="relative block">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder='z. B. Robotaxi oder "Made in Germany"'
            className="w-full rounded-lg bg-slate-800/80 border border-white/10 pl-9 pr-3 py-2.5 text-white focus:outline-none focus:border-cyan-400" />
        </label>
        {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-10 w-10 animate-spin text-cyan-400" /></div>
        ) : q.trim() ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-400">{hits.length === 0 ? 'Keine Treffer.' : `${hits.length} Folgen gefunden`}</p>
            {hits.map(h => (
              <article key={h.episode.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <a href={`/episode/${h.episode.number}`} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-cyan-300">
                    <span className="text-slate-500 mr-2">#{h.episode.number}</span>{h.episode.title}
                  </a>
                  <span className="text-xs text-slate-400">{h.count}× · {h.episode.date.split('-').reverse().join('.')}</span>
                </div>
                <ul className="mt-2 space-y-1">
                  {h.snippets.map((s, i) => <li key={i} className="text-sm text-slate-300">{s}</li>)}
                </ul>
              </article>
            ))}
          </div>
        ) : null}
      </main>
    </div>
  );
}
