import type { RecoveryFileKind } from "./types";

export async function detectKind(file: File): Promise<RecoveryFileKind> {
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const magic = (n: number) => head[n];

  // PDF: %PDF
  if (magic(0) === 0x25 && magic(1) === 0x50 && magic(2) === 0x44 && magic(3) === 0x46) return "pdf";
  // PNG
  if (magic(0) === 0x89 && magic(1) === 0x50 && magic(2) === 0x4e && magic(3) === 0x47) return "image";
  // JPEG
  if (magic(0) === 0xff && magic(1) === 0xd8) return "image";
  // ZIP-based (docx/xlsx)
  if (magic(0) === 0x50 && magic(1) === 0x4b) {
    if (name.endsWith(".xlsx")) return "xlsx";
    if (name.endsWith(".docx")) return "docx";
    // Peek at content types by extension fallback
    if (name.endsWith(".xls")) return "xlsx";
    if (name.endsWith(".doc")) return "docx";
    return name.endsWith(".xlsx") ? "xlsx" : "docx";
  }
  // OLE compound (legacy .doc/.xls)
  if (magic(0) === 0xd0 && magic(1) === 0xcf && magic(2) === 0x11 && magic(3) === 0xe0) {
    if (name.endsWith(".xls")) return "xlsx";
    return "docx";
  }

  if (name.endsWith(".csv")) return "csv";
  if (name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".docx") || name.endsWith(".doc")) return "docx";
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) return "xlsx";
  if (/\.(png|jpg|jpeg|webp|bmp|gif)$/i.test(name)) return "image";
  return "unknown";
}

export function baseName(name: string) {
  const stripped = name.replace(/\.[^./\\]+$/, "") || "file";
  // Strip Office lockfile prefix (~$) and other leading junk that mobile
  // browsers refuse to download, then sanitize unsafe path chars.
  return stripped
    .replace(/^[~$._\s]+/, "")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .trim() || "recovered";
}
