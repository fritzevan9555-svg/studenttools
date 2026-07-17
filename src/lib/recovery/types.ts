export type RecoveryFileKind = "pdf" | "docx" | "xlsx" | "csv" | "image" | "unknown";

export interface RecoveryStep {
  id: string;
  label: string;
  status: "pending" | "active" | "done" | "failed" | "skipped";
  detail?: string;
}

export interface RecoveryOutput {
  filename: string;
  blob: Blob;
  mime: string;
}

export interface RecoveryResult {
  kind: RecoveryFileKind;
  steps: RecoveryStep[];
  outputs: RecoveryOutput[];
  textPreview?: string;
  imagePreview?: string; // object URL
  tablePreview?: { sheet: string; rows: string[][] }[];
  strategyUsed: string;
  bytesIn: number;
  bytesOut: number;
  warnings: string[];
}

export type ProgressFn = (step: RecoveryStep) => void;
