import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Check, Copy, Download, FileAudio, Loader2, Mic, ShieldCheck, X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { MediaUploadDropzone } from "@/components/media/MediaUploadDropzone";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";
import { extractAudioChunks, buildSrt, type Segment } from "@/lib/audio-extract";
import { cn } from "@/lib/utils";

const LANGUAGES: { code: string; label: string }[] = [
  { code: "", label: "Auto-detect" },
  { code: "id", label: "Indonesian (Bahasa Indonesia)" },
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "ru", label: "Russian" },
  { code: "tr", label: "Turkish" },
  { code: "pl", label: "Polish" },
  { code: "ar", label: "Arabic" },
  { code: "hi", label: "Hindi" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese" },
  { code: "vi", label: "Vietnamese" },
  { code: "th", label: "Thai" },
  { code: "tl", label: "Filipino / Tagalog" },
  { code: "ms", label: "Malay" },
  { code: "uk", label: "Ukrainian" },
  { code: "sv", label: "Swedish" },
  { code: "no", label: "Norwegian" },
  { code: "fi", label: "Finnish" },
  { code: "da", label: "Danish" },
  { code: "cs", label: "Czech" },
  { code: "el", label: "Greek" },
  { code: "he", label: "Hebrew" },
  { code: "ro", label: "Romanian" },
  { code: "hu", label: "Hungarian" },
];

interface ApiResponse {
  text?: string;
  segments?: Segment[];
  language?: string;
}

type ChunkState = {
  index: number;
  status: "pending" | "active" | "done" | "error";
  ms?: number;
};

const MAX_BYTES = 200 * 1024 * 1024;

const fmtDuration = (ms: number) => {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
};

const VideoTranscript = () => {
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [detected, setDetected] = useState<string>("");
  const [chunks, setChunks] = useState<ChunkState[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const abortRef = useRef(false);

  useEffect(() => {
    document.title = "Video Transcript — StudentTools";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" }),
      );
    meta.setAttribute(
      "content",
      "Upload a video or audio file and get an accurate transcript in Indonesian, English and 25+ other languages.",
    );
  }, []);

  // Tick clock for live elapsed/ETA readouts while working.
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [busy]);

  const handleFiles = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) {
      toast.error("File too large (max 200 MB).");
      return;
    }
    setFile(f);
    setText("");
    setSegments([]);
    setDetected("");
    setChunks([]);
  };

  const updateChunk = (index: number, patch: Partial<ChunkState>) => {
    setChunks((prev) => prev.map((c) => (c.index === index ? { ...c, ...patch } : c)));
  };

  const transcribe = async () => {
    if (!file) return;
    setBusy(true);
    abortRef.current = false;
    setProgress(0);
    setText("");
    setSegments([]);
    setDetected("");
    setChunks([]);
    setStartedAt(Date.now());
    setNow(Date.now());

    let currentRatio = 0;
    const setR = (r: number) => {
      currentRatio = Math.max(currentRatio, r);
      setProgress(currentRatio);
    };

    try {
      setStage("Extracting audio…");
      const audioChunks = await extractAudioChunks(file, {
        onProgress: (msg, ratio) => {
          setStage(msg);
          setR(ratio * 0.25);
        },
      });

      if (!audioChunks.length) throw new Error("Could not extract audio from this file.");

      setChunks(
        audioChunks.map((c) => ({ index: c.index, status: "pending" as const })),
      );

      const allSegments: Segment[] = [];
      const allText: string[] = [];
      let detectedLang = "";

      for (let i = 0; i < audioChunks.length; i++) {
        if (abortRef.current) throw new Error("Cancelled");
        const c = audioChunks[i];
        setStage(`Transcribing part ${i + 1} of ${audioChunks.length}…`);
        updateChunk(c.index, { status: "active" });
        const chunkStart = Date.now();

        try {
          const form = new FormData();
          form.append("file", c.blob, `chunk_${i}.mp3`);
          if (language) form.append("language", language);

          const { data, error } = await supabase.functions.invoke<ApiResponse>(
            "transcribe-audio",
            { body: form },
          );

          if (error) {
            let details = error.message;
            const ctx = (error as unknown as { context?: { text?: () => Promise<string> } }).context;
            try {
              if (ctx?.text) details = await ctx.text();
            } catch { /* ignore */ }
            throw new Error(details || "Transcription failed");
          }

          if (data?.language && !detectedLang) detectedLang = data.language;
          if (data?.segments?.length) {
            for (const seg of data.segments) {
              allSegments.push({
                start: seg.start + c.offsetSeconds,
                end: seg.end + c.offsetSeconds,
                text: seg.text,
              });
            }
          }
          if (data?.text) allText.push(data.text.trim());

          updateChunk(c.index, {
            status: "done",
            ms: Date.now() - chunkStart,
          });
        } catch (err) {
          updateChunk(c.index, {
            status: "error",
            ms: Date.now() - chunkStart,
          });
          throw err;
        }

        setR(0.25 + (0.75 * (i + 1)) / audioChunks.length);
      }

      setText(allText.join("\n\n"));
      setSegments(allSegments);
      setDetected(detectedLang);
      setStage("Done");
      setProgress(1);
      toast.success("Transcript ready");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "Cancelled") toast.error(msg);
      setStage("");
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    abortRef.current = true;
    setStage("Cancelling…");
  };

  const copyText = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  const download = (name: string, mime: string, data: string) => {
    const blob = new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const baseName = useMemo(
    () => file?.name.replace(/\.[^.]+$/, "") || "transcript",
    [file],
  );

  const elapsed = startedAt ? now - startedAt : 0;
  const doneChunks = chunks.filter((c) => c.status === "done");
  const remaining = chunks.length - doneChunks.length;
  const avgMs =
    doneChunks.length > 0
      ? doneChunks.reduce((s, c) => s + (c.ms ?? 0), 0) / doneChunks.length
      : 0;
  const eta =
    doneChunks.length > 0 && remaining > 0
      ? avgMs * remaining
      : progress > 0.05
        ? (elapsed / progress) * (1 - progress)
        : 0;

  return (
    <div className="min-h-screen">
      <header className="container max-w-4xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">StudentTools</span>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full border bg-card/60 px-3 py-1.5 hover:border-primary/50 hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> All tools
        </Link>
      </header>

      <main className="container max-w-4xl pb-24 space-y-8">
        <section className="text-center space-y-4 pt-6 sm:pt-10">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <Mic className="w-4 h-4" /> Video Transcript
          </span>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight">
            Turn any video or audio into text
          </h1>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            Upload a video or audio file — we'll extract the audio in your browser and generate an
            accurate transcript in Indonesian, English and 25+ other languages.
          </p>
        </section>

        <section className="space-y-4">
          <MediaUploadDropzone
            accept="video/*,audio/*"
            multiple={false}
            hint="Video or audio — mp4, mov, webm, mkv, mp3, wav, m4a, ogg · up to 200 MB"
            onFiles={handleFiles}
          />

          {file && (
            <div className="glass rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <FileAudio className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-medium truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                </div>
              </div>
              <button
                onClick={() => setFile(null)}
                disabled={busy}
                className="text-xs text-muted-foreground hover:text-destructive transition-colors"
              >
                Remove
              </button>
            </div>
          )}

          <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
            <label className="block">
              <span className="text-sm font-medium">Spoken language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                disabled={busy}
                className="mt-1.5 w-full rounded-xl border bg-card/60 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code || "auto"} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            {!busy && (
              <Button
                onClick={transcribe}
                disabled={!file}
                variant="luxury"
                className="shine"
              >
                Transcribe
              </Button>
            )}
          </div>

          {busy && (
            <div className="glass rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{stage || "Working…"}</p>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums mt-0.5">
                    <span>Elapsed {fmtDuration(elapsed)}</span>
                    {eta > 500 && <span>· ETA ~{fmtDuration(eta)}</span>}
                    {chunks.length > 0 && (
                      <span>· {doneChunks.length}/{chunks.length} parts</span>
                    )}
                  </div>
                </div>
                <span className="text-sm font-semibold tabular-nums text-primary">
                  {Math.round(progress * 100)}%
                </span>
              </div>

              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.round(progress * 100)}%`,
                    background: "var(--gradient-primary)",
                  }}
                />
              </div>

              {chunks.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                  {chunks.map((c) => (
                    <div
                      key={c.index}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                        c.status === "pending" && "opacity-60",
                        c.status === "active" && "border-primary/60 bg-primary/5",
                        c.status === "done" && "border-success/40",
                        c.status === "error" && "border-destructive/60 bg-destructive/5",
                      )}
                    >
                      <span className="w-4 h-4 flex items-center justify-center shrink-0">
                        {c.status === "active" && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                        )}
                        {c.status === "done" && <Check className="w-3.5 h-3.5 text-success" />}
                        {c.status === "error" && <X className="w-3.5 h-3.5 text-destructive" />}
                        {c.status === "pending" && (
                          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50" />
                        )}
                      </span>
                      <span className="font-medium">Part {c.index + 1}</span>
                      <span className="ml-auto text-muted-foreground tabular-nums">
                        {c.ms ? fmtDuration(c.ms) : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={cancel}>
                  <X className="w-4 h-4" /> Cancel
                </Button>
              </div>
            </div>
          )}
        </section>

        {text && !busy && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight mr-auto">Transcript</h2>
              {detected && (
                <span className="text-xs uppercase tracking-wider text-muted-foreground">
                  Detected: {detected}
                </span>
              )}
              <Button variant="outline" size="sm" onClick={copyText}>
                <Copy className="w-4 h-4" /> Copy
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => download(`${baseName}.txt`, "text/plain;charset=utf-8", text)}
              >
                <Download className="w-4 h-4" /> .txt
              </Button>
              {segments.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    download(
                      `${baseName}.srt`,
                      "application/x-subrip;charset=utf-8",
                      buildSrt(segments),
                    )
                  }
                >
                  <Download className="w-4 h-4" /> .srt
                </Button>
              )}
            </div>

            <div className="glass rounded-2xl p-5 max-h-[60vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed">
              {text}
            </div>

            <PostProcessAdCard />
          </section>
        )}
      </main>
    </div>
  );
};

export default VideoTranscript;
