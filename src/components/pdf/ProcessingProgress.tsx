import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";

interface Props {
  label?: string;
  progress?: number; // 0-100, undefined = indeterminate
}

export const ProcessingProgress = ({ label = "Processing…", progress }: Props) => {
  return (
    <div className="rounded-xl border bg-card/70 p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        {label}
        {typeof progress === "number" && <span className="ml-auto text-muted-foreground">{progress}%</span>}
      </div>
      {typeof progress === "number" ? (
        <Progress value={progress} />
      ) : (
        <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
          <div className="h-full w-1/3 animate-pulse bg-primary" />
        </div>
      )}
    </div>
  );
};
