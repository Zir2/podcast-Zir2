import { describe, expect, it } from 'vitest';
import { checkConsentFile, consentBlock, safeFileName } from '../src/studio/guests';
import { stepStates, type StepFacts } from '../src/studio/steps/progress';

describe('Gäste und Einwilligung', () => {
  it('sperrt, solange nicht jeder Gast eingewilligt hat', () => {
    expect(consentBlock([])).toEqual({ blocked: false, reason: null, revoked: false });
    expect(consentBlock([{ name: 'A', consent_status: 'erteilt' }]).blocked).toBe(false);
    const b = consentBlock([{ name: 'A', consent_status: 'erteilt' }, { name: 'Dr. B', consent_status: 'angefragt' }]);
    expect(b).toEqual({ blocked: true, revoked: false, reason: 'Einwilligung fehlt noch: Dr. B.' });
    expect(consentBlock([{ name: 'C', consent_status: 'widerrufen' }]).reason).toBe('Einwilligung widerrufen: C.');
  });

  it('nimmt nur PDF, JPG, PNG bis 10 MB und säubert Dateinamen', () => {
    expect(checkConsentFile({ type: 'application/pdf', size: 1000, name: 'a.pdf' })).toBeNull();
    expect(checkConsentFile({ type: 'text/html', size: 10, name: 'x.html' })).toContain('PDF');
    expect(checkConsentFile({ type: 'image/png', size: 11 * 1024 * 1024, name: 'x.png' })).toContain('10 MB');
    expect(safeFileName('Einwilligung Müller (final) .pdf')).toBe('Einwilligung_Muller_final_.pdf');
    expect(safeFileName('../../etc/passwd')).not.toContain('/');
  });

  it('ohne Einwilligung ist „Veröffentlichen“ nie erledigt', () => {
    const f: StepFacts = { approval: 'freigegeben', status: 'in_arbeit', hasGuide: true, facts: 1, unchecked: 0, segments: 10, hasShownotes: true, clips: 2, clipsApproved: 1 };
    expect(stepStates(f).veroeffentlichen).toBe('fertig');
    expect(stepStates({ ...f, consentBlocked: true }).veroeffentlichen).toBe('angefangen');
  });
});
