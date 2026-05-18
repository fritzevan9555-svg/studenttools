import { useEffect, useState } from "react";
import JSZip from "jszip";
import { Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { FileUploadDropzone } from "@/components/pdf/FileUploadDropzone";
import { UploadedFileList, type UploadedFile } from "@/components/pdf/UploadedFileList";
import { PageRangeInput } from "@/components/pdf/PageRangeInput";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import {
  baseName,
  getPageCount,
  parsePageRanges,
  splitToGroups,
  validatePdf,
} from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

export const SplitTool = ({ onBack }: Props) => {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [range, setRange] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; filename: string } | null>(null);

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
    setRange("");
    setResult(null);
    setError(null);
  };

  const parsed = parsePageRanges(range, file?.pageCount);
  const canRun = !!file && !loading && range.trim() !== "" && !parsed.error;

  const run = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const blobs = await splitToGroups(file.file, parsed.groups);
      const base = baseName(file.file.name);
      if (blobs.length === 1) {
        setResult({ blob: blobs[0], filename: `${base}-split.pdf` });
      } else {
        const zip = new JSZip();
        blobs.forEach((b, i) => {
          const g = parsed.groups[i];
          const label = g.length > 1 ? `${g[0]}-${g[g.length - 1]}` : `${g[0]}`;
          zip.file(`${base}-pages-${label}.pdf`, b);
        });
        const zipBlob = await zip.generateAsync({ type: "blob" });
        setResult({ blob: zipBlob, filename: `${base}-split.zip` });
      }
      toast.success("Split complete");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to split PDF.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PDFToolLayout
      title="Split PDF"
      description="Extract one or several page ranges into separate PDFs."
      icon={<Scissors className="w-6 h-6" />}
      onBack={onBack}
      onReset={file || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result && (
          <DownloadResultButton
            blob={result.blob}
            filename={result.filename}
            label={result.filename.endsWith(".zip") ? "Download ZIP" : "Download PDF"}
          />
        )
      }
    >
      {!file && <FileUploadDropzone onFiles={handle} disabled={loading} />}
      {file && <UploadedFileList files={[file]} onRemove={() => reset()} />}
      {file && (
        <PageRangeInput
          value={range}
          onChange={setRange}
          totalPages={file.pageCount}
          label="Page ranges to extract"
        />
      )}
      {loading && <ProcessingProgress label="Splitting…" />}
      <div className="flex justify-end">
        <Button onClick={run} disabled={!canRun} size="lg">
          Split PDF
        </Button>
      </div>
    </PDFToolLayout>
  );
};
