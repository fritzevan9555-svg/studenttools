import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";
const LOVABLE_AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const LOVABLE_MODEL = "google/gemini-3-flash-preview";
const MAX_CHARS = 40_000;

const BodySchema = z.object({
  fragments: z.string().min(1).max(MAX_CHARS),
  kind: z.enum(["pdf", "docx", "xlsx", "csv", "image", "unknown"]),
});

const SYSTEM = `You are a data-recovery assistant. You receive salvaged fragments from a corrupt document.
Your task: reconstruct the most likely original document text from these fragments.
Rules:
- Never invent facts, names, numbers, or citations that aren't at least hinted at in the fragments.
- Mark uncertain or missing spans with [...] .
- Preserve the fragments' language.
- Fix obvious OCR-style noise (mangled whitespace, glued words, stray control chars).
- Return ONLY the reconstructed text. No preamble, no markdown fences.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const groqKey = Deno.env.get("GROQ_API_KEY");
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  if (!groqKey && !lovableKey) {
    return new Response(
      JSON.stringify({ error: "Deep repair is not configured." }),
      { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const raw = await req.json();
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: parsed.error.flatten().fieldErrors }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    const { fragments, kind } = parsed.data;

    const messages = [
      { role: "system", content: SYSTEM },
      { role: "user", content: `File type: ${kind}\n\nSalvaged fragments:\n${fragments}` },
    ];

    type Provider = { name: string; url: string; model: string; key: string };
    const providers: Provider[] = [];
    if (groqKey) providers.push({ name: "groq", url: GROQ_URL, model: GROQ_MODEL, key: groqKey });
    if (lovableKey) providers.push({ name: "lovable", url: LOVABLE_AI_URL, model: LOVABLE_MODEL, key: lovableKey });

    let out = "";
    let lastError: { status: number; message: string } | null = null;

    for (const p of providers) {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (p.name === "lovable") headers["Lovable-API-Key"] = p.key;
      else headers["Authorization"] = `Bearer ${p.key}`;

      const upstream = await fetch(p.url, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: p.model, messages, temperature: 0.3 }),
      });

      if (upstream.ok) {
        const data = await upstream.json();
        const content: string = data?.choices?.[0]?.message?.content ?? "";
        const cleaned = content.replace(/^```[a-zA-Z]*\n?|\n?```$/g, "").trim();
        if (cleaned) { out = cleaned; break; }
        lastError = { status: 502, message: "Empty response from model." };
        continue;
      }

      const t = await upstream.text();
      if (upstream.status === 429) lastError = { status: 429, message: "Rate limit reached." };
      else if (upstream.status === 402) lastError = { status: 402, message: "AI credits exhausted." };
      else lastError = { status: 502, message: `${p.name} error (${upstream.status}): ${t.slice(0, 200)}` };
    }

    if (!out) {
      const status = lastError?.status ?? 502;
      return new Response(
        JSON.stringify({ error: lastError?.message ?? "All AI providers failed." }),
        { status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ reconstructed: out }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
