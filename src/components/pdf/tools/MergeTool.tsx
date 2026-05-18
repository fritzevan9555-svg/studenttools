import { useState } from "react";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { FileUploadDropzone } from "@/components/pdf/FileUploadDropzone";
import { UploadedFileList, type UploadedFile } from "@/components/pdf/UploadedFileList";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import { getPageCount, mergePdfs, validatePdf } from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

export const MergeTool = ({ onBack }: Props) => {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Blob | null>(null);

  const addFiles = async (incoming: File[]) => {
    const fresh: UploadedFile[] = [];
    for (const f of incoming) {
      const err = validatePdf(f);
      if (err) {
        toast.error(`${f.name}: ${err}`);
        continue;
      }
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      fresh.push({ id, file: f });
    }
    if (!fresh.length) return;
    setFiles((prev) => [...prev, ...fresh]);
    // Lazy-load page counts
    for (const u of fresh) {
      getPageCount(u.file).then((pc) =>
        setFiles((prev) => prev.map((x) => (x.id === u.id ? { ...x, pageCount: pc } : x)))
      );
    }
  };

  const remove = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));
  const reorder = (from: number, to: number) =>
    setFiles((prev) => {
      const next = [...prev];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });

  const reset = () => {
    setFiles([]);
    setResult(null);
    setError(null);
  };

  const run = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const blob = await mergePdfs(files.map((f) => f.file));
      setResult(blob);
      toast.success("Merged successfully");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to merge PDFs.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PDFToolLayout
      title="Merge PDFs"
      description="Combine multiple PDF files into a single document."
      icon={<Layers className="w-6 h-6" />}
      onBack={onBack}
      onReset={files.length || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result && (
          <DownloadResultButton blob={result} filename="merged.pdf" label="Download merged PDF" />
        )
      }
    >
      <FileUploadDropzone onFiles={addFiles} multiple disabled={loading} />
      <UploadedFileList
        files={files}
        onRemove={remove}
        onReorder={reorder}
        reorderable
      />
      {loading && <ProcessingProgress label="Merging PDFs…" />}
      <div className="flex justify-end">
        <Button onClick={run} disabled={files.length < 2 || loading} size="lg">
          Merge {files.length || ""} PDFs
        </Button>
      </div>
      {files.length === 1 && (
        <p className="text-xs text-muted-foreground text-right">Add at least one more PDF to merge.</p>
      )}
    </PDFToolLayout>
  );
};
