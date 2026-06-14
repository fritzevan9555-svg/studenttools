// Raw HTML imports (Vite ?raw)
import frameLogoOutro from "./templates/frame-logo-outro.html?raw";
import deckSwiss from "./templates/deck-swiss-international.html?raw";
import deckGuizang from "./templates/deck-guizang-editorial.html?raw";
import docKami from "./templates/doc-kami-parchment.html?raw";
import articleMag from "./templates/article-magazine.html?raw";
import cardXhs from "./templates/card-xiaohongshu.html?raw";
import cardTwitter from "./templates/card-twitter.html?raw";
import frameGlitch from "./templates/frame-glitch-title.html?raw";

export type Field = {
  key: string;
  label: string;
  default: string;
  // string to find in raw html and replace with the user value (global)
  find: string;
  multiline?: boolean;
};

export type Template = {
  id: string;
  name: string;
  category: "decks" | "docs" | "cards" | "frames";
  blurb: string;
  raw: string;
  fields: Field[];
  exportName: string;
  // approximate aspect ratio for preview frame (w/h). undefined = freeform
  aspect?: number;
};

export const CATEGORIES = [
  { id: "decks" as const, label: "Decks", desc: "Multi-slide presentations" },
  { id: "docs" as const, label: "Docs", desc: "Long-form editorial documents" },
  { id: "cards" as const, label: "Cards", desc: "Social & marketing cards" },
  { id: "frames" as const, label: "Frames", desc: "Hero / opener / outro frames" },
];

export const TEMPLATES: Template[] = [
  // ---------- FRAMES ----------
  {
    id: "frame-logo-outro",
    name: "Logo Outro",
    category: "frames",
    blurb: "Cinematic logo reveal — pieces assemble, glow bloom, tagline rises.",
    raw: frameLogoOutro,
    exportName: "logo-outro",
    aspect: 16 / 10,
    fields: [
      { key: "brand", label: "Brand", default: "HTML Anything", find: "HTML Anything" },
      { key: "tagline", label: "Tagline", default: "Anything → beautiful HTML", find: "Anything → " },
      { key: "url", label: "URL", default: "htmlanything.dev", find: "htmlanything.dev" },
      { key: "handle", label: "Handle", default: "@htmlanything", find: "@htmlanything" },
    ],
  },
  {
    id: "frame-glitch-title",
    name: "Glitch Title",
    category: "frames",
    blurb: "Cyan/magenta chromatic offset, CRT scanlines, cyberpunk hero card.",
    raw: frameGlitch,
    exportName: "glitch-title",
    aspect: 16 / 9,
  fields: [], // user can edit raw later — keep zero-config for v1
  },
  // ---------- DECKS ----------
  {
    id: "deck-swiss-international",
    name: "Swiss International",
    category: "decks",
    blurb: "16-col grid, Klein Blue accent — cold, rational, institutional.",
    raw: deckSwiss,
    exportName: "deck-swiss",
    aspect: 16 / 9,
    fields: [
      { key: "title", label: "Cover Title", default: "Designing\nintelligence\non warm paper.", find: "Designing<br/>intelligence<br/>on warm paper.", multiline: true },
      { key: "kicker", label: "Cover Kicker", default: "№01 · A LANDMARK", find: "№01 · A LANDMARK" },
      { key: "project", label: "Project Label", default: "OPEN DESIGN — 2026 ROADMAP", find: "OPEN DESIGN — 2026 ROADMAP" },
    ],
  },
  {
    id: "deck-guizang-editorial",
    name: "Guizang Editorial",
    category: "decks",
    blurb: "Magazine × e-ink editorial deck — locked layouts, painterly palette.",
    raw: deckGuizang,
    exportName: "deck-guizang",
    aspect: 16 / 9,
    fields: [],
  },
  // ---------- DOCS ----------
  {
    id: "doc-kami-parchment",
    name: "Kami Parchment",
    category: "docs",
    blurb: "Warm cream ground, ink-blue accent, single serif voice.",
    raw: docKami,
    exportName: "doc-kami",
    fields: [
      { key: "headline", label: "Headline", default: "Designing intelligence on warm paper.", find: "Designing <span style=\"font-style:italic\" class=\"ink-blue\">intelligence</span><br/>\n      on warm paper." },
      { key: "lede", label: "Lede paragraph", default: "The open-source design studio for editorial documents…", find: "The open-source design studio for editorial documents and slide decks — typeset by your own coding agent. Pure white is a screen affordance, not a publishing convention. Paper has temperature, and so does type.", multiline: true },
      { key: "studio", label: "Studio Label", default: "KAMI · Open Design", find: "KAMI · Open Design" },
    ],
  },
  {
    id: "article-magazine",
    name: "Magazine Article",
    category: "docs",
    blurb: "Editorial article layout — drop caps, serif body, marginalia.",
    raw: articleMag,
    exportName: "article-magazine",
    fields: [],
  },
  // ---------- CARDS ----------
  {
    id: "card-xiaohongshu",
    name: "Xiaohongshu Card Set",
    category: "cards",
    blurb: "7-card pastel carousel — perfect for social posts.",
    raw: cardXhs,
    exportName: "xhs-cards",
    fields: [],
  },
  {
    id: "card-twitter",
    name: "Twitter Card",
    category: "cards",
    blurb: "Single quotable card optimised for X / Twitter.",
    raw: cardTwitter,
    exportName: "twitter-card",
    fields: [],
  },
];

export function renderTemplate(t: Template, values: Record<string, string>): string {
  let html = t.raw;
  for (const f of t.fields) {
    const v = values[f.key] ?? f.default;
    // Convert newlines to <br/> for known multiline fields
    const replacement = f.multiline ? v.replace(/\n/g, "<br/>") : v;
    // Replace first occurrence (template authors guard against multi-hit)
    html = html.split(f.find).join(replacement);
  }
  return html;
}
