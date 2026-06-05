import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Download,
  FileImage,
  FileText,
  Lock,
  PencilLine,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import "@fontsource/caveat/400.css";
import "@fontsource/caveat/700.css";
import "@fontsource/kalam/400.css";
import "@fontsource/kalam/700.css";
import "@fontsource/patrick-hand/400.css";
import "@fontsource/indie-flower/400.css";
import "@fontsource/shadows-into-light/400.css";
import "@fontsource/homemade-apple/400.css";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import {
  BUILTIN_FONTS,
  exportPagesAsPDF,
  exportPagesAsPNG,
  PaperSettings,
  PaperSize,
  randomSeed,
  RealismSettings,
  renderHandwriting,
  StyleSettings,
  withNetworkGuard,
} from "@/lib/localHandwritingRenderer";
import { PRESETS, PresetId, settingsMatchPreset } from "@/lib/handwritingPresets";
import {
  deleteFont,
  listFonts,
  loadAllStoredFonts,
  saveFont,
  StoredFont,
} from "@/lib/customFontStore";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const SAMPLE_TEXT = `Dear Friend,

This page was written entirely on your device. No servers, no uploads — just pixels and a pinch of randomness.

Tweak the Realism panel on the left to find the look you like, then export to PNG or PDF.

— Yours, HandTextAI`;

const DEFAULT_PAPER: PaperSettings = {
  size: "A4",
  marginMm: 22,
  lineHeight: 1.8,
  fontSizePx: 22,
  inkColor: "#1d2a4d",
  paperColor: "#fbf7ee",
  ruled: "lines",
  ruleColor: "#d9d4c4",
};

const HandText = () => {
  const downloadWithAd = useDownloadWithAd();
  const [text, setText] = useState(SAMPLE_TEXT);
  const [paper, setPaper] = useState<PaperSettings>(DEFAULT_PAPER);
  const [style, setStyle] = useState<StyleSettings>({ fontFamily: "Caveat" });
  const [realism, setRealism] = useState<RealismSettings>({
    ...PRESETS.natural,
    seed: randomSeed(),
  });
  const [preset, setPreset] = useState<PresetId>("natural");
  const [pages, setPages] = useState<HTMLCanvasElement[]>([]);
  const [rendering, setRendering] = useState(false);
  const [activePage, setActivePage] = useState(0);
  const [showBefore, setShowBefore] = useState(false);
  const [customFonts, setCustomFonts] = useState<StoredFont[]>([]);
  const [exportScale, setExportScale] = useState(2);
  const previewRef = useRef<HTMLDivElement>(null);

  // SEO + load fonts
  useEffect(() => {
    document.title = "HandTextAI — Local text-to-handwriting generator";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" }),
      );
    meta.setAttribute(
      "content",
      "Turn typed text into realistic handwriting, fully in your browser. Paper, ink and realism controls. No uploads.",
    );
    loadAllStoredFonts().then(setCustomFonts).catch(() => undefined);
  }, []);

  // sync preset chip
  useEffect(() => {
    for (const id of ["clean", "natural", "very", "photo"] as const) {
      if (settingsMatchPreset(realism, id)) {
        setPreset(id);
        return;
      }
    }
    setPreset("custom");
  }, [realism]);

  const renderOpts = useMemo(
    () => ({ text, paper, style, realism, scale: 1 }),
    [text, paper, style, realism],
  );

  // Debounced preview render
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      setRendering(true);
      // Wrap in network guard (dev-mode safeguard)
      withNetworkGuard(() => renderHandwriting(renderOpts))
        .then((res) => {
          if (cancelled) return;
          setPages(res.pages);
          setActivePage((p) => Math.min(p, res.pages.length - 1));
        })
        .finally(() => !cancelled && setRendering(false));
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [renderOpts]);

  // Mount canvases into the preview slot
  useEffect(() => {
    const host = previewRef.current;
    if (!host) return;
    host.innerHTML = "";
    const canvas = pages[activePage];
    if (!canvas) return;
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    canvas.style.display = "block";
    host.appendChild(canvas);
  }, [pages, activePage]);

  const applyPreset = (id: PresetId) => {
    if (id === "custom") return;
    setRealism((r) => ({ ...PRESETS[id], seed: r.seed }));
  };

  const updateRealism = <K extends keyof RealismSettings>(key: K, value: RealismSettings[K]) => {
    setRealism((r) => ({ ...r, [key]: value }));
  };

  const newSeed = () => updateRealism("seed", randomSeed());

  const onUploadFont = async (file: File | null) => {
    if (!file) return;
    try {
      const stored = await saveFont(file);
      const all = await listFonts();
      setCustomFonts(all);
      setStyle({ fontFamily: stored.family });
      toast.success(`${file.name} loaded locally`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load font");
    }
  };

  const onDeleteFont = async (id: string, family: string) => {
    await deleteFont(id);
    setCustomFonts(await listFonts());
    if (style.fontFamily === family) setStyle({ fontFamily: "Caveat" });
  };

  const onExportPNG = async () => {
    setRendering(true);
    try {
      const res = renderHandwriting({ ...renderOpts, scale: exportScale });
      await new Promise<void>((resolve) => {
        downloadWithAd(async () => {
          await exportPagesAsPNG(res.pages, "handtext");
          toast.success("PNG exported");
          resolve();
        });
      });
    } finally {
      setRendering(false);
    }
  };

  const onExportPDF = async () => {
    setRendering(true);
    try {
      const res = renderHandwriting({ ...renderOpts, scale: exportScale });
      await new Promise<void>((resolve) => {
        downloadWithAd(async () => {
          await exportPagesAsPDF(res.pages, "handtext");
          toast.success("PDF exported");
          resolve();
        });
      });
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="min-h-screen">
      <header className="container max-w-7xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <PencilLine className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">HandTextAI</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full border bg-card/60 px-3 py-1.5 hover:border-primary/50 hover:text-primary transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All tools
          </Link>
          <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
            <Lock className="w-3.5 h-3.5 text-success" />
            100% offline
          </div>
        </div>
      </header>

      <main className="container max-w-7xl pb-24 grid lg:grid-cols-[360px_1fr] gap-6">
        {/* LEFT: Controls */}
        <aside className="space-y-5">
          <Section title="Your text" icon={<PencilLine className="w-4 h-4" />}>
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              className="resize-y"
              placeholder="Type or paste your text…"
            />
          </Section>

          <Section title="Handwriting style" icon={<Sparkles className="w-4 h-4" />}>
            <Field label="Font">
              <Select
                value={style.fontFamily}
                onValueChange={(v) => setStyle({ fontFamily: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BUILTIN_FONTS.map((f) => (
                    <SelectItem key={f.id} value={f.family} style={{ fontFamily: f.family }}>
                      {f.label}
                    </SelectItem>
                  ))}
                  {customFonts.map((f) => (
                    <SelectItem key={f.id} value={f.family} style={{ fontFamily: f.family }}>
                      {f.name} (yours)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={`Font size — ${paper.fontSizePx}px`}>
              <Slider
                min={14} max={42} step={1}
                value={[paper.fontSizePx]}
                onValueChange={([v]) => setPaper((p) => ({ ...p, fontSizePx: v }))}
              />
            </Field>
            <Field label={`Line height — ${paper.lineHeight.toFixed(2)}`}>
              <Slider
                min={1.2} max={2.6} step={0.05}
                value={[paper.lineHeight]}
                onValueChange={([v]) => setPaper((p) => ({ ...p, lineHeight: v }))}
              />
            </Field>
            <Field label="Ink color">
              <input
                type="color"
                value={paper.inkColor}
                onChange={(e) => setPaper((p) => ({ ...p, inkColor: e.target.value }))}
                className="h-10 w-full rounded-md border border-input bg-background"
              />
            </Field>

            <Collapsible>
              <CollapsibleTrigger className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Use my own font
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 space-y-2">
                <p className="text-[11px] text-muted-foreground">
                  Your font stays on this device and is never uploaded.
                </p>
                <Input
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2"
                  onChange={(e) => onUploadFont(e.target.files?.[0] ?? null)}
                />
                {customFonts.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {customFonts.map((f) => (
                      <li key={f.id} className="flex items-center justify-between text-xs gap-2">
                        <span className="truncate" style={{ fontFamily: f.family }}>{f.name}</span>
                        <button
                          onClick={() => onDeleteFont(f.id, f.family)}
                          className="text-muted-foreground hover:text-destructive p-1"
                          aria-label={`Delete ${f.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CollapsibleContent>
            </Collapsible>
          </Section>

          <Section title="Paper" icon={<FileText className="w-4 h-4" />}>
            <Field label="Size">
              <Select
                value={paper.size}
                onValueChange={(v) => setPaper((p) => ({ ...p, size: v as PaperSize }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="A4">A4</SelectItem>
                  <SelectItem value="Letter">Letter</SelectItem>
                  <SelectItem value="A5">A5</SelectItem>
                  <SelectItem value="Legal">Legal</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label={`Margin — ${paper.marginMm}mm`}>
              <Slider
                min={8} max={40} step={1}
                value={[paper.marginMm]}
                onValueChange={([v]) => setPaper((p) => ({ ...p, marginMm: v }))}
              />
            </Field>
            <Field label="Ruling">
              <Select
                value={paper.ruled}
                onValueChange={(v) => setPaper((p) => ({ ...p, ruled: v as PaperSettings["ruled"] }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Blank</SelectItem>
                  <SelectItem value="lines">Ruled lines</SelectItem>
                  <SelectItem value="grid">Grid</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Paper color">
              <input
                type="color"
                value={paper.paperColor}
                onChange={(e) => setPaper((p) => ({ ...p, paperColor: e.target.value }))}
                className="h-10 w-full rounded-md border border-input bg-background"
              />
            </Field>
          </Section>

          <Section
            title="Realism"
            icon={<Sparkles className="w-4 h-4" />}
            badge={preset === "custom" ? "Custom" : preset}
          >
            <Field label="Preset">
              <Select value={preset} onValueChange={(v) => applyPreset(v as PresetId)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="clean">Clean</SelectItem>
                  <SelectItem value="natural">Natural (recommended)</SelectItem>
                  <SelectItem value="very">Very Realistic</SelectItem>
                  <SelectItem value="photo">Photo Realistic</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <RealSlider label="Human variation" value={realism.humanVariation}
              onChange={(v) => updateRealism("humanVariation", v)} />
            <RealSlider label="Baseline drift" value={realism.baselineDrift}
              onChange={(v) => updateRealism("baselineDrift", v)} />
            <RealSlider label="Letter spacing randomness" value={realism.letterSpacingRand}
              onChange={(v) => updateRealism("letterSpacingRand", v)} />
            <RealSlider label="Ink pressure variation" value={realism.inkPressure}
              onChange={(v) => updateRealism("inkPressure", v)} />
            <RealSlider label="Ink bleed" value={realism.inkBleed}
              onChange={(v) => updateRealism("inkBleed", v)} />
            <RealSlider label="Paper texture" value={realism.paperTexture}
              onChange={(v) => updateRealism("paperTexture", v)} />
            <RealSlider label="Page lighting" value={realism.pageLighting}
              onChange={(v) => updateRealism("pageLighting", v)} />

            <ToggleRow
              label="Natural mistakes"
              hint="Rare imperfections — never changes your text"
              checked={realism.naturalMistakes}
              onChange={(v) => updateRealism("naturalMistakes", v)}
            />
            <ToggleRow
              label="Camera realism"
              hint="Tilt, shadow and vignette for a photographed look"
              checked={realism.cameraRealism}
              onChange={(v) => updateRealism("cameraRealism", v)}
            />

            <Field label="Random seed">
              <div className="flex gap-2">
                <Input
                  value={realism.seed}
                  onChange={(e) => updateRealism("seed", e.target.value)}
                  placeholder="auto"
                  className="font-mono text-xs"
                />
                <Button type="button" variant="outline" size="icon" onClick={newSeed} aria-label="New seed">
                  <Shuffle className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                Same text + settings + seed = same page.
              </p>
            </Field>
          </Section>

          <Section title="Export" icon={<Download className="w-4 h-4" />}>
            <Field label={`Resolution — ${exportScale}×`}>
              <Slider
                min={1} max={4} step={1}
                value={[exportScale]}
                onValueChange={([v]) => setExportScale(v)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={onExportPNG} disabled={rendering}>
                <FileImage className="w-4 h-4" /> PNG
              </Button>
              <Button onClick={onExportPDF} disabled={rendering} variant="secondary">
                <FileText className="w-4 h-4" /> PDF
              </Button>
            </div>
            <PostProcessAdCard />
          </Section>
        </aside>

        {/* RIGHT: Preview */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-sm">
              <button
                onClick={() => setShowBefore(false)}
                className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${!showBefore ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary/50"}`}
              >
                After
              </button>
              <button
                onClick={() => setShowBefore(true)}
                className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${showBefore ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary/50"}`}
              >
                Before
              </button>
              {rendering && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground ml-2">
                  <RefreshCw className="w-3 h-3 animate-spin" /> Rendering…
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-xs text-success ml-2">
                {navigator.onLine ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                Generation is local
              </span>
            </div>
            {pages.length > 1 && (
              <div className="flex items-center gap-1 text-xs">
                {pages.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setActivePage(i)}
                    className={`w-7 h-7 rounded-md border font-medium ${i === activePage ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary/50"}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            className="rounded-2xl border bg-card/40 backdrop-blur p-4 sm:p-6 shadow-[var(--shadow-card)] overflow-hidden"
            style={realism.cameraRealism && !showBefore
              ? { background: "linear-gradient(135deg, #2a2a2a, #1a1a1a)" }
              : undefined}
          >
            {showBefore ? (
              <pre
                className="whitespace-pre-wrap font-sans text-sm p-6 rounded-lg bg-background border min-h-[400px]"
                style={{ fontFamily: "ui-monospace, SFMono-Regular, monospace" }}
              >
                {text}
              </pre>
            ) : (
              <div
                ref={previewRef}
                className="rounded-lg overflow-hidden mx-auto"
                style={{
                  maxWidth: "100%",
                  transform: realism.cameraRealism ? "rotate(-0.6deg)" : undefined,
                  filter: realism.cameraRealism ? "drop-shadow(0 20px 30px rgba(0,0,0,0.45))" : undefined,
                  transition: "transform 200ms ease, filter 200ms ease",
                }}
              />
            )}
          </div>

          <p className="text-xs text-muted-foreground text-center">
            Everything happens in your browser. No server, no upload, no tracking.
          </p>
        </section>
      </main>
    </div>
  );
};

// ---------- small UI helpers ----------
const Section = ({
  title, icon, badge, children,
}: { title: string; icon?: React.ReactNode; badge?: string; children: React.ReactNode }) => (
  <div className="rounded-2xl border bg-card/70 backdrop-blur p-4 sm:p-5 space-y-3">
    <div className="flex items-center justify-between">
      <h3 className="text-sm font-semibold inline-flex items-center gap-2">
        {icon}
        {title}
      </h3>
      {badge && (
        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
          {badge}
        </span>
      )}
    </div>
    {children}
  </div>
);

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1.5">
    <Label className="text-xs text-muted-foreground">{label}</Label>
    {children}
  </div>
);

const RealSlider = ({
  label, value, onChange,
}: { label: string; value: number; onChange: (v: number) => void }) => (
  <Field label={`${label} — ${value}`}>
    <Slider min={0} max={100} step={1} value={[value]} onValueChange={([v]) => onChange(v)} />
  </Field>
);

const ToggleRow = ({
  label, hint, checked, onChange,
}: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <div className="flex items-start justify-between gap-3 py-1">
    <div>
      <p className="text-sm font-medium">{label}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
    <Switch checked={checked} onCheckedChange={onChange} />
  </div>
);

export default HandText;
