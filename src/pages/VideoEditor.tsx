import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Upload, Scissors, Layers, Type, Image as ImageIcon, RotateCw, Gauge,
  VolumeX, Download, Loader2, Trash2, Plus, Film, Sparkles, Sliders, Subtitles,
  Music, Video as VideoIcon, MonitorUp, Undo2, Redo2, Save, X,
} from "lucide-react";
import { fetchFile } from "@ffmpeg/util";
import { getFFmpeg } from "@/lib/ffmpeg-loader";
import { ensureFont } from "@/lib/ffmpeg-font";
import { parseSrt, escDraw, type SrtCue } from "@/lib/subtitles";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

// ----- Types ----------------------------------------------------------------

type Clip = { id: string; file: File; url: string; duration: number };

type TextAnim = "none" | "fade" | "slide" | "typewriter";
type TextOverlay = {
  id: string;
  text: string;
  x: number; y: number;
  fontSize: number;
  color: string;
  start: number; end: number;
  anim: TextAnim;
};

type ImageOverlay = { file: File; x: number; y: number; width: number } | null;

type Settings = {
  trimStart: number; trimEnd: number;
  speed: number; rotate: 0 | 90 | 180 | 270; mute: boolean;
  cropOn: boolean; crop: { x: number; y: number; w: number; h: number };
  // effects
  brightness: number; contrast: number; saturation: number;
  blur: number; sharpen: number; vignette: boolean;
  // audio
  volume: number; fadeIn: number; fadeOut: number;
  // overlays
  texts: TextOverlay[];
  image: ImageOverlay;
  // subtitles
  subs: SrtCue[]; subStyle: { fontSize: number; color: string; y: number };
};

type ExportSettings = {
  resolution: "source" | "480p" | "720p" | "1080p" | "4k";
  format: "mp4" | "webm";
  crf: number; // 0 best, 51 worst
};

const DEF: Settings = {
  trimStart: 0, trimEnd: 0,
  speed: 1, rotate: 0, mute: false,
  cropOn: false, crop: { x: 0, y: 0, w: 100, h: 100 },
  brightness: 0, contrast: 1, saturation: 1,
  blur: 0, sharpen: 0, vignette: false,
  volume: 1, fadeIn: 0, fadeOut: 0,
  texts: [],
  image: null,
  subs: [], subStyle: { fontSize: 36, color: "#ffffff", y: 88 },
};

const DEF_EXPORT: ExportSettings = { resolution: "source", format: "mp4", crf: 23 };

const RES_MAP: Record<ExportSettings["resolution"], string | null> = {
  source: null, "480p": "854:480", "720p": "1280:720",
  "1080p": "1920:1080", "4k": "3840:2160",
};

// ----- Helpers --------------------------------------------------------------

const fmt = (s: number) => {
  if (!isFinite(s)) return "00:00";
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m.toString().padStart(2, "0")}:${r.toFixed(1).padStart(4, "0")}`;
};

const probe = (file: File) =>
  new Promise<number>((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve(v.duration || 0);
    v.onerror = () => resolve(0);
    v.src = URL.createObjectURL(file);
  });

const uid = () => Math.random().toString(36).slice(2);

// Build the long video filter chain from settings, returning [vfChain, afChain]
const buildFilters = (s: Settings, exp: ExportSettings) => {
  const vf: string[] = [];

  if (s.cropOn) {
    vf.push(
      `crop=iw*${s.crop.w / 100}:ih*${s.crop.h / 100}:iw*${s.crop.x / 100}:ih*${s.crop.y / 100}`,
    );
  }
  if (s.rotate === 90) vf.push("transpose=1");
  else if (s.rotate === 180) vf.push("transpose=1,transpose=1");
  else if (s.rotate === 270) vf.push("transpose=2");

  // Color effects
  const eq = `eq=brightness=${s.brightness.toFixed(2)}:contrast=${s.contrast.toFixed(2)}:saturation=${s.saturation.toFixed(2)}`;
  vf.push(eq);
  if (s.blur > 0) vf.push(`boxblur=${s.blur}:${s.blur}`);
  if (s.sharpen > 0) vf.push(`unsharp=5:5:${s.sharpen.toFixed(2)}:5:5:0`);
  if (s.vignette) vf.push("vignette=PI/4");

  // Speed (video)
  if (s.speed !== 1) vf.push(`setpts=${(1 / s.speed).toFixed(4)}*PTS`);

  // Resolution
  const res = RES_MAP[exp.resolution];
  if (res) vf.push(`scale=${res}:force_original_aspect_ratio=decrease,pad=${res}:(ow-iw)/2:(oh-ih)/2`);

  // Animated text overlays
  for (const t of s.texts) {
    if (!t.text.trim()) continue;
    const txt = escDraw(t.text);
    const between = `between(t,${t.start.toFixed(2)},${t.end.toFixed(2)})`;
    const dur = Math.max(0.1, Math.min(0.6, (t.end - t.start) / 3));
    let xExpr = `(w-text_w)*${t.x / 100}`;
    let alpha = "1";
    if (t.anim === "fade") {
      alpha =
        `if(lt(t-${t.start},${dur}),(t-${t.start})/${dur},` +
        `if(gt(t,${t.end - dur}),(${t.end}-t)/${dur},1))`;
    } else if (t.anim === "slide") {
      xExpr = `if(lt(t-${t.start},${dur}),(w-text_w)*${t.x / 100}-(1-(t-${t.start})/${dur})*w,(w-text_w)*${t.x / 100})`;
    }
    if (t.anim === "typewriter") {
      // emit one drawtext per character revealed
      const chars = Array.from(t.text).slice(0, 50);
      const step = (t.end - t.start) / Math.max(1, chars.length * 1.5);
      for (let i = 1; i <= chars.length; i++) {
        const sub = escDraw(chars.slice(0, i).join(""));
        const cueStart = t.start + (i - 1) * step;
        const enable =
          i === chars.length
            ? `between(t,${cueStart.toFixed(2)},${t.end.toFixed(2)})`
            : `between(t,${cueStart.toFixed(2)},${(cueStart + step).toFixed(2)})`;
        vf.push(
          `drawtext=fontfile=font.ttf:text='${sub}':fontcolor=${t.color}:` +
          `fontsize=${t.fontSize}:x=${xExpr}:y=(h-text_h)*${t.y / 100}:` +
          `box=1:boxcolor=black@0.4:boxborderw=8:enable='${enable}'`,
        );
      }
    } else {
      vf.push(
        `drawtext=fontfile=font.ttf:text='${txt}':fontcolor=${t.color}:` +
        `fontsize=${t.fontSize}:x=${xExpr}:y=(h-text_h)*${t.y / 100}:` +
        `box=1:boxcolor=black@0.4:boxborderw=10:alpha='${alpha}':enable='${between}'`,
      );
    }
  }

  // Subtitles burn-in (one drawtext per cue)
  for (const cue of s.subs) {
    const enable = `between(t,${cue.start.toFixed(2)},${cue.end.toFixed(2)})`;
    vf.push(
      `drawtext=fontfile=font.ttf:text='${escDraw(cue.text)}':fontcolor=${s.subStyle.color}:` +
      `fontsize=${s.subStyle.fontSize}:x=(w-text_w)/2:y=(h-text_h)*${s.subStyle.y / 100}:` +
      `box=1:boxcolor=black@0.55:boxborderw=12:enable='${enable}'`,
    );
  }

  // Audio
  const af: string[] = [];
  if (!s.mute) {
    if (s.volume !== 1) af.push(`volume=${s.volume.toFixed(2)}`);
    if (s.fadeIn > 0) af.push(`afade=t=in:st=0:d=${s.fadeIn}`);
    if (s.fadeOut > 0) {
      const dur = (s.trimEnd - s.trimStart) / s.speed;
      af.push(`afade=t=out:st=${Math.max(0, dur - s.fadeOut).toFixed(2)}:d=${s.fadeOut}`);
    }
    if (s.speed !== 1) {
      let sp = s.speed;
      const parts: string[] = [];
      while (sp > 2) { parts.push("atempo=2"); sp /= 2; }
      while (sp < 0.5) { parts.push("atempo=0.5"); sp *= 2; }
      parts.push(`atempo=${sp.toFixed(4)}`);
      af.push(parts.join(","));
    }
  }
  return { vf, af };
};

// ----- Component ------------------------------------------------------------

const STORAGE_KEY = "videoeditor.settings.v1";

const VideoEditor = () => {
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [settingsMap, setSettingsMap] = useState<Record<string, Settings>>({});
  const [history, setHistory] = useState<Record<string, Settings[]>>({});
  const [future, setFuture] = useState<Record<string, Settings[]>>({});
  const [exportS, setExportS] = useState<ExportSettings>(DEF_EXPORT);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultName, setResultName] = useState("edited.mp4");
  const [mergeTransition, setMergeTransition] = useState<"none" | "fade" | "fadeblack">("none");
  const [transitionDur, setTransitionDur] = useState(0.8);
  const [recording, setRecording] = useState(false);
  const recRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const srtRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "Video Editor — StudentTools";
    const meta = document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute("content", "In-browser video editor: trim, merge with transitions, effects, animated text, subtitles, screen recording — runs locally.");
  }, []);

  const active = clips[activeIdx];
  const settings: Settings = useMemo(
    () => (active ? settingsMap[active.id] ?? { ...DEF, trimEnd: active.duration } : DEF),
    [active, settingsMap],
  );

  // Autosave (overlay/effect data only; not blobs)
  useEffect(() => {
    try {
      const slim: Record<string, Omit<Settings, "image">> = {};
      for (const [k, v] of Object.entries(settingsMap)) {
        const { image, ...rest } = v;
        slim[k] = rest;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ slim, exportS }));
    } catch {}
  }, [settingsMap, exportS]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.exportS) setExportS({ ...DEF_EXPORT, ...parsed.exportS });
    } catch {}
  }, []);

  const update = useCallback(
    (patch: Partial<Settings> | ((s: Settings) => Settings)) => {
      if (!active) return;
      setSettingsMap((prev) => {
        const cur = prev[active.id] ?? { ...DEF, trimEnd: active.duration };
        const next = typeof patch === "function" ? patch(cur) : { ...cur, ...patch };
        setHistory((h) => ({ ...h, [active.id]: [...(h[active.id] ?? []), cur].slice(-50) }));
        setFuture((f) => ({ ...f, [active.id]: [] }));
        return { ...prev, [active.id]: next };
      });
    },
    [active],
  );

  const undo = () => {
    if (!active) return;
    const stack = history[active.id] ?? [];
    if (!stack.length) return;
    const prev = stack[stack.length - 1];
    setSettingsMap((m) => {
      setFuture((f) => ({ ...f, [active.id]: [...(f[active.id] ?? []), m[active.id]] }));
      return { ...m, [active.id]: prev };
    });
    setHistory((h) => ({ ...h, [active.id]: stack.slice(0, -1) }));
  };
  const redo = () => {
    if (!active) return;
    const stack = future[active.id] ?? [];
    if (!stack.length) return;
    const next = stack[stack.length - 1];
    setSettingsMap((m) => {
      setHistory((h) => ({ ...h, [active.id]: [...(h[active.id] ?? []), m[active.id]] }));
      return { ...m, [active.id]: next };
    });
    setFuture((f) => ({ ...f, [active.id]: stack.slice(0, -1) }));
  };

  // --- Clip ops ---
  const addFiles = useCallback(async (files: File[]) => {
    const vids = files.filter((f) => f.type.startsWith("video/"));
    if (!vids.length) { toast.error("Please choose video files"); return; }
    const nc: Clip[] = [];
    for (const f of vids) {
      const d = await probe(f);
      const id = `${f.name}-${Date.now()}-${uid()}`;
      nc.push({ id, file: f, url: URL.createObjectURL(f), duration: d });
    }
    setClips((p) => [...p, ...nc]);
    setSettingsMap((m) => {
      const next = { ...m };
      for (const c of nc) next[c.id] = { ...DEF, trimEnd: c.duration };
      return next;
    });
  }, []);

  const removeClip = (id: string) => {
    setClips((p) => {
      const i = p.findIndex((c) => c.id === id);
      const next = p.filter((c) => c.id !== id);
      if (activeIdx >= next.length) setActiveIdx(Math.max(0, next.length - 1));
      else if (i < activeIdx) setActiveIdx(activeIdx - 1);
      return next;
    });
    setSettingsMap((m) => { const n = { ...m }; delete n[id]; return n; });
  };

  // --- FFmpeg runner ---
  const run = async (
    label: string,
    build: (ff: Awaited<ReturnType<typeof getFFmpeg>>) => Promise<{ outName: string; mime?: string; downloadName?: string }>,
  ) => {
    if (!clips.length) { toast.error("Upload a video first"); return; }
    setBusy(true); setProgress(0); setStage(label); setResultUrl(null);
    try {
      const ff = await getFFmpeg(() => {}, (p) => setProgress(Math.max(0, Math.min(1, p))));
      const { outName, mime = "video/mp4", downloadName } = await build(ff);
      const data = await ff.readFile(outName);
      const src = data as Uint8Array;
      const ab = new ArrayBuffer(src.byteLength);
      new Uint8Array(ab).set(src);
      const blob = new Blob([ab], { type: mime });
      setResultUrl(URL.createObjectURL(blob));
      setResultName(downloadName ?? outName);
      toast.success("Done — preview below");
    } catch (e) {
      console.error(e);
      toast.error("Processing failed: " + (e as Error).message);
    } finally {
      setBusy(false); setStage("");
    }
  };

  // --- Operations ---
  const doExport = () =>
    run("Rendering", async (ff) => {
      await ensureFont(ff);
      const inName = `in_${uid()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const { vf, af } = buildFilters(settings, exportS);

      const ext = exportS.format;
      const out = `out_${uid()}.${ext}`;
      const args: string[] = [];
      args.push("-ss", String(settings.trimStart), "-to", String(settings.trimEnd), "-i", inName);

      if (settings.image) {
        const imgName = `ovl_${uid()}.png`;
        await ff.writeFile(imgName, await fetchFile(settings.image.file));
        args.push("-i", imgName);
        // overlay then run vf via filter_complex
        const filterChain = vf.join(",");
        const fc =
          `[1:v]scale=iw*${settings.image.width / 100}:-1[ovl];` +
          `[0:v]${filterChain ? filterChain + "," : ""}null[base];` +
          `[base][ovl]overlay=(main_w-overlay_w)*${settings.image.x / 100}:(main_h-overlay_h)*${settings.image.y / 100}[v]`;
        args.push("-filter_complex", fc, "-map", "[v]");
        if (settings.mute) args.push("-an");
        else if (af.length) args.push("-map", "0:a?", "-af", af.join(","));
        else args.push("-map", "0:a?");
      } else {
        if (vf.length) args.push("-vf", vf.join(","));
        if (settings.mute) args.push("-an");
        else if (af.length) args.push("-af", af.join(","));
      }

      if (ext === "mp4") {
        args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", String(exportS.crf));
        if (!settings.mute) args.push("-c:a", "aac");
      } else {
        args.push("-c:v", "libvpx", "-b:v", "1M", "-crf", String(exportS.crf));
        if (!settings.mute) args.push("-c:a", "libvorbis");
      }
      args.push(out);
      await ff.exec(args);
      return { outName: out, mime: ext === "mp4" ? "video/mp4" : "video/webm" };
    });

  const doMerge = () =>
    run("Merging clips", async (ff) => {
      if (clips.length < 2) throw new Error("Need 2+ clips");
      const names: string[] = [];
      const durs: number[] = [];
      for (let i = 0; i < clips.length; i++) {
        const n = `c${i}.mp4`;
        await ff.writeFile(n, await fetchFile(clips[i].file));
        names.push(n);
        durs.push(clips[i].duration);
      }
      const args: string[] = [];
      names.forEach((n) => args.push("-i", n));
      let filter = "";
      if (mergeTransition === "none") {
        filter =
          names.map((_, i) => `[${i}:v:0][${i}:a:0]`).join("") +
          `concat=n=${names.length}:v=1:a=1[outv][outa]`;
      } else {
        // xfade chain
        const t = mergeTransition === "fade" ? "fade" : "fadeblack";
        let cur = "0:v";
        let curA = "0:a";
        let acc = 0;
        for (let i = 1; i < names.length; i++) {
          const offset = (acc += durs[i - 1] - transitionDur);
          const outV = i === names.length - 1 ? "outv" : `v${i}`;
          const outA = i === names.length - 1 ? "outa" : `a${i}`;
          filter +=
            `[${cur}][${i}:v]xfade=transition=${t}:duration=${transitionDur}:offset=${offset.toFixed(3)}[${outV}];` +
            `[${curA}][${i}:a]acrossfade=d=${transitionDur}[${outA}];`;
          cur = outV; curA = outA;
        }
        filter = filter.replace(/;$/, "");
      }
      const out = `merged_${uid()}.mp4`;
      args.push(
        "-filter_complex", filter,
        "-map", "[outv]", "-map", "[outa]",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-c:a", "aac", out,
      );
      await ff.exec(args);
      return { outName: out };
    });

  const doExtractAudio = (fmt: "mp3" | "wav") =>
    run(`Extracting ${fmt.toUpperCase()}`, async (ff) => {
      const inName = `in_${uid()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const out = `audio_${uid()}.${fmt}`;
      const args = ["-i", inName, "-vn"];
      if (fmt === "mp3") args.push("-c:a", "libmp3lame", "-q:a", "2");
      else args.push("-c:a", "pcm_s16le");
      args.push(out);
      await ff.exec(args);
      return { outName: out, mime: fmt === "mp3" ? "audio/mpeg" : "audio/wav", downloadName: out };
    });

  // --- Screen recording ---
  const startRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true, audio: true,
      });
      const mr = new MediaRecorder(stream, { mimeType: "video/webm" });
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: "video/webm" });
        const file = new File([blob], `recording-${Date.now()}.webm`, { type: "video/webm" });
        await addFiles([file]);
        toast.success("Recording added as a clip");
      };
      mr.start();
      recRef.current = { mr, chunks, stream };
      setRecording(true);
      stream.getVideoTracks()[0].onended = () => stopRecord();
    } catch (e) {
      toast.error("Recording cancelled");
    }
  };
  const stopRecord = () => {
    recRef.current?.mr.stop();
    recRef.current = null;
    setRecording(false);
  };

  const download = () => {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl; a.download = resultName; a.click();
  };

  // --- Text overlay helpers ---
  const addText = () =>
    update((s) => ({
      ...s,
      texts: [...s.texts, {
        id: uid(),
        text: "New caption",
        x: 50, y: 80, fontSize: 48, color: "#ffffff",
        start: 0, end: Math.min(3, s.trimEnd || 3),
        anim: "fade",
      }],
    }));
  const updateText = (id: string, patch: Partial<TextOverlay>) =>
    update((s) => ({ ...s, texts: s.texts.map((t) => t.id === id ? { ...t, ...patch } : t) }));
  const removeText = (id: string) =>
    update((s) => ({ ...s, texts: s.texts.filter((t) => t.id !== id) }));

  const loadSrt = async (file: File) => {
    const cues = parseSrt(await file.text());
    update({ subs: cues });
    toast.success(`Loaded ${cues.length} subtitle cues`);
  };

  // ----- UI ----------------------------------------------------------------

  return (
    <div className="min-h-screen">
      <header className="container max-w-7xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Back to tools
        </Link>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={undo} disabled={!active || !(history[active.id]?.length)}>
            <Undo2 className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={redo} disabled={!active || !(future[active.id]?.length)}>
            <Redo2 className="w-4 h-4" />
          </Button>
          <span className="hidden sm:inline-flex text-xs text-muted-foreground items-center gap-1">
            <Save className="w-3 h-3" /> Autosaved
          </span>
        </div>
      </header>

      <main className="container max-w-7xl pb-24">
        <section className="text-center pt-6">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <Film className="w-3.5 h-3.5" /> Video Editor
          </span>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mt-3">Edit videos in your browser</h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto mt-3">
            Trim, merge with transitions, color-grade, add animated text & subtitles, record your screen — all locally.
          </p>
        </section>

        <section className="mt-10 grid lg:grid-cols-[1fr_340px] gap-6">
          <div className="space-y-4">
            {/* Upload */}
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); addFiles(Array.from(e.dataTransfer.files)); }}
              className="rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer bg-card/50 hover:border-primary/50 transition-colors"
            >
              <Upload className="w-8 h-8 mx-auto mb-2 text-primary" />
              <p className="font-medium">Drop videos here or click to upload</p>
              <p className="text-sm text-muted-foreground mt-1">MP4, MOV, WebM · multiple files allowed</p>
              <input ref={fileRef} type="file" accept="video/*" multiple className="hidden"
                onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
            </div>

            {active && (
              <div className="rounded-2xl border bg-card/50 overflow-hidden">
                <video src={active.url} controls className="w-full max-h-[480px] bg-black" />
                <div className="p-3 text-xs text-muted-foreground flex justify-between">
                  <span className="truncate pr-2">{active.file.name}</span>
                  <span>{fmt(active.duration)}</span>
                </div>
              </div>
            )}

            {resultUrl && (
              <div className="rounded-2xl border-2 border-primary/30 bg-primary/5 overflow-hidden">
                <div className="p-3 flex justify-between items-center">
                  <span className="font-medium text-sm">Result</span>
                  <Button size="sm" onClick={download}>
                    <Download className="w-4 h-4" /> Download
                  </Button>
                </div>
                {resultUrl.includes("blob:") && resultName.match(/\.(mp3|wav)$/) ? (
                  <audio src={resultUrl} controls className="w-full" />
                ) : (
                  <video src={resultUrl} controls className="w-full max-h-[480px] bg-black" />
                )}
              </div>
            )}
          </div>

          {/* Clips & record */}
          <aside className="space-y-4">
            <div className="rounded-2xl border bg-card/50 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-medium text-sm flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> Clips ({clips.length})
                </h3>
                <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              {clips.length === 0 ? (
                <p className="text-xs text-muted-foreground">No clips yet.</p>
              ) : (
                <ul className="space-y-2 max-h-60 overflow-auto">
                  {clips.map((c, i) => (
                    <li key={c.id} onClick={() => setActiveIdx(i)}
                      className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-xs ${
                        i === activeIdx ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50"
                      }`}>
                      <span className="w-5 text-center text-muted-foreground">{i + 1}</span>
                      <span className="flex-1 truncate">{c.file.name}</span>
                      <span className="text-muted-foreground">{fmt(c.duration)}</span>
                      <button onClick={(e) => { e.stopPropagation(); removeClip(c.id); }}
                        className="text-muted-foreground hover:text-destructive">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {clips.length >= 2 && (
                <div className="mt-3 space-y-2 border-t pt-3">
                  <Label className="text-xs">Merge transition</Label>
                  <Select value={mergeTransition} onValueChange={(v) => setMergeTransition(v as any)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Cut (no transition)</SelectItem>
                      <SelectItem value="fade">Crossfade</SelectItem>
                      <SelectItem value="fadeblack">Fade through black</SelectItem>
                    </SelectContent>
                  </Select>
                  {mergeTransition !== "none" && (
                    <div>
                      <Label className="text-xs">Duration: {transitionDur.toFixed(1)}s</Label>
                      <Slider min={0.2} max={2} step={0.1} value={[transitionDur]} onValueChange={(v) => setTransitionDur(v[0])} />
                    </div>
                  )}
                  <Button onClick={doMerge} disabled={busy} className="w-full" size="sm">Merge all clips</Button>
                </div>
              )}
            </div>

            <div className="rounded-2xl border bg-card/50 p-4 space-y-2">
              <h3 className="font-medium text-sm flex items-center gap-1.5"><MonitorUp className="w-4 h-4" /> Screen record</h3>
              {!recording ? (
                <Button size="sm" onClick={startRecord} className="w-full">Start recording</Button>
              ) : (
                <Button size="sm" variant="destructive" onClick={stopRecord} className="w-full">
                  <X className="w-4 h-4" /> Stop & add as clip
                </Button>
              )}
            </div>
          </aside>
        </section>

        {busy && (
          <div className="mt-6 rounded-2xl border bg-card/70 p-4">
            <div className="flex items-center gap-2 text-sm mb-2">
              <Loader2 className="w-4 h-4 animate-spin text-primary" /> {stage}…
            </div>
            <Progress value={progress * 100} />
          </div>
        )}

        {active && (
          <section className="mt-8">
            <Tabs defaultValue="trim">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="trim"><Scissors className="w-4 h-4 mr-1" />Trim</TabsTrigger>
                <TabsTrigger value="transform"><Gauge className="w-4 h-4 mr-1" />Transform</TabsTrigger>
                <TabsTrigger value="effects"><Sparkles className="w-4 h-4 mr-1" />Effects</TabsTrigger>
                <TabsTrigger value="audio"><Music className="w-4 h-4 mr-1" />Audio</TabsTrigger>
                <TabsTrigger value="text"><Type className="w-4 h-4 mr-1" />Text</TabsTrigger>
                <TabsTrigger value="subs"><Subtitles className="w-4 h-4 mr-1" />Subtitles</TabsTrigger>
                <TabsTrigger value="image"><ImageIcon className="w-4 h-4 mr-1" />Image</TabsTrigger>
                <TabsTrigger value="export"><Download className="w-4 h-4 mr-1" />Export</TabsTrigger>
              </TabsList>

              {/* TRIM */}
              <TabsContent value="trim" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div>
                  <Label>Start: {fmt(settings.trimStart)}</Label>
                  <Slider min={0} max={active.duration} step={0.1} value={[settings.trimStart]}
                    onValueChange={(v) => update({ trimStart: Math.min(v[0], settings.trimEnd - 0.1) })} />
                </div>
                <div>
                  <Label>End: {fmt(settings.trimEnd)}</Label>
                  <Slider min={0} max={active.duration} step={0.1} value={[settings.trimEnd]}
                    onValueChange={(v) => update({ trimEnd: Math.max(v[0], settings.trimStart + 0.1) })} />
                </div>
                <p className="text-xs text-muted-foreground">Trim is always applied during Export.</p>
              </TabsContent>

              {/* TRANSFORM */}
              <TabsContent value="transform" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <Label>Speed: {settings.speed.toFixed(2)}×</Label>
                    <Slider min={0.25} max={4} step={0.05} value={[settings.speed]} onValueChange={(v) => update({ speed: v[0] })} />
                  </div>
                  <div>
                    <Label className="flex items-center gap-2"><RotateCw className="w-4 h-4" />Rotation</Label>
                    <div className="flex gap-2 mt-2">
                      {[0, 90, 180, 270].map((r) => (
                        <Button key={r} size="sm" variant={settings.rotate === r ? "default" : "outline"}
                          onClick={() => update({ rotate: r as any })}>{r}°</Button>
                      ))}
                    </div>
                  </div>
                  <Button variant={settings.mute ? "default" : "outline"} onClick={() => update({ mute: !settings.mute })} className="w-fit">
                    <VolumeX className="w-4 h-4" /> {settings.mute ? "Audio muted" : "Mute audio"}
                  </Button>
                  <Button variant={settings.cropOn ? "default" : "outline"} onClick={() => update({ cropOn: !settings.cropOn })} className="w-fit">
                    {settings.cropOn ? "Crop enabled" : "Enable crop"}
                  </Button>
                </div>
                {settings.cropOn && (
                  <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t">
                    <div><Label>X: {settings.crop.x}%</Label><Slider min={0} max={90} step={1} value={[settings.crop.x]} onValueChange={(v) => update({ crop: { ...settings.crop, x: v[0] } })} /></div>
                    <div><Label>Y: {settings.crop.y}%</Label><Slider min={0} max={90} step={1} value={[settings.crop.y]} onValueChange={(v) => update({ crop: { ...settings.crop, y: v[0] } })} /></div>
                    <div><Label>Width: {settings.crop.w}%</Label><Slider min={10} max={100} step={1} value={[settings.crop.w]} onValueChange={(v) => update({ crop: { ...settings.crop, w: v[0] } })} /></div>
                    <div><Label>Height: {settings.crop.h}%</Label><Slider min={10} max={100} step={1} value={[settings.crop.h]} onValueChange={(v) => update({ crop: { ...settings.crop, h: v[0] } })} /></div>
                  </div>
                )}
              </TabsContent>

              {/* EFFECTS */}
              <TabsContent value="effects" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <div><Label>Brightness: {settings.brightness.toFixed(2)}</Label>
                    <Slider min={-1} max={1} step={0.05} value={[settings.brightness]} onValueChange={(v) => update({ brightness: v[0] })} /></div>
                  <div><Label>Contrast: {settings.contrast.toFixed(2)}</Label>
                    <Slider min={0} max={2} step={0.05} value={[settings.contrast]} onValueChange={(v) => update({ contrast: v[0] })} /></div>
                  <div><Label>Saturation: {settings.saturation.toFixed(2)}</Label>
                    <Slider min={0} max={3} step={0.05} value={[settings.saturation]} onValueChange={(v) => update({ saturation: v[0] })} /></div>
                  <div><Label>Blur: {settings.blur}</Label>
                    <Slider min={0} max={20} step={1} value={[settings.blur]} onValueChange={(v) => update({ blur: v[0] })} /></div>
                  <div><Label>Sharpen: {settings.sharpen.toFixed(2)}</Label>
                    <Slider min={0} max={2} step={0.1} value={[settings.sharpen]} onValueChange={(v) => update({ sharpen: v[0] })} /></div>
                  <Button variant={settings.vignette ? "default" : "outline"} onClick={() => update({ vignette: !settings.vignette })} className="w-fit">
                    Vignette {settings.vignette ? "on" : "off"}
                  </Button>
                </div>
                <div className="border-t pt-3 flex flex-wrap gap-2">
                  <span className="text-xs text-muted-foreground self-center mr-2">Presets:</span>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0.1, contrast: 1.2, saturation: 1.3 })}>Vivid</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0, contrast: 1, saturation: 0 })}>B&amp;W</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0.05, contrast: 0.95, saturation: 0.7, vignette: true })}>Vintage</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0, contrast: 1.1, saturation: 0.8 })}>Film</Button>
                  <Button size="sm" variant="ghost" onClick={() => update({ brightness: 0, contrast: 1, saturation: 1, blur: 0, sharpen: 0, vignette: false })}>Reset</Button>
                </div>
              </TabsContent>

              {/* AUDIO */}
              <TabsContent value="audio" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-3 gap-5">
                  <div><Label>Volume: {Math.round(settings.volume * 100)}%</Label>
                    <Slider min={0} max={3} step={0.05} value={[settings.volume]} onValueChange={(v) => update({ volume: v[0] })} /></div>
                  <div><Label>Fade in: {settings.fadeIn.toFixed(1)}s</Label>
                    <Slider min={0} max={5} step={0.1} value={[settings.fadeIn]} onValueChange={(v) => update({ fadeIn: v[0] })} /></div>
                  <div><Label>Fade out: {settings.fadeOut.toFixed(1)}s</Label>
                    <Slider min={0} max={5} step={0.1} value={[settings.fadeOut]} onValueChange={(v) => update({ fadeOut: v[0] })} /></div>
                </div>
                <div className="border-t pt-4 space-y-2">
                  <Label className="text-sm">Extract audio from this clip</Label>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => doExtractAudio("mp3")} disabled={busy}>Export MP3</Button>
                    <Button size="sm" variant="outline" onClick={() => doExtractAudio("wav")} disabled={busy}>Export WAV</Button>
                  </div>
                </div>
              </TabsContent>

              {/* TEXT */}
              <TabsContent value="text" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-muted-foreground">{settings.texts.length} text overlay(s)</p>
                  <Button size="sm" onClick={addText}><Plus className="w-4 h-4" /> Add text</Button>
                </div>
                <div className="space-y-4">
                  {settings.texts.map((t) => (
                    <div key={t.id} className="rounded-xl border p-4 space-y-3 bg-background/40">
                      <div className="flex gap-2">
                        <Input value={t.text} onChange={(e) => updateText(t.id, { text: e.target.value })} placeholder="Caption" />
                        <Button size="icon" variant="ghost" onClick={() => removeText(t.id)}><Trash2 className="w-4 h-4" /></Button>
                      </div>
                      <div className="grid sm:grid-cols-4 gap-3 text-xs">
                        <div><Label className="text-xs">Animation</Label>
                          <Select value={t.anim} onValueChange={(v) => updateText(t.id, { anim: v as TextAnim })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">None</SelectItem>
                              <SelectItem value="fade">Fade</SelectItem>
                              <SelectItem value="slide">Slide in</SelectItem>
                              <SelectItem value="typewriter">Typewriter</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div><Label className="text-xs">Color</Label>
                          <input type="color" value={t.color} onChange={(e) => updateText(t.id, { color: e.target.value })} className="h-8 w-full rounded border" /></div>
                        <div><Label className="text-xs">Start: {t.start.toFixed(1)}s</Label>
                          <Slider min={0} max={active.duration} step={0.1} value={[t.start]} onValueChange={(v) => updateText(t.id, { start: v[0] })} /></div>
                        <div><Label className="text-xs">End: {t.end.toFixed(1)}s</Label>
                          <Slider min={0} max={active.duration} step={0.1} value={[t.end]} onValueChange={(v) => updateText(t.id, { end: v[0] })} /></div>
                        <div><Label className="text-xs">X: {t.x}%</Label>
                          <Slider min={0} max={100} step={1} value={[t.x]} onValueChange={(v) => updateText(t.id, { x: v[0] })} /></div>
                        <div><Label className="text-xs">Y: {t.y}%</Label>
                          <Slider min={0} max={100} step={1} value={[t.y]} onValueChange={(v) => updateText(t.id, { y: v[0] })} /></div>
                        <div className="sm:col-span-2"><Label className="text-xs">Font size: {t.fontSize}px</Label>
                          <Slider min={12} max={144} step={2} value={[t.fontSize]} onValueChange={(v) => updateText(t.id, { fontSize: v[0] })} /></div>
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>

              {/* SUBTITLES */}
              <TabsContent value="subs" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div className="flex items-center gap-3">
                  <Button variant="outline" onClick={() => srtRef.current?.click()}>
                    <Upload className="w-4 h-4" /> {settings.subs.length ? `Loaded ${settings.subs.length} cues — replace` : "Load .srt"}
                  </Button>
                  {settings.subs.length > 0 && (
                    <Button variant="ghost" size="sm" onClick={() => update({ subs: [] })}>Clear</Button>
                  )}
                  <input ref={srtRef} type="file" accept=".srt,text/plain" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSrt(f); e.target.value = ""; }} />
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                  <div><Label className="text-xs">Font size: {settings.subStyle.fontSize}</Label>
                    <Slider min={16} max={96} step={2} value={[settings.subStyle.fontSize]} onValueChange={(v) => update({ subStyle: { ...settings.subStyle, fontSize: v[0] } })} /></div>
                  <div><Label className="text-xs">Y position: {settings.subStyle.y}%</Label>
                    <Slider min={50} max={95} step={1} value={[settings.subStyle.y]} onValueChange={(v) => update({ subStyle: { ...settings.subStyle, y: v[0] } })} /></div>
                  <div><Label className="text-xs">Color</Label>
                    <input type="color" value={settings.subStyle.color} onChange={(e) => update({ subStyle: { ...settings.subStyle, color: e.target.value } })} className="h-8 w-full rounded border" /></div>
                </div>
                {settings.subs.length > 0 && (
                  <div className="text-xs text-muted-foreground max-h-32 overflow-auto border rounded p-2">
                    {settings.subs.slice(0, 5).map((c, i) => (
                      <div key={i}>{fmt(c.start)} → {fmt(c.end)} · {c.text}</div>
                    ))}
                    {settings.subs.length > 5 && <div>… +{settings.subs.length - 5} more</div>}
                  </div>
                )}
              </TabsContent>

              {/* IMAGE */}
              <TabsContent value="image" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => imgRef.current?.click()}>
                    <ImageIcon className="w-4 h-4" /> {settings.image ? settings.image.file.name : "Pick image overlay"}
                  </Button>
                  {settings.image && <Button variant="ghost" size="sm" onClick={() => update({ image: null })}>Remove</Button>}
                  <input ref={imgRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) update({ image: { file: f, x: 50, y: 10, width: 25 } }); e.target.value = ""; }} />
                </div>
                {settings.image && (
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div><Label>X: {settings.image.x}%</Label><Slider min={0} max={100} step={1} value={[settings.image.x]} onValueChange={(v) => update({ image: { ...settings.image!, x: v[0] } })} /></div>
                    <div><Label>Y: {settings.image.y}%</Label><Slider min={0} max={100} step={1} value={[settings.image.y]} onValueChange={(v) => update({ image: { ...settings.image!, y: v[0] } })} /></div>
                    <div><Label>Width: {settings.image.width}%</Label><Slider min={5} max={100} step={1} value={[settings.image.width]} onValueChange={(v) => update({ image: { ...settings.image!, width: v[0] } })} /></div>
                  </div>
                )}
              </TabsContent>

              {/* EXPORT */}
              <TabsContent value="export" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <Label>Resolution</Label>
                    <Select value={exportS.resolution} onValueChange={(v) => setExportS({ ...exportS, resolution: v as any })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="source">Source</SelectItem>
                        <SelectItem value="480p">480p</SelectItem>
                        <SelectItem value="720p">720p HD</SelectItem>
                        <SelectItem value="1080p">1080p Full HD</SelectItem>
                        <SelectItem value="4k">4K UHD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Format</Label>
                    <Select value={exportS.format} onValueChange={(v) => setExportS({ ...exportS, format: v as any })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mp4">MP4 (H.264)</SelectItem>
                        <SelectItem value="webm">WebM (VP8)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Quality (CRF {exportS.crf})</Label>
                    <Slider min={15} max={35} step={1} value={[exportS.crf]} onValueChange={(v) => setExportS({ ...exportS, crf: v[0] })} />
                    <p className="text-xs text-muted-foreground mt-1">Lower = higher quality, larger file.</p>
                  </div>
                </div>
                <Button onClick={doExport} disabled={busy} size="lg" className="w-full">
                  <Download className="w-4 h-4" /> Render & download
                </Button>
                <p className="text-xs text-muted-foreground">
                  Applies trim, transform, effects, audio, text overlays, image overlay, and subtitles in a single pass.
                </p>
              </TabsContent>
            </Tabs>
          </section>
        )}

        <section className="mt-12 rounded-2xl border bg-muted/30 p-5 text-xs text-muted-foreground">
          <p className="font-medium text-foreground mb-1">Not yet supported (would require a different architecture):</p>
          <p>
            Real-time multi-track timeline preview, WebGPU/WebCodecs hardware rendering, color wheels & curves,
            LUT import, audio EQ/compressor/reverb, keyframe animation system, 3D perspective, blend modes,
            chroma key, beat detection, noise reduction, ProRes/AV1/H.265 export.
          </p>
        </section>
      </main>
    </div>
  );
};

export default VideoEditor;
