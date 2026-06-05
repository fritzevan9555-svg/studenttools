import { ReactNode } from "react";
import { ArrowLeft, AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

interface Props {
  title: string;
  description: string;
  icon: ReactNode;
  onBack: () => void;
  onReset?: () => void;
  loading?: boolean;
  error?: string | null;
  success?: ReactNode;
  children: ReactNode;
}

export const PDFToolLayout = ({
  title,
  description,
  icon,
  onBack,
  onReset,
  error,
  success,
  children,
}: Props) => {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4" /> All tools
        </Button>
        {onReset && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Start over
          </Button>
        )}
      </div>

      <div className="flex items-start gap-4">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center text-primary-foreground shrink-0"
          style={{ background: "var(--gradient-primary)" }}
        >
          {icon}
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="text-muted-foreground mt-1">{description}</p>
        </div>
      </div>

      <div className="space-y-4">{children}</div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-destructive">Something went wrong</p>
            <p className="text-destructive/90 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {success && (
        <div className="rounded-2xl border border-success/40 bg-success/10 p-5 space-y-3">
          <div className="flex items-center gap-2 text-success font-medium">
            <CheckCircle2 className="w-5 h-5" /> Ready to download
          </div>
          {success}
          <PostProcessAdCard className="mt-3" />
        </div>
      )}
    </div>
  );
};
