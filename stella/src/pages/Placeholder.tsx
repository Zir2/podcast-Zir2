import { card } from '../ui.ts';

// Platzhalter fuer Bereiche, die in einer spaeteren Etappe gebaut werden.
export function Placeholder({ title, stage }: { title: string; stage?: number }) {
  return (
    <section className={card}>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted-foreground">
        {stage ? `Dieser Bereich kommt in Etappe ${stage}.` : 'Diese Seite gibt es nicht.'}
      </p>
    </section>
  );
}
