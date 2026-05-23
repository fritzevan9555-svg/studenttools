import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const FIRECRAWL_V2 = "https://api.firecrawl.dev/v2";
const MAX_SENTENCES = 25;
const SOURCES_PER_SENTENCE = 3;
const MIN_SENTENCE_WORDS = 6;
const FLAG_THRESHOLD = 0.55;
const REVIEW_THRESHOLD = 0.35;

type SourceMatch = { url: string; title: string; score: number };
type SentenceResult = {
  text: string;
  status: "clean" | "review" | "flagged";
  topScore: number;
  sources: SourceMatch[];
};

function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const parts = cleaned.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
  return parts.map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= MIN_SENTENCE_WORDS);
}

function normalize(t: string): string {
  return t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

function tokens(t: string): string[] {
  const n = normalize(t);
  return n ? n.split(" ") : [];
}

function tf(words: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of words) m.set(w, (m.get(w) || 0) + 1);
  return m;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0, na = 0, nb = 0;
  for (const [, v] of a) na += v * v;
  for (const [, v] of b) nb += v * v;
  for (const [k, v] of a) {
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function trigrams(words: string[]): Set<string> {
  const s = new Set<string>();
  for (let i = 0; i < words.length - 2; i++) s.add(words[i] + " " + words[i + 1] + " " + words[i + 2]);
  return s;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function bestWindowScore(sentence: string, source: string): number {
  const sWords = tokens(sentence);
  const dWords = tokens(source);
  if (sWords.length < 3 || dWords.length < sWords.length) return 0;
  const win = Math.max(sWords.length, Math.min(dWords.length, Math.round(sWords.length * 1.5)));
  const step = Math.max(1, Math.floor(win / 3));
  const sTf = tf(sWords);
  const sTri = trigrams(sWords);
  let best = 0;
  for (let i = 0; i + win <= dWords.length; i += step) {
    const slice = dWords.slice(i, i + win);
    const c = cosine(sTf, tf(slice));
    const j = jaccard(sTri, trigrams(slice));
    const combined = 0.6 * c + 0.4 * j;
    if (combined > best) best = combined;
    if (best > 0.95) break;
  }
  // Also try whole-doc trigram overlap as a safety net for very long sources
  const docJ = jaccard(sTri, trigrams(dWords.slice(0, 5000)));
  if (docJ > best) best = (docJ + best) / 2;
  return Math.min(1, best);
}

async function firecrawlSearch(apiKey: string, query: string): Promise<{ url: string; title: string }[]> {
  try {
    const r = await fetch(`${FIRECRAWL_V2}/search`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: `"${query.slice(0, 200)}"`, limit: SOURCES_PER_SENTENCE }),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const items = data?.data?.web || data?.web || data?.data || [];
    return (Array.isArray(items) ? items : [])
      .map((x: any) => ({ url: x.url || x.link, title: x.title || x.url || "Untitled" }))
      .filter((x: any) => x.url);
  } catch {
    return [];
  }
}

async function firecrawlScrape(apiKey: string, url: string): Promise<string> {
  try {
    const r = await fetch(`${FIRECRAWL_V2}/scrape`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true, timeout: 15000 }),
    });
    if (!r.ok) return "";
    const data = await r.json();
    return data?.data?.markdown || data?.markdown || "";
  } catch {
    return "";
  }
}

async function analyzeSentence(apiKey: string, sentence: string): Promise<SentenceResult> {
  const results = await firecrawlSearch(apiKey, sentence);
  const scored: SourceMatch[] = [];
  await Promise.all(
    results.slice(0, SOURCES_PER_SENTENCE).map(async (r) => {
      const body = await firecrawlScrape(apiKey, r.url);
      if (!body) return;
      const score = bestWindowScore(sentence, body);
      scored.push({ url: r.url, title: r.title, score });
    }),
  );
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0]?.score ?? 0;
  const status: SentenceResult["status"] = top >= FLAG_THRESHOLD ? "flagged" : top >= REVIEW_THRESHOLD ? "review" : "clean";
  return { text: sentence, status, topScore: Math.round(top * 100) / 100, sources: scored };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const apiKey = Deno.env.get("FIRECRAWL_API_KEY");
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "Web search is not configured (missing FIRECRAWL_API_KEY)." }), {
      status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  try {
    const { text } = await req.json();
    if (typeof text !== "string" || text.trim().length < 100) {
      return new Response(JSON.stringify({ error: "Please provide at least 100 characters of text." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const allSentences = splitSentences(text);
    const truncated = allSentences.length > MAX_SENTENCES;
    const sentences = allSentences.slice(0, MAX_SENTENCES);

    // Run with concurrency limit 4
    const out: SentenceResult[] = new Array(sentences.length);
    let cursor = 0;
    const workers = Array.from({ length: 4 }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= sentences.length) break;
        try { out[i] = await analyzeSentence(apiKey, sentences[i]); }
        catch { out[i] = { text: sentences[i], status: "clean", topScore: 0, sources: [] }; }
      }
    });
    await Promise.all(workers);

    const checkedSentences = out.length;
    const flagged = out.filter((s) => s.status === "flagged");
    const overallSimilarity = checkedSentences
      ? Math.round((out.reduce((a, s) => a + s.topScore, 0) / checkedSentences) * 100)
      : 0;
    const plagiarismPercent = checkedSentences ? Math.round((flagged.length / checkedSentences) * 100) : 0;

    return new Response(JSON.stringify({
      overallSimilarity,
      plagiarismPercent,
      checkedSentences,
      flaggedSentences: flagged.length,
      totalSentences: allSentences.length,
      truncated,
      sentences: out,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
