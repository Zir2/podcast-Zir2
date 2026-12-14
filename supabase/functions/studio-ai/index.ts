/**
 * Edge Function studio-ai: führt einen KI-Auftrag aus studio_runs über OpenRouter aus.
 *
 * Aufruf aus dem Admin-Bereich: POST { run_id } mit dem Login des Nutzers.
 * Die Funktion nutzt bewusst NICHT den service_role-Schlüssel, sondern den
 * Login des Aufrufers. Row Level Security gilt also auch hier: Wer kein Admin
 * ist, findet den Auftrag gar nicht.
 *
 * Secrets (Supabase Dashboard > Edge Functions > Secrets):
 *   OPENROUTER_API_KEY   Schlüssel von openrouter.ai; dort zusätzlich ein
 *                        Ausgabenlimit am Schlüssel setzen
 *   STUDIO_SITE_URL      optional, wird OpenRouter als Herkunft gemeldet
 * SUPABASE_URL und SUPABASE_ANON_KEY stellt Supabase automatisch bereit.
 *
 * Deploy: supabase functions deploy studio-ai
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.2";
import { buildOpenRouterBody, limitError, parseOpenRouterResponse } from "../_shared/studio-ai-core.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const TIMEOUT_MS = 150_000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Nur POST" });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json(401, { error: "Nicht angemeldet" });

  const apiKey = Deno.env.get("OPENROUTER_API_KEY");
  if (!apiKey) return json(500, { error: "OPENROUTER_API_KEY ist nicht als Secret hinterlegt" });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });

  let runId: string | undefined;
  try {
    ({ run_id: runId } = await req.json());
  } catch {
    return json(400, { error: "Ungültiger Aufruf" });
  }
  if (typeof runId !== "string" || !/^[0-9a-f-]{36}$/i.test(runId)) return json(400, { error: "run_id fehlt" });

  // RLS: findet nur, wer Admin ist
  const { data: run, error: runError } = await supabase
    .from("studio_runs").select("*").eq("id", runId).maybeSingle();
  if (runError) return json(500, { error: runError.message });
  if (!run) return json(404, { error: "Auftrag nicht gefunden oder kein Zugriff" });
  if (run.mode !== "server" || run.status !== "offen") return json(409, { error: "Auftrag ist nicht offen" });

  const fail = async (message: string, status = 500) => {
    await supabase.from("studio_runs")
      .update({ status: "fehler", error: message, finished_at: new Date().toISOString() }).eq("id", runId);
    return json(status, { error: message });
  };

  const { data: settings, error: sError } = await supabase.from("studio_ai_settings").select("*").eq("id", 1).single();
  if (sError || !settings) return fail("KI-Einstellungen fehlen");
  if (!settings.model?.trim()) return fail("Kein Modell gewählt (Studio > Einstellungen)", 400);

  const { data: monthCost, error: cError } = await supabase.rpc("studio_month_cost_usd");
  if (cError) return fail(cError.message);
  const limitMsg = limitError(Number(monthCost ?? 0), Number(settings.monthly_limit_usd));
  if (limitMsg) return fail(limitMsg, 402);

  await supabase.from("studio_runs")
    .update({ status: "laeuft", model: settings.model, web_search: settings.web_search }).eq("id", runId);

  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": Deno.env.get("STUDIO_SITE_URL") ?? "https://www.zukunft-ist-relativ.de",
        "X-Title": "Zukunft ist relativ Studio",
      },
      body: JSON.stringify(buildOpenRouterBody({
        model: settings.model,
        systemPrompt: run.system_prompt ?? "",
        prompt: run.prompt,
        webSearch: !!settings.web_search,
      })),
    });
    const body = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
    if (!res.ok && !body?.error) body.error = { message: `HTTP ${res.status}` };
    const result = parseOpenRouterResponse(body);

    const { error: uError } = await supabase.from("studio_runs").update({
      status: "fertig",
      result: result.text,
      citations: result.citations,
      cost_usd: result.costUsd,
      tokens_in: result.tokensIn,
      tokens_out: result.tokensOut,
      finished_at: new Date().toISOString(),
    }).eq("id", runId);
    if (uError) return json(500, { error: uError.message });
    return json(200, { ok: true, cost_usd: result.costUsd });
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "Zeitüberschreitung bei OpenRouter" : e.message) : "Unbekannter Fehler";
    return fail(msg);
  }
});
