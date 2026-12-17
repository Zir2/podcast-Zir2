import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, useLoad, useProject } from '../data.ts';
import { ErrorText } from '../components/bits.tsx';
import { btnPrimary, card, input } from '../ui.ts';
import { PROFILE_SPECS, profileKindsFor, type ProfileKind } from '../../shared/planning.ts';

// Persona & Visual-DNA (avatar) bzw. Marke & Markenbild (brand) - je nach Projekttyp.
export function ProfilePage() {
  const { id } = useParams();
  const { project, error } = useProject(id);
  if (error) return <ErrorText text={error} />;
  if (!project) return <p className="text-muted-foreground">Lädt …</p>;
  const kinds = profileKindsFor(project.type);
  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">{project.type === 'avatar' ? 'Persona & Visual-DNA' : 'Marke & Positionierung'}</h1>
      {kinds.map((k) => <ProfileForm key={k} projectId={project.id} kind={k} />)}
    </div>
  );
}

function ProfileForm({ projectId, kind }: { projectId: string; kind: ProfileKind }) {
  const spec = PROFILE_SPECS[kind];
  const { data, error } = useLoad<{ profile: Record<string, string | null> }>(`/projects/${projectId}/profiles/${kind}`);
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) setValues(Object.fromEntries(spec.fields.map((f) => [f.key, data.profile[f.key] ?? ''])));
  }, [data, spec]);

  const save = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      await api(`/projects/${projectId}/profiles/${kind}`, { method: 'PUT', body: values });
      setMsg('Gespeichert.');
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${card} flex flex-col gap-4`} aria-label={spec.title}>
      <h2 className="text-lg font-semibold">{spec.title}</h2>
      <ErrorText text={error} />
      {spec.fields.map((f) => (
        <label key={f.key} className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{f.label}</span>
          <span className="text-muted-foreground">{f.hint}</span>
          {f.rows === 1 ? (
            <input className={input} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
          ) : (
            <textarea className={`${input} py-2`} rows={f.rows} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
          )}
        </label>
      ))}
      <div className="flex items-center gap-3">
        <button type="button" className={btnPrimary} onClick={() => void save()} disabled={busy || !data}>
          <Save className="h-4 w-4" aria-hidden /> Speichern
        </button>
        {msg && <span className="text-sm text-success">{msg}</span>}
        <ErrorText text={err} />
      </div>
    </section>
  );
}
