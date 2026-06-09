import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const LOVABLE_AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "google/gemini-3-flash-preview";

interface GenReq {
  topic: string;
  numSlides?: number;
  audience?: string;
  tone?: string;
  language?: string;
  extra?: string;
}

function systemPrompt(req: GenReq) {
  return [
    "You are an expert presentation designer. Generate a clear, structured slide deck for the given topic.",
    "Return ONLY valid JSON matching this exact shape (no markdown, no code fences):",
    `{
  "title": string,
  "subtitle": string,
  "slides": [
    { "title": string, "bullets": string[], "notes": string }
  ]
}`,
    "Rules:",
    "- First slide is the title slide (use title + subtitle); subsequent slides have 3-6 concise bullets each.",
    "- Each bullet ≤ 18 words, no trailing period, no markdown.",
    "- 'notes' is short presenter guidance (1-3 sentences).",
    `- Audience: ${req.audience || "general"}. Tone: ${req.tone || "professional"}. Language: ${req.language || "English"}.`,
    req.extra ? `Additional instructions: ${req.extra}` : "",
  ].filter(Boolean).join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "AI not configured." }), {
      status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = (await req.json()) as Partial<GenReq>;
    const topic = (body.topic || "").trim();
    if (!topic) {
      return new Response(JSON.stringify({ error: "Topic is required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const numSlides = Math.min(20, Math.max(3, Number(body.numSlides) || 8));
    const opts: GenReq = {
      topic,
      numSlides,
      audience: body.audience,
      tone: body.tone,
      language: body.language,
      extra: body.extra,
    };

    const userMsg = `Topic: ${topic}\nTotal slides (including title slide): ${numSlides}\nReturn the JSON now.`;

    const upstream = await fetch(LOVABLE_AI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: systemPrompt(opts) },
          { role: "user", content: userMsg },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (upstream.status === 429) {
      return new Response(JSON.stringify({ error: "Rate limit reached. Try again in a moment." }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (upstream.status === 402) {
      return new Response(JSON.stringify({ error: "AI credits exhausted. Add credits in Workspace → Usage." }), {
        status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!upstream.ok) {
      const t = await upstream.text();
      return new Response(JSON.stringify({ error: `AI error (${upstream.status})`, details: t.slice(0, 400) }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await upstream.json();
    let content: string = data?.choices?.[0]?.message?.content ?? "";
    content = content.replace(/^```[a-zA-Z]*\n?|\n?```$/g, "").trim();

    let parsed: unknown;
    try { parsed = JSON.parse(content); }
    catch {
      return new Response(JSON.stringify({ error: "Model returned invalid JSON.", raw: content.slice(0, 600) }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ deck: parsed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
