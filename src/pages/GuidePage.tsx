import { Navigate, useParams } from 'react-router-dom';
import GuideBox from '../components/GuideBox';
import { GUIDES, type GuideId } from '../../shared/anleitungen.ts';

/** Bedienungsanleitung für Stella oder Postiz im Admin-Bereich (/admin/anleitung/:id). */
export default function GuidePage() {
  const { id } = useParams();
  if (id !== 'stella' && id !== 'postiz') return <Navigate to="/admin/anleitung/stella" replace />;
  const g = GUIDES[id as GuideId];
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 text-white md:p-8">
      <header>
        <h1 className="text-2xl font-bold md:text-3xl">Anleitung: {g.name}</h1>
      </header>
      <GuideBox id={g.id} open showFullLink={false} />
      {g.sections.map(s => (
        <section key={s.title} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
          <h2 className="mb-3 text-lg font-semibold">{s.title}</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-300">
            {s.points.map(p => <li key={p}>{p}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
