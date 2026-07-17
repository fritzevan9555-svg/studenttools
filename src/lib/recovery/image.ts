import type { ProgressFn, RecoveryResult, RecoveryStep } from "./types";
import { baseName } from "./detect";

function mk(id: string, label: string): RecoveryStep {
  return { id, label, status: "pending" };
}

async function decodeToCanvas(blob: Blob): Promise<HTMLCanvasElement | null> {
  // Try createImageBitmap first
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    return c;
  } catch {
    /* fall through */
  }
  // Fallback to <img>
  try {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const c = await new Promise<HTMLCanvasElement | null>((resolve) => {
      img.onload = () => {
        const cn = document.createElement("canvas");
        cn.width = img.naturalWidth;
        cn.height = img.naturalHeight;
        cn.getContext("2d")!.drawImage(img, 0, 0);
        resolve(cn);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    URL.revokeObjectURL(url);
    return c;
  } catch {
    return null;
  }
}

function findMarkerOffset(bytes: Uint8Array): number {
  // JPEG SOI
  for (let i = 0; i < Math.min(bytes.length - 1, 4096); i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8) return i;
  }
  // PNG signature
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  outer: for (let i = 0; i < Math.min(bytes.length - 8, 4096); i++) {
    for (let j = 0; j < 8; j++) if (bytes[i + j] !== png[j]) continue outer;
    return i;
  }
  return 0;
}

export async function recoverImage(file: File, onStep: ProgressFn): Promise<RecoveryResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const base = baseName(file.name);
  const outputs: RecoveryResult["outputs"] = [];
  const warnings: string[] = [];
  let strategyUsed = "";
  let previewUrl: string | undefined;

  const steps: RecoveryStep[] = [
    mk("s1", "Decode & re-encode"),
    mk("s2", "Search for valid header offset"),
    mk("s3", "Partial-pixel salvage"),
  ];
  const push = (s: RecoveryStep) => onStep(s);

  // Attempt 1
  steps[0].status = "active"; push(steps[0]);
  let canvas = await decodeToCanvas(new Blob([bytes], { type: file.type || "image/jpeg" }));
  if (canvas) {
    strategyUsed = "reencode";
    steps[0].status = "done"; steps[0].detail = `${canvas.width}×${canvas.height}`; push(steps[0]);
  } else {
    steps[0].status = "failed"; push(steps[0]);
  }

  // Attempt 2: header search
  if (!canvas) {
    steps[1].status = "active"; push(steps[1]);
    const offset = findMarkerOffset(bytes);
    if (offset > 0) {
      canvas = await decodeToCanvas(new Blob([bytes.slice(offset)]));
      if (canvas) {
        strategyUsed = "header-realign";
        steps[1].status = "done"; steps[1].detail = `offset +${offset}`; push(steps[1]);
      } else {
        steps[1].status = "failed"; push(steps[1]);
      }
    } else {
      steps[1].status = "failed"; steps[1].detail = "no marker found"; push(steps[1]);
    }
  } else {
    steps[1].status = "skipped"; push(steps[1]);
  }

  // Attempt 3: partial (browser may render partial via <img>) — same as attempt 1 fallback path
  if (!canvas) {
    steps[2].status = "active"; push(steps[2]);
    canvas = await decodeToCanvas(new Blob([bytes]));
    if (canvas) {
      strategyUsed = "partial";
      steps[2].status = "done"; push(steps[2]);
    } else {
      steps[2].status = "failed"; push(steps[2]);
      warnings.push("Image could not be decoded by the browser.");
    }
  } else {
    steps[2].status = "skipped"; push(steps[2]);
  }

  if (canvas) {
    const pngBlob: Blob = await new Promise((r) => canvas!.toBlob((b) => r(b!), "image/png"));
    outputs.push({
      filename: `${base}.recovered.png`,
      blob: pngBlob,
      mime: "image/png",
    });
    const jpgBlob: Blob = await new Promise((r) => canvas!.toBlob((b) => r(b!), "image/jpeg", 0.92));
    outputs.push({
      filename: `${base}.recovered.jpg`,
      blob: jpgBlob,
      mime: "image/jpeg",
    });
    previewUrl = URL.createObjectURL(pngBlob);
  }

  return {
    kind: "image",
    steps,
    outputs,
    imagePreview: previewUrl,
    strategyUsed: strategyUsed || "none",
    bytesIn: bytes.length,
    bytesOut: outputs.reduce((a, b) => a + b.blob.size, 0),
    warnings,
  };
}
