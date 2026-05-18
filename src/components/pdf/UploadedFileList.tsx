import { FileText, X, GripVertical, ArrowUp, ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/pdf-utils";

export interface UploadedFile {
  id: string;
  file: File;
  pageCount?: number;
}

interface Props {
  files: UploadedFile[];
  onRemove?: (id: string) => void;
  onReorder?: (from: number, to: number) => void;
  reorderable?: boolean;
}

export const UploadedFileList = ({ files, onRemove, onReorder, reorderable }: Props) => {
  if (!files.length) return null;
  return (
    <ul className="space-y-2">
      {files.map((f, idx) => (
        <li
          key={f.id}
          className="flex items-center gap-3 rounded-xl border bg-card/70 backdrop-blur p-3"
        >
          {reorderable && <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />}
          <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium truncate text-sm">{f.file.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(f.file.size)}
              {f.pageCount ? ` · ${f.pageCount} page${f.pageCount === 1 ? "" : "s"}` : ""}
            </p>
          </div>
          {reorderable && onReorder && (
            <div className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={idx === 0}
                onClick={() => onReorder(idx, idx - 1)}
                aria-label="Move up"
              >
                <ArrowUp className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={idx === files.length - 1}
                onClick={() => onReorder(idx, idx + 1)}
                aria-label="Move down"
              >
                <ArrowDown className="w-4 h-4" />
              </Button>
            </div>
          )}
          {onRemove && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
              onClick={() => onRemove(f.id)}
              aria-label="Remove"
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
};
