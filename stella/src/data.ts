import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api.ts';
import type { Project } from '../shared/types.ts';
import { POST_STATUS_TONE, channelColors, type Channel, type PostStatus } from '../shared/planning.ts';

// Daten-Hooks und Formatierer der Stella-Seiten (ohne Komponenten).
export function useLoad<T>(path: string | null): { data: T | null; error: string; reload: () => void; setData: (v: T) => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    api<T>(path)
      .then((d) => { if (alive) { setData(d); setError(''); } })
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : 'Laden fehlgeschlagen.'));
    return () => { alive = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload, setData };
}

export function useProject(id: string | undefined) {
  const r = useLoad<{ project: Project }>(id ? `/projects/${id}` : null);
  return { project: r.data?.project ?? null, error: r.error, reload: r.reload };
}

export function useChannels(projectId: string | undefined) {
  const r = useLoad<{ channels: Channel[] }>(projectId ? `/projects/${projectId}/channels` : null);
  const channels = r.data?.channels ?? [];
  return { channels, colors: channelColors(channels), error: r.error, reload: r.reload };
}

const TONE_CLASSES = {
  gray: 'bg-muted text-foreground',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200',
  emerald: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-200',
  blue: 'bg-cyan-100 text-cyan-900 dark:bg-cyan-400/10 dark:text-cyan-200',
} as const;

export function statusClasses(status: PostStatus): string {
  return TONE_CLASSES[POST_STATUS_TONE[status]];
}

export function errorText(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback;
}

// datetime-local arbeitet in Ortszeit ohne Zone; gespeichert wird UTC.
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function fmtDateTime(iso: string | null): string {
  if (!iso) return 'ohne Termin';
  return new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtDate(day: string | null): string {
  if (!day) return '–';
  const [y, m, d] = day.split('-');
  return `${d}.${m}.${y}`;
}
