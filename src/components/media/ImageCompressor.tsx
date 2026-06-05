import { useMemo, useState } from "react";
import JSZip from "jszip";
import { Download, Loader2, Trash2, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MediaCompressorLayout } from "./MediaCompressorLayout";
import { MediaUploadDropzone } from "./MediaUploadDropzone";
import { BeforeAfterFileSize } from "./BeforeAfterFileSize";
import {
  CompressionLevel,
  ImageCompressOptions,
  OutputFormat,
  ResizeMode,
  SUPPORTED_IMAGE_TYPES,
  calculateReduction,
  compressImage,
  formatFileSize,
} from "@/lib/media-compress";
import { toast } from "sonner";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

interface Item {
  id: string;
  file: File;
  previewUrl: string;
  status: "ready" | "processing" | "done" | "failed";
  result?: { blob: Blob; url: string; width: number; height: number; filename: string };
  origDims?: { width: number; height: number };
  error?: string;
}

const uid = () => Math.random().toString(36).slice(2);

export const ImageCompressor = () => {
  const downloadWithAd = useDownloadWithAd();
  const [items, setItems] = useState<Item[]>([]);
  const [level, setLevel] = useState<CompressionLevel>("medium");
  const [customQuality, setCustomQuality] = useState(75);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("original");
  const [resizeMode, setResizeMode] = useState<ResizeMode>("none");
  const [resizePercent, setResizePercent] = useState(75);
  const [resizeWidth, setResizeWidth] = useState(1920);
  const [resizeHeight, setResizeHeight] = useState(1080);
  const [keepAspect, setKeepAspect] = useState(true);
  const [targetEnabled, setTargetEnabled] = useState(false);
  const [targetValue, setTargetValue] = useState(500);
  const [targetUnit, setTargetUnit] = useState<"KB" | "MB">("KB");
  const [removeMetadata, setRemoveMetadata] = useState(true);
  const [processing, setProcessing] = useState(false);

  const options: ImageCompressOptions = useMemo(
    () => ({
      level,
      quality: customQuality / 100,
      outputFormat,
      resize: {
        mode: resizeMode,
        percent: resizePercent,
        width: resizeWidth,
        height: resizeHeight,
        keepAspect,
      },
      targetSize: {
        enabled: targetEnabled,
        bytes: targetValue * (targetUnit === "MB" ? 1024 * 1024 : 1024),
      },
      removeMetadata,
    }),
    [
      level,
      customQuality,
      outputFormat,
      resizeMode,
      resizePercent,
      resizeWidth,
      resizeHeight,
      keepAspect,
      targetEnabled,
      targetValue,
      targetUnit,
      removeMetadata,
    ]
  );

  const addFiles = async (files: File[]) => {
    const next: Item[] = files.map((file) => ({
      id: uid(),
      file,
      previewUrl: URL.createObjectURL(file),
      status: "ready",
    }));
    setItems((prev) => [...prev, ...next]);
    for (const it of next) {
      const img = new Image();
      img.onload = () => {
        setItems((prev) =>
          prev.map((x) =>
            x.id === it.id
              ? { ...x, origDims: { width: img.naturalWidth, height: img.naturalHeight } }
              : x
          )
        );
      };
      img.src = it.previewUrl;
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.result?.url) URL.revokeObjectURL(target.result.url);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const reset = () => {
    items.forEach((i) => {
      i.result?.url && URL.revokeObjectURL(i.result.url);
      i.previewUrl && URL.revokeObjectURL(i.previewUrl);
    });
    setItems([]);
  };

  const compressAll = async () => {
    if (items.length === 0) return;
    setProcessing(true);
    for (const it of items) {
      if (it.status === "done") continue;
      setItems((prev) =>
        prev.map((x) => (x.id === it.id ? { ...x, status: "processing" } : x))
      );
      try {
        const res = await compressImage(it.file, options);
        const url = URL.createObjectURL(res.blob);
        setItems((prev) =>
          prev.map((x) =>
            x.id === it.id
              ? {
                  ...x,
                  status: "done",
                  result: {
                    blob: res.blob,
                    url,
                    width: res.width,
                    height: res.height,
                    filename: res.filename,
                  },
                }
              : x
          )
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Compression failed";
        setItems((prev) =>
          prev.map((x) =>
            x.id === it.id ? { ...x, status: "failed", error: msg } : x
          )
        );
        toast.error(`Failed: ${it.file.name}`);
      }
    }
    setProcessing(false);
  };

  const downloadOne = (it: Item) => {
    if (!it.result) return;
    downloadWithAd(() => {
      const a = document.createElement("a");
      a.href = it.result!.url;
      a.download = it.result!.filename;
      a.click();
    });
  };

  const downloadZip = async () => {
    const done = items.filter((i) => i.result);
    if (done.length === 0) return;
    const zip = new JSZip();
    for (const it of done) {
      zip.file(it.result!.filename, it.result!.blob);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    downloadWithAd(() => {
      const a = document.createElement("a");
      a.href = url;
      a.download = "compressed-images.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };

  const totals = useMemo(() => {
    const original = items.reduce((s, i) => s + i.file.size, 0);
    const compressed = items.reduce((s, i) => s + (i.result?.blob.size ?? 0), 0);
    const succ = items.filter((i) => i.status === "done").length;
    return { original, compressed, ...calculateReduction(original, compressed), succ };
  }, [items]);

  const allDone = items.length > 0 && items.every((i) => i.status === "done");

  return (
    <MediaCompressorLayout
      title="Picture Compressor"
      description="Compress JPG, PNG, WebP and more. Files are processed locally in your browser."
    >
      {items.length === 0 ? (
        <MediaUploadDropzone
          accept="image/*"
          multiple
          hint="JPG, PNG, WebP, GIF, AVIF"
          validate={(f) =>
            SUPPORTED_IMAGE_TYPES.includes(f.type) || f.type.startsWith("image/")
              ? null
              : "Please upload an image file (JPG, PNG, WebP)."
          }
          onFiles={addFiles}
        />
      ) : (
        <div className="grid lg:grid-cols-[360px_1fr] gap-6">
          <aside className="space-y-5 rounded-2xl border bg-card/60 p-5 h-fit lg:sticky lg:top-6">
            <div>
              <Label className="text-sm font-medium">Compression level</Label>
              <Select value={level} onValueChange={(v) => setLevel(v as CompressionLevel)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low — best quality (90%)</SelectItem>
                  <SelectItem value="medium">Medium — balanced (75%)</SelectItem>
                  <SelectItem value="high">High — smallest size (50%)</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
              {level === "custom" && (
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-muted-foreground mb-1">
                    <span>Quality</span>
                    <span className="font-medium text-foreground">{customQuality}%</span>
                  </div>
                  <Slider
                    value={[customQuality]}
                    onValueChange={([v]) => setCustomQuality(v)}
                    min={1}
                    max={100}
                  />
                </div>
              )}
            </div>

            <div>
              <Label className="text-sm font-medium">Output format</Label>
              <Select
                value={outputFormat}
                onValueChange={(v) => setOutputFormat(v as OutputFormat)}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="original">Keep original</SelectItem>
                  <SelectItem value="jpeg">JPG</SelectItem>
                  <SelectItem value="png">PNG</SelectItem>
                  <SelectItem value="webp">WebP</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium">Resize</Label>
              <Select value={resizeMode} onValueChange={(v) => setResizeMode(v as ResizeMode)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Keep original dimensions</SelectItem>
                  <SelectItem value="percent">By percentage</SelectItem>
                  <SelectItem value="width">By max width</SelectItem>
                  <SelectItem value="height">By max height</SelectItem>
                  <SelectItem value="exact">Exact size</SelectItem>
                </SelectContent>
              </Select>
              {resizeMode === "percent" && (
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-muted-foreground mb-1">
                    <span>Scale</span>
                    <span className="font-medium text-foreground">{resizePercent}%</span>
                  </div>
                  <Slider
                    value={[resizePercent]}
                    onValueChange={([v]) => setResizePercent(v)}
                    min={10}
                    max={100}
                  />
                </div>
              )}
              {resizeMode === "width" && (
                <Input
                  type="number"
                  className="mt-3"
                  value={resizeWidth}
                  min={1}
                  onChange={(e) => setResizeWidth(parseInt(e.target.value || "0", 10))}
                  placeholder="Max width (px)"
                />
              )}
              {resizeMode === "height" && (
                <Input
                  type="number"
                  className="mt-3"
                  value={resizeHeight}
                  min={1}
                  onChange={(e) => setResizeHeight(parseInt(e.target.value || "0", 10))}
                  placeholder="Max height (px)"
                />
              )}
              {resizeMode === "exact" && (
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="number"
                      value={resizeWidth}
                      onChange={(e) => setResizeWidth(parseInt(e.target.value || "0", 10))}
                      placeholder="Width"
                    />
                    <Input
                      type="number"
                      value={resizeHeight}
                      onChange={(e) => setResizeHeight(parseInt(e.target.value || "0", 10))}
                      placeholder="Height"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={keepAspect}
                      onCheckedChange={(v) => setKeepAspect(!!v)}
                    />
                    Keep aspect ratio
                  </label>
                </div>
              )}
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={targetEnabled}
                  onCheckedChange={(v) => setTargetEnabled(!!v)}
                />
                Try to compress under target size
              </label>
              {targetEnabled && (
                <div className="mt-2 grid grid-cols-[1fr_90px] gap-2">
                  <Input
                    type="number"
                    value={targetValue}
                    min={1}
                    onChange={(e) => setTargetValue(parseInt(e.target.value || "0", 10))}
                  />
                  <Select
                    value={targetUnit}
                    onValueChange={(v) => setTargetUnit(v as "KB" | "MB")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="KB">KB</SelectItem>
                      <SelectItem value="MB">MB</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div>
              <label className="flex items-start gap-2 text-sm font-medium">
                <Checkbox
                  className="mt-0.5"
                  checked={removeMetadata}
                  onCheckedChange={(v) => setRemoveMetadata(!!v)}
                />
                <span>
                  Remove metadata (EXIF, GPS, camera info)
                  <span className="block text-xs font-normal text-muted-foreground mt-0.5">
                    Stripped from output by default. Uncheck to preserve EXIF (JPEG → JPEG only).
                  </span>
                </span>
              </label>
            </div>


            <div className="pt-2 flex flex-col gap-2">
              <Button
                onClick={compressAll}
                disabled={processing || allDone}
                className="w-full"
                size="lg"
              >
                {processing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Compressing…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" /> Compress {items.length} image
                    {items.length === 1 ? "" : "s"}
                  </>
                )}
              </Button>
              <Button onClick={reset} variant="outline" disabled={processing}>
                <RotateCcw className="w-4 h-4 mr-2" /> Start over
              </Button>
            </div>
          </aside>

          <section className="space-y-4">
            <MediaUploadDropzone
              accept="image/*"
              multiple
              hint="Add more images"
              validate={(f) =>
                f.type.startsWith("image/") ? null : "Please upload an image file."
              }
              onFiles={addFiles}
            />

            {allDone && <PostProcessAdCard />}
            {allDone && items.length > 1 && (
              <div className="rounded-2xl border bg-card/60 p-4 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="font-medium">
                    {totals.succ} image{totals.succ === 1 ? "" : "s"} compressed
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {formatFileSize(totals.original)} → {formatFileSize(totals.compressed)} ·
                    saved {totals.percentage.toFixed(0)}%
                  </p>
                </div>
                <Button onClick={downloadZip}>
                  <Download className="w-4 h-4 mr-2" /> Download all as ZIP
                </Button>
              </div>
            )}

            <ul className="space-y-3">
              {items.map((it) => (
                <li
                  key={it.id}
                  className="rounded-2xl border bg-card/60 p-4 grid sm:grid-cols-[88px_1fr_auto] gap-4 items-center"
                >
                  <div className="w-22 h-22 sm:w-[88px] sm:h-[88px] rounded-lg overflow-hidden bg-muted flex items-center justify-center">
                    <img
                      src={it.result?.url ?? it.previewUrl}
                      alt={it.file.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium truncate">{it.file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {it.file.type || "image"} ·{" "}
                      {it.origDims
                        ? `${it.origDims.width}×${it.origDims.height} · `
                        : ""}
                      {formatFileSize(it.file.size)}
                      {it.result &&
                        ` → ${it.result.width}×${it.result.height} · ${formatFileSize(it.result.blob.size)}`}
                    </p>
                    {it.result && (
                      <BeforeAfterFileSize
                        className="mt-3"
                        original={it.file.size}
                        compressed={it.result.blob.size}
                      />
                    )}
                    {it.status === "failed" && (
                      <p className="text-sm text-destructive mt-2">{it.error}</p>
                    )}
                  </div>
                  <div className="flex sm:flex-col gap-2 sm:items-end">
                    {it.result ? (
                      <Button size="sm" onClick={() => downloadOne(it)}>
                        <Download className="w-4 h-4 mr-1.5" /> Download
                      </Button>
                    ) : it.status === "processing" ? (
                      <span className="text-xs text-muted-foreground inline-flex items-center">
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Processing
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Ready</span>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => removeItem(it.id)}
                      disabled={processing}
                      aria-label="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </MediaCompressorLayout>
  );
};
