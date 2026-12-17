import { PLATFORM_LABELS, PLATFORM_SHORT, POST_STATUS_LABELS, type Platform, type PostStatus } from '../../shared/planning.ts';
import { statusClasses } from '../data.ts';

// Kleine gemeinsame Bausteine der Stella-Seiten.

export function StatusChip({ status }: { status: PostStatus }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${statusClasses(status)}`}>{POST_STATUS_LABELS[status]}</span>;
}

// Farbe UND Kuerzel: Farbe allein hilft Farbenblinden nicht (Spec 5.2).
// Laufzeitfarben inline, nie als zusammengesetzte Klasse.
export function ChannelTag({ platform, color, name }: { platform: Platform | null; color?: string; name?: string }) {
  if (!platform) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-mono" title={name ? `${PLATFORM_LABELS[platform]}: ${name}` : PLATFORM_LABELS[platform]}>
      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color ?? 'rgb(var(--muted-foreground))' }} aria-hidden />
      {PLATFORM_SHORT[platform]}
    </span>
  );
}

export function ErrorText({ text }: { text: string }) {
  return text ? <p role="alert" className="text-sm text-danger">{text}</p> : null;
}

