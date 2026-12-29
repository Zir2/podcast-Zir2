import { describe, expect, it } from 'vitest';
import { toFreeModels } from '../shared/openRouterModels.ts';

const zero = { prompt: '0', completion: '0' };

describe('Kostenlose OpenRouter-Modelle', () => {
  it('nur Preis null und reine Textausgabe, grösstes Kontextfenster zuerst', () => {
    const result = toFreeModels([
      { id: 'klein', context_length: 8000, pricing: zero },
      { id: 'gross', name: 'Gross', context_length: 200000, pricing: zero },
      { id: 'bezahlt', pricing: { prompt: '0.01', completion: '0' } },
      { id: 'ohne-preis' },
      { id: 'musik', pricing: zero, architecture: { output_modalities: ['audio'] } },
    ]);
    expect(result.map((m) => m.id)).toEqual(['gross', 'klein']);
    expect(result[0]).toEqual({ id: 'gross', name: 'Gross', contextTokens: 200000 });
  });
});
