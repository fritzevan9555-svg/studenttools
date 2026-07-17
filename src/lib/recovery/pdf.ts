import { PDFDocument, StandardFonts } from "pdf-lib";
import { pdfjs } from "@/lib/pdf-utils";
import type { ProgressFn, RecoveryResult, RecoveryStep } from "./types";
import { baseName } from "./detect";

function mk(id: string, label: string): RecoveryStep {
  return { id, label, status: "pending" };
}

function decodeAscii(bytes: Uint8Array): string {
  let out = "";
  let run = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b < 127) || b === 10 || b === 13 || b === 9) {
      run += String.fromCharCode(b);
    } else {
      if (run.length > 4) out += run + "\n";
      run = "";
    }
  }
  if (run.length > 4) out += run;
  return out;
}

export async function recoverPdf(file: File, onStep: ProgressFn): Promise<RecoveryResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const base = baseName(file.name);
  const warnings: string[] = [];
  const outputs: RecoveryResult["outputs"] = [];
  let strategyUsed = "";
  let textPreview = "";

  const steps: RecoveryStep[] = [
    mk("s1", "Re-parse & rebuild PDF structure"),
    mk("s2", "Rasterize salvageable pages"),
    mk("s3", "Raw text sweep"),
    mk("s4", "Emit .txt fallback"),
  ];
  const push = (s: RecoveryStep) => onStep(s);

  // Attempt 1: pdf-lib
  steps[0].status = "active"; push(steps[0]);
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false });
    const out = await PDFDocument.create();
    const copied = await out.copyPages(doc, doc.getPageIndices());
    copied.forEach((p) => out.addPage(p));
    const data = await out.save();
    outputs.push({
      filename: `${base}.recovered.pdf`,
      blob: new Blob([data as BlobPart], { type: "application/pdf" }),
      mime: "application/pdf",
    });
    strategyUsed = "structural-rebuild";
    steps[0].status = "done"; steps[0].detail = `${doc.getPageCount()} pages`; push(steps[0]);
  } catch (e) {
    steps[0].status = "failed"; steps[0].detail = (e as Error).message; push(steps[0]);
  }

  // Attempt 2: rasterize with pdfjs
  if (!outputs.length) {
    steps[1].status = "active"; push(steps[1]);
    try {
      const pdfDoc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      const out = await PDFDocument.create();
      let ok = 0;
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        try {
          const page = await pdfDoc.getPage(i);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await page.render({ canvasContext: ctx as any, viewport, canvas } as any).promise;
          const jpg: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.85));
          const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
          const orig = page.getViewport({ scale: 1 });
          const np = out.addPage([orig.width, orig.height]);
          np.drawImage(img, { x: 0, y: 0, width: orig.width, height: orig.height });
          ok++;
        } catch {
          warnings.push(`Page ${i} could not be rasterized.`);
        }
      }
      if (ok > 0) {
        const data = await out.save();
        outputs.push({
          filename: `${base}.recovered.pdf`,
          blob: new Blob([data as BlobPart], { type: "application/pdf" }),
          mime: "application/pdf",
        });
        strategyUsed = "rasterize-rebuild";
        steps[1].status = "done"; steps[1].detail = `${ok}/${pdfDoc.numPages} pages salvaged`; push(steps[1]);
      } else {
        steps[1].status = "failed"; push(steps[1]);
      }
    } catch (e) {
      steps[1].status = "failed"; steps[1].detail = (e as Error).message; push(steps[1]);
    }
  } else {
    steps[1].status = "skipped"; push(steps[1]);
  }

  // Attempt 3: raw text sweep (always run to build text preview)
  steps[2].status = "active"; push(steps[2]);
  textPreview = decodeAscii(bytes)
    // Filter obvious binary garbage lines
    .split("\n")
    .filter((l) => l.trim().length > 3 && /[a-zA-Z]/.test(l))
    .join("\n")
    .slice(0, 200_000);
  steps[2].status = "done"; steps[2].detail = `${textPreview.length} chars`; push(steps[2]);

  if (!outputs.length && textPreview) {
    // Build text-only PDF as last resort
    try {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const lines = textPreview.split("\n");
      const pageWidth = 595.28;
      const pageHeight = 841.89;
      const margin = 40;
      const fontSize = 10;
      const lineHeight = 12;
      let page = doc.addPage([pageWidth, pageHeight]);
      let y = pageHeight - margin;
      for (const line of lines) {
        const wrapped = wrapLine(line, 95);
        for (const l of wrapped) {
          if (y < margin) {
            page = doc.addPage([pageWidth, pageHeight]);
            y = pageHeight - margin;
          }
          try {
            page.drawText(l, { x: margin, y, size: fontSize, font });
          } catch {
            // skip glyphs unsupported by Helvetica
          }
          y -= lineHeight;
        }
      }
      const data = await doc.save();
      outputs.push({
        filename: `${base}.recovered.pdf`,
        blob: new Blob([data as BlobPart], { type: "application/pdf" }),
        mime: "application/pdf",
      });
      strategyUsed = "text-only-rebuild";
    } catch (e) {
      warnings.push("Text-only PDF rebuild failed: " + (e as Error).message);
    }
  }

  // Emit .txt fallback
  steps[3].status = "active"; push(steps[3]);
  if (textPreview.trim()) {
    outputs.push({
      filename: `${base}.recovered.txt`,
      blob: new Blob([textPreview], { type: "text/plain" }),
      mime: "text/plain",
    });
    steps[3].status = "done"; push(steps[3]);
  } else {
    steps[3].status = "skipped"; push(steps[3]);
  }

  return {
    kind: "pdf",
    steps,
    outputs,
    textPreview: textPreview.slice(0, 5000),
    strategyUsed: strategyUsed || "none",
    bytesIn: bytes.length,
    bytesOut: outputs.reduce((a, b) => a + b.blob.size, 0),
    warnings,
  };
}

function wrapLine(line: string, cols: number): string[] {
  const clean = line.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, " ");
  const out: string[] = [];
  const words = clean.split(/\s+/);
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > cols) {
      if (cur) out.push(cur);
      cur = w.slice(0, cols);
    } else {
      cur = (cur ? cur + " " : "") + w;
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}
