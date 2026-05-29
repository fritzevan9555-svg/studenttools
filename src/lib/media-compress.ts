export function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "—";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  const pad = (v: number) => v.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function calculateReduction(original: number, compressed: number) {
  const saved = Math.max(0, original - compressed);
  const pct = original > 0 ? (saved / original) * 100 : 0;
  return { saved, percentage: pct };
}

export type CompressionLevel = "low" | "medium" | "high" | "custom";
export type OutputFormat = "original" | "jpeg" | "png" | "webp";
export type ResizeMode = "none" | "percent" | "width" | "height" | "exact";

export interface ImageCompressOptions {
  level: CompressionLevel;
  quality: number; // 0..1 (used for custom)
  outputFormat: OutputFormat;
  resize: {
    mode: ResizeMode;
    percent?: number;
    width?: number;
    height?: number;
    keepAspect?: boolean;
  };
  targetSize?: { enabled: boolean; bytes: number };
  /** When false, attempt to preserve EXIF metadata (JPEG→JPEG only). Defaults to true. */
  removeMetadata?: boolean;
}

export function qualityForLevel(level: CompressionLevel, custom: number): number {
  if (level === "low") return 0.9;
  if (level === "medium") return 0.75;
  if (level === "high") return 0.5;
  return Math.min(1, Math.max(0.01, custom));
}

export async function getImageDimensions(
  file: File
): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return { width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = src;
  });
}

function mimeFor(format: OutputFormat, originalType: string): string {
  if (format === "jpeg") return "image/jpeg";
  if (format === "png") return "image/png";
  if (format === "webp") return "image/webp";
  // keep original
  if (originalType === "image/png") return "image/png";
  if (originalType === "image/webp") return "image/webp";
  if (originalType === "image/gif") return "image/png"; // gif -> png static
  return "image/jpeg";
}

function extFor(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

function computeTarget(
  origW: number,
  origH: number,
  resize: ImageCompressOptions["resize"]
): { width: number; height: number } {
  let w = origW;
  let h = origH;
  if (resize.mode === "percent" && resize.percent) {
    const p = resize.percent / 100;
    w = Math.round(origW * p);
    h = Math.round(origH * p);
  } else if (resize.mode === "width" && resize.width) {
    if (resize.width < origW) {
      w = resize.width;
      h = Math.round((resize.width / origW) * origH);
    }
  } else if (resize.mode === "height" && resize.height) {
    if (resize.height < origH) {
      h = resize.height;
      w = Math.round((resize.height / origH) * origW);
    }
  } else if (resize.mode === "exact" && resize.width && resize.height) {
    if (resize.keepAspect) {
      const ratio = Math.min(resize.width / origW, resize.height / origH);
      w = Math.round(origW * ratio);
      h = Math.round(origH * ratio);
    } else {
      w = resize.width;
      h = resize.height;
    }
  }
  return { width: Math.max(1, w), height: Math.max(1, h) };
}

export interface CompressResult {
  blob: Blob;
  width: number;
  height: number;
  mime: string;
  filename: string;
}

export async function compressImage(
  file: File,
  options: ImageCompressOptions
): Promise<CompressResult> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const mime = mimeFor(options.outputFormat, file.type);
    const { width, height } = computeTarget(
      img.naturalWidth,
      img.naturalHeight,
      options.resize
    );

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");

    if (mime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);

    const initialQuality = qualityForLevel(options.level, options.quality);
    let blob = await canvasToBlob(canvas, mime, initialQuality);

    if (options.targetSize?.enabled && options.targetSize.bytes > 0 && mime !== "image/png") {
      let q = initialQuality;
      let attempts = 0;
      while (blob.size > options.targetSize.bytes && q > 0.1 && attempts < 8) {
        q = Math.max(0.1, q - 0.1);
        blob = await canvasToBlob(canvas, mime, q);
        attempts++;
      }
    }

    // If user opted to PRESERVE metadata and we're going JPEG→JPEG,
    // copy the EXIF block from the original into the re-encoded output.
    const preserveMetadata = options.removeMetadata === false;
    if (
      preserveMetadata &&
      file.type === "image/jpeg" &&
      mime === "image/jpeg"
    ) {
      try {
        blob = await transferJpegExif(file, blob);
      } catch {
        // best-effort: fall through with stripped metadata
      }
    }

    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    const filename = `${base}-compressed.${extFor(mime)}`;
    return { blob, width, height, mime, filename };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Encoding failed"))),
      mime,
      quality
    );
  });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Failed to read blob"));
    r.readAsDataURL(blob);
  });
}

async function transferJpegExif(source: Blob, target: Blob): Promise<Blob> {
  const piexif = (await import("piexifjs")).default as {
    load: (s: string) => unknown;
    dump: (exif: unknown) => string;
    insert: (exifBytes: string, dataUrl: string) => string;
  };
  const [srcDataUrl, tgtDataUrl] = await Promise.all([
    blobToDataUrl(source),
    blobToDataUrl(target),
  ]);
  const exifObj = piexif.load(srcDataUrl);
  const exifBytes = piexif.dump(exifObj);
  const merged = piexif.insert(exifBytes, tgtDataUrl);
  // dataURL -> Blob
  const base64 = merged.split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}

export const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

export const SUPPORTED_VIDEO_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/avi",
];

export async function getVideoMetadata(file: File): Promise<{
  duration: number;
  width: number;
  height: number;
  size: number;
  bitrate: number;
}> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Failed to read video metadata"));
    });
    const duration = video.duration || 0;
    const bitrate = duration > 0 ? (file.size * 8) / duration : 0;
    return {
      duration,
      width: video.videoWidth,
      height: video.videoHeight,
      size: file.size,
      bitrate,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
