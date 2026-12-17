import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { PLATFORM_LABELS, PLATFORM_SHORT, POST_STATUS_LABELS, type Platform, type PostStatus } from '../../shared/planning.ts';
import { statusClasses } from '../data.ts';
import { btnPrimary, btnSecondary } from '../ui.ts';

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


// Kopieren in die Zwischenablage mit kurzer Rueckmeldung am Knopf selbst.
export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'fail'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('fail');
    }
    window.setTimeout(() => setState('idle'), 2000);
  };
  return (
    <button type="button" className={className ?? btnSecondary} onClick={() => void copy()} disabled={!text}>
      {state === 'done' ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {state === 'done' ? 'Kopiert' : state === 'fail' ? 'Kopieren ging nicht' : label}
    </button>
  );
}

// Externer Link (Medium, Plattform). Nur http(s) - die API laesst nichts anderes zu.
export function ExternalButton({ href, label, primary }: { href: string; label: string; primary?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={primary ? btnPrimary : btnSecondary}>
      <ExternalLink className="h-4 w-4" aria-hidden /> {label}
    </a>
  );
}
