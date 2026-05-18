import { useEffect, useState } from "react";
import { Loader2, Trash2, RotateCcw, Sparkles, Info, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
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
import { toast } from "sonner";

type ResolutionPreset = "original" | "1080" | "720" | "480" | "360";

interface Meta {
  duration: number;
  width: number;
  height: number;
  size: number;
  bitrate: number;
}

export const VideoCompressor = () => {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [level, setLevel] = useState<CompressionLevel>("medium");
  const [output, setOutput] = useState<"mp4" | "webm">("mp4");
  const [resolution, setResolution] = useState<ResolutionPreset>("original");
  const [framerate, setFramerate] = useState<"original" | "30" | "24" | "15">("original");
  const [audio, setAudio] = useState<"keep" | "compress" | "remove">("compress");
  const [targetEnabled, setTargetEnabled] = useState(false);
  const [targetMB, setTargetMB] = useState(50);

  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<{ url: string; size: number; filename: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [previewUrl, result]);

  const onFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    setResult(null);
    setError(null);
    setMeta(null);
    setMetaError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(f);
    setPreviewUrl(url);
    try {
      const m = await getVideoMetadata(f);
      setMeta(m);
    } catch (e) {
      setMetaError(
        e instanceof Error
          ? e.message
          : "Could not read video metadata. Try a different file."
      );
    }
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (result?.url) URL.revokeObjectURL(result.url);
    setFile(null);
    setPreviewUrl(null);
    setMeta(null);
    setResult(null);
    setError(null);
    setMetaError(null);
  };

  const compress = async () => {
    setProcessing(true);
    setError(null);
    // Honest behavior: real video compression requires ffmpeg.wasm or a backend.
    // Neither is currently wired up — show a clear message instead of faking it.
    await new Promise((r) => setTimeout(r, 600));
    setProcessing(false);
    setError(
      "Video compression requires a backend processor (FFmpeg) or ffmpeg.wasm in the browser. " +
        "The encoder isn't connected yet — your file was not modified. " +
        "Ask to enable server-side video compression to activate this feature."
    );
    toast.error("Video compression backend not connected");
  };

  return (
    <MediaCompressorLayout
      title="Video Compressor"
      description="Compress MP4, MOV, and WebM videos while balancing quality and file size."
    >
      {!file ? (
        <>
          <MediaUploadDropzone
            accept="video/*"
            hint="MP4, MOV, WebM · single file"
            validate={(f) =>
              f.type.startsWith("video/") ||
              SUPPORTED_VIDEO_TYPES.includes(f.type)
                ? null
                : "Please upload a video file (MP4, MOV, WebM)."
            }
            onFiles={onFiles}
          />
          <div className="mt-6 rounded-2xl border bg-card/60 p-5 flex gap-3">
            <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
            <div className="text-sm text-muted-foreground">
              <p className="font-medium text-foreground mb-1">About video compression</p>
              Large videos can take a long time to compress in the browser. For best results,
              connect a backend encoder (FFmpeg). The UI here lets you choose target settings;
              real encoding is performed once the encoder is connected.
            </div>
          </div>
        </>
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
                  <SelectItem value="low">Low — best quality</SelectItem>
                  <SelectItem value="medium">Medium — balanced</SelectItem>
                  <SelectItem value="high">High — smallest size</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium">Output format</Label>
              <Select value={output} onValueChange={(v) => setOutput(v as "mp4" | "webm")}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mp4">MP4 (H.264)</SelectItem>
                  <SelectItem value="webm">WebM (VP9)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium">Resolution</Label>
              <Select
                value={resolution}
                onValueChange={(v) => setResolution(v as ResolutionPreset)}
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
              <Select value={audio} onValueChange={(v) => setAudio(v as typeof audio)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="keep">Keep original</SelectItem>
                  <SelectItem value="compress">Compress (128 kbps)</SelectItem>
                  <SelectItem value="remove">Remove audio</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={targetEnabled}
                  onChange={(e) => setTargetEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-border"
                />
                Try to hit target file size
              </label>
              {targetEnabled && (
                <div className="mt-2 grid grid-cols-[1fr_70px] gap-2 items-center">
                  <Input
                    type="number"
                    min={1}
                    value={targetMB}
                    onChange={(e) => setTargetMB(parseInt(e.target.value || "0", 10))}
                  />
                  <span className="text-sm text-muted-foreground">MB</span>
                </div>
              )}
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <Button onClick={compress} disabled={processing} className="w-full" size="lg">
                {processing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Compressing…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" /> Compress video
                  </>
                )}
              </Button>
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

            {error && (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <p className="font-medium text-destructive mb-1">
                  Encoder not connected
                </p>
                <p className="text-muted-foreground">{error}</p>
              </div>
            )}

            {result && (
              <div className="rounded-2xl border bg-card/60 p-4 space-y-4">
                <BeforeAfterFileSize original={file.size} compressed={result.size} />
                <Button asChild>
                  <a href={result.url} download={result.filename}>
                    <Download className="w-4 h-4 mr-2" /> Download
                  </a>
                </Button>
              </div>
            )}
          </section>
        </div>
      )}
    </MediaCompressorLayout>
  );
};
