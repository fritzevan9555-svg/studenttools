import { jsPDF } from "jspdf";
import { THEMES, type DeckSpec, type ThemeSpec } from "./pptx-builder";

// Page: 13.33" x 7.5" landscape, units in inches (matches pptx LAYOUT_WIDE).
const PAGE_W = 13.33;
const PAGE_H = 7.5;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function setFill(doc: jsPDF, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  doc.setFillColor(r, g, b);
}
function setText(doc: jsPDF, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  doc.setTextColor(r, g, b);
}
function setDraw(doc: jsPDF, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  doc.setDrawColor(r, g, b);
}

// jsPDF font family. PDF core fonts: helvetica, times, courier.
function mapFont(face: string): "helvetica" | "times" | "courier" {
  const f = face.toLowerCase();
  if (f.includes("georgia") || f.includes("cambria") || f.includes("times") || f.includes("palatino")) return "times";
  if (f.includes("courier") || f.includes("consolas")) return "courier";
  return "helvetica";
}

// Convert pt to inches (1in = 72pt).
const ptToIn = (pt: number) => pt / 72;

function drawWrappedText(
  doc: jsPDF,
  text: string,
  x: number, y: number, w: number,
  opts: { fontSize: number; bold?: boolean; font: "helvetica" | "times" | "courier"; lineGapPt?: number; maxLines?: number },
) {
  doc.setFont(opts.font, opts.bold ? "bold" : "normal");
  doc.setFontSize(opts.fontSize);
  const lines: string[] = doc.splitTextToSize(text, w);
  const limited = opts.maxLines ? lines.slice(0, opts.maxLines) : lines;
  const lineHeight = ptToIn(opts.fontSize * 1.2);
  limited.forEach((line, i) => {
    doc.text(line, x, y + ptToIn(opts.fontSize) + i * lineHeight, { baseline: "alphabetic" });
  });
  return ptToIn(opts.fontSize) + (limited.length - 1) * lineHeight;
}

export async function buildPdfFromDeck(deck: DeckSpec, themeKey: keyof typeof THEMES = "midnight"): Promise<Blob> {
  const t: ThemeSpec = THEMES[themeKey] ?? THEMES.midnight;
  const titleFont = mapFont(t.titleFont);
  const bodyFont = mapFont(t.bodyFont);

  const doc = new jsPDF({ orientation: "landscape", unit: "in", format: [PAGE_W, PAGE_H] });

  // ---------- Title slide ----------
  setFill(doc, t.bg);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  setFill(doc, t.accent);
  doc.rect(0, 0, 0.35, PAGE_H, "F");

  setText(doc, t.text);
  drawWrappedText(doc, deck.title || "Untitled Presentation", 0.9, 2.6, PAGE_W - 1.8, {
    fontSize: 40, bold: true, font: titleFont, maxLines: 3,
  });
  if (deck.subtitle) {
    setText(doc, t.muted);
    drawWrappedText(doc, deck.subtitle, 0.9, 4.5, PAGE_W - 1.8, {
      fontSize: 18, font: bodyFont, maxLines: 2,
    });
  }
  setText(doc, t.muted);
  doc.setFont(bodyFont, "italic");
  doc.setFontSize(10);
  doc.text("Generated with StudentTools", 0.9, 6.95);

  // ---------- Content slides ----------
  const content = deck.slides.slice(deck.slides[0]?.bullets?.length ? 0 : 1);
  content.forEach((s, idx) => {
    doc.addPage([PAGE_W, PAGE_H], "landscape");
    setFill(doc, t.bg);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
    setFill(doc, t.accent);
    doc.rect(0, 0, 0.2, PAGE_H, "F");

    // Title
    setText(doc, t.text);
    drawWrappedText(doc, s.title || `Slide ${idx + 2}`, 0.6, 0.4, PAGE_W - 1.2, {
      fontSize: 26, bold: true, font: titleFont, maxLines: 2,
    });

    // Underline accent
    setDraw(doc, t.accent);
    doc.setLineWidth(0.04);
    doc.line(0.6, 1.5, 2.2, 1.5);

    // Bullets
    const bullets = (s.bullets || []).filter((b) => b && b.trim());
    if (bullets.length) {
      setText(doc, t.text);
      let y = 1.85;
      const bodySize = 16;
      const lineGap = ptToIn(bodySize * 1.35);
      const maxY = PAGE_H - 0.7;
      for (const b of bullets) {
        if (y > maxY) break;
        // bullet glyph
        doc.setFont(bodyFont, "normal");
        doc.setFontSize(bodySize);
        doc.text("•", 0.7, y + ptToIn(bodySize));
        const lines: string[] = doc.splitTextToSize(b, PAGE_W - 1.6);
        lines.forEach((line, i) => {
          if (y + i * lineGap > maxY) return;
          doc.text(line, 1.0, y + ptToIn(bodySize) + i * lineGap);
        });
        y += lines.length * lineGap + 0.1;
      }
    }

    // Footer
    setText(doc, t.muted);
    doc.setFont(bodyFont, "normal");
    doc.setFontSize(9);
    doc.text(deck.title || "", 0.6, PAGE_H - 0.25);
    doc.text(`${idx + 2} / ${content.length + 1}`, PAGE_W - 0.6, PAGE_H - 0.25, { align: "right" });
  });

  return doc.output("blob");
}
