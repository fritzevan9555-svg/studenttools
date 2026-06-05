import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Trash2,
  RotateCcw,
  Sparkles,
  Info,
  Download,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input as TextInput } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { MediaCompressorLayout } from "./MediaCompressorLayout";
import { MediaUploadDropzone } from "./MediaUploadDropzone";
import { BeforeAfterFileSize } from "./BeforeAfterFileSize";
import {
  CompressionLevel,
  SUPPORTED_VIDEO_TYPES,
  formatDuration,
  formatFileSize,
  getVideoMetadata,
} from "@/lib/media-compress";
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeVideo,
  canEncodeAudio,
} from "mediabunny";
import { toast } from "sonner";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

type ResolutionPreset = "original" | "1080" | "720" | "480" | "360";
type OutputChoice = "auto" | "mp4" | "webm";

interface Meta {
  duration: number;
  width: number;
  height: number;
  size: number;
  bitrate: number;
}

interface Caps {
  mp4: boolean;
  webm: boolean;
}

const resolutionHeight = (r: ResolutionPreset): number | null =>
  r === "original" ? null : parseInt(r, 10);

function computeTargetSize(
  origW: number,
  origH: number,
  targetHeight: number | null,
): { w: number; h: number } {
  if (!targetHeight || origH <= targetHeight) return { w: origW, h: origH };
  const ratio = targetHeight / origH;
  // even dimensions required by most encoders
  const w = Math.max(2, Math.round((origW * ratio) / 2) * 2);
  const h = Math.max(2, Math.round(targetHeight / 2) * 2);
  return { w, h };
}

function autoVideoBitrate(
  height: number,
  level: CompressionLevel,
): number {
  // bits per second
  const base: Record<number, number> = {
    1080: 5_000_000,
    720: 3_000_000,
    480: 1_400_000,
    360: 700_000,
  };
  const closest = [1080, 720, 480, 360].reduce((p, c) =>
    Math.abs(c - height) < Math.abs(p - height) ? c : p,
  );
  let b = base[closest];
  if (level === "low") b = Math.round(b * 1.5);
  if (level === "high") b = Math.round(b * 0.6);
  return b;
}

export const VideoCompressor = () => {
  const downloadWithAd = useDownloadWithAd();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [caps, setCaps] = useState<Caps>({ mp4: false, webm: false });
  const [capsChecked, setCapsChecked] = useState(false);

  const [level, setLevel] = useState<CompressionLevel>("medium");
  const [output, setOutput] = useState<OutputChoice>("auto");
  const [resolution, setResolution] = useState<ResolutionPreset>("original");
  const [framerate, setFramerate] = useState<"original" | "30" | "24" | "15">(
    "original",
  );
  const [audio, setAudio] = useState<"keep" | "compress" | "remove">(
    "compress",
  );
  const [targetEnabled, setTargetEnabled] = useState(false);
  const [targetMB, setTargetMB] = useState(50);
  const [customBitrateEnabled, setCustomBitrateEnabled] = useState(false);
  const [customBitrateKbps, setCustomBitrateKbps] = useState(2500);
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<string>("");
  const [result, setResult] = useState<{
    url: string;
    size: number;
    filename: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const conversionRef = useRef<Conversion | null>(null);

  // Detect encoder capabilities once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [mp4, webm] = await Promise.all([
          canEncodeVideo("avc", { width: 1280, height: 720 }).catch(() => false),
          canEncodeVideo("vp9", { width: 1280, height: 720 }).catch(() => false),
        ]);
        if (!cancelled) {
          setCaps({ mp4: !!mp4, webm: !!webm });
          setCapsChecked(true);
        }
      } catch {
        if (!cancelled) setCapsChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (result?.url) URL.revokeObjectURL(result.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (result?.url) URL.revokeObjectURL(result.url);
    setFile(f);
    setResult(null);
    setError(null);
    setMeta(null);
    setMetaError(null);
    setProgress(0);
    setStage("");
    const url = URL.createObjectURL(f);
    setPreviewUrl(url);
    try {
      const m = await getVideoMetadata(f);
      setMeta(m);
      setTrimEnd(m.duration);
    } catch (e) {
      setMetaError(
        e instanceof Error
          ? e.message
          : "Could not read video metadata. Try a different file.",
      );
    }
  };

  const reset = () => {
    if (conversionRef.current) {
      conversionRef.current.cancel().catch(() => {});
      conversionRef.current = null;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (result?.url) URL.revokeObjectURL(result.url);
    setFile(null);
    setPreviewUrl(null);
    setMeta(null);
    setResult(null);
    setError(null);
    setMetaError(null);
    setProgress(0);
    setStage("");
    setProcessing(false);
    setTrimEnabled(false);
    setTrimStart(0);
    setTrimEnd(0);
  };

  const cancel = async () => {
    if (conversionRef.current) {
      await conversionRef.current.cancel().catch(() => {});
      toast("Cancelled");
    }
  };

  const compress = async () => {
    if (!file || !meta) return;
    setProcessing(true);
    setError(null);
    setResult(null);
    setProgress(0);
    setStage("Reading file");

    // Pick output format honestly based on capability.
    let chosen: "mp4" | "webm" | null = null;
    if (output === "mp4" && caps.mp4) chosen = "mp4";
    else if (output === "webm" && caps.webm) chosen = "webm";
    else if (output === "auto") chosen = caps.mp4 ? "mp4" : caps.webm ? "webm" : null;

    if (!chosen) {
      setProcessing(false);
      setError(
        "Your browser doesn't support MP4 (H.264) or WebM (VP9) encoding. Try a recent Chrome, Edge, or Safari.",
      );
      return;
    }

    const codec: "avc" | "vp9" = chosen === "mp4" ? "avc" : "vp9";
    const outputFormat =
      chosen === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat();

    // Resolution
    const presetH = resolutionHeight(resolution);
    const { w, h } = computeTargetSize(meta.width, meta.height, presetH);

    // Bitrate (bps)
    let videoBitrate = customBitrateEnabled
      ? Math.max(100_000, customBitrateKbps * 1000)
      : autoVideoBitrate(h, level);

    // Trim
    const trim = trimEnabled
      ? { start: Math.max(0, trimStart), end: Math.min(meta.duration, trimEnd) }
      : undefined;
    if (trim && !(trim.end > trim.start)) {
      setProcessing(false);
      setError("End time must be greater than start time.");
      return;
    }

    // Target size override
    if (targetEnabled && targetMB > 0) {
      const duration = trim ? trim.end - trim.start : meta.duration;
      const audioBps = audio === "remove" ? 0 : audio === "compress" ? 128_000 : 192_000;
      const totalBits = targetMB * 1024 * 1024 * 8;
      const calc = Math.floor(totalBits / Math.max(1, duration)) - audioBps;
      if (calc > 100_000) videoBitrate = calc;
    }

    // Verify the configured encode is actually possible
    const okVideo = await canEncodeVideo(codec, { width: w, height: h, bitrate: videoBitrate });
    if (!okVideo) {
      setProcessing(false);
      setError(
        `Your browser cannot encode ${codec.toUpperCase()} at ${w}x${h}. Try a smaller resolution or a different output format.`,
      );
      return;
    }

    try {
      setStage("Inspecting media");
      const input = new Input({
        formats: ALL_FORMATS,
        source: new BlobSource(file),
      });

      const out = new Output({
        format: outputFormat,
        target: new BufferTarget(),
      });

      setStage("Preparing encoder");
      const audioCodec = chosen === "mp4" ? "aac" : "opus";
      const audioBps =
        audio === "compress" ? 128_000 : audio === "keep" ? 192_000 : 0;
      const audioCanEncode =
        audio === "remove"
          ? true
          : await canEncodeAudio(audioCodec, { bitrate: audioBps || 128_000 }).catch(
              () => false,
            );

      const conversion = await Conversion.init({
        input,
        output: out,
        video: {
          width: w,
          height: h,
          fit: "contain",
          codec,
          bitrate: videoBitrate,
          ...(framerate !== "original" ? { frameRate: parseInt(framerate, 10) } : {}),
        },
        audio:
          audio === "remove" || !audioCanEncode
            ? { discard: true }
            : {
                codec: audioCodec,
                bitrate: audioBps,
                forceTranscode: audio === "compress",
              },
        ...(trim ? { trim } : {}),
      });

      if (!conversion.isValid) {
        const reasons = conversion.discardedTracks.map((t) => t.reason).join(", ");
        throw new Error(
          `Conversion not possible with these settings${reasons ? `: ${reasons}` : ""}.`,
        );
      }

      conversionRef.current = conversion;
      setStage("Compressing video");
      conversion.onProgress = (p) => {
        setProgress(Math.round(p * 100));
      };

      await conversion.execute();

      setStage("Preparing download");
      const buffer = (out.target as BufferTarget).buffer;
      if (!buffer) throw new Error("Output buffer is empty.");
      const mime = chosen === "mp4" ? "video/mp4" : "video/webm";
      const blob = new Blob([buffer], { type: mime });
      const base = file.name.replace(/\.[^.]+$/, "") || "video";
      const filename = `${base}-compressed.${chosen}`;
      const url = URL.createObjectURL(blob);
      setResult({ url, size: blob.size, filename });
      setStage("Done");
      setProgress(100);
      toast.success("Video compressed");
    } catch (e) {
      if (e instanceof ConversionCanceledError) {
        setError("Compression cancelled.");
      } else {
        const msg = e instanceof Error ? e.message : "Compression failed.";
        setError(msg);
        toast.error("Compression failed");
      }
    } finally {
      conversionRef.current = null;
      setProcessing(false);
    }
  };

  const mp4Disabled = capsChecked && !caps.mp4;
  const webmDisabled = capsChecked && !caps.webm;
  const noEncoders = capsChecked && !caps.mp4 && !caps.webm;

  return (
    <MediaCompressorLayout
      title="Video Compressor"
      description="Compress MP4, MOV, and WebM videos privately in your browser. Files never leave your device."
    >
      {!file ? (
        <>
          <MediaUploadDropzone
            accept="video/*"
            hint="MP4, MOV, WebM, MKV · single file"
            validate={(f) =>
              f.type.startsWith("video/") ||
              SUPPORTED_VIDEO_TYPES.includes(f.type)
                ? null
                : "Please upload a video file (MP4, MOV, WebM, MKV)."
            }
            onFiles={onFiles}
          />
          <div className="mt-6 rounded-2xl border bg-card/60 p-5 flex gap-3">
            <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
            <div className="text-sm text-muted-foreground">
              <p className="font-medium text-foreground mb-1">
                100% private, on-device
              </p>
              Your video is read, decoded, and re-encoded entirely in this
              browser using the WebCodecs API. Nothing is uploaded.
            </div>
          </div>
          {noEncoders && (
            <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <p className="font-medium text-destructive mb-1">
                No video encoder available
              </p>
              <p className="text-muted-foreground">
                Your browser does not expose MP4 (H.264) or WebM (VP9) encoding.
                Try a recent version of Chrome, Edge, or Safari.
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="grid lg:grid-cols-[360px_1fr] gap-6">
          <aside className="space-y-5 rounded-2xl border bg-card/60 p-5 h-fit lg:sticky lg:top-6">
            <div>
              <Label className="text-sm font-medium">Compression level</Label>
              <Select
                value={level}
                onValueChange={(v) => setLevel(v as CompressionLevel)}
                disabled={processing}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low — best quality</SelectItem>
                  <SelectItem value="medium">Medium — balanced</SelectItem>
                  <SelectItem value="high">High — smallest size</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium">Output format</Label>
              <Select
                value={output}
                onValueChange={(v) => setOutput(v as OutputChoice)}
                disabled={processing}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto (recommended)</SelectItem>
                  <SelectItem value="mp4" disabled={mp4Disabled}>
                    MP4 (H.264){mp4Disabled ? " — unsupported" : ""}
                  </SelectItem>
                  <SelectItem value="webm" disabled={webmDisabled}>
                    WebM (VP9){webmDisabled ? " — unsupported" : ""}
                  </SelectItem>
                </SelectContent>
              </Select>
              {capsChecked && (
                <p className="text-xs text-muted-foreground mt-1.5">
                  Detected:{" "}
                  {caps.mp4 ? "MP4 ✓" : "MP4 ✗"} · {caps.webm ? "WebM ✓" : "WebM ✗"}
                </p>
              )}
            </div>

            <div>
              <Label className="text-sm font-medium">Resolution</Label>
              <Select
                value={resolution}
                onValueChange={(v) => setResolution(v as ResolutionPreset)}
                disabled={processing}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="original">Keep original</SelectItem>
                  <SelectItem value="1080">1080p</SelectItem>
                  <SelectItem value="720">720p</SelectItem>
                  <SelectItem value="480">480p</SelectItem>
                  <SelectItem value="360">360p</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium">Frame rate</Label>
              <Select
                value={framerate}
                onValueChange={(v) => setFramerate(v as typeof framerate)}
                disabled={processing}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="original">Keep original</SelectItem>
                  <SelectItem value="30">30 fps</SelectItem>
                  <SelectItem value="24">24 fps</SelectItem>
                  <SelectItem value="15">15 fps</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium">Audio</Label>
              <Select
                value={audio}
                onValueChange={(v) => setAudio(v as typeof audio)}
                disabled={processing}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="keep">Keep original quality</SelectItem>
                  <SelectItem value="compress">Compress (128 kbps)</SelectItem>
                  <SelectItem value="remove">Remove audio</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={customBitrateEnabled}
                  onChange={(e) => setCustomBitrateEnabled(e.target.checked)}
                  disabled={processing}
                  className="w-4 h-4 rounded border-border"
                />
                Custom video bitrate
              </label>
              {customBitrateEnabled && (
                <div className="mt-2 grid grid-cols-[1fr_70px] gap-2 items-center">
                  <TextInput
                    type="number"
                    min={100}
                    value={customBitrateKbps}
                    onChange={(e) =>
                      setCustomBitrateKbps(parseInt(e.target.value || "0", 10))
                    }
                    disabled={processing}
                  />
                  <span className="text-sm text-muted-foreground">kbps</span>
                </div>
              )}
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={targetEnabled}
                  onChange={(e) => setTargetEnabled(e.target.checked)}
                  disabled={processing}
                  className="w-4 h-4 rounded border-border"
                />
                Target file size
              </label>
              {targetEnabled && (
                <div className="mt-2 grid grid-cols-[1fr_70px] gap-2 items-center">
                  <TextInput
                    type="number"
                    min={1}
                    value={targetMB}
                    onChange={(e) =>
                      setTargetMB(parseInt(e.target.value || "0", 10))
                    }
                    disabled={processing}
                  />
                  <span className="text-sm text-muted-foreground">MB</span>
                </div>
              )}
            </div>

            {meta && (
              <div>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={trimEnabled}
                    onChange={(e) => setTrimEnabled(e.target.checked)}
                    disabled={processing}
                    className="w-4 h-4 rounded border-border"
                  />
                  Trim video
                </label>
                {trimEnabled && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs text-muted-foreground">Start (s)</Label>
                      <TextInput
                        type="number"
                        min={0}
                        max={meta.duration}
                        step={0.1}
                        value={trimStart}
                        onChange={(e) =>
                          setTrimStart(parseFloat(e.target.value || "0"))
                        }
                        disabled={processing}
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">End (s)</Label>
                      <TextInput
                        type="number"
                        min={0}
                        max={meta.duration}
                        step={0.1}
                        value={trimEnd}
                        onChange={(e) =>
                          setTrimEnd(parseFloat(e.target.value || "0"))
                        }
                        disabled={processing}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
            <div>
              <label className="flex items-start gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked
                  disabled
                  className="w-4 h-4 mt-0.5 rounded border-border"
                />
                <span>
                  Remove metadata (GPS, device, timestamps)
                  <span className="block text-xs font-normal text-muted-foreground mt-0.5">
                    Always on. Re-encoding strips original container metadata for privacy.
                  </span>
                </span>
              </label>
            </div>


            <div className="pt-2 flex flex-col gap-2">
              {processing ? (
                <Button onClick={cancel} variant="destructive" className="w-full" size="lg">
                  <X className="w-4 h-4 mr-2" /> Cancel
                </Button>
              ) : (
                <Button
                  onClick={compress}
                  disabled={!meta || noEncoders}
                  className="w-full"
                  size="lg"
                >
                  <Sparkles className="w-4 h-4 mr-2" /> Compress video
                </Button>
              )}
              <Button onClick={reset} variant="outline" disabled={processing}>
                <RotateCcw className="w-4 h-4 mr-2" /> Start over
              </Button>
            </div>
          </aside>

          <section className="space-y-4">
            <div className="rounded-2xl border bg-card/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {file.type || "video"} · {formatFileSize(file.size)}
                    {meta &&
                      ` · ${formatDuration(meta.duration)} · ${meta.width}×${meta.height} · ~${Math.round(meta.bitrate / 1000)} kbps`}
                  </p>
                  {metaError && (
                    <p className="text-sm text-destructive mt-1">{metaError}</p>
                  )}
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={reset}
                  aria-label="Remove file"
                  disabled={processing}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              {previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  className="mt-4 w-full rounded-lg bg-black max-h-[480px]"
                />
              )}
            </div>

            {processing && (
              <div className="rounded-2xl border bg-card/60 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  {stage || "Working…"}
                </div>
                <Progress value={progress} />
                <p className="text-xs text-muted-foreground">{progress}%</p>
              </div>
            )}

            {error && (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <p className="font-medium text-destructive mb-1">
                  Compression failed
                </p>
                <p className="text-muted-foreground">{error}</p>
              </div>
            )}

            {result && !processing && (
              <div className="rounded-2xl border bg-card/60 p-4 space-y-4">
                <BeforeAfterFileSize original={file.size} compressed={result.size} />
                <video
                  src={result.url}
                  controls
                  className="w-full rounded-lg bg-black max-h-[360px]"
                />
                <Button
                  onClick={() => downloadWithAd(() => {
                    const a = document.createElement("a");
                    a.href = result.url;
                    a.download = result.filename;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                  })}
                >
                  <Download className="w-4 h-4 mr-2" /> Download {result.filename}
                </Button>
                <PostProcessAdCard />
              </div>
            )}

            <div className="rounded-2xl border bg-card/60 p-4 flex gap-3">
              <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground">
                Compression runs locally using your browser's WebCodecs encoder.
                Long or large videos may take a while — performance depends on
                your device.
              </p>
            </div>
          </section>
        </div>
      )}
    </MediaCompressorLayout>
  );
};
