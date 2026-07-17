
# Data Recovery — plan

A new tool section that accepts a broken file, tries to salvage everything readable, and outputs a fresh clean file. Client-side first for privacy and speed, with an optional "Deep repair (AI)" toggle that calls an edge function for tricky cases.

## User flow

1. Open **Data Recovery** from Home (new card) or `/data-recovery`.
2. Drop a corrupt file (PDF, DOCX/DOC, XLSX/XLS/CSV, or JPG/PNG). Auto-detect type by extension + magic bytes.
3. UI shows detected type, file size, and a **Deep repair (AI)** toggle (off by default).
4. Click **Recover** → progress log streams each recovery step ("Scanning xref", "Rebuilding sheet 2", "Re-encoding pixel data"…).
5. On success: preview of salvaged content (text preview / sheet table / image) + download of the rebuilt file (`myfile.recovered.pdf`, `.docx`, `.xlsx`, `.png`) and a `.txt` fallback with raw extracted text.
6. `PostProcessAdCard` under the result, matching other tools.

## Recovery strategies (salvage + rebuild)

Each type runs a chain of attempts; first that yields usable output wins. All strategies produce a **new file**, never in-place patching.

### PDF
- Attempt 1: `pdf-lib` load with `ignoreEncryption + throwOnInvalidObject:false`, re-serialize.
- Attempt 2: `pdfjs-dist` page-by-page render → embed pages as JPEG into a new `pdf-lib` document (reuses existing `compressPdf` rasterization path in `src/lib/pdf-utils.ts`).
- Attempt 3: raw text sweep — scan bytes for `stream…endstream` and text operators, extract readable strings → build a text-only PDF via `pdf-lib`.
- Always also emit `.txt` with all extracted text.

### DOCX / DOC
- Attempt 1: `mammoth.extractRawText` on the uploaded buffer.
- Attempt 2: unzip with `jszip`, read `word/document.xml` manually, strip tags → text.
- Attempt 3 (`.doc` legacy or unreadable zip): byte-level printable-ASCII/UTF-16 sweep.
- Rebuild: write a clean `.docx` using the `docx` npm package (paragraphs from salvaged text, preserving blank-line breaks).

### XLSX / XLS / CSV
- Attempt 1: `xlsx` (SheetJS) `read` with `{ cellStyles:false, cellFormula:false, WTF:true }` — SheetJS already recovers many malformed workbooks.
- Attempt 2: for xlsx, unzip and re-read each `xl/worksheets/sheet*.xml` individually, skipping ones that throw; merge surviving sheets.
- Attempt 3: CSV fallback — regex-scan bytes for delimited rows.
- Rebuild: `XLSX.write` a fresh `.xlsx` from salvaged sheets + a CSV per sheet.

### JPG / PNG
- Attempt 1: decode with `createImageBitmap`, re-encode via canvas to a clean PNG/JPEG.
- Attempt 2: on decode failure, search for a valid SOI/IHDR marker and re-parse from that offset; retry decode on the truncated buffer.
- Attempt 3: partial-decode — if the browser renders a partial image, capture whatever pixels arrived.

## Deep repair (AI, optional)

When toggled on and local strategies produced only fragments (or user requests it):

- New edge function `recover-file` (Deno / Supabase) receives the salvaged raw text + file type.
- Uses the existing Groq → Gemini fallback pattern already used by `rewrite-text` (no new secrets, no Lovable AI credits unless the user has none of their own):
  - System prompt: "Reconstruct the most likely original document from these salvaged fragments. Do not invent facts; mark uncertain spans with […]."
- Response is merged back into the rebuilt file (paragraphs for DOCX, cell values for XLSX, text stream for PDF).
- Client keeps a "local only" copy alongside the AI version so the user can compare.

Standard edge-function rules apply: CORS via `npm:@supabase/supabase-js@2/cors`, zod validation on body, 25 MB guard, graceful 402/429 messages.

## Files to add / change

New:
- `src/pages/DataRecovery.tsx` — page, dropzone, options, progress log, results, downloads.
- `src/lib/recovery/detect.ts` — magic-byte + extension detection.
- `src/lib/recovery/pdf.ts` — PDF chain.
- `src/lib/recovery/docx.ts` — DOCX/DOC chain.
- `src/lib/recovery/spreadsheet.ts` — XLSX/XLS/CSV chain.
- `src/lib/recovery/image.ts` — image chain.
- `src/lib/recovery/types.ts` — shared `RecoveryResult`, `RecoveryStep` types.
- `supabase/functions/recover-file/index.ts` — optional AI deep-repair.

Changed:
- `src/App.tsx` — add `/data-recovery` route.
- `src/pages/Home.tsx` — new tool card ("Data Recovery — bring back corrupt files").

Reused (no changes): `pdf-lib`, `pdfjs-dist`, `mammoth`, `xlsx`, `jszip`, `docx`, `Dropzone`, `PDFToolLayout`, `ProcessingProgress`, `PostProcessAdCard`, `downloadBlob` from `pdf-utils.ts`.

## Non-goals

- No encrypted-PDF password cracking.
- No `.pptx` / `.key` / video container recovery in this pass (video already has its own tools).
- No server-side storage — files stay in memory; edge function only sees the salvaged text, never the raw upload.
