import { PDFDocument, degrees } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
// Configure pdf.js worker (Vite handles the URL)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(pdfjsLib as any).GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export const pdfjs = pdfjsLib;

export const MAX_PDF_SIZE = 100 * 1024 * 1024; // 100 MB

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function validatePdf(file: File): string | null {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return "Only PDF files are supported.";
  }
  if (file.size > MAX_PDF_SIZE) {
    return `File is too large (max ${formatBytes(MAX_PDF_SIZE)}).`;
  }
  return null;
}

export async function readPdfBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

export async function getPageCount(file: File): Promise<number> {
  try {
    const bytes = await readPdfBytes(file);
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return 0;
  }
}

export interface RangeParseResult {
  pages: number[]; // 1-indexed, deduped & sorted (for extract)
  groups: number[][]; // each group of pages in order (for split)
  error?: string;
}

/**
 * Parse a string like "1-3, 5, 8-10" into pages and grouped ranges.
 * If totalPages is provided, validates bounds.
 */
export function parsePageRanges(input: string, totalPages?: number): RangeParseResult {
  const trimmed = input.trim();
  if (!trimmed) return { pages: [], groups: [], error: "Enter a page range." };
  const groups: number[][] = [];
  const all = new Set<number>();

  const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    const singleMatch = part.match(/^(\d+)$/);
    if (rangeMatch) {
      const a = parseInt(rangeMatch[1], 10);
      const b = parseInt(rangeMatch[2], 10);
      if (a < 1 || b < 1) return { pages: [], groups: [], error: `Invalid range "${part}".` };
      if (a > b) return { pages: [], groups: [], error: `Range "${part}" is reversed.` };
      if (totalPages && b > totalPages) {
        return { pages: [], groups: [], error: `Range "${part}" exceeds ${totalPages} pages.` };
      }
      const g: number[] = [];
      for (let i = a; i <= b; i++) {
        g.push(i);
        all.add(i);
      }
      groups.push(g);
    } else if (singleMatch) {
      const n = parseInt(singleMatch[1], 10);
      if (n < 1) return { pages: [], groups: [], error: `Invalid page "${part}".` };
      if (totalPages && n > totalPages) {
        return { pages: [], groups: [], error: `Page ${n} exceeds ${totalPages} pages.` };
      }
      groups.push([n]);
      all.add(n);
    } else {
      return { pages: [], groups: [], error: `Could not parse "${part}".` };
    }
  }

  const pages = Array.from(all).sort((a, b) => a - b);
  return { pages, groups };
}

export function sanitizeDownloadName(filename: string) {
  return (filename || "download").replace(/[\\/:*?"<>|]+/g, "_").replace(/^[~$._\s]+/, "") || "download";
}

export function downloadBlob(blob: Blob, filename: string) {
  const safeName = sanitizeDownloadName(filename);
  // IE / old Edge
  const navAny = navigator as unknown as { msSaveOrOpenBlob?: (b: Blob, n: string) => void };
  if (typeof navAny.msSaveOrOpenBlob === "function") {
    navAny.msSaveOrOpenBlob(blob, safeName);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  a.rel = "noopener";
  a.target = "_self";
  a.style.display = "none";
  document.body.appendChild(a);
  const isFramedPreview = window.self !== window.top;
  try {
    a.click();
  } catch {
    // Fallback: dispatch a synthetic click event
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
  }

  // Some mobile browsers and embedded previews acknowledge the click but block
  // iframe downloads. Opening the object URL from the same user gesture gives the
  // browser a top-level file view/save path instead of silently doing nothing.
  if (isFramedPreview) {
    setTimeout(() => {
      window.open(url, "_blank", "noopener,noreferrer");
    }, 120);
  }

  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, isFramedPreview ? 60000 : 5000);
}


export function baseName(name: string): string {
  return name.replace(/\.pdf$/i, "") || "document";
}

// === PDF operations ===

export async function mergePdfs(files: File[]): Promise<Blob> {
  const out = await PDFDocument.create();
  for (const f of files) {
    const bytes = await readPdfBytes(f);
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const copied = await out.copyPages(src, src.getPageIndices());
    copied.forEach((p) => out.addPage(p));
  }
  const data = await out.save();
  return new Blob([data as BlobPart], { type: "application/pdf" });
}

export async function extractPages(file: File, pages: number[]): Promise<Blob> {
  const bytes = await readPdfBytes(file);
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const indices = pages.map((p) => p - 1);
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  const data = await out.save();
  return new Blob([data as BlobPart], { type: "application/pdf" });
}

export async function splitToGroups(file: File, groups: number[][]): Promise<Blob[]> {
  const bytes = await readPdfBytes(file);
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out: Blob[] = [];
  for (const group of groups) {
    const doc = await PDFDocument.create();
    const copied = await doc.copyPages(src, group.map((p) => p - 1));
    copied.forEach((p) => doc.addPage(p));
    const data = await doc.save();
    out.push(new Blob([data as BlobPart], { type: "application/pdf" }));
  }
  return out;
}

export async function rotatePdf(
  file: File,
  rotation: 90 | 180 | 270,
  pages: number[] | null // null = all
): Promise<Blob> {
  const bytes = await readPdfBytes(file);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = doc.getPageCount();
  const targets = pages ? pages : Array.from({ length: total }, (_, i) => i + 1);
  for (const p of targets) {
    const page = doc.getPage(p - 1);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + rotation) % 360));
  }
  const data = await doc.save();
  return new Blob([data as BlobPart], { type: "application/pdf" });
}

export async function reorderAndRemove(file: File, newOrder: number[]): Promise<Blob> {
  const bytes = await readPdfBytes(file);
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, newOrder.map((p) => p - 1));
  copied.forEach((p) => out.addPage(p));
  const data = await out.save();
  return new Blob([data as BlobPart], { type: "application/pdf" });
}

/**
 * Real compression: rasterize each page at a target DPI and embed as JPEG.
 * Note: this converts text/vectors to images — text becomes non-selectable.
 */
export type CompressLevel = "low" | "medium" | "high";

export async function compressPdf(
  file: File,
  level: CompressLevel,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const presets: Record<CompressLevel, { dpi: number; quality: number }> = {
    low: { dpi: 150, quality: 0.9 },
    medium: { dpi: 110, quality: 0.75 },
    high: { dpi: 72, quality: 0.55 },
  };
  const { dpi, quality } = presets[level];
  const scale = dpi / 72;

  const bytes = await readPdfBytes(file);
  const pdfDoc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out = await PDFDocument.create();

  const total = pdfDoc.numPages;
  for (let i = 1; i <= total; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await page.render({ canvasContext: ctx as any, viewport, canvas } as any).promise;
    const jpegBlob: Blob = await new Promise((res) =>
      canvas.toBlob((b) => res(b!), "image/jpeg", quality)
    );
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const img = await out.embedJpg(jpegBytes);
    const origViewport = page.getViewport({ scale: 1 });
    const newPage = out.addPage([origViewport.width, origViewport.height]);
    newPage.drawImage(img, { x: 0, y: 0, width: origViewport.width, height: origViewport.height });
    onProgress?.(Math.round((i / total) * 100));
  }
  const data = await out.save();
  return new Blob([data as BlobPart], { type: "application/pdf" });
}

export async function renderThumbnails(
  file: File,
  maxWidth = 160,
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const bytes = await readPdfBytes(file);
  const pdfDoc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const urls: string[] = [];
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const scale = maxWidth / viewport.width;
    const v = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(v.width);
    canvas.height = Math.ceil(v.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await page.render({ canvasContext: ctx as any, viewport: v, canvas } as any).promise;
    urls.push(canvas.toDataURL("image/jpeg", 0.7));
    onProgress?.(i, pdfDoc.numPages);
  }
  return urls;
}
