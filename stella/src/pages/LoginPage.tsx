import { useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { api, ApiError } from '../api.ts';
import { btnPrimary, card, input } from '../ui.ts';

export function LoginPage({ onLogin }: { onLogin: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<{ user: { email: string } }>('/auth/login', { method: 'POST', body: { email, password } });
      onLogin(r.user.email);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={submit} className={`${card} w-full max-w-sm flex flex-col gap-4`} aria-label="Anmelden">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Sparkles className="h-6 w-6 text-primary" aria-hidden /> Stella
        </h1>
        <label className="flex flex-col gap-1 text-sm">E-Mail
          <input className={input} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Passwort
          <input className={input} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Meldet an …' : 'Anmelden'}</button>
        <p className="text-xs text-muted-foreground">Kein Konto? Stella hat einen Besitzer; eingerichtet wird er per Kommandozeile.</p>
      </form>
    </div>
  );
}
