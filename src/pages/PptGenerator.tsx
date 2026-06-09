import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Sparkles, Presentation, Download, Loader2, FileDown, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildPptx, THEMES, type DeckSpec } from "@/lib/pptx-builder";
import { buildPdfFromDeck } from "@/lib/pdf-deck-builder";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const PptGenerator = () => {
  const [topic, setTopic] = useState("");
  const [numSlides, setNumSlides] = useState(8);
  const [audience, setAudience] = useState("students");
  const [tone, setTone] = useState("professional");
  const [language, setLanguage] = useState("English");
  const [extra, setExtra] = useState("");
  const [theme, setTheme] = useState<keyof typeof THEMES>("midnight");
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildingPdf, setBuildingPdf] = useState(false);
  const [deck, setDeck] = useState<DeckSpec | null>(null);

  const safeName = (ext: string) =>
    `${(deck?.title || "presentation").replace(/[^\w\d -]/g, "").slice(0, 60) || "presentation"}.${ext}`;

  useEffect(() => {
    document.title = "AI PPT Generator — StudentTools";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "Generate beautiful PowerPoint presentations from a topic with AI. Free, fast and downloadable as a real .pptx file.",
    );
  }, []);

  const generate = async () => {
    if (!topic.trim()) {
      toast.error("Please enter a topic.");
      return;
    }
    setLoading(true);
    setDeck(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-presentation", {
        body: { topic, numSlides, audience, tone, language, extra },
      });
      if (error) throw error;
      const err = (data as { error?: string })?.error;
      if (err) throw new Error(err);
      const d = (data as { deck?: DeckSpec })?.deck;
      if (!d?.slides?.length) throw new Error("The model returned an empty deck.");
      setDeck(d);
      toast.success(`Generated ${d.slides.length} slides`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to generate presentation.");
    } finally {
      setLoading(false);
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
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

  return (
    <div className="min-h-screen">
      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
          Powered by AI
        </div>
      </header>

      <main className="container max-w-5xl pb-24 space-y-8">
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
                Describe your topic. Get a structured slide deck. Download as a real .pptx file.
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
                id="num"
                type="number"
                min={3}
                max={20}
                value={numSlides}
                onChange={(e) => setNumSlides(Math.max(3, Math.min(20, Number(e.target.value) || 8)))}
              />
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
              id="extra"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="e.g. Include a case study, end with a Q&A slide"
              rows={2}
              className="resize-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-2">
              <Label>Theme</Label>
              <Select value={theme} onValueChange={(v) => setTheme(v as keyof typeof THEMES)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(THEMES).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={generate} disabled={loading} variant="luxury" size="lg" className="w-full sm:w-auto">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Generating…</> : <><Wand2 className="w-4 h-4" /> Generate slides</>}
            </Button>
          </div>
        </section>

        {deck && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{deck.title}</h2>
                {deck.subtitle && <p className="text-muted-foreground text-sm">{deck.subtitle}</p>}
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

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {deck.slides.map((s, i) => (
                <div key={i} className="rounded-xl border bg-card/60 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Slide {i + 1}</span>
                    <FileDown className="w-3.5 h-3.5 text-muted-foreground" />
                  </div>
                  <h3 className="font-semibold leading-snug">{s.title}</h3>
                  {s.bullets && s.bullets.length > 0 && (
                    <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-4">
                      {s.bullets.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                  )}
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
