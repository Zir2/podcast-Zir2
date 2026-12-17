import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api } from '../lib/api';

/**
 * /admin/stella: meldet die angemeldete Person in Stella an (Einmal-Anmeldung)
 * und leitet weiter. Stella schickt Nicht-Angemeldete hierher (?next=Pfad in Stella).
 */
export default function StellaLoginPage() {
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // Nur einmal: jeder Schein gilt genau einmal.
    if (started.current) return;
    started.current = true;
    api<{ url: string }>('/admin/studio/stella/sso', { method: 'POST', body: { next: params.get('next') ?? '/' } })
      .then(r => window.location.replace(r.url))
      .catch(e => setError(e instanceof Error ? e.message : 'Anmeldung in Stella fehlgeschlagen.'));
  }, [params]);

  return (
    <div className="mx-auto max-w-lg p-6">
      {error ? (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-100 space-y-2">
          <p>{error}</p>
          <Link to="/admin/studio/einstellungen" className="underline">Zu den Einstellungen</Link>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Stella wird geöffnet …
        </p>
      )}
    </div>
  );
}
