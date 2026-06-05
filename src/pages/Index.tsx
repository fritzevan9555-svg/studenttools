import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Lock, MapPin, Camera, Clock, Cpu, ShieldCheck, FileText } from "lucide-react";
import { toast } from "sonner";
import { Dropzone } from "@/components/Dropzone";
import { Faq } from "@/components/Faq";
import { QualityControls, type OutputFormat } from "@/components/QualityControls";
import { BatchList, type BatchItem } from "@/components/BatchList";
import { stripMetadata, validateFile } from "@/lib/strip-metadata";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

function buildDownloadName(original: string, type: string) {
  const ext = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
  const base = original.replace(/\.[^.]+$/, "") || "image";
  return `${base}-cleaned.${ext}`;
}

const Index = () => {
  const [items, setItems] = useState<BatchItem[]>([]);
  const [format, setFormat] = useState<OutputFormat>("original");
  const [quality, setQuality] = useState(0.92);
  const itemsRef = useRef<BatchItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    document.title = "StudentTools — Remove image metadata in your browser";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "StudentTools strips EXIF, GPS and camera metadata from JPEG, PNG and WebP images entirely in your browser. Free, private, no upload."
    );
  }, []);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((i) => {
        if (i.result) URL.revokeObjectURL(i.result.url);
      });
    };
  }, []);

  const updateItem = (id: string, patch: Partial<BatchItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  };

  const handleFiles = async (files: File[]) => {
    const newItems: BatchItem[] = [];
    let rejected = 0;

    for (const file of files) {
      const err = validateFile(file);
      if (err) {
        rejected++;
        toast.error(`${file.name}: ${err}`);
        continue;
      }
      newItems.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        status: "queued",
      });
    }

    if (!newItems.length) return;
    setItems((prev) => [...prev, ...newItems]);

    if (rejected === 0) {
      toast.success(`Cleaning ${newItems.length} ${newItems.length === 1 ? "image" : "images"}…`);
    }

    let successCount = 0;
    let errorCount = 0;
    for (const item of newItems) {
      updateItem(item.id, { status: "processing" });
      try {
        const r = await stripMetadata(item.file, { format, quality });
        updateItem(item.id, { status: "success", result: r });
        successCount++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Failed to process image.";
        updateItem(item.id, { status: "error", error: msg });
        errorCount++;
      }
    }

    if (successCount > 0) {
      toast.success(
        `Cleaned ${successCount} ${successCount === 1 ? "image" : "images"}` +
          (errorCount ? ` · ${errorCount} failed` : "")
      );
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.result) URL.revokeObjectURL(target.result.url);
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearAll = () => {
    items.forEach((i) => {
      if (i.result) URL.revokeObjectURL(i.result.url);
    });
    setItems([]);
  };

  const downloadAll = () => {
    const ready = items.filter((i) => i.status === "success" && i.result);
    if (!ready.length) return;
    ready.forEach((i, idx) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = i.result!.url;
        a.download = buildDownloadName(i.file.name, i.result!.type);
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 150);
    });
  };

  const hasItems = items.length > 0;

  return (
    <div className="min-h-screen">
      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">StudentTools</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full border bg-card/60 px-3 py-1.5 hover:border-primary/50 hover:text-primary transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All tools
          </Link>
          <Link
            to="/pdf-toolkit"
            className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full border bg-card/60 px-3 py-1.5 hover:border-primary/50 hover:text-primary transition-colors"
          >
            <FileText className="w-3.5 h-3.5" /> PDF Toolkit
          </Link>
          <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
            <Lock className="w-3.5 h-3.5 text-success" />
            100% in your browser
          </div>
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
            StudentTools removes hidden data from one image or many — right in your browser.
          </p>
        </section>

        <section className="space-y-4">
          <QualityControls
            format={format}
            quality={quality}
            onFormatChange={setFormat}
            onQualityChange={setQuality}
          />
          <Dropzone onFiles={handleFiles} />
          {hasItems && (
            <BatchList
              items={items}
              onRemove={removeItem}
              onDownloadAll={downloadAll}
              onClearAll={clearAll}
            />
          )}
          {items.some((i) => i.status === "success") && <PostProcessAdCard />}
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
          <p>StudentTools · Built for privacy. No uploads, no tracking, no accounts.</p>
        </footer>
      </main>
    </div>
  );
};

export default Index;
