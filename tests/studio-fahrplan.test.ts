import { describe, expect, it } from 'vitest';
import { firstOpenStep, stepStates, type StepFacts } from '../src/studio/steps/progress';

const base: StepFacts = {
  approval: 'offen', status: 'vorschlag', hasGuide: false, facts: 0, unchecked: 0,
  segments: 0, hasShownotes: false, clips: 0, clipsApproved: 0,
};

describe('Fahrplan einer Folge', () => {
  it('neues Thema: alles offen, Start bei „Thema“', () => {
    const s = stepStates(base);
    expect(s).toEqual({ thema: 'offen', vorbereitung: 'offen', aufnahme: 'offen', veroeffentlichen: 'offen', social: 'offen' });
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

  it('springt nach Schritt 4 automatisch nach „Social Media“ und schließt Schritt 5 mit Prompts + geplantem Post ab', () => {
    const done = { ...base, approval: 'freigegeben' as const, hasGuide: true, facts: 2, segments: 600 };
    expect(stepStates({ ...done, hasShownotes: true, clips: 5 }).veroeffentlichen).toBe('angefangen');

    const step4Done = stepStates({ ...done, hasShownotes: true, clips: 5, clipsApproved: 2 });
    expect(step4Done.veroeffentlichen).toBe('fertig');
    expect(step4Done.social).toBe('offen');
    expect(firstOpenStep(step4Done)).toBe('social');

    const socialStarted = stepStates({ ...done, hasShownotes: true, clips: 5, clipsApproved: 2, clipsWithPrompt: 1, socialPosts: 3 });
    expect(socialStarted.social).toBe('angefangen');

    const allDone = stepStates({
      ...done, hasShownotes: true, clips: 5, clipsApproved: 2, clipsWithPrompt: 2, socialPosts: 3, socialScheduled: 1,
    });
    expect(allDone.social).toBe('fertig');
    expect(firstOpenStep(allDone)).toBe('social');
  });
});
