import * as XLSX from "xlsx";
import JSZip from "jszip";
import type { ProgressFn, RecoveryResult, RecoveryStep } from "./types";
import { baseName } from "./detect";

function mk(id: string, label: string): RecoveryStep {
  return { id, label, status: "pending" };
}

function parseCsvBytes(bytes: Uint8Array): string[][] {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const rows: string[][] = [];
  for (const line of lines) {
    // Detect delimiter per line
    const commas = (line.match(/,/g) || []).length;
    const semis = (line.match(/;/g) || []).length;
    const tabs = (line.match(/\t/g) || []).length;
    const delim = tabs > commas && tabs > semis ? "\t" : semis > commas ? ";" : ",";
    // Simple CSV parse (handles quoted fields)
    const cells: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else {
        if (c === '"') q = true;
        else if (c === delim) { cells.push(cur); cur = ""; }
        else cur += c;
      }
    }
    cells.push(cur);
    rows.push(cells);
  }
  return rows;
}

export async function recoverSpreadsheet(
  file: File,
  onStep: ProgressFn,
  isCsv = false,
): Promise<RecoveryResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const base = baseName(file.name);
  const outputs: RecoveryResult["outputs"] = [];
  const warnings: string[] = [];
  let strategyUsed = "";
  let sheets: { name: string; rows: string[][] }[] = [];

  const steps: RecoveryStep[] = isCsv
    ? [mk("s1", "Parse CSV rows"), mk("s3", "Rebuild clean .xlsx & .csv")]
    : [
        mk("s1", "SheetJS recover-mode parse"),
        mk("s2", "Unzip and re-read each sheet XML"),
        mk("s3", "CSV byte-level fallback"),
        mk("s4", "Rebuild clean .xlsx & CSVs"),
      ];
  const push = (s: RecoveryStep) => onStep(s);

  if (isCsv) {
    steps[0].status = "active"; push(steps[0]);
    const rows = parseCsvBytes(bytes);
    if (rows.length) {
      sheets = [{ name: "Sheet1", rows }];
      strategyUsed = "csv-parse";
      steps[0].status = "done"; steps[0].detail = `${rows.length} rows`; push(steps[0]);
    } else {
      steps[0].status = "failed"; push(steps[0]);
    }
  } else {
    // Attempt 1: SheetJS WTF mode
    steps[0].status = "active"; push(steps[0]);
    try {
      const wb = XLSX.read(bytes, { type: "array", cellStyles: false, cellFormula: false, WTF: false });
      for (const name of wb.SheetNames) {
        const sh = wb.Sheets[name];
        const rows = XLSX.utils.sheet_to_json<string[]>(sh, { header: 1, raw: false, defval: "" });
        sheets.push({ name, rows: rows.map((r) => (r as unknown as string[]).map((c) => String(c ?? ""))) });
      }
      if (sheets.length) {
        strategyUsed = "sheetjs";
        steps[0].status = "done"; steps[0].detail = `${sheets.length} sheets`; push(steps[0]);
      } else {
        steps[0].status = "failed"; push(steps[0]);
      }
    } catch (e) {
      steps[0].status = "failed"; steps[0].detail = (e as Error).message; push(steps[0]);
    }

    // Attempt 2: unzip and read each sheet
    if (!sheets.length) {
      steps[1].status = "active"; push(steps[1]);
      try {
        const zip = await JSZip.loadAsync(bytes);
        const sheetFiles = Object.keys(zip.files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));
        for (const path of sheetFiles) {
          try {
            const xml = await zip.file(path)!.async("string");
            const rows: string[][] = [];
            const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g;
            const cellRe = /<c[^>]*>([\s\S]*?)<\/c>/g;
            const valRe = /<v>([\s\S]*?)<\/v>/;
            const tRe = /<t[^>]*>([\s\S]*?)<\/t>/;
            let rm;
            while ((rm = rowRe.exec(xml))) {
              const cells: string[] = [];
              let cm;
              const rowXml = rm[1];
              while ((cm = cellRe.exec(rowXml))) {
                const inner = cm[1];
                const vm = valRe.exec(inner) || tRe.exec(inner);
                cells.push(vm ? vm[1] : "");
              }
              rows.push(cells);
            }
            if (rows.length) sheets.push({ name: path.replace("xl/worksheets/", "").replace(".xml", ""), rows });
          } catch {
            warnings.push(`Could not parse ${path}.`);
          }
        }
        if (sheets.length) {
          strategyUsed = "xml-scan";
          steps[1].status = "done"; steps[1].detail = `${sheets.length} sheets`; push(steps[1]);
        } else {
          steps[1].status = "failed"; push(steps[1]);
        }
      } catch (e) {
        steps[1].status = "failed"; steps[1].detail = (e as Error).message; push(steps[1]);
      }
    } else {
      steps[1].status = "skipped"; push(steps[1]);
    }

    // Attempt 3: CSV byte-level
    if (!sheets.length) {
      steps[2].status = "active"; push(steps[2]);
      const rows = parseCsvBytes(bytes);
      if (rows.length > 1) {
        sheets = [{ name: "Sheet1", rows }];
        strategyUsed = "csv-fallback";
        steps[2].status = "done"; steps[2].detail = `${rows.length} rows`; push(steps[2]);
      } else {
        steps[2].status = "failed"; push(steps[2]);
      }
    } else {
      steps[2].status = "skipped"; push(steps[2]);
    }
  }

  // Rebuild
  const rebuildIdx = isCsv ? 1 : 3;
  steps[rebuildIdx].status = "active"; push(steps[rebuildIdx]);
  if (sheets.length) {
    try {
      const wb = XLSX.utils.book_new();
      for (const s of sheets) {
        const ws = XLSX.utils.aoa_to_sheet(s.rows);
        XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
      }
      const xlsxBytes = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      outputs.push({
        filename: `${base}.recovered.xlsx`,
        blob: new Blob([xlsxBytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      // Also emit CSVs for each sheet
      for (const s of sheets) {
        const csv = s.rows
          .map((r) =>
            r
              .map((c) => {
                const v = String(c ?? "");
                return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
              })
              .join(","),
          )
          .join("\n");
        outputs.push({
          filename: `${base}.${s.name}.csv`,
          blob: new Blob([csv], { type: "text/csv" }),
          mime: "text/csv",
        });
      }
      steps[rebuildIdx].status = "done"; push(steps[rebuildIdx]);
    } catch (e) {
      steps[rebuildIdx].status = "failed"; steps[rebuildIdx].detail = (e as Error).message; push(steps[rebuildIdx]);
    }
  } else {
    steps[rebuildIdx].status = "skipped"; push(steps[rebuildIdx]);
  }

  return {
    kind: isCsv ? "csv" : "xlsx",
    steps,
    outputs,
    tablePreview: sheets.map((s) => ({ sheet: s.name, rows: s.rows.slice(0, 20) })),
    strategyUsed: strategyUsed || "none",
    bytesIn: bytes.length,
    bytesOut: outputs.reduce((a, b) => a + b.blob.size, 0),
    warnings,
  };
}
