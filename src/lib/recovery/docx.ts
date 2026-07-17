import mammoth from "mammoth";
import JSZip from "jszip";
import { Document, Packer, Paragraph, TextRun } from "docx";
import type { ProgressFn, RecoveryResult, RecoveryStep } from "./types";
import { baseName } from "./detect";

function mk(id: string, label: string): RecoveryStep {
  return { id, label, status: "pending" };
}

function sweepText(bytes: Uint8Array): string {
  // Try UTF-16LE (common in .doc) then fall back to ascii-run sweep
  let utf16 = "";
  try {
    utf16 = new TextDecoder("utf-16le", { fatal: false }).decode(bytes);
  } catch {
    /* noop */
  }
  const asciiRun = (() => {
    let out = "";
    let run = "";
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 32 && b < 127) || b === 10 || b === 13) run += String.fromCharCode(b);
      else {
        if (run.length > 4) out += run + "\n";
        run = "";
      }
    }
    if (run.length > 4) out += run;
    return out;
  })();
  // Prefer whichever has more letters
  const utfLetters = (utf16.match(/[a-zA-Z]/g) || []).length;
  const asciiLetters = (asciiRun.match(/[a-zA-Z]/g) || []).length;
  return utfLetters > asciiLetters * 1.2 ? utf16 : asciiRun;
}

export async function recoverDocx(file: File, onStep: ProgressFn): Promise<RecoveryResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const base = baseName(file.name);
  const outputs: RecoveryResult["outputs"] = [];
  const warnings: string[] = [];
  let strategyUsed = "";
  let text = "";

  const steps: RecoveryStep[] = [
    mk("s1", "Extract text via mammoth"),
    mk("s2", "Unzip and read document.xml"),
    mk("s3", "Byte-level text sweep"),
    mk("s4", "Rebuild clean .docx"),
    mk("s5", "Emit .txt fallback"),
  ];
  const push = (s: RecoveryStep) => onStep(s);

  steps[0].status = "active"; push(steps[0]);
  try {
    const r = await mammoth.extractRawText({ arrayBuffer: bytes.buffer.slice(0) });
    if (r.value.trim().length > 10) {
      text = r.value;
      strategyUsed = "mammoth";
      steps[0].status = "done"; steps[0].detail = `${text.length} chars`; push(steps[0]);
    } else {
      steps[0].status = "failed"; push(steps[0]);
    }
  } catch (e) {
    steps[0].status = "failed"; steps[0].detail = (e as Error).message; push(steps[0]);
  }

  if (!text) {
    steps[1].status = "active"; push(steps[1]);
    try {
      const zip = await JSZip.loadAsync(bytes);
      const doc = zip.file("word/document.xml");
      if (doc) {
        const xml = await doc.async("string");
        text = xml
          .replace(/<w:p[^>]*>/g, "\n")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .trim();
        if (text.length > 10) {
          strategyUsed = "docx-xml-scan";
          steps[1].status = "done"; steps[1].detail = `${text.length} chars`; push(steps[1]);
        } else {
          steps[1].status = "failed"; push(steps[1]);
          text = "";
        }
      } else {
        steps[1].status = "failed"; steps[1].detail = "document.xml not found"; push(steps[1]);
      }
    } catch (e) {
      steps[1].status = "failed"; steps[1].detail = (e as Error).message; push(steps[1]);
    }
  } else {
    steps[1].status = "skipped"; push(steps[1]);
  }

  if (!text) {
    steps[2].status = "active"; push(steps[2]);
    text = sweepText(bytes);
    if (text.trim().length > 10) {
      strategyUsed = "byte-sweep";
      steps[2].status = "done"; steps[2].detail = `${text.length} chars`; push(steps[2]);
    } else {
      steps[2].status = "failed"; push(steps[2]);
      warnings.push("Could not extract any readable text from file.");
    }
  } else {
    steps[2].status = "skipped"; push(steps[2]);
  }

  // Rebuild .docx
  steps[3].status = "active"; push(steps[3]);
  if (text.trim()) {
    try {
      const paragraphs = text
        .split(/\r?\n/)
        .map((line) => new Paragraph({ children: [new TextRun(line)] }));
      const doc = new Document({ sections: [{ children: paragraphs }] });
      const blob = await Packer.toBlob(doc);
      outputs.push({
        filename: `${base}.recovered.docx`,
        blob,
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      steps[3].status = "done"; push(steps[3]);
    } catch (e) {
      steps[3].status = "failed"; steps[3].detail = (e as Error).message; push(steps[3]);
    }
  } else {
    steps[3].status = "skipped"; push(steps[3]);
  }

  steps[4].status = "active"; push(steps[4]);
  if (text.trim()) {
    outputs.push({
      filename: `${base}.recovered.txt`,
      blob: new Blob([text], { type: "text/plain" }),
      mime: "text/plain",
    });
    steps[4].status = "done"; push(steps[4]);
  } else {
    steps[4].status = "skipped"; push(steps[4]);
  }

  return {
    kind: "docx",
    steps,
    outputs,
    textPreview: text.slice(0, 5000),
    strategyUsed: strategyUsed || "none",
    bytesIn: bytes.length,
    bytesOut: outputs.reduce((a, b) => a + b.blob.size, 0),
    warnings,
  };
}
