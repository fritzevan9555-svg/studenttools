import { useEffect, useState } from "react";
import { Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { FileUploadDropzone } from "@/components/pdf/FileUploadDropzone";
import { UploadedFileList, type UploadedFile } from "@/components/pdf/UploadedFileList";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import {
  baseName,
  compressPdf,
  formatBytes,
  getPageCount,
  validatePdf,
  type CompressLevel,
} from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

export const CompressTool = ({ onBack }: Props) => {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [level, setLevel] = useState<CompressLevel>("medium");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<number | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Blob | null>(null);

  useEffect(() => {
    if (!file) return;
    getPageCount(file.file).then((pc) =>
      setFile((cur) => (cur && cur.id === file.id ? { ...cur, pageCount: pc } : cur))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.id]);

  const handle = (files: File[]) => {
    const f = files[0];
    const err = validatePdf(f);
    if (err) return toast.error(err);
    setFile({ id: `${Date.now()}`, file: f });
    setResult(null);
    setError(null);
  };

  const reset = () => {
    setFile(null);
    setResult(null);
    setError(null);
    setProgress(undefined);
  };

  const run = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const blob = await compressPdf(file.file, level, (p) => setProgress(p));
      setResult(blob);
      toast.success("Compression complete");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to compress PDF.");
    } finally {
      setLoading(false);
    }
  };

  const reduction =
    result && file ? Math.max(0, Math.round((1 - result.size / file.file.size) * 100)) : 0;

  return (
    <PDFToolLayout
      title="Compress PDF"
      description="Reduce file size by rasterising pages. Note: text becomes non-selectable."
      icon={<Minimize2 className="w-6 h-6" />}
      onBack={onBack}
      onReset={file || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result && file && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3 text-sm">
              <Stat label="Original" value={formatBytes(file.file.size)} />
              <Stat label="Compressed" value={formatBytes(result.size)} />
              <Stat label="Saved" value={`${reduction}%`} />
            </div>
            <DownloadResultButton
              blob={result}
              filename={`${baseName(file.file.name)}-compressed.pdf`}
              label="Download compressed PDF"
            />
          </div>
        )
      }
    >
      {!file && <FileUploadDropzone onFiles={handle} disabled={loading} />}
      {file && <UploadedFileList files={[file]} onRemove={reset} />}
      {file && (
        <div className="rounded-xl border bg-card/60 p-4 space-y-3">
          <Label>Compression level</Label>
          <RadioGroup
            value={level}
            onValueChange={(v) => setLevel(v as CompressLevel)}
            className="grid sm:grid-cols-3 gap-2"
          >
            {([
              { v: "low", t: "Low", d: "Best quality" },
              { v: "medium", t: "Medium", d: "Balanced" },
              { v: "high", t: "High", d: "Smallest file" },
            ] as const).map((o) => (
              <label
                key={o.v}
                className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                  level === o.v ? "border-primary bg-primary/5" : "hover:bg-accent/30"
                }`}
              >
                <RadioGroupItem value={o.v} className="mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{o.t}</p>
                  <p className="text-xs text-muted-foreground">{o.d}</p>
                </div>
              </label>
            ))}
          </RadioGroup>
        </div>
      )}
      {loading && <ProcessingProgress label="Compressing pages…" progress={progress} />}
      <div className="flex justify-end">
        <Button onClick={run} disabled={!file || loading} size="lg">
          Compress PDF
        </Button>
      </div>
    </PDFToolLayout>
  );
};

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg border bg-card p-3">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className="font-semibold mt-0.5">{value}</p>
  </div>
);
