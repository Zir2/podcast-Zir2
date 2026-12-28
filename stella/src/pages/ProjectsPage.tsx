import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api, ApiError } from '../api.ts';
import { btnPrimary, card, input } from '../ui.ts';
import { PROJECT_TYPES, PROJECT_TYPE_LABELS, type Project, type ProjectType } from '../../shared/types.ts';

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>('brand');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ projects: Project[] }>('/projects')
      .then((r) => setProjects(r.projects))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Projekte konnten nicht geladen werden.'));
  }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<{ project: Project }>('/projects', { method: 'POST', body: { name, type } });
      setProjects((p) => [...(p ?? []), r.project]);
      setName('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Anlegen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">Projekte</h1>

      <section className={card}>
        {projects === null ? (
          <p className="text-muted-foreground">Lädt …</p>
        ) : projects.length === 0 ? (
          <p className="text-muted-foreground">Noch kein Projekt. Lege unten das erste an, z. B. „Zukunft ist relativ“ als Marke.</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="project-list">
            {projects.map((p) => (
              <li key={p.id}>
                <Link to={`/p/${p.id}`} className="flex items-center justify-between rounded-lg px-3 min-h-[44px] hover:bg-muted">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-sm text-muted-foreground">{PROJECT_TYPE_LABELS[p.type]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={create} className={`${card} flex flex-col gap-3`} aria-label="Neues Projekt">
        <h2 className="font-semibold">Neues Projekt</h2>
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1">Typ (lässt sich später nicht mehr ändern)</legend>
          {PROJECT_TYPES.map((t) => (
            <label key={t} className="flex items-center gap-2 min-h-[44px]">
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="min-h-0" />
              {PROJECT_TYPE_LABELS[t]}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" className={`${btnPrimary} self-start`} disabled={busy}>
          <Plus className="h-4 w-4" aria-hidden /> Anlegen
        </button>
      </form>
    </div>
  );
}
