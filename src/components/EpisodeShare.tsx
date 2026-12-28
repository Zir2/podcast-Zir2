import { useState } from 'react';
import { Check, Copy, ExternalLink, Facebook, Linkedin, Mail, MessageCircle, Send, Share2 } from 'lucide-react';

/** Öffentliche Adresse der Webseite; geteilt wird immer die echte Folgenseite, nicht localhost. */
const SITE_URL = 'https://www.zukunft-ist-relativ.de';

const episodeUrl = (number: number) => `${SITE_URL}/episode/${number}`;

interface Props {
  number: number;
  title: string;
}

/**
 * Direkter Link zur Folge auf der Webseite plus Teilen-Knöpfe.
 * Die Knöpfe öffnen nur die Teilen-Seite des Dienstes, gesendet wird dort von euch selbst.
 */
export default function EpisodeShare({ number, title }: Props) {
  const url = episodeUrl(number);
  // Titel tragen teils schon „#15 …“ vorne, das nicht doppeln
  const plainTitle = title.replace(/^#\d+\s*[:–-]?\s*/, '');
  const text = `Folge #${number}: ${plainTitle} – Zukunft ist relativ, der KI-Podcast`;
  const [copied, setCopied] = useState(false);
  const e = encodeURIComponent;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Link kopieren:', url);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const shareNative = () => navigator.share({ title: plainTitle, text, url }).catch(() => undefined);

  const targets = [
    { label: 'WhatsApp', icon: MessageCircle, href: `https://wa.me/?text=${e(`${text}\n${url}`)}` },
    { label: 'Facebook', icon: Facebook, href: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
    { label: 'LinkedIn', icon: Linkedin, href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}` },
    { label: 'X', icon: Send, href: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}` },
    { label: 'Telegram', icon: Send, href: `https://t.me/share/url?url=${e(url)}&text=${e(text)}` },
    { label: 'E-Mail', icon: Mail, href: `mailto:?subject=${e(text)}&body=${e(`${text}\n\n${url}`)}` },
  ];

  const btn = 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/10 bg-slate-900/60 px-3 py-2 text-sm text-slate-200 hover:border-cyan-400/60 hover:text-white';

  return (
    <div className="mb-6 rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4" data-testid="episode-share">
      <p className="mb-2 text-sm font-medium text-slate-300">Link zur Folge auf der Webseite</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input readOnly value={url} onFocus={ev => ev.currentTarget.select()} aria-label="Link zur Folge"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-900/60 px-3 py-2 font-mono text-sm text-cyan-200" />
        <div className="flex gap-2">
          <button type="button" onClick={copy} className={btn}>
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Kopiert' : 'Kopieren'}
          </button>
          <a href={url} target="_blank" rel="noreferrer" className={btn} title="Folgenseite öffnen">
            <ExternalLink className="h-4 w-4" /> Öffnen
          </a>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {canShare && (
          <button type="button" onClick={shareNative} className={`${btn} border-cyan-400/50 text-cyan-100`}>
            <Share2 className="h-4 w-4" /> Teilen …
          </button>
        )}
        {targets.map(t => (
          <a key={t.label} href={t.href} target="_blank" rel="noreferrer" className={btn}>
            <t.icon className="h-4 w-4" /> {t.label}
          </a>
        ))}
      </div>
      {canShare && (
        <p className="mt-2 text-xs text-slate-500">„Teilen …“ öffnet das Teilen-Menü des Geräts, z. B. für Instagram, Signal oder Threads.</p>
      )}
    </div>
  );
}
