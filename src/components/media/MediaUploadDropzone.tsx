import { useCallback, useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  hint?: string;
  validate?: (file: File) => string | null;
}

export const MediaUploadDropzone = ({
  accept,
  multiple = false,
  onFiles,
  hint,
  validate,
}: Props) => {
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (list: FileList | null) => {
      if (!list || list.length === 0) return;
      const arr = Array.from(list);
      if (validate) {
        for (const f of arr) {
          const err = validate(f);
          if (err) {
            setError(err);
            return;
          }
        }
      }
      setError(null);
      onFiles(multiple ? arr : [arr[0]]);
    },
    [multiple, onFiles, validate]
  );

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-2xl border-2 border-dashed p-10 text-center cursor-pointer transition-all bg-card/50",
          drag
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-card"
        )}
      >
        <div
          className="w-14 h-14 mx-auto mb-3 rounded-2xl flex items-center justify-center text-primary-foreground"
          style={{ background: "var(--gradient-primary)" }}
        >
          <UploadCloud className="w-7 h-7" />
        </div>
        <p className="font-medium">
          Drop {multiple ? "files" : "file"} here, or click to browse
        </p>
        {hint && <p className="text-sm text-muted-foreground mt-1">{hint}</p>}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>
      {error && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
