import { Link } from 'react-router-dom';
import { BookOpen, ChevronDown, Lightbulb } from 'lucide-react';
import { GUIDES, type GuideId } from '../../../shared/anleitungen.ts';

// Aufklappbare Box „Kurz erklärt“ (Inhalt aus shared/anleitungen.ts, gleiche Texte wie im Admin).
// Standardmaessig zu, damit sie im Alltag nicht stoert.
export function GuideBox({ id = 'stella', open = false, showFullLink = true }: { id?: GuideId; open?: boolean; showFullLink?: boolean }) {
  const g = GUIDES[id];
  return (
    <details open={open} className="group rounded-xl border border-primary/30 bg-primary/5" data-testid={`guide-box-${id}`}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-4 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <Lightbulb className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        Kurz erklärt: So geht es mit {g.name}
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 px-4 pb-4 text-sm text-muted-foreground">
        <p>{g.tagline}</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          {g.quick.map((step) => <li key={step}>{step}</li>)}
        </ol>
        {showFullLink && (
          <Link to="/anleitung" className="inline-flex items-center gap-1.5 text-primary underline-offset-2 hover:underline">
            <BookOpen className="h-4 w-4" aria-hidden /> Ganze Anleitung
          </Link>
        )}
      </div>
    </details>
  );
}
