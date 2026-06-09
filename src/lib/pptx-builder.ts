import PptxGenJS from "pptxgenjs";

export type SlideLayout = "title" | "bullets" | "two-column" | "stat" | "quote" | "image";

export interface SlideSpec {
  title: string;
  layout?: SlideLayout;
  bullets?: string[];
  columns?: { heading: string; bullets: string[] }[];
  stats?: { value: string; label: string }[];
  quote?: string;
  author?: string;
  body?: string;
  imagePrompt?: string;
  imageDataUrl?: string; // populated client-side after fetching
  notes?: string;
}

export interface DeckSpec {
  title: string;
  subtitle?: string;
  slides: SlideSpec[];
}

export interface ThemeSpec {
  name: string;
  bg: string;        // hex without #
  surface: string;
  accent: string;
  accent2: string;
  text: string;
  muted: string;
  titleFont: string;
  bodyFont: string;
  dark: boolean;
}

export const THEMES: Record<string, ThemeSpec> = {
  midnight: {
    name: "Midnight Indigo",
    bg: "0A0A1A", surface: "141432", accent: "6366F1", accent2: "F59E0B",
    text: "F8FAFC", muted: "94A3B8", titleFont: "Georgia", bodyFont: "Calibri", dark: true,
  },
  noir: {
    name: "Noir & Gold",
    bg: "0D0D0D", surface: "1A1A1A", accent: "C9A84C", accent2: "F0D78C",
    text: "F5F5F0", muted: "9B9B95", titleFont: "Georgia", bodyFont: "Calibri", dark: true,
  },
  charcoal: {
    name: "Charcoal Ember",
    bg: "1A1A1A", surface: "2D2D2D", accent: "E85D3A", accent2: "F2A65A",
    text: "F4F4F4", muted: "A8A8A8", titleFont: "Arial Black", bodyFont: "Arial", dark: true,
  },
  ocean: {
    name: "Ocean Deep",
    bg: "0C2340", surface: "1A4A6E", accent: "5CBDB9", accent2: "F4D35E",
    text: "F0F7FA", muted: "9FB8C8", titleFont: "Cambria", bodyFont: "Calibri", dark: true,
  },
  emerald: {
    name: "Emerald Prestige",
    bg: "064E3B", surface: "0D7A5F", accent: "C9A84C", accent2: "F5F0E0",
    text: "F5F0E0", muted: "9FC5B0", titleFont: "Georgia", bodyFont: "Calibri", dark: true,
  },
  aurora: {
    name: "Glass Aurora",
    bg: "16213E", surface: "1A1A2E", accent: "A78BFA", accent2: "4ADE80",
    text: "F1F5F9", muted: "94A3B8", titleFont: "Trebuchet MS", bodyFont: "Calibri", dark: true,
  },
  forest: {
    name: "Forest & Moss",
    bg: "F5F5F0", surface: "FFFFFF", accent: "2C5F2D", accent2: "97BC62",
    text: "1F2A1F", muted: "5C6B5C", titleFont: "Cambria", bodyFont: "Calibri", dark: false,
  },
  terracotta: {
    name: "Terracotta & Sage",
    bg: "FBF5EE", surface: "FFFFFF", accent: "B85042", accent2: "A7BEAE",
    text: "2A1F1A", muted: "7A6A5E", titleFont: "Georgia", bodyFont: "Calibri", dark: false,
  },
  paper: {
    name: "Paper & Ink",
    bg: "F5F3EE", surface: "FFFFFF", accent: "0D0D0D", accent2: "C9A84C",
    text: "0D0D0D", muted: "595959", titleFont: "Georgia", bodyFont: "Calibri", dark: false,
  },
  coral: {
    name: "Coral Energy",
    bg: "FFFFFF", surface: "FFF7F1", accent: "F96167", accent2: "2F3C7E",
    text: "1F2937", muted: "6B7280", titleFont: "Trebuchet MS", bodyFont: "Calibri", dark: false,
  },
};

const W = 13.33, H = 7.5;

function addBg(slide: PptxGenJS.Slide, pres: PptxGenJS, t: ThemeSpec) {
  slide.background = { color: t.bg };
}

function addAccentBar(slide: PptxGenJS.Slide, pres: PptxGenJS, t: ThemeSpec, thin = false) {
  slide.addShape(pres.ShapeType.rect, {
    x: 0, y: 0, w: thin ? 0.2 : 0.4, h: H, fill: { color: t.accent }, line: { color: t.accent },
  });
}

function addFooter(slide: PptxGenJS.Slide, pres: PptxGenJS, t: ThemeSpec, deckTitle: string, page: string) {
  slide.addText(deckTitle, {
    x: 0.6, y: H - 0.45, w: 9, h: 0.3, fontFace: t.bodyFont, fontSize: 10, color: t.muted,
  });
  slide.addText(page, {
    x: W - 1.5, y: H - 0.45, w: 1.3, h: 0.3, fontFace: t.bodyFont, fontSize: 10, color: t.muted, align: "right",
  });
}

export async function buildPptx(deck: DeckSpec, themeKey: keyof typeof THEMES = "midnight"): Promise<Blob> {
  const t = THEMES[themeKey] ?? THEMES.midnight;
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = deck.title;

  const slides = deck.slides;
  const total = slides.length;

  slides.forEach((s, idx) => {
    const slide = pres.addSlide();
    addBg(slide, pres, t);
    const layout: SlideLayout = s.layout || (idx === 0 ? "title" : "bullets");
    const page = `${idx + 1} / ${total}`;

    if (layout === "title") {
      addAccentBar(slide, pres, t);
      // Optional hero image as right half
      if (s.imageDataUrl) {
        slide.addImage({ data: s.imageDataUrl, x: W / 2, y: 0, w: W / 2, h: H });
        slide.addShape(pres.ShapeType.rect, {
          x: W / 2, y: 0, w: W / 2, h: H,
          fill: { type: "solid", color: t.bg, transparency: 35 },
          line: { color: t.bg },
        });
      }
      slide.addText(deck.title || s.title || "Untitled", {
        x: 0.9, y: 2.4, w: s.imageDataUrl ? 5.8 : 11.6, h: 2.0,
        fontFace: t.titleFont, fontSize: 54, bold: true, color: t.text, valign: "middle",
      });
      if (deck.subtitle) {
        slide.addText(deck.subtitle, {
          x: 0.9, y: 4.5, w: s.imageDataUrl ? 5.8 : 11.6, h: 1.0,
          fontFace: t.bodyFont, fontSize: 22, color: t.muted,
        });
      }
      // accent underline
      slide.addShape(pres.ShapeType.rect, {
        x: 0.9, y: 4.35, w: 1.4, h: 0.06, fill: { color: t.accent2 }, line: { color: t.accent2 },
      });
      slide.addText("Generated with StudentTools", {
        x: 0.9, y: H - 0.6, w: 6, h: 0.3,
        fontFace: t.bodyFont, fontSize: 11, color: t.muted, italic: true,
      });
    }

    else if (layout === "bullets") {
      addAccentBar(slide, pres, t, true);
      slide.addText(s.title, {
        x: 0.7, y: 0.5, w: W - 1.4, h: 0.9,
        fontFace: t.titleFont, fontSize: 32, bold: true, color: t.text,
      });
      slide.addShape(pres.ShapeType.rect, {
        x: 0.7, y: 1.45, w: 1.4, h: 0.05, fill: { color: t.accent }, line: { color: t.accent },
      });
      const bullets = (s.bullets || []).filter(b => b?.trim());
      if (bullets.length) {
        slide.addText(
          bullets.map(b => ({ text: b, options: { bullet: { code: "25CF" }, paraSpaceAfter: 12, color: t.text } })),
          { x: 0.8, y: 1.8, w: W - 1.6, h: H - 2.6, fontFace: t.bodyFont, fontSize: 20, color: t.text, valign: "top" },
        );
      }
      addFooter(slide, pres, t, deck.title, page);
    }

    else if (layout === "two-column") {
      addAccentBar(slide, pres, t, true);
      slide.addText(s.title, {
        x: 0.7, y: 0.5, w: W - 1.4, h: 0.9,
        fontFace: t.titleFont, fontSize: 30, bold: true, color: t.text,
      });
      slide.addShape(pres.ShapeType.rect, {
        x: 0.7, y: 1.45, w: 1.4, h: 0.05, fill: { color: t.accent }, line: { color: t.accent },
      });
      const cols = s.columns || [];
      const colW = (W - 1.8) / 2;
      cols.slice(0, 2).forEach((col, i) => {
        const x = 0.7 + i * (colW + 0.4);
        slide.addShape(pres.ShapeType.rect, {
          x, y: 1.85, w: colW, h: H - 2.7,
          fill: { color: t.surface }, line: { color: t.surface },
        });
        slide.addText(col.heading || "", {
          x: x + 0.3, y: 2.0, w: colW - 0.6, h: 0.55,
          fontFace: t.titleFont, fontSize: 18, bold: true, color: t.accent,
        });
        slide.addText(
          (col.bullets || []).map(b => ({ text: b, options: { bullet: { code: "25CF" }, paraSpaceAfter: 8, color: t.text } })),
          { x: x + 0.3, y: 2.6, w: colW - 0.6, h: H - 3.5, fontFace: t.bodyFont, fontSize: 16, color: t.text, valign: "top" },
        );
      });
      addFooter(slide, pres, t, deck.title, page);
    }

    else if (layout === "stat") {
      addAccentBar(slide, pres, t, true);
      slide.addText(s.title, {
        x: 0.7, y: 0.5, w: W - 1.4, h: 0.9,
        fontFace: t.titleFont, fontSize: 30, bold: true, color: t.text,
      });
      const stats = (s.stats || []).slice(0, 3);
      const n = stats.length || 1;
      const cardW = (W - 1.4 - (n - 1) * 0.4) / n;
      stats.forEach((st, i) => {
        const x = 0.7 + i * (cardW + 0.4);
        slide.addShape(pres.ShapeType.roundRect, {
          x, y: 2.0, w: cardW, h: 4.0,
          fill: { color: t.surface }, line: { color: t.accent, width: 1 },
          rectRadius: 0.15,
        });
        slide.addText(st.value, {
          x, y: 2.4, w: cardW, h: 2.0,
          fontFace: t.titleFont, fontSize: 72, bold: true, color: t.accent, align: "center", valign: "middle",
        });
        slide.addText(st.label, {
          x: x + 0.3, y: 4.6, w: cardW - 0.6, h: 1.2,
          fontFace: t.bodyFont, fontSize: 16, color: t.text, align: "center", valign: "top",
        });
      });
      addFooter(slide, pres, t, deck.title, page);
    }

    else if (layout === "quote") {
      // centered with large quote marks
      slide.addText("\u201C", {
        x: 0.6, y: 0.6, w: 2, h: 2.5,
        fontFace: t.titleFont, fontSize: 200, color: t.accent, bold: true,
      });
      slide.addText(s.quote || s.title, {
        x: 1.2, y: 2.4, w: W - 2.4, h: 3.0,
        fontFace: t.titleFont, fontSize: 32, italic: true, color: t.text, align: "center", valign: "middle",
      });
      slide.addShape(pres.ShapeType.rect, {
        x: W / 2 - 0.4, y: 5.6, w: 0.8, h: 0.05, fill: { color: t.accent }, line: { color: t.accent },
      });
      if (s.author) {
        slide.addText(`— ${s.author}`, {
          x: 1.2, y: 5.75, w: W - 2.4, h: 0.5,
          fontFace: t.bodyFont, fontSize: 16, color: t.muted, align: "center",
        });
      }
      addFooter(slide, pres, t, deck.title, page);
    }

    else if (layout === "image") {
      // image on left, content on right
      if (s.imageDataUrl) {
        slide.addImage({ data: s.imageDataUrl, x: 0, y: 0, w: W / 2, h: H });
      } else {
        slide.addShape(pres.ShapeType.rect, {
          x: 0, y: 0, w: W / 2, h: H, fill: { color: t.surface }, line: { color: t.surface },
        });
      }
      slide.addText(s.title, {
        x: W / 2 + 0.5, y: 0.7, w: W / 2 - 1.0, h: 1.5,
        fontFace: t.titleFont, fontSize: 30, bold: true, color: t.text,
      });
      slide.addShape(pres.ShapeType.rect, {
        x: W / 2 + 0.5, y: 2.2, w: 1.2, h: 0.05, fill: { color: t.accent }, line: { color: t.accent },
      });
      if (s.body) {
        slide.addText(s.body, {
          x: W / 2 + 0.5, y: 2.5, w: W / 2 - 1.0, h: 1.6,
          fontFace: t.bodyFont, fontSize: 16, color: t.muted,
        });
      }
      const bullets = (s.bullets || []).filter(b => b?.trim()).slice(0, 4);
      if (bullets.length) {
        slide.addText(
          bullets.map(b => ({ text: b, options: { bullet: { code: "25CF" }, paraSpaceAfter: 8, color: t.text } })),
          { x: W / 2 + 0.5, y: 4.2, w: W / 2 - 1.0, h: 2.5, fontFace: t.bodyFont, fontSize: 16, color: t.text, valign: "top" },
        );
      }
      addFooter(slide, pres, t, deck.title, page);
    }

    if (s.notes) slide.addNotes(s.notes);
  });

  const raw = (await pres.write({ outputType: "blob" })) as Blob;
  const buf = await raw.arrayBuffer();
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
