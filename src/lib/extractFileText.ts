import mammoth from "mammoth";

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const SUPPORTED_EXTS = [".txt", ".doc", ".docx", ".pdf"] as const;

export function isSupportedFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return SUPPORTED_EXTS.some((e) => name.endsWith(e));
}

export async function extractTextFromFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("File too large. Maximum size is 10 MB.");
  }
  if (!isSupportedFile(file)) {
    throw new Error("Unsupported file type. Use .txt, .doc, .docx or .pdf.");
  }
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) {
    return await file.text();
  }
  if (name.endsWith(".docx") || name.endsWith(".doc")) {
    const buf = await file.arrayBuffer();
    try {
      const r = await mammoth.extractRawText({ arrayBuffer: buf });
      return r.value;
    } catch {
      // Fallback: try to decode as text
      return new TextDecoder().decode(buf);
    }
  }
  if (name.endsWith(".pdf")) {
    const pdfjs: any = await import("pdfjs-dist");
    // @ts-ignore - vite worker import
    const workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
    const buf = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    let out = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      out += content.items.map((it: any) => it.str).join(" ") + "\n";
    }
    return out;
  }
  return "";
}
