import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Upload, Sparkles, Download, RotateCcw, Loader2, X, FileArchive, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { removeBackground } from "@imgly/background-removal";
import JSZip from "jszip";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

type ItemStatus = "queued" | "processing" | "done" | "error";

interface Item {
  id: string;
  file: File;
  name: string;
  originalUrl: string;
  resultUrl?: string;
  status: ItemStatus;
  progress: number;
  error?: string;
}

const uid = () => Math.random().toString(36).slice(2, 10);

const BackgroundRemover = () => {
  const downloadWithAd = useDownloadWithAd();
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);

  useEffect(() => {
    document.title = "Background Remover — bulk, free, in your browser";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute("content", "Remove backgrounds from images in bulk. 100% browser-based, free, private — nothing leaves your device.");
  }, []);

  useEffect(() => () => {
    items.forEach((i) => {
      URL.revokeObjectURL(i.originalUrl);
      if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addFiles = useCallback((files: FileList | File[]) => {
    const incoming = Array.from(files);
    const valid: Item[] = [];
    for (const f of incoming) {
      if (!ACCEPTED.includes(f.type.toLowerCase())) {
        toast({ title: "Skipped", description: `${f.name}: unsupported type`, variant: "destructive" });
        continue;
      }
      if (f.size > MAX_BYTES) {
        toast({ title: "Skipped", description: `${f.name}: larger than 25 MB`, variant: "destructive" });
        continue;
      }
      valid.push({
        id: uid(),
        file: f,
        name: f.name,
        originalUrl: URL.createObjectURL(f),
        status: "queued",
        progress: 0,
      });
    }
    if (valid.length) setItems((prev) => [...prev, ...valid]);
  }, []);

  const removeItem = (id: string) => {
    setItems((prev) => {
      const it = prev.find((x) => x.id === id);
      if (it) {
        URL.revokeObjectURL(it.originalUrl);
        if (it.resultUrl) URL.revokeObjectURL(it.resultUrl);
      }
      return prev.filter((x) => x.id !== id);
    });
  };

  const clearAll = () => {
    items.forEach((i) => {
      URL.revokeObjectURL(i.originalUrl);
      if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
    });
    setItems([]);
  };

  const processAll = async () => {
    if (running) return;
    cancelRef.current = false;
    setRunning(true);
    try {
      for (const item of items) {
        if (cancelRef.current) break;
        if (item.status === "done") continue;
        setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: "processing", progress: 0, error: undefined } : p)));
        try {
          const blob = await removeBackground(item.file, {
            output: { format: "image/png" },
            progress: (_key, current, total) => {
              const pct = total ? Math.round((current / total) * 100) : 0;
              setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, progress: pct } : p)));
            },
          });
          const url = URL.createObjectURL(blob);
          setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: "done", progress: 100, resultUrl: url } : p)));
        } catch (e: any) {
          setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: "error", error: e?.message || "Failed" } : p)));
        }
      }
    } finally {
      setRunning(false);
    }
  };

  const cancel = () => {
    cancelRef.current = true;
  };

  const downloadOne = async (item: Item) => {
    if (!item.resultUrl) return;
    downloadWithAd(() => {
      const a = document.createElement("a");
      a.href = item.resultUrl!;
      a.download = `${item.name.replace(/\.[^.]+$/, "")}-nobg.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  };

  const downloadZip = async () => {
    const done = items.filter((i) => i.status === "done" && i.resultUrl);
    if (!done.length) return;
    const zip = new JSZip();
    for (const it of done) {
      const r = await fetch(it.resultUrl!);
      const blob = await r.blob();
      zip.file(`${it.name.replace(/\.[^.]+$/, "")}-nobg.png`, blob);
    }
    const out = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(out);
    downloadWithAd(() => {
      const a = document.createElement("a");
      a.href = url;
      a.download = "backgrounds-removed.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const doneCount = items.filter((i) => i.status === "done").length;
  const errorCount = items.filter((i) => i.status === "error").length;

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(38 55% 70% / 0.18), transparent 60%)" }}
      />

      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to collection
        </Link>
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Background Remover · Bulk</span>
      </header>

      <main className="container max-w-5xl pb-24 relative">
        <section className="text-center space-y-3 pt-8 sm:pt-12 mb-10">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold font-medium">
            <Sparkles className="w-3 h-3" /> 100% in your browser · private · free
          </span>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-tight">
            Remove backgrounds in <span className="text-gold italic">bulk</span>.
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Drop any number of images. Everything runs locally — no uploads, no servers, no sign-up.
          </p>
        </section>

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
            dragOver ? "border-primary bg-primary/5 scale-[1.005]" : "border-border hover:border-primary/50"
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
            or <span className="text-primary font-medium">click to browse</span> · JPG, PNG, WEBP · up to 25 MB each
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
                  <Sparkles className="w-4 h-4" /> Remove backgrounds
                </Button>
              ) : (
                <Button variant="outline" onClick={cancel}>
                  <X className="w-4 h-4" /> Stop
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
                <div className="relative aspect-square checkerboard flex items-center justify-center">
                  <img
                    src={it.resultUrl || it.originalUrl}
                    alt={it.name}
                    className="max-w-full max-h-full object-contain"
                  />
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
                <div className="p-3 flex items-center justify-between gap-2">
                  <p className="text-xs truncate flex-1" title={it.name}>
                    {it.name}
                  </p>
                  {it.status === "done" && (
                    <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => downloadOne(it)}>
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {doneCount > 0 && <PostProcessAdCard className="mt-6" />}

        <p className="text-center text-xs text-muted-foreground mt-8">
          Powered by an on-device AI model (~40 MB, cached after first use). Your images never leave your browser.
        </p>
      </main>

      <style>{`
        .checkerboard {
          background-color: hsl(var(--muted));
          background-image:
            linear-gradient(45deg, hsl(var(--border)) 25%, transparent 25%),
            linear-gradient(-45deg, hsl(var(--border)) 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, hsl(var(--border)) 75%),
            linear-gradient(-45deg, transparent 75%, hsl(var(--border)) 75%);
          background-size: 18px 18px;
          background-position: 0 0, 0 9px, 9px -9px, -9px 0;
        }
      `}</style>
    </div>
  );
};

export default BackgroundRemover;
