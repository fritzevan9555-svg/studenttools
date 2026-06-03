import { useCallback, useEffect, useRef, useState } from "react";
import { SplitSquareHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
  aspectRatio?: number; // width / height
  className?: string;
}

/**
 * Smooth, pointer-driven before/after comparison slider.
 * Both images render at identical size, the "after" image is clipped
 * via inset-clip so there are no scale or alignment hacks.
 */
export const BeforeAfterSlider = ({
  beforeUrl,
  afterUrl,
  beforeLabel = "Before",
  afterLabel = "After",
  aspectRatio,
  className,
}: BeforeAfterSliderProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(50);
  const draggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.max(0, Math.min(100, pct)));
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateFromClientX(e.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [updateFromClientX]);

  const onPointerDown = (e: React.PointerEvent) => {
    draggingRef.current = true;
    updateFromClientX(e.clientX);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 2));
    if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 2));
    if (e.key === "Home") setPos(0);
    if (e.key === "End") setPos(100);
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      className={cn(
        "relative w-full overflow-hidden rounded-2xl bg-muted/40 select-none touch-none cursor-ew-resize",
        className,
      )}
      style={aspectRatio ? { aspectRatio: String(aspectRatio) } : undefined}
      role="slider"
      tabIndex={0}
      aria-label="Before and after comparison"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos)}
      onKeyDown={onKeyDown}
    >
      {/* After (full) */}
      <img
        src={afterUrl}
        alt={afterLabel}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        draggable={false}
      />
      {/* Before (clipped to left side) */}
      <img
        src={beforeUrl}
        alt={beforeLabel}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        draggable={false}
      />

      {/* Divider + handle */}
      <div
        className="absolute inset-y-0 w-0.5 bg-primary pointer-events-none transition-[left] duration-75"
        style={{ left: `${pos}%` }}
      >
        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 rounded-full bg-primary text-primary-foreground grid place-items-center shadow-lg ring-4 ring-background/40">
          <SplitSquareHorizontal className="w-4 h-4" />
        </div>
      </div>

      <span className="absolute top-2 left-2 text-[10px] uppercase tracking-wider bg-background/80 px-2 py-1 rounded-full backdrop-blur">
        {beforeLabel}
      </span>
      <span className="absolute top-2 right-2 text-[10px] uppercase tracking-wider bg-primary text-primary-foreground px-2 py-1 rounded-full">
        {afterLabel}
      </span>
    </div>
  );
};
