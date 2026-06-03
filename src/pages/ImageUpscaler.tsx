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
  { value: "photo", label: "Photograph" },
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
            <Sparkles className="w-3 h-3" /> Powered by Lovable AI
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

            {error && (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3 text-sm">
                <AlertCircle className="w-4 h-4 mt-0.5 text-destructive shrink-0" />
                <div>
                  <p className="font-medium text-destructive">Upscale failed</p>
                  <p className="text-muted-foreground">{error}</p>
                </div>
              </div>
            )}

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
                    <div className="absolute inset-0 bg-background/60 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                      <Loader2 className="w-8 h-8 animate-spin text-primary" />
                      <p className="text-sm text-muted-foreground">
                        Enhancing with AI… this can take 20–60 seconds.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 p-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground px-2">
                    <SplitSquareHorizontal className="w-4 h-4" />
                    Drag the slider to compare
                  </div>
                  <div
                    className="relative w-full rounded-2xl overflow-hidden bg-muted/40 select-none"
                    style={{ aspectRatio: resultSize ? `${resultSize.w} / ${resultSize.h}` : "16 / 10" }}
                  >
                    <img
                      src={resultUrl}
                      alt="Upscaled"
                      className="absolute inset-0 w-full h-full object-contain"
                      draggable={false}
                    />
                    <div
                      className="absolute inset-y-0 left-0 overflow-hidden"
                      style={{ width: `${sliderPos}%` }}
                    >
                      <img
                        src={originalUrl}
                        alt="Original"
                        className="absolute inset-0 h-full w-auto max-w-none object-contain"
                        style={{ width: `${(100 / sliderPos) * 100}%` }}
                        draggable={false}
                      />
                    </div>
                    <div
                      className="absolute inset-y-0 w-0.5 bg-primary pointer-events-none"
                      style={{ left: `${sliderPos}%` }}
                    >
                      <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-primary text-primary-foreground grid place-items-center shadow-lg">
                        <SplitSquareHorizontal className="w-4 h-4" />
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(e) => setSliderPos(Number(e.target.value))}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                      aria-label="Compare slider"
                    />
                    <span className="absolute top-2 left-2 text-[10px] uppercase tracking-wider bg-background/80 px-2 py-1 rounded-full">
                      Original
                    </span>
                    <span className="absolute top-2 right-2 text-[10px] uppercase tracking-wider bg-primary text-primary-foreground px-2 py-1 rounded-full">
                      Upscaled {scale}×
                    </span>
                  </div>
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

export default ImageUpscaler;
