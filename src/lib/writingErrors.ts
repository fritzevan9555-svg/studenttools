// Writing Error Adder — deterministic-ish text degradation utilities.
// Each frequency is 0..1 and only affects its own category.

const rand = () => Math.random();
const chance = (p: number) => rand() < p;
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];

const COMMON_MISSPELLINGS: Record<string, string[]> = {
  the: ["teh", "hte"],
  and: ["adn", "an"],
  you: ["yuo", "u"],
  your: ["youre", "ur"],
  "you're": ["your"],
  their: ["thier", "there"],
  there: ["thier", "their"],
  they: ["tey", "thay"],
  with: ["wiht", "wth"],
  that: ["taht", "tat"],
  have: ["hav", "ahve"],
  about: ["abot", "abut"],
  because: ["becuase", "becouse"],
  really: ["realy", "rly"],
  receive: ["recieve"],
  believe: ["beleive"],
  separate: ["seperate"],
  definitely: ["definately"],
  necessary: ["neccessary"],
  tomorrow: ["tommorow"],
  through: ["thru"],
  would: ["wuld", "wold"],
  could: ["culd", "cold"],
  should: ["shuld", "shold"],
  going: ["goin", "gonig"],
  going_to: ["gonna"],
  want_to: ["wanna"],
  a_lot: ["alot"],
};

const HOMOPHONES: Record<string, string> = {
  your: "you're",
  "you're": "your",
  their: "there",
  there: "their",
  its: "it's",
  "it's": "its",
  then: "than",
  than: "then",
  to: "too",
  too: "to",
  affect: "effect",
  effect: "affect",
  loose: "lose",
  lose: "loose",
};

const KEYBOARD_NEIGHBORS: Record<string, string> = {
  a: "s", s: "d", d: "f", f: "g", g: "h", h: "j", j: "k", k: "l",
  q: "w", w: "e", e: "r", r: "t", t: "y", y: "u", u: "i", i: "o", o: "p",
  z: "x", x: "c", c: "v", v: "b", b: "n", n: "m",
};

// ─── SPELLING ────────────────────────────────────────────────────────────────
function misspellWord(word: string): string {
  // preserve trailing punctuation and capitalization
  const m = word.match(/^([^\p{L}\p{N}']*)([\p{L}\p{N}']+)(.*)$/u);
  if (!m) return word;
  const [, pre, core, post] = m;
  if (core.length < 3) return word;
  const lower = core.toLowerCase();
  const wasCap = core[0] === core[0].toUpperCase();

  let out = lower;
  const strategies = [
    () => {
      const list = COMMON_MISSPELLINGS[lower];
      return list ? pick(list) : null;
    },
    () => {
      // drop a letter
      const i = 1 + Math.floor(rand() * (lower.length - 1));
      return lower.slice(0, i) + lower.slice(i + 1);
    },
    () => {
      // swap two neighbors
      if (lower.length < 4) return null;
      const i = 1 + Math.floor(rand() * (lower.length - 2));
      return lower.slice(0, i) + lower[i + 1] + lower[i] + lower.slice(i + 2);
    },
    () => {
      // duplicate a letter
      const i = Math.floor(rand() * lower.length);
      return lower.slice(0, i) + lower[i] + lower.slice(i);
    },
    () => {
      // keyboard neighbor
      const i = Math.floor(rand() * lower.length);
      const n = KEYBOARD_NEIGHBORS[lower[i]];
      return n ? lower.slice(0, i) + n + lower.slice(i + 1) : null;
    },
  ];
  for (let tries = 0; tries < 4; tries++) {
    const r = pick(strategies)();
    if (r && r !== lower) { out = r; break; }
  }
  if (wasCap) out = out[0].toUpperCase() + out.slice(1);
  return pre + out + post;
}

function applySpelling(text: string, freq: number): string {
  if (freq <= 0) return text;
  // scale: per-word probability ~ 0..0.45
  const p = freq * 0.45;
  return text.split(/(\s+)/).map((tok) => {
    if (/^\s+$/.test(tok)) return tok;
    if (!/\p{L}/u.test(tok)) return tok;
    return chance(p) ? misspellWord(tok) : tok;
  }).join("");
}

// ─── GRAMMAR ─────────────────────────────────────────────────────────────────
const ARTICLES = new Set(["a", "an", "the"]);
const AUX = new Set(["is", "are", "was", "were", "am", "have", "has", "had", "do", "does", "did", "will", "would", "can", "could", "should"]);
const VERB_SWAPS: Record<string, string> = {
  is: "are", are: "is", was: "were", were: "was",
  has: "have", have: "has",
  does: "do", do: "does",
  go: "goes", goes: "go",
  run: "runs", runs: "run",
  eat: "eats", eats: "eat",
  make: "makes", makes: "make",
  take: "takes", takes: "take",
  // tense flips
  walked: "walk", walk: "walked",
  played: "play", played_play: "played",
  went: "go", came: "come", saw: "see", made: "make", took: "take",
};

function pluralize(w: string) {
  if (/[sxz]$|[cs]h$/i.test(w)) return w + "es";
  if (/[^aeiou]y$/i.test(w)) return w.slice(0, -1) + "ies";
  return w + "s";
}
function singularize(w: string) {
  if (/ies$/i.test(w)) return w.slice(0, -3) + "y";
  if (/ses$|xes$|zes$|ches$|shes$/i.test(w)) return w.slice(0, -2);
  if (/s$/i.test(w) && !/ss$/i.test(w)) return w.slice(0, -1);
  return w;
}

function applyGrammar(text: string, freq: number): string {
  if (freq <= 0) return text;
  const p = freq * 0.35;

  // tokenize keeping whitespace
  const tokens = text.split(/(\s+)/);
  const out: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (/^\s+$/.test(tok) || tok === "") { out.push(tok); continue; }

    const m = tok.match(/^([^\p{L}\p{N}']*)([\p{L}\p{N}']+)(.*)$/u);
    if (!m) { out.push(tok); continue; }
    const [, pre, core, post] = m;
    const lower = core.toLowerCase();
    const wasCap = core[0] === core[0].toUpperCase();

    // 1. drop articles
    if (ARTICLES.has(lower) && chance(p)) {
      // also consume following space
      if (i + 1 < tokens.length && /^\s+$/.test(tokens[i + 1])) i++;
      continue;
    }
    // 2. drop auxiliary
    if (AUX.has(lower) && chance(p * 0.6)) {
      if (i + 1 < tokens.length && /^\s+$/.test(tokens[i + 1])) i++;
      continue;
    }
    // 3. swap verb form / S-V agreement
    if (VERB_SWAPS[lower] && chance(p * 0.7)) {
      let rep = VERB_SWAPS[lower];
      if (wasCap) rep = rep[0].toUpperCase() + rep.slice(1);
      out.push(pre + rep + post);
      continue;
    }
    // 4. homophone confusion
    if (HOMOPHONES[lower] && chance(p * 0.5)) {
      let rep = HOMOPHONES[lower];
      if (wasCap) rep = rep[0].toUpperCase() + rep.slice(1);
      out.push(pre + rep + post);
      continue;
    }
    // 5. plural/singular flip on plain nouns (heuristic: lowercase 4+ letter words ending in s or not, occasionally)
    if (!wasCap && lower.length >= 4 && chance(p * 0.25)) {
      const flipped = /s$/i.test(lower) && !/ss$/i.test(lower) ? singularize(lower) : pluralize(lower);
      if (flipped !== lower) { out.push(pre + flipped + post); continue; }
    }

    out.push(tok);
  }

  let result = out.join("");

  // 6. occasional word-order swap inside sentences
  result = result.replace(/([.!?]\s+|^)([^.!?]+)([.!?])/g, (full, lead, body, end) => {
    if (!chance(p * 0.4)) return full;
    const words = body.trim().split(/\s+/);
    if (words.length < 4) return full;
    const i = 1 + Math.floor(rand() * (words.length - 2));
    [words[i], words[i + 1]] = [words[i + 1], words[i]];
    return lead + words.join(" ") + end;
  });

  return result;
}

// ─── PUNCTUATION ─────────────────────────────────────────────────────────────
function applyPunctuation(text: string, freq: number): string {
  if (freq <= 0) return text;
  const p = freq * 0.5;
  let out = text;

  // 1. remove some commas
  out = out.replace(/,/g, (c) => (chance(p) ? "" : c));
  // 2. remove some periods (but not the very last char)
  out = out.replace(/\.(\s+[A-Z])/g, (full, tail) => (chance(p * 0.6) ? tail : full));
  // 3. drop ? and !
  out = out.replace(/[?!]/g, (c) => (chance(p * 0.5) ? "" : c));

  // 4. lowercase after period sometimes
  out = out.replace(/([.!?]\s+)([A-Z])/g, (_full, lead, ch) =>
    chance(p * 0.6) ? lead + ch.toLowerCase() : _full
  );

  // 5. insert extra commas in random spots between words
  out = out.replace(/(\p{L}+) (\p{L}+)/gu, (full, a, b) =>
    chance(p * 0.25) ? `${a}, ${b}` : full
  );

  // 6. random unnecessary periods mid-sentence
  out = out.replace(/(\p{L}+) (\p{L}+)/gu, (full, a, b) =>
    chance(p * 0.08) ? `${a}. ${b.toLowerCase()}` : full
  );

  // 7. awkward punctuation glued to word
  out = out.replace(/(\p{L}) (\p{L})/gu, (full, a, b) =>
    chance(p * 0.05) ? `${a} ,${b}` : full
  );

  return out;
}

export interface ErrorFreqs {
  grammar: number;   // 0..1
  spelling: number;  // 0..1
  punctuation: number; // 0..1
}

export function addWritingErrors(text: string, f: ErrorFreqs): string {
  let t = text;
  // order: grammar first (works on real words), then spelling, then punctuation
  t = applyGrammar(t, f.grammar);
  t = applySpelling(t, f.spelling);
  t = applyPunctuation(t, f.punctuation);
  return t;
}
