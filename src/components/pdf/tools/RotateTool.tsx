import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
  rotatePdf,
  validatePdf,
} from "@/lib/pdf-utils";
import { toast } from "sonner";

interface Props {
  onBack: () => void;
}

type Scope = "all" | "selected";
type Angle = "90" | "270" | "180";

export const RotateTool = ({ onBack }: Props) => {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [angle, setAngle] = useState<Angle>("90");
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
  const rangeOk = scope === "all" || (range.trim() !== "" && !parsed.error);
  const canRun = !!file && !loading && rangeOk;

  const run = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const blob = await rotatePdf(
        file.file,
        Number(angle) as 90 | 180 | 270,
        scope === "all" ? null : parsed.pages
      );
      setResult(blob);
      toast.success("Rotation complete");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to rotate PDF.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PDFToolLayout
      title="Rotate Pages"
      description="Rotate every page or only selected pages by 90°, 180° or 270°."
      icon={<RotateCw className="w-6 h-6" />}
      onBack={onBack}
      onReset={file || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result &&
        file && (
          <DownloadResultButton
            blob={result}
            filename={`${baseName(file.file.name)}-rotated.pdf`}
            label="Download rotated PDF"
          />
        )
      }
    >
      {!file && <FileUploadDropzone onFiles={handle} disabled={loading} />}
      {file && <UploadedFileList files={[file]} onRemove={reset} />}
      {file && (
        <div className="rounded-xl border bg-card/60 p-4 space-y-4">
          <div className="space-y-2">
            <Label>Pages to rotate</Label>
            <RadioGroup
              value={scope}
              onValueChange={(v) => setScope(v as Scope)}
              className="grid sm:grid-cols-2 gap-2"
            >
              <RadioOption value="all" current={scope} title="All pages" />
              <RadioOption value="selected" current={scope} title="Selected pages" />
            </RadioGroup>
          </div>
          {scope === "selected" && (
            <PageRangeInput
              value={range}
              onChange={setRange}
              totalPages={file.pageCount}
              label="Pages"
            />
          )}
          <div className="space-y-2">
            <Label>Rotation</Label>
            <RadioGroup
              value={angle}
              onValueChange={(v) => setAngle(v as Angle)}
              className="grid sm:grid-cols-3 gap-2"
            >
              <RadioOption value="90" current={angle} title="90° clockwise" />
              <RadioOption value="270" current={angle} title="90° counter-clockwise" />
              <RadioOption value="180" current={angle} title="180°" />
            </RadioGroup>
          </div>
        </div>
      )}
      {loading && <ProcessingProgress label="Rotating…" />}
      <div className="flex justify-end">
        <Button onClick={run} disabled={!canRun} size="lg">
          Rotate PDF
        </Button>
      </div>
    </PDFToolLayout>
  );
};

const RadioOption = ({
  value,
  current,
  title,
}: {
  value: string;
  current: string;
  title: string;
}) => (
  <label
    className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer text-sm transition-colors ${
      current === value ? "border-primary bg-primary/5" : "hover:bg-accent/30"
    }`}
  >
    <RadioGroupItem value={value} />
    <span className="font-medium">{title}</span>
  </label>
);
