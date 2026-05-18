import { useCallback, useRef, useState } from "react";
import { Upload, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  label?: string;
  hint?: string;
}

export const FileUploadDropzone = ({
  onFiles,
  multiple = false,
  disabled,
  label,
  hint,
}: Props) => {
  const [drag, setDrag] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const handle = useCallback(
    (files: File[]) => {
      const pdfs = files.filter(
        (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
      );
      if (!pdfs.length) return;
      onFiles(multiple ? pdfs : [pdfs[0]]);
    },
    [onFiles, multiple]
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (disabled) return;
        handle(Array.from(e.dataTransfer.files ?? []));
      }}
      onClick={() => !disabled && ref.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !disabled) {
          e.preventDefault();
          ref.current?.click();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={label ?? "Upload PDF"}
      aria-disabled={disabled}
      className={cn(
        "relative w-full rounded-2xl border-2 border-dashed p-8 sm:p-10 transition-all cursor-pointer",
        "bg-card/60 backdrop-blur-sm hover:bg-card",
        "focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30",
        drag ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
        disabled && "opacity-60 pointer-events-none"
      )}
    >
      <input
        ref={ref}
        type="file"
        accept="application/pdf,.pdf"
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) handle(files);
          e.target.value = "";
        }}
      />
      <div className="flex flex-col items-center text-center gap-3">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground"
          style={{ background: "var(--gradient-primary)" }}
        >
          {drag ? <FileText className="w-7 h-7" /> : <Upload className="w-7 h-7" />}
        </div>
        <div>
          <h3 className="text-lg font-semibold">
            {label ?? (multiple ? "Drag & drop PDFs" : "Drag & drop a PDF")}
          </h3>
          <p className="text-muted-foreground mt-1 text-sm">
            {hint ?? (
              <>
                or <span className="text-primary font-medium">click to browse</span> · PDF only
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
