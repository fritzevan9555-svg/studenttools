import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Upload, Scissors, Layers, Type, Image as ImageIcon,
  RotateCw, Gauge, VolumeX, Download, Loader2, Trash2, Plus, Film,
} from "lucide-react";
import { fetchFile } from "@ffmpeg/util";
import { getFFmpeg } from "@/lib/ffmpeg-loader";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";

type Clip = { id: string; file: File; url: string; duration: number };
type TextOverlay = { text: string; x: number; y: number; fontSize: number; color: string };
type ImageOverlay = { file: File; x: number; y: number; width: number };

const formatTime = (s: number) =>
  `${Math.floor(s / 60).toString().padStart(2, "0")}:${Math.floor(s % 60).toString().padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;

const probeDuration = (file: File) =>
  new Promise<number>((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve(v.duration || 0);
    v.onerror = () => resolve(0);
    v.src = URL.createObjectURL(file);
  });

const VideoEditor = () => {
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [rotate, setRotate] = useState(0);
  const [mute, setMute] = useState(false);
  const [cropOn, setCropOn] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0, w: 100, h: 100 });
  const [textOverlay, setTextOverlay] = useState<TextOverlay>({
    text: "", x: 50, y: 80, fontSize: 48, color: "#ffffff",
  });
  const [imgOverlay, setImgOverlay] = useState<ImageOverlay | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    document.title = "Video Editor — StudentTools";
    const meta = document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute("content", "Trim, merge, crop, rotate, add text & image overlays to your videos — runs entirely in your browser.");
  }, []);

  const active = clips[activeIdx];

  useEffect(() => {
    if (active) {
      setTrimStart(0);
      setTrimEnd(active.duration);
    }
  }, [active?.id]);

  const addFiles = useCallback(async (files: File[]) => {
    const vids = files.filter((f) => f.type.startsWith("video/"));
    if (!vids.length) {
      toast.error("Please choose video files");
      return;
    }
    const newClips: Clip[] = [];
    for (const f of vids) {
      const dur = await probeDuration(f);
      newClips.push({
        id: `${f.name}-${Date.now()}-${Math.random()}`,
        file: f,
        url: URL.createObjectURL(f),
        duration: dur,
      });
    }
    setClips((prev) => [...prev, ...newClips]);
    if (clips.length === 0) setActiveIdx(0);
  }, [clips.length]);

  const removeClip = (id: string) => {
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeIdx >= next.length) setActiveIdx(Math.max(0, next.length - 1));
      return next;
    });
  };

  const run = async (label: string, build: (ff: Awaited<ReturnType<typeof getFFmpeg>>) => Promise<{ outName: string; mime?: string }>) => {
    if (!clips.length) {
      toast.error("Upload a video first");
      return;
    }
    setBusy(true);
    setProgress(0);
    setStage(label);
    setResultUrl(null);
    try {
      const ff = await getFFmpeg(
        () => {},
        (p) => setProgress(Math.max(0, Math.min(1, p))),
      );
      const { outName, mime = "video/mp4" } = await build(ff);
      const data = await ff.readFile(outName);
      const src = data as Uint8Array;
      const ab = new ArrayBuffer(src.byteLength);
      new Uint8Array(ab).set(src);
      const blob = new Blob([ab], { type: mime });
      setResultUrl(URL.createObjectURL(blob));
      toast.success("Done — preview below");
    } catch (e) {
      console.error(e);
      toast.error("Processing failed. Try a smaller / different file.");
    } finally {
      setBusy(false);
      setStage("");
    }
  };

  // --- Operations -------------------------------------------------

  const doTrim = () =>
    run("Trimming", async (ff) => {
      const inName = `in_${Date.now()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const out = `trim_${Date.now()}.mp4`;
      await ff.exec([
        "-ss", String(trimStart),
        "-to", String(trimEnd),
        "-i", inName,
        "-c", "copy",
        out,
      ]);
      return { outName: out };
    });

  const doMerge = () =>
    run("Merging clips", async (ff) => {
      if (clips.length < 2) throw new Error("Need 2+ clips");
      const names: string[] = [];
      for (let i = 0; i < clips.length; i++) {
        const n = `c${i}.mp4`;
        await ff.writeFile(n, await fetchFile(clips[i].file));
        names.push(n);
      }
      // Re-encode to a common format to safely concat using concat filter
      const args: string[] = [];
      names.forEach((n) => args.push("-i", n));
      const filter =
        names.map((_, i) => `[${i}:v:0][${i}:a:0]`).join("") +
        `concat=n=${names.length}:v=1:a=1[outv][outa]`;
      const out = `merged_${Date.now()}.mp4`;
      await ff.exec([
        ...args,
        "-filter_complex", filter,
        "-map", "[outv]", "-map", "[outa]",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-c:a", "aac",
        out,
      ]);
      return { outName: out };
    });

  const doTransform = () =>
    run("Applying edits", async (ff) => {
      const inName = `in_${Date.now()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      const vf: string[] = [];
      if (cropOn) {
        vf.push(`crop=iw*${crop.w / 100}:ih*${crop.h / 100}:iw*${crop.x / 100}:ih*${crop.y / 100}`);
      }
      if (rotate === 90) vf.push("transpose=1");
      else if (rotate === 180) vf.push("transpose=1,transpose=1");
      else if (rotate === 270) vf.push("transpose=2");
      if (speed !== 1) vf.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);

      const af: string[] = [];
      if (speed !== 1 && !mute) {
        // atempo supports 0.5-2.0; chain if needed
        let s = speed;
        const parts: string[] = [];
        while (s > 2) { parts.push("atempo=2"); s /= 2; }
        while (s < 0.5) { parts.push("atempo=0.5"); s *= 2; }
        parts.push(`atempo=${s.toFixed(4)}`);
        af.push(parts.join(","));
      }

      const args = [
        "-ss", String(trimStart),
        "-to", String(trimEnd),
        "-i", inName,
      ];
      if (vf.length) args.push("-vf", vf.join(","));
      if (mute) args.push("-an");
      else if (af.length) args.push("-af", af.join(","));
      args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "23");
      if (!mute) args.push("-c:a", "aac");
      const out = `edit_${Date.now()}.mp4`;
      args.push(out);
      await ff.exec(args);
      return { outName: out };
    });

  const doAddText = () =>
    run("Adding text", async (ff) => {
      if (!textOverlay.text.trim()) throw new Error("Empty text");
      const inName = `in_${Date.now()}.mp4`;
      await ff.writeFile(inName, await fetchFile(active.file));
      // Escape ffmpeg drawtext special chars
      const txt = textOverlay.text.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
      const filter =
        `drawtext=text='${txt}':fontcolor=${textOverlay.color}:` +
        `fontsize=${textOverlay.fontSize}:` +
        `x=(w-text_w)*${textOverlay.x / 100}:y=(h-text_h)*${textOverlay.y / 100}:` +
        `box=1:boxcolor=black@0.4:boxborderw=10`;
      const out = `text_${Date.now()}.mp4`;
      await ff.exec([
        "-i", inName,
        "-vf", filter,
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-c:a", "copy",
        out,
      ]);
      return { outName: out };
    });

  const doAddImage = () =>
    run("Adding image overlay", async (ff) => {
      if (!imgOverlay) throw new Error("Pick an image");
      const inName = `in_${Date.now()}.mp4`;
      const imgName = `ovl_${Date.now()}.png`;
      await ff.writeFile(inName, await fetchFile(active.file));
      await ff.writeFile(imgName, await fetchFile(imgOverlay.file));
      const filter =
        `[1:v]scale=iw*${imgOverlay.width / 100}:-1[ovl];` +
        `[0:v][ovl]overlay=(main_w-overlay_w)*${imgOverlay.x / 100}:(main_h-overlay_h)*${imgOverlay.y / 100}`;
      const out = `imgovl_${Date.now()}.mp4`;
      await ff.exec([
        "-i", inName, "-i", imgName,
        "-filter_complex", filter,
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-c:a", "copy",
        out,
      ]);
      return { outName: out };
    });

  const download = () => {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download = `edited_${Date.now()}.mp4`;
    a.click();
  };

  return (
    <div className="min-h-screen">
      <header className="container max-w-7xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Back to tools
        </Link>
        <span className="text-xs text-muted-foreground">Runs entirely in your browser · no upload</span>
      </header>

      <main className="container max-w-7xl pb-24">
        <section className="text-center pt-6 sm:pt-10">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <Film className="w-3.5 h-3.5" /> Video Editor
          </span>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mt-3">Edit videos in your browser</h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto mt-3">
            Trim, merge, crop, rotate, change speed, mute, and add text or image overlays. Powered by ffmpeg.wasm.
          </p>
        </section>

        {/* Upload zone */}
        <section className="mt-10 grid lg:grid-cols-[1fr_360px] gap-6">
          <div className="space-y-4">
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(Array.from(e.dataTransfer.files));
              }}
              className="rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer bg-card/50 hover:border-primary/50 transition-colors"
            >
              <Upload className="w-8 h-8 mx-auto mb-2 text-primary" />
              <p className="font-medium">Drop videos here or click to upload</p>
              <p className="text-sm text-muted-foreground mt-1">MP4, MOV, WebM · multiple files allowed</p>
              <input
                ref={fileRef}
                type="file"
                accept="video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </div>

            {/* Preview */}
            {active && (
              <div className="rounded-2xl border bg-card/50 overflow-hidden">
                <video
                  ref={videoRef}
                  src={active.url}
                  controls
                  className="w-full max-h-[480px] bg-black"
                />
                <div className="p-3 text-xs text-muted-foreground flex justify-between">
                  <span>{active.file.name}</span>
                  <span>{formatTime(active.duration)}</span>
                </div>
              </div>
            )}

            {/* Result */}
            {resultUrl && (
              <div className="rounded-2xl border-2 border-primary/30 bg-primary/5 overflow-hidden">
                <div className="p-3 flex justify-between items-center">
                  <span className="font-medium text-sm">Result</span>
                  <Button size="sm" onClick={download}>
                    <Download className="w-4 h-4" /> Download MP4
                  </Button>
                </div>
                <video src={resultUrl} controls className="w-full max-h-[480px] bg-black" />
              </div>
            )}
          </div>

          {/* Clip list */}
          <aside className="rounded-2xl border bg-card/50 p-4 h-fit">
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
              <ul className="space-y-2">
                {clips.map((c, i) => (
                  <li
                    key={c.id}
                    onClick={() => setActiveIdx(i)}
                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-xs ${
                      i === activeIdx ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <span className="w-5 text-center text-muted-foreground">{i + 1}</span>
                    <span className="flex-1 truncate">{c.file.name}</span>
                    <span className="text-muted-foreground">{formatTime(c.duration)}</span>
                    <button
                      onClick={(e) => { e.stopPropagation(); removeClip(c.id); }}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {clips.length >= 2 && (
              <Button onClick={doMerge} disabled={busy} className="w-full mt-3" size="sm">
                Merge all clips
              </Button>
            )}
          </aside>
        </section>

        {/* Progress */}
        {busy && (
          <div className="mt-6 rounded-2xl border bg-card/70 p-4">
            <div className="flex items-center gap-2 text-sm mb-2">
              <Loader2 className="w-4 h-4 animate-spin text-primary" /> {stage}…
            </div>
            <Progress value={progress * 100} />
          </div>
        )}

        {/* Tools */}
        {active && (
          <section className="mt-8">
            <Tabs defaultValue="trim">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="trim"><Scissors className="w-4 h-4 mr-1" />Trim</TabsTrigger>
                <TabsTrigger value="edit"><Gauge className="w-4 h-4 mr-1" />Edit</TabsTrigger>
                <TabsTrigger value="text"><Type className="w-4 h-4 mr-1" />Text</TabsTrigger>
                <TabsTrigger value="image"><ImageIcon className="w-4 h-4 mr-1" />Image</TabsTrigger>
              </TabsList>

              {/* TRIM */}
              <TabsContent value="trim" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div>
                  <Label>Start: {formatTime(trimStart)}</Label>
                  <Slider
                    min={0}
                    max={active.duration}
                    step={0.1}
                    value={[trimStart]}
                    onValueChange={(v) => setTrimStart(Math.min(v[0], trimEnd - 0.1))}
                  />
                </div>
                <div>
                  <Label>End: {formatTime(trimEnd)}</Label>
                  <Slider
                    min={0}
                    max={active.duration}
                    step={0.1}
                    value={[trimEnd]}
                    onValueChange={(v) => setTrimEnd(Math.max(v[0], trimStart + 0.1))}
                  />
                </div>
                <Button onClick={doTrim} disabled={busy}>Trim clip</Button>
              </TabsContent>

              {/* EDIT */}
              <TabsContent value="edit" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <Label>Speed: {speed.toFixed(2)}×</Label>
                    <Slider min={0.25} max={4} step={0.05} value={[speed]} onValueChange={(v) => setSpeed(v[0])} />
                  </div>
                  <div>
                    <Label className="flex items-center gap-2"><RotateCw className="w-4 h-4" />Rotation</Label>
                    <div className="flex gap-2 mt-2">
                      {[0, 90, 180, 270].map((r) => (
                        <Button key={r} size="sm" variant={rotate === r ? "default" : "outline"} onClick={() => setRotate(r)}>
                          {r}°
                        </Button>
                      ))}
                    </div>
                  </div>
                  <Button
                    variant={mute ? "default" : "outline"}
                    onClick={() => setMute(!mute)}
                    className="w-fit"
                  >
                    <VolumeX className="w-4 h-4" /> {mute ? "Audio muted" : "Mute audio"}
                  </Button>
                  <Button
                    variant={cropOn ? "default" : "outline"}
                    onClick={() => setCropOn(!cropOn)}
                    className="w-fit"
                  >
                    {cropOn ? "Crop enabled" : "Enable crop"}
                  </Button>
                </div>
                {cropOn && (
                  <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t">
                    <div><Label>X offset: {crop.x}%</Label><Slider min={0} max={90} step={1} value={[crop.x]} onValueChange={(v) => setCrop({ ...crop, x: v[0] })} /></div>
                    <div><Label>Y offset: {crop.y}%</Label><Slider min={0} max={90} step={1} value={[crop.y]} onValueChange={(v) => setCrop({ ...crop, y: v[0] })} /></div>
                    <div><Label>Width: {crop.w}%</Label><Slider min={10} max={100} step={1} value={[crop.w]} onValueChange={(v) => setCrop({ ...crop, w: v[0] })} /></div>
                    <div><Label>Height: {crop.h}%</Label><Slider min={10} max={100} step={1} value={[crop.h]} onValueChange={(v) => setCrop({ ...crop, h: v[0] })} /></div>
                  </div>
                )}
                <Button onClick={doTransform} disabled={busy}>Apply edits</Button>
                <p className="text-xs text-muted-foreground">Also applies the trim range from the Trim tab.</p>
              </TabsContent>

              {/* TEXT */}
              <TabsContent value="text" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div>
                  <Label>Text</Label>
                  <Input value={textOverlay.text} onChange={(e) => setTextOverlay({ ...textOverlay, text: e.target.value })} placeholder="Your caption" />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div><Label>X position: {textOverlay.x}%</Label><Slider min={0} max={100} step={1} value={[textOverlay.x]} onValueChange={(v) => setTextOverlay({ ...textOverlay, x: v[0] })} /></div>
                  <div><Label>Y position: {textOverlay.y}%</Label><Slider min={0} max={100} step={1} value={[textOverlay.y]} onValueChange={(v) => setTextOverlay({ ...textOverlay, y: v[0] })} /></div>
                  <div><Label>Font size: {textOverlay.fontSize}px</Label><Slider min={12} max={144} step={2} value={[textOverlay.fontSize]} onValueChange={(v) => setTextOverlay({ ...textOverlay, fontSize: v[0] })} /></div>
                  <div>
                    <Label>Color</Label>
                    <input type="color" value={textOverlay.color} onChange={(e) => setTextOverlay({ ...textOverlay, color: e.target.value })} className="h-10 w-full rounded-md border" />
                  </div>
                </div>
                <Button onClick={doAddText} disabled={busy || !textOverlay.text.trim()}>Add text overlay</Button>
              </TabsContent>

              {/* IMAGE */}
              <TabsContent value="image" className="rounded-2xl border bg-card/50 p-5 mt-4 space-y-4">
                <div>
                  <Button variant="outline" onClick={() => imgRef.current?.click()}>
                    <ImageIcon className="w-4 h-4" /> {imgOverlay ? imgOverlay.file.name : "Pick image"}
                  </Button>
                  <input
                    ref={imgRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setImgOverlay({ file: f, x: 50, y: 10, width: 25 });
                      e.target.value = "";
                    }}
                  />
                </div>
                {imgOverlay && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div><Label>X: {imgOverlay.x}%</Label><Slider min={0} max={100} step={1} value={[imgOverlay.x]} onValueChange={(v) => setImgOverlay({ ...imgOverlay, x: v[0] })} /></div>
                    <div><Label>Y: {imgOverlay.y}%</Label><Slider min={0} max={100} step={1} value={[imgOverlay.y]} onValueChange={(v) => setImgOverlay({ ...imgOverlay, y: v[0] })} /></div>
                    <div className="sm:col-span-2"><Label>Width: {imgOverlay.width}% of video</Label><Slider min={5} max={100} step={1} value={[imgOverlay.width]} onValueChange={(v) => setImgOverlay({ ...imgOverlay, width: v[0] })} /></div>
                  </div>
                )}
                <Button onClick={doAddImage} disabled={busy || !imgOverlay}>Add image overlay</Button>
              </TabsContent>
            </Tabs>
          </section>
        )}
      </main>
    </div>
  );
};

export default VideoEditor;
