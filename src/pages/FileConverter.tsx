import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowLeft, Upload, Download, X, Loader2, FileIcon, ImageIcon,
  Music, Video, FileText, Sparkles, CheckCircle2, AlertCircle,
  Sheet as SheetIcon, Archive, Code as CodeIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

/**
 * Universal File Converter — inspired by VERT (github.com/VERT-sh/VERT).
 * Runs entirely in the browser:
 *   • Images       → canvas (JPG, PNG, WebP, BMP)
 *   • Audio/Video  → ffmpeg.wasm (MP3/WAV/OGG/FLAC/M4A · MP4/WebM/MOV/GIF) — lazy-loaded
 *   • Documents    → mammoth (DOCX) + pdfjs (PDF) + marked (MD) → TXT/HTML/MD
 */

// -----------------------------------------------------------------------------
// Categories & formats
// -----------------------------------------------------------------------------
type Category = "image" | "audio" | "video" | "document" | "spreadsheet" | "data" | "archive";
type Step = "queued" | "loading-engine" | "reading" | "decoding" | "converting" | "encoding" | "finalizing" | "done";

const STEP_LABEL: Record<Step, string> = {
  "queued": "Queued",
  "loading-engine": "Loading engine",
  "reading": "Reading file",
  "decoding": "Decoding",
  "converting": "Converting",
  "encoding": "Encoding",
  "finalizing": "Finalizing",
  "done": "Done",
};

const STEPS_FOR: Record<Category, Step[]> = {
  image: ["decoding", "converting", "encoding"],
  audio: ["loading-engine", "reading", "converting", "finalizing"],
  video: ["loading-engine", "reading", "converting", "finalizing"],
  document: ["reading", "encoding"],
  spreadsheet: ["reading", "converting", "encoding"],
  data: ["reading", "converting", "encoding"],
  archive: ["reading", "converting", "encoding"],
};

const IMAGE_TARGETS = ["png", "jpeg", "webp", "bmp", "gif", "avif", "tiff", "ico", "svg", "pdf"] as const;
const AUDIO_TARGETS = ["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "aiff"] as const;
const VIDEO_TARGETS = ["mp4", "webm", "mov", "mkv", "gif", "mp3", "wav"] as const;
const DOC_TARGETS = ["txt", "html", "md", "pdf", "docx", "rtf", "epub"] as const;
const SHEET_TARGETS = ["xlsx", "csv", "tsv", "ods", "html", "json", "xml", "pdf"] as const;
const DATA_TARGETS = ["json", "csv", "tsv", "xml", "yaml", "xlsx"] as const;
const ARCHIVE_TARGETS = ["zip", "extract"] as const;

const TARGETS: Record<Category, readonly string[]> = {
  image: IMAGE_TARGETS,
  audio: AUDIO_TARGETS,
  video: VIDEO_TARGETS,
  document: DOC_TARGETS,
  spreadsheet: SHEET_TARGETS,
  data: DATA_TARGETS,
  archive: ARCHIVE_TARGETS,
};

const CATEGORY_ICON: Record<Category, typeof ImageIcon> = {
  image: ImageIcon,
  audio: Music,
  video: Video,
  document: FileText,
  spreadsheet: SheetIcon,
  data: CodeIcon,
  archive: Archive,
};

const SHEET_EXTS = ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv"];
const DATA_EXTS = ["json", "xml", "yaml", "yml"];
const ARCHIVE_EXTS = ["zip", "tar", "gz", "tgz", "rar", "7z"];

const categorize = (file: File): Category | null => {
  const mime = file.type.toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ARCHIVE_EXTS.includes(ext) || mime.includes("zip") || mime.includes("compressed")) return "archive";
  if (SHEET_EXTS.includes(ext) || mime.includes("spreadsheet") || mime.includes("excel")) return "spreadsheet";
  if (DATA_EXTS.includes(ext)) return "data";
  if (
    mime.startsWith("image/") ||
    ["png", "jpg", "jpeg", "jfif", "webp", "bmp", "gif", "avif", "tif", "tiff", "heic", "heif", "ico", "svg"].includes(ext)
  )
    return "image";
  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "aiff", "amr"].includes(ext)) return "audio";
  if (mime.startsWith("video/") || ["mp4", "webm", "mov", "mkv", "avi", "wmv", "flv", "m4v", "mpeg", "mpg", "3gp"].includes(ext)) return "video";
  if (
    mime.includes("pdf") ||
    mime.includes("word") ||
    mime.includes("document") ||
    ["pdf", "docx", "doc", "odt", "txt", "md", "markdown", "html", "htm", "rtf", "epub", "mobi", "azw3"].includes(ext)
  )
    return "document";
  return null;
};

const MIME_FOR: Record<string, string> = {
  png: "image/png", jpeg: "image/jpeg", jpg: "image/jpeg", webp: "image/webp", bmp: "image/bmp",
  gif: "image/gif", avif: "image/avif", tiff: "image/tiff", ico: "image/x-icon", svg: "image/svg+xml",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4",
  aac: "audio/aac", opus: "audio/opus", aiff: "audio/aiff",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska",
  txt: "text/plain", html: "text/html", md: "text/markdown", pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  rtf: "application/rtf", epub: "application/epub+zip",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv", tsv: "text/tab-separated-values",
  json: "application/json", xml: "application/xml", yaml: "text/yaml",
  zip: "application/zip",
};

// Inputs we recognize as a category but cannot convert in the browser.
const COMING_SOON: { match: (ext: string, target: string) => boolean; reason: string }[] = [
  { match: (e) => ["doc"].includes(e), reason: "Legacy .doc needs server-side LibreOffice" },
  { match: (e) => ["mobi", "azw3"].includes(e), reason: "MOBI/AZW3 needs Calibre (server-side)" },
  { match: (e) => ["rar", "7z"].includes(e), reason: "RAR/7z extraction needs server-side tools" },
  { match: (e, t) => e === "pdf" && t === "docx", reason: "PDF→DOCX needs a server-side OCR/layout engine" },
  { match: (e) => ["odp", "pptx", "ppt"].includes(e), reason: "Presentation conversion needs server-side LibreOffice" },
  { match: (e) => ["psd", "ai", "eps"].includes(e), reason: "PSD/AI/EPS need server-side conversion" },
];

const MAX_BYTES = 200 * 1024 * 1024; // 200 MB

// -----------------------------------------------------------------------------
// Image conversion via canvas
// -----------------------------------------------------------------------------
async function decodeToCanvas(file: File): Promise<HTMLCanvasElement> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  // HEIC/HEIF — decode via heic2any to a JPEG blob, then draw to canvas
  if (ext === "heic" || ext === "heif" || file.type === "image/heic" || file.type === "image/heif") {
    const heic2any = (await import("heic2any")).default;
    const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.95 });
    const blob = Array.isArray(out) ? out[0] : out;
    return await blobToCanvas(blob);
  }
  // TIFF — decode via UTIF
  if (ext === "tif" || ext === "tiff" || file.type === "image/tiff") {
    const UTIF = (await import("utif")).default;
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    if (!ifds.length) throw new Error("Empty TIFF");
    UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]);
    const canvas = document.createElement("canvas");
    canvas.width = ifds[0].width;
    canvas.height = ifds[0].height;
    const ctx = canvas.getContext("2d")!;
    const imgData = new ImageData(new Uint8ClampedArray(rgba), canvas.width, canvas.height);
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }
  return await blobToCanvas(file);
}

async function blobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Could not decode image"));
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encodeCanvas(canvas: HTMLCanvasElement, target: string): Promise<Blob> {
  // TIFF — encode via UTIF
  if (target === "tiff") {
    const UTIF = (await import("utif")).default;
    const ctx = canvas.getContext("2d")!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const tiff = UTIF.encodeImage(data.buffer as ArrayBuffer, canvas.width, canvas.height);
    return new Blob([tiff as BlobPart], { type: "image/tiff" });
  }
  // ICO — wrap a (resized) PNG inside an ICO container (works in all modern OSes)
  if (target === "ico") {
    const size = Math.min(256, Math.max(canvas.width, canvas.height));
    const tmp = document.createElement("canvas");
    tmp.width = size;
    tmp.height = size;
    const tctx = tmp.getContext("2d")!;
    tctx.drawImage(canvas, 0, 0, size, size);
    const pngBlob: Blob = await new Promise((res, rej) =>
      tmp.toBlob((b) => (b ? res(b) : rej(new Error("PNG encode failed"))), "image/png"),
    );
    const pngBuf = new Uint8Array(await pngBlob.arrayBuffer());
    return new Blob([buildIco(pngBuf, size) as BlobPart], { type: "image/x-icon" });
  }
  // SVG — embed canvas as a base64 PNG inside an SVG wrapper
  if (target === "svg") {
    const pngBlob: Blob = await new Promise((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG encode failed"))), "image/png"),
    );
    const dataUrl = await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.readAsDataURL(pngBlob);
    });
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}"><image href="${dataUrl}" width="${canvas.width}" height="${canvas.height}"/></svg>`;
    return new Blob([svg], { type: "image/svg+xml" });
  }
  // PDF — single-page PDF sized to the image
  if (target === "pdf") {
    const { jsPDF } = await import("jspdf");
    const orientation = canvas.width >= canvas.height ? "l" : "p";
    const doc = new jsPDF({ unit: "px", format: [canvas.width, canvas.height], orientation });
    const pngData = canvas.toDataURL("image/png");
    doc.addImage(pngData, "PNG", 0, 0, canvas.width, canvas.height);
    return new Blob([doc.output("arraybuffer")], { type: "application/pdf" });
  }
  const mime = MIME_FOR[target];
  const quality = target === "jpeg" || target === "webp" || target === "avif" ? 0.92 : undefined;
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  if (!blob || blob.size === 0) {
    throw new Error(`Your browser cannot encode ${target.toUpperCase()}. Try PNG or WebP.`);
  }
  // Some browsers silently fall back to PNG when an unsupported type is requested — detect it.
  if (target !== "png" && blob.type === "image/png") {
    throw new Error(`${target.toUpperCase()} encoding isn't supported in this browser. Try PNG or WebP.`);
  }
  return blob;
}

function buildIco(png: Uint8Array, size: number): Uint8Array {
  // ICONDIR (6) + ICONDIRENTRY (16) + PNG data
  const out = new Uint8Array(22 + png.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true);            // reserved
  dv.setUint16(2, 1, true);            // type: 1 = ICO
  dv.setUint16(4, 1, true);            // image count
  out[6] = size >= 256 ? 0 : size;     // width (0 = 256)
  out[7] = size >= 256 ? 0 : size;     // height
  out[8] = 0;                          // color palette
  out[9] = 0;                          // reserved
  dv.setUint16(10, 1, true);           // color planes
  dv.setUint16(12, 32, true);          // bits per pixel
  dv.setUint32(14, png.length, true);  // size of image data
  dv.setUint32(18, 22, true);          // offset to image data
  out.set(png, 22);
  return out;
}

async function convertImage(
  file: File,
  target: string,
  onProgress: (p: number) => void,
  onStep: (s: Step) => void,
): Promise<Blob> {
  onStep("decoding");
  onProgress(15);
  const canvas = await decodeToCanvas(file);
  onStep("converting");
  onProgress(45);
  // For JPEG/BMP, fill white background so transparency doesn't go black.
  if (target === "jpeg" || target === "bmp") {
    const flat = document.createElement("canvas");
    flat.width = canvas.width;
    flat.height = canvas.height;
    const fctx = flat.getContext("2d")!;
    fctx.fillStyle = "#ffffff";
    fctx.fillRect(0, 0, flat.width, flat.height);
    fctx.drawImage(canvas, 0, 0);
    onStep("encoding");
    onProgress(75);
    const blob = await encodeCanvas(flat, target);
    onProgress(100);
    return blob;
  }
  onStep("encoding");
  onProgress(75);
  const blob = await encodeCanvas(canvas, target);
  onProgress(100);
  return blob;
}

// -----------------------------------------------------------------------------
// FFmpeg lazy loader for audio/video
// -----------------------------------------------------------------------------
let ffmpegInstance: unknown = null;
async function getFFmpeg(onLog?: (msg: string) => void) {
  if (ffmpegInstance) return ffmpegInstance as { exec: (a: string[]) => Promise<number>; writeFile: (n: string, d: Uint8Array) => Promise<void>; readFile: (n: string) => Promise<Uint8Array>; deleteFile: (n: string) => Promise<void>; on: (e: string, cb: (x: { message?: string; progress?: number }) => void) => void };
  const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
    import("@ffmpeg/ffmpeg"),
    import("@ffmpeg/util"),
  ]);
  const ffmpeg = new FFmpeg();
  ffmpeg.on("log", ({ message }) => onLog?.(message));
  const base = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd";
  await ffmpeg.load({
    coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
  });
  ffmpegInstance = ffmpeg;
  return ffmpeg as never;
}

async function convertMedia(
  file: File,
  target: string,
  onProgress: (p: number) => void,
  onStep: (s: Step) => void,
): Promise<Blob> {
  onStep("loading-engine");
  const ffmpeg = await getFFmpeg();
  const { fetchFile } = await import("@ffmpeg/util");

  const inputName = `in_${Date.now()}.${file.name.split(".").pop() || "bin"}`;
  const outputName = `out_${Date.now()}.${target}`;

  onStep("reading");
  await ffmpeg.writeFile(inputName, await fetchFile(file));

  ffmpeg.on("progress", ({ progress }: { progress: number }) => {
    if (Number.isFinite(progress)) onProgress(Math.min(100, Math.max(0, Math.round(progress * 100))));
  });

  const args: string[] = ["-i", inputName];
  // Audio-only outputs from a video source (or audio→audio re-encode)
  const audioOnly = ["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "aiff"].includes(target);
  if (audioOnly) args.push("-vn");
  if (target === "mp3") args.push("-b:a", "192k");
  if (target === "aac" || target === "m4a") args.push("-b:a", "192k");
  if (target === "opus") args.push("-c:a", "libopus", "-b:a", "128k");
  if (target === "aiff") args.push("-c:a", "pcm_s16be");
  if (target === "gif") args.push("-vf", "fps=15,scale=480:-1:flags=lanczos");
  if (target === "mp4") args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-c:a", "aac");
  if (target === "webm") args.push("-c:v", "libvpx", "-b:v", "1M", "-c:a", "libvorbis");
  if (target === "mkv") args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-c:a", "aac");
  args.push(outputName);

  onStep("converting");
  await ffmpeg.exec(args);

  onStep("finalizing");
  const data = await ffmpeg.readFile(outputName);
  await ffmpeg.deleteFile(inputName).catch(() => {});
  await ffmpeg.deleteFile(outputName).catch(() => {});
  return new Blob([data as BlobPart], { type: MIME_FOR[target] || "application/octet-stream" });
}

// -----------------------------------------------------------------------------
// Document conversion
// -----------------------------------------------------------------------------
async function readAsText(file: File): Promise<string> {
  return await file.text();
}

async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const workerMod = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")) as { default: string };
  (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = workerMod.default;
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    out += content.items.map((it: unknown) => (it as { str: string }).str).join(" ") + "\n\n";
  }
  return out.trim();
}

async function docxToHtml(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const res = await mammoth.convertToHtml({ arrayBuffer });
  return res.value;
}

async function htmlToText(html: string): Promise<string> {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent || div.innerText || "";
}

async function convertDocument(
  file: File,
  target: string,
  onStep: (s: Step) => void,
  onProgress: (p: number) => void,
): Promise<Blob> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  let html = "";
  let text = "";
  let md = "";

  onStep("reading");
  onProgress(20);
  if (ext === "pdf") {
    text = await pdfToText(file);
    html = `<pre>${escapeHtml(text)}</pre>`;
    md = text;
  } else if (ext === "docx") {
    html = await docxToHtml(file);
    text = await htmlToText(html);
    md = text;
  } else if (ext === "md" || ext === "markdown") {
    md = await readAsText(file);
    const { marked } = await import("marked");
    html = await marked.parse(md);
    text = await htmlToText(html);
  } else if (ext === "html" || ext === "htm") {
    html = await readAsText(file);
    text = await htmlToText(html);
    md = text;
  } else if (ext === "rtf") {
    text = stripRtf(await readAsText(file));
    html = `<pre>${escapeHtml(text)}</pre>`;
    md = text;
  } else if (ext === "epub") {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(file);
    const parts: string[] = [];
    const files = Object.keys(zip.files).filter((n) => /\.(xhtml|html|htm)$/i.test(n)).sort();
    for (const n of files) {
      const s = await zip.files[n].async("string");
      const div = document.createElement("div");
      div.innerHTML = s;
      parts.push(div.textContent || "");
    }
    text = parts.join("\n\n").trim();
    html = `<pre>${escapeHtml(text)}</pre>`;
    md = text;
  } else if (ext === "odt") {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(file);
    const xml = await zip.file("content.xml")?.async("string");
    if (!xml) throw new Error("Invalid ODT file");
    const div = document.createElement("div");
    div.innerHTML = xml.replace(/<[^>]+>/g, (t) => (/<text:p|<text:h/.test(t) ? "<p>" : /<\/text:p|<\/text:h/.test(t) ? "</p>" : ""));
    text = (div.textContent || "").trim();
    html = `<pre>${escapeHtml(text)}</pre>`;
    md = text;
  } else {
    text = await readAsText(file);
    html = `<pre>${escapeHtml(text)}</pre>`;
    md = text;
  }

  onStep("encoding");
  onProgress(80);
  if (target === "pdf") {
    return await textToPdf(text);
  }
  if (target === "docx") {
    const { Document, Packer, Paragraph, TextRun } = await import("docx");
    const paras = (text || "(empty)").split(/\n/).map((line) =>
      new Paragraph({ children: [new TextRun(line)] }),
    );
    const doc = new Document({ sections: [{ children: paras }] });
    const blob = await Packer.toBlob(doc);
    return blob;
  }
  if (target === "rtf") {
    return new Blob([textToRtf(text)], { type: "application/rtf" });
  }
  if (target === "epub") {
    return await buildEpub(file.name.replace(/\.[^.]+$/, ""), html || `<p>${escapeHtml(text)}</p>`);
  }
  const out =
    target === "html"
      ? `<!doctype html><meta charset="utf-8"><body>${html}</body>`
      : target === "md"
        ? md
        : text;
  return new Blob([out], { type: MIME_FOR[target] || "text/plain" });
}

// -----------------------------------------------------------------------------
// Document helpers
// -----------------------------------------------------------------------------
const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function stripRtf(rtf: string): string {
  // Minimal RTF→text: drop control words, groups, and hex escapes.
  return rtf
    .replace(/\\par[d]?/g, "\n")
    .replace(/\\'[0-9a-f]{2}/g, "")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

function textToRtf(text: string): string {
  const escaped = (text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\n/g, "\\par\n");
  return `{\\rtf1\\ansi\\deff0 {\\fonttbl{\\f0 Helvetica;}}\\f0\\fs22 ${escaped}}`;
}

async function textToPdf(text: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxW = pageW - margin * 2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const lines = doc.splitTextToSize(text || "(empty)", maxW) as string[];
  const lineHeight = 14;
  let y = margin;
  for (const line of lines) {
    if (y + lineHeight > pageH - margin) {
      doc.addPage();
      y = margin;
    }
    doc.text(line, margin, y);
    y += lineHeight;
  }
  return new Blob([doc.output("arraybuffer")], { type: "application/pdf" });
}

async function buildEpub(title: string, bodyHtml: string): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const safeTitle = escapeHtml(title);
  const uuid = crypto.randomUUID();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.folder("META-INF")!.file(
    "container.xml",
    `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  );
  const oebps = zip.folder("OEBPS")!;
  oebps.file(
    "content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="2.0">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${safeTitle}</dc:title><dc:creator>Lovable</dc:creator><dc:language>en</dc:language><dc:identifier id="bookid">urn:uuid:${uuid}</dc:identifier></metadata>
<manifest><item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest>
<spine toc="ncx"><itemref idref="ch1"/></spine></package>`,
  );
  oebps.file(
    "toc.ncx",
    `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:${uuid}"/></head><docTitle><text>${safeTitle}</text></docTitle><navMap><navPoint id="n1" playOrder="1"><navLabel><text>${safeTitle}</text></navLabel><content src="chapter1.xhtml"/></navPoint></navMap></ncx>`,
  );
  oebps.file(
    "chapter1.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd"><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${safeTitle}</title></head><body><h1>${safeTitle}</h1>${bodyHtml}</body></html>`,
  );
  return await zip.generateAsync({ type: "blob", mimeType: "application/epub+zip" });
}

// -----------------------------------------------------------------------------
// Spreadsheet / Data / Archive converters
// -----------------------------------------------------------------------------
async function convertSpreadsheet(
  file: File,
  target: string,
  onStep: (s: Step) => void,
  onProgress: (p: number) => void,
): Promise<Blob> {
  onStep("reading");
  onProgress(20);
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });

  onStep("converting");
  onProgress(55);

  if (target === "json") {
    const all: Record<string, unknown[]> = {};
    for (const name of wb.SheetNames) all[name] = XLSX.utils.sheet_to_json(wb.Sheets[name]);
    return new Blob([JSON.stringify(all, null, 2)], { type: "application/json" });
  }
  if (target === "html") {
    const parts = wb.SheetNames.map((n) => `<h2>${escapeHtml(n)}</h2>${XLSX.utils.sheet_to_html(wb.Sheets[n])}`);
    return new Blob([`<!doctype html><meta charset="utf-8"><body>${parts.join("")}`], { type: "text/html" });
  }
  if (target === "xml") {
    const all: Record<string, unknown> = {};
    for (const n of wb.SheetNames) all[n] = XLSX.utils.sheet_to_json(wb.Sheets[n]);
    const { XMLBuilder } = await import("fast-xml-parser");
    const xml = new XMLBuilder({ format: true }).build({ workbook: all });
    return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`], { type: "application/xml" });
  }
  if (target === "pdf") {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "l" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    let first = true;
    for (const name of wb.SheetNames) {
      if (!first) doc.addPage();
      first = false;
      doc.setFontSize(14);
      doc.text(name, 40, 40);
      doc.setFontSize(9);
      const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], { header: 1 });
      let y = 64;
      const pageH = doc.internal.pageSize.getHeight();
      for (const row of rows) {
        const line = row.map((c) => String(c ?? "")).join(" | ");
        const wrapped = doc.splitTextToSize(line, 760) as string[];
        for (const w of wrapped) {
          if (y > pageH - 40) { doc.addPage(); y = 40; }
          doc.text(w, 40, y);
          y += 12;
        }
      }
    }
    return new Blob([doc.output("arraybuffer")], { type: "application/pdf" });
  }
  // csv / tsv / xlsx / ods — use SheetJS native writers
  onStep("encoding");
  onProgress(80);
  const bookType =
    target === "csv" ? "csv"
    : target === "tsv" ? "csv"
    : target === "ods" ? "ods"
    : "xlsx";
  const opts: Record<string, unknown> = { bookType, type: "array" };
  if (target === "tsv") opts.FS = "\t";
  const out = XLSX.write(wb, opts);
  return new Blob([out], { type: MIME_FOR[target] || "application/octet-stream" });
}

async function convertData(
  file: File,
  target: string,
  onStep: (s: Step) => void,
  onProgress: (p: number) => void,
): Promise<Blob> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  onStep("reading");
  onProgress(20);
  const raw = await readAsText(file);

  // Parse to a generic JS value
  let data: unknown;
  if (ext === "json") {
    data = JSON.parse(raw);
  } else if (ext === "yaml" || ext === "yml") {
    const yaml = await import("js-yaml");
    data = yaml.load(raw);
  } else if (ext === "xml") {
    const { XMLParser } = await import("fast-xml-parser");
    data = new XMLParser({ ignoreAttributes: false }).parse(raw);
  } else {
    data = raw;
  }

  onStep("converting");
  onProgress(60);

  if (target === "json") return new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  if (target === "yaml") {
    const yaml = await import("js-yaml");
    return new Blob([yaml.dump(data)], { type: "text/yaml" });
  }
  if (target === "xml") {
    const { XMLBuilder } = await import("fast-xml-parser");
    const xml = new XMLBuilder({ format: true, ignoreAttributes: false }).build({ root: data });
    return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`], { type: "application/xml" });
  }
  if (target === "csv" || target === "tsv" || target === "xlsx") {
    const XLSX = await import("xlsx");
    const rows = Array.isArray(data) ? data : [data];
    const ws = XLSX.utils.json_to_sheet(rows as Record<string, unknown>[]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    const opts: Record<string, unknown> = { bookType: target === "tsv" ? "csv" : target, type: "array" };
    if (target === "tsv") opts.FS = "\t";
    const out = XLSX.write(wb, opts);
    return new Blob([out], { type: MIME_FOR[target] || "application/octet-stream" });
  }
  throw new Error(`Unsupported data target ${target}`);
}

async function convertArchive(
  file: File,
  target: string,
  onStep: (s: Step) => void,
  onProgress: (p: number) => void,
): Promise<Blob> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["rar", "7z"].includes(ext)) {
    throw new Error("RAR / 7z extraction needs server-side tools — coming soon.");
  }
  onStep("reading");
  onProgress(20);
  const { default: JSZip } = await import("jszip");

  if (target === "extract") {
    // Re-pack inner files into a flat zip so the user gets a clean download.
    const zip = await JSZip.loadAsync(file);
    const out = new JSZip();
    let i = 0;
    const total = Object.keys(zip.files).length || 1;
    for (const [name, entry] of Object.entries(zip.files)) {
      if (!entry.dir) {
        const data = await entry.async("uint8array");
        out.file(name, data);
      }
      i++;
      onProgress(20 + Math.round((i / total) * 60));
    }
    onStep("encoding");
    return await out.generateAsync({ type: "blob", compression: "DEFLATE" });
  }

  // target === "zip" — wrap input file as a single-file zip
  onStep("converting");
  onProgress(60);
  const zip = new JSZip();
  zip.file(file.name, await file.arrayBuffer());
  onStep("encoding");
  onProgress(85);
  return await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------
interface Job {
  id: string;
  file: File;
  category: Category;
  target: string;
  status: "idle" | "running" | "done" | "error";
  progress: number;
  step: Step;
  resultUrl?: string;
  resultName?: string;
  error?: string;
}

const formatBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

const newId = () => Math.random().toString(36).slice(2, 10);

const FileConverter = () => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const downloadWithAd = useDownloadWithAd();

  // SEO
  useEffect(() => {
    document.title = "Universal File Converter — Images, Audio, Video & Documents";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "Convert images, audio, video and documents directly in your browser. No upload, no server, no API keys. Inspired by VERT.",
    );
  }, []);

  const addFiles = useCallback((files: FileList | File[] | null) => {
    if (!files) return;
    const arr = Array.from(files).slice(0, 20);
    const next: Job[] = [];
    for (const f of arr) {
      if (f.size > MAX_BYTES) {
        toast({ title: "Too large", description: `${f.name} exceeds 200 MB.`, variant: "destructive" });
        continue;
      }
      const cat = categorize(f);
      if (!cat) {
        toast({ title: "Unsupported", description: f.name, variant: "destructive" });
        continue;
      }
      const defaultTarget =
        cat === "image" ? "png" :
        cat === "audio" ? "mp3" :
        cat === "video" ? "mp4" :
        cat === "spreadsheet" ? "csv" :
        cat === "data" ? "json" :
        cat === "archive" ? (f.name.toLowerCase().endsWith(".zip") ? "extract" : "zip") :
        "pdf";
      next.push({
        id: newId(),
        file: f,
        category: cat,
        target: defaultTarget,
        status: "idle",
        progress: 0,
        step: "queued",
      });
    }
    if (next.length) setJobs((j) => [...j, ...next]);
  }, []);

  const updateJob = (id: string, patch: Partial<Job>) =>
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  const removeJob = (id: string) => {
    setJobs((js) => {
      const target = js.find((j) => j.id === id);
      if (target?.resultUrl?.startsWith("blob:")) URL.revokeObjectURL(target.resultUrl);
      return js.filter((j) => j.id !== id);
    });
  };

  const runJob = useCallback(async (job: Job) => {
    if (busyId) return;
    setBusyId(job.id);
    updateJob(job.id, { status: "running", progress: 0, step: "queued", error: undefined });
    try {
      const ext = job.file.name.split(".").pop()?.toLowerCase() ?? "";
      const blocked = COMING_SOON.find((c) => c.match(ext, job.target));
      if (blocked) throw new Error(`Coming soon — ${blocked.reason}.`);
      let blob: Blob;
      const onStep = (s: Step) => updateJob(job.id, { step: s });
      const onProgress = (p: number) => updateJob(job.id, { progress: p });
      if (job.category === "image") {
        blob = await convertImage(job.file, job.target, onProgress, onStep);
      } else if (job.category === "document") {
        blob = await convertDocument(job.file, job.target, onStep, onProgress);
      } else if (job.category === "spreadsheet") {
        blob = await convertSpreadsheet(job.file, job.target, onStep, onProgress);
      } else if (job.category === "data") {
        blob = await convertData(job.file, job.target, onStep, onProgress);
      } else if (job.category === "archive") {
        blob = await convertArchive(job.file, job.target, onStep, onProgress);
      } else {
        blob = await convertMedia(job.file, job.target, onProgress, onStep);
      }
      const url = URL.createObjectURL(blob);
      const base = job.file.name.replace(/\.[^.]+$/, "");
      const ext2 = job.target === "extract" ? "zip" : job.target;
      const resultName = `${base}.${ext2}`;
      updateJob(job.id, {
        status: "done",
        progress: 100,
        step: "done",
        resultUrl: url,
        resultName,
      });
      toast({ title: "Converted", description: resultName });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Conversion failed";
      updateJob(job.id, { status: "error", step: "queued", error: msg });
      toast({ title: "Failed", description: msg, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  }, [busyId]);

  const runAll = useCallback(async () => {
    for (const j of jobs) {
      if (j.status === "idle") {
        // eslint-disable-next-line no-await-in-loop
        await runJob(j);
      }
    }
  }, [jobs, runJob]);

  const downloadAll = () => {
    downloadWithAd(() => {
      jobs.forEach((j) => {
        if (j.resultUrl) {
          const a = document.createElement("a");
          a.href = j.resultUrl;
          a.download = j.resultName || "converted";
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      });
    });
  };

  const stats = useMemo(() => {
    const total = jobs.length;
    const done = jobs.filter((j) => j.status === "done").length;
    const running = jobs.find((j) => j.status === "running");
    const runningProgress = running ? running.progress / 100 : 0;
    const overall = total === 0 ? 0 : Math.round(((done + runningProgress) / total) * 100);
    return {
      total,
      done,
      pending: jobs.filter((j) => j.status === "idle").length,
      errors: jobs.filter((j) => j.status === "error").length,
      overall,
    };
  }, [jobs]);

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(var(--primary) / 0.15), transparent 60%)" }}
      />

      <header className="container max-w-5xl pt-6 sm:pt-8 pb-4 flex items-center justify-between gap-3">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">File Converter</span>
      </header>

      <main className="container max-w-5xl pb-24 relative">
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="text-center space-y-3 pt-8 sm:pt-12 mb-10"
        >
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-[hsl(var(--accent))] font-semibold">
            <Sparkles className="w-3.5 h-3.5" /> Inspired by VERT
          </span>
          <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight text-balance">
            Universal File Converter
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto text-balance">
            Convert images, audio, video and documents — all on your device. Nothing ever uploads.
          </p>
        </motion.section>

        {/* Dropzone */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className={cn(
            "rounded-2xl border-2 border-dashed transition-all p-8 sm:p-12 text-center cursor-pointer glass",
            dragOver ? "border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.05)]" : "border-border hover:border-foreground/30",
          )}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Upload className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium">Drop files here or click to browse</p>
          <p className="text-xs text-muted-foreground mt-1">
            Images · Audio · Video · Documents · up to 200 MB each
          </p>
        </motion.div>

        {/* Jobs */}
        {jobs.length > 0 && (
          <div className="mt-8 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Queue · {stats.done}/{stats.total} converted
                  {stats.errors > 0 && (
                    <span className="text-destructive ml-2">· {stats.errors} failed</span>
                  )}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {busyId ? "Processing…" : stats.pending > 0 ? `${stats.pending} pending` : "All done"}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!busyId || stats.pending === 0}
                  onClick={runAll}
                >
                  Convert all
                </Button>
                <Button
                  size="sm"
                  disabled={stats.done === 0}
                  onClick={downloadAll}
                >
                  <Download className="w-4 h-4 mr-1" /> Download all
                </Button>
              </div>
            </div>

            {/* Overall queue progress */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Overall progress</span>
                <span className="tabular-nums">{stats.overall}%</span>
              </div>
              <Progress value={stats.overall} className="h-2" />
            </div>

            {jobs.map((job) => {
              const Icon = CATEGORY_ICON[job.category];
              const steps = STEPS_FOR[job.category];
              const activeIdx = steps.indexOf(job.step);
              return (
                <motion.div
                  key={job.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-border bg-card/50 backdrop-blur p-4 flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0 relative">
                      {job.status === "running" ? (
                        <Loader2 className="w-5 h-5 animate-spin text-[hsl(var(--accent))]" />
                      ) : job.status === "done" ? (
                        <CheckCircle2 className="w-5 h-5 text-[hsl(var(--success))]" />
                      ) : job.status === "error" ? (
                        <AlertCircle className="w-5 h-5 text-destructive" />
                      ) : (
                        <Icon className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium truncate text-sm">{job.file.name}</p>
                        {job.status === "running" && (
                          <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] font-semibold tabular-nums">
                            {job.progress}%
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(job.file.size)} · {job.category}
                        {job.status === "done" && " · ready"}
                      </p>

                      {(job.status === "running" || job.status === "done") && (
                        <div className="mt-2 space-y-2">
                          <Progress value={job.progress} className="h-1.5" />
                          {/* Step pills */}
                          <div className="flex flex-wrap gap-1">
                            {steps.map((s, idx) => {
                              const isDone = job.status === "done" || idx < activeIdx;
                              const isActive = job.status === "running" && idx === activeIdx;
                              return (
                                <span
                                  key={s}
                                  className={cn(
                                    "inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border transition-colors",
                                    isActive && "border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]",
                                    isDone && !isActive && "border-transparent bg-[hsl(var(--success)/0.12)] text-[hsl(var(--success))]",
                                    !isActive && !isDone && "border-border text-muted-foreground",
                                  )}
                                >
                                  {isActive && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                                  {isDone && !isActive && <CheckCircle2 className="w-2.5 h-2.5" />}
                                  {STEP_LABEL[s]}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {job.error && (
                        <p className="text-[11px] text-destructive mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" /> {job.error}
                        </p>
                      )}
                    </div>
                  </div>


                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">to</span>
                    <Select
                      value={job.target}
                      onValueChange={(v) => updateJob(job.id, { target: v })}
                      disabled={job.status === "running"}
                    >
                      <SelectTrigger className="w-[110px] h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TARGETS[job.category].map((t) => (
                          <SelectItem key={t} value={t}>{t.toUpperCase()}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {job.status === "done" && job.resultUrl ? (
                      <Button
                        size="sm"
                        onClick={() => downloadWithAd(() => {
                          const a = document.createElement("a");
                          a.href = job.resultUrl!;
                          a.download = job.resultName!;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                        })}
                      >
                        <Download className="w-4 h-4 mr-1" /> Save
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={!!busyId || job.status === "running"}
                        onClick={() => runJob(job)}
                      >
                        {job.status === "running" ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : job.status === "error" ? (
                          "Retry"
                        ) : (
                          "Convert"
                        )}
                      </Button>
                    )}

                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => removeJob(job.id)}
                      disabled={job.status === "running"}
                      aria-label="Remove"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </motion.div>
              );
            })}
            {stats.done > 0 && <PostProcessAdCard className="mt-2" />}
          </div>
        )}

        {/* Notes */}
        <div className="mt-12 grid sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl border border-border p-4">
            <h3 className="font-medium flex items-center gap-2 mb-1">
              <CheckCircle2 className="w-4 h-4 text-[hsl(var(--accent))]" /> 100% private
            </h3>
            <p className="text-muted-foreground text-xs">
              Files never leave your device. All conversion happens locally in your browser.
            </p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <h3 className="font-medium flex items-center gap-2 mb-1">
              <FileIcon className="w-4 h-4 text-[hsl(var(--accent))]" /> Heads-up
            </h3>
            <p className="text-muted-foreground text-xs">
              Audio and video use FFmpeg WebAssembly (~30 MB), downloaded once on first use.
              Big videos may be slow on mobile.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default FileConverter;
