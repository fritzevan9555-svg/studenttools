import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Download, FileCode2, Image as ImageIcon, Sparkles, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CATEGORIES, TEMPLATES, renderTemplate, type Template } from "@/lib/html-designer/registry";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const HtmlDesigner = () => {
  const [activeCat, setActiveCat] = useState<typeof CATEGORIES[number]["id"]>("frames");
  const [activeId, setActiveId] = useState<string>("frame-logo-outro");
  const active = useMemo(() => TEMPLATES.find((t) => t.id === activeId)!, [activeId]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [exported, setExported] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    document.title = "HTML Designer — StudentTools";
    const m = document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    m.setAttribute("content", "Pick a world-class HTML template — Swiss decks, Kami parchment docs, glitch frames, social cards — fill the fields, download HTML or PNG.");
  }, []);

  // reset field values when template changes
  useEffect(() => {
    const init: Record<string, string> = {};
    active.fields.forEach((f) => (init[f.key] = f.default));
    setValues(init);
  }, [activeId]);

  const html = useMemo(() => renderTemplate(active, values), [active, values]);

  const downloadHtml = () => {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${active.exportName}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
    setExported(true);
    toast.success("HTML downloaded");
  };

  const downloadPng = async () => {
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    if (!doc?.body) {
      toast.error("Preview not ready yet");
      return;
    }
    try {
      toast.message("Rendering PNG…");
      const html2canvas = (await import("html2canvas")).default;
      const target = doc.body;
      const canvas = await html2canvas(target, {
        backgroundColor: null,
        scale: 2,
        useCORS: true,
        windowWidth: target.scrollWidth,
        windowHeight: target.scrollHeight,
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${active.exportName}.png`;
        a.click();
        URL.revokeObjectURL(a.href);
      }, "image/png");
      setExported(true);
      toast.success("PNG downloaded");
    } catch (e) {
      console.error(e);
      toast.error("PNG export failed — try downloading HTML instead.");
    }
  };

  const catTemplates = TEMPLATES.filter((t) => t.category === activeCat);

  return (
    <div className="min-h-screen">
      <header className="container max-w-7xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}>
            <Sparkles className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">StudentTools</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full border bg-card/60 px-3 py-1.5 hover:border-primary/50 hover:text-primary transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" /> All tools
          </Link>
          <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
            <Lock className="w-3.5 h-3.5 text-success" /> 100% in your browser
          </div>
        </div>
      </header>

      <main className="container max-w-7xl pb-24 space-y-8">
        <section className="text-center space-y-4 pt-6 sm:pt-10">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] font-medium text-primary">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" /> Powered by html-anything
          </span>
          <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight">
            HTML <span className="bg-clip-text text-transparent" style={{ backgroundImage: "var(--gradient-primary)" }}>Designer</span>
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Pick a world-class template — Swiss decks, parchment docs, glitch frames, social cards — fill a few fields, download as HTML or PNG.
          </p>
        </section>

        <div className="grid lg:grid-cols-[280px_320px_1fr] gap-6">
          {/* Sidebar: categories + template list */}
          <aside className="space-y-4">
            <div className="rounded-2xl border bg-card/60 backdrop-blur p-3 space-y-1">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setActiveCat(c.id);
                    const first = TEMPLATES.find((t) => t.category === c.id);
                    if (first) setActiveId(first.id);
                  }}
                  className={`w-full text-left rounded-xl px-3 py-2.5 transition-colors ${
                    activeCat === c.id ? "bg-primary text-primary-foreground" : "hover:bg-foreground/5"
                  }`}
                >
                  <div className="text-sm font-semibold">{c.label}</div>
                  <div className={`text-[11px] ${activeCat === c.id ? "opacity-80" : "text-muted-foreground"}`}>{c.desc}</div>
                </button>
              ))}
            </div>

            <div className="rounded-2xl border bg-card/60 backdrop-blur p-3 space-y-2">
              <p className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground px-2 pt-1">Templates</p>
              {catTemplates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveId(t.id)}
                  className={`w-full text-left rounded-xl p-3 border transition-all ${
                    activeId === t.id ? "border-primary bg-primary/5 shadow-sm" : "border-transparent hover:border-border hover:bg-foreground/5"
                  }`}
                >
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <FileCode2 className="w-3.5 h-3.5 opacity-70" /> {t.name}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 leading-snug">{t.blurb}</p>
                </button>
              ))}
            </div>
          </aside>

          {/* Form */}
          <section className="space-y-4">
            <div className="rounded-2xl border bg-card/60 backdrop-blur p-5 space-y-4">
              <div>
                <h2 className="text-lg font-semibold">{active.name}</h2>
                <p className="text-sm text-muted-foreground mt-1">{active.blurb}</p>
              </div>

              {active.fields.length === 0 ? (
                <div className="rounded-xl border border-dashed p-4 text-xs text-muted-foreground">
                  This template ships as-is. Download the HTML and edit text directly — full Tailwind / fonts are inlined.
                </div>
              ) : (
                active.fields.map((f) => (
                  <div key={f.key} className="space-y-1.5">
                    <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{f.label}</label>
                    {f.multiline ? (
                      <textarea
                        value={values[f.key] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                        rows={4}
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    ) : (
                      <input
                        type="text"
                        value={values[f.key] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    )}
                  </div>
                ))
              )}

              <div className="flex flex-col gap-2 pt-2">
                <Button onClick={downloadHtml} className="w-full" variant="default">
                  <Download className="w-4 h-4" /> Download HTML
                </Button>
                <Button onClick={downloadPng} className="w-full" variant="outline">
                  <ImageIcon className="w-4 h-4" /> Download PNG
                </Button>
              </div>
            </div>

            {exported && <PostProcessAdCard />}
          </section>

          {/* Live preview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Live preview</p>
              <p className="text-[10px] text-muted-foreground">Updates as you type</p>
            </div>
            <div className="rounded-2xl border bg-muted/40 overflow-hidden shadow-[var(--shadow-card)]"
              style={{ aspectRatio: active.aspect ? `${active.aspect}` : "3 / 4", maxHeight: "78vh" }}>
              <iframe
                ref={iframeRef}
                title="preview"
                srcDoc={html}
                sandbox="allow-scripts allow-same-origin"
                className="w-full h-full bg-white"
              />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

export default HtmlDesigner;
