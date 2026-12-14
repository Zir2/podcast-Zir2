import { describe, expect, it } from 'vitest';
import { firstOpenStep, stepStates, type StepFacts } from '../src/studio/steps/progress';

const base: StepFacts = {
  approval: 'offen', status: 'vorschlag', hasGuide: false, facts: 0, unchecked: 0,
  segments: 0, hasShownotes: false, clips: 0, clipsApproved: 0,
};

describe('Fahrplan einer Folge', () => {
  it('neues Thema: alles offen, Start bei „Thema“', () => {
    const s = stepStates(base);
    expect(s).toEqual({ thema: 'offen', vorbereitung: 'offen', aufnahme: 'offen', veroeffentlichen: 'offen', social: 'spaeter' });
    expect(firstOpenStep(s)).toBe('thema');
  });

  it('freigegeben, Leitfaden da, Fakten ungeprüft: weiter bei „Vorbereitung“', () => {
    const s = stepStates({ ...base, approval: 'freigegeben', hasGuide: true, facts: 3, unchecked: 1 });
    expect(s.thema).toBe('fertig');
    expect(s.vorbereitung).toBe('angefangen');
    expect(firstOpenStep(s)).toBe('vorbereitung');
  });

  it('Gelb oder Rot beim Thema zählt als angefangen; Status „angenommen“ als erledigt', () => {
    expect(stepStates({ ...base, approval: 'klaeren' }).thema).toBe('angefangen');
    expect(stepStates({ ...base, status: 'angenommen' }).thema).toBe('fertig');
  });

  it('veröffentlicht erst mit Shownotes und mindestens einem genommenen Clip', () => {
    const done = { ...base, approval: 'freigegeben' as const, hasGuide: true, facts: 2, segments: 600 };
    expect(stepStates({ ...done, hasShownotes: true, clips: 5 }).veroeffentlichen).toBe('angefangen');
    const all = stepStates({ ...done, hasShownotes: true, clips: 5, clipsApproved: 2 });
    expect(all.veroeffentlichen).toBe('fertig');
    expect(firstOpenStep(all)).toBe('veroeffentlichen');
  });
});
