/**
 * Reine Logik der KI-Schicht, ohne Imports: läuft auf dem Server (server/api/studio.ts)
 * und in den Tests (Vitest). Server-Regeln: nur Typen, keine enums. Keine Netzwerk- oder Datenbankzugriffe hier.
 *
 * OpenRouter (Stand der Doku, geprüft 14.12.2026):
 * - Kosten kommen bei jeder Antwort automatisch in usage.cost (Credits = USD).
 * - Websuche: plugins: [{ id: "web" }]; Quellen stehen in message.annotations
 *   als { type: "url_citation", url_citation: { url, title } }.
 */

export interface AiRequestInput {
  model: string;
  systemPrompt: string;
  prompt: string;
  webSearch: boolean;
}

export function buildOpenRouterBody(input: AiRequestInput): Record<string, unknown> {
  const messages: { role: string; content: string }[] = [];
  if (input.systemPrompt.trim()) messages.push({ role: 'system', content: input.systemPrompt });
  messages.push({ role: 'user', content: input.prompt });
  const body: Record<string, unknown> = { model: input.model, messages };
  if (input.webSearch) body.plugins = [{ id: 'web' }];
  return body;
}

export interface Citation {
  url: string;
  title: string;
}

export interface AiResult {
  text: string;
  costUsd: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  citations: Citation[];
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseOpenRouterResponse(json: unknown): AiResult {
  const j = (json ?? {}) as Record<string, unknown>;
  if (j.error) {
    const e = j.error as { message?: string };
    throw new Error(`OpenRouter: ${e?.message ?? 'unbekannter Fehler'}`);
  }
  const choice = (Array.isArray(j.choices) ? j.choices[0] : undefined) as
    | { message?: { content?: unknown; annotations?: unknown } }
    | undefined;
  const content = choice?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('OpenRouter: leere Antwort');

  const citations: Citation[] = [];
  const seen = new Set<string>();
  for (const a of Array.isArray(choice?.message?.annotations) ? choice.message.annotations : []) {
    const c = (a as { type?: string; url_citation?: { url?: unknown; title?: unknown } });
    const url = c?.type === 'url_citation' ? c.url_citation?.url : undefined;
    if (typeof url === 'string' && /^https?:\/\//i.test(url) && !seen.has(url)) {
      seen.add(url);
      citations.push({ url, title: typeof c.url_citation?.title === 'string' ? c.url_citation.title : url });
    }
  }

  const usage = (j.usage ?? {}) as Record<string, unknown>;
  return {
    text: content,
    costUsd: num(usage.cost),
    tokensIn: num(usage.prompt_tokens),
    tokensOut: num(usage.completion_tokens),
    citations,
  };
}

/** Gibt einen Fehlertext zurück, wenn das Monatslimit erreicht ist, sonst null. */
export function limitError(monthCostUsd: number, limitUsd: number): string | null {
  if (limitUsd <= 0) return 'Das Monatslimit steht auf 0. KI-Aufträge über den Server sind ausgeschaltet.';
  if (monthCostUsd >= limitUsd) {
    return `Monatslimit erreicht: ${monthCostUsd.toFixed(2)} von ${limitUsd.toFixed(2)} USD verbraucht. ` +
      'Limit in den Studio-Einstellungen erhöhen oder den lokalen Modus nutzen.';
  }
  return null;
}
