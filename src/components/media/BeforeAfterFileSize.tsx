import { formatFileSize, calculateReduction } from "@/lib/media-compress";

interface Props {
  original: number;
  compressed: number;
  className?: string;
}

export const BeforeAfterFileSize = ({ original, compressed, className }: Props) => {
  const { saved, percentage } = calculateReduction(original, compressed);
  const isReduction = compressed <= original;
  return (
    <div className={className}>
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="Original" value={formatFileSize(original)} />
        <Stat label="Compressed" value={formatFileSize(compressed)} />
        <Stat
          label={isReduction ? "Saved" : "Larger by"}
          value={`${formatFileSize(saved || Math.abs(original - compressed))} · ${percentage.toFixed(0)}%`}
          accent={isReduction}
        />
      </div>
    </div>
  );
};

const Stat = ({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) => (
  <div className="rounded-lg border bg-card/60 p-3">
    <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
    <div className={`mt-1 font-semibold ${accent ? "text-success" : ""}`}>{value}</div>
  </div>
);
