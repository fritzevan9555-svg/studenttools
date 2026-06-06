import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Upload, Scissors, Layers, Type, Image as ImageIcon, RotateCw, Gauge,
  VolumeX, Download, Loader2, Trash2, Plus, Film, Sparkles, Subtitles,
  Music, MonitorUp, Undo2, Redo2, Save, X, Eraser, Keyboard, FileDown, FileUp,
  Wand2, PictureInPicture2, AudioWaveform, Repeat, FlipHorizontal,
} from "lucide-react";
import { fetchFile } from "@ffmpeg/util";
import { getFFmpeg, resetFFmpeg } from "@/lib/ffmpeg-loader";
import { ensureFont } from "@/lib/ffmpeg-font";
import { parseSrt, escDraw, type SrtCue } from "@/lib/subtitles";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExportProgress } from "@/components/ExportProgress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

// ----- Types ----------------------------------------------------------------

type Clip = { id: string; file: File; url: string; duration: number; width: number; height: number };

type TextAnim = "none" | "fade" | "slide" | "typewriter";
type TextOverlay = {
  id: string; text: string;
  x: number; y: number; fontSize: number; color: string;
  start: number; end: number; anim: TextAnim;
  shadow: boolean; outlineWidth: number; outlineColor: string;
};

type ImageOverlay = { file: File; x: number; y: number; width: number } | null;
type PipOverlay = { file: File; x: number; y: number; width: number; opacity: number } | null;

type ChromaKey = { on: boolean; color: string; similarity: number; blend: number; bg: string };

type ProFx = {
  gamma: number;          // 0.5 - 2.0 (1 = neutral)
  temperature: number;    // -100..100 (cool..warm)
  tint: number;           // -100..100 (green..magenta)
  vibrance: number;       // 0..2 (extra saturation on muted colors via saturation pre-scale)
  grain: number;          // 0..50 noise strength
  stabilize: boolean;     // deshake
  motionBlur: number;     // 0..8 tmix frames
  interpolate: boolean;   // minterpolate (smooth slow-mo)
  timecode: boolean;      // burn-in HH:MM:SS
};

type CreativeFx = {
  kenBurns: "off" | "zoomin" | "zoomout" | "panleft" | "panright";
  mirror: "off" | "h" | "v" | "both";
  edges: boolean;            // edgedetect artistic
  pixelate: number;          // 0..40 pixel size
  curves: "none" | "negative" | "vintage" | "lighter" | "darker" | "increase_contrast" | "color_negative";
  mask: "none" | "circle" | "roundedrect";
};

type AudioFx = {
  eqLow: number;     // dB -12..12
  eqMid: number;     // dB
  eqHigh: number;    // dB
  compress: boolean; // acompressor
  limiter: boolean;  // alimiter
  bass: number;      // bass=g
  treble: number;    // treble=g
  loudnorm: boolean; // EBU R128
  reverb: number;    // 0..1 wet
  pitch: number;     // semitones -12..12
};

type MusicTrack = {
  file: File | null;
  volume: number;     // 0..2
  fadeIn: number;
  fadeOut: number;
  duck: boolean;      // sidechain compression from main audio
  loop: boolean;
};

type Rotation = 0 | 90 | 180 | 270;

type Settings = {
  trimStart: number; trimEnd: number;
  speed: number; rotate: Rotation; mute: boolean;
  cropOn: boolean; crop: { x: number; y: number; w: number; h: number };
  brightness: number; contrast: number; saturation: number;
  blur: number; sharpen: number; vignette: boolean;
  hue: number; reverse: boolean;
  chromaKey: ChromaKey;
  volume: number; fadeIn: number; fadeOut: number; denoise: boolean;
  texts: TextOverlay[];
  image: ImageOverlay;
  pip: PipOverlay;
  subs: SrtCue[]; subStyle: { fontSize: number; color: string; y: number };
  pro: ProFx;
  afx: AudioFx;
  fx: CreativeFx;
  music: MusicTrack;
};

type ExportSettings = {
  resolution: "source" | "480p" | "720p" | "1080p" | "4k";
  format: "mp4" | "webm";
  crf: number;
  loopMode: "none" | "loop2" | "loop3" | "boomerang";
};

const DEF_PRO: ProFx = {
  gamma: 1, temperature: 0, tint: 0, vibrance: 1,
  grain: 0, stabilize: false, motionBlur: 0, interpolate: false, timecode: false,
};
const DEF_AFX: AudioFx = {
  eqLow: 0, eqMid: 0, eqHigh: 0, compress: false, limiter: false, bass: 0, treble: 0,
  loudnorm: false, reverb: 0, pitch: 0,
};
const DEF_FX: CreativeFx = {
  kenBurns: "off", mirror: "off", edges: false, pixelate: 0, curves: "none", mask: "none",
};
const DEF_MUSIC: MusicTrack = {
  file: null, volume: 0.5, fadeIn: 0.5, fadeOut: 1, duck: true, loop: true,
};

const DEF: Settings = {
  trimStart: 0, trimEnd: 0,
  speed: 1, rotate: 0, mute: false,
  cropOn: false, crop: { x: 0, y: 0, w: 100, h: 100 },
  brightness: 0, contrast: 1, saturation: 1,
  blur: 0, sharpen: 0, vignette: false,
  hue: 0, reverse: false,
  chromaKey: { on: false, color: "#00ff00", similarity: 0.2, blend: 0.1, bg: "#000000" },
  volume: 1, fadeIn: 0, fadeOut: 0, denoise: false,
  texts: [], image: null, pip: null,
  subs: [], subStyle: { fontSize: 36, color: "#ffffff", y: 88 },
  pro: DEF_PRO, afx: DEF_AFX, fx: DEF_FX, music: DEF_MUSIC,
};

const DEF_EXPORT: ExportSettings = { resolution: "source", format: "mp4", crf: 23, loopMode: "none" };

const ROTATIONS: Rotation[] = [0, 90, 180, 270];
const KEN_BURNS_OPTIONS: CreativeFx["kenBurns"][] = ["off", "zoomin", "zoomout", "panleft", "panright"];
const MIRROR_OPTIONS: CreativeFx["mirror"][] = ["off", "h", "v", "both"];
const CURVES_OPTIONS: CreativeFx["curves"][] = ["none", "lighter", "darker", "increase_contrast", "vintage", "negative", "color_negative"];
const MASK_OPTIONS: CreativeFx["mask"][] = ["none", "circle", "roundedrect"];
const RESOLUTION_OPTIONS: ExportSettings["resolution"][] = ["source", "480p", "720p", "1080p", "4k"];
const FORMAT_OPTIONS: ExportSettings["format"][] = ["mp4", "webm"];
const LOOP_OPTIONS: ExportSettings["loopMode"][] = ["none", "loop2", "loop3", "boomerang"];

const RES_MAP: Record<ExportSettings["resolution"], string | null> = {
  source: null, "480p": "854:480", "720p": "1280:720",
  "1080p": "1920:1080", "4k": "3840:2160",
};

const TRANSITIONS: { value: string; label: string }[] = [
  { value: "none", label: "Cut (no transition)" },
  { value: "fade", label: "Crossfade" },
  { value: "fadeblack", label: "Fade through black" },
  { value: "fadewhite", label: "Fade through white" },
  { value: "dissolve", label: "Dissolve" },
  { value: "wipeleft", label: "Wipe left" },
  { value: "wiperight", label: "Wipe right" },
  { value: "wipeup", label: "Wipe up" },
  { value: "wipedown", label: "Wipe down" },
  { value: "slideleft", label: "Slide left" },
  { value: "slideright", label: "Slide right" },
  { value: "circleopen", label: "Circle open" },
  { value: "circleclose", label: "Circle close" },
  { value: "pixelize", label: "Pixelize" },
  { value: "smoothleft", label: "Smooth left" },
];

// ----- Helpers --------------------------------------------------------------

const fmt = (s: number) => {
  if (!isFinite(s)) return "00:00";
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m.toString().padStart(2, "0")}:${r.toFixed(1).padStart(4, "0")}`;
};

const parseFfmpegTime = (message: string) => {
  const match = message.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
};

const probe = (file: File) =>
  new Promise<{ duration: number; width: number; height: number }>((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () =>
      resolve({ duration: v.duration || 0, width: v.videoWidth || 1280, height: v.videoHeight || 720 });
    v.onerror = () => resolve({ duration: 0, width: 1280, height: 720 });
    v.src = URL.createObjectURL(file);
  });

const uid = () => Math.random().toString(36).slice(2);

const hex = (c: string) => c.replace("#", "0x");

// Build vf list (does not include chromakey or image overlay — handled in filter_complex)
const buildVfList = (s: Settings, exp: ExportSettings): string[] => {
  const vf: string[] = [];
  if (s.cropOn) {
    vf.push(`crop=iw*${s.crop.w / 100}:ih*${s.crop.h / 100}:iw*${s.crop.x / 100}:ih*${s.crop.y / 100}`);
  }
  if (s.rotate === 90) vf.push("transpose=1");
  else if (s.rotate === 180) vf.push("transpose=1,transpose=1");
  else if (s.rotate === 270) vf.push("transpose=2");

  // Stabilization (single-pass deshake — quick & cheap)
  if (s.pro.stabilize) vf.push("deshake");

  // Color: combine eq (brightness/contrast/sat/gamma) + optional temperature/tint via colorbalance
  const sat = (s.saturation * Math.max(0.1, s.pro.vibrance)).toFixed(2);
  vf.push(`eq=brightness=${s.brightness.toFixed(2)}:contrast=${s.contrast.toFixed(2)}:saturation=${sat}:gamma=${s.pro.gamma.toFixed(2)}`);
  if (s.pro.temperature !== 0 || s.pro.tint !== 0) {
    const temp = s.pro.temperature / 100;
    const tint = s.pro.tint / 100;
    const rr = Math.max(0.5, Math.min(1.5, 1 + temp * 0.22 + Math.max(0, tint) * 0.08)).toFixed(3);
    const gg = Math.max(0.5, Math.min(1.5, 1 - Math.max(0, tint) * 0.16 + Math.max(0, -tint) * 0.16)).toFixed(3);
    const bb = Math.max(0.5, Math.min(1.5, 1 - temp * 0.22 + Math.max(0, tint) * 0.08)).toFixed(3);
    vf.push(`colorchannelmixer=rr=${rr}:gg=${gg}:bb=${bb}`);
  }
  if (s.hue !== 0) vf.push(`hue=h=${s.hue}`);

  // Curves preset
  if (s.fx.curves !== "none") vf.push(`curves=preset=${s.fx.curves}`);

  // Creative geometry
  if (s.fx.mirror === "h") vf.push("hflip");
  else if (s.fx.mirror === "v") vf.push("vflip");
  else if (s.fx.mirror === "both") vf.push("hflip,vflip");
  if (s.fx.edges) vf.push("edgedetect=mode=colormix:high=0.4");
  if (s.fx.pixelate > 0) {
    const p = s.fx.pixelate;
    vf.push(`scale=iw/${p}:ih/${p},scale=iw*${p}:ih*${p}:flags=neighbor`);
  }

  if (s.blur > 0) vf.push(`boxblur=${s.blur}:${s.blur}`);
  if (s.sharpen > 0) vf.push(`unsharp=5:5:${s.sharpen.toFixed(2)}:5:5:0`);
  if (s.pro.grain > 0) vf.push(`noise=alls=${s.pro.grain}:allf=t`);
  if (s.vignette) vf.push("vignette=PI/4");

  // Ken Burns / zoompan — clip-duration based, preserves source size
  if (s.fx.kenBurns !== "off") {
    const durF = Math.max(1, Math.round(((s.trimEnd - s.trimStart) / Math.max(0.1, s.speed)) * 25));
    // Render zoompan into a larger canvas first so we get smooth interpolation
    // (renders with a 2× pre-scale for smoother zoom; output kept at 720p, then RES_MAP scales if user picked one)
    if (s.fx.kenBurns === "zoomin")  vf.push(`scale=iw*2:ih*2,zoompan=z='min(zoom+0.0015,1.5)':d=${durF}:s=hd720:fps=25`);
    if (s.fx.kenBurns === "zoomout") vf.push(`scale=iw*2:ih*2,zoompan=z='if(eq(on,0),1.5,max(1.001,zoom-0.0015))':d=${durF}:s=hd720:fps=25`);
    if (s.fx.kenBurns === "panleft") vf.push(`scale=iw*2:ih*2,zoompan=z=1.3:x='iw*0.3-(on/${durF})*iw*0.3':y='ih*0.15':d=${durF}:s=hd720:fps=25`);
    if (s.fx.kenBurns === "panright")vf.push(`scale=iw*2:ih*2,zoompan=z=1.3:x='(on/${durF})*iw*0.3':y='ih*0.15':d=${durF}:s=hd720:fps=25`);
  }


  // Motion blur via frame mix
  if (s.pro.motionBlur > 0) {
    const f = Math.min(8, Math.max(2, s.pro.motionBlur));
    const weights = Array(f).fill(1).join(" ");
    vf.push(`tmix=frames=${f}:weights=${weights}`);
  }

  // Smooth slow-motion via optical-flow interpolation (only when slowing down)
  if (s.pro.interpolate && s.speed < 1) {
    vf.push(`minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`);
  }

  if (s.reverse) vf.push("reverse");
  if (s.speed !== 1) vf.push(`setpts=${(1 / s.speed).toFixed(4)}*PTS`);

  // Timecode burn-in (after speed so it shows clip time)
  if (s.pro.timecode) {
    vf.push(`drawtext=fontfile=font.ttf:timecode='00\\:00\\:00\\:00':rate=25:fontcolor=white:fontsize=24:box=1:boxcolor=black@0.5:boxborderw=6:x=20:y=20`);
  }


  const res = RES_MAP[exp.resolution];
  if (res) vf.push(`scale=${res}:force_original_aspect_ratio=decrease,pad=${res}:(ow-iw)/2:(oh-ih)/2`);

  for (const t of s.texts) {
    if (!t.text.trim()) continue;
    // Shadow toggle now actually controls whether the dark backdrop+shadow renders
    const shadow = t.shadow ? `:shadowcolor=black@0.7:shadowx=2:shadowy=2` : "";
    const box = t.shadow ? `:box=1:boxcolor=black@0.4:boxborderw=10` : "";
    const outline = t.outlineWidth > 0
      ? `:bordercolor=${t.outlineColor}:borderw=${t.outlineWidth}`
      : "";
    const txt = escDraw(t.text);
    const between = `between(t,${t.start.toFixed(2)},${t.end.toFixed(2)})`;
    const dur = Math.max(0.1, Math.min(0.6, (t.end - t.start) / 3));
    let xExpr = `(w-text_w)*${t.x / 100}`;
    let alpha = "1";
    if (t.anim === "fade") {
      alpha = `if(lt(t-${t.start},${dur}),(t-${t.start})/${dur},if(gt(t,${t.end - dur}),(${t.end}-t)/${dur},1))`;
    } else if (t.anim === "slide") {
      xExpr = `if(lt(t-${t.start},${dur}),(w-text_w)*${t.x / 100}-(1-(t-${t.start})/${dur})*w,(w-text_w)*${t.x / 100})`;
    }
    if (t.anim === "typewriter") {
      const chars = Array.from(t.text).slice(0, 50);
      const step = (t.end - t.start) / Math.max(1, chars.length * 1.5);
      for (let i = 1; i <= chars.length; i++) {
        const sub = escDraw(chars.slice(0, i).join(""));
        const cueStart = t.start + (i - 1) * step;
        const enable = i === chars.length
          ? `between(t,${cueStart.toFixed(2)},${t.end.toFixed(2)})`
          : `between(t,${cueStart.toFixed(2)},${(cueStart + step).toFixed(2)})`;
        vf.push(
          `drawtext=fontfile=font.ttf:text='${sub}':fontcolor=${t.color}:fontsize=${t.fontSize}` +
          `:x=${xExpr}:y=(h-text_h)*${t.y / 100}${shadow}${outline}${box}` +
          `:enable='${enable}'`,
        );
      }
    } else {
      vf.push(
        `drawtext=fontfile=font.ttf:text='${txt}':fontcolor=${t.color}:fontsize=${t.fontSize}` +
        `:x=${xExpr}:y=(h-text_h)*${t.y / 100}${shadow}${outline}${box}` +
        `:alpha='${alpha}':enable='${between}'`,
      );
    }
  }

  for (const cue of s.subs) {
    const enable = `between(t,${cue.start.toFixed(2)},${cue.end.toFixed(2)})`;
    vf.push(
      `drawtext=fontfile=font.ttf:text='${escDraw(cue.text)}':fontcolor=${s.subStyle.color}` +
      `:fontsize=${s.subStyle.fontSize}:x=(w-text_w)/2:y=(h-text_h)*${s.subStyle.y / 100}` +
      `:box=1:boxcolor=black@0.55:boxborderw=12:enable='${enable}'`,
    );
  }
  return vf;
};

const buildAfList = (s: Settings): string[] => {
  const af: string[] = [];
  if (s.mute) return af;
  if (s.denoise) af.push("afftdn=nr=12:nf=-25");
  // Pitch shift via asetrate trick (changes speed, then atempo to restore duration)
  if (s.afx.pitch !== 0) {
    const factor = Math.pow(2, s.afx.pitch / 12);
    af.push(`asetrate=44100*${factor.toFixed(4)},aresample=44100,atempo=${(1 / factor).toFixed(4)}`);
  }
  if (s.afx.reverb > 0) {
    const w = Math.max(0.05, Math.min(1, s.afx.reverb));
    af.push(`aecho=0.8:${w.toFixed(2)}:60|120|240:0.5|0.3|0.2`);
  }
  // 3-band EQ via equalizer biquads
  if (s.afx.eqLow !== 0) af.push(`equalizer=f=100:width_type=o:width=2:g=${s.afx.eqLow}`);
  if (s.afx.eqMid !== 0) af.push(`equalizer=f=1000:width_type=o:width=2:g=${s.afx.eqMid}`);
  if (s.afx.eqHigh !== 0) af.push(`equalizer=f=8000:width_type=o:width=2:g=${s.afx.eqHigh}`);
  if (s.afx.bass !== 0) af.push(`bass=g=${s.afx.bass}`);
  if (s.afx.treble !== 0) af.push(`treble=g=${s.afx.treble}`);
  if (s.afx.compress) af.push("acompressor=threshold=-18dB:ratio=4:attack=20:release=250:makeup=4");
  if (s.afx.limiter) af.push("alimiter=limit=0.95");
  if (s.volume !== 1) af.push(`volume=${s.volume.toFixed(2)}`);
  if (s.fadeIn > 0) af.push(`afade=t=in:st=0:d=${s.fadeIn}`);
  if (s.fadeOut > 0) {
    const dur = (s.trimEnd - s.trimStart) / s.speed;
    af.push(`afade=t=out:st=${Math.max(0, dur - s.fadeOut).toFixed(2)}:d=${s.fadeOut}`);
  }
  if (s.reverse) af.push("areverse");
  if (s.speed !== 1) {
    let sp = s.speed;
    const parts: string[] = [];
    while (sp > 2) { parts.push("atempo=2"); sp /= 2; }
    while (sp < 0.5) { parts.push("atempo=0.5"); sp *= 2; }
    parts.push(`atempo=${sp.toFixed(4)}`);
    af.push(parts.join(","));
  }
  if (s.afx.loudnorm) af.push("loudnorm=I=-16:TP=-1.5:LRA=11");
  return af;
};

// ----- Component ------------------------------------------------------------

const STORAGE_KEY = "videoeditor.settings.v2";

const VideoEditor = () => {
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [settingsMap, setSettingsMap] = useState<Record<string, Settings>>({});
  const [lutMap, setLutMap] = useState<Record<string, { name: string; text: string }>>({});
  const [history, setHistory] = useState<Record<string, Settings[]>>({});
  const [future, setFuture] = useState<Record<string, Settings[]>>({});
  const [exportS, setExportS] = useState<ExportSettings>(DEF_EXPORT);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultName, setResultName] = useState("edited.mp4");
  const [mergeTransition, setMergeTransition] = useState<string>("none");
  const [transitionDur, setTransitionDur] = useState(0.8);
  const [recording, setRecording] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const recRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream } | null>(null);
  const cancelRef = useRef(false);
  const ffRef = useRef<Awaited<ReturnType<typeof getFFmpeg>> | null>(null);

  const cancelExport = () => {
    if (!busy || cancelRef.current) return;
    cancelRef.current = true;
    try {
      ffRef.current?.terminate();
    } catch (e) {
      console.warn("ffmpeg terminate failed", e);
    }
    resetFFmpeg();
    ffRef.current = null;
    toast.message("Export canceled");
  };

  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const srtRef = useRef<HTMLInputElement>(null);
  const lutRef = useRef<HTMLInputElement>(null);
  const projRef = useRef<HTMLInputElement>(null);
  const musicRef = useRef<HTMLInputElement>(null);
  const pipRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    document.title = "Video Editor — StudentTools";
    const meta = document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute("content", "Browser-based video editor with chroma key, LUTs, transitions, animated text, subtitles, GIF & frame export.");
  }, []);

  const active = clips[activeIdx];
  const settings: Settings = useMemo(
    () => (active ? settingsMap[active.id] ?? { ...DEF, trimEnd: active.duration } : DEF),
    [active, settingsMap],
  );
  const activeLut = active ? lutMap[active.id] : undefined;

  // Autosave (slim — no blobs)
  useEffect(() => {
    try {
      const slim: Record<string, Omit<Settings, "image">> = {};
      for (const [k, v] of Object.entries(settingsMap)) {
        const { image, ...rest } = v;
        slim[k] = rest;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ slim, exportS, mergeTransition, transitionDur }));
    } catch (e) {
      console.warn("Could not autosave video editor settings", e);
    }
  }, [settingsMap, exportS, mergeTransition, transitionDur]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p?.exportS) setExportS({ ...DEF_EXPORT, ...p.exportS });
      if (p?.mergeTransition) setMergeTransition(p.mergeTransition);
      if (typeof p?.transitionDur === "number") setTransitionDur(p.transitionDur);
    } catch (e) {
      console.warn("Could not restore video editor settings", e);
    }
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

  const undo = useCallback(() => {
    if (!active) return;
    const stack = history[active.id] ?? [];
    if (!stack.length) return;
    const prev = stack[stack.length - 1];
    setSettingsMap((m) => {
      setFuture((f) => ({ ...f, [active.id]: [...(f[active.id] ?? []), m[active.id]] }));
      return { ...m, [active.id]: prev };
    });
    setHistory((h) => ({ ...h, [active.id]: stack.slice(0, -1) }));
  }, [active, history]);

  const redo = useCallback(() => {
    if (!active) return;
    const stack = future[active.id] ?? [];
    if (!stack.length) return;
    const next = stack[stack.length - 1];
    setSettingsMap((m) => {
      setHistory((h) => ({ ...h, [active.id]: [...(h[active.id] ?? []), m[active.id]] }));
      return { ...m, [active.id]: next };
    });
    setFuture((f) => ({ ...f, [active.id]: stack.slice(0, -1) }));
  }, [active, future]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      const v = videoRef.current;
      if (e.key === " " && v) {
        e.preventDefault();
        if (v.paused) v.play(); else v.pause();
      } else if (e.key === "ArrowLeft" && v) {
        e.preventDefault(); v.currentTime = Math.max(0, v.currentTime - (e.shiftKey ? 5 : 1));
      } else if (e.key === "ArrowRight" && v) {
        e.preventDefault(); v.currentTime = Math.min(v.duration, v.currentTime + (e.shiftKey ? 5 : 1));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault(); undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault(); redo();
      } else if (e.key.toLowerCase() === "m") {
        update({ mute: !settings.mute });
      } else if (e.key === "?") {
        setShortcutsOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, update, settings.mute]);

  // --- Clip ops ---
  const addFiles = useCallback(async (files: File[]) => {
    const vids = files.filter((f) => f.type.startsWith("video/"));
    if (!vids.length) { toast.error("Please choose video files"); return; }
    const nc: Clip[] = [];
    for (const f of vids) {
      const meta = await probe(f);
      const id = `${f.name}-${Date.now()}-${uid()}`;
      nc.push({ id, file: f, url: URL.createObjectURL(f), ...meta });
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
    setLutMap((m) => { const n = { ...m }; delete n[id]; return n; });
  };

  // --- FFmpeg runner ---
  const run = async (
    label: string,
    build: (ff: Awaited<ReturnType<typeof getFFmpeg>>) => Promise<{ outName: string; mime?: string; downloadName?: string }>,
  ) => {
    if (!clips.length) { toast.error("Upload a video first"); return; }
    cancelRef.current = false;
    setBusy(true); setProgress(0.02); setStage(`${label} — loading engine`); setResultUrl(null);
    const expectedSeconds = Math.max(
      0.1,
      label === "Merging clips"
        ? clips.reduce((sum, clip) => sum + clip.duration, 0)
        : (settings.trimEnd - settings.trimStart) / Math.max(settings.speed, 0.1),
    );
    let bestProgress = 0.02;
    let renderingStarted = false;
    const pushProgress = (next: number) => {
      bestProgress = Math.max(bestProgress, Math.max(0.02, Math.min(0.98, next)));
      setProgress(bestProgress);
    };
    const fallbackTimer = window.setInterval(() => {
      if (renderingStarted) pushProgress(Math.min(0.9, bestProgress + 0.002));
      else pushProgress(Math.min(0.16, bestProgress + 0.006));
    }, 700);
    try {
      const ff = await getFFmpeg(
        (message) => {
          const seconds = parseFfmpegTime(message);
          if (seconds === null) return;
          renderingStarted = true;
          setStage(`${label} — rendering frames`);
          pushProgress(0.18 + Math.min(0.76, (seconds / expectedSeconds) * 0.76));
        },
        (ratio, time) => {
          renderingStarted = true;
          setStage(`${label} — rendering frames`);
          const seconds = typeof time === "number" ? (time > 10_000 ? time / 1_000_000 : time) : 0;
          const timeRatio = seconds > 0 ? seconds / expectedSeconds : 0;
          const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 0;
          pushProgress(0.18 + Math.min(0.78, Math.max(safeRatio, timeRatio) * 0.78));
        },
      );
      ffRef.current = ff;
      if (cancelRef.current) throw new Error("__canceled__");
      setStage(`${label} — preparing files`);
      pushProgress(0.14);
      const { outName, mime = "video/mp4", downloadName } = await build(ff);
      if (cancelRef.current) throw new Error("__canceled__");
      setStage(`${label} — packaging`);
      pushProgress(0.96);
      const data = await ff.readFile(outName);
      const src = data as Uint8Array;
      const ab = new ArrayBuffer(src.byteLength);
      new Uint8Array(ab).set(src);
      const blob = new Blob([ab], { type: mime });
      setResultUrl(URL.createObjectURL(blob));
      setResultName(downloadName ?? outName);
      setProgress(1);
      toast.success("Done — preview below");
    } catch (e) {
      if (cancelRef.current || (e as Error)?.message === "__canceled__") {
        // Canceled by user — already toasted in cancelExport
      } else {
        console.error(e);
        const msg = (e as Error)?.message || String(e) || "Unknown error";
        toast.error("Processing failed: " + msg);
      }
    } finally {
      window.clearInterval(fallbackTimer);
      ffRef.current = null;
      setBusy(false); setStage(""); setProgress(0);
    }
  };

  // --- Operations ---
  const doExport = () =>
    run("Rendering", async (ff) => {
      await ensureFont(ff);
      const inName = `in_${uid()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));

      // Write LUT if present
      const useLut = !!activeLut;
      if (useLut) {
        await ff.writeFile("lut.cube", new TextEncoder().encode(activeLut!.text));
      }

      const ext = exportS.format;
      const out = `out_${uid()}.${ext}`;

      // ---- Fast-path: stream copy (no re-encode) when the user only trims / mutes ----
      // Near-instant because libx264 is skipped entirely.
      const s = settings;
      const isPassthrough =
        ext === "mp4" &&
        !useLut &&
        !s.cropOn && s.rotate === 0 && !s.pro.stabilize &&
        s.brightness === 0 && s.contrast === 1 && s.saturation === 1 &&
        s.pro.gamma === 1 && s.pro.temperature === 0 && s.pro.tint === 0 &&
        s.pro.vibrance === 1 && s.hue === 0 &&
        s.fx.curves === "none" && s.fx.mirror === "off" && !s.fx.edges &&
        s.fx.pixelate === 0 && s.fx.mask === "none" && s.fx.kenBurns === "off" &&
        s.blur === 0 && s.sharpen === 0 && s.pro.grain === 0 && !s.vignette &&
        s.pro.motionBlur === 0 && !s.pro.interpolate && !s.pro.timecode &&
        !s.reverse && s.speed === 1 &&
        s.texts.length === 0 && s.subs.length === 0 &&
        !s.image && !s.pip && !s.chromaKey.on && !s.music.file &&
        exportS.loopMode === "none" && exportS.resolution === "source" &&
        !s.denoise && s.afx.pitch === 0 && s.afx.reverb === 0 &&
        s.afx.eqLow === 0 && s.afx.eqMid === 0 && s.afx.eqHigh === 0 &&
        s.afx.bass === 0 && s.afx.treble === 0 &&
        !s.afx.compress && !s.afx.limiter && !s.afx.loudnorm &&
        s.volume === 1 && s.fadeIn === 0 && s.fadeOut === 0;

      if (isPassthrough) {
        const fastArgs = [
          "-ss", String(s.trimStart), "-to", String(s.trimEnd), "-i", inName,
          "-c", "copy",
          ...(s.mute ? ["-an"] : []),
          "-movflags", "+faststart",
          out,
        ];
        await ff.exec(fastArgs);
        return { outName: out, mime: "video/mp4" };
      }

      const vf = buildVfList(settings, exportS);
      if (useLut) vf.splice(1, 0, "lut3d=file=lut.cube"); // after crop/rotate, before color
      const af = buildAfList(settings);

      const args: string[] = [];
      const dur = (settings.trimEnd - settings.trimStart) / settings.speed;
      args.push("-ss", String(settings.trimStart), "-to", String(settings.trimEnd), "-i", inName);

      let nextIdx = 1;
      let imgIdx = -1;
      if (settings.image) {
        imgIdx = nextIdx++;
        const ext = (settings.image.file.name.split(".").pop() || "png").toLowerCase();
        const imgName = `ovl_${uid()}.${ext}`;
        await ff.writeFile(imgName, await fetchFile(settings.image.file));
        args.push("-i", imgName);
      }
      let pipIdx = -1;
      if (settings.pip) {
        pipIdx = nextIdx++;
        const ext = (settings.pip.file.name.split(".").pop() || "mp4").toLowerCase();
        const pipName = `pip_${uid()}.${ext}`;
        await ff.writeFile(pipName, await fetchFile(settings.pip.file));
        args.push("-i", pipName);
      }
      let musicIdx = -1;
      if (settings.music.file) {
        musicIdx = nextIdx++;
        const ext = (settings.music.file.name.split(".").pop() || "mp3").toLowerCase();
        const mName = `music_${uid()}.${ext}`;
        await ff.writeFile(mName, await fetchFile(settings.music.file));
        if (settings.music.loop) args.push("-stream_loop", "-1");
        args.push("-i", mName);
      }

      // Build filter_complex
      let chain = `[0:v]${vf.length ? vf.join(",") : "null"}`;
      let label = "vbase";
      chain += `[${label}]`;

      if (settings.chromaKey.on) {
        chain += `;[${label}]chromakey=color=${hex(settings.chromaKey.color)}:similarity=${settings.chromaKey.similarity.toFixed(2)}:blend=${settings.chromaKey.blend.toFixed(2)}[ck]`;
        chain += `;color=c=${settings.chromaKey.bg.replace("#", "0x")}:s=${active.width}x${active.height}:d=${dur.toFixed(2)}[bg]`;
        chain += `;[bg][ck]overlay=shortest=1[vck]`;
        label = "vck";
      }
      if (imgIdx > 0 && settings.image) {
        chain += `;[${imgIdx}:v]scale=iw*${settings.image.width / 100}:-1[ovl]`;
        chain += `;[${label}][ovl]overlay=(main_w-overlay_w)*${settings.image.x / 100}:(main_h-overlay_h)*${settings.image.y / 100}[vimg]`;
        label = "vimg";
      }
      if (pipIdx > 0 && settings.pip) {
        const op = settings.pip.opacity.toFixed(2);
        chain += `;[${pipIdx}:v]scale=iw*${settings.pip.width / 100}:-1,format=yuva420p,colorchannelmixer=aa=${op}[pip]`;
        chain += `;[${label}][pip]overlay=(main_w-overlay_w)*${settings.pip.x / 100}:(main_h-overlay_h)*${settings.pip.y / 100}:shortest=1[vpip]`;
        label = "vpip";
      }
      // Mask shapes — create a real alpha mask, then composite onto a black frame.
      // Without the composite, MP4 drops alpha and the mask appears to do nothing.
      if (settings.fx.mask === "circle") {
        chain += `;[${label}]split[masksrc][maskbgsrc]`;
        chain += `;[masksrc]format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte((X-W/2)*(X-W/2)+(Y-H/2)*(Y-H/2),(min(W,H)/2)*(min(W,H)/2)),255,0)'[masked]`;
        chain += `;[maskbgsrc]drawbox=x=0:y=0:w=iw:h=ih:color=black@1:t=fill[maskbg]`;
        chain += `;[maskbg][masked]overlay=format=auto[vmask]`;
        label = "vmask";
      } else if (settings.fx.mask === "roundedrect") {
        chain += `;[${label}]split[masksrc][maskbgsrc]`;
        chain += `;[masksrc]format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gte(min(min(X,W-X),min(Y,H-Y)),40),255,if(lte(max(40-min(X,W-X),0)*max(40-min(X,W-X),0)+max(40-min(Y,H-Y),0)*max(40-min(Y,H-Y),0),1600),255,0))'[masked]`;
        chain += `;[maskbgsrc]drawbox=x=0:y=0:w=iw:h=ih:color=black@1:t=fill[maskbg]`;
        chain += `;[maskbg][masked]overlay=format=auto[vmask]`;
        label = "vmask";
      }

      // Loop / boomerang on video stream — audio is handled below to stay in sync
      let videoLooped: "none" | "loop" | "boomerang" = "none";
      let loopCount = 1;
      if (exportS.loopMode === "loop2" || exportS.loopMode === "loop3") {
        const n = exportS.loopMode === "loop2" ? 1 : 2;
        loopCount = n + 1;
        // size in frames: be generous but bounded so we don't OOM
        const frames = Math.min(2000, Math.max(60, Math.round(dur * 30)));
        chain += `;[${label}]loop=loop=${n}:size=${frames}:start=0,setpts=N/FRAME_RATE/TB[vloop]`;
        label = "vloop";
        videoLooped = "loop";
      } else if (exportS.loopMode === "boomerang") {
        chain += `;[${label}]split[vfwd][vrev];[vrev]reverse[vrevd];[vfwd][vrevd]concat=n=2:v=1:a=0[vbm]`;
        label = "vbm";
        videoLooped = "boomerang";
      }

      args.push("-filter_complex", chain, "-map", `[${label}]`);

      // Audio mapping with optional music + ducking + loop/boomerang sync
      const hasMusic = musicIdx > 0 && settings.music.file;
      const buildLoopedAudio = (srcLabel: string, outLabel: string) => {
        if (videoLooped === "loop") {
          return `;[${srcLabel}]aloop=loop=${loopCount - 1}:size=${Math.min(2_000_000, Math.round(dur * 48000))}[${outLabel}]`;
        }
        if (videoLooped === "boomerang") {
          return `;[${srcLabel}]asplit=2[af0][af1];[af1]areverse[ar1];[af0][ar1]concat=n=2:v=0:a=1[${outLabel}]`;
        }
        return `;[${srcLabel}]anull[${outLabel}]`;
      };

      if (settings.mute && !hasMusic) {
        args.push("-an");
      } else if (hasMusic) {
        const mainAf = settings.mute ? "anullsrc=r=44100:cl=stereo" : (af.length ? af.join(",") : "anull");
        const mFade = `volume=${settings.music.volume.toFixed(2)},afade=t=in:st=0:d=${settings.music.fadeIn},afade=t=out:st=${Math.max(0, dur - settings.music.fadeOut).toFixed(2)}:d=${settings.music.fadeOut}`;
        let aChain = "";
        if (settings.mute) {
          aChain = `;anullsrc=r=44100:cl=stereo:d=${dur.toFixed(2)}[a0pre];[${musicIdx}:a]${mFade}[amus];[a0pre][amus]amix=inputs=2:duration=first[aout]`;
        } else if (settings.music.duck) {
          aChain = `;[0:a]${mainAf}[a0];[${musicIdx}:a]${mFade}[amus];[amus][a0]sidechaincompress=threshold=0.05:ratio=8:attack=20:release=400[ducked];[a0][ducked]amix=inputs=2:duration=first:weights=1 1[aout]`;
        } else {
          aChain = `;[0:a]${mainAf}[a0];[${musicIdx}:a]${mFade}[amus];[a0][amus]amix=inputs=2:duration=first:weights=1 0.8[aout]`;
        }
        const fcIdx = args.indexOf("-filter_complex");
        args[fcIdx + 1] = args[fcIdx + 1] + aChain;
        args.push("-map", "[aout]", "-shortest");
      } else if (videoLooped !== "none") {
        // Loop / boomerang the original audio to match video
        const mainAf = af.length ? af.join(",") : "anull";
        const aChain = `;[0:a]${mainAf}[apre]` + buildLoopedAudio("apre", "aout");
        const fcIdx = args.indexOf("-filter_complex");
        args[fcIdx + 1] = args[fcIdx + 1] + aChain;
        args.push("-map", "[aout]");
      } else if (af.length) {
        args.push("-map", "0:a?", "-af", af.join(","));
      } else {
        args.push("-map", "0:a?");
      }

      if (ext === "mp4") {
        args.push(
          "-c:v", "libx264",
          "-preset", "ultrafast",
          "-tune", "zerolatency",
          "-threads", "0",
          "-crf", String(exportS.crf),
          "-movflags", "+faststart",
        );
        if (!(settings.mute && !hasMusic)) args.push("-c:a", "aac");
      } else {
        args.push("-c:v", "libvpx", "-threads", "0", "-b:v", "1M", "-crf", String(exportS.crf));
        if (!(settings.mute && !hasMusic)) args.push("-c:a", "libvorbis");
      }
      args.push(out);
      await ff.exec(args);
      return { outName: out, mime: ext === "mp4" ? "video/mp4" : "video/webm" };
    });


  const doMerge = () =>
    run("Merging clips", async (ff) => {
      if (clips.length < 2) throw new Error("Need 2+ clips");
      const names: string[] = []; const durs: number[] = [];
      for (let i = 0; i < clips.length; i++) {
        const n = `c${i}.mp4`;
        await ff.writeFile(n, await fetchFile(clips[i].file));
        names.push(n); durs.push(clips[i].duration);
      }
      const args: string[] = [];
      names.forEach((n) => args.push("-i", n));
      let filter = "";
      if (mergeTransition === "none") {
        filter = names.map((_, i) => `[${i}:v:0][${i}:a:0]`).join("") +
          `concat=n=${names.length}:v=1:a=1[outv][outa]`;
      } else {
        let cur = "0:v"; let curA = "0:a"; let acc = 0;
        for (let i = 1; i < names.length; i++) {
          const offset = (acc += durs[i - 1] - transitionDur);
          const outV = i === names.length - 1 ? "outv" : `v${i}`;
          const outA = i === names.length - 1 ? "outa" : `a${i}`;
          filter +=
            `[${cur}][${i}:v]xfade=transition=${mergeTransition}:duration=${transitionDur}:offset=${offset.toFixed(3)}[${outV}];` +
            `[${curA}][${i}:a]acrossfade=d=${transitionDur}[${outA}];`;
          cur = outV; curA = outA;
        }
        filter = filter.replace(/;$/, "");
      }
      const out = `merged_${uid()}.mp4`;
      args.push("-filter_complex", filter, "-map", "[outv]", "-map", "[outa]",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-c:a", "aac", out);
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

  const doFrameExport = () =>
    run("Capturing frame", async (ff) => {
      const inName = `in_${uid()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const t = videoRef.current?.currentTime ?? settings.trimStart;
      const out = `frame_${uid()}.png`;
      await ff.exec(["-ss", String(t), "-i", inName, "-vframes", "1", out]);
      return { outName: out, mime: "image/png", downloadName: out };
    });

  const doGif = () =>
    run("Building GIF", async (ff) => {
      const inName = `in_${uid()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const out = `clip_${uid()}.gif`;
      await ff.exec([
        "-ss", String(settings.trimStart), "-to", String(settings.trimEnd),
        "-i", inName,
        "-vf", "fps=12,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
        out,
      ]);
      return { outName: out, mime: "image/gif", downloadName: out };
    });

  const doWaveform = () =>
    run("Rendering waveform", async (ff) => {
      const inName = `in_${uid()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const out = `waveform_${uid()}.png`;
      await ff.exec([
        "-i", inName,
        "-filter_complex", "[0:a]showwavespic=s=1280x320:colors=0x6366f1[v]",
        "-map", "[v]", "-frames:v", "1", out,
      ]);
      return { outName: out, mime: "image/png", downloadName: out };
    });

  // --- Screen recording ---
  const startRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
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
    } catch { toast.error("Recording cancelled"); }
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
        id: uid(), text: "New caption",
        x: 50, y: 80, fontSize: 48, color: "#ffffff",
        start: 0, end: Math.min(3, s.trimEnd || 3), anim: "fade",
        shadow: true, outlineWidth: 0, outlineColor: "#000000",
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

  const loadLut = async (file: File) => {
    if (!active) return;
    const text = await file.text();
    setLutMap((m) => ({ ...m, [active.id]: { name: file.name, text } }));
    toast.success(`Loaded LUT: ${file.name}`);
  };

  const saveProject = () => {
    const slim: Record<string, Omit<Settings, "image">> = {};
    for (const [k, v] of Object.entries(settingsMap)) {
      const clip = clips.find((c) => c.id === k);
      if (!clip) continue;
      const { image, ...rest } = v;
      slim[`${clip.file.name}::${clip.duration.toFixed(2)}`] = rest;
    }
    const payload = { settings: slim, exportS, mergeTransition, transitionDur, version: 2 };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `videoeditor-project-${Date.now()}.json`;
    a.click();
  };

  const loadProject = async (file: File) => {
    try {
      const p = JSON.parse(await file.text());
      if (p.exportS) setExportS({ ...DEF_EXPORT, ...p.exportS });
      if (p.mergeTransition) setMergeTransition(p.mergeTransition);
      if (typeof p.transitionDur === "number") setTransitionDur(p.transitionDur);
      if (p.settings) {
        const next: Record<string, Settings> = { ...settingsMap };
        let matched = 0;
        for (const c of clips) {
          const key = `${c.file.name}::${c.duration.toFixed(2)}`;
          if (p.settings[key]) {
            next[c.id] = { ...DEF, ...p.settings[key], image: settingsMap[c.id]?.image ?? null };
            matched++;
          }
        }
        setSettingsMap(next);
        toast.success(`Project loaded · matched ${matched}/${clips.length} clips`);
      }
    } catch {
      toast.error("Invalid project file");
    }
  };

  // ----- Live Preview (CSS-based, instant feedback) -----------------------
  const imageOverlayUrl = useMemo(
    () => (settings.image ? URL.createObjectURL(settings.image.file) : null),
    [settings.image],
  );
  const pipOverlayUrl = useMemo(
    () => (settings.pip ? URL.createObjectURL(settings.pip.file) : null),
    [settings.pip],
  );
  useEffect(() => () => { if (imageOverlayUrl) URL.revokeObjectURL(imageOverlayUrl); }, [imageOverlayUrl]);
  useEffect(() => () => { if (pipOverlayUrl) URL.revokeObjectURL(pipOverlayUrl); }, [pipOverlayUrl]);

  const previewFilter = useMemo(() => {
    const parts: string[] = [];
    parts.push(`brightness(${(1 + settings.brightness).toFixed(2)})`);
    parts.push(`contrast(${settings.contrast.toFixed(2)})`);
    parts.push(`saturate(${(settings.saturation * Math.max(0.1, settings.pro.vibrance)).toFixed(2)})`);
    if (settings.pro.gamma !== 1) parts.push(`brightness(${(1 + (1 - settings.pro.gamma) * 0.22).toFixed(2)})`);
    if (settings.hue) parts.push(`hue-rotate(${settings.hue}deg)`);
    if (settings.blur > 0) parts.push(`blur(${settings.blur}px)`);
    if (settings.fx.curves === "negative" || settings.fx.curves === "color_negative") parts.push("invert(1)");
    if (settings.fx.edges) parts.push("grayscale(1) contrast(2)");
    return parts.join(" ");
  }, [settings.brightness, settings.contrast, settings.saturation, settings.pro.vibrance, settings.pro.gamma, settings.hue, settings.blur, settings.fx.curves, settings.fx.edges]);

  const previewColorMix = useMemo<React.CSSProperties>(() => {
    const temp = settings.pro.temperature / 100;
    const tint = settings.pro.tint / 100;
    const red = Math.max(0, Math.min(255, 255 * (1 + temp * 0.18 + Math.max(0, tint) * 0.07)));
    const green = Math.max(0, Math.min(255, 255 * (1 - Math.max(0, tint) * 0.18 + Math.max(0, -tint) * 0.18)));
    const blue = Math.max(0, Math.min(255, 255 * (1 - temp * 0.18 + Math.max(0, tint) * 0.07)));
    const active = settings.pro.temperature !== 0 || settings.pro.tint !== 0;
    return {
      backgroundColor: `rgb(${Math.round(red)} ${Math.round(green)} ${Math.round(blue)} / ${active ? 0.18 : 0})`,
      mixBlendMode: settings.pro.temperature > 0 ? "soft-light" : "color",
    };
  }, [settings.pro.temperature, settings.pro.tint]);

  const proPreviewNote = useMemo(() => {
    const notes: string[] = [];
    if (settings.pro.stabilize) notes.push("stabilize applies on export");
    if (settings.pro.interpolate && settings.speed >= 1) notes.push("smooth slow‑mo needs Speed below 1×");
    if (settings.pro.motionBlur > 0) notes.push("motion blur applies on export");
    if (settings.pro.grain > 0) notes.push("grain applies on export");
    if (settings.afx.reverb || settings.afx.pitch || settings.afx.loudnorm || settings.afx.compress || settings.afx.limiter || settings.afx.eqLow || settings.afx.eqMid || settings.afx.eqHigh || settings.afx.bass || settings.afx.treble) {
      notes.push("Pro audio changes apply on export");
    }
    return notes.join(" · ");
  }, [settings.pro.stabilize, settings.pro.interpolate, settings.speed, settings.pro.motionBlur, settings.pro.grain, settings.afx]);

  const previewTransform = useMemo(() => {
    const t: string[] = [];
    if (settings.rotate) t.push(`rotate(${settings.rotate}deg)`);
    const sx = settings.fx.mirror === "h" || settings.fx.mirror === "both" ? -1 : 1;
    const sy = settings.fx.mirror === "v" || settings.fx.mirror === "both" ? -1 : 1;
    if (sx !== 1 || sy !== 1) t.push(`scale(${sx}, ${sy})`);
    return t.join(" ");
  }, [settings.rotate, settings.fx.mirror]);

  const previewClip = useMemo<React.CSSProperties>(() => {
    if (settings.cropOn) {
      const { x, y, w, h } = settings.crop;
      return { clipPath: `inset(${y}% ${100 - x - w}% ${100 - y - h}% ${x}%)` };
    }
    if (settings.fx.mask === "circle") return { clipPath: "circle(50% at 50% 50%)" };
    if (settings.fx.mask === "roundedrect") return { borderRadius: 28 };
    return {};
  }, [settings.cropOn, settings.crop, settings.fx.mask]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = Math.max(0.25, Math.min(4, settings.speed));
    v.muted = settings.mute;
  }, [settings.speed, settings.mute, active?.id]);

  const [previewTime, setPreviewTime] = useState(0);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => {
      setPreviewTime(v.currentTime);
      if (v.currentTime < settings.trimStart) v.currentTime = settings.trimStart;
      else if (v.currentTime > settings.trimEnd) { v.currentTime = settings.trimStart; v.pause(); }
    };
    v.addEventListener("timeupdate", onTime);
    return () => v.removeEventListener("timeupdate", onTime);
  }, [settings.trimStart, settings.trimEnd, active?.id]);

  // ----- UI ----------------------------------------------------------------


  return (
    <div className="min-h-screen">
      <header className="container max-w-7xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Back to tools
        </Link>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={undo} disabled={!active || !(history[active.id]?.length)} title="Undo (Ctrl+Z)">
            <Undo2 className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={redo} disabled={!active || !(future[active.id]?.length)} title="Redo (Ctrl+Y)">
            <Redo2 className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setShortcutsOpen((o) => !o)} title="Keyboard shortcuts (?)">
            <Keyboard className="w-4 h-4" />
          </Button>
          <span className="hidden sm:inline-flex text-xs text-muted-foreground items-center gap-1">
            <Save className="w-3 h-3" /> Autosaved
          </span>
        </div>
      </header>

      {shortcutsOpen && (
        <div className="container max-w-7xl">
          <div className="rounded-2xl border bg-card p-4 text-xs grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
            <div><kbd className="px-1.5 py-0.5 rounded border bg-muted">Space</kbd> Play / pause</div>
            <div><kbd className="px-1.5 py-0.5 rounded border bg-muted">←</kbd> / <kbd className="px-1.5 py-0.5 rounded border bg-muted">→</kbd> Seek ±1s (Shift = 5s)</div>
            <div><kbd className="px-1.5 py-0.5 rounded border bg-muted">M</kbd> Toggle mute</div>
            <div><kbd className="px-1.5 py-0.5 rounded border bg-muted">Ctrl+Z</kbd> Undo</div>
            <div><kbd className="px-1.5 py-0.5 rounded border bg-muted">Ctrl+Y</kbd> Redo</div>
            <div><kbd className="px-1.5 py-0.5 rounded border bg-muted">?</kbd> Toggle this panel</div>
          </div>
        </div>
      )}

      <main className="container max-w-7xl pb-24">
        <section className="text-center pt-6">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <Film className="w-3.5 h-3.5" /> Video Editor
          </span>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mt-3">Edit videos in your browser</h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto mt-3">
            Trim · merge with 12 transitions · color & LUT · chroma key · animated text · subtitles · GIF · screen record — all locally.
          </p>
        </section>

        <section className="mt-10 grid lg:grid-cols-[1fr_340px] gap-6">
          <div className="space-y-4">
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
                <div className="relative bg-black w-full" style={{ maxHeight: 480 }}>
                  <div className="relative w-full" style={previewClip}>
                    <video
                      ref={videoRef}
                      src={active.url}
                      controls
                      playsInline
                      className="w-full max-h-[480px] bg-black block"
                      style={{
                        filter: previewFilter,
                        transform: previewTransform,
                        transformOrigin: "center center",
                      }}
                    />
                    {settings.vignette && (
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{ boxShadow: "inset 0 0 120px 40px rgba(0,0,0,0.75)" }}
                      />
                    )}
                    {(settings.pro.temperature !== 0 || settings.pro.tint !== 0) && (
                      <div className="pointer-events-none absolute inset-0" style={previewColorMix} />
                    )}
                    {settings.pro.timecode && (
                      <div className="pointer-events-none absolute left-5 top-5 rounded bg-background/70 px-2 py-1 font-mono text-xs font-semibold text-foreground shadow-sm">
                        {fmt(previewTime)}
                      </div>
                    )}
                    {imageOverlayUrl && settings.image && (
                      <img
                        src={imageOverlayUrl}
                        alt=""
                        className="pointer-events-none absolute"
                        style={{
                          left: `${settings.image.x}%`,
                          top: `${settings.image.y}%`,
                          width: `${settings.image.width}%`,
                          transform: "translate(-50%, -50%)",
                        }}
                      />
                    )}
                    {pipOverlayUrl && settings.pip && (
                      <video
                        src={pipOverlayUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="pointer-events-none absolute"
                        style={{
                          left: `${settings.pip.x}%`,
                          top: `${settings.pip.y}%`,
                          width: `${settings.pip.width}%`,
                          opacity: settings.pip.opacity,
                          transform: "translate(-50%, -50%)",
                        }}
                      />
                    )}
                    {settings.texts.map((t) => {
                      const visible = previewTime >= t.start && previewTime <= t.end;
                      if (!visible) return null;
                      return (
                        <div
                          key={t.id}
                          className="pointer-events-none absolute"
                          style={{
                            left: `${t.x}%`,
                            top: `${t.y}%`,
                            transform: "translate(-50%, -50%)",
                            color: t.color,
                            fontSize: `${t.fontSize / 2}px`,
                            fontWeight: 700,
                            textShadow: t.shadow ? "2px 2px 6px rgba(0,0,0,0.7)" : undefined,
                            WebkitTextStroke: t.outlineWidth ? `${t.outlineWidth}px ${t.outlineColor}` : undefined,
                            whiteSpace: "pre",
                          }}
                        >
                          {t.text}
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="p-3 text-xs text-muted-foreground flex justify-between items-center gap-2">
                  <span className="truncate pr-2">{active.file.name} · {active.width}×{active.height}</span>
                  <span className="shrink-0">
                    <span className="text-primary">{fmt(previewTime)}</span> / {fmt(active.duration)}
                    <span className="ml-2 opacity-60">trim {fmt(settings.trimStart)}–{fmt(settings.trimEnd)}</span>
                  </span>
                </div>
                <div className="px-3 pb-3 text-[10px] uppercase tracking-wide text-muted-foreground/70">
                  Live preview · color, blur, crop, rotate, mirror, overlays & text shown in real time
                  {proPreviewNote && <span className="block normal-case tracking-normal text-muted-foreground">{proPreviewNote}</span>}
                </div>
              </div>
            )}


            {resultUrl && (
              <div className="rounded-2xl border-2 border-primary/30 bg-primary/5 overflow-hidden">
                <div className="p-3 flex justify-between items-center">
                  <span className="font-medium text-sm">Result · {resultName}</span>
                  <Button size="sm" onClick={download}>
                    <Download className="w-4 h-4" /> Download
                  </Button>
                </div>
                {resultName.match(/\.(mp3|wav)$/) ? (
                  <audio src={resultUrl} controls className="w-full" />
                ) : resultName.match(/\.(png|gif)$/) ? (
                  <img src={resultUrl} alt="result" className="w-full max-h-[480px] object-contain bg-black" />
                ) : (
                  <video src={resultUrl} controls className="w-full max-h-[480px] bg-black" />
                )}
              </div>
            )}
          </div>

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
                  <Select value={mergeTransition} onValueChange={setMergeTransition}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TRANSITIONS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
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

            <div className="rounded-2xl border bg-card/50 p-4 space-y-2">
              <h3 className="font-medium text-sm flex items-center gap-1.5"><Save className="w-4 h-4" /> Project</h3>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={saveProject}>
                  <FileDown className="w-4 h-4" /> Save
                </Button>
                <Button size="sm" variant="outline" onClick={() => projRef.current?.click()}>
                  <FileUp className="w-4 h-4" /> Load
                </Button>
              </div>
              <input ref={projRef} type="file" accept="application/json,.json" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) loadProject(f); e.target.value = ""; }} />
              <p className="text-[10px] text-muted-foreground">Re-upload the same video files first, then load the JSON.</p>
            </div>
          </aside>
        </section>

        {busy && (
          <div className="mt-6 animate-fade-in space-y-3">
            <ExportProgress progress={progress} stage={stage} />
            <div className="flex justify-end">
              <Button
                onClick={cancelExport}
                variant="outline"
                size="sm"
                disabled={cancelRef.current}
              >
                Cancel export
              </Button>
            </div>
          </div>
        )}

        {active && (
          <section className="mt-8">
            <Tabs defaultValue="trim">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="trim"><Scissors className="w-4 h-4 mr-1" />Trim</TabsTrigger>
                <TabsTrigger value="transform"><Gauge className="w-4 h-4 mr-1" />Transform</TabsTrigger>
                <TabsTrigger value="effects"><Sparkles className="w-4 h-4 mr-1" />Effects</TabsTrigger>
                <TabsTrigger value="key"><Eraser className="w-4 h-4 mr-1" />Chroma</TabsTrigger>
                <TabsTrigger value="audio"><Music className="w-4 h-4 mr-1" />Audio</TabsTrigger>
                <TabsTrigger value="text"><Type className="w-4 h-4 mr-1" />Text</TabsTrigger>
                <TabsTrigger value="subs"><Subtitles className="w-4 h-4 mr-1" />Subs</TabsTrigger>
                <TabsTrigger value="image"><ImageIcon className="w-4 h-4 mr-1" />Image</TabsTrigger>
                <TabsTrigger value="pip"><PictureInPicture2 className="w-4 h-4 mr-1" />PiP</TabsTrigger>
                <TabsTrigger value="pro"><Wand2 className="w-4 h-4 mr-1" />Pro</TabsTrigger>
                <TabsTrigger value="music"><Music className="w-4 h-4 mr-1" />Music</TabsTrigger>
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
                      {ROTATIONS.map((r) => (
                        <Button key={r} size="sm" variant={settings.rotate === r ? "default" : "outline"}
                          onClick={() => update({ rotate: r })}>{r}°</Button>
                      ))}
                    </div>
                  </div>
                  <Button variant={settings.mute ? "default" : "outline"} onClick={() => update({ mute: !settings.mute })} className="w-fit">
                    <VolumeX className="w-4 h-4" /> {settings.mute ? "Audio muted" : "Mute audio"}
                  </Button>
                  <Button variant={settings.cropOn ? "default" : "outline"} onClick={() => update({ cropOn: !settings.cropOn })} className="w-fit">
                    {settings.cropOn ? "Crop enabled" : "Enable crop"}
                  </Button>
                  <Button variant={settings.reverse ? "default" : "outline"} onClick={() => update({ reverse: !settings.reverse })} className="w-fit">
                    {settings.reverse ? "Reverse on" : "Reverse playback"}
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
                {settings.reverse && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">Reverse uses a lot of memory — keep clip under ~30s for best results.</p>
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
                  <div><Label>Hue rotation: {settings.hue}°</Label>
                    <Slider min={-180} max={180} step={5} value={[settings.hue]} onValueChange={(v) => update({ hue: v[0] })} /></div>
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
                  <Button size="sm" variant="outline" onClick={() => update({ saturation: 0 })}>B&amp;W</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0.05, contrast: 0.95, saturation: 0.7, vignette: true })}>Vintage</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0, contrast: 1.1, saturation: 0.8, hue: 10 })}>Film</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: -0.05, contrast: 1.3, saturation: 0.6, hue: 200 })}>Cold</Button>
                  <Button size="sm" variant="outline" onClick={() => update({ brightness: 0.05, contrast: 1.1, saturation: 1.1, hue: -15 })}>Warm</Button>
                  <Button size="sm" variant="ghost" onClick={() => update({ brightness: 0, contrast: 1, saturation: 1, blur: 0, sharpen: 0, vignette: false, hue: 0 })}>Reset</Button>
                </div>
                <div className="border-t pt-3 space-y-2">
                  <Label className="text-sm flex items-center justify-between">
                    <span>3D LUT (.cube)</span>
                    {activeLut && (
                      <Button size="sm" variant="ghost" onClick={() => setLutMap((m) => { const n = { ...m }; delete n[active.id]; return n; })}>
                        Remove
                      </Button>
                    )}
                  </Label>
                  <Button size="sm" variant="outline" onClick={() => lutRef.current?.click()}>
                    <Upload className="w-4 h-4" /> {activeLut ? activeLut.name : "Load .cube LUT"}
                  </Button>
                  <input ref={lutRef} type="file" accept=".cube,text/plain" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) loadLut(f); e.target.value = ""; }} />
                </div>
              </TabsContent>

              {/* CHROMA */}
              <TabsContent value="key" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <Button variant={settings.chromaKey.on ? "default" : "outline"} onClick={() => update({ chromaKey: { ...settings.chromaKey, on: !settings.chromaKey.on } })}>
                  {settings.chromaKey.on ? "Chroma key enabled" : "Enable chroma key"}
                </Button>
                {settings.chromaKey.on && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label>Key color (typically green)</Label>
                      <input type="color" value={settings.chromaKey.color}
                        onChange={(e) => update({ chromaKey: { ...settings.chromaKey, color: e.target.value } })}
                        className="h-10 w-full rounded border" />
                    </div>
                    <div>
                      <Label>Replacement background</Label>
                      <input type="color" value={settings.chromaKey.bg}
                        onChange={(e) => update({ chromaKey: { ...settings.chromaKey, bg: e.target.value } })}
                        className="h-10 w-full rounded border" />
                    </div>
                    <div>
                      <Label>Similarity: {settings.chromaKey.similarity.toFixed(2)}</Label>
                      <Slider min={0.01} max={0.6} step={0.01} value={[settings.chromaKey.similarity]}
                        onValueChange={(v) => update({ chromaKey: { ...settings.chromaKey, similarity: v[0] } })} />
                    </div>
                    <div>
                      <Label>Blend: {settings.chromaKey.blend.toFixed(2)}</Label>
                      <Slider min={0} max={0.5} step={0.01} value={[settings.chromaKey.blend]}
                        onValueChange={(v) => update({ chromaKey: { ...settings.chromaKey, blend: v[0] } })} />
                    </div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Removes the chosen color and composites the video over the replacement background.</p>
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
                <Button variant={settings.denoise ? "default" : "outline"} onClick={() => update({ denoise: !settings.denoise })} className="w-fit">
                  {settings.denoise ? "Noise reduction on" : "Enable noise reduction"}
                </Button>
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
                        <div className="sm:col-span-2 flex items-end gap-2">
                          <Button size="sm" variant={t.shadow ? "default" : "outline"} onClick={() => updateText(t.id, { shadow: !t.shadow })}>
                            Shadow
                          </Button>
                        </div>
                        <div><Label className="text-xs">Outline: {t.outlineWidth}px</Label>
                          <Slider min={0} max={10} step={1} value={[t.outlineWidth]} onValueChange={(v) => updateText(t.id, { outlineWidth: v[0] })} /></div>
                        <div><Label className="text-xs">Outline color</Label>
                          <input type="color" value={t.outlineColor} onChange={(e) => updateText(t.id, { outlineColor: e.target.value })} className="h-8 w-full rounded border" /></div>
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

              {/* PIP */}
              <TabsContent value="pip" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => pipRef.current?.click()}>
                    <PictureInPicture2 className="w-4 h-4" /> {settings.pip ? settings.pip.file.name : "Pick PiP video"}
                  </Button>
                  {settings.pip && <Button variant="ghost" size="sm" onClick={() => update({ pip: null })}>Remove</Button>}
                  <input ref={pipRef} type="file" accept="video/*" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) update({ pip: { file: f, x: 95, y: 5, width: 25, opacity: 1 } }); e.target.value = ""; }} />
                </div>
                {settings.pip && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div><Label>X: {settings.pip.x}%</Label><Slider min={0} max={100} step={1} value={[settings.pip.x]} onValueChange={(v) => update({ pip: { ...settings.pip!, x: v[0] } })} /></div>
                    <div><Label>Y: {settings.pip.y}%</Label><Slider min={0} max={100} step={1} value={[settings.pip.y]} onValueChange={(v) => update({ pip: { ...settings.pip!, y: v[0] } })} /></div>
                    <div><Label>Width: {settings.pip.width}%</Label><Slider min={10} max={80} step={1} value={[settings.pip.width]} onValueChange={(v) => update({ pip: { ...settings.pip!, width: v[0] } })} /></div>
                    <div><Label>Opacity: {Math.round(settings.pip.opacity * 100)}%</Label><Slider min={0.1} max={1} step={0.05} value={[settings.pip.opacity]} onValueChange={(v) => update({ pip: { ...settings.pip!, opacity: v[0] } })} /></div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Overlays a second video (reactions, webcam, etc.) on top of the main clip.</p>
              </TabsContent>

              {/* PRO */}
              <TabsContent value="pro" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <div><Label>Gamma: {settings.pro.gamma.toFixed(2)}</Label>
                    <Slider min={0.5} max={2} step={0.05} value={[settings.pro.gamma]} onValueChange={(v) => update({ pro: { ...settings.pro, gamma: v[0] } })} /></div>
                  <div><Label>Vibrance: {settings.pro.vibrance.toFixed(2)}×</Label>
                    <Slider min={0.5} max={2} step={0.05} value={[settings.pro.vibrance]} onValueChange={(v) => update({ pro: { ...settings.pro, vibrance: v[0] } })} /></div>
                  <div><Label>Temperature: {settings.pro.temperature > 0 ? "+" : ""}{settings.pro.temperature} (cool↔warm)</Label>
                    <Slider min={-100} max={100} step={5} value={[settings.pro.temperature]} onValueChange={(v) => update({ pro: { ...settings.pro, temperature: v[0] } })} /></div>
                  <div><Label>Tint: {settings.pro.tint > 0 ? "+" : ""}{settings.pro.tint} (green↔magenta)</Label>
                    <Slider min={-100} max={100} step={5} value={[settings.pro.tint]} onValueChange={(v) => update({ pro: { ...settings.pro, tint: v[0] } })} /></div>
                  <div><Label>Film grain: {settings.pro.grain}</Label>
                    <Slider min={0} max={50} step={1} value={[settings.pro.grain]} onValueChange={(v) => update({ pro: { ...settings.pro, grain: v[0] } })} /></div>
                  <div><Label>Motion blur: {settings.pro.motionBlur} frames</Label>
                    <Slider min={0} max={8} step={1} value={[settings.pro.motionBlur]} onValueChange={(v) => update({ pro: { ...settings.pro, motionBlur: v[0] } })} /></div>
                </div>
                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button size="sm" variant={settings.pro.stabilize ? "default" : "outline"} onClick={() => update({ pro: { ...settings.pro, stabilize: !settings.pro.stabilize } })}>
                    Stabilize {settings.pro.stabilize ? "on" : "off"}
                  </Button>
                  <Button size="sm" variant={settings.pro.interpolate ? "default" : "outline"} onClick={() => update((s) => ({
                    ...s,
                    speed: !s.pro.interpolate && s.speed >= 1 ? 0.5 : s.speed,
                    pro: { ...s.pro, interpolate: !s.pro.interpolate },
                  }))}>
                    Smooth slow-mo {settings.pro.interpolate ? "on" : "off"}
                  </Button>
                  <Button size="sm" variant={settings.pro.timecode ? "default" : "outline"} onClick={() => update({ pro: { ...settings.pro, timecode: !settings.pro.timecode } })}>
                    Timecode {settings.pro.timecode ? "on" : "off"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => update({ pro: DEF_PRO })}>Reset</Button>
                </div>
                <div className="border-t pt-3">
                  <h4 className="text-sm font-medium mb-3 flex items-center gap-1.5"><Music className="w-4 h-4" /> Audio EQ &amp; Dynamics</h4>
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div><Label className="text-xs">Low: {settings.afx.eqLow > 0 ? "+" : ""}{settings.afx.eqLow} dB</Label>
                      <Slider min={-12} max={12} step={1} value={[settings.afx.eqLow]} onValueChange={(v) => update({ afx: { ...settings.afx, eqLow: v[0] } })} /></div>
                    <div><Label className="text-xs">Mid: {settings.afx.eqMid > 0 ? "+" : ""}{settings.afx.eqMid} dB</Label>
                      <Slider min={-12} max={12} step={1} value={[settings.afx.eqMid]} onValueChange={(v) => update({ afx: { ...settings.afx, eqMid: v[0] } })} /></div>
                    <div><Label className="text-xs">High: {settings.afx.eqHigh > 0 ? "+" : ""}{settings.afx.eqHigh} dB</Label>
                      <Slider min={-12} max={12} step={1} value={[settings.afx.eqHigh]} onValueChange={(v) => update({ afx: { ...settings.afx, eqHigh: v[0] } })} /></div>
                    <div><Label className="text-xs">Bass shelf: {settings.afx.bass} dB</Label>
                      <Slider min={-12} max={12} step={1} value={[settings.afx.bass]} onValueChange={(v) => update({ afx: { ...settings.afx, bass: v[0] } })} /></div>
                    <div><Label className="text-xs">Treble shelf: {settings.afx.treble} dB</Label>
                      <Slider min={-12} max={12} step={1} value={[settings.afx.treble]} onValueChange={(v) => update({ afx: { ...settings.afx, treble: v[0] } })} /></div>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" variant={settings.afx.compress ? "default" : "outline"} onClick={() => update({ afx: { ...settings.afx, compress: !settings.afx.compress } })}>
                      Compressor {settings.afx.compress ? "on" : "off"}
                    </Button>
                    <Button size="sm" variant={settings.afx.limiter ? "default" : "outline"} onClick={() => update({ afx: { ...settings.afx, limiter: !settings.afx.limiter } })}>
                      Limiter {settings.afx.limiter ? "on" : "off"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => doWaveform()} disabled={busy}>
                      <AudioWaveform className="w-4 h-4" /> Export waveform PNG
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => update({ afx: DEF_AFX })}>Reset audio</Button>
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-4 border-t pt-3">
                  <div><Label className="text-xs">Reverb wet: {settings.afx.reverb.toFixed(2)}</Label>
                    <Slider min={0} max={1} step={0.05} value={[settings.afx.reverb]} onValueChange={(v) => update({ afx: { ...settings.afx, reverb: v[0] } })} /></div>
                  <div><Label className="text-xs">Pitch: {settings.afx.pitch > 0 ? "+" : ""}{settings.afx.pitch} semitones</Label>
                    <Slider min={-12} max={12} step={1} value={[settings.afx.pitch]} onValueChange={(v) => update({ afx: { ...settings.afx, pitch: v[0] } })} /></div>
                  <div className="flex items-end">
                    <Button size="sm" variant={settings.afx.loudnorm ? "default" : "outline"} className="w-full" onClick={() => update({ afx: { ...settings.afx, loudnorm: !settings.afx.loudnorm } })}>
                      Loudness norm (EBU R128) {settings.afx.loudnorm ? "on" : "off"}
                    </Button>
                  </div>
                </div>
                <div className="border-t pt-3 space-y-3">
                  <h4 className="text-sm font-medium">Creative video FX</h4>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-xs">Ken Burns camera move</Label>
                      <Select value={settings.fx.kenBurns} onValueChange={(v: CreativeFx["kenBurns"]) => update({ fx: { ...settings.fx, kenBurns: v } })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {KEN_BURNS_OPTIONS.map((value) => (
                            <SelectItem key={value} value={value}>{value === "off" ? "Off" : value.replace("zoom", "Zoom ").replace("pan", "Pan ")}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Mirror / flip</Label>
                      <Select value={settings.fx.mirror} onValueChange={(v: CreativeFx["mirror"]) => update({ fx: { ...settings.fx, mirror: v } })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MIRROR_OPTIONS.map((value) => (
                            <SelectItem key={value} value={value}>{value === "off" ? "Off" : value === "h" ? "Horizontal" : value === "v" ? "Vertical" : "Both (180°)"}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Color curves preset</Label>
                      <Select value={settings.fx.curves} onValueChange={(v: CreativeFx["curves"]) => update({ fx: { ...settings.fx, curves: v } })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {CURVES_OPTIONS.map((value) => (
                            <SelectItem key={value} value={value}>{value === "none" ? "None" : value === "increase_contrast" ? "More contrast" : value.replace("_", " ").replace(/^./, (c) => c.toUpperCase())}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Mask shape</Label>
                      <Select value={settings.fx.mask} onValueChange={(v: CreativeFx["mask"]) => update({ fx: { ...settings.fx, mask: v } })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MASK_OPTIONS.map((value) => (
                            <SelectItem key={value} value={value}>{value === "none" ? "None" : value === "roundedrect" ? "Rounded rectangle" : "Circle"}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-2"><Label className="text-xs">Pixelate: {settings.fx.pixelate}px</Label>
                      <Slider min={0} max={40} step={1} value={[settings.fx.pixelate]} onValueChange={(v) => update({ fx: { ...settings.fx, pixelate: v[0] } })} /></div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant={settings.fx.edges ? "default" : "outline"} onClick={() => update({ fx: { ...settings.fx, edges: !settings.fx.edges } })}>
                      <FlipHorizontal className="w-4 h-4" /> Edge detect {settings.fx.edges ? "on" : "off"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => update({ fx: DEF_FX })}>Reset FX</Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Stabilize uses single-pass deshake. Smooth slow-mo only kicks in when Speed &lt; 1×. Mask + curves render via the filter graph alongside everything else.
                </p>
              </TabsContent>

              {/* MUSIC */}
              <TabsContent value="music" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => musicRef.current?.click()}>
                    <Music className="w-4 h-4" /> {settings.music.file ? settings.music.file.name : "Pick background track"}
                  </Button>
                  {settings.music.file && (
                    <Button variant="ghost" size="sm" onClick={() => update({ music: { ...settings.music, file: null } })}>Remove</Button>
                  )}
                  <input ref={musicRef} type="file" accept="audio/*" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) update({ music: { ...settings.music, file: f } }); e.target.value = ""; }} />
                </div>
                {settings.music.file && (
                  <>
                    <div className="grid sm:grid-cols-3 gap-4">
                      <div><Label className="text-xs">Volume: {Math.round(settings.music.volume * 100)}%</Label>
                        <Slider min={0} max={2} step={0.05} value={[settings.music.volume]} onValueChange={(v) => update({ music: { ...settings.music, volume: v[0] } })} /></div>
                      <div><Label className="text-xs">Fade in: {settings.music.fadeIn.toFixed(1)}s</Label>
                        <Slider min={0} max={5} step={0.1} value={[settings.music.fadeIn]} onValueChange={(v) => update({ music: { ...settings.music, fadeIn: v[0] } })} /></div>
                      <div><Label className="text-xs">Fade out: {settings.music.fadeOut.toFixed(1)}s</Label>
                        <Slider min={0} max={5} step={0.1} value={[settings.music.fadeOut]} onValueChange={(v) => update({ music: { ...settings.music, fadeOut: v[0] } })} /></div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant={settings.music.duck ? "default" : "outline"} onClick={() => update({ music: { ...settings.music, duck: !settings.music.duck } })}>
                        Auto-duck under speech {settings.music.duck ? "on" : "off"}
                      </Button>
                      <Button size="sm" variant={settings.music.loop ? "default" : "outline"} onClick={() => update({ music: { ...settings.music, loop: !settings.music.loop } })}>
                        <Repeat className="w-4 h-4" /> Loop to fit {settings.music.loop ? "on" : "off"}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      The track is mixed with the original audio during export. Auto-duck lowers music whenever speech is present (sidechain compression).
                    </p>
                  </>
                )}
              </TabsContent>
              <TabsContent value="export" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <Label>Resolution</Label>
                    <Select value={exportS.resolution} onValueChange={(v: ExportSettings["resolution"]) => setExportS({ ...exportS, resolution: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {RESOLUTION_OPTIONS.map((value) => (
                          <SelectItem key={value} value={value}>{value === "source" ? "Source" : value === "720p" ? "720p HD" : value === "1080p" ? "1080p Full HD" : value === "4k" ? "4K UHD" : "480p"}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Format</Label>
                    <Select value={exportS.format} onValueChange={(v: ExportSettings["format"]) => setExportS({ ...exportS, format: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {FORMAT_OPTIONS.map((value) => (
                          <SelectItem key={value} value={value}>{value === "mp4" ? "MP4 (H.264)" : "WebM (VP8)"}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Quality (CRF {exportS.crf})</Label>
                    <Slider min={15} max={35} step={1} value={[exportS.crf]} onValueChange={(v) => setExportS({ ...exportS, crf: v[0] })} />
                    <p className="text-xs text-muted-foreground mt-1">Lower = higher quality, larger file.</p>
                  </div>
                </div>
                <div>
                  <Label className="flex items-center gap-1.5"><Repeat className="w-4 h-4" />Loop / boomerang</Label>
                  <Select value={exportS.loopMode} onValueChange={(v: ExportSettings["loopMode"]) => setExportS({ ...exportS, loopMode: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LOOP_OPTIONS.map((value) => (
                        <SelectItem key={value} value={value}>{value === "none" ? "Off (play once)" : value === "loop2" ? "Loop 2× (play twice)" : value === "loop3" ? "Loop 3× (play 3 times)" : "Boomerang (forward + reverse)"}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button onClick={doExport} disabled={busy} size="lg" className="w-full">
                  <Download className="w-4 h-4" /> Render &amp; download
                </Button>
                <div className="border-t pt-4 grid sm:grid-cols-2 gap-3">
                  <Button onClick={doFrameExport} disabled={busy} variant="outline">
                    <ImageIcon className="w-4 h-4" /> Export current frame (PNG)
                  </Button>
                  <Button onClick={doGif} disabled={busy} variant="outline">
                    <Film className="w-4 h-4" /> Export as GIF
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Applies trim, transform, effects, LUT, chroma key, audio, text overlays, image overlay, and subtitles in a single pass.
                </p>
              </TabsContent>
            </Tabs>
          </section>
        )}

        <section className="mt-12 rounded-2xl border bg-muted/30 p-5 text-xs text-muted-foreground">
          <p className="font-medium text-foreground mb-1">Still not supported (would need a different architecture — WebGPU + WebCodecs + custom timeline engine):</p>
          <p>
            Real-time multi-track timeline preview, color wheels & curves editor, audio EQ/compressor/reverb,
            keyframe animation system, 3D perspective, blend modes, beat detection, ProRes/AV1/H.265 export,
            hardware-accelerated encoding.
          </p>
        </section>
      </main>
    </div>
  );
};

export default VideoEditor;
