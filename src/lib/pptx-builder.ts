import PptxGenJS from "pptxgenjs";

export interface SlideSpec {
  title: string;
  bullets?: string[];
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
  text: string;
  muted: string;
  titleFont: string;
  bodyFont: string;
}

export const THEMES: Record<string, ThemeSpec> = {
  midnight: {
    name: "Midnight Executive",
    bg: "0F172A", surface: "1E293B", accent: "F59E0B",
    text: "F8FAFC", muted: "CBD5E1",
    titleFont: "Georgia", bodyFont: "Calibri",
  },
  forest: {
    name: "Forest & Moss",
    bg: "F5F5F5", surface: "FFFFFF", accent: "2C5F2D",
    text: "1F2A1F", muted: "5C6B5C",
    titleFont: "Cambria", bodyFont: "Calibri",
  },
  coral: {
    name: "Coral Energy",
    bg: "FFFFFF", surface: "FFF7F1", accent: "F96167",
    text: "2F3C7E", muted: "5B6480",
    titleFont: "Trebuchet MS", bodyFont: "Calibri",
  },
  charcoal: {
    name: "Charcoal Minimal",
    bg: "FFFFFF", surface: "F2F2F2", accent: "212121",
    text: "212121", muted: "636363",
    titleFont: "Arial Black", bodyFont: "Arial",
  },
};

export async function buildPptx(deck: DeckSpec, themeKey: keyof typeof THEMES = "midnight"): Promise<Blob> {
  const t = THEMES[themeKey] ?? THEMES.midnight;
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
  pres.title = deck.title;

  // ----- Title slide -----
  const title = pres.addSlide();
  title.background = { color: t.bg };
  // accent bar
  title.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: 7.5, fill: { color: t.accent } });
  title.addText(deck.title || "Untitled Presentation", {
    x: 0.9, y: 2.6, w: 11.6, h: 1.8,
    fontFace: t.titleFont, fontSize: 54, bold: true, color: t.text,
    valign: "middle",
  });
  if (deck.subtitle) {
    title.addText(deck.subtitle, {
      x: 0.9, y: 4.4, w: 11.6, h: 1.0,
      fontFace: t.bodyFont, fontSize: 22, color: t.muted,
    });
  }
  title.addText("Generated with StudentTools", {
    x: 0.9, y: 6.7, w: 11.6, h: 0.4,
    fontFace: t.bodyFont, fontSize: 11, color: t.muted, italic: true,
  });

  // ----- Content slides -----
  const content = deck.slides.slice(deck.slides[0]?.bullets?.length ? 0 : 1);
  content.forEach((s, idx) => {
    const slide = pres.addSlide();
    slide.background = { color: t.bg };

    // Side accent bar
    slide.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 0.2, h: 7.5, fill: { color: t.accent } });

    // Title
    slide.addText(s.title || `Slide ${idx + 2}`, {
      x: 0.6, y: 0.4, w: 12.2, h: 0.9,
      fontFace: t.titleFont, fontSize: 32, bold: true, color: t.text,
    });
    // Underline accent
    slide.addShape(pres.ShapeType.line, {
      x: 0.6, y: 1.35, w: 1.6, h: 0,
      line: { color: t.accent, width: 3 },
    });

    const bullets = (s.bullets || []).filter((b) => b && b.trim());
    if (bullets.length) {
      slide.addText(
        bullets.map((b) => ({ text: b, options: { bullet: { code: "25CF" }, paraSpaceAfter: 10 } })),
        {
          x: 0.7, y: 1.7, w: 12.0, h: 5.2,
          fontFace: t.bodyFont, fontSize: 20, color: t.text,
          valign: "top",
        },
      );
    }

    // Footer
    slide.addText(deck.title, {
      x: 0.6, y: 7.05, w: 9, h: 0.3,
      fontFace: t.bodyFont, fontSize: 10, color: t.muted,
    });
    slide.addText(`${idx + 2} / ${content.length + 1}`, {
      x: 11.5, y: 7.05, w: 1.3, h: 0.3,
      fontFace: t.bodyFont, fontSize: 10, color: t.muted, align: "right",
    });

    if (s.notes) slide.addNotes(s.notes);
  });

  const raw = (await pres.write({ outputType: "blob" })) as Blob;
  // Re-wrap with the correct Office MIME type. pptxgenjs returns the blob as
  // application/zip, which causes Android file managers (e.g. Samsung My Files)
  // to treat the .pptx as a browsable ZIP archive instead of a presentation.
  const buf = await raw.arrayBuffer();
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
