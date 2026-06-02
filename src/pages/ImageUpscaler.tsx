import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Upload, Sparkles, Download, RotateCcw, Loader2, X,
  FileArchive, CheckCircle2, AlertCircle, SplitSquareHorizontal, Eye,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import JSZip from "jszip";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { Tensor3D } from "@tensorflow/tfjs";

const MAX_BYTES = 50 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

type Scale = 2 | 3 | 4 | 8;
type Format = "png" | "jpeg" | "webp";
type ItemStatus = "queued" | "processing" | "done" | "error";

const IS_MOBILE =
  typeof navigator !== "undefined" &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== "undefined" && window.innerWidth < 768));

// Mobile browsers (esp. iOS Safari) kill the tab aggressively under memory pressure.
// Use much smaller patches + tighter pixel ceilings to avoid reloads mid-upscale.
const DESKTOP_MAX_OUTPUT_PIXELS = 24_000_000;
const MOBILE_MAX_OUTPUT_PIXELS_BY_SCALE: Record<Scale, number> = {
  2: 2_000_000,
  3: 1_500_000,
  4: 1_000_000,
  8: 750_000,
};
const PATCH_SIZE_BY_SCALE: Record<Scale, number> = IS_MOBILE
  ? { 2: 16, 3: 12, 4: 8, 8: 8 }
  : { 2: 64, 3: 48, 4: 32, 8: 24 };
const PADDING_BY_SCALE: Record<Scale, number> = IS_MOBILE
  ? { 2: 1, 3: 1, 4: 0, 8: 0 }
  : { 2: 2, 3: 2, 4: 2, 8: 2 };
const MOBILE_THUMB_MAX_SIDE = 640;

interface UpscalerInstance {
  upscale: (
    image: HTMLImageElement,
    options: {
      patchSize: number;
      padding: number;
      output: "tensor";
      awaitNextFrame: boolean;
      signal: AbortSignal;
      progress: (p: number) => void;
    },
  ) => Promise<Tensor3D>;
  abort?: () => void;
  dispose?: () => Promise<void>;
}

interface Item {
  id: string;
  file: File;
  name: string;
  originalUrl: string;
  previewUrl: string;
  originalW?: number;
  originalH?: number;
  resultUrl?: string;
  resultW?: number;
  resultH?: number;
  status: ItemStatus;
  progress: number;
  error?: string;
}

const uid = () => Math.random().toString(36).slice(2, 10);

// Lazy model loader — only fetches weights when a scale is first used.
const modelCache: Partial<Record<Scale, Promise<unknown>>> = {};
const loadModel = (scale: Scale) => {
  if (!modelCache[scale]) {
    modelCache[scale] = (async () => {
      switch (scale) {
        case 2: return (await import("@upscalerjs/esrgan-slim/2x")).default;
        case 3: return (await import("@upscalerjs/esrgan-slim/3x")).default;
        case 4: return (await import("@upscalerjs/esrgan-slim/4x")).default;
        case 8: return (await import("@upscalerjs/esrgan-slim/8x")).default;
      }
    })();
  }
  return modelCache[scale]!;
};

const prepareTensorflow = async () => {
  const tf = await import("@tensorflow/tfjs");
  if (IS_MOBILE && tf.getBackend() !== "cpu") {
    await tf.setBackend("cpu").catch(() => undefined);
  }
  await tf.ready();
  return tf;
};

let upscalerInstance: UpscalerInstance | null = null;
let upscalerScale: Scale | null = null;
const getUpscaler = async (scale: Scale): Promise<UpscalerInstance> => {
  if (upscalerScale !== scale) {
    if (upscalerInstance?.dispose) {
      await upscalerInstance.dispose().catch(() => undefined);
    }
    await prepareTensorflow();
    const [{ default: Upscaler }, model] = await Promise.all([
      import("upscaler"),
      loadModel(scale),
    ]);
    const UpscalerClass = Upscaler as new (opts: { model: unknown }) => UpscalerInstance;
    upscalerInstance = new UpscalerClass({ model });
    upscalerScale = scale;
  }
  return upscalerInstance!;
};

const blobFromCanvas = (canvas: HTMLCanvasElement, format: Format, quality: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Encoding failed"))),
      `image/${format}`,
      format === "png" ? undefined : quality,
    );
  });

const renderTensorToBlob = async (tensor: Tensor3D, format: Format, quality: number) => {
  const tf = await import("@tensorflow/tfjs");
  const [, width] = tensor.shape;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = tensor.shape[0];
  try {
    await tf.browser.toPixels(tensor, canvas);
    return {
      blob: await blobFromCanvas(canvas, format, quality),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    tensor.dispose?.();
    canvas.width = 0;
    canvas.height = 0;
  }
};

const getMaxOutputPixels = (scale: Scale) =>
  IS_MOBILE ? MOBILE_MAX_OUTPUT_PIXELS_BY_SCALE[scale] : DESKTOP_MAX_OUTPUT_PIXELS;

const getScaleLimitMessage = (width: number, height: number, scale: Scale) => {
  const outputPixels = width * height * scale * scale;
  const maxOutputPixels = getMaxOutputPixels(scale);
  if (outputPixels <= maxOutputPixels) return null;
  const maxSide = Math.floor(Math.sqrt(maxOutputPixels / (scale * scale)));
  return `Too large for ${scale}x local AI upscaling. Try ${Math.max(1, maxSide)}×${Math.max(1, maxSide)} px or smaller, or choose a lower scale.`;
};

const createMobilePreviewUrl = async (sourceUrl: string) => {
  if (!IS_MOBILE) return sourceUrl;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Could not decode preview"));
      i.src = sourceUrl;
    });

    const ratio = Math.min(1, MOBILE_THUMB_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    if (ratio >= 1) return sourceUrl;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await blobFromCanvas(canvas, "webp", 0.72);
    canvas.width = 0;
    canvas.height = 0;
    return URL.createObjectURL(blob);
  } catch {
    return sourceUrl;
  }
};

const releaseMobileMemory = async () => {
  if (!IS_MOBILE) return;
  await upscalerInstance?.dispose?.().catch(() => undefined);
  upscalerInstance = null;
  upscalerScale = null;
  const tf = await import("@tensorflow/tfjs").catch(() => null);
  tf?.disposeVariables?.();
  const engine = tf?.engine?.();
  engine?.startScope();
  engine?.endScope();
  await new Promise((resolve) => window.setTimeout(resolve, 150));
};

const yieldToBrowser = () =>
  new Promise((resolve) => window.setTimeout(resolve, IS_MOBILE ? 120 : 0));

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Failed";

const ImageUpscaler = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [scale, setScale] = useState<Scale>(2);
  const [format, setFormat] = useState<Format>("png");
  const [quality, setQuality] = useState(100);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<"slider" | "side">("slider");
  const [sliderPos, setSliderPos] = useState(50);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.title = "AI Image Upscaler — local, free, in your browser";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "Upscale images 2x, 3x, 4x or 8x with AI — runs entirely in your browser using ESRGAN. No uploads, no servers, completely private.",
    );
  }, []);

  // cleanup on unmount
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(
    () => () => {
      itemsRef.current.forEach((i) => {
        URL.revokeObjectURL(i.originalUrl);
        if (i.previewUrl !== i.originalUrl) URL.revokeObjectURL(i.previewUrl);
        if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
      });
      abortRef.current?.abort();
      upscalerInstance?.dispose?.().catch(() => undefined);
    },
    [],
  );

  // Warn before leaving / refreshing while upscaling — and reduce chance of accidental reload pulls on mobile.
  useEffect(() => {
    if (!running) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [running]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const incoming = Array.from(files);
    const valid: Item[] = [];
    for (const f of incoming) {
      if (!ACCEPTED.includes(f.type.toLowerCase())) {
        toast({ title: "Skipped", description: `${f.name}: unsupported type`, variant: "destructive" });
        continue;
      }
      if (f.size > MAX_BYTES) {
        toast({ title: "Skipped", description: `${f.name}: larger than 50 MB`, variant: "destructive" });
        continue;
      }
      const url = URL.createObjectURL(f);
      const previewUrl = await createMobilePreviewUrl(url);
      const item: Item = { id: uid(), file: f, name: f.name, originalUrl: url, previewUrl, status: "queued", progress: 0 };
      const img = new Image();
      img.onload = () => {
        setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, originalW: img.naturalWidth, originalH: img.naturalHeight } : p)));
      };
      img.src = url;
      valid.push(item);
    }
    if (valid.length) setItems((prev) => [...prev, ...valid]);
  }, []);

  const removeItem = (id: string) => {
    setItems((prev) => {
      const it = prev.find((x) => x.id === id);
      if (it) {
        URL.revokeObjectURL(it.originalUrl);
        if (it.previewUrl !== it.originalUrl) URL.revokeObjectURL(it.previewUrl);
        if (it.resultUrl) URL.revokeObjectURL(it.resultUrl);
      }
      return prev.filter((x) => x.id !== id);
    });
    if (compareId === id) setCompareId(null);
  };

  const clearAll = () => {
    items.forEach((i) => {
      URL.revokeObjectURL(i.originalUrl);
      if (i.previewUrl !== i.originalUrl) URL.revokeObjectURL(i.previewUrl);
      if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
    });
    setItems([]);
    setCompareId(null);
  };

  const processAll = async () => {
    if (running) return;
    cancelRef.current = false;
    setRunning(true);

    // Try to keep the screen / tab awake while crunching (mobile: prevents lock-screen kills).
    let wakeLock: { release: () => Promise<void> } | null = null;
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      if (nav.wakeLock?.request) {
        wakeLock = await nav.wakeLock.request("screen").catch(() => null);
      }
    } catch {
      /* ignore */
    }

    try {
      for (const item of items) {
        if (cancelRef.current) break;
        if (item.status === "done") continue;
        if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
        setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: "processing", progress: 0, resultUrl: undefined, resultW: undefined, resultH: undefined, error: undefined } : p)));
        try {
          abortRef.current = new AbortController();
          // Load HTMLImageElement
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const i = new Image();
            i.crossOrigin = "anonymous";
            i.onload = () => resolve(i);
            i.onerror = () => reject(new Error("Could not decode image"));
            i.src = item.originalUrl;
          });

          const sizeError = getScaleLimitMessage(img.naturalWidth, img.naturalHeight, scale);
          if (sizeError) throw new Error(sizeError);

          const upscaler = await getUpscaler(scale);

          // Tensor output avoids the extra full-size base64 image copy that commonly crashes browsers.
          const result = await upscaler.upscale(img, {
            patchSize: PATCH_SIZE_BY_SCALE[scale],
            padding: PADDING_BY_SCALE[scale],
            output: "tensor",
            awaitNextFrame: true,
            signal: abortRef.current.signal,
            progress: (p: number) => {
              const pct = Math.round(p * 100);
              setItems((prev) => prev.map((px) => (px.id === item.id ? { ...px, progress: pct } : px)));
            },
          });

          const { blob, width, height } = await renderTensorToBlob(result, format, quality / 100);
          const url = URL.createObjectURL(blob);

          setItems((prev) =>
            prev.map((p) =>
              p.id === item.id
                ? { ...p, status: "done", progress: 100, resultUrl: url, resultW: width, resultH: height }
                : p,
            ),
          );
        } catch (e: unknown) {
          console.error(e);
          if (abortRef.current?.signal.aborted || cancelRef.current) {
            setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: "queued", progress: 0 } : p)));
            break;
          }
          setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: "error", error: getErrorMessage(e) } : p)));
        } finally {
          abortRef.current = null;
          await releaseMobileMemory();
          await yieldToBrowser();
        }
      }
    } finally {
      await wakeLock?.release().catch(() => undefined);
      setRunning(false);
    }
  };

  const cancel = useCallback(() => {
    if (cancelRef.current) return;
    cancelRef.current = true;
    try { abortRef.current?.abort(); } catch { /* ignore */ }
    try { upscalerInstance?.abort?.(); } catch { /* ignore */ }
    // Immediately reset any in-flight/queued items in the UI
    setItems((prev) =>
      prev.map((p) =>
        p.status === "processing" || p.status === "queued"
          ? { ...p, status: "queued", progress: 0, error: undefined }
          : p,
      ),
    );
    // Free GPU/CPU tensors and dispose the upscaler right away
    void releaseMobileMemory();
    toast({ title: "Stopped", description: "Upscaling cancelled — memory freed." });
  }, []);

  const extFor = (f: Format) => (f === "jpeg" ? "jpg" : f);

  const downloadOne = (item: Item) => {
    if (!item.resultUrl) return;
    const a = document.createElement("a");
    a.href = item.resultUrl;
    a.download = `${item.name.replace(/\.[^.]+$/, "")}-${scale}x.${extFor(format)}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const downloadZip = async () => {
    const done = items.filter((i) => i.status === "done" && i.resultUrl);
    if (!done.length) return;
    const zip = new JSZip();
    for (const it of done) {
      const r = await fetch(it.resultUrl!);
      const blob = await r.blob();
      zip.file(`${it.name.replace(/\.[^.]+$/, "")}-${scale}x.${extFor(format)}`, blob);
    }
    const out = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(out);
    const a = document.createElement("a");
    a.href = url;
    a.download = `upscaled-${scale}x.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const doneCount = items.filter((i) => i.status === "done").length;
  const errorCount = items.filter((i) => i.status === "error").length;
  const compareItem = useMemo(() => items.find((i) => i.id === compareId) || null, [items, compareId]);

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(38 55% 70% / 0.18), transparent 60%)" }}
      />

      <header className="container max-w-5xl pt-6 sm:pt-8 pb-4 flex items-center justify-between gap-3">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">Back to collection</span><span className="sm:hidden">Back</span>
        </Link>
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground text-right">AI Upscaler · Local</span>
      </header>

      <main className="container max-w-5xl pb-24 relative">
        <section className="text-center space-y-3 pt-8 sm:pt-12 mb-10">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold font-medium">
            <Sparkles className="w-3 h-3" /> 100% local · private · free
          </span>
          <h1 className="font-serif text-3xl sm:text-5xl font-medium tracking-tight">
            Upscale images with <span className="text-gold italic">AI</span>.
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            ESRGAN models run entirely in your browser. Your images never leave your device.
          </p>
        </section>

        {/* Options */}
        {IS_MOBILE && (
          <div className="rounded-xl border border-gold/30 bg-gold/5 text-xs p-3 mb-4 text-muted-foreground">
            <span className="text-gold font-medium">Heads-up:</span> mobile browsers have limited memory.
            For best results use 2x with small images. Keep the tab in the foreground while upscaling.
          </div>
        )}
        <div className="rounded-2xl border bg-card/60 backdrop-blur-sm p-5 mb-6 grid sm:grid-cols-3 gap-5">
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Scale</label>
            <div className="flex gap-1.5 mt-2">
              {([2, 3, 4, 8] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setScale(s)}
                  disabled={running}
                  className={cn(
                    "flex-1 h-9 rounded-md text-sm font-medium border transition-all",
                    scale === s
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border hover:border-primary/50",
                  )}
                >
                  {s}x
                </button>
              ))}
            </div>
            {scale === 8 && (
              <p className="text-[10px] text-muted-foreground mt-1.5">Heavy — best for small images only.</p>
            )}
          </div>

          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Format</label>
            <div className="flex gap-1.5 mt-2">
              {(["png", "jpeg", "webp"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  disabled={running}
                  className={cn(
                    "flex-1 h-9 rounded-md text-sm font-medium border uppercase tracking-wide transition-all",
                    format === f
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border hover:border-primary/50",
                  )}
                >
                  {f === "jpeg" ? "JPG" : f}
                </button>
              ))}
            </div>
          </div>

          <div className={cn(format === "png" && "opacity-50 pointer-events-none")}>
            <label className="text-xs uppercase tracking-wider text-muted-foreground flex justify-between">
              <span>Quality</span>
              <span className="text-foreground tabular-nums">{quality}</span>
            </label>
            <Slider
              className="mt-4"
              value={[quality]}
              min={50}
              max={100}
              step={1}
              onValueChange={(v) => setQuality(v[0])}
              disabled={running || format === "png"}
            />
          </div>
        </div>

        {/* Dropzone */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cn(
            "rounded-3xl border-2 border-dashed p-10 sm:p-14 text-center cursor-pointer transition-all bg-card/40 backdrop-blur-sm",
            dragOver ? "border-primary bg-primary/5 scale-[1.005]" : "border-border hover:border-primary/50",
          )}
        >
          <div
            className="w-14 h-14 mx-auto mb-4 rounded-2xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <Upload className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold">Drag & drop images</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            or <span className="text-primary font-medium">click to browse</span> · JPG, PNG, WEBP · up to 50 MB each
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {/* Controls */}
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 mt-6">
            <div className="text-xs text-muted-foreground">
              {items.length} image{items.length === 1 ? "" : "s"} · {doneCount} done
              {errorCount > 0 && ` · ${errorCount} failed`}
            </div>
            <div className="flex flex-wrap gap-2">
              {!running ? (
                <Button variant="luxury" onClick={processAll} disabled={items.every((i) => i.status === "done")}>
                  <Sparkles className="w-4 h-4" /> Upscale {scale}x
                </Button>
              ) : (
                <Button variant="destructive" onClick={cancel}>
                  <X className="w-4 h-4" /> Stop & free memory
                </Button>
              )}
              {doneCount > 1 && (
                <Button variant="gold" onClick={downloadZip} disabled={running}>
                  <FileArchive className="w-4 h-4" /> Download all (.zip)
                </Button>
              )}
              <Button variant="ghost" onClick={clearAll} disabled={running}>
                <RotateCcw className="w-4 h-4" /> Clear
              </Button>
            </div>
          </div>
        )}

        {/* Grid */}
        {items.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 mt-6">
            {items.map((it) => (
              <div key={it.id} className="rounded-2xl border bg-card/70 backdrop-blur-sm overflow-hidden flex flex-col shadow-[var(--shadow-soft)]">
                <div className="relative aspect-square bg-muted flex items-center justify-center">
                  <img src={it.resultUrl || it.previewUrl} alt={it.name} className="max-w-full max-h-full object-contain" />
                  {it.status === "processing" && (
                    <div className="absolute inset-0 bg-background/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2">
                      <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
                      <span className="text-xs text-muted-foreground">{it.progress}%</span>
                    </div>
                  )}
                  {it.status === "done" && (
                    <div className="absolute top-2 right-2 bg-[hsl(var(--accent))] text-primary-foreground rounded-full p-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                  )}
                  {it.status === "error" && (
                    <div className="absolute inset-0 bg-destructive/10 flex flex-col items-center justify-center text-destructive p-2 text-center">
                      <AlertCircle className="w-5 h-5 mb-1" />
                      <span className="text-[10px]">{it.error}</span>
                    </div>
                  )}
                  <button
                    onClick={() => removeItem(it.id)}
                    className="absolute top-2 left-2 w-6 h-6 rounded-full bg-background/80 hover:bg-background flex items-center justify-center"
                    aria-label="Remove"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-3 flex flex-col gap-2">
                  <p className="text-xs truncate" title={it.name}>{it.name}</p>
                  {it.originalW && (
                    <p className="text-[10px] text-muted-foreground">
                      {it.originalW}×{it.originalH}
                      {it.resultW && <span className="text-[hsl(var(--accent))]"> → {it.resultW}×{it.resultH}</span>}
                    </p>
                  )}
                  {it.status === "done" && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" className="h-7 px-2 flex-1" onClick={() => { setCompareId(it.id); setSliderPos(50); }}>
                        <Eye className="w-3.5 h-3.5" /> Compare
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => downloadOne(it)}>
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="text-center text-xs text-muted-foreground mt-8">
          Powered by ESRGAN (UpscalerJS) running on TensorFlow.js. Models cache after first use.
        </p>
      </main>

      {/* Compare modal */}
      {compareItem && compareItem.resultUrl && (
        <div
          className="fixed inset-0 z-50 bg-background/95 backdrop-blur-md flex flex-col"
          onClick={() => setCompareId(null)}
        >
          <div
            className="container max-w-6xl py-4 sm:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0 flex-1">
              <h3 className="font-serif text-base sm:text-xl truncate">{compareItem.name}</h3>
              <p className="text-[11px] sm:text-xs text-muted-foreground">
                {compareItem.originalW}×{compareItem.originalH} → {compareItem.resultW}×{compareItem.resultH}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex rounded-md border overflow-hidden flex-1 sm:flex-none">
                <button
                  onClick={() => setCompareMode("slider")}
                  className={cn("px-3 py-2 text-xs flex-1", compareMode === "slider" ? "bg-primary text-primary-foreground" : "bg-background")}
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5 inline mr-1" /> Slider
                </button>
                <button
                  onClick={() => setCompareMode("side")}
                  className={cn("px-3 py-2 text-xs flex-1", compareMode === "side" ? "bg-primary text-primary-foreground" : "bg-background")}
                >
                  Side-by-side
                </button>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setCompareId(null)} className="h-9 w-9 p-0 shrink-0">
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          <div className="flex-1 container max-w-6xl pb-6 sm:pb-8 overflow-hidden min-h-0" onClick={(e) => e.stopPropagation()}>
            {compareMode === "side" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-full overflow-auto sm:overflow-hidden">
                <div className="flex flex-col min-h-[40vh] sm:min-h-0">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Original</span>
                  <div className="flex-1 rounded-xl overflow-auto border bg-muted/30 flex items-start justify-center">
                    <img src={compareItem.originalUrl} alt="Original" className="max-w-full h-auto" />
                  </div>
                </div>
                <div className="flex flex-col min-h-[40vh] sm:min-h-0">
                  <span className="text-[10px] uppercase tracking-wider text-gold mb-2">Upscaled {scale}x</span>
                  <div className="flex-1 rounded-xl overflow-auto border bg-muted/30 flex items-start justify-center">
                    <img src={compareItem.resultUrl} alt="Upscaled" className="max-w-full h-auto" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative h-full rounded-xl overflow-hidden border bg-muted/30 select-none touch-none">
                <img
                  src={compareItem.resultUrl}
                  alt="Upscaled"
                  className="absolute inset-0 w-full h-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${sliderPos}%` }}
                >
                  <img
                    src={compareItem.originalUrl}
                    alt="Original"
                    className="absolute inset-0 h-full object-contain"
                    style={{ width: `${(100 / Math.max(sliderPos, 0.001)) * 100}%`, maxWidth: "none" }}
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[hsl(var(--accent))] shadow-lg pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 rounded-full bg-[hsl(var(--accent))] text-primary-foreground flex items-center justify-center">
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
                <span className="absolute top-3 left-3 text-[10px] uppercase tracking-wider bg-background/80 px-2 py-1 rounded">Original</span>
                <span className="absolute top-3 right-3 text-[10px] uppercase tracking-wider bg-background/80 px-2 py-1 rounded text-gold">{scale}x</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ImageUpscaler;
