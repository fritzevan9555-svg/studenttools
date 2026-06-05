import { AdsterraBanner } from "./AdsterraBanner";
import { hasBanner } from "@/config/ads";

/**
 * A glassmorphic ad slot shown below result/download UI after a successful
 * process. Renders nothing when no banner key is configured.
 */
export const PostProcessAdCard = ({ className = "" }: { className?: string }) => {
  if (!hasBanner()) return null;
  return (
    <div
      className={`rounded-2xl border bg-card/60 backdrop-blur p-4 flex flex-col items-center gap-2 ${className}`}
    >
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
        Ad · keeps StudentTools free
      </p>
      <AdsterraBanner />
    </div>
  );
};
