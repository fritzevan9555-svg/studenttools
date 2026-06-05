import { Download, Loader2, CheckCircle2, AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes, type StripResult } from "@/lib/strip-metadata";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";

export type BatchItemStatus = "queued" | "processing" | "success" | "error";

export interface BatchItem {
  id: string;
  file: File;
  status: BatchItemStatus;
  result?: StripResult;
  error?: string;
}

interface BatchListProps {
  items: BatchItem[];
  onRemove: (id: string) => void;
  onDownloadAll: () => void;
  onClearAll: () => void;
}

function buildDownloadName(original: string, type: string) {
  const ext = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
  const base = original.replace(/\.[^.]+$/, "") || "image";
  return `${base}-cleaned.${ext}`;
}

export const BatchList = ({ items, onRemove, onDownloadAll, onClearAll }: BatchListProps) => {
  const downloadWithAd = useDownloadWithAd();
  const successCount = items.filter((i) => i.status === "success").length;
  const processingCount = items.filter(
    (i) => i.status === "processing" || i.status === "queued"
  ).length;

  return (
    <div
      className="rounded-3xl bg-card border p-5 sm:p-6 space-y-4"
      style={{ boxShadow: "var(--shadow-card)" }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className="font-semibold">
            {items.length} {items.length === 1 ? "image" : "images"}
          </p>
          <p className="text-xs text-muted-foreground">
            {successCount} cleaned
            {processingCount > 0 && ` · ${processingCount} in progress`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl"
            onClick={onClearAll}
          >
            Clear all
          </Button>
          <Button
            size="sm"
            className="rounded-xl text-primary-foreground border-0"
            style={{ background: "var(--gradient-primary)" }}
            disabled={successCount === 0}
            onClick={() => downloadWithAd(onDownloadAll)}
          >
            <Download className="w-4 h-4 mr-2" />
            Download all ({successCount})
          </Button>
        </div>
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-3 rounded-2xl border bg-muted/30 p-3"
          >
            <div className="w-12 h-12 rounded-lg bg-muted overflow-hidden flex items-center justify-center shrink-0">
              {item.result ? (
                <img
                  src={item.result.url}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <StatusIcon status={item.status} />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate" title={item.file.name}>
                {item.file.name}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {item.status === "error" ? (
                  <span className="text-destructive">{item.error}</span>
                ) : item.status === "success" && item.result ? (
                  <>
                    {formatBytes(item.result.originalSize)} →{" "}
                    {formatBytes(item.result.cleanedSize)}
                  </>
                ) : item.status === "processing" ? (
                  "Cleaning…"
                ) : (
                  "Queued"
                )}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {item.status === "success" && item.result && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-lg text-primary"
                  aria-label={`Download ${item.file.name}`}
                  onClick={() =>
                    downloadWithAd(() => {
                      const a = document.createElement("a");
                      a.href = item.result!.url;
                      a.download = buildDownloadName(item.file.name, item.result!.type);
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                    })
                  }
                >
                  <Download className="w-4 h-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-lg text-muted-foreground"
                onClick={() => onRemove(item.id)}
                aria-label={`Remove ${item.file.name}`}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

const StatusIcon = ({ status }: { status: BatchItemStatus }) => {
  if (status === "processing")
    return <Loader2 className="w-5 h-5 text-primary animate-spin" />;
  if (status === "success")
    return <CheckCircle2 className="w-5 h-5 text-success" />;
  if (status === "error")
    return <AlertCircle className="w-5 h-5 text-destructive" />;
  return <Loader2 className="w-5 h-5 text-muted-foreground opacity-50" />;
};
