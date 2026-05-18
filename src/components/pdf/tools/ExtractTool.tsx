import { useEffect, useState } from "react";
import { FileOutput } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { FileUploadDropzone } from "@/components/pdf/FileUploadDropzone";
import { UploadedFileList, type UploadedFile } from "@/components/pdf/UploadedFileList";
import { PageRangeInput } from "@/components/pdf/PageRangeInput";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import {
  baseName,
  extractPages,
  getPageCount,
  parsePageRanges,
  validatePdf,
} from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

export const ExtractTool = ({ onBack }: Props) => {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [range, setRange] = useState("");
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
      const blob = await extractPages(file.file, parsed.pages);
      setResult(blob);
      toast.success("Pages extracted");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to extract pages.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PDFToolLayout
      title="Extract Pages"
      description="Pick the pages you want and save them as a new PDF."
      icon={<FileOutput className="w-6 h-6" />}
      onBack={onBack}
      onReset={file || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result &&
        file && (
          <DownloadResultButton
            blob={result}
            filename={`${baseName(file.file.name)}-extracted.pdf`}
            label="Download extracted PDF"
          />
        )
      }
    >
      {!file && <FileUploadDropzone onFiles={handle} disabled={loading} />}
      {file && <UploadedFileList files={[file]} onRemove={reset} />}
      {file && (
        <PageRangeInput
          value={range}
          onChange={setRange}
          totalPages={file.pageCount}
          label="Pages to extract"
        />
      )}
      {loading && <ProcessingProgress label="Extracting pages…" />}
      <div className="flex justify-end">
        <Button onClick={run} disabled={!canRun} size="lg">
          Extract pages
        </Button>
      </div>
    </PDFToolLayout>
  );
};
