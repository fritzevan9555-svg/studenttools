import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Download, LifeBuoy, Loader2, Sparkles, CheckCircle2, AlertCircle, Circle, XCircle, Upload, Save, Share2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";
import { formatBytes, sanitizeDownloadName } from "@/lib/pdf-utils";
import { detectKind } from "@/lib/recovery/detect";
import { recoverPdf } from "@/lib/recovery/pdf";
import { recoverDocx } from "@/lib/recovery/docx";
import { recoverSpreadsheet } from "@/lib/recovery/spreadsheet";
import { recoverImage } from "@/lib/recovery/image";
import type { RecoveryFileKind, RecoveryResult, RecoveryStep } from "@/lib/recovery/types";
import { loadRecoveryDownloadBundle, openRecoverySavePage, type RecoveryDownloadItem } from "@/lib/recovery/download-store";
import { supabase } from "@/integrations/supabase/client";

const KIND_LABEL: Record<RecoveryFileKind, string> = {
  pdf: "PDF document",
  docx: "Word document",
  xlsx: "Excel spreadsheet",
  csv: "CSV data",
  image: "Image",
  unknown: "Unknown format",
};

const StatusIcon = ({ status }: { status: RecoveryStep["status"] }) => {
  if (status === "done") return <CheckCircle2 className="w-4 h-4 text-emerald-500" />;
  if (status === "active") return <Loader2 className="w-4 h-4 animate-spin text-[hsl(var(--accent))]" />;
  if (status === "failed") return <XCircle className="w-4 h-4 text-destructive" />;
  if (status === "skipped") return <Circle className="w-4 h-4 text-muted-foreground/40" />;
  return <Circle className="w-4 h-4 text-muted-foreground/60" />;
};

const shareFile = async (blob: Blob, filename: string) => {
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };

  if (!nav.share || !nav.canShare || typeof File === "undefined") return false;

  const fileToShare = new File([blob], filename, { type: blob.type || "application/octet-stream" });
  if (!nav.canShare({ files: [fileToShare] })) return false;
  await nav.share({ files: [fileToShare], title: filename });
  return true;
};

const RecoveryDownloadButton = ({
  blob,
  filename,
  label,
}: {
  blob: Blob;
  filename: string;
  label?: string;
}) => {
  const safeName = sanitizeDownloadName(filename);
  const [busy, setBusy] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState<string>("");

  const handleSave = async () => {
    setBusy(true);
    try {
      if (navigator.maxTouchPoints > 0 && await shareFile(blob, safeName)) {
        toast.success(`Ready to save ${safeName}.`);
        return;
      }

      const { url, popupOpened } = await openRecoverySavePage([{ blob, filename: safeName }]);
      setFallbackUrl(url);
      toast.success(popupOpened ? "Save tab opened." : "Tap Open save page to finish saving.");
    } catch (e) {
      toast.error("Could not prepare download: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="sm" onClick={handleSave} disabled={busy}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        {label ?? safeName}
      </Button>
      {fallbackUrl && (
        <Button variant="outline" size="sm" asChild>
          <a href={fallbackUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="w-4 h-4" /> Open save page
          </a>
        </Button>
      )}
    </div>
  );
};

const RecoverySavePage = ({ bundleId }: { bundleId: string }) => {
  const [items, setItems] = useState<RecoveryDownloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [urls, setUrls] = useState<{ filename: string; url: string; blob: Blob }[]>([]);

  useEffect(() => {
    document.title = "Save recovered file — StudentTools";
    let alive = true;
    loadRecoveryDownloadBundle(bundleId)
      .then((loaded) => {
        if (!alive) return;
        setItems(loaded);
      })
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [bundleId]);

  useEffect(() => {
    const next = items.map((item) => ({
      filename: sanitizeDownloadName(item.filename),
      blob: item.blob,
      url: URL.createObjectURL(item.blob),
    }));
    setUrls(next);
    return () => next.forEach((item) => URL.revokeObjectURL(item.url));
  }, [items]);

  const handleShare = async (item: { blob: Blob; filename: string }) => {
    try {
      if (await shareFile(item.blob, item.filename)) toast.success("Save/share sheet opened.");
      else toast.error("Sharing is not supported on this browser. Use Download instead.");
    } catch (e) {
      toast.error("Share failed: " + (e as Error).message);
    }
  };

  return (
    <div className="min-h-screen relative overflow-x-clip">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="aurora" />
        <div className="grid-pattern absolute inset-0 opacity-60" />
        <div className="noise" />
      </div>
      <main className="container max-w-2xl py-12 space-y-6">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/data-recovery"><ArrowLeft className="w-4 h-4" /> Data Recovery</Link>
        </Button>
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0" style={{ background: "var(--gradient-gold)" }}>
            <Download className="w-6 h-6 text-[hsl(220_22%_8%)]" />
          </div>
          <div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">Save recovered file</h1>
            <p className="text-muted-foreground mt-1">Use the buttons below from this full page to save the recovered output.</p>
          </div>
        </div>

        <div className="glass rounded-2xl p-5 space-y-4">
          {loading && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Preparing recovered file…
            </div>
          )}
          {error && (
            <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive/90">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" /> {error}
            </div>
          )}
          {!loading && !error && urls.map((item) => (
            <div key={item.filename} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-border p-4">
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{item.filename}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{formatBytes(item.blob.size)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" asChild>
                  <a href={item.url} download={item.filename}>
                    <Download className="w-4 h-4" /> Download
                  </a>
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleShare(item)}>
                  <Share2 className="w-4 h-4" /> Share / Save
                </Button>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
};

const DataRecovery = () => {
  const [searchParams] = useSearchParams();
  const recoverySaveId = searchParams.get("recoverySave");

  if (recoverySaveId) return <RecoverySavePage bundleId={recoverySaveId} />;
  return <DataRecoveryTool />;
};

const DataRecoveryTool = () => {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<RecoveryFileKind>("unknown");
  const [deepRepair, setDeepRepair] = useState(false);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<RecoveryStep[]>([]);
  const [result, setResult] = useState<RecoveryResult | null>(null);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiRunning, setAiRunning] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    document.title = "Data Recovery — StudentTools";
    const meta = document.querySelector('meta[name="description"]') || document.head.appendChild(
      Object.assign(document.createElement("meta"), { name: "description" }),
    );
    meta.setAttribute(
      "content",
      "Recover text and content from corrupt PDF, Word, Excel, CSV, JPG and PNG files. Runs in your browser.",
    );
  }, []);

  useEffect(() => {
    if (!file) return setKind("unknown");
    (async () => setKind(await detectKind(file)))();
  }, [file]);

  const totalSteps = steps.length;
  const doneSteps = steps.filter((s) => s.status === "done" || s.status === "skipped" || s.status === "failed").length;
  const pct = totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0;

  const canRun = useMemo(() => !!file && kind !== "unknown" && !running, [file, kind, running]);

  const onFiles = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > 100 * 1024 * 1024) {
      toast.error("File is too large (max 100 MB).");
      return;
    }
    setFile(f);
    setResult(null);
    setAiText(null);
    setSteps([]);
  };

  const runRecovery = async () => {
    if (!file) return;
    setRunning(true);
    setResult(null);
    setAiText(null);
    setSteps([]);
    cancelRef.current = false;

    const local: RecoveryStep[] = [];
    const onStep = (s: RecoveryStep) => {
      const idx = local.findIndex((x) => x.id === s.id);
      if (idx === -1) local.push({ ...s });
      else local[idx] = { ...s };
      setSteps([...local]);
    };

    try {
      let res: RecoveryResult;
      if (kind === "pdf") res = await recoverPdf(file, onStep);
      else if (kind === "docx") res = await recoverDocx(file, onStep);
      else if (kind === "xlsx") res = await recoverSpreadsheet(file, onStep, false);
      else if (kind === "csv") res = await recoverSpreadsheet(file, onStep, true);
      else if (kind === "image") res = await recoverImage(file, onStep);
      else throw new Error("Unsupported file type.");

      setResult(res);
      if (res.outputs.length === 0) {
        toast.warning("Recovery finished but no output could be built. Try Deep repair.");
      } else {
        toast.success(`Recovered via ${res.strategyUsed}.`);
      }

      if (deepRepair && res.textPreview) {
        await runDeepRepair(res.textPreview, res.kind);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const runDeepRepair = async (fragments: string, k: RecoveryFileKind) => {
    setAiRunning(true);
    try {
      const { data, error } = await supabase.functions.invoke("recover-file", {
        body: { fragments: fragments.slice(0, 40000), kind: k },
      });
      if (error) throw error;
      if (data?.reconstructed) {
        setAiText(data.reconstructed);
        toast.success("AI deep repair complete.");
      } else if (data?.error) {
        toast.error(String(data.error));
      }
    } catch (e) {
      toast.error("Deep repair failed: " + (e as Error).message);
    } finally {
      setAiRunning(false);
    }
  };

  const reset = () => {
    setFile(null);
    setResult(null);
    setAiText(null);
    setSteps([]);
  };

  return (
    <div className="min-h-screen relative overflow-x-clip">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="aurora" />
        <div className="grid-pattern absolute inset-0 opacity-60" />
        <div className="noise" />
      </div>

      <main className="container max-w-4xl py-12 space-y-8">
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link to="/"><ArrowLeft className="w-4 h-4" /> All tools</Link>
          </Button>
          {file && (
            <Button variant="ghost" size="sm" onClick={reset}>Start over</Button>
          )}
        </div>

        <div className="flex items-start gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
            style={{ background: "var(--gradient-gold)" }}
          >
            <LifeBuoy className="w-6 h-6 text-[hsl(220_22%_8%)]" />
          </div>
          <div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">Data Recovery</h1>
            <p className="text-muted-foreground mt-1 max-w-2xl">
              Salvage content from corrupt PDF, Word, Excel, CSV, JPG and PNG files. Runs entirely in
              your browser. Optional AI deep repair reconstructs missing spans from what could be
              read.
            </p>
          </div>
        </div>

        {!file ? (
          <RecoveryDropzone onFiles={onFiles} disabled={running} />
        ) : (
          <div className="glass rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <p className="font-medium truncate">{file.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {formatBytes(file.size)} · Detected: <span className="text-foreground">{KIND_LABEL[kind]}</span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch
                  id="deep"
                  checked={deepRepair}
                  onCheckedChange={setDeepRepair}
                  disabled={running}
                />
                <Label htmlFor="deep" className="text-sm cursor-pointer flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                  Deep repair (AI)
                </Label>
              </div>
              <Button onClick={runRecovery} disabled={!canRun}>
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Recover
              </Button>
            </div>
          </div>
        )}

        {kind === "unknown" && file && (
          <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <p className="text-destructive/90">
              This file type isn't supported yet. Supported: PDF, DOCX/DOC, XLSX/XLS, CSV, JPG, PNG.
            </p>
          </div>
        )}

        {steps.length > 0 && (
          <div className="glass rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Recovery progress</span>
              <span className="text-muted-foreground">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full transition-all duration-500"
                style={{ width: `${pct}%`, background: "var(--gradient-gold)" }}
              />
            </div>
            <ul className="space-y-2 mt-2">
              {steps.map((s) => (
                <li key={s.id} className="flex items-start gap-3 text-sm">
                  <StatusIcon status={s.status} />
                  <div className="flex-1">
                    <span className={s.status === "failed" ? "text-destructive" : ""}>{s.label}</span>
                    {s.detail && (
                      <span className="text-xs text-muted-foreground ml-2">— {s.detail}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {result && (
          <div className="glass rounded-2xl p-5 space-y-5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              <h2 className="font-semibold">Recovery finished</h2>
              <span className="text-xs text-muted-foreground ml-auto">
                Strategy: {result.strategyUsed} · {formatBytes(result.bytesOut)} rebuilt
              </span>
            </div>

            {result.warnings.length > 0 && (
              <div className="text-xs text-amber-500/90 space-y-1">
                {result.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            {result.imagePreview && (
              <img
                src={result.imagePreview}
                alt="Recovered"
                className="max-h-64 rounded-lg border border-border object-contain bg-black/20"
              />
            )}

            {result.tablePreview && result.tablePreview.length > 0 && (
              <div className="space-y-3">
                {result.tablePreview.map((s) => (
                  <div key={s.sheet}>
                    <p className="text-xs uppercase tracking-widest text-muted-foreground mb-1">{s.sheet}</p>
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="text-xs w-full">
                        <tbody>
                          {s.rows.map((r, ri) => (
                            <tr key={ri} className="border-b border-border/50 last:border-0">
                              {r.slice(0, 8).map((c, ci) => (
                                <td key={ci} className="px-2 py-1 whitespace-nowrap max-w-[16ch] overflow-hidden text-ellipsis">
                                  {c}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {result.textPreview && !result.imagePreview && !result.tablePreview?.length && (
              <div>
                <p className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Preview</p>
                <pre className="text-xs whitespace-pre-wrap bg-background/40 rounded-lg border border-border p-3 max-h-64 overflow-auto">
                  {result.textPreview}
                </pre>
              </div>
            )}

            {result.outputs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {result.outputs.map((o) => (
                  <RecoveryDownloadButton key={o.filename} blob={o.blob} filename={o.filename} />
                ))}
              </div>
            )}

            {!deepRepair && result.textPreview && (
              <div className="pt-2 border-t border-border/60">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={aiRunning}
                  onClick={() => runDeepRepair(result.textPreview!, result.kind)}
                >
                  {aiRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Try AI deep repair
                </Button>
              </div>
            )}

            {aiText && (
              <div>
                <p className="text-xs uppercase tracking-widest text-muted-foreground mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> AI-reconstructed
                </p>
                <pre className="text-xs whitespace-pre-wrap bg-background/40 rounded-lg border border-[hsl(var(--accent)/0.3)] p-3 max-h-64 overflow-auto">
                  {aiText}
                </pre>
                <div className="mt-2">
                  <RecoveryDownloadButton
                    blob={new Blob([aiText], { type: "text/plain" })}
                    filename={`${file?.name || "recovered"}.ai.txt`}
                    label="Download AI text"
                  />
                </div>
              </div>
            )}

            <PostProcessAdCard className="mt-3" />
          </div>
        )}
      </main>
    </div>
  );
};

const RecoveryDropzone = ({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) => {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (disabled) return;
        const files = Array.from(e.dataTransfer.files ?? []);
        if (files.length) onFiles(files);
      }}
      onClick={() => !disabled && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      className={`relative w-full rounded-3xl border-2 border-dashed p-10 sm:p-16 cursor-pointer transition-all bg-card/60 backdrop-blur-sm ${drag ? "border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.05)] scale-[1.01]" : "border-border hover:border-[hsl(var(--accent)/0.6)]"} ${disabled ? "opacity-60 pointer-events-none" : ""}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,.bmp,.gif,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,image/*"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
      <div className="flex flex-col items-center text-center gap-4">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center" style={{ background: "var(--gradient-gold)" }}>
          <Upload className="w-8 h-8 text-[hsl(220_22%_8%)]" />
        </div>
        <div>
          <h3 className="text-xl font-semibold">Drop a corrupt file</h3>
          <p className="text-muted-foreground mt-1 text-sm">
            or <span className="text-[hsl(var(--accent))] font-medium">click to browse</span> · PDF, DOCX, XLSX, CSV, JPG, PNG · up to 100 MB
          </p>
        </div>
      </div>
    </div>
  );
};

export default DataRecovery;
