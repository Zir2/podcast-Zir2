/**
 * Edge Function studio-notify: schickt dem anderen Mitglied eine kurze Mail,
 * wenn ein Thema auf Gelb/Rot gesetzt wurde oder ein Recherche-Paket fertig ist.
 *
 * Aufruf aus dem Admin-Bereich: POST { event: 'freigabe' | 'paket', topic_id }.
 * Nutzt den Login des Aufrufers (kein service_role): RLS gilt auch hier.
 * Ist "E-Mail-Hinweise" in den Studio-Einstellungen aus, passiert nichts.
 *
 * Secrets (Supabase Dashboard > Edge Functions > Secrets):
 *   RESEND_API_KEY     Schlüssel von resend.com (Versand)
 *   STUDIO_MAIL_FROM   Absender, z. B. "Podcast-Studio <studio@eure-domain.de>";
 *                      die Domain muss bei Resend bestätigt sein
 *   STUDIO_SITE_URL    optional, für den Link in der Mail
 *
 * Deploy: supabase functions deploy studio-notify
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.2";
import { buildMail, isNotifyEvent, recipients } from "../_shared/studio-notify-core.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Nur POST" });
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json(401, { error: "Nicht angemeldet" });

  let event: unknown, topicId: unknown;
  try { ({ event, topic_id: topicId } = await req.json()); } catch { return json(400, { error: "Ungültiger Aufruf" }); }
  if (!isNotifyEvent(event) || typeof topicId !== "string" || !/^[0-9a-f-]{36}$/i.test(topicId)) {
    return json(400, { error: "event oder topic_id fehlt" });
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: settings } = await supabase.from("studio_ai_settings").select("notify_email").eq("id", 1).maybeSingle();
  if (!settings?.notify_email) return json(200, { skipped: "E-Mail-Hinweise sind aus" });

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("STUDIO_MAIL_FROM");
  if (!apiKey || !from) return json(200, { skipped: "RESEND_API_KEY oder STUDIO_MAIL_FROM fehlt" });

  const { data: userData } = await supabase.auth.getUser();
  const senderEmail = userData.user?.email ?? "";
  // RLS: nur Admins sehen Themen und Mitglieder
  const [{ data: topic }, { data: members }] = await Promise.all([
    supabase.from("studio_topics").select("id,title").eq("id", topicId).maybeSingle(),
    supabase.from("studio_members").select("id,email,name"),
  ]);
  if (!topic || !members) return json(404, { error: "Thema nicht gefunden oder kein Zugriff" });
  const sender = members.find(m => m.email.toLowerCase() === senderEmail.toLowerCase());
  if (!sender) return json(403, { error: "Nur Studio-Mitglieder" });

  let color: string | null = null, comment: string | null = null;
  if (event === "freigabe") {
    const { data: a } = await supabase.from("studio_approvals").select("color,comment")
      .eq("topic_id", topicId).eq("member_id", sender.id).maybeSingle();
    color = a?.color ?? null; comment = a?.comment ?? null;
  }
  const mail = buildMail({ event, topicTitle: topic.title, topicId, senderName: sender.name, color, comment, siteUrl: Deno.env.get("STUDIO_SITE_URL") });
  if (!mail) return json(200, { skipped: "Kein Anlass" });
  const to = recipients(members, senderEmail).map(m => m.email);
  if (to.length === 0) return json(200, { skipped: "Kein Empfänger" });

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject: mail.subject, text: mail.text }),
  });
  if (!res.ok) return json(502, { error: `Versand fehlgeschlagen (${res.status})` });
  return json(200, { sent: to.length });
});
