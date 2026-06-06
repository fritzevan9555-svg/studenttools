import { useCallback, useRef, useState } from "react";
import { Image as ImageIcon, Upload, X, ArrowUp, ArrowDown } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

interface ImgItem {
  id: string;
  file: File;
  url: string;
}

const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  fit: [0, 0], // page = image size
};

const MAX_IMG = 25 * 1024 * 1024;
const ACCEPT = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

export const ImageToPdfTool = ({ onBack }: Props) => {
  const [items, setItems] = useState<ImgItem[]>([]);
  const [pageSize, setPageSize] = useState<"a4" | "letter" | "fit">("a4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape" | "auto">("auto");
  const [margin, setMargin] = useState<"none" | "small" | "large">("small");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Blob | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = useCallback((files: File[]) => {
    const fresh: ImgItem[] = [];
    for (const f of files) {
      const type = f.type.toLowerCase();
      const isImg = ACCEPT.includes(type) || /\.(jpe?g|png|webp)$/i.test(f.name);
      if (!isImg) {
        toast.error(`${f.name}: not a supported image`);
        continue;
      }
      if (f.size > MAX_IMG) {
        toast.error(`${f.name}: too large (max ${formatBytes(MAX_IMG)})`);
        continue;
      }
      fresh.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        url: URL.createObjectURL(f),
      });
    }
    if (fresh.length) setItems((prev) => [...prev, ...fresh]);
  }, []);

  const remove = (id: string) =>
    setItems((prev) => {
      const found = prev.find((p) => p.id === id);
      if (found) URL.revokeObjectURL(found.url);
      return prev.filter((p) => p.id !== id);
    });

  const move = (i: number, dir: -1 | 1) =>
    setItems((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const reset = () => {
    items.forEach((i) => URL.revokeObjectURL(i.url));
    setItems([]);
    setResult(null);
    setError(null);
    setProgress(0);
  };

  const run = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const doc = await PDFDocument.create();
      const marginPt = margin === "none" ? 0 : margin === "small" ? 24 : 56;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const bytes = new Uint8Array(await item.file.arrayBuffer());
        const isPng = /png$/i.test(item.file.type) || /\.png$/i.test(item.file.name);
        let embedded;
        if (isPng) {
          embedded = await doc.embedPng(bytes);
        } else if (/webp/i.test(item.file.type) || /\.webp$/i.test(item.file.name)) {
          // pdf-lib doesn't support webp; convert via canvas to JPEG
          const jpegBytes = await webpToJpeg(item.file);
          embedded = await doc.embedJpg(jpegBytes);
        } else {
          embedded = await doc.embedJpg(bytes);
        }

        const imgW = embedded.width;
        const imgH = embedded.height;

        let pageW: number;
        let pageH: number;
        if (pageSize === "fit") {
          pageW = imgW + marginPt * 2;
          pageH = imgH + marginPt * 2;
        } else {
          const [pw, ph] = PAGE_SIZES[pageSize];
          const useLandscape =
            orientation === "landscape" ||
            (orientation === "auto" && imgW > imgH);
          pageW = useLandscape ? ph : pw;
          pageH = useLandscape ? pw : ph;
        }

        const page = doc.addPage([pageW, pageH]);
        const availW = pageW - marginPt * 2;
        const availH = pageH - marginPt * 2;
        const scale = Math.min(availW / imgW, availH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        setProgress(Math.round(((i + 1) / items.length) * 100));
      }

      const data = await doc.save();
      setResult(new Blob([data as BlobPart], { type: "application/pdf" }));
      toast.success("PDF created");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to create PDF.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PDFToolLayout
      title="Image to PDF"
      description="Convert JPG, PNG or WebP images into a single PDF document."
      icon={<ImageIcon className="w-6 h-6" />}
      onBack={onBack}
      onReset={items.length || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result && (
          <DownloadResultButton blob={result} filename="images.pdf" label="Download PDF" />
        )
      }
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!loading) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (loading) return;
          addFiles(Array.from(e.dataTransfer.files ?? []));
        }}
        onClick={() => !loading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        className={cn(
          "relative w-full rounded-2xl border-2 border-dashed p-8 sm:p-10 transition-all cursor-pointer",
          "bg-card/60 backdrop-blur-sm hover:bg-card",
          "focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30",
          drag ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
          loading && "opacity-60 pointer-events-none"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) addFiles(files);
            e.target.value = "";
          }}
        />
        <div className="flex flex-col items-center text-center gap-3">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <Upload className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-lg font-semibold">Drag & drop images</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              or <span className="text-primary font-medium">click to browse</span> · JPG, PNG, WebP
            </p>
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <div className="rounded-xl border bg-card/70 p-4 space-y-3">
          <div className="text-sm font-medium">
            {items.length} image{items.length === 1 ? "" : "s"} · drag order = page order
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {items.map((item, i) => (
              <div
                key={item.id}
                className="relative group rounded-lg overflow-hidden border bg-background"
              >
                <img
                  src={item.url}
                  alt={item.file.name}
                  className="w-full h-32 object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-xs text-white truncate">
                  {i + 1}. {item.file.name}
                </div>
                <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                    className="w-7 h-7 rounded-md bg-background/90 border flex items-center justify-center disabled:opacity-40"
                    aria-label="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, 1)}
                    disabled={i === items.length - 1}
                    className="w-7 h-7 rounded-md bg-background/90 border flex items-center justify-center disabled:opacity-40"
                    aria-label="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    className="w-7 h-7 rounded-md bg-background/90 border flex items-center justify-center text-destructive"
                    aria-label="Remove"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label>Page size</Label>
            <Select value={pageSize} onValueChange={(v) => setPageSize(v as typeof pageSize)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="a4">A4</SelectItem>
                <SelectItem value="letter">US Letter</SelectItem>
                <SelectItem value="fit">Fit to image</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Orientation</Label>
            <Select
              value={orientation}
              onValueChange={(v) => setOrientation(v as typeof orientation)}
              disabled={pageSize === "fit"}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto (match image)</SelectItem>
                <SelectItem value="portrait">Portrait</SelectItem>
                <SelectItem value="landscape">Landscape</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Margin</Label>
            <Select value={margin} onValueChange={(v) => setMargin(v as typeof margin)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="small">Small</SelectItem>
                <SelectItem value="large">Large</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {loading && <ProcessingProgress label="Building PDF…" progress={progress} />}

      <div className="flex justify-end">
        <Button onClick={run} disabled={!items.length || loading} size="lg">
          Create PDF {items.length ? `(${items.length})` : ""}
        </Button>
      </div>
    </PDFToolLayout>
  );
};

async function webpToJpeg(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const blob: Blob = await new Promise((res) =>
      canvas.toBlob((b) => res(b!), "image/jpeg", 0.92)
    );
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
