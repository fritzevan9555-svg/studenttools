import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Copy, Download, FileAudio, Loader2, Mic, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { MediaUploadDropzone } from "@/components/media/MediaUploadDropzone";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";
import { extractAudioChunks, buildSrt, type Segment } from "@/lib/audio-extract";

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

const MAX_BYTES = 200 * 1024 * 1024; // 200 MB soft cap

const VideoTranscript = () => {
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [detected, setDetected] = useState<string>("");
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
  };

  const transcribe = async () => {
    if (!file) return;
    setBusy(true);
    abortRef.current = false;
    setProgress(0);
    setText("");
    setSegments([]);
    setDetected("");

    try {
      setStage("Extracting audio…");
      const chunks = await extractAudioChunks(file, {
        onProgress: (msg, ratio) => {
          setStage(msg);
          setProgress(Math.max(progress, ratio));
        },
      });

      if (!chunks.length) throw new Error("Could not extract audio from this file.");

      const allSegments: Segment[] = [];
      const allText: string[] = [];
      let detectedLang = "";

      for (let i = 0; i < chunks.length; i++) {
        if (abortRef.current) throw new Error("Cancelled");
        const c = chunks[i];
        setStage(`Transcribing ${i + 1}/${chunks.length}…`);

        const form = new FormData();
        form.append("file", c.blob, `chunk_${i}.mp3`);
        if (language) form.append("language", language);

        const { data, error } = await supabase.functions.invoke<ApiResponse>(
          "transcribe-audio",
          { body: form },
        );

        if (error) {
          // Try to read structured error text
          let details = error.message;
          try {
            // @ts-expect-error - context may exist on FunctionsHttpError
            if (error.context) details = await error.context.text();
          } catch { /* ignore */ }
          throw new Error(details || "Transcription failed");
        }

        if (data?.language && !detectedLang) detectedLang = data.language;

        if (data?.segments && data.segments.length) {
          for (const seg of data.segments) {
            allSegments.push({
              start: seg.start + c.offsetSeconds,
              end: seg.end + c.offsetSeconds,
              text: seg.text,
            });
          }
        }
        if (data?.text) allText.push(data.text.trim());

        setProgress(0.25 + (0.75 * (i + 1)) / chunks.length);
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
    setBusy(false);
    setStage("");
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
    () => (file?.name.replace(/\.[^.]+$/, "") || "transcript"),
    [file],
  );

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
            {busy ? (
              <Button variant="outline" onClick={cancel}>
                Cancel
              </Button>
            ) : (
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
            <div className="glass rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>{stage || "Working…"}</span>
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                  {Math.round(progress * 100)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.round(progress * 100)}%`,
                    background: "var(--gradient-primary)",
                  }}
                />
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
