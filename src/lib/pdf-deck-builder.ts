import { jsPDF } from "jspdf";
import { THEMES, type DeckSpec, type SlideSpec, type ThemeSpec, type SlideLayout } from "./pptx-builder";

const PAGE_W = 13.33;
const PAGE_H = 7.5;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const sFill = (d: jsPDF, hex: string) => { const [r, g, b] = hexToRgb(hex); d.setFillColor(r, g, b); };
const sText = (d: jsPDF, hex: string) => { const [r, g, b] = hexToRgb(hex); d.setTextColor(r, g, b); };
const sDraw = (d: jsPDF, hex: string) => { const [r, g, b] = hexToRgb(hex); d.setDrawColor(r, g, b); };

function mapFont(face: string): "helvetica" | "times" | "courier" {
  const f = face.toLowerCase();
  if (f.includes("georgia") || f.includes("cambria") || f.includes("times") || f.includes("palatino")) return "times";
  if (f.includes("courier") || f.includes("consolas")) return "courier";
  return "helvetica";
}

const ptToIn = (pt: number) => pt / 72;

function drawWrapped(
  doc: jsPDF, text: string, x: number, y: number, w: number,
  o: { size: number; bold?: boolean; italic?: boolean; font: "helvetica" | "times" | "courier"; maxLines?: number; align?: "left" | "center" | "right" },
) {
  const style = o.bold && o.italic ? "bolditalic" : o.bold ? "bold" : o.italic ? "italic" : "normal";
  doc.setFont(o.font, style);
  doc.setFontSize(o.size);
  const lines: string[] = doc.splitTextToSize(text || "", w);
  const limited = o.maxLines ? lines.slice(0, o.maxLines) : lines;
  const lh = ptToIn(o.size * 1.25);
  limited.forEach((line, i) => {
    const tx = o.align === "center" ? x + w / 2 : o.align === "right" ? x + w : x;
    doc.text(line, tx, y + ptToIn(o.size) + i * lh, { baseline: "alphabetic", align: o.align });
  });
  return limited.length * lh;
}

function drawFooter(doc: jsPDF, t: ThemeSpec, deckTitle: string, page: string, bodyFont: ReturnType<typeof mapFont>) {
  sText(doc, `#${t.muted}`);
  doc.setFont(bodyFont, "normal");
  doc.setFontSize(9);
  doc.text(deckTitle || "", 0.6, PAGE_H - 0.25);
  doc.text(page, PAGE_W - 0.6, PAGE_H - 0.25, { align: "right" });
}

export async function buildPdfFromDeck(deck: DeckSpec, themeKey: keyof typeof THEMES = "midnight"): Promise<Blob> {
  const t: ThemeSpec = THEMES[themeKey] ?? THEMES.midnight;
  const titleFont = mapFont(t.titleFont);
  const bodyFont = mapFont(t.bodyFont);

  const doc = new jsPDF({ orientation: "landscape", unit: "in", format: [PAGE_W, PAGE_H] });
  const total = deck.slides.length;

  deck.slides.forEach((s: SlideSpec, idx) => {
    if (idx > 0) doc.addPage([PAGE_W, PAGE_H], "landscape");
    sFill(doc, `#${t.bg}`);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
    const layout: SlideLayout = s.layout || (idx === 0 ? "title" : "bullets");
    const page = `${idx + 1} / ${total}`;

    if (layout === "title") {
      sFill(doc, `#${t.accent}`); doc.rect(0, 0, 0.35, PAGE_H, "F");
      if (s.imageDataUrl) {
        try { doc.addImage(s.imageDataUrl, "JPEG", PAGE_W / 2, 0, PAGE_W / 2, PAGE_H); } catch { /* ignore */ }
        sFill(doc, `#${t.bg}`); doc.setGState(doc.GState({ opacity: 0.35 }));
        doc.rect(PAGE_W / 2, 0, PAGE_W / 2, PAGE_H, "F");
        doc.setGState(doc.GState({ opacity: 1 }));
      }
      sText(doc, `#${t.text}`);
      drawWrapped(doc, deck.title || s.title, 0.9, 2.4, s.imageDataUrl ? 5.6 : PAGE_W - 1.8, {
        size: 42, bold: true, font: titleFont, maxLines: 3,
      });
      sFill(doc, `#${t.accent2}`); doc.rect(0.9, 4.4, 1.3, 0.06, "F");
      if (deck.subtitle) {
        sText(doc, `#${t.muted}`);
        drawWrapped(doc, deck.subtitle, 0.9, 4.7, s.imageDataUrl ? 5.6 : PAGE_W - 1.8, {
          size: 18, font: bodyFont, maxLines: 2,
        });
      }
      sText(doc, `#${t.muted}`);
      doc.setFont(bodyFont, "italic"); doc.setFontSize(10);
      doc.text("Generated with StudentTools", 0.9, PAGE_H - 0.4);
      return;
    }

    if (layout === "two-column") {
      sFill(doc, `#${t.accent}`); doc.rect(0, 0, 0.2, PAGE_H, "F");
      sText(doc, `#${t.text}`);
      drawWrapped(doc, s.title, 0.6, 0.45, PAGE_W - 1.2, { size: 26, bold: true, font: titleFont, maxLines: 2 });
      sFill(doc, `#${t.accent}`); doc.rect(0.6, 1.45, 1.4, 0.05, "F");
      const cols = (s.columns || []).slice(0, 2);
      const colW = (PAGE_W - 1.8) / 2;
      cols.forEach((col, i) => {
        const x = 0.6 + i * (colW + 0.6);
        sFill(doc, `#${t.surface}`);
        doc.roundedRect(x, 1.85, colW, PAGE_H - 2.6, 0.1, 0.1, "F");
        sText(doc, `#${t.accent}`);
        drawWrapped(doc, col.heading || "", x + 0.3, 2.0, colW - 0.6, { size: 16, bold: true, font: titleFont, maxLines: 2 });
        sText(doc, `#${t.text}`);
        let y = 2.7;
        (col.bullets || []).forEach((b) => {
          if (y > PAGE_H - 1.0) return;
          sText(doc, `#${t.accent}`);
          doc.setFont(bodyFont, "normal"); doc.setFontSize(13);
          doc.text("•", x + 0.35, y + 0.13);
          sText(doc, `#${t.text}`);
          const used = drawWrapped(doc, b, x + 0.6, y - 0.05, colW - 0.9, { size: 13, font: bodyFont });
          y += used + 0.08;
        });
      });
      drawFooter(doc, t, deck.title, page, bodyFont);
      return;
    }

    if (layout === "stat") {
      sFill(doc, `#${t.accent}`); doc.rect(0, 0, 0.2, PAGE_H, "F");
      sText(doc, `#${t.text}`);
      drawWrapped(doc, s.title, 0.6, 0.45, PAGE_W - 1.2, { size: 26, bold: true, font: titleFont, maxLines: 2 });
      const stats = (s.stats || []).slice(0, 3);
      const n = stats.length || 1;
      const gap = 0.35;
      const cardW = (PAGE_W - 1.2 - (n - 1) * gap) / n;
      stats.forEach((st, i) => {
        const x = 0.6 + i * (cardW + gap);
        sFill(doc, `#${t.surface}`);
        doc.roundedRect(x, 2.0, cardW, 4.0, 0.15, 0.15, "F");
        sDraw(doc, `#${t.accent}`); doc.setLineWidth(0.02);
        doc.roundedRect(x, 2.0, cardW, 4.0, 0.15, 0.15, "S");
        sText(doc, `#${t.accent}`);
        doc.setFont(titleFont, "bold"); doc.setFontSize(56);
        doc.text(st.value, x + cardW / 2, 4.0, { align: "center", baseline: "middle" });
        sText(doc, `#${t.text}`);
        drawWrapped(doc, st.label, x + 0.3, 4.7, cardW - 0.6, { size: 13, font: bodyFont, align: "center", maxLines: 3 });
      });
      drawFooter(doc, t, deck.title, page, bodyFont);
      return;
    }

    if (layout === "quote") {
      sText(doc, `#${t.accent}`);
      doc.setFont(titleFont, "bold"); doc.setFontSize(160);
      doc.text("\u201C", 0.7, 2.6);
      sText(doc, `#${t.text}`);
      drawWrapped(doc, s.quote || s.title, 1.2, 2.6, PAGE_W - 2.4, {
        size: 26, italic: true, font: titleFont, align: "center", maxLines: 6,
      });
      sFill(doc, `#${t.accent}`); doc.rect(PAGE_W / 2 - 0.35, 5.4, 0.7, 0.04, "F");
      if (s.author) {
        sText(doc, `#${t.muted}`);
        drawWrapped(doc, `— ${s.author}`, 1.2, 5.6, PAGE_W - 2.4, {
          size: 13, font: bodyFont, align: "center",
        });
      }
      drawFooter(doc, t, deck.title, page, bodyFont);
      return;
    }

    if (layout === "image") {
      if (s.imageDataUrl) {
        try { doc.addImage(s.imageDataUrl, "JPEG", 0, 0, PAGE_W / 2, PAGE_H); } catch { /* ignore */ }
      } else {
        sFill(doc, `#${t.surface}`); doc.rect(0, 0, PAGE_W / 2, PAGE_H, "F");
      }
      sText(doc, `#${t.text}`);
      drawWrapped(doc, s.title, PAGE_W / 2 + 0.5, 0.7, PAGE_W / 2 - 1.0, {
        size: 24, bold: true, font: titleFont, maxLines: 3,
      });
      sFill(doc, `#${t.accent}`); doc.rect(PAGE_W / 2 + 0.5, 2.1, 1.0, 0.04, "F");
      if (s.body) {
        sText(doc, `#${t.muted}`);
        drawWrapped(doc, s.body, PAGE_W / 2 + 0.5, 2.3, PAGE_W / 2 - 1.0, { size: 13, font: bodyFont, maxLines: 4 });
      }
      const bullets = (s.bullets || []).slice(0, 4);
      sText(doc, `#${t.text}`);
      let y = 3.7;
      bullets.forEach((b) => {
        if (y > PAGE_H - 1.0) return;
        sText(doc, `#${t.accent}`); doc.setFont(bodyFont, "normal"); doc.setFontSize(13);
        doc.text("•", PAGE_W / 2 + 0.55, y + 0.13);
        sText(doc, `#${t.text}`);
        const used = drawWrapped(doc, b, PAGE_W / 2 + 0.8, y - 0.05, PAGE_W / 2 - 1.3, { size: 13, font: bodyFont });
        y += used + 0.08;
      });
      drawFooter(doc, t, deck.title, page, bodyFont);
      return;
    }

    // bullets (default)
    sFill(doc, `#${t.accent}`); doc.rect(0, 0, 0.2, PAGE_H, "F");
    sText(doc, `#${t.text}`);
    drawWrapped(doc, s.title, 0.6, 0.45, PAGE_W - 1.2, { size: 28, bold: true, font: titleFont, maxLines: 2 });
    sFill(doc, `#${t.accent}`); doc.rect(0.6, 1.45, 1.4, 0.05, "F");
    let y = 1.85;
    (s.bullets || []).filter(b => b?.trim()).forEach((b) => {
      if (y > PAGE_H - 1.0) return;
      sText(doc, `#${t.accent}`);
      doc.setFont(bodyFont, "normal"); doc.setFontSize(16);
      doc.text("•", 0.7, y + 0.18);
      sText(doc, `#${t.text}`);
      const used = drawWrapped(doc, b, 1.0, y - 0.02, PAGE_W - 1.6, { size: 16, font: bodyFont });
      y += used + 0.12;
    });
    drawFooter(doc, t, deck.title, page, bodyFont);
  });

  return doc.output("blob");
}
