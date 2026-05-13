import { Settings2 } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type OutputFormat = "original" | "image/jpeg" | "image/png" | "image/webp";

interface QualityControlsProps {
  format: OutputFormat;
  quality: number;
  onFormatChange: (f: OutputFormat) => void;
  onQualityChange: (q: number) => void;
}

const isLossless = (f: OutputFormat) => f === "image/png";

export const QualityControls = ({
  format,
  quality,
  onFormatChange,
  onQualityChange,
}: QualityControlsProps) => {
  const lossless = isLossless(format);

  return (
    <div
      className="rounded-2xl border bg-card/70 backdrop-blur p-5 space-y-4"
      style={{ boxShadow: "var(--shadow-card)" }}
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        <Settings2 className="w-4 h-4 text-primary" />
        Output settings
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <label className="text-xs uppercase tracking-wide text-muted-foreground">
            Format
          </label>
          <Select
            value={format}
            onValueChange={(v) => onFormatChange(v as OutputFormat)}
          >
            <SelectTrigger className="rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="original">Same as original</SelectItem>
              <SelectItem value="image/jpeg">JPEG (smaller, lossy)</SelectItem>
              <SelectItem value="image/webp">WebP (best compression)</SelectItem>
              <SelectItem value="image/png">PNG (lossless)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs uppercase tracking-wide text-muted-foreground">
              Quality
            </label>
            <span className="text-xs font-mono text-muted-foreground">
              {lossless ? "—" : `${Math.round(quality * 100)}%`}
            </span>
          </div>
          <Slider
            value={[Math.round(quality * 100)]}
            min={10}
            max={100}
            step={1}
            disabled={lossless}
            onValueChange={(v) => onQualityChange((v[0] ?? 92) / 100)}
            aria-label="Output quality"
          />
          <p className="text-xs text-muted-foreground">
            {lossless
              ? "PNG is lossless — quality has no effect."
              : "Lower = smaller file, higher = sharper image."}
          </p>
        </div>
      </div>
    </div>
  );
};
