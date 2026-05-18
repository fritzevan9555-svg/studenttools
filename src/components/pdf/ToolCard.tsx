import { LucideIcon, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  icon: LucideIcon;
  title: string;
  description: string;
  onClick: () => void;
}

export const ToolCard = ({ icon: Icon, title, description, onClick }: Props) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left rounded-2xl border bg-card/70 backdrop-blur p-5 transition-all hover:border-primary/50 hover:shadow-[var(--shadow-card)] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 flex flex-col gap-4 h-full"
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center text-primary-foreground"
        style={{ background: "var(--gradient-primary)" }}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div className="flex-1">
        <h3 className="font-semibold text-base">{title}</h3>
        <p className="text-sm text-muted-foreground mt-1">{description}</p>
      </div>
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary group-hover:gap-2 transition-all">
        Open <ArrowRight className="w-4 h-4" />
      </span>
    </button>
  );
};
