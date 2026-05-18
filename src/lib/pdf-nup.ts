import {
  PDFDocument,
  degrees,
  rgb,
  StandardFonts,
  pushGraphicsState,
  popGraphicsState,
  rectangle,
  clip,
  endPath,
} from "pdf-lib";
import { readPdfBytes } from "@/lib/pdf-utils";

export type PaperSize = "auto" | "A4" | "Letter" | "Legal" | "A3" | "A5" | "custom";
export type Orientation = "auto" | "portrait" | "landscape";
export type PageOrder = "lrtb" | "tblr" | "rltb" | "btlr";
export type Fitting = "fit" | "fill" | "stretch";
export type Unit = "mm" | "in" | "pt";

export const PAPER_SIZES: Record<Exclude<PaperSize, "auto" | "custom">, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  Legal: [612, 1008],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
};

export function toPoints(value: number, unit: Unit): number {
  if (unit === "pt") return value;
  if (unit === "in") return value * 72;
  return (value / 25.4) * 72; // mm
}

export const PRESET_LAYOUTS: { pages: number; rows: number; cols: number; label: string }[] = [
  { pages: 2, rows: 1, cols: 2, label: "2 per sheet" },
  { pages: 4, rows: 2, cols: 2, label: "4 per sheet" },
  { pages: 6, rows: 2, cols: 3, label: "6 per sheet" },
  { pages: 8, rows: 2, cols: 4, label: "8 per sheet" },
  { pages: 9, rows: 3, cols: 3, label: "9 per sheet" },
  { pages: 12, rows: 3, cols: 4, label: "12 per sheet" },
  { pages: 16, rows: 4, cols: 4, label: "16 per sheet" },
];

export interface NUpOptions {
  file: File;
  selectedPages: number[]; // 1-indexed
  rows: number;
  cols: number;
  pageOrder: PageOrder;
  paperSize: PaperSize;
  customPaper?: { width: number; height: number; unit: Unit };
  orientation: Orientation;
  margin: number; // pt
  gap: number; // pt
  fitting: Fitting;
  autoRotate: boolean;
  showBorders: boolean;
  showPageNumbers: boolean;
  onProgress?: (pct: number) => void;
}

function resolveSheetSize(
  opts: NUpOptions,
  firstPageSize: [number, number]
): [number, number] {
  let base: [number, number];
  if (opts.paperSize === "auto") base = firstPageSize;
  else if (opts.paperSize === "custom" && opts.customPaper) {
    base = [
      toPoints(opts.customPaper.width, opts.customPaper.unit),
      toPoints(opts.customPaper.height, opts.customPaper.unit),
    ];
  } else if (opts.paperSize !== "auto" && opts.paperSize !== "custom") {
    base = PAPER_SIZES[opts.paperSize];
  } else {
    base = firstPageSize;
  }

  const [w, h] = base;
  let portrait = w <= h;
  if (opts.orientation === "portrait") portrait = true;
  else if (opts.orientation === "landscape") portrait = false;
  else {
    // auto: landscape when grid is wider than tall
    if (opts.cols > opts.rows) portrait = false;
    else if (opts.rows > opts.cols) portrait = true;
  }
  const sw = portrait ? Math.min(w, h) : Math.max(w, h);
  const sh = portrait ? Math.max(w, h) : Math.min(w, h);
  return [sw, sh];
}

function cellIndexFor(
  order: PageOrder,
  slot: number,
  rows: number,
  cols: number
): { row: number; col: number } {
  // returns 0-indexed row/col in grid (row 0 = top)
  switch (order) {
    case "lrtb": {
      const row = Math.floor(slot / cols);
      const col = slot % cols;
      return { row, col };
    }
    case "tblr": {
      const col = Math.floor(slot / rows);
      const row = slot % rows;
      return { row, col };
    }
    case "rltb": {
      const row = Math.floor(slot / cols);
      const col = cols - 1 - (slot % cols);
      return { row, col };
    }
    case "btlr": {
      const col = Math.floor(slot / rows);
      const row = rows - 1 - (slot % rows);
      return { row, col };
    }
  }
}

export interface NUpResult {
  blob: Blob;
  sheetCount: number;
  pagesPerSheet: number;
  selectedCount: number;
}

export async function createNUpPdf(opts: NUpOptions): Promise<NUpResult> {
  const {
    file,
    selectedPages,
    rows,
    cols,
    pageOrder,
    margin,
    gap,
    fitting,
    autoRotate,
    showBorders,
    showPageNumbers,
    onProgress,
  } = opts;

  if (rows < 1 || cols < 1) throw new Error("Layout must have at least 1 row and 1 column.");
  if (!selectedPages.length) throw new Error("No pages selected.");

  const pagesPerSheet = rows * cols;
  const bytes = await readPdfBytes(file);

  let srcDoc: PDFDocument;
  try {
    srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    throw new Error(
      "This file could not be processed. It may be encrypted, corrupted, or unsupported."
    );
  }

  const out = await PDFDocument.create();
  const font = showPageNumbers ? await out.embedFont(StandardFonts.Helvetica) : null;

  const indices = selectedPages.map((p) => p - 1);
  // Validate all selected pages exist
  const total = srcDoc.getPageCount();
  for (const i of indices) {
    if (i < 0 || i >= total) throw new Error(`Selected page ${i + 1} does not exist.`);
  }

  const firstPage = srcDoc.getPage(indices[0]);
  const firstSize: [number, number] = [firstPage.getWidth(), firstPage.getHeight()];
  const [sheetW, sheetH] = resolveSheetSize(opts, firstSize);

  const innerW = sheetW - margin * 2 - gap * (cols - 1);
  const innerH = sheetH - margin * 2 - gap * (rows - 1);
  if (innerW <= 0 || innerH <= 0) {
    throw new Error(
      "This layout is too dense for the selected paper size. Try fewer pages per sheet or larger paper."
    );
  }
  const cellW = innerW / cols;
  const cellH = innerH / rows;

  // Embed all selected source pages at once for vector preservation
  const embedded = await out.embedPdf(srcDoc, indices);

  const sheetCount = Math.ceil(indices.length / pagesPerSheet);

  for (let s = 0; s < sheetCount; s++) {
    const page = out.addPage([sheetW, sheetH]);

    for (let slot = 0; slot < pagesPerSheet; slot++) {
      const srcIdx = s * pagesPerSheet + slot;
      if (srcIdx >= embedded.length) break;
      const emb = embedded[srcIdx];
      const sourcePageNum = selectedPages[srcIdx];

      const { row, col } = cellIndexFor(pageOrder, slot, rows, cols);
      // Convert top-down row to PDF bottom-up y
      const cellX = margin + col * (cellW + gap);
      const cellY = sheetH - margin - (row + 1) * cellH - row * gap;

      // Original page dims
      const pw = emb.width;
      const ph = emb.height;

      // Decide rotation (0 or 90 CCW) for best fit
      let rotate = 0;
      const aspectCell = cellW / cellH;
      const aspectPage = pw / ph;
      if (autoRotate && fitting !== "stretch") {
        // If rotating swaps which dimension is the limiting one and gives larger min-scale, rotate
        const fitNoRotate = Math.min(cellW / pw, cellH / ph);
        const fitRotate = Math.min(cellW / ph, cellH / pw);
        if ((aspectCell > 1) !== (aspectPage > 1) && fitRotate > fitNoRotate + 1e-6) {
          rotate = 90;
        }
      }

      const effW = rotate === 90 ? ph : pw;
      const effH = rotate === 90 ? pw : ph;

      let drawnW: number, drawnH: number;
      if (fitting === "stretch") {
        drawnW = cellW;
        drawnH = cellH;
      } else if (fitting === "fill") {
        const scale = Math.max(cellW / effW, cellH / effH);
        drawnW = effW * scale;
        drawnH = effH * scale;
      } else {
        const scale = Math.min(cellW / effW, cellH / effH);
        drawnW = effW * scale;
        drawnH = effH * scale;
      }

      // Center within cell
      const offsetX = cellX + (cellW - drawnW) / 2;
      const offsetY = cellY + (cellH - drawnH) / 2;

      // For "fill" mode we clip to the cell so overflow doesn't bleed into neighbors.
      const needsClip = fitting === "fill";
      if (needsClip) {
        page.pushOperators(
          pushGraphicsState(),
          rectangle(cellX, cellY, cellW, cellH),
          clip(),
          endPath()
        );
      }

      if (rotate === 90) {
        // pdf-lib drawPage with rotate: counter-clockwise about (x,y)
        // For 90° CCW with width=drawnH, height=drawnW (original orientation pre-rotate),
        // bounding box after rotation = [x - drawnW, x] x [y, y + drawnH]
        // We want bbox = [offsetX, offsetX+drawnW] x [offsetY, offsetY+drawnH]
        // So x = offsetX + drawnW, y = offsetY.
        page.drawPage(emb, {
          x: offsetX + drawnW,
          y: offsetY,
          width: drawnH,
          height: drawnW,
          rotate: degrees(90),
        });
      } else {
        page.drawPage(emb, {
          x: offsetX,
          y: offsetY,
          width: drawnW,
          height: drawnH,
        });
      }

      if (needsClip) {
        page.pushOperators(popGraphicsState());
      }

      if (showBorders) {
        // Draw border around the actual drawn page area (clipped to cell for fill mode)
        const bx = needsClip ? cellX : offsetX;
        const by = needsClip ? cellY : offsetY;
        const bw = needsClip ? cellW : drawnW;
        const bh = needsClip ? cellH : drawnH;
        page.drawRectangle({
          x: bx,
          y: by,
          width: bw,
          height: bh,
          borderColor: rgb(0.6, 0.6, 0.6),
          borderWidth: 0.5,
        });
      }

      if (showPageNumbers && font) {
        const label = `Page ${sourcePageNum}`;
        const baseSize = Math.min(10, Math.max(5, cellH * 0.05));
        const textWidth = font.widthOfTextAtSize(label, baseSize);
        if (textWidth <= cellW - 4) {
          page.drawText(label, {
            x: cellX + (cellW - textWidth) / 2,
            y: cellY + 2,
            size: baseSize,
            font,
            color: rgb(0.35, 0.35, 0.35),
          });
        }
      }
    }

    onProgress?.(Math.round(((s + 1) / sheetCount) * 100));
  }

  const data = await out.save();
  return {
    blob: new Blob([data as BlobPart], { type: "application/pdf" }),
    sheetCount,
    pagesPerSheet,
    selectedCount: indices.length,
  };
}
