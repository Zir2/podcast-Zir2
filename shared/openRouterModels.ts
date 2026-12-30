/**
 * Reine Logik zur Modell-Liste von OpenRouter (GET /models), wie in ownlevel:
 * nur kostenlose Modelle, die Text lesen und ausschliesslich Text liefern.
 * Server-Regeln: nur Typen, keine enums, keine Netzwerkzugriffe.
 */

export interface FreeModel {
  id: string;
  name: string;
  contextTokens: number | null;
}

export interface OpenRouterModel {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
}

/** Kostenlos heisst: beide Preise sind bekannt und null. Ohne Angabe gilt ein Modell als bezahlt. */
export function isFree(model: OpenRouterModel): boolean {
  const { prompt, completion } = model.pricing ?? {};
  return prompt !== undefined && completion !== undefined && Number(prompt) === 0 && Number(completion) === 0;
}

function isTextModel(model: OpenRouterModel): boolean {
  const out = model.architecture?.output_modalities;
  const inp = model.architecture?.input_modalities;
  if (out && !(out.length === 1 && out[0] === 'text')) return false;
  return !inp || inp.includes('text');
}

/** Groesstes Kontextfenster zuerst - Transkripte sind lang. */
export function toFreeModels(data: OpenRouterModel[]): FreeModel[] {
  return data
    .filter((m) => isFree(m) && isTextModel(m))
    .map((m) => ({ id: m.id, name: m.name ?? m.id, contextTokens: m.context_length ?? null }))
    .sort((a, b) => (b.contextTokens ?? 0) - (a.contextTokens ?? 0));
}

export interface PaidModel extends FreeModel {
  /** USD je Million Token (Eingabe bzw. Antwort). */
  inputPerMillion: number;
  outputPerMillion: number;
}

/** Kostenpflichtige Textmodelle mit festem Preis. Ohne Preisangabe (z. B. Weiterleitungen) fehlen sie. */
export function toPaidModels(data: OpenRouterModel[]): PaidModel[] {
  return data
    .flatMap((m) => {
      const input = Number(m.pricing?.prompt ?? NaN);
      const output = Number(m.pricing?.completion ?? NaN);
      if (!isTextModel(m) || isFree(m) || !(input >= 0) || !(output >= 0)) return [];
      const perMillion = (price: number) => Math.round(price * 1e8) / 100;
      return [{ id: m.id, name: m.name ?? m.id, contextTokens: m.context_length ?? null, inputPerMillion: perMillion(input), outputPerMillion: perMillion(output) }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
