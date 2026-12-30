import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';

/** Teilt den Link zur Folge: mit dem Menü des Geräts, sonst in die Zwischenablage. */
export default function ShareButton({ episode, title, className = '' }: { episode: number; title: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = `${window.location.origin}/episode/${episode}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // Menü geschlossen: nichts tun. Sonst bleibt das Kopieren.
        if ((error as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Link zum Kopieren:', url);
    }
  };

  const Icon = copied ? Check : Share2;
  return (
    <button
      type="button"
      onClick={share}
      aria-label={`Folge ${episode} teilen`}
      className={`inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${className}`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span aria-live="polite">{copied ? 'Link kopiert' : 'Teilen'}</span>
    </button>
  );
}
