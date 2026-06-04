import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Upload,
  Sparkles,
  Download,
  RotateCcw,
  Loader2,
  X,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";

type Phase = "idle" | "reading" | "uploading" | "enhancing" | "finalizing" | "done" | "error";

const PHASES: { key: Exclude<Phase, "idle" | "error">; label: string; pct: number }[] = [
  { key: "reading", label: "Reading file", pct: 10 },
  { key: "uploading", label: "Sending to AI", pct: 30 },
  { key: "enhancing", label: "Enhancing image", pct: 75 },
  { key: "finalizing", label: "Finalizing", pct: 95 },
  { key: "done", label: "Complete", pct: 100 },
];

const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

type Scale = 2 | 4;
type Enhancement = "default" | "photo" | "art" | "anime" | "text";

const ENHANCEMENT_OPTIONS: { value: Enhancement; label: string }[] = [
  { value: "default", label: "General" },
  { value: "photo", label: "Photograph (face enhance)" },
  { value: "art", label: "Artwork / Painting" },
  { value: "anime", label: "Anime / Illustration" },
  { value: "text", label: "Text / Documents" },
];

const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Could not read file"));
    r.readAsDataURL(file);
  });

const imageSize = (url: string) =>
  new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = url;
  });

const ImageUpscaler = () => {
  const [file, setFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [originalSize, setOriginalSize] = useState<{ w: number; h: number } | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultSize, setResultSize] = useState<{ w: number; h: number } | null>(null);
  const [scale, setScale] = useState<Scale>(2);
  const [enhancement, setEnhancement] = useState<Enhancement>("default");
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Live elapsed-time ticker while a job is running
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    document.title = "AI Image Upscaler — sharpen and enlarge with AI";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" }),
      );
    meta.setAttribute(
      "content",
      "Upscale and enhance any image 2x or 4x with AI. Recovers detail, sharpens edges, and removes compression artifacts.",
    );
  }, []);

  const acceptFile = useCallback(async (f: File) => {
    if (!ACCEPTED.includes(f.type.toLowerCase())) {
      toast({ title: "Unsupported type", description: f.name, variant: "destructive" });
      return;
    }
    if (f.size > MAX_BYTES) {
      toast({ title: "Too large", description: "Max 8 MB.", variant: "destructive" });
      return;
    }
    const url = URL.createObjectURL(f);
    setFile(f);
    setOriginalUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setResultUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setResultSize(null);
    setError(null);
    try {
      const dim = await imageSize(url);
      setOriginalSize(dim);
    } catch {
      setOriginalSize(null);
    }
  }, []);

  const onFiles = (files: FileList | File[] | null) => {
    if (!files || !files.length) return;
    acceptFile(files[0]);
  };

  const reset = () => {
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setFile(null);
    setOriginalUrl(null);
    setOriginalSize(null);
    setResultUrl(null);
    setResultSize(null);
    setError(null);
    setPhase("idle");
  };

  const upscale = async () => {
    if (!file || !originalUrl || running) return;
    setRunning(true);
    setError(null);
    setPhase("reading");
    setResultUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setResultSize(null);

    try {
      const dataUrl = await fileToDataUrl(file);
      setPhase("uploading");
      const invokePromise = supabase.functions.invoke("upscale-image", {
        body: { image: dataUrl, scale, enhancement },
      });
      // Heuristic phase bump while waiting on the model
      const enhanceTimer = window.setTimeout(() => setPhase("enhancing"), 1200);
      const { data, error: fnErr } = await invokePromise;
      window.clearTimeout(enhanceTimer);
      setPhase("finalizing");

      if (fnErr) throw new Error(fnErr.message || "Upscale failed");
      const out = (data as { image?: string; error?: string })?.image;
      const errMsg = (data as { error?: string })?.error;
      if (errMsg) throw new Error(errMsg);
      if (!out) throw new Error("No image returned");

      setResultUrl(out);
      try {
        const dim = await imageSize(out);
        setResultSize(dim);
      } catch {
        setResultSize(null);
      }
      setPhase("done");
      toast({ title: "Upscaled", description: `Enhanced at ${scale}× successfully.` });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      setError(msg);
      setPhase("error");
      toast({ title: "Failed", description: msg, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  const download = () => {
    if (!resultUrl || !file) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    const base = file.name.replace(/\.[^.]+$/, "");
    a.download = `${base}-${scale}x.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{
          background:
            "radial-gradient(ellipse at center, hsl(var(--primary) / 0.15), transparent 60%)",
        }}
      />

      <header className="container max-w-5xl pt-6 sm:pt-8 pb-4 flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
          AI Upscaler
        </span>
      </header>

      <main className="container max-w-5xl pb-24 relative">
        <section className="text-center space-y-3 pt-8 sm:pt-12 mb-10">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-primary font-medium">
            <Sparkles className="w-3 h-3" /> Powered by Real-ESRGAN
          </span>
          <h1 className="text-3xl sm:text-5xl font-medium tracking-tight">
            Upscale & enhance images with AI
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Recover detail, sharpen edges, remove compression artifacts. Up to 4× larger.
          </p>
        </section>

        {!file && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              onFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "rounded-3xl border-2 border-dashed p-12 sm:p-20 text-center cursor-pointer transition-all bg-card/50",
              dragOver
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50 hover:bg-card",
            )}
          >
            <div
              className="w-16 h-16 mx-auto mb-4 rounded-2xl flex items-center justify-center text-primary-foreground"
              style={{ background: "var(--gradient-primary)" }}
            >
              <Upload className="w-8 h-8" />
            </div>
            <p className="text-lg font-medium">Drop an image, or click to browse</p>
            <p className="text-sm text-muted-foreground mt-1">
              JPEG, PNG, WebP · up to 8 MB
            </p>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED.join(",")}
              className="hidden"
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        )}

        {file && originalUrl && (
          <div className="space-y-6">
            {/* Controls */}
            <div
              className="rounded-2xl border bg-card/70 backdrop-blur p-5 grid sm:grid-cols-3 gap-4 items-end"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <div className="space-y-2">
                <label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Scale
                </label>
                <Select
                  value={String(scale)}
                  onValueChange={(v) => setScale(Number(v) as Scale)}
                  disabled={running}
                >
                  <SelectTrigger className="rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">2× (recommended)</SelectItem>
                    <SelectItem value="4">4× (max detail)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Optimize for
                </label>
                <Select
                  value={enhancement}
                  onValueChange={(v) => setEnhancement(v as Enhancement)}
                  disabled={running}
                >
                  <SelectTrigger className="rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ENHANCEMENT_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex gap-2">
                <Button
                  size="lg"
                  className="flex-1 rounded-xl text-primary-foreground border-0"
                  style={{ background: "var(--gradient-primary)" }}
                  disabled={running}
                  onClick={upscale}
                >
                  {running ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Upscaling…
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 mr-2" /> Upscale {scale}×
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="rounded-xl"
                  onClick={reset}
                  disabled={running}
                  aria-label="Remove"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {error && (isAuthError(error) ? (
              <ReplicateAuthErrorPanel message={error} />
            ) : (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3 text-sm">
                <AlertCircle className="w-4 h-4 mt-0.5 text-destructive shrink-0" />
                <div>
                  <p className="font-medium text-destructive">Upscale failed</p>
                  <p className="text-muted-foreground">{error}</p>
                </div>
              </div>
            ))}

            {/* Preview / comparison */}
            <div
              className="rounded-3xl border bg-card overflow-hidden"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              {!resultUrl ? (
                <div className="relative bg-muted/40">
                  <img
                    src={originalUrl}
                    alt="Original"
                    className="w-full max-h-[560px] object-contain"
                  />
                  {running && (
                    <div className="absolute inset-0 bg-background/70 backdrop-blur-sm flex items-center justify-center p-6">
                      <ProcessingStatus phase={phase} elapsed={elapsed} scale={scale} />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground px-2">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-success" />
                      Done in {elapsed}s — drag the slider to compare
                    </span>
                  </div>
                  <BeforeAfterSlider
                    beforeUrl={originalUrl}
                    afterUrl={resultUrl}
                    beforeLabel="Original"
                    afterLabel={`Upscaled ${scale}×`}
                    aspectRatio={
                      resultSize ? resultSize.w / resultSize.h : 16 / 10
                    }
                  />
                </div>
              )}

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-t text-sm">
                <Stat label="File" value={file.name} mono />
                <Stat
                  label="Original"
                  value={originalSize ? `${originalSize.w}×${originalSize.h}` : "—"}
                />
                <Stat
                  label="Upscaled"
                  value={resultSize ? `${resultSize.w}×${resultSize.h}` : "—"}
                />
                <Stat label="Scale" value={`${scale}×`} />
              </dl>
            </div>

            {resultUrl && (
              <div className="flex flex-col sm:flex-row gap-3">
                <Button
                  size="lg"
                  className="flex-1 rounded-xl text-primary-foreground border-0"
                  style={{ background: "var(--gradient-primary)" }}
                  onClick={download}
                >
                  <Download className="w-4 h-4 mr-2" /> Download upscaled image
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="rounded-xl"
                  onClick={reset}
                >
                  <RotateCcw className="w-4 h-4 mr-2" /> Upscale another
                </Button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

const isAuthError = (msg: string) => {
  const s = msg.toLowerCase();
  return (
    s.includes("unauthenticated") ||
    s.includes("unauthorized") ||
    s.includes("401") ||
    s.includes("invalid authentication") ||
    s.includes("replicate_api_token")
  );
};

const ReplicateAuthErrorPanel = ({ message }: { message: string }) => (
  <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 space-y-4">
    <div className="flex items-start gap-3">
      <div className="w-9 h-9 rounded-xl bg-destructive/10 text-destructive grid place-items-center shrink-0">
        <KeyRound className="w-4 h-4" />
      </div>
      <div className="space-y-1">
        <p className="font-medium text-destructive">Replicate authentication failed</p>
        <p className="text-sm text-muted-foreground">
          The upscaler couldn't sign in to Replicate. This usually means the{" "}
          <code className="font-mono text-xs px-1 py-0.5 rounded bg-muted">REPLICATE_API_TOKEN</code>{" "}
          stored in your project is missing, expired, or invalid.
        </p>
      </div>
    </div>

    <div className="rounded-xl border bg-background/60 p-4 text-sm">
      <p className="font-medium mb-2">How to fix it</p>
      <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground">
        <li>
          Open{" "}
          <a
            href="https://replicate.com/account/api-tokens"
            target="_blank"
            rel="noreferrer"
            className="text-primary underline-offset-2 hover:underline inline-flex items-center gap-1"
          >
            Replicate → API tokens <ExternalLink className="w-3 h-3" />
          </a>{" "}
          and copy a token (starts with <code className="font-mono text-xs">r8_</code>).
        </li>
        <li>Make sure your Replicate account has billing enabled — Real-ESRGAN runs on a paid GPU.</li>
        <li>
          Paste the token into the project secret{" "}
          <code className="font-mono text-xs px-1 py-0.5 rounded bg-muted">REPLICATE_API_TOKEN</code>{" "}
          (Backend → Secrets), then retry.
        </li>
      </ol>
    </div>

    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none hover:text-foreground">
        Technical details
      </summary>
      <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11px] bg-muted/50 rounded-lg p-3">
{message}
      </pre>
    </details>
  </div>
);


const Stat = ({ label, value, mono }: { label: string; value: string; mono?: boolean }) => (
  <div className="rounded-xl bg-muted/40 px-3 py-2 min-w-0">
    <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
    <dd
      className={cn("font-medium truncate", mono && "font-mono text-xs")}
      title={value}
    >
      {value}
    </dd>
  </div>
);

const ProcessingStatus = ({
  phase,
  elapsed,
  scale,
}: {
  phase: Phase;
  elapsed: number;
  scale: number;
}) => {
  const activeIdx = PHASES.findIndex((p) => p.key === phase);
  const current = PHASES[Math.max(0, activeIdx)] ?? PHASES[0];
  const pct = phase === "error" ? 100 : current.pct;

  return (
    <div className="w-full max-w-sm rounded-2xl border bg-card/95 backdrop-blur p-5 space-y-4 shadow-lg">
      <div className="flex items-center gap-3">
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">Upscaling {scale}×</p>
          <p className="text-xs text-muted-foreground">{current.label}…</p>
        </div>
        <span className="text-xs font-mono text-muted-foreground tabular-nums">{elapsed}s</span>
      </div>
      <Progress value={pct} className="h-1.5" />
      <ol className="space-y-1.5">
        {PHASES.filter((p) => p.key !== "done").map((p, i) => {
          const done = i < activeIdx;
          const active = i === activeIdx;
          return (
            <li
              key={p.key}
              className={cn(
                "flex items-center gap-2 text-xs",
                done && "text-foreground",
                active && "text-foreground font-medium",
                !done && !active && "text-muted-foreground/60",
              )}
            >
              {done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
              ) : active ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-current shrink-0" />
              )}
              {p.label}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default ImageUpscaler;
