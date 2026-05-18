import { useEffect, useMemo, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PDFToolLayout } from "@/components/pdf/PDFToolLayout";
import { FileUploadDropzone } from "@/components/pdf/FileUploadDropzone";
import { UploadedFileList, type UploadedFile } from "@/components/pdf/UploadedFileList";
import { PageRangeInput } from "@/components/pdf/PageRangeInput";
import { ProcessingProgress } from "@/components/pdf/ProcessingProgress";
import { DownloadResultButton } from "@/components/pdf/DownloadResultButton";
import {
  baseName,
  formatBytes,
  getPageCount,
  parsePageRanges,
  validatePdf,
} from "@/lib/pdf-utils";
import {
  createNUpPdf,
  PRESET_LAYOUTS,
  type Fitting,
  type NUpResult,
  type Orientation,
  type PageOrder,
  type PaperSize,
  type Unit,
} from "@/lib/pdf-nup";

interface Props {
  onBack: () => void;
}

type RangeMode = "all" | "custom";
type LayoutMode = "preset" | "custom";

export const NUpTool = ({ onBack }: Props) => {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [rangeMode, setRangeMode] = useState<RangeMode>("all");
  const [range, setRange] = useState("");

  const [layoutMode, setLayoutMode] = useState<LayoutMode>("preset");
  const [presetPages, setPresetPages] = useState<number>(4);
  const [customRows, setCustomRows] = useState(2);
  const [customCols, setCustomCols] = useState(2);

  const [pageOrder, setPageOrder] = useState<PageOrder>("lrtb");
  const [paperSize, setPaperSize] = useState<PaperSize>("auto");
  const [customW, setCustomW] = useState(210);
  const [customH, setCustomH] = useState(297);
  const [customUnit, setCustomUnit] = useState<Unit>("mm");
  const [orientation, setOrientation] = useState<Orientation>("auto");

  const [margin, setMargin] = useState(20);
  const [gap, setGap] = useState(12);
  const [fitting, setFitting] = useState<Fitting>("fit");
  const [autoRotate, setAutoRotate] = useState(true);
  const [showBorders, setShowBorders] = useState(false);
  const [showPageNumbers, setShowPageNumbers] = useState(false);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<number | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NUpResult | null>(null);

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
    setRangeMode("all");
    setResult(null);
    setError(null);
    setProgress(undefined);
  };

  const { rows, cols } = useMemo(() => {
    if (layoutMode === "custom") return { rows: customRows, cols: customCols };
    const preset = PRESET_LAYOUTS.find((p) => p.pages === presetPages) ?? PRESET_LAYOUTS[1];
    return { rows: preset.rows, cols: preset.cols };
  }, [layoutMode, presetPages, customRows, customCols]);

  const pagesPerSheet = rows * cols;

  const parsed = parsePageRanges(range, file?.pageCount);
  const rangeOk =
    rangeMode === "all" ? true : range.trim() !== "" && !parsed.error && parsed.pages.length > 0;

  const selectedPages = useMemo(() => {
    if (!file?.pageCount) return [];
    if (rangeMode === "all")
      return Array.from({ length: file.pageCount }, (_, i) => i + 1);
    return parsed.pages;
  }, [file?.pageCount, rangeMode, parsed.pages]);

  const sheetCount = selectedPages.length
    ? Math.ceil(selectedPages.length / pagesPerSheet)
    : 0;

  const layoutValid =
    rows >= 1 &&
    rows <= 6 &&
    cols >= 1 &&
    cols <= 6 &&
    pagesPerSheet <= 36 &&
    pagesPerSheet >= 1;

  const canRun =
    !!file &&
    !loading &&
    rangeOk &&
    layoutValid &&
    selectedPages.length > 0 &&
    (paperSize !== "custom" || (customW > 0 && customH > 0));

  const run = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const r = await createNUpPdf({
        file: file.file,
        selectedPages,
        rows,
        cols,
        pageOrder,
        paperSize,
        customPaper:
          paperSize === "custom"
            ? { width: customW, height: customH, unit: customUnit }
            : undefined,
        orientation,
        margin,
        gap,
        fitting,
        autoRotate,
        showBorders,
        showPageNumbers,
        onProgress: setProgress,
      });
      setResult(r);
      toast.success("PDF layout ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create PDF layout.");
    } finally {
      setLoading(false);
    }
  };

  const previewCells = Array.from({ length: pagesPerSheet }, (_, slot) => {
    const srcIdx = slot;
    const pageNum = selectedPages[srcIdx];
    return { slot, pageNum };
  });

  return (
    <PDFToolLayout
      title="Multiple Pages Per Sheet"
      description="Arrange several PDF pages onto each output sheet for compact printing or sharing."
      icon={<LayoutGrid className="w-6 h-6" />}
      onBack={onBack}
      onReset={file || result ? reset : undefined}
      loading={loading}
      error={error}
      success={
        result &&
        file && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <SummaryRow label="Original file" value={file.file.name} />
              <SummaryRow label="Original pages" value={String(file.pageCount ?? "—")} />
              <SummaryRow label="Selected pages" value={String(result.selectedCount)} />
              <SummaryRow label="Pages per sheet" value={String(result.pagesPerSheet)} />
              <SummaryRow label="Output sheets" value={String(result.sheetCount)} />
              <SummaryRow label="Output size" value={formatBytes(result.blob.size)} />
            </div>
            <DownloadResultButton
              blob={result.blob}
              filename={`${baseName(file.file.name)}-multiple-pages-per-sheet.pdf`}
              label="Download PDF"
            />
          </div>
        )
      }
    >
      {!file && <FileUploadDropzone onFiles={handle} disabled={loading} />}
      {file && <UploadedFileList files={[file]} onRemove={reset} />}

      {file && (
        <div className="grid lg:grid-cols-[1fr_360px] gap-4">
          <div className="space-y-4">
            {/* Pages to include */}
            <Section title="Pages to include">
              <RadioGroup
                value={rangeMode}
                onValueChange={(v) => setRangeMode(v as RangeMode)}
                className="grid sm:grid-cols-2 gap-2"
              >
                <RadioCard value="all" current={rangeMode} title="All pages" />
                <RadioCard value="custom" current={rangeMode} title="Custom page range" />
              </RadioGroup>
              {rangeMode === "custom" && (
                <div className="pt-3">
                  <PageRangeInput
                    value={range}
                    onChange={setRange}
                    totalPages={file.pageCount}
                    label="Pages"
                  />
                </div>
              )}
            </Section>

            {/* Layout */}
            <Section title="Layout">
              <p className="text-xs text-muted-foreground -mt-1">
                Choose how many original PDF pages should appear on each new sheet.
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {PRESET_LAYOUTS.map((p) => (
                  <button
                    key={p.pages}
                    type="button"
                    onClick={() => {
                      setLayoutMode("preset");
                      setPresetPages(p.pages);
                    }}
                    className={`rounded-lg border p-3 text-sm font-medium transition-colors ${
                      layoutMode === "preset" && presetPages === p.pages
                        ? "border-primary bg-primary/5 text-primary"
                        : "hover:bg-accent/30"
                    }`}
                  >
                    {p.pages}
                    <span className="block text-[10px] uppercase tracking-wide text-muted-foreground mt-0.5">
                      {p.rows}×{p.cols}
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setLayoutMode("custom")}
                  className={`rounded-lg border p-3 text-sm font-medium transition-colors ${
                    layoutMode === "custom"
                      ? "border-primary bg-primary/5 text-primary"
                      : "hover:bg-accent/30"
                  }`}
                >
                  Custom
                </button>
              </div>
              {layoutMode === "custom" && (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="rows">Rows (1–6)</Label>
                    <Input
                      id="rows"
                      type="number"
                      min={1}
                      max={6}
                      value={customRows}
                      onChange={(e) =>
                        setCustomRows(Math.max(1, Math.min(6, Number(e.target.value) || 1)))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cols">Columns (1–6)</Label>
                    <Input
                      id="cols"
                      type="number"
                      min={1}
                      max={6}
                      value={customCols}
                      onChange={(e) =>
                        setCustomCols(Math.max(1, Math.min(6, Number(e.target.value) || 1)))
                      }
                    />
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground pt-1">
                Your layout will place{" "}
                <span className="font-medium text-foreground">{pagesPerSheet}</span> pages on each
                output sheet.
                {pagesPerSheet > 36 && (
                  <span className="text-destructive"> Max 36 pages per sheet.</span>
                )}
              </p>
            </Section>

            {/* Output paper size */}
            <Section title="Output sheet size">
              <Select value={paperSize} onValueChange={(v) => setPaperSize(v as PaperSize)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Same as original first page</SelectItem>
                  <SelectItem value="A4">A4</SelectItem>
                  <SelectItem value="Letter">Letter</SelectItem>
                  <SelectItem value="Legal">Legal</SelectItem>
                  <SelectItem value="A3">A3</SelectItem>
                  <SelectItem value="A5">A5</SelectItem>
                  <SelectItem value="custom">Custom size</SelectItem>
                </SelectContent>
              </Select>
              {paperSize === "custom" && (
                <div className="grid grid-cols-3 gap-3 pt-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="cw">Width</Label>
                    <Input
                      id="cw"
                      type="number"
                      min={1}
                      value={customW}
                      onChange={(e) => setCustomW(Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ch">Height</Label>
                    <Input
                      id="ch"
                      type="number"
                      min={1}
                      value={customH}
                      onChange={(e) => setCustomH(Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Unit</Label>
                    <Select value={customUnit} onValueChange={(v) => setCustomUnit(v as Unit)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mm">mm</SelectItem>
                        <SelectItem value="in">inches</SelectItem>
                        <SelectItem value="pt">points</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </Section>

            {/* Orientation */}
            <Section title="Orientation">
              <RadioGroup
                value={orientation}
                onValueChange={(v) => setOrientation(v as Orientation)}
                className="grid grid-cols-3 gap-2"
              >
                <RadioCard value="auto" current={orientation} title="Auto" />
                <RadioCard value="portrait" current={orientation} title="Portrait" />
                <RadioCard value="landscape" current={orientation} title="Landscape" />
              </RadioGroup>
            </Section>

            {/* Page order */}
            <Section title="Page order">
              <p className="text-xs text-muted-foreground -mt-1">
                Controls the order pages are placed inside each sheet.
              </p>
              <Select value={pageOrder} onValueChange={(v) => setPageOrder(v as PageOrder)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="lrtb">Left to right, top to bottom</SelectItem>
                  <SelectItem value="tblr">Top to bottom, left to right</SelectItem>
                  <SelectItem value="rltb">Right to left, top to bottom</SelectItem>
                  <SelectItem value="btlr">Bottom to top, left to right</SelectItem>
                </SelectContent>
              </Select>
            </Section>

            {/* Spacing */}
            <Section title="Spacing">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="margin">Outer margin</Label>
                  <span className="text-xs text-muted-foreground">{margin} pt</span>
                </div>
                <Slider
                  id="margin"
                  min={0}
                  max={72}
                  step={1}
                  value={[margin]}
                  onValueChange={([v]) => setMargin(v)}
                />
              </div>
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="gap">Gap between pages</Label>
                  <span className="text-xs text-muted-foreground">{gap} pt</span>
                </div>
                <Slider
                  id="gap"
                  min={0}
                  max={72}
                  step={1}
                  value={[gap]}
                  onValueChange={([v]) => setGap(v)}
                />
              </div>
            </Section>

            {/* Fitting */}
            <Section title="Page fitting">
              <RadioGroup
                value={fitting}
                onValueChange={(v) => setFitting(v as Fitting)}
                className="grid sm:grid-cols-3 gap-2"
              >
                <RadioCard value="fit" current={fitting} title="Fit entire page" />
                <RadioCard value="fill" current={fitting} title="Fill cell / crop" />
                <RadioCard value="stretch" current={fitting} title="Stretch to cell" />
              </RadioGroup>
              <p className="text-xs text-muted-foreground pt-1">
                Fit entire page is recommended to avoid cutting off content.
              </p>
            </Section>

            {/* Optional */}
            <Section title="Options">
              <div className="flex items-center justify-between">
                <Label htmlFor="auto-rotate" className="cursor-pointer">
                  Auto-rotate pages for best fit
                </Label>
                <Switch
                  id="auto-rotate"
                  checked={autoRotate}
                  onCheckedChange={setAutoRotate}
                />
              </div>
              <div className="flex items-center gap-2 pt-2">
                <Checkbox
                  id="borders"
                  checked={showBorders}
                  onCheckedChange={(v) => setShowBorders(!!v)}
                />
                <Label htmlFor="borders" className="cursor-pointer">
                  Add border around each page
                </Label>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <Checkbox
                  id="labels"
                  checked={showPageNumbers}
                  onCheckedChange={(v) => setShowPageNumbers(!!v)}
                />
                <Label htmlFor="labels" className="cursor-pointer">
                  Show original page numbers under each page
                </Label>
              </div>
            </Section>
          </div>

          {/* Preview / summary panel */}
          <aside className="space-y-4">
            <div className="rounded-xl border bg-card/60 p-4 space-y-3 sticky top-4">
              <h3 className="font-semibold text-sm">Preview</h3>
              <div
                className="w-full rounded-md border bg-background overflow-hidden mx-auto"
                style={{
                  aspectRatio:
                    orientation === "landscape"
                      ? "1.414 / 1"
                      : orientation === "portrait"
                      ? "1 / 1.414"
                      : cols > rows
                      ? "1.414 / 1"
                      : "1 / 1.414",
                }}
              >
                <div
                  className="grid h-full w-full p-2"
                  style={{
                    gridTemplateRows: `repeat(${rows}, 1fr)`,
                    gridTemplateColumns: `repeat(${cols}, 1fr)`,
                    gap: "4px",
                  }}
                >
                  {previewCells.map(({ slot, pageNum }) => {
                    const order = pageOrder;
                    // Visual order matches actual page placement
                    const idx = (() => {
                      switch (order) {
                        case "lrtb":
                          return slot;
                        case "tblr": {
                          const r = slot % rows;
                          const c = Math.floor(slot / rows);
                          return r * cols + c;
                        }
                        case "rltb": {
                          const r = Math.floor(slot / cols);
                          const c = cols - 1 - (slot % cols);
                          return r * cols + c;
                        }
                        case "btlr": {
                          const c = Math.floor(slot / rows);
                          const r = rows - 1 - (slot % rows);
                          return r * cols + c;
                        }
                      }
                    })();
                    return (
                      <div
                        key={slot}
                        style={{ order: idx }}
                        className="rounded-sm border border-dashed border-primary/40 bg-primary/5 flex items-center justify-center text-[10px] text-muted-foreground"
                      >
                        {pageNum ? `p${pageNum}` : "—"}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="text-xs text-muted-foreground space-y-1">
                <SummaryRow label="Input pages" value={String(file.pageCount ?? "—")} />
                <SummaryRow label="Selected" value={String(selectedPages.length)} />
                <SummaryRow label="Pages / sheet" value={String(pagesPerSheet)} />
                <SummaryRow label="Output sheets" value={String(sheetCount)} />
              </div>
              {selectedPages.length > 0 && (
                <p className="text-xs text-muted-foreground border-t pt-2">
                  {selectedPages.length} selected page
                  {selectedPages.length === 1 ? "" : "s"} will become {sheetCount} output sheet
                  {sheetCount === 1 ? "" : "s"} using {pagesPerSheet} per sheet.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}

      {loading && (
        <ProcessingProgress
          label={
            progress === undefined || progress < 5
              ? "Reading PDF…"
              : progress < 100
              ? "Placing pages onto sheets…"
              : "Generating download…"
          }
          progress={progress}
        />
      )}

      <div className="flex justify-end">
        <Button onClick={run} disabled={!canRun} size="lg">
          Create PDF Layout
        </Button>
      </div>
    </PDFToolLayout>
  );
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-xl border bg-card/60 p-4 space-y-3">
    <h3 className="font-semibold text-sm">{title}</h3>
    {children}
  </div>
);

const RadioCard = ({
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

const SummaryRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium truncate max-w-[60%]" title={value}>
      {value}
    </span>
  </div>
);
