export type SupportedType = "image/jpeg" | "image/png" | "image/webp";

export const SUPPORTED_TYPES: SupportedType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

export const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB

export interface StripResult {
  blob: Blob;
  url: string;
  type: SupportedType;
  originalSize: number;
  cleanedSize: number;
  width: number;
  height: number;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export function validateFile(file: File): string | null {
  if (!file) return "No file selected.";
  if (file.size === 0) return "File is empty.";
  if (file.size > MAX_FILE_SIZE)
    return `File is too large. Maximum size is ${formatBytes(MAX_FILE_SIZE)}.`;
  if (!SUPPORTED_TYPES.includes(file.type as SupportedType))
    return "Unsupported format. Please upload a JPEG, PNG, or WebP image.";
  return null;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image appears to be corrupted or unreadable."));
    };
    img.src = url;
  });
}

export interface StripOptions {
  /** Output format. "original" keeps the input's MIME type. */
  format?: SupportedType | "original";
  /** Quality 0–1 for lossy formats (jpeg/webp). Ignored for PNG. */
  quality?: number;
}

export async function stripMetadata(
  file: File,
  options: StripOptions = {}
): Promise<StripResult> {
  const inputType = file.type as SupportedType;
  const type: SupportedType =
    !options.format || options.format === "original" ? inputType : options.format;
  const img = await loadImage(file);

  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported in this browser.");

  // For PNG, fill transparent for safety; for JPEG fill white to avoid black bg
  if (type === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const q = options.quality;
  const clamped = typeof q === "number" ? Math.min(1, Math.max(0.1, q)) : 0.92;
  const quality = type === "image/png" ? undefined : clamped;

  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("Failed to encode the cleaned image."));
      },
      type,
      quality
    );
  });

  return {
    blob,
    url: URL.createObjectURL(blob),
    type,
    originalSize: file.size,
    cleanedSize: blob.size,
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}
