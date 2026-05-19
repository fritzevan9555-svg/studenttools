/**
 * Local Handwriting Renderer — 100% client-side.
 * No fetch, XHR, or remote calls happen in this module. All randomness is
 * derived from a deterministic seeded PRNG so the same (text + settings + seed)
 * always produces identical output.
 */

// -------------------- Seeded PRNG (mulberry32) --------------------
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function randomSeed(): string {
  return Math.floor(Math.random() * 0xffffffff).toString(36);
}

// -------------------- Types --------------------
export interface RealismSettings {
  humanVariation: number; // 0-100
  baselineDrift: number;
  letterSpacingRand: number;
  inkPressure: number;
  inkBleed: number;
  naturalMistakes: boolean;
  paperTexture: number;
  pageLighting: number;
  cameraRealism: boolean;
  seed: string;
}

export type PaperSize = "A4" | "Letter" | "A5" | "Legal";

export interface PaperSettings {
  size: PaperSize;
  marginMm: number;
  lineHeight: number; // multiplier of font size
  fontSizePx: number;
  inkColor: string; // hex
  paperColor: string; // hex
  ruled: "none" | "lines" | "grid";
  ruleColor: string;
}

export interface StyleSettings {
  fontFamily: string;
}

export interface RenderOptions {
  text: string;
  paper: PaperSettings;
  style: StyleSettings;
  realism: RealismSettings;
  scale?: number; // export multiplier (1, 2, 3)
}

// Paper dimensions in mm
const PAPER_MM: Record<PaperSize, [number, number]> = {
  A4: [210, 297],
  Letter: [216, 279],
  A5: [148, 210],
  Legal: [216, 356],
};

const MM_TO_PX_BASE = 3.78; // ~96dpi/25.4

export function paperPx(size: PaperSize, scale = 1): { w: number; h: number } {
  const [mmW, mmH] = PAPER_MM[size];
  return {
    w: Math.round(mmW * MM_TO_PX_BASE * scale),
    h: Math.round(mmH * MM_TO_PX_BASE * scale),
  };
}

// -------------------- Built-in font catalog --------------------
export const BUILTIN_FONTS = [
  { id: "caveat", label: "Caveat — casual", family: "Caveat" },
  { id: "kalam", label: "Kalam — neat", family: "Kalam" },
  { id: "patrick", label: "Patrick Hand — print", family: "Patrick Hand" },
  { id: "indie", label: "Indie Flower — round", family: "Indie Flower" },
  { id: "shadows", label: "Shadows Into Light — slim", family: "Shadows Into Light" },
  { id: "homemade", label: "Homemade Apple — cursive", family: "Homemade Apple" },
] as const;

// -------------------- Paper texture (seeded noise) --------------------
function drawPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  paper: PaperSettings,
  textureStrength: number,
  rand: () => number,
) {
  // base
  ctx.fillStyle = paper.paperColor;
  ctx.fillRect(0, 0, w, h);

  // optional ruling
  if (paper.ruled !== "none") {
    ctx.strokeStyle = paper.ruleColor;
    ctx.lineWidth = Math.max(1, w / 1200);
    const step = paper.fontSizePx * paper.lineHeight;
    ctx.beginPath();
    for (let y = step; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    if (paper.ruled === "grid") {
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
    }
    ctx.stroke();
  }

  // grain
  const amount = textureStrength / 100;
  if (amount <= 0) return;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const strength = 22 * amount;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * strength;
    d[i] = clamp(d[i] + n, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);

  // a few faint speckles
  const specks = Math.floor(amount * (w * h) / 25000);
  ctx.save();
  for (let i = 0; i < specks; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = rand() * 0.8 + 0.2;
    ctx.fillStyle = `rgba(0,0,0,${0.04 + rand() * 0.06})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// -------------------- Lighting & camera overlays --------------------
function drawLighting(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number) {
  if (strength <= 0) return;
  const s = strength / 100;
  const g = ctx.createRadialGradient(w * 0.45, h * 0.35, Math.min(w, h) * 0.1, w / 2, h / 2, Math.max(w, h) * 0.8);
  g.addColorStop(0, `rgba(255,255,240,${0.18 * s})`);
  g.addColorStop(1, `rgba(0,0,0,${0.35 * s})`);
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawCameraVignette(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // corner shading for photo realism
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// -------------------- Helpers --------------------
function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  const v = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// -------------------- Word wrap (deterministic, supports newlines) --------------------
interface Line {
  words: string[];
  paragraphBreak: boolean;
}

function layoutLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontPx: number,
  family: string,
): Line[] {
  ctx.font = `${fontPx}px "${family}", cursive`;
  const lines: Line[] = [];
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");

  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p];
    if (para.length === 0) {
      lines.push({ words: [], paragraphBreak: true });
      continue;
    }
    const words = para.split(/(\s+)/).filter((w) => w.length > 0);
    let current: string[] = [];
    let currentWidth = 0;
    const spaceWidth = ctx.measureText(" ").width;

    for (const tok of words) {
      if (/^\s+$/.test(tok)) {
        if (current.length > 0) {
          current.push(tok);
          currentWidth += spaceWidth * tok.length;
        }
        continue;
      }
      const w = ctx.measureText(tok).width;
      if (currentWidth + w > maxWidth && current.length > 0) {
        lines.push({ words: current, paragraphBreak: false });
        current = [tok];
        currentWidth = w;
      } else {
        current.push(tok);
        currentWidth += w;
      }
    }
    lines.push({ words: current, paragraphBreak: true });
  }
  return lines;
}

// -------------------- Page rendering --------------------
export interface RenderResult {
  pages: HTMLCanvasElement[];
  seed: string;
  scale: number;
}

export function renderHandwriting(opts: RenderOptions): RenderResult {
  const scale = opts.scale ?? 2;
  const { w: pageW, h: pageH } = paperPx(opts.paper.size, scale);
  const marginPx = opts.paper.marginMm * MM_TO_PX_BASE * scale;
  const fontPx = opts.paper.fontSizePx * scale;
  const lineH = fontPx * opts.paper.lineHeight;
  const family = opts.style.fontFamily;

  // master seed
  const seedStr = opts.realism.seed || randomSeed();
  const baseSeed = hashSeed(`${seedStr}|${opts.text.length}`);

  // off-screen layout canvas
  const layoutCanvas = document.createElement("canvas");
  const layoutCtx = layoutCanvas.getContext("2d")!;
  const maxWidth = pageW - marginPx * 2;
  const allLines = layoutLines(layoutCtx, opts.text, maxWidth, fontPx, family);

  // split into pages
  const usableHeight = pageH - marginPx * 2;
  const linesPerPage = Math.max(1, Math.floor(usableHeight / lineH));
  const pages: HTMLCanvasElement[] = [];

  const r = opts.realism;
  let lineIndex = 0;

  for (let pageIdx = 0; pageIdx * linesPerPage < allLines.length; pageIdx++) {
    const slice = allLines.slice(pageIdx * linesPerPage, (pageIdx + 1) * linesPerPage);
    const canvas = document.createElement("canvas");
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext("2d")!;

    // paper
    const paperRand = mulberry32(baseSeed ^ (pageIdx * 0x9e3779b9));
    drawPaper(ctx, pageW, pageH, opts.paper, r.paperTexture, paperRand);

    // text
    ctx.font = `${fontPx}px "${family}", cursive`;
    ctx.textBaseline = "alphabetic";

    const inkBleed = r.inkBleed / 100;
    const pressure = r.inkPressure / 100;
    const variation = r.humanVariation / 100;
    const drift = r.baselineDrift / 100;
    const spaceRand = r.letterSpacingRand / 100;

    for (let li = 0; li < slice.length; li++) {
      const line = slice[li];
      const y = marginPx + (li + 1) * lineH - lineH * 0.25;
      // baseline drift sine + noise
      const driftRand = mulberry32(baseSeed ^ ((lineIndex + 1) * 2654435761));
      const driftOffset = (Math.sin((lineIndex + 1) * 0.7) * 0.6 + (driftRand() - 0.5) * 0.8) * lineH * 0.12 * drift;

      let x = marginPx;
      for (let wi = 0; wi < line.words.length; wi++) {
        const word = line.words[wi];
        if (/^\s+$/.test(word)) {
          const sp = ctx.measureText(word).width * (1 + (driftRand() - 0.5) * spaceRand * 0.6);
          x += sp;
          continue;
        }
        // per-word pressure
        const wordPressure = 1 - pressure * 0.35 + driftRand() * pressure * 0.5;
        for (let ci = 0; ci < word.length; ci++) {
          const ch = word[ci];
          const charRand = mulberry32(baseSeed ^ hashSeed(`${lineIndex}:${wi}:${ci}:${ch}`));
          const jitterX = (charRand() - 0.5) * fontPx * 0.06 * variation;
          const jitterY = (charRand() - 0.5) * fontPx * 0.08 * variation + driftOffset;
          const rot = (charRand() - 0.5) * 0.05 * variation;
          const scaleVar = 1 + (charRand() - 0.5) * 0.08 * variation;
          const alpha = clamp(wordPressure * (0.85 + charRand() * 0.25), 0.55, 1);

          // natural mistakes (rare)
          let extraY = 0;
          let extraAlpha = 1;
          if (r.naturalMistakes && charRand() < 0.012) {
            extraY = (charRand() - 0.5) * fontPx * 0.18;
            extraAlpha = 1 + (charRand() - 0.5) * 0.25;
          }

          ctx.save();
          ctx.translate(x + jitterX, y + jitterY + extraY);
          ctx.rotate(rot);
          ctx.scale(scaleVar, scaleVar);

          // ink bleed via shadow (no expensive filter)
          if (inkBleed > 0) {
            ctx.shadowColor = rgba(opts.paper.inkColor, 0.35 * inkBleed);
            ctx.shadowBlur = fontPx * 0.06 * inkBleed;
          }
          ctx.fillStyle = rgba(opts.paper.inkColor, clamp(alpha * extraAlpha, 0.3, 1));
          ctx.fillText(ch, 0, 0);
          ctx.restore();

          const advance = ctx.measureText(ch).width * scaleVar;
          const kern = (charRand() - 0.5) * fontPx * 0.05 * spaceRand;
          x += advance + kern;
        }
      }
      lineIndex++;
    }

    // lighting and camera overlays
    drawLighting(ctx, pageW, pageH, r.pageLighting);
    if (r.cameraRealism) drawCameraVignette(ctx, pageW, pageH);

    pages.push(canvas);
  }

  if (pages.length === 0) {
    // empty result still returns a blank paper
    const canvas = document.createElement("canvas");
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext("2d")!;
    drawPaper(ctx, pageW, pageH, opts.paper, r.paperTexture, mulberry32(baseSeed));
    pages.push(canvas);
  }

  return { pages, seed: seedStr, scale };
}

// -------------------- Camera tilt (post-process per page) --------------------
export function applyCameraTilt(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const padding = Math.round(Math.min(canvas.width, canvas.height) * 0.06);
  const out = document.createElement("canvas");
  out.width = canvas.width + padding * 2;
  out.height = canvas.height + padding * 2;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 0, out.width, out.height);

  ctx.save();
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(-0.012);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = padding * 0.8;
  ctx.shadowOffsetY = padding * 0.3;
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  ctx.restore();
  return out;
}

// -------------------- Export helpers --------------------
export async function exportPagesAsPNG(pages: HTMLCanvasElement[], filename: string) {
  if (pages.length === 1) {
    const blob = await canvasToBlob(pages[0], "image/png");
    downloadBlob(blob, `${filename}.png`);
    return;
  }
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (let i = 0; i < pages.length; i++) {
    const blob = await canvasToBlob(pages[i], "image/png");
    zip.file(`${filename}-page-${i + 1}.png`, blob);
  }
  const out = await zip.generateAsync({ type: "blob" });
  downloadBlob(out, `${filename}.zip`);
}

export async function exportPagesAsPDF(pages: HTMLCanvasElement[], filename: string) {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (const canvas of pages) {
    const jpgBlob = await canvasToBlob(canvas, "image/jpeg", 0.92);
    const bytes = new Uint8Array(await jpgBlob.arrayBuffer());
    const img = await pdf.embedJpg(bytes);
    const page = pdf.addPage([canvas.width, canvas.height]);
    page.drawImage(img, { x: 0, y: 0, width: canvas.width, height: canvas.height });
  }
  const pdfBytes = await pdf.save();
  downloadBlob(new Blob([pdfBytes as unknown as ArrayBuffer], { type: "application/pdf" }), `${filename}.pdf`);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      type,
      quality,
    );
  });
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// -------------------- Dev-mode network safeguard --------------------
let netGuardActive = false;
export function withNetworkGuard<T>(fn: () => T | Promise<T>): Promise<T> {
  if (!import.meta.env.DEV || netGuardActive) return Promise.resolve(fn());
  netGuardActive = true;
  const originalFetch = window.fetch;
  const OriginalXHR = window.XMLHttpRequest;
  window.fetch = ((...args: unknown[]) => {
    // eslint-disable-next-line no-console
    console.warn("[HandTextAI] network call detected during local generation:", args[0]);
    return originalFetch.apply(window, args as Parameters<typeof fetch>);
  }) as typeof fetch;
  window.XMLHttpRequest = function () {
    // eslint-disable-next-line no-console
    console.warn("[HandTextAI] XHR detected during local generation");
    return new OriginalXHR();
  } as unknown as typeof XMLHttpRequest;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      window.fetch = originalFetch;
      window.XMLHttpRequest = OriginalXHR;
      netGuardActive = false;
    });
}
