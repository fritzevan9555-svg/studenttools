import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Info,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

/**
 * Image Upscaler — fully in-browser, powered by UpscalerJS + TensorFlow.js
 * Inspired by addyosmani/enhance. No server, no API keys.
 */

// ---- Model registry ---------------------------------------------------------
// Dynamic imports keep each model in its own chunk so they only download when picked.
type Loader = () => Promise<{ default: unknown }>;
interface ModelOption {
  id: string;
  group: "Upscaling" | "Enhancement";
  label: string;
  description: string;
  size: string;
  scale: number;
  load: Loader;
}

const MODELS: ModelOption[] = [
  // ESRGAN Slim — fast, lightweight
  { id: "esrgan-slim-2x", group: "Upscaling", label: "ESRGAN Slim · 2×", description: "Fast, lightweight", size: "2.5 MB", scale: 2, load: () => import("@upscalerjs/esrgan-slim/2x") },
  { id: "esrgan-slim-3x", group: "Upscaling", label: "ESRGAN Slim · 3×", description: "Fast, lightweight", size: "2.5 MB", scale: 3, load: () => import("@upscalerjs/esrgan-slim/3x") },
  { id: "esrgan-slim-4x", group: "Upscaling", label: "ESRGAN Slim · 4×", description: "Fast, lightweight", size: "2.5 MB", scale: 4, load: () => import("@upscalerjs/esrgan-slim/4x") },

  // ESRGAN Medium — balanced
  { id: "esrgan-medium-2x", group: "Upscaling", label: "ESRGAN Medium · 2×", description: "Balanced quality", size: "5 MB", scale: 2, load: () => import("@upscalerjs/esrgan-medium/2x") },
  { id: "esrgan-medium-3x", group: "Upscaling", label: "ESRGAN Medium · 3×", description: "Balanced quality", size: "5 MB", scale: 3, load: () => import("@upscalerjs/esrgan-medium/3x") },
  { id: "esrgan-medium-4x", group: "Upscaling", label: "ESRGAN Medium · 4×", description: "Balanced quality", size: "5 MB", scale: 4, load: () => import("@upscalerjs/esrgan-medium/4x") },

  // ESRGAN Thick — best quality
  { id: "esrgan-thick-2x", group: "Upscaling", label: "ESRGAN Thick · 2×", description: "Best detail", size: "12 MB", scale: 2, load: () => import("@upscalerjs/esrgan-thick/2x") },
  { id: "esrgan-thick-3x", group: "Upscaling", label: "ESRGAN Thick · 3×", description: "Best detail", size: "12 MB", scale: 3, load: () => import("@upscalerjs/esrgan-thick/3x") },
  { id: "esrgan-thick-4x", group: "Upscaling", label: "ESRGAN Thick · 4×", description: "Best detail", size: "12 MB", scale: 4, load: () => import("@upscalerjs/esrgan-thick/4x") },
  { id: "esrgan-thick-8x", group: "Upscaling", label: "ESRGAN Thick · 8×", description: "Extreme upscale", size: "12 MB", scale: 8, load: () => import("@upscalerjs/esrgan-thick/8x") },

  // Default
  { id: "default", group: "Upscaling", label: "Default · 2×", description: "Standard upscaler", size: "2 MB", scale: 2, load: () => import("@upscalerjs/default-model") },

  // MAXIM — enhancement only (scale 1)
  { id: "maxim-denoising", group: "Enhancement", label: "MAXIM Denoising", description: "Remove noise / grain", size: "8 MB", scale: 1, load: () => import("@upscalerjs/maxim-denoising") },
  { id: "maxim-enhancement", group: "Enhancement", label: "MAXIM Low-Light", description: "Brighten dark photos", size: "8 MB", scale: 1, load: () => import("@upscalerjs/maxim-enhancement") },
  { id: "maxim-retouching", group: "Enhancement", label: "MAXIM Retouching", description: "Automatic photo retouch", size: "8 MB", scale: 1, load: () => import("@upscalerjs/maxim-retouching") },
  { id: "maxim-deblurring", group: "Enhancement", label: "MAXIM Deblurring", description: "Reduce blur", size: "8 MB", scale: 1, load: () => import("@upscalerjs/maxim-deblurring") },
];

const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

const fileToObjectUrl = (file: File) => URL.createObjectURL(file);

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = url;
  });

// UpscalerJS allocates the full output texture PLUS per-patch padding,
// so we need real headroom under the GPU's hard limit. 0.75 is conservative
// enough to leave room for those intermediate buffers.
// Safari / Apple GPUs and mobile devices are stricter and often fail well
// below the reported MAX_TEXTURE_SIZE, so we tighten the margin there.
const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
const platform = typeof navigator !== "undefined" ? navigator.platform || "" : "";
const isIOS =
  /iPad|iPhone|iPod/.test(platform) ||
  (/Mac/.test(platform) && typeof navigator !== "undefined" && (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints! > 1) ||
  /iPhone|iPad|iPod/i.test(ua);
const isAndroid = /Android/i.test(ua);
const isMobile = isIOS || isAndroid || /Mobi|Mobile/i.test(ua);
const isMac = /Mac/i.test(platform) || isIOS;
const isSafari = /^((?!chrome|android|crios|fxios).)*safari/i.test(ua);
const TEXTURE_SAFETY = isMobile ? 0.4 : isSafari ? 0.5 : isMac ? 0.6 : 0.75;
const PATCH_SIZE = 64;

// Detect WebGL max texture size so we can downscale oversized inputs
// before they overflow ("Requested texture size > WebGL maximum").
const getMaxTextureSize = (): number => {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl2") as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl") as WebGLRenderingContext | null);
    if (!gl) return 4096;
    const reported = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
    // Mobile GPUs report large limits but run out of memory long before.
    // Safari often reports 16384 but allocates fail well below that.
    if (isMobile) return Math.min(reported, 4096);
    if (isSafari) return Math.min(reported, 8192);
    return reported;
  } catch {
    return 4096;
  }
};

// Round DOWN to the nearest multiple of PATCH_SIZE so UpscalerJS tiling
// never overshoots a fractional patch at the edge.
const snapDown = (v: number) => Math.max(PATCH_SIZE, Math.floor(v / PATCH_SIZE) * PATCH_SIZE);

interface ResizePlan {
  willResize: boolean;
  inputW: number;
  inputH: number;
  outputW: number;
  outputH: number;
}

const planResize = (
  origW: number,
  origH: number,
  scale: number,
  maxTexture: number,
): ResizePlan => {
  const cap = maxTexture * TEXTURE_SAFETY;
  const outW = origW * scale;
  const outH = origH * scale;
  if (outW <= cap && outH <= cap) {
    return { willResize: false, inputW: origW, inputH: origH, outputW: outW, outputH: outH };
  }
  const factor = Math.min(cap / outW, cap / outH);
  const targetW = snapDown(origW * factor);
  const targetH = snapDown(origH * factor);
  return {
    willResize: true,
    inputW: targetW,
    inputH: targetH,
    outputW: targetW * scale,
    outputH: targetH * scale,
  };
};

const resizeImage = (img: HTMLImageElement, w: number, h: number) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return reject(new Error("Canvas not available"));
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    const out = new Image();
    out.onload = () => resolve(out);
    out.onerror = () => reject(new Error("Resize failed"));
    out.src = canvas.toDataURL("image/png");
  });

const isTextureError = (msg: string) => {
  const s = msg.toLowerCase();
  return (
    s.includes("texture size") ||
    s.includes("webgl maximum") ||
    s.includes("invalid array length") ||
    s.includes("max_texture_size")
  );
};

const ImageUpscaler = () => {
  const downloadWithAd = useDownloadWithAd();
  const [file, setFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [originalSize, setOriginalSize] = useState<{ w: number; h: number } | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultSize, setResultSize] = useState<{ w: number; h: number } | null>(null);
  const [modelId, setModelId] = useState<string>("esrgan-slim-2x");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<string>("");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [maxTexture, setMaxTexture] = useState(4096);
  const inputRef = useRef<HTMLInputElement>(null);
  const upscalerRef = useRef<{ dispose?: () => Promise<void> } | null>(null);
  const cancelRef = useRef<{ aborted: boolean }>({ aborted: false });

  // Cache the GPU's max texture size once.
  useEffect(() => { setMaxTexture(getMaxTextureSize()); }, []);

  const selectedModel = useMemo(() => MODELS.find((m) => m.id === modelId)!, [modelId]);

  // Largest scale that fits without any source downscale.
  const maxNativeScale = useMemo(() => {
    if (!originalSize) return Infinity;
    const longest = Math.max(originalSize.w, originalSize.h);
    return Math.max(1, Math.floor((maxTexture * TEXTURE_SAFETY) / longest));
  }, [originalSize, maxTexture]);

  // Resize plan for the *currently selected* model + image.
  const resizePlan = useMemo(() => {
    if (!originalSize) return null;
    return planResize(originalSize.w, originalSize.h, selectedModel.scale, maxTexture);
  }, [originalSize, selectedModel.scale, maxTexture]);

  // Fallback scale suggestion when an attempt blows the texture limit.
  const suggestedFallback = useMemo(() => {
    if (!originalSize) return null;
    const fits = MODELS.filter((m) => m.scale <= maxNativeScale && m.group === "Upscaling");
    if (!fits.length) return null;
    return fits.reduce((a, b) => (b.scale > a.scale ? b : a));
  }, [originalSize, maxNativeScale]);

  // SEO
  useEffect(() => {
    document.title = "AI Image Upscaler — ESRGAN in your browser";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "Upscale and enhance images with ESRGAN and MAXIM models. Runs entirely in your browser — no upload, no server, no API keys.",
    );
  }, []);

  // Elapsed timer
  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [running]);

  // Clean up tfjs upscaler on unmount
  useEffect(() => () => { upscalerRef.current?.dispose?.(); }, []);

  const acceptFile = useCallback(async (f: File) => {
    if (!ACCEPTED.includes(f.type.toLowerCase())) {
      toast({ title: "Unsupported type", description: f.name, variant: "destructive" });
      return;
    }
    if (f.size > MAX_BYTES) {
      toast({ title: "Too large", description: "Max 25 MB.", variant: "destructive" });
      return;
    }
    const url = fileToObjectUrl(f);
    setFile(f);
    setOriginalUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return url; });
    setResultUrl((prev) => { if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev); return null; });
    setResultSize(null);
    setError(null);
    try {
      const img = await loadImage(url);
      setOriginalSize({ w: img.naturalWidth, h: img.naturalHeight });
    } catch {
      setOriginalSize(null);
    }
  }, []);

  const onFiles = (files: FileList | File[] | null) => {
    if (!files || !("length" in files) || !files.length) return;
    acceptFile(files[0]);
  };

  const reset = () => {
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    if (resultUrl?.startsWith("blob:")) URL.revokeObjectURL(resultUrl);
    setFile(null);
    setOriginalUrl(null);
    setOriginalSize(null);
    setResultUrl(null);
    setResultSize(null);
    setError(null);
    setProgress(0);
    setStage("");
  };

  const cancel = () => {
    cancelRef.current.aborted = true;
  };

  const upscale = async () => {
    if (!file || !originalUrl || running) return;
    cancelRef.current = { aborted: false };
    setRunning(true);
    setError(null);
    setProgress(0);
    setStage("Loading model…");
    if (resultUrl?.startsWith("blob:")) URL.revokeObjectURL(resultUrl);
    setResultUrl(null);
    setResultSize(null);

    try {
      // 1) Load TF.js + the chosen model in parallel
      const [{ default: Upscaler }, modelMod, tf] = await Promise.all([
        import("upscaler"),
        selectedModel.load(),
        import("@tensorflow/tfjs"),
      ]);
      await tf.ready();
      // Mac/Safari friendly TF.js flags — Apple GPUs are buggy with f16
      // textures and packed ops, leading to "Requested texture size > WebGL
      // maximum" or black output. Disable both before selecting the backend.
      if (isMac || isSafari || isMobile) {
        try { tf.env().set("WEBGL_FORCE_F16_TEXTURES", false); } catch { /* noop */ }
        try { tf.env().set("WEBGL_PACK", false); } catch { /* noop */ }
        try { tf.env().set("WEBGL_RENDER_FLOAT32_ENABLED", true); } catch { /* noop */ }
      }
      // Prefer WebGL when available, fall back to CPU
      try { await tf.setBackend("webgl"); } catch { await tf.setBackend("cpu"); }

      if (cancelRef.current.aborted) throw new Error("Cancelled");

      // 2) Build upscaler with chosen model. Patch settings go in the
      // constructor (not execute) so big images stream through small tiles.
      await upscalerRef.current?.dispose?.();
      const upscaler = new Upscaler({
        model: modelMod.default as never,
        patchSize: 64,
        padding: 2,
      } as never);
      upscalerRef.current = upscaler as never;

      // 3) Decode image and apply the resize plan computed from the GPU
      //    max texture size — keeps the output safely under the hard limit.
      setStage("Preparing image…");
      let img = await loadImage(originalUrl);
      const plan = planResize(img.naturalWidth, img.naturalHeight, selectedModel.scale, maxTexture);
      if (plan.willResize) {
        setStage(`Resizing source to ${plan.inputW}×${plan.inputH} to fit your GPU…`);
        img = await resizeImage(img, plan.inputW, plan.inputH);
      }

      // 4) Run — use upscale() which is the supported public API in v1.
      //    On Mac/Safari, WebGL can still die mid-run with a texture error.
      //    Catch that, switch TF.js to CPU, and retry once.
      setStage("Enhancing image…");
      const runUpscale = () =>
        (upscaler as unknown as {
          upscale: (img: HTMLImageElement, opts: unknown) => Promise<string>;
        }).upscale(img, {
          output: "base64",
          progress: (rate: number) => {
            if (cancelRef.current.aborted) return;
            setProgress(Math.round(rate * 100));
          },
        });

      let result: string;
      try {
        result = await runUpscale();
      } catch (innerErr) {
        const innerMsg = innerErr instanceof Error ? innerErr.message : String(innerErr);
        if (isTextureError(innerMsg) && tf.getBackend() === "webgl") {
          setStage("GPU limit hit — retrying on CPU (slower)…");
          setProgress(0);
          try { await tf.setBackend("cpu"); await tf.ready(); } catch { /* noop */ }
          result = await runUpscale();
        } else {
          throw innerErr;
        }
      }

      if (cancelRef.current.aborted) throw new Error("Cancelled");

      setStage("Finalizing…");
      setProgress(100);
      setResultUrl(result);
      const dim = await loadImage(result);
      setResultSize({ w: dim.naturalWidth, h: dim.naturalHeight });
      setStage("Done");
      toast({ title: "Upscaled", description: `Enhanced with ${selectedModel.label}.` });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      setError(msg);
      setStage("");
      if (msg !== "Cancelled") {
        toast({ title: "Failed", description: msg, variant: "destructive" });
      }
    } finally {
      setRunning(false);
    }
  };

  const download = () => {
    if (!resultUrl || !file) return;
    downloadWithAd(() => {
      const a = document.createElement("a");
      a.href = resultUrl;
      const base = file.name.replace(/\.[^.]+$/, "");
      a.download = `${base}-${selectedModel.scale}x.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  };

  const groups = useMemo(() => {
    const map = new Map<string, ModelOption[]>();
    for (const m of MODELS) {
      if (!map.has(m.group)) map.set(m.group, []);
      map.get(m.group)!.push(m);
    }
    return Array.from(map.entries());
  }, []);

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(var(--primary) / 0.15), transparent 60%)" }}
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
            <Sparkles className="w-3 h-3" /> ESRGAN · MAXIM · 100% on-device
          </span>
          <h1 className="text-3xl sm:text-5xl font-medium tracking-tight">
            Upscale & enhance images in your browser
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Powered by UpscalerJS + TensorFlow.js. Your image never leaves this device — no API keys, no uploads.
          </p>
        </section>

        {!file && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); onFiles(e.dataTransfer.files); }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "rounded-3xl border-2 border-dashed p-12 sm:p-20 text-center cursor-pointer transition-all bg-card/50",
              dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-card",
            )}
          >
            <div
              className="w-16 h-16 mx-auto mb-4 rounded-2xl flex items-center justify-center text-primary-foreground"
              style={{ background: "var(--gradient-primary)" }}
            >
              <Upload className="w-8 h-8" />
            </div>
            <p className="text-lg font-medium">Drop an image, or click to browse</p>
            <p className="text-sm text-muted-foreground mt-1">JPEG, PNG, WebP · up to 25 MB</p>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED.join(",")}
              className="hidden"
              onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }}
            />
          </div>
        )}

        {file && originalUrl && (
          <div className="space-y-6">
            {/* Controls */}
            <div
              className="rounded-2xl border bg-card/70 backdrop-blur p-5 grid sm:grid-cols-[1fr_auto_auto] gap-4 items-end"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <div className="space-y-2 min-w-0">
                <label className="text-xs uppercase tracking-wide text-muted-foreground">Model</label>
                <Select value={modelId} onValueChange={setModelId} disabled={running}>
                  <SelectTrigger className="rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-80">
                    {groups.map(([group, models]) => (
                      <SelectGroup key={group}>
                        <SelectLabel>{group}</SelectLabel>
                        {models.map((m) => {
                          const tooBig = m.scale > maxNativeScale;
                          return (
                            <SelectItem key={m.id} value={m.id}>
                              <span className="font-medium">{m.label}</span>
                              <span className="text-muted-foreground"> · {m.size} · {m.description}</span>
                              {tooBig && (
                                <span className="ml-1 text-[10px] uppercase tracking-wide text-amber-500">
                                  · needs source downscale
                                </span>
                              )}
                            </SelectItem>
                          );
                        })}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                size="lg"
                className="rounded-xl text-primary-foreground border-0"
                style={{ background: "var(--gradient-primary)" }}
                disabled={running}
                onClick={upscale}
              >
                {running ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Processing…</>
                ) : (
                  <><Sparkles className="w-4 h-4 mr-2" /> Enhance</>
                )}
              </Button>

              {running ? (
                <Button variant="outline" size="lg" className="rounded-xl" onClick={cancel} aria-label="Cancel">
                  Cancel
                </Button>
              ) : (
                <Button variant="outline" size="lg" className="rounded-xl" onClick={reset} aria-label="Remove">
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>

            {/* Pre-flight: tell the user when we'll have to shrink the source. */}
            {!running && !error && resizePlan?.willResize && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 flex items-start gap-3 text-sm">
                <Info className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" />
                <div className="space-y-1">
                  <p className="font-medium">
                    Source will be resized to {resizePlan.inputW}×{resizePlan.inputH} before {selectedModel.scale}× upscaling
                  </p>
                  <p className="text-muted-foreground">
                    Your GPU caps single textures at {maxTexture}px. A raw {selectedModel.scale}× of this image
                    ({originalSize?.w}×{originalSize?.h}) would request{" "}
                    {(originalSize?.w ?? 0) * selectedModel.scale}×{(originalSize?.h ?? 0) * selectedModel.scale}.
                    Final output: ~{resizePlan.outputW}×{resizePlan.outputH}.
                  </p>
                </div>
              </div>
            )}

            {error && (isTextureError(error) ? (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 mt-0.5 text-destructive shrink-0" />
                  <div className="space-y-1">
                    <p className="font-medium text-destructive">
                      Output too large for your GPU
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Your browser/GPU caps single textures at <strong>{maxTexture}×{maxTexture}px</strong>.
                      A {selectedModel.scale}× of this image would have needed{" "}
                      {(originalSize?.w ?? 0) * selectedModel.scale}×{(originalSize?.h ?? 0) * selectedModel.scale}px.
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Largest scale that fits this image natively: <strong>{maxNativeScale}×</strong>.
                    </p>
                  </div>
                </div>
                {suggestedFallback && suggestedFallback.id !== selectedModel.id && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => {
                      setError(null);
                      setModelId(suggestedFallback.id);
                    }}
                  >
                    <Zap className="w-3.5 h-3.5 mr-1.5" />
                    Switch to {suggestedFallback.label}
                  </Button>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3 text-sm">
                <AlertCircle className="w-4 h-4 mt-0.5 text-destructive shrink-0" />
                <div>
                  <p className="font-medium text-destructive">Enhancement failed</p>
                  <p className="text-muted-foreground">{error}</p>
                </div>
              </div>
            ))}

            {/* Preview / comparison */}
            <div className="rounded-3xl border bg-card overflow-hidden" style={{ boxShadow: "var(--shadow-card)" }}>
              {!resultUrl ? (
                <div className="relative bg-muted/40">
                  <img src={originalUrl} alt="Original" className="w-full max-h-[560px] object-contain" />
                  {running && (
                    <div className="absolute inset-0 bg-background/70 backdrop-blur-sm flex items-center justify-center p-6">
                      <div className="w-full max-w-sm rounded-2xl border bg-card/95 backdrop-blur p-5 space-y-4 shadow-lg">
                        <div className="flex items-center gap-3">
                          <Loader2 className="w-5 h-5 animate-spin text-primary" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{selectedModel.label}</p>
                            <p className="text-xs text-muted-foreground">{stage}</p>
                          </div>
                          <span className="text-xs tabular-nums text-muted-foreground">{elapsed}s</span>
                        </div>
                        <Progress value={progress} />
                        <p className="text-[11px] text-muted-foreground text-center">
                          {progress > 0
                            ? `${progress}% — patches processed`
                            : "Model & WebGL warming up — first run can take a few seconds."}
                        </p>
                      </div>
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
                    afterLabel={selectedModel.label}
                    aspectRatio={resultSize ? resultSize.w / resultSize.h : 16 / 10}
                  />
                </div>
              )}

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-t text-sm">
                <Stat label="File" value={file.name} mono />
                <Stat label="Original" value={originalSize ? `${originalSize.w}×${originalSize.h}` : "—"} />
                <Stat label="Enhanced" value={resultSize ? `${resultSize.w}×${resultSize.h}` : "—"} />
                <Stat label="Scale" value={`${selectedModel.scale}×`} />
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
                  <Download className="w-4 h-4 mr-2" /> Download
                </Button>
                <Button variant="outline" size="lg" className="rounded-xl" onClick={reset}>
                  <RotateCcw className="w-4 h-4 mr-2" /> Enhance another
                </Button>
              </div>
            )}
            {resultUrl && <PostProcessAdCard />}
          </div>
        )}
      </main>
    </div>
  );
};

const Stat = ({ label, value, mono }: { label: string; value: string; mono?: boolean }) => (
  <div className="rounded-xl bg-muted/40 px-3 py-2 min-w-0">
    <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
    <dd className={cn("font-medium truncate", mono && "font-mono text-xs")} title={value}>
      {value}
    </dd>
  </div>
);

export default ImageUpscaler;
