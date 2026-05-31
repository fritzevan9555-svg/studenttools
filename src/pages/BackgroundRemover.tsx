import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Upload, Sparkles, Download, RotateCcw, ImageIcon, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const MAX_BYTES = 12 * 1024 * 1024; // 12 MB
const ACCEPTED = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

type Stage = "upload" | "preview" | "processing" | "result" | "error";

const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

const BackgroundRemover = () => {
  const [stage, setStage] = useState<Stage>("upload");
  const [original, setOriginal] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [filename, setFilename] = useState<string>("image");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.title = "Background Remover — CleanPic";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute("content", "Remove image backgrounds automatically. Upload a photo and download a transparent PNG.");
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setOriginal(null);
    setResult(null);
    setErrorMsg("");
    setStage("upload");
  }, []);

  const handleFile = useCallback(async (file: File) => {
    if (!ACCEPTED.includes(file.type.toLowerCase())) {
      toast({ title: "Unsupported file", description: "Please upload a JPG, PNG or WEBP image.", variant: "destructive" });
      return;
    }
    if (file.size > MAX_BYTES) {
      toast({ title: "Image too large", description: `Maximum file size is ${MAX_BYTES / 1024 / 1024} MB.`, variant: "destructive" });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setOriginal(dataUrl);
      setResult(null);
      setErrorMsg("");
      setFilename(file.name.replace(/\.[^.]+$/, "") || "image");
      setStage("preview");
    } catch {
      toast({ title: "Could not read file", description: "The image appears to be corrupted.", variant: "destructive" });
    }
  }, []);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const removeBackground = async () => {
    if (!original) return;
    setStage("processing");
    setErrorMsg("");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const { data, error } = await supabase.functions.invoke("remove-background", {
        body: { image: original },
      });
      if (ctrl.signal.aborted) return;
      if (error) throw new Error(error.message);
      if (!data?.image) throw new Error(data?.error || "No image returned");
      setResult(data.image);
      setStage("result");
    } catch (e: any) {
      if (ctrl.signal.aborted) return;
      const msg = e?.message || "Something went wrong while removing the background.";
      setErrorMsg(msg);
      setStage("error");
      toast({ title: "Background removal failed", description: msg, variant: "destructive" });
    } finally {
      abortRef.current = null;
    }
  };

  const download = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result;
    a.download = `${filename}-nobg.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="min-h-screen relative">
      <div className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(38 55% 70% / 0.18), transparent 60%)" }} />

      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to collection
        </Link>
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Background Remover</span>
      </header>

      <main className="container max-w-3xl pb-24 relative">
        <section className="text-center space-y-3 pt-8 sm:pt-12 mb-10">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold font-medium">
            <Sparkles className="w-3 h-3" /> Auto background removal
          </span>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-tight">
            Remove backgrounds, <span className="text-gold italic">instantly</span>.
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Upload an image and we’ll remove the background automatically. Download the result as a transparent PNG.
          </p>
        </section>

        <div className="rounded-3xl border bg-card/70 backdrop-blur-sm p-6 sm:p-10 shadow-[var(--shadow-soft)]">
          {/* Stepper */}
          <div className="flex items-center justify-center gap-2 sm:gap-3 mb-8 text-[10px] sm:text-xs uppercase tracking-[0.2em]">
            {(["Upload", "Preview", "Remove", "Result"] as const).map((label, i) => {
              const active =
                (stage === "upload" && i === 0) ||
                (stage === "preview" && i === 1) ||
                (stage === "processing" && i === 2) ||
                ((stage === "result" || stage === "error") && i === 3);
              const done =
                (i === 0 && stage !== "upload") ||
                (i === 1 && (stage === "processing" || stage === "result" || stage === "error")) ||
                (i === 2 && (stage === "result" || stage === "error"));
              return (
                <div key={label} className="flex items-center gap-2">
                  <span
                    className={cn(
                      "w-6 h-6 rounded-full flex items-center justify-center text-[10px] border transition-colors",
                      active && "bg-primary text-primary-foreground border-primary",
                      done && !active && "bg-[hsl(var(--accent)/0.2)] border-[hsl(var(--accent)/0.4)] text-foreground",
                      !active && !done && "bg-muted text-muted-foreground border-border"
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className={cn("hidden sm:inline", active ? "text-foreground" : "text-muted-foreground")}>{label}</span>
                  {i < 3 && <span className="w-4 sm:w-8 h-px bg-border" />}
                </div>
              );
            })}
          </div>

          {/* Upload */}
          {stage === "upload" && (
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
                "rounded-2xl border-2 border-dashed p-10 sm:p-16 text-center cursor-pointer transition-all bg-card/40",
                dragOver ? "border-primary bg-primary/5 scale-[1.01]" : "border-border hover:border-primary/50"
              )}
            >
              <div
                className="w-16 h-16 mx-auto mb-4 rounded-2xl flex items-center justify-center text-primary-foreground"
                style={{ background: "var(--gradient-primary)" }}
              >
                <Upload className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-semibold">Drag & drop an image</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                or <span className="text-primary font-medium">click to browse</span> · JPG, PNG, WEBP · up to 12 MB
              </p>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {/* Preview / Processing / Result */}
          {stage !== "upload" && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 gap-4">
                <ImagePanel label="Original" src={original} />
                <ImagePanel
                  label="Result"
                  src={result}
                  transparent
                  placeholder={
                    stage === "processing" ? (
                      <div className="flex flex-col items-center gap-3 text-muted-foreground">
                        <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
                        <p className="text-sm">Removing background…</p>
                        <p className="text-xs">This usually takes 5–20 seconds.</p>
                      </div>
                    ) : stage === "error" ? (
                      <div className="flex flex-col items-center gap-2 text-destructive text-center px-4">
                        <AlertCircle className="w-7 h-7" />
                        <p className="text-sm font-medium">Processing failed</p>
                        <p className="text-xs text-muted-foreground">{errorMsg}</p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <ImageIcon className="w-8 h-8" />
                        <p className="text-sm">Result will appear here</p>
                      </div>
                    )
                  }
                />
              </div>

              <div className="flex flex-wrap gap-3 justify-center">
                {stage === "preview" && (
                  <Button variant="luxury" size="lg" onClick={removeBackground}>
                    <Sparkles className="w-4 h-4" /> Remove Background
                  </Button>
                )}
                {stage === "processing" && (
                  <Button size="lg" disabled>
                    <Loader2 className="w-4 h-4 animate-spin" /> Processing…
                  </Button>
                )}
                {stage === "result" && (
                  <Button variant="gold" size="lg" onClick={download}>
                    <Download className="w-4 h-4" /> Download PNG
                  </Button>
                )}
                {stage === "error" && (
                  <Button variant="luxury" size="lg" onClick={removeBackground}>
                    <Sparkles className="w-4 h-4" /> Try Again
                  </Button>
                )}
                <Button variant="outline" size="lg" onClick={reset} disabled={stage === "processing"}>
                  <RotateCcw className="w-4 h-4" /> Try Another Image
                </Button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground mt-6">
          Your image is only sent for processing and never stored on our servers.
        </p>
      </main>
    </div>
  );
};

const ImagePanel = ({
  label,
  src,
  transparent,
  placeholder,
}: {
  label: string;
  src: string | null;
  transparent?: boolean;
  placeholder?: React.ReactNode;
}) => {
  return (
    <div className="space-y-2">
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground text-center">{label}</p>
      <div
        className={cn(
          "relative aspect-square rounded-2xl border overflow-hidden flex items-center justify-center",
          transparent ? "checkerboard" : "bg-muted/30"
        )}
      >
        {src ? (
          <img src={src} alt={label} className="max-w-full max-h-full object-contain" />
        ) : (
          placeholder
        )}
      </div>
      <style>{`
        .checkerboard {
          background-color: hsl(var(--muted));
          background-image:
            linear-gradient(45deg, hsl(var(--border)) 25%, transparent 25%),
            linear-gradient(-45deg, hsl(var(--border)) 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, hsl(var(--border)) 75%),
            linear-gradient(-45deg, transparent 75%, hsl(var(--border)) 75%);
          background-size: 20px 20px;
          background-position: 0 0, 0 10px, 10px -10px, -10px 0;
        }
      `}</style>
    </div>
  );
};

export default BackgroundRemover;
