import { useEffect, useState } from "react";
import { Loader2, Lock, MapPin, Camera, Clock, Cpu, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Dropzone } from "@/components/Dropzone";
import { ResultCard } from "@/components/ResultCard";
import { Faq } from "@/components/Faq";
import { QualityControls, type OutputFormat } from "@/components/QualityControls";
import {
  stripMetadata,
  validateFile,
  type StripResult,
} from "@/lib/strip-metadata";

type Status = "idle" | "processing" | "success" | "error";

const Index = () => {
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<StripResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [format, setFormat] = useState<OutputFormat>("original");
  const [quality, setQuality] = useState(0.92);

  useEffect(() => {
    document.title = "CleanPic — Remove image metadata in your browser";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "CleanPic strips EXIF, GPS and camera metadata from JPEG, PNG and WebP images entirely in your browser. Free, private, no upload."
    );
  }, []);

  const handleFile = async (file: File) => {
    setErrorMsg("");
    const err = validateFile(file);
    if (err) {
      setStatus("error");
      setErrorMsg(err);
      toast.error(err);
      return;
    }
    setFileName(file.name);
    setStatus("processing");
    try {
      const r = await stripMetadata(file, { format, quality });
      setResult(r);
      setStatus("success");
      toast.success("Metadata removed");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Something went wrong while processing the image.";
      setErrorMsg(msg);
      setStatus("error");
      toast.error(msg);
    }
  };

  const reset = () => {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setStatus("idle");
    setFileName("");
    setErrorMsg("");
  };

  return (
    <div className="min-h-screen">
      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">CleanPic</span>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
          <Lock className="w-3.5 h-3.5 text-success" />
          100% in your browser
        </div>
      </header>

      <main className="container max-w-5xl pb-24 space-y-16">
        <section className="text-center space-y-5 pt-8 sm:pt-14">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" /> Privacy first
          </span>
          <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight">
            Strip metadata from images.
            <br />
            <span
              className="bg-clip-text text-transparent"
              style={{ backgroundImage: "var(--gradient-primary)" }}
            >
              Share without leaks.
            </span>
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Photos can secretly carry your location, device details, and timestamps.
            CleanPic removes that hidden data — right in your browser.
          </p>
        </section>

        <section className="space-y-4">
          {status === "idle" && (
            <>
              <QualityControls
                format={format}
                quality={quality}
                onFormatChange={setFormat}
                onQualityChange={setQuality}
              />
              <Dropzone onFile={handleFile} />
            </>
          )}

          {status === "processing" && (
            <div
              className="rounded-3xl bg-card border p-12 flex flex-col items-center gap-4 text-center"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <Loader2 className="w-10 h-10 text-primary animate-spin" />
              <div>
                <p className="font-semibold">Cleaning your image…</p>
                <p className="text-sm text-muted-foreground">Re-encoding pixels to remove embedded metadata.</p>
              </div>
            </div>
          )}

          {status === "success" && result && (
            <ResultCard result={result} fileName={fileName} onReset={reset} />
          )}

          {status === "error" && (
            <div
              className="rounded-3xl bg-card border border-destructive/30 p-8 space-y-4"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <div>
                <p className="font-semibold text-destructive">Couldn't process this file</p>
                <p className="text-sm text-muted-foreground mt-1">{errorMsg}</p>
              </div>
              <button
                onClick={reset}
                className="text-sm font-medium text-primary hover:underline"
              >
                ← Try a different image
              </button>
            </div>
          )}
        </section>

        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: MapPin, title: "GPS location", desc: "Exact coordinates of where the photo was taken." },
            { icon: Camera, title: "Camera & device", desc: "Make, model, lens and serial numbers." },
            { icon: Clock, title: "Timestamps", desc: "Date and time the image was captured or edited." },
            { icon: Cpu, title: "Software trails", desc: "Editing app, version, and processing history." },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-2xl bg-card/70 backdrop-blur border p-5 space-y-2"
            >
              <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <f.icon className="w-4.5 h-4.5" />
              </div>
              <p className="font-medium">{f.title}</p>
              <p className="text-sm text-muted-foreground">{f.desc}</p>
            </div>
          ))}
        </section>

        <Faq />

        <footer className="text-center text-sm text-muted-foreground pt-8 border-t">
          <p>CleanPic · Built for privacy. No uploads, no tracking, no accounts.</p>
        </footer>
      </main>
    </div>
  );
};

export default Index;
