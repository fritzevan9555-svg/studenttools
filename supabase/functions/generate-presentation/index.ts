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
  textLength?: number;
}

function systemPrompt(req: GenReq) {
  return [
    "You are an expert presentation designer (think Gamma / Tome quality).",
    "Generate a well-structured, visually varied slide deck. Pick the BEST layout for each slide based on the content.",
    "Return ONLY valid JSON matching this exact shape (no markdown, no code fences):",
    `{
  "title": string,
  "subtitle": string,
  "slides": [
    {
      "title": string,
      "layout": "title" | "bullets" | "two-column" | "stat" | "quote" | "image",
      "bullets": string[],                                   // for "bullets" and "image"
      "columns": [{"heading": string, "bullets": string[]}, {"heading": string, "bullets": string[]}],  // for "two-column"
      "stats":   [{"value": string, "label": string}],       // for "stat" — 2 or 3 items, value is short like "87%" or "$2.4B"
      "quote":   string,                                     // for "quote"
      "author":  string,                                     // for "quote"
      "body":    string,                                     // short paragraph for "image" (1-2 sentences)
      "imagePrompt": string,                                 // photo-realistic prompt for AI image (every slide)
      "notes":   string                                      // 1-3 sentences of presenter notes
    }
  ]
}`,
    "Rules:",
    "- First slide must be layout='title' (use title + subtitle).",
    "- Vary layouts across the deck: mix bullets, two-column, stat, quote, and image slides. Don't make every slide bullets.",
    "- For 'bullets': 3-5 concise bullets, each ≤ 14 words, no trailing period, no markdown.",
    "- For 'two-column': two columns, each with a short heading and 2-4 bullets.",
    "- For 'stat': 2 or 3 punchy data points. Value is the big number/figure; label is a short description.",
    "- For 'quote': a real or plausible quote relevant to the topic, with an attributed author.",
    "- For 'image': a vivid hero image + 1-2 sentence body. Optional 2-3 bullets.",
    "- 'imagePrompt' is REQUIRED on every slide: cinematic, photo-realistic, no text in image, describing a scene that visually represents the slide.",
    "- Only include the fields needed for the chosen layout (plus title, layout, imagePrompt, notes).",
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
