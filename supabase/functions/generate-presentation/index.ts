import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const GEMINI_MODEL = "gemini-2.0-flash";
const GEMINI_URL = (key: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`;

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";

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

async function callGemini(apiKey: string, sys: string, user: string) {
  const res = await fetch(GEMINI_URL(apiKey), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { role: "system", parts: [{ text: sys }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    return { ok: false as const, status: res.status, text };
  }
  const data = await res.json();
  const content: string =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ?? "";
  return { ok: true as const, content };
}

async function callGroq(apiKey: string, sys: string, user: string) {
  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      temperature: 0.7,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    return { ok: false as const, status: res.status, text };
  }
  const data = await res.json();
  const content: string = data?.choices?.[0]?.message?.content ?? "";
  return { ok: true as const, content };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const groqKey = Deno.env.get("GROQ_API_KEY");
  if (!geminiKey && !groqKey) {
    return new Response(JSON.stringify({ error: "No AI API key configured (need GEMINI_API_KEY or GROQ_API_KEY)." }), {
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
      topic, numSlides,
      audience: body.audience, tone: body.tone, language: body.language, extra: body.extra,
    };

    const sys = systemPrompt(opts);
    const userMsg = `Topic: ${topic}\nTotal slides (including title slide): ${numSlides}\nReturn the JSON now.`;

    let content = "";
    let provider = "";
    let lastErr: { status: number; text: string } | null = null;

    // Try Gemini first
    if (geminiKey) {
      const r = await callGemini(geminiKey, sys, userMsg);
      if (r.ok) {
        content = r.content;
        provider = "gemini";
      } else {
        lastErr = { status: r.status, text: r.text };
        console.log(`Gemini failed (${r.status}), trying Groq fallback...`);
      }
    }

    // Fallback to Groq on any Gemini failure (rate limit, error, etc.)
    if (!content && groqKey) {
      const r = await callGroq(groqKey, sys, userMsg);
      if (r.ok) {
        content = r.content;
        provider = "groq";
      } else {
        lastErr = { status: r.status, text: r.text };
      }
    }

    if (!content) {
      const status = lastErr?.status === 429 ? 429 : 502;
      return new Response(JSON.stringify({
        error: status === 429 ? "All AI providers rate-limited. Try again shortly." : "AI providers failed.",
        details: lastErr?.text?.slice(0, 400),
      }), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    content = content.replace(/^```[a-zA-Z]*\n?|\n?```$/g, "").trim();

    let parsed: unknown;
    try { parsed = JSON.parse(content); }
    catch {
      return new Response(JSON.stringify({ error: "Model returned invalid JSON.", raw: content.slice(0, 600) }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ deck: parsed, provider }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
