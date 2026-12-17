import { GUIDES } from '../../../shared/anleitungen.ts';
import { GuideBox } from '../components/GuideBox.tsx';
import { card } from '../ui.ts';

// Bedienungsanleitung fuer Stella (/anleitung), gleiche Texte wie im Admin der Webseite.
export function GuidePage() {
  const g = GUIDES.stella;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Anleitung</h1>
      </div>
      <GuideBox open showFullLink={false} />
      {g.sections.map((s) => (
        <section key={s.title} className={card}>
          <h2 className="mb-3 text-lg font-semibold">{s.title}</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            {s.points.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
