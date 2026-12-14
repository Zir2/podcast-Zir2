import type { StudioTopic } from '../types';

/** Fortschritt einer Folge über die fünf Schritte des Fahrplans. */
export type StepKey = 'thema' | 'vorbereitung' | 'aufnahme' | 'veroeffentlichen' | 'social';
export type StepState = 'fertig' | 'angefangen' | 'offen' | 'spaeter';

export const STEPS: { key: StepKey; label: string; hint: string }[] = [
  { key: 'thema', label: 'Thema', hint: 'Titel, Termine, Freigabe zu zweit' },
  { key: 'vorbereitung', label: 'Vorbereitung', hint: 'Leitfaden und geprüfte Fakten' },
  { key: 'aufnahme', label: 'Aufnahme', hint: 'Text der Aufnahme mit Sprechern' },
  { key: 'veroeffentlichen', label: 'Veröffentlichen', hint: 'Shownotes, Kapitel, Clips' },
  { key: 'social', label: 'Social Media', hint: 'Video-Prompts und Kalender' },
];

export interface StepFacts {
  approval: 'freigegeben' | 'klaeren' | 'offen';
  status: StudioTopic['status'];
  hasGuide: boolean;
  facts: number;
  unchecked: number;
  segments: number;
  hasShownotes: boolean;
  clips: number;
  clipsApproved: number;
}

/** Wie weit ist ein Schritt? Reine Funktion, getestet. */
export function stepStates(f: StepFacts): Record<StepKey, StepState> {
  const decided = f.approval === 'freigegeben' || ['angenommen', 'in_arbeit', 'veroeffentlicht'].includes(f.status);
  return {
    thema: decided ? 'fertig' : f.approval === 'klaeren' ? 'angefangen' : 'offen',
    vorbereitung: f.hasGuide && f.facts > 0 && f.unchecked === 0 ? 'fertig' : f.hasGuide || f.facts > 0 ? 'angefangen' : 'offen',
    aufnahme: f.segments > 0 ? 'fertig' : 'offen',
    veroeffentlichen: f.hasShownotes && f.clipsApproved > 0 ? 'fertig' : f.hasShownotes || f.clips > 0 ? 'angefangen' : 'offen',
    social: 'spaeter',
  };
}

export function firstOpenStep(states: Record<StepKey, StepState>): StepKey {
  return STEPS.find(s => states[s.key] !== 'fertig' && states[s.key] !== 'spaeter')?.key ?? 'veroeffentlichen';
}
