import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, useLoad, useProject } from '../data.ts';
import type { ModelProfile } from '../../shared/ai.ts';
import { ErrorText } from '../components/bits.tsx';
import { ProjectTokens } from '../components/ProjectTokens.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { PROJECT_TYPE_LABELS, type Project } from '../../shared/types.ts';

export function ProjectSettingsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { project, error } = useProject(id);
  const models = useLoad<{ models: ModelProfile[] }>('/admin/models');
  const [form, setForm] = useState<Project | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { if (project) setForm(project); }, [project]);
  if (error) return <ErrorText text={error} />;
  if (!form) return <p className="text-muted-foreground">Lädt …</p>;

  const save = async () => {
    setErr(''); setMsg('');
    try {
      const r = await api<{ project: Project }>(`/projects/${id}`, {
        method: 'PATCH',
        body: { name: form.name, description: form.description, approval_required: form.approval_required, llm_model: form.llm_model || null },
      });
      setForm(r.project);
      setMsg('Gespeichert. Die Navigation aktualisiert sich beim nächsten Seitenwechsel.');
    } catch (e) {
      setErr(errorText(e, 'Speichern fehlgeschlagen.'));
    }
  };

  const remove = async () => {
    const typed = window.prompt(`Projekt „${form.name}“ mit allen Kanälen, Kampagnen und Beiträgen endgültig löschen? Zum Bestätigen den Projektnamen eintippen:`);
    if (typed !== form.name) return;
    try {
      await api(`/projects/${id}`, { method: 'DELETE' });
      navigate('/');
    } catch (e) {
      setErr(errorText(e, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">Projekt-Einstellungen</h1>
      <section className={`${card} flex flex-col gap-3`}>
        <label className="flex flex-col gap-1 text-sm">Name
          <input className={input} value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Beschreibung
          <textarea className={`${input} py-2`} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
        <p className="text-sm">Typ: <strong>{PROJECT_TYPE_LABELS[form.type]}</strong> <span className="text-muted-foreground">(nach der Anlage nicht änderbar)</span></p>
        <label className="flex items-start gap-3 text-sm min-h-[44px]">
          <input type="checkbox" className="mt-1 min-h-0 h-5 w-5" checked={form.approval_required} onChange={(e) => setForm({ ...form, approval_required: e.target.checked })} />
          <span><strong>Freigabekette</strong> – Beiträge gehen über „Review“ und „Freigegeben“. Wer allein arbeitet, braucht das nicht; aus blendet die beiden Spalten aus, ohne Status zu ändern.</span>
        </label>
        <label className="flex flex-col gap-1 text-sm">KI-Modell für dieses Projekt (optional, OpenRouter-Kennung)
          <input className={`${input} font-mono`} list="project-models" value={form.llm_model ?? ''} maxLength={200} onChange={(e) => setForm({ ...form, llm_model: e.target.value })} placeholder="leer = Standardmodell aus dem Admin" />
          <datalist id="project-models">
            {models.data?.models.map((m) => <option key={m.id} value={m.model}>{m.name}</option>)}
          </datalist>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => void save()}><Save className="h-4 w-4" aria-hidden /> Speichern</button>
          {msg && <span className="text-sm text-success">{msg}</span>}
          <ErrorText text={err} />
        </div>
      </section>
      <ProjectTokens projectId={form.id} />
      <section className={`${card} flex flex-col gap-3`}>
        <h2 className="font-semibold text-danger">Projekt löschen</h2>
        <p className="text-sm text-muted-foreground">Löscht das Projekt mit allen Kanälen, Kampagnen, Beiträgen, Medien und API-Schlüsseln. Das lässt sich nicht rückgängig machen.</p>
        <button type="button" className={`${btnSecondary} self-start`} onClick={() => void remove()}><Trash2 className="h-4 w-4" aria-hidden /> Projekt löschen …</button>
      </section>
    </div>
  );
}
