import { Download, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes, type StripResult } from "@/lib/strip-metadata";

interface ResultCardProps {
  result: StripResult;
  fileName: string;
  onReset: () => void;
}

function buildDownloadName(original: string, type: string) {
  const ext = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
  const base = original.replace(/\.[^.]+$/, "") || "image";
  return `${base}-cleaned.${ext}`;
}

export const ResultCard = ({ result, fileName, onReset }: ResultCardProps) => {
  const downloadName = buildDownloadName(fileName, result.type);
  const diff = result.originalSize - result.cleanedSize;
  const diffPct = ((diff / result.originalSize) * 100).toFixed(1);

  return (
    <div
      className="rounded-3xl bg-card border p-6 sm:p-8 space-y-6"
      style={{ boxShadow: "var(--shadow-card)" }}
    >
      <div className="flex items-center gap-3 text-success">
        <div className="w-10 h-10 rounded-full bg-success/10 flex items-center justify-center">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <p className="font-semibold text-foreground">Metadata removed successfully</p>
          <p className="text-sm text-muted-foreground">
            Your image has been re-encoded and is safe to share.
          </p>
        </div>
      </div>

      <div className="rounded-2xl overflow-hidden bg-muted/40 border">
        <img
          src={result.url}
          alt="Cleaned preview"
          className="w-full max-h-[420px] object-contain"
        />
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <Stat label="Filename" value={fileName} mono />
        <Stat label="Type" value={result.type.replace("image/", "").toUpperCase()} />
        <Stat
          label="Original size"
          value={formatBytes(result.originalSize)}
        />
        <Stat
          label="Cleaned size"
          value={`${formatBytes(result.cleanedSize)} (${diff >= 0 ? "−" : "+"}${Math.abs(Number(diffPct))}%)`}
        />
      </dl>

      <div className="flex flex-col sm:flex-row gap-3">
        <Button
          asChild
          size="lg"
          className="flex-1 rounded-xl text-primary-foreground border-0"
          style={{ background: "var(--gradient-primary)" }}
        >
          <a href={result.url} download={downloadName}>
            <Download className="w-4 h-4 mr-2" />
            Download cleaned image
          </a>
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="rounded-xl"
          onClick={onReset}
        >
          <RotateCcw className="w-4 h-4 mr-2" />
          Clean another
        </Button>
      </div>
    </div>
  );
};

const Stat = ({ label, value, mono }: { label: string; value: string; mono?: boolean }) => (
  <div className="rounded-xl bg-muted/40 px-3 py-2 min-w-0">
    <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
    <dd className={`font-medium truncate ${mono ? "font-mono text-xs" : ""}`} title={value}>
      {value}
    </dd>
  </div>
);
