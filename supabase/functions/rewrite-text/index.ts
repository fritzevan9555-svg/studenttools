import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";
const LOVABLE_AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const LOVABLE_MODEL = "google/gemini-3-flash-preview";
const MAX_CHARS = 5000;

type Strength = "light" | "balanced" | "strong";

interface RewriteRequest {
  text: string;
  rewriteType: string;
  strength: Strength;
  tone: string;
  language: string;
  preserveMeaning: boolean;
  keepFormatting: boolean;
  improveGrammar: boolean;
  removeRepetition: boolean;
  varySentenceStructure: boolean;
  keepCitationsAndQuotes: boolean;
}

const REWRITE_TYPE_INSTRUCTIONS: Record<string, string> = {
  paraphrase: "Paraphrase the text. Focus on rewording, sentence structure, and clarity while preserving the same meaning. Avoid unnecessary expansion.",
  humanize: "Make the text sound more natural and less robotic. Vary sentence rhythm, reduce repetitive phrasing, and use more natural transitions. Keep the user's original intent and facts intact. Do NOT claim or imply this is guaranteed to bypass AI detection.",
  clarity: "Improve the clarity of the text. Make sentences easier to read, resolve ambiguity, and tighten phrasing without changing meaning.",
  simplify: "Simplify the text. Use plain, accessible language. Shorten complex sentences. Preserve all facts and meaning.",
  formal: "Rewrite the text in a more formal register. Avoid contractions and casual phrasing.",
  casual: "Rewrite the text in a more casual, conversational register. Do not become unprofessional or overly slangy unless the original supports that.",
  shorten: "Shorten the text while preserving all key information, facts, and meaning. Remove redundancy and filler.",
  expand: "Expand the text with relevant elaboration and clearer explanation. Do NOT invent facts, statistics, or citations.",
};

const TONE_INSTRUCTIONS: Record<string, string> = {
  neutral: "Use a neutral, balanced tone.",
  professional: "Use a professional tone suitable for business communication.",
  academic: "Use a formal academic tone: precise, clear, and measured. Do not fabricate citations. Preserve existing citations exactly.",
  friendly: "Use a warm, friendly tone.",
  confident: "Use a confident, assertive tone without being arrogant.",
  conversational: "Use a conversational tone, as if speaking to the reader.",
  persuasive: "Use a persuasive tone, but stay grounded in the facts of the original text.",
};

function buildSystemPrompt(opts: RewriteRequest): string {
  const typeInstr = REWRITE_TYPE_INSTRUCTIONS[opts.rewriteType] ?? REWRITE_TYPE_INSTRUCTIONS.paraphrase;
  const toneInstr = TONE_INSTRUCTIONS[opts.tone] ?? TONE_INSTRUCTIONS.neutral;

  const strengthInstr = opts.strength === "light"
    ? "Apply LIGHT changes: small wording improvements only. Keep most sentence structures intact."
    : opts.strength === "strong"
    ? "Apply STRONG changes: deeper restructuring of sentences and paragraphs while strictly preserving meaning."
    : "Apply BALANCED changes: moderate rewriting that preserves the original tone where appropriate.";

  const langInstr = opts.language === "auto"
    ? "Detect the language of the original text and write the rewrite in that same language."
    : `Write the rewrite in ${opts.language}.`;

  const flags: string[] = [];
  if (opts.preserveMeaning) flags.push("Preserve the original meaning strictly. Do not add, remove, or alter facts.");
  if (opts.keepFormatting) flags.push("Preserve formatting: paragraph breaks, lists, headings, line breaks.");
  if (opts.improveGrammar) flags.push("Fix grammar, spelling, and punctuation errors.");
  if (opts.removeRepetition) flags.push("Remove repetitive words, phrases, and ideas.");
  if (opts.varySentenceStructure) flags.push("Vary sentence length and structure to improve rhythm.");
  if (opts.keepCitationsAndQuotes) flags.push("Keep all citations, references, and quoted material EXACTLY as in the original (verbatim, including punctuation and brackets).");

  return [
    "You are a professional writing editor. Rewrite the user's text according to the selected settings.",
    "Always: preserve the original meaning, facts, names, numbers, citations, and quoted material. Improve readability, sentence rhythm, clarity, and natural flow. Do not add unsupported claims. Do not remove important details. Do not claim the text is guaranteed to bypass AI detection.",
    `Rewrite mode: ${typeInstr}`,
    `Tone: ${toneInstr}`,
    `Strength: ${strengthInstr}`,
    `Language: ${langInstr}`,
    flags.length ? `Additional constraints:\n- ${flags.join("\n- ")}` : "",
    "Return ONLY the rewritten text. No preamble, no explanation, no markdown fences.",
  ].filter(Boolean).join("\n\n");
}

function wordCount(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

function changeLevel(orig: string, rewritten: string): string {
  const a = new Set(orig.toLowerCase().split(/\s+/).filter(Boolean));
  const b = rewritten.toLowerCase().split(/\s+/).filter(Boolean);
  if (b.length === 0) return "none";
  let overlap = 0;
  for (const w of b) if (a.has(w)) overlap++;
  const ratio = overlap / b.length;
  if (ratio > 0.85) return "light";
  if (ratio > 0.6) return "moderate";
  return "strong";
}

// ─── Humanizer pipeline (adapted from github.com/anasu1/text-humanizer) ──────
// Step 1: LLM rewrite with intermediate-language pivot
// Step 2: Google Translate EN → TR (free endpoint) for syntactic distortion
// Step 3: (skipped — DeepL optional in original) TR → JA via Google as extra pivot
// Step 4: LLM reconstruction back into source language
async function googleTranslate(text: string, source: string, target: string): Promise<string> {
  const chunks: string[] = [];
  const MAX = 1800;
  for (let i = 0; i < text.length; i += MAX) chunks.push(text.slice(i, i + MAX));
  const out: string[] = [];
  for (const chunk of chunks) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${source}&tl=${target}&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`translate ${source}->${target} failed: ${res.status}`);
    const data = await res.json();
    const translated = (data?.[0] ?? []).map((seg: unknown[]) => seg?.[0] ?? "").join("");
    out.push(translated);
  }
  return out.join("");
}

type LLMProvider = { name: string; url: string; model: string; key: string };
async function callLLM(providers: LLMProvider[], system: string, user: string, temperature = 0.9): Promise<string> {
  let lastErr = "";
  for (const p of providers) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (p.name === "lovable") headers["Lovable-API-Key"] = p.key;
    else headers["Authorization"] = `Bearer ${p.key}`;
    const res = await fetch(p.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: p.model,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        temperature,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const out: string = (data?.choices?.[0]?.message?.content ?? "").replace(/^```[a-zA-Z]*\n?|\n?```$/g, "").trim();
      if (out) return out;
      lastErr = "empty response";
      continue;
    }
    lastErr = `${p.name} ${res.status}: ${(await res.text()).slice(0, 160)}`;
  }
  throw new Error(lastErr || "all LLM providers failed");
}

async function humanizePipeline(text: string, providers: LLMProvider[], language: string, strength: Strength): Promise<string> {
  const src = language === "auto" ? "auto" : language.slice(0, 2).toLowerCase();
  // Step 1 — rewrite + pivot to Chinese as intermediate representation
  const step1 = await callLLM(
    providers,
    "You are a semantic-preserving rewriter. Rewrite the user's text with different sentence structures, varied phrasing, and reordered information flow — meaning, facts, names, numbers, and quotations must be preserved exactly. Then translate the rewritten version into natural, fluent Simplified Chinese. Output ONLY the Chinese translation, no preamble.",
    text,
    1.1,
  );
  // Step 2 — extended pivot chain across diverse language families for maximal
  // syntactic distortion. Chain length depends on strength:
  //   light = 7 hops, balanced = 14 hops, strong = 21 hops.
  // Diverse pool mixing scripts, word orders, and language families.
  const POOL = [
    "zh-CN", "tr", "ja", "fi", "ar", "de", "vi",
    "ko", "sw", "hi", "el", "he", "th", "hu",
    "is", "ms", "pl", "uk", "fa", "no", "en",
  ];
  const hops = strength === "light" ? 7 : strength === "strong" ? 21 : 14;
  const chain: Array<[string, string]> = [];
  let prev = "zh-CN";
  for (let i = 0; i < hops; i++) {
    // pick next language from pool, skipping current; last hop lands on "en"
    let next: string;
    if (i === hops - 1) next = "en";
    else {
      next = POOL[(i + 1) % POOL.length];
      if (next === prev) next = POOL[(i + 2) % POOL.length];
    }
    chain.push([prev, next]);
    prev = next;
  }
  let pivoted = step1;
  for (const [from, to] of chain) {
    try { pivoted = await googleTranslate(pivoted, from, to); } catch { /* keep last */ }
  }

  // Final — LLM reconstruction back to source language, cleaning translation artifacts
  const targetLang = src === "auto" ? "the same language as the ORIGINAL text below" : src;
  const finalOut = await callLLM(
    providers,
    `You are a professional editor. You will receive an ORIGINAL text and a MACHINE-TRANSLATED noisy version of the same content that has been pivoted through several languages. Reconstruct a clean, natural, human-sounding version in ${targetLang}. Rules: preserve the original meaning, facts, names, numbers, and any quotations from the ORIGINAL exactly; do NOT invent information; vary sentence rhythm; remove translation artifacts and awkward phrasing; keep paragraph breaks. Return ONLY the reconstructed text, no preamble.`,
    `ORIGINAL:\n${text}\n\nNOISY PIVOTED VERSION:\n${pivoted}`,
    0.75,
  );
  return finalOut;
}


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const groqKey = Deno.env.get("GROQ_API_KEY");
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  if (!groqKey && !lovableKey) {
    return new Response(
      JSON.stringify({ error: "Rewriter is not configured (missing GROQ_API_KEY and LOVABLE_API_KEY)." }),
      { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const body = (await req.json()) as Partial<RewriteRequest>;
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim()) {
      return new Response(
        JSON.stringify({ error: "Please provide some text to rewrite." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (text.length > MAX_CHARS) {
      return new Response(
        JSON.stringify({ error: `Text is too long. Maximum is ${MAX_CHARS.toLocaleString()} characters.` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const opts: RewriteRequest = {
      text,
      rewriteType: body.rewriteType || "paraphrase",
      strength: (body.strength as Strength) || "balanced",
      tone: body.tone || "neutral",
      language: body.language || "auto",
      preserveMeaning: body.preserveMeaning !== false,
      keepFormatting: !!body.keepFormatting,
      improveGrammar: !!body.improveGrammar,
      removeRepetition: !!body.removeRepetition,
      varySentenceStructure: !!body.varySentenceStructure,
      keepCitationsAndQuotes: !!body.keepCitationsAndQuotes,
    };

    const systemPrompt = buildSystemPrompt(opts);
    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: text },
    ];

    type Provider = { name: string; url: string; model: string; key: string };
    const providers: Provider[] = [];
    if (groqKey) providers.push({ name: "groq", url: GROQ_URL, model: GROQ_MODEL, key: groqKey });
    if (lovableKey) providers.push({ name: "lovable", url: LOVABLE_AI_URL, model: LOVABLE_MODEL, key: lovableKey });

    let rewritten = "";
    let lastError: { status: number; message: string } | null = null;

    // Multi-stage translation-pivot humanizer (adapted from anasu1/text-humanizer)
    if (opts.rewriteType === "humanize") {
      try {
        rewritten = await humanizePipeline(text, providers, opts.language, opts.strength);
      } catch (e) {
        lastError = { status: 502, message: e instanceof Error ? e.message : "Humanizer pipeline failed." };
      }
    }

    for (const p of rewritten ? [] : providers) {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (p.name === "lovable") headers["Lovable-API-Key"] = p.key;
      else headers["Authorization"] = `Bearer ${p.key}`;

      const upstream = await fetch(p.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: p.model,
          messages,
          temperature: 0.7,
        }),
      });

      if (upstream.ok) {
        const data = await upstream.json();
        let out: string = data?.choices?.[0]?.message?.content ?? "";
        out = out.replace(/^```[a-zA-Z]*\n?|\n?```$/g, "").trim();
        if (out) {
          rewritten = out;
          break;
        }
        lastError = { status: 502, message: "Empty response from model." };
        continue;
      }

      const t = await upstream.text();
      if (upstream.status === 429) {
        lastError = { status: 429, message: "Rate limit reached. Trying fallback..." };
      } else if (upstream.status === 402) {
        lastError = { status: 402, message: "AI credits exhausted on " + p.name + "." };
      } else {
        lastError = { status: 502, message: `${p.name} error (${upstream.status}): ${t.slice(0, 200)}` };
      }
    }

    if (!rewritten) {
      const status = lastError?.status ?? 502;
      const msg = lastError?.message ?? "All AI providers failed.";
      return new Response(
        JSON.stringify({ error: msg }),
        { status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }


    return new Response(
      JSON.stringify({
        rewrittenText: rewritten,
        stats: {
          originalWordCount: wordCount(text),
          rewrittenWordCount: wordCount(rewritten),
          changeLevel: changeLevel(text, rewritten),
        },
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
