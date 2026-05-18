import { useEffect, useState } from "react";
import { LayoutGrid, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { FileUploadDropzone } from "@/components/pdf/FileUploadDropzone";
import { UploadedFileList, type UploadedFile } from "@/components/pdf/UploadedFileList";
import { PDFPreview, type PreviewPage } from "@/components/pdf/PDFPreview";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import {
  baseName,
  getPageCount,
  reorderAndRemove,
  validatePdf,
} from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

export const ReorderTool = ({ onBack }: Props) => {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [pages, setPages] = useState<PreviewPage[]>([]);
  const [history, setHistory] = useState<PreviewPage[][]>([]);
  const [loading, setLoading] = useState(false);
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
    setPages([]);
    setHistory([]);
    setResult(null);
    setError(null);
  };

  const reset = () => {
    setFile(null);
    setPages([]);
    setHistory([]);
    setResult(null);
    setError(null);
  };

  const updatePages = (next: PreviewPage[]) => {
    setHistory((h) => [...h, pages].slice(-20));
    setPages(next);
  };

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setPages(prev);
      return h.slice(0, -1);
    });
  };

  const run = async () => {
    if (!file || !pages.length) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const blob = await reorderAndRemove(file.file, pages.map((p) => p.page));
      setResult(blob);
      toast.success("Saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save PDF.");
    } finally {
      setLoading(false);
    }
  };

  const removed = (file?.pageCount ?? 0) - pages.length;

  return (
    <PDFToolLayout
      title="Reorder / Remove Pages"
      description="Drag pages to reorder them, or delete the ones you don't need."
      icon={<LayoutGrid className="w-6 h-6" />}
      onBack={onBack}
      onReset={file || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result &&
        file && (
          <DownloadResultButton
            blob={result}
            filename={`${baseName(file.file.name)}-modified.pdf`}
            label="Download modified PDF"
          />
        )
      }
    >
      {!file && <FileUploadDropzone onFiles={handle} disabled={loading} />}
      {file && <UploadedFileList files={[file]} onRemove={reset} />}
      {file && (
        <>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-sm text-muted-foreground">
              {pages.length} page{pages.length === 1 ? "" : "s"} kept
              {removed > 0 && <span className="text-destructive"> · {removed} removed</span>}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={undo}
              disabled={!history.length}
            >
              <Undo2 className="w-4 h-4" /> Undo
            </Button>
          </div>
          <PDFPreview
            file={file.file}
            pages={pages}
            setPages={updatePages}
            allowReorder
            allowDelete
          />
        </>
      )}
      {loading && <ProcessingProgress label="Saving modified PDF…" />}
      <div className="flex justify-end">
        <Button onClick={run} disabled={!file || !pages.length || loading} size="lg">
          Save modified PDF
        </Button>
      </div>
    </PDFToolLayout>
  );
};
