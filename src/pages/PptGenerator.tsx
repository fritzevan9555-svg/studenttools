import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Sparkles, Presentation, Download, Loader2, FileDown, Wand2, Image as ImageIcon, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildPptx, THEMES, type DeckSpec } from "@/lib/pptx-builder";
import { buildPdfFromDeck } from "@/lib/pdf-deck-builder";
import { generateSlideImage } from "@/lib/slide-images";
import { SlidePreview } from "@/components/ppt/SlidePreview";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const PptGenerator = () => {
  const [topic, setTopic] = useState("");
  const [numSlides, setNumSlides] = useState(8);
  const [audience, setAudience] = useState("students");
  const [tone, setTone] = useState("professional");
  const [language, setLanguage] = useState("English");
  const [extra, setExtra] = useState("");
  const [theme, setTheme] = useState<keyof typeof THEMES>("midnight");
  const [withImages, setWithImages] = useState(true);
  const [textLength, setTextLength] = useState(4);
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildingPdf, setBuildingPdf] = useState(false);
  const [imgProgress, setImgProgress] = useState<{ done: number; total: number } | null>(null);
  const [deck, setDeck] = useState<DeckSpec | null>(null);

  useEffect(() => {
    document.title = "AI PPT Generator — StudentTools";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "Generate beautiful PowerPoint presentations from a topic with AI. Free, fast, multiple themes, per-slide images, downloadable as .pptx or PDF.",
    );
  }, []);

  const safeName = (ext: string) =>
    `${(deck?.title || "presentation").replace(/[^\w\d -]/g, "").slice(0, 60) || "presentation"}.${ext}`;

  // Generate images for any slide that has an imagePrompt but no imageDataUrl yet.
  const generateImagesFor = async (d: DeckSpec) => {
    const targets = d.slides.map((s, i) => ({ s, i })).filter(({ s }) => s.imagePrompt && !s.imageDataUrl);
    if (!targets.length) return d;
    setImgProgress({ done: 0, total: targets.length });
    let done = 0;
    // Limit concurrency to keep things snappy without overloading.
    const conc = 3;
    const updated: DeckSpec = { ...d, slides: [...d.slides] };
    for (let i = 0; i < targets.length; i += conc) {
      const batch = targets.slice(i, i + conc);
      await Promise.all(
        batch.map(async ({ s, i: idx }) => {
          try {
            const dataUrl = await generateSlideImage(s.imagePrompt!, { width: 1280, height: 720 });
            updated.slides[idx] = { ...updated.slides[idx], imageDataUrl: dataUrl };
            setDeck({ ...updated, slides: [...updated.slides] });
          } catch {
            // ignore — slide just renders without image
          } finally {
            done++;
            setImgProgress({ done, total: targets.length });
          }
        }),
      );
    }
    setImgProgress(null);
    return updated;
  };

  const generate = async () => {
    if (!topic.trim()) {
      toast.error("Please enter a topic.");
      return;
    }
    setLoading(true);
    setDeck(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-presentation", {
        body: { topic, numSlides, audience, tone, language, extra, textLength },
      });
      if (error) throw error;
      const err = (data as { error?: string })?.error;
      if (err) throw new Error(err);
      const d = (data as { deck?: DeckSpec })?.deck;
      if (!d?.slides?.length) throw new Error("The model returned an empty deck.");
      // Default layouts if model omitted any
      d.slides = d.slides.map((s, i) => ({ ...s, layout: s.layout || (i === 0 ? "title" : "bullets") }));
      setDeck(d);
      toast.success(`Generated ${d.slides.length} slides`);
      if (withImages) {
        toast.info("Generating slide images…");
        await generateImagesFor(d);
        toast.success("Images ready");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to generate presentation.");
    } finally {
      setLoading(false);
    }
  };

  const regenerateImage = async (idx: number) => {
    if (!deck) return;
    const s = deck.slides[idx];
    if (!s.imagePrompt) return;
    try {
      const dataUrl = await generateSlideImage(s.imagePrompt, { width: 1280, height: 720 });
      const next = { ...deck, slides: [...deck.slides] };
      next.slides[idx] = { ...s, imageDataUrl: dataUrl };
      setDeck(next);
    } catch {
      toast.error("Could not regenerate image");
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const download = async () => {
    if (!deck) return;
    setBuilding(true);
    try {
      const blob = await buildPptx(deck, theme);
      triggerDownload(blob, safeName("pptx"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to build .pptx");
    } finally {
      setBuilding(false);
    }
  };

  const downloadPdf = async () => {
    if (!deck) return;
    setBuildingPdf(true);
    try {
      const blob = await buildPdfFromDeck(deck, theme);
      triggerDownload(blob, safeName("pdf"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to build PDF");
    } finally {
      setBuildingPdf(false);
    }
  };

  const themeSpec = THEMES[theme];

  // Auto-scale 1280x720 slide previews to fit each card.
  const previewRefs = useRef<Array<HTMLDivElement | null>>([]);
  useEffect(() => {
    const fit = (el: HTMLDivElement) => {
      const w = el.clientWidth;
      if (!w) return;
      el.style.setProperty("--s", String(w / 1280));
    };
    const fitAll = () => previewRefs.current.forEach((el) => el && fit(el));
    fitAll();
    const ro = new ResizeObserver(() => fitAll());
    previewRefs.current.forEach((el) => el && ro.observe(el));
    window.addEventListener("resize", fitAll);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fitAll);
    };
  }, [deck, theme]);

  return (
    <div className="min-h-screen">
      <header className="container max-w-6xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
          Powered by AI
        </div>
      </header>

      <main className="container max-w-6xl pb-24 space-y-8">
        <section className="pt-6 sm:pt-10 space-y-3">
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-primary-foreground"
              style={{ background: "var(--gradient-primary)" }}
            >
              <Presentation className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">AI PPT Generator</h1>
              <p className="text-muted-foreground mt-1">
                Beautiful slides with varied layouts, themes, and AI-generated images. Download as .pptx or PDF.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border bg-card/60 backdrop-blur p-5 sm:p-6 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="topic">Topic *</Label>
            <Textarea
              id="topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. The impact of renewable energy on developing countries"
              rows={3}
              className="resize-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label htmlFor="num">Slides</Label>
              <Input
                id="num" type="number" inputMode="numeric" min={3} max={20} value={numSlides}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") { setNumSlides("" as unknown as number); return; }
                  const n = Number(v);
                  if (!Number.isNaN(n)) setNumSlides(n);
                }}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  setNumSlides(Number.isFinite(n) ? Math.max(3, Math.min(20, n)) : 8);
                }}
              />
            </div>
            <div className="space-y-2 sm:col-span-2 lg:col-span-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="text-len">Text length</Label>
                <span className="text-xs text-muted-foreground">
                  {textLength === 1 && "Minimal"}
                  {textLength === 2 && "Short"}
                  {textLength === 3 && "Standard"}
                  {textLength === 4 && "Detailed"}
                  {textLength === 5 && "Comprehensive"}
                  {textLength === 6 && "Extensive"}
                  {textLength === 7 && "Ultra"}
                </span>
              </div>
              <input
                id="text-len"
                type="range"
                min={1}
                max={7}
                step={1}
                value={textLength}
                onChange={(e) => setTextLength(Number(e.target.value))}
                className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-muted accent-primary"
              />
              <div className="flex justify-between text-[10px] text-muted-foreground uppercase tracking-wider">
                <span>Short</span>
                <span>Long</span>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="aud">Audience</Label>
              <Input id="aud" value={audience} onChange={(e) => setAudience(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Tone</Label>
              <Select value={tone} onValueChange={setTone}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="professional">Professional</SelectItem>
                  <SelectItem value="academic">Academic</SelectItem>
                  <SelectItem value="casual">Casual</SelectItem>
                  <SelectItem value="persuasive">Persuasive</SelectItem>
                  <SelectItem value="friendly">Friendly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lang">Language</Label>
              <Input id="lang" value={language} onChange={(e) => setLanguage(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="extra">Extra instructions (optional)</Label>
            <Textarea
              id="extra" value={extra} onChange={(e) => setExtra(e.target.value)}
              placeholder="e.g. Include a case study, end with a Q&A slide" rows={2} className="resize-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Theme</Label>
              <Select value={theme} onValueChange={(v) => setTheme(v as keyof typeof THEMES)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(THEMES).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      <span className="inline-flex items-center gap-2">
                        <span className="inline-flex">
                          <span className="w-3 h-3 rounded-sm" style={{ background: `#${v.bg}` }} />
                          <span className="w-3 h-3 rounded-sm -ml-0.5" style={{ background: `#${v.accent}` }} />
                          <span className="w-3 h-3 rounded-sm -ml-0.5" style={{ background: `#${v.accent2}` }} />
                        </span>
                        {v.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end justify-between gap-4 rounded-md border bg-background/60 px-4 py-3">
              <div className="space-y-0.5">
                <Label htmlFor="img-toggle" className="flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" /> Generate slide images
                </Label>
                <p className="text-xs text-muted-foreground">Free AI images per slide via Pollinations.ai</p>
              </div>
              <Switch id="img-toggle" checked={withImages} onCheckedChange={setWithImages} />
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={generate} disabled={loading} variant="luxury" size="lg" className="w-full sm:w-auto">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Generating…</> : <><Wand2 className="w-4 h-4" /> Generate slides</>}
            </Button>
          </div>
        </section>

        {deck && (
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{deck.title}</h2>
                {deck.subtitle && <p className="text-muted-foreground text-sm">{deck.subtitle}</p>}
                {imgProgress && (
                  <p className="text-xs text-muted-foreground mt-1 inline-flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" /> Generating images {imgProgress.done}/{imgProgress.total}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={download} disabled={building || buildingPdf} variant="gold" size="lg">
                  {building ? <><Loader2 className="w-4 h-4 animate-spin" /> Building .pptx…</> : <><Download className="w-4 h-4" /> Download .pptx</>}
                </Button>
                <Button onClick={downloadPdf} disabled={building || buildingPdf} variant="outline" size="lg">
                  {buildingPdf ? <><Loader2 className="w-4 h-4 animate-spin" /> Building PDF…</> : <><FileDown className="w-4 h-4" /> Download as PDF</>}
                </Button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {deck.slides.map((s, i) => (
                <div key={i} className="space-y-2">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-muted-foreground">
                    <span>Slide {i + 1} · {s.layout || (i === 0 ? "title" : "bullets")}</span>
                    {s.imagePrompt && (
                      <button
                        onClick={() => regenerateImage(i)}
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                        title="Regenerate image"
                      >
                        <RefreshCw className="w-3 h-3" /> image
                      </button>
                    )}
                  </div>
                  <div
                    ref={(el) => (previewRefs.current[i] = el)}
                    className="relative w-full overflow-hidden rounded-lg border shadow-sm bg-card aspect-[16/9]"
                  >
                    <SlidePreview slide={s} deck={deck} theme={themeSpec} index={i} total={deck.slides.length} />
                  </div>
                </div>
              ))}
            </div>

            <PostProcessAdCard />
          </section>
        )}
      </main>
    </div>
  );
};

export default PptGenerator;
