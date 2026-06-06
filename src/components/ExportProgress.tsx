import { useEffect, useRef, useState } from "react";
import { Sparkles, Loader2, CheckCircle2 } from "lucide-react";

interface ExportProgressProps {
  progress: number; // 0..1
  stage: string;
}

/**
 * A "very satisfying" export progress bar:
 * - Smoothly interpolated value (no jitter)
 * - Animated gradient fill with shimmer sweep
 * - Glow pulse + floating sparkles
 * - Live percent + stage label + elapsed time
 * - Completion flourish
 */
export function ExportProgress({ progress, stage }: ExportProgressProps) {
  const target = Math.max(0, Math.min(1, progress));
  const [display, setDisplay] = useState(target);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number>(performance.now());
  const rafRef = useRef<number>();

  // Smoothly ease the displayed value toward the target
  useEffect(() => {
    const tick = () => {
      setDisplay((d) => {
        const diff = target - d;
        if (Math.abs(diff) < 0.0005) return target;
        return d + diff * 0.12;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target]);

  // Elapsed timer
  useEffect(() => {
    const id = setInterval(() => {
      setElapsed((performance.now() - startRef.current) / 1000);
    }, 100);
    return () => clearInterval(id);
  }, []);

  const pct = Math.round(display * 100);
  const done = target >= 0.999;

  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${m}:${r.toString().padStart(2, "0")}`;
  };

  // ETA estimate
  const eta =
    display > 0.02 && !done
      ? Math.max(0, (elapsed / display) * (1 - display))
      : 0;

  return (
    <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-card/90 via-card/70 to-card/90 p-5 shadow-lg backdrop-blur">
      {/* Ambient glow */}
      <div
        className="pointer-events-none absolute -inset-px opacity-60 blur-2xl transition-opacity"
        style={{
          background: `radial-gradient(60% 80% at ${pct}% 50%, hsl(var(--primary) / 0.35), transparent 70%)`,
        }}
      />

      <div className="relative flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          {done ? (
            <CheckCircle2 className="w-4 h-4 text-primary animate-scale-in" />
          ) : (
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
          )}
          <span>{done ? "Finalizing…" : stage || "Processing"}</span>
        </div>
        <div className="flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-bold bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">
            {pct}%
          </span>
        </div>
      </div>

      {/* The bar */}
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted/60 ring-1 ring-border/50">
        {/* Track sheen */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),transparent)]" />

        {/* Fill */}
        <div
          className="relative h-full rounded-full transition-[width] duration-200 ease-out"
          style={{
            width: `${display * 100}%`,
            background:
              "linear-gradient(90deg, hsl(var(--primary)) 0%, hsl(var(--primary) / 0.8) 40%, hsl(var(--primary)) 100%)",
            boxShadow:
              "0 0 12px hsl(var(--primary) / 0.6), 0 0 30px hsl(var(--primary) / 0.35)",
          }}
        >
          {/* Shimmer sweep */}
          <div
            className="absolute inset-0 opacity-80"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.5) 50%, transparent 100%)",
              backgroundSize: "200% 100%",
              animation: "exportShimmer 1.6s linear infinite",
            }}
          />
          {/* Diagonal stripes */}
          <div
            className="absolute inset-0 opacity-25 mix-blend-overlay"
            style={{
              backgroundImage:
                "repeating-linear-gradient(45deg, rgba(255,255,255,0.35) 0 8px, transparent 8px 16px)",
              animation: "exportStripes 0.9s linear infinite",
            }}
          />
        </div>

        {/* Leading edge spark */}
        {!done && display > 0.01 && (
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-[left] duration-200 ease-out"
            style={{ left: `${display * 100}%` }}
          >
            <Sparkles className="w-4 h-4 text-primary-foreground drop-shadow-[0_0_6px_hsl(var(--primary))] animate-pulse" />
          </div>
        )}
      </div>

      {/* Meta row */}
      <div className="relative mt-3 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
        <span>Elapsed {fmt(elapsed)}</span>
        <span className="opacity-80">
          {done ? "Wrapping up" : eta > 0 ? `ETA ${fmt(eta)}` : "Estimating…"}
        </span>
      </div>

      {/* Keyframes */}
      <style>{`
        @keyframes exportShimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        @keyframes exportStripes {
          0% { background-position: 0 0; }
          100% { background-position: 32px 0; }
        }
      `}</style>
    </div>
  );
}
