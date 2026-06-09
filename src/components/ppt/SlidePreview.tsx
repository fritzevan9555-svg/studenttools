import type { SlideSpec, ThemeSpec, DeckSpec } from "@/lib/pptx-builder";

interface Props {
  slide: SlideSpec;
  deck: DeckSpec;
  theme: ThemeSpec;
  index: number;
  total: number;
}

/**
 * 16:9 slide preview. Renders at 1280x720 logical pixels via CSS scaling.
 * Mirrors the layouts used in pptx-builder so the in-app preview matches the export.
 */
export const SlidePreview = ({ slide, deck, theme: t, index, total }: Props) => {
  const layout = slide.layout || (index === 0 ? "title" : "bullets");
  const bg = `#${t.bg}`;
  const text = `#${t.text}`;
  const muted = `#${t.muted}`;
  const accent = `#${t.accent}`;
  const accent2 = `#${t.accent2}`;
  const surface = `#${t.surface}`;
  const titleFont = `'${t.titleFont}', serif`;
  const bodyFont = `'${t.bodyFont}', sans-serif`;

  // The slide is rendered at a fixed 1280x720 in absolute units; the parent
  // (.slide-frame) sets `--s` and we scale via CSS transform from top-left.
  const Frame = ({ children }: { children: React.ReactNode }) => (
    <div
      className="origin-top-left"
      style={{
        width: 1280, height: 720, background: bg, color: text,
        fontFamily: bodyFont, overflow: "hidden", position: "relative",
        transform: "scale(var(--s, 1))",
        wordBreak: "break-word", overflowWrap: "anywhere", hyphens: "auto",
      }}
    >
      {children}
    </div>
  );

  const Footer = () => (
    <div className="absolute bottom-6 left-12 right-12 flex justify-between text-[18px]" style={{ color: muted }}>
      <span className="truncate max-w-[70%]">{deck.title}</span>
      <span>{index + 1} / {total}</span>
    </div>
  );

  if (layout === "title") {
    return (
      <Frame>
        {slide.imageDataUrl && (
          <>
            <img src={slide.imageDataUrl} alt="" className="absolute right-0 top-0 h-full w-1/2 object-cover" />
            <div className="absolute right-0 top-0 h-full w-1/2" style={{ background: bg, opacity: 0.35 }} />
          </>
        )}
        <div className="absolute left-0 top-0 h-full" style={{ width: 22, background: accent }} />
        <div className="absolute left-[72px] right-[72px] top-1/2 -translate-y-1/2" style={{ maxWidth: slide.imageDataUrl ? 560 : "100%" }}>
          <div style={{ fontFamily: titleFont, fontSize: 84, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.02em" }}>
            {deck.title || slide.title}
          </div>
          <div className="mt-3" style={{ height: 6, width: 140, background: accent2 }} />
          {deck.subtitle && (
            <div className="mt-6" style={{ fontSize: 30, color: muted, lineHeight: 1.3 }}>
              {deck.subtitle}
            </div>
          )}
        </div>
        <div className="absolute bottom-8 left-[72px] italic text-[18px]" style={{ color: muted }}>
          Generated with StudentTools
        </div>
      </Frame>
    );
  }

  if (layout === "two-column") {
    const cols = (slide.columns || []).slice(0, 2);
    return (
      <Frame>
        <div className="absolute left-0 top-0 h-full" style={{ width: 14, background: accent }} />
        <div className="absolute left-[60px] right-[60px] top-[48px]">
          <div style={{ fontFamily: titleFont, fontSize: 48, fontWeight: 700, lineHeight: 1.1 }}>{slide.title}</div>
          <div className="mt-2" style={{ height: 5, width: 120, background: accent }} />
        </div>
        <div className="absolute left-[60px] right-[60px] top-[180px] bottom-[80px] grid grid-cols-2 gap-6">
          {cols.map((c, i) => {
            const chars = (c.bullets || []).reduce((n, b) => n + b.length, 0);
            const fs = chars > 700 ? 14 : chars > 450 ? 17 : chars > 250 ? 19 : 22;
            return (
              <div key={i} className="rounded-md p-6 overflow-hidden" style={{ background: surface }}>
                <div style={{ fontFamily: titleFont, fontSize: 26, fontWeight: 700, color: accent }}>{c.heading}</div>
                <ul className="mt-3 space-y-2" style={{ fontSize: fs, lineHeight: 1.4 }}>
                  {(c.bullets || []).map((b, j) => (
                    <li key={j} className="flex gap-2"><span style={{ color: accent, flexShrink: 0 }}>●</span><span>{b}</span></li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <Footer />
      </Frame>
    );
  }

  if (layout === "stat") {
    const stats = (slide.stats || []).slice(0, 3);
    return (
      <Frame>
        <div className="absolute left-0 top-0 h-full" style={{ width: 14, background: accent }} />
        <div className="absolute left-[60px] right-[60px] top-[48px]">
          <div style={{ fontFamily: titleFont, fontSize: 44, fontWeight: 700 }}>{slide.title}</div>
        </div>
        <div className="absolute left-[60px] right-[60px] top-[180px] bottom-[80px] flex gap-5">
          {stats.map((s, i) => (
            <div
              key={i}
              className="flex-1 flex flex-col items-center justify-center rounded-xl p-6 text-center"
              style={{ background: surface, border: `1.5px solid ${accent}` }}
            >
              <div style={{ fontFamily: titleFont, fontSize: 100, fontWeight: 800, color: accent, lineHeight: 1 }}>
                {s.value}
              </div>
              <div className="mt-4" style={{ fontSize: 20, color: text, lineHeight: 1.3 }}>{s.label}</div>
            </div>
          ))}
        </div>
        <Footer />
      </Frame>
    );
  }

  if (layout === "quote") {
    return (
      <Frame>
        <div className="absolute left-[40px] top-[20px]" style={{ fontSize: 280, color: accent, fontFamily: titleFont, lineHeight: 1, opacity: 0.9 }}>
          “
        </div>
        <div className="absolute inset-x-[100px] top-1/2 -translate-y-1/2 text-center">
          <div style={{ fontFamily: titleFont, fontSize: 40, fontStyle: "italic", lineHeight: 1.35 }}>
            {slide.quote || slide.title}
          </div>
          <div className="mx-auto mt-6" style={{ height: 4, width: 80, background: accent }} />
          {slide.author && (
            <div className="mt-4" style={{ fontSize: 20, color: muted }}>— {slide.author}</div>
          )}
        </div>
        <Footer />
      </Frame>
    );
  }

  if (layout === "image") {
    return (
      <Frame>
        {slide.imageDataUrl ? (
          <img src={slide.imageDataUrl} alt="" className="absolute left-0 top-0 h-full w-1/2 object-cover" />
        ) : (
          <div className="absolute left-0 top-0 h-full w-1/2" style={{ background: surface }} />
        )}
        <div className="absolute right-[60px] top-[80px] w-1/2 pl-10 pr-2">
          <div style={{ fontFamily: titleFont, fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}>{slide.title}</div>
          <div className="mt-3" style={{ height: 4, width: 100, background: accent }} />
          {slide.body && (
            <div className="mt-5" style={{ fontSize: 22, lineHeight: 1.4, color: muted }}>{slide.body}</div>
          )}
          {(slide.bullets || []).slice(0, 4).length > 0 && (
            <ul className="mt-6 space-y-2" style={{ fontSize: 20, lineHeight: 1.4 }}>
              {(slide.bullets || []).slice(0, 4).map((b, j) => (
                <li key={j} className="flex gap-2"><span style={{ color: accent }}>●</span><span>{b}</span></li>
              ))}
            </ul>
          )}
        </div>
        <Footer />
      </Frame>
    );
  }

  // bullets (default) — dynamic font sizing based on content volume
  const bullets = (slide.bullets || []).filter(Boolean);
  const totalChars = bullets.reduce((n, b) => n + b.length, 0);
  // Available area ~ 1148 x 460 px. Rough capacity scales with font^2.
  const bulletFs = totalChars > 1400 ? 16
    : totalChars > 900 ? 19
    : totalChars > 600 ? 22
    : totalChars > 350 ? 25
    : 28;
  const bulletGap = totalChars > 900 ? 8 : totalChars > 500 ? 12 : 16;
  return (
    <Frame>
      <div className="absolute left-0 top-0 h-full" style={{ width: 14, background: accent }} />
      <div className="absolute left-[60px] right-[60px] top-[48px]">
        <div style={{ fontFamily: titleFont, fontSize: 48, fontWeight: 700, lineHeight: 1.1 }}>{slide.title}</div>
        <div className="mt-2" style={{ height: 5, width: 120, background: accent }} />
      </div>
      <ul
        className="absolute left-[72px] right-[60px] top-[180px] bottom-[80px] overflow-hidden"
        style={{ fontSize: bulletFs, lineHeight: 1.35, display: "flex", flexDirection: "column", gap: bulletGap }}
      >
        {bullets.map((b, j) => (
          <li key={j} className="flex gap-3"><span style={{ color: accent, flexShrink: 0 }}>●</span><span>{b}</span></li>
        ))}
      </ul>
      <Footer />
    </Frame>
  );
};

export const ScaledSlidePreview = ({ children }: { children: React.ReactNode }) => (
  // Container with 16:9 ratio; inner 1280x720 is scaled to fit via CSS.
  <div className="relative w-full overflow-hidden rounded-lg border" style={{ aspectRatio: "16 / 9" }}>
    <div className="absolute inset-0" style={{ transform: "scale(var(--s, 1))", transformOrigin: "top left" }}>
      <div className="absolute inset-0">{children}</div>
    </div>
  </div>
);
