import { useCallback, useRef, useState } from "react";
import { Upload, ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface DropzoneProps {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

export const Dropzone = ({ onFiles, disabled }: DropzoneProps) => {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (disabled) return;
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length) onFiles(files);
    },
    [onFiles, disabled]
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !disabled) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label="Upload image by clicking or dragging a file here"
      aria-disabled={disabled}
      className={cn(
        "relative w-full rounded-3xl border-2 border-dashed p-10 sm:p-16 transition-all cursor-pointer",
        "bg-card/60 backdrop-blur-sm hover:bg-card",
        "focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30",
        dragOver
          ? "border-primary bg-primary/5 scale-[1.01]"
          : "border-border hover:border-primary/50",
        disabled && "opacity-60 pointer-events-none"
      )}
      style={{ boxShadow: dragOver ? "var(--shadow-glow)" : undefined }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
      <div className="flex flex-col items-center text-center gap-4">
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center text-primary-foreground"
          style={{ background: "var(--gradient-primary)" }}
        >
          {dragOver ? <ImageIcon className="w-8 h-8" /> : <Upload className="w-8 h-8" />}
        </div>
        <div>
          <h3 className="text-xl font-semibold">
            {dragOver ? "Drop your images here" : "Drag & drop images"}
          </h3>
          <p className="text-muted-foreground mt-1 text-sm">
            or <span className="text-primary font-medium">click to browse</span> · JPEG, PNG, WebP · up to 25 MB each
          </p>
        </div>
      </div>
    </div>
  );
};
