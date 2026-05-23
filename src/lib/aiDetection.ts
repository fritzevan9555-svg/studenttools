// Local heuristic AI-writing detector. Fully client-side, no API calls.

export type Confidence = "Low" | "Medium" | "High";
export type Risk = "low" | "medium" | "high";

export interface AIMetrics {
  repetitionScore: number;
  sentenceVariationScore: number;
  vocabularyDiversityScore: number;
  predictabilityScore: number;
  burstinessScore: number;
  genericPhrasingScore: number;
}

export interface SentenceAnalysis {
  sentence: string;
  risk: Risk;
  reason: string;
}

export interface AICheckResult {
  aiProbability: number;
  humanProbability: number;
  confidence: Confidence;
  summary: string;
  metrics: AIMetrics;
  sentenceAnalysis: SentenceAnalysis[];
  wordCount: number;
  warning?: string;
}

export const GENERIC_PHRASES = [
  "in conclusion",
  "it is important to note",
  "furthermore",
  "moreover",
  "in today's world",
  "this essay will discuss",
  "overall",
  "in summary",
  "it can be argued",
  "plays a crucial role",
  "a significant impact",
  "in the modern era",
  "delve into",
  "navigate the complexities",
  "it is worth noting",
  "on the other hand",
  "additionally",
  "consequently",
  "as a result",
  "in essence",
  "ultimately",
  "a wide range of",
  "play a vital role",
  "it is essential",
  "remarkable",
  "tapestry",
  "underscores the importance",
];

const CITATION_REGEXES = [
  /"[^"]+"/g,                       // straight double quotes
  /"[^"]+"/g,                     // curly double quotes
  /\([^)]*\d{4}[^)]*\)/g,           // (Author, 2020)
  /\[\d+(?:[-,\s\d]*)?\]/g,         // [1] [1,2] [1-3]
];

export function stripCitations(text: string): string {
  let out = text;
  for (const re of CITATION_REGEXES) out = out.replace(re, " ");
  return out.replace(/\s+/g, " ").trim();
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z'']+/g) ?? []);
}

function mean(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}
function stdev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(mean(arr.map((x) => (x - m) ** 2)));
}
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

function repetitionScore(words: string[]): number {
  if (words.length < 5) return 0;
  const stop = new Set([
    "the","a","an","and","or","but","of","to","in","is","it","that","this","for","on","with","as","by","at","be","are","was","were","from","has","have","had","not","i","you","he","she","they","we","his","her","their","our","its","my","your",
  ]);
  const counts = new Map<string, number>();
  let content = 0;
  for (const w of words) {
    if (stop.has(w) || w.length < 4) continue;
    content++;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  if (content === 0) return 0;
  let repeated = 0;
  counts.forEach((c) => { if (c >= 3) repeated += c; });
  // bigram repetition
  const bigrams = new Map<string, number>();
  for (let i = 0; i < words.length - 1; i++) {
    const b = words[i] + " " + words[i + 1];
    bigrams.set(b, (bigrams.get(b) ?? 0) + 1);
  }
  let bigramRep = 0;
  bigrams.forEach((c) => { if (c >= 2) bigramRep += c; });
  const raw = (repeated / content) * 140 + (bigramRep / Math.max(1, bigrams.size)) * 120;
  return clamp(raw);
}

function vocabularyDiversityScore(words: string[]): number {
  // Returns AI-likelihood: low diversity => high score.
  if (words.length < 20) return 30;
  const unique = new Set(words).size;
  const ttr = unique / words.length;
  // typical human ~0.4-0.6 for short texts; lower = more AI-like
  const score = (0.6 - Math.min(ttr, 0.6)) / 0.6 * 100;
  return clamp(score);
}

function burstinessAndVariation(sentences: string[]): { burstiness: number; variation: number } {
  const lens = sentences.map((s) => tokenizeWords(s).length).filter((n) => n > 0);
  if (lens.length < 3) return { burstiness: 60, variation: 60 };
  const m = mean(lens);
  const sd = stdev(lens);
  const cov = m > 0 ? sd / m : 0; // coefficient of variation
  // Human writing CoV ~0.5-0.9; lower = more AI-like
  const variationAI = clamp((0.7 - Math.min(cov, 0.7)) / 0.7 * 100);
  // Burstiness via Kumar: (sd - m)/(sd + m). Human ~ closer to 0 or positive.
  const b = sd + m > 0 ? (sd - m) / (sd + m) : -1;
  // Map: very negative b => AI-like
  const burstinessAI = clamp(((-b) + 0.2) * 80);
  return { burstiness: burstinessAI, variation: variationAI };
}

function genericPhrasingScore(text: string): { score: number; hits: string[] } {
  const low = text.toLowerCase();
  const hits: string[] = [];
  for (const p of GENERIC_PHRASES) {
    if (low.includes(p)) hits.push(p);
  }
  const words = tokenizeWords(text).length || 1;
  const density = hits.length / (words / 120); // hits per ~120 words
  return { score: clamp(density * 45), hits };
}

function predictabilityScore(sentences: string[], words: string[]): number {
  if (sentences.length < 3) return 30;
  const transitions = ["however","therefore","furthermore","moreover","additionally","consequently","thus","hence","meanwhile","nevertheless"];
  let t = 0;
  for (const s of sentences) {
    const first = (s.toLowerCase().match(/[a-z]+/) ?? [""])[0];
    if (transitions.includes(first)) t++;
  }
  const tRatio = t / sentences.length;
  // Repeated sentence starters
  const starters = new Map<string, number>();
  for (const s of sentences) {
    const first = (s.toLowerCase().match(/[a-z]+/) ?? [""])[0];
    if (first) starters.set(first, (starters.get(first) ?? 0) + 1);
  }
  let repStart = 0;
  starters.forEach((c) => { if (c >= 2) repStart += c - 1; });
  const repStartRatio = repStart / sentences.length;
  return clamp(tRatio * 180 + repStartRatio * 120);
}

function scoreSentence(sentence: string, avgLen: number, sdLen: number): { risk: Risk; reason: string; raw: number } {
  const words = tokenizeWords(sentence);
  const len = words.length;
  const low = sentence.toLowerCase();
  let raw = 0;
  const reasons: string[] = [];

  // generic phrasing
  for (const p of GENERIC_PHRASES) {
    if (low.includes(p)) { raw += 25; reasons.push(`uses generic phrase "${p}"`); break; }
  }
  // length close to mean (low variation)
  if (sdLen > 0 && Math.abs(len - avgLen) < sdLen * 0.3 && len > 10) {
    raw += 15;
    reasons.push("length closely matches the document average");
  }
  // overly polished / hedging adverbs
  const polish = ["arguably","notably","significantly","substantially","ultimately","essentially","fundamentally","particularly"];
  let polishHits = 0;
  for (const w of polish) if (low.includes(" " + w + " ") || low.startsWith(w + " ")) polishHits++;
  if (polishHits) { raw += polishHits * 12; reasons.push("formal hedging language"); }
  // very long uniform clause structure
  if (len > 28) { raw += 10; reasons.push("long, evenly-paced sentence"); }
  // repetition within sentence
  const unique = new Set(words).size;
  if (len > 8 && unique / len < 0.55) { raw += 15; reasons.push("repeats vocabulary"); }

  const risk: Risk = raw >= 35 ? "high" : raw >= 18 ? "medium" : "low";
  const reason = reasons.length ? reasons.join("; ") : "Sentence shows natural variation.";
  return { risk, reason, raw };
}

export function analyzeText(input: string, opts: { excludeCitations?: boolean } = {}): AICheckResult {
  const text = (opts.excludeCitations ? stripCitations(input) : input).trim();
  const words = tokenizeWords(text);
  const sentences = splitSentences(text);
  const wordCount = words.length;

  if (wordCount < 50) {
    return {
      aiProbability: 0,
      humanProbability: 0,
      confidence: "Low",
      summary: "Not enough text for a reliable analysis. Please provide at least 50 words.",
      metrics: {
        repetitionScore: 0, sentenceVariationScore: 0, vocabularyDiversityScore: 0,
        predictabilityScore: 0, burstinessScore: 0, genericPhrasingScore: 0,
      },
      sentenceAnalysis: [],
      wordCount,
      warning: "Text too short — provide at least 50 words for an estimate.",
    };
  }

  const rep = repetitionScore(words);
  const vocab = vocabularyDiversityScore(words);
  const { burstiness, variation } = burstinessAndVariation(sentences);
  const generic = genericPhrasingScore(text);
  const predict = predictabilityScore(sentences, words);

  const metrics: AIMetrics = {
    repetitionScore: Math.round(rep),
    sentenceVariationScore: Math.round(variation),
    vocabularyDiversityScore: Math.round(vocab),
    predictabilityScore: Math.round(predict),
    burstinessScore: Math.round(burstiness),
    genericPhrasingScore: Math.round(generic.score),
  };

  // Weighted blend
  const aiRaw =
    rep * 0.15 +
    variation * 0.22 +
    vocab * 0.13 +
    predict * 0.18 +
    burstiness * 0.17 +
    generic.score * 0.15;

  // Calibrate to avoid extremes
  const aiProbability = Math.round(clamp(20 + (aiRaw - 30) * 0.9));
  const humanProbability = 100 - aiProbability;

  let confidence: Confidence = "Low";
  if (wordCount >= 300) confidence = aiProbability > 70 || aiProbability < 30 ? "High" : "Medium";
  else if (wordCount >= 150) confidence = "Medium";

  const lens = sentences.map((s) => tokenizeWords(s).length);
  const avgLen = mean(lens);
  const sdLen = stdev(lens);
  const sentenceAnalysis: SentenceAnalysis[] = sentences.map((s) => {
    const { risk, reason } = scoreSentence(s, avgLen, sdLen);
    return { sentence: s, risk, reason };
  });

  let summary: string;
  if (aiProbability >= 65) {
    summary = "This text shows several patterns commonly associated with AI-generated writing, including consistent sentence rhythm and recurring generic phrasing.";
  } else if (aiProbability >= 45) {
    summary = "This text contains a mix of human-like and AI-like patterns. It could be human writing with formal structure, or AI output that has been lightly edited.";
  } else {
    summary = "This text appears more human-like based on sentence variation, vocabulary diversity and natural irregularity.";
  }
  if (generic.hits.length >= 3) {
    summary += ` Notable generic phrases detected: ${generic.hits.slice(0, 4).map((h) => `"${h}"`).join(", ")}.`;
  }

  return {
    aiProbability,
    humanProbability,
    confidence,
    summary,
    metrics,
    sentenceAnalysis,
    wordCount,
  };
}

export const SAMPLE_TEXT =
  "In today's world, technology plays a crucial role in shaping the way we live and work. Furthermore, it is important to note that artificial intelligence has had a significant impact on numerous industries. Moreover, businesses are increasingly leveraging machine learning to optimize their operations. In conclusion, the integration of advanced technologies continues to transform our society in profound and meaningful ways. It can be argued that these developments will only accelerate in the coming years, ultimately reshaping the global economy.";
