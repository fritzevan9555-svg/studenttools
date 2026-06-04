import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, ImageIcon, FileText, ArrowRight, Lock, FileVideo, PencilLine, Sparkles, X, TypeIcon, Search, Scissors, Maximize2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

const WELCOME_KEY = "studenttools_welcomed_v1";

const Home = () => {
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [learnMore, setLearnMore] = useState<null | (typeof TOOLS)[number]>(null);

  useEffect(() => {
    document.title = "StudentTools — Privacy tools for images & PDFs";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute("content", "An elegant, private suite of in-browser tools for images, PDFs, media compression and handwriting.");
    if (!localStorage.getItem(WELCOME_KEY)) {
      const t = setTimeout(() => setWelcomeOpen(true), 600);
      return () => clearTimeout(t);
    }
  }, []);

  const dismissWelcome = () => {
    localStorage.setItem(WELCOME_KEY, "1");
    setWelcomeOpen(false);
  };

  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Ambient luxury glow */}
      <div className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(38 55% 70% / 0.18), transparent 60%)" }} />

      <header className="container max-w-6xl pt-8 pb-4 flex items-center justify-between animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-foreground shadow-[var(--shadow-soft)]"
            style={{ background: "var(--gradient-dark)" }}>
            <ShieldCheck className="w-5 h-5 text-[hsl(var(--accent))]" />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-serif text-xl tracking-tight">StudentTools</span>
            <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Tools for students</span>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground glass rounded-full px-4 py-2">
          <Lock className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
          100% in your browser
        </div>
      </header>

      <main className="container max-w-6xl pb-24 relative">
        <section className="text-center space-y-6 pt-12 sm:pt-24 animate-luxury-enter">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold font-medium">
            <Sparkles className="w-3 h-3" /> An exclusive suite
          </span>
          <h1 className="font-serif text-5xl sm:text-7xl font-medium tracking-tight leading-[1.05]">
            Refined tools, <span className="text-gold italic">privately</span> crafted.
          </h1>
          <p className="text-muted-foreground text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
            A considered collection for the modern professional. Everything runs entirely in your
            browser — no uploads, no accounts, no compromise.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button variant="luxury" size="lg" asChild>
              <a href="#tools">Explore the collection <ArrowRight className="w-4 h-4" /></a>
            </Button>
            <Button variant="outline" size="lg" onClick={() => setWelcomeOpen(true)}>
              Our philosophy
            </Button>
          </div>
          <div className="luxury-divider mx-auto max-w-xs mt-10" />
        </section>

        <section id="tools" className="mt-16 grid sm:grid-cols-2 lg:grid-cols-3 gap-6 animate-luxury-enter" style={{ animationDelay: "0.15s" }}>
          {TOOLS.map((t, i) => (
            <ChoiceCard key={t.to} tool={t} index={i} onLearnMore={() => setLearnMore(t)} />
          ))}
        </section>

        <footer className="text-center text-xs text-muted-foreground pt-16 mt-20">
          <div className="luxury-divider max-w-md mx-auto mb-6" />
          <p className="tracking-[0.2em] uppercase">StudentTools · Free tools for students</p>
        </footer>
      </main>

      {/* Welcome modal */}
      <Dialog open={welcomeOpen} onOpenChange={setWelcomeOpen}>
        <DialogContent className="glass border-[hsl(var(--accent)/0.3)] rounded-2xl max-w-md animate-modal-enter">
          <DialogHeader>
            <div className="w-12 h-12 rounded-full mx-auto mb-2 flex items-center justify-center" style={{ background: "var(--gradient-gold)" }}>
              <Sparkles className="w-5 h-5 text-[hsl(0_0%_8%)]" />
            </div>
            <DialogTitle className="font-serif text-3xl text-center">Welcome to StudentTools</DialogTitle>
            <DialogDescription className="text-center text-base leading-relaxed pt-2">
              A private atelier of browser tools. Nothing you do here ever leaves your device —
              that is our quiet promise.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button variant="gold" size="lg" onClick={dismissWelcome}>
              Begin
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Learn-more modal */}
      <Dialog open={!!learnMore} onOpenChange={(o) => !o && setLearnMore(null)}>
        <DialogContent className="glass border-[hsl(var(--accent)/0.3)] rounded-2xl max-w-md animate-modal-enter">
          {learnMore && (
            <>
              <DialogHeader>
                <div className="w-12 h-12 rounded-xl mb-2 flex items-center justify-center text-primary-foreground"
                  style={{ background: "var(--gradient-dark)" }}>
                  <learnMore.icon className="w-5 h-5 text-[hsl(var(--accent))]" />
                </div>
                <DialogTitle className="font-serif text-2xl">{learnMore.title}</DialogTitle>
                <DialogDescription className="text-base leading-relaxed pt-1">
                  {learnMore.long}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="luxury" asChild>
                  <Link to={learnMore.to}>{learnMore.cta} <ArrowRight className="w-4 h-4" /></Link>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

const TOOLS = [
  {
    to: "/image-cleaner",
    icon: ImageIcon,
    title: "Metadata Cleaner",
    description: "Strip hidden EXIF, GPS and camera data from JPEG, PNG and WebP.",
    long: "Photographs carry invisible passengers — location, device, timestamps. Our Metadata Cleaner removes them silently, in your browser, restoring the image to its essence.",
    cta: "Open cleaner",
  },
  {
    to: "/pdf-toolkit",
    icon: FileText,
    title: "PDF Atelier",
    description: "Merge, split, compress, rotate, reorder, extract and N-up layouts.",
    long: "A complete bench of refined PDF instruments. Each operation is performed locally with care for typographic and document integrity.",
    cta: "Open atelier",
  },
  {
    to: "/media-compressor",
    icon: FileVideo,
    title: "Media Compressor",
    description: "Reduce image and video weight while preserving quality.",
    long: "Lossless intentions, lossy precision. Compress media to elegant proportions without surrendering the details that matter.",
    cta: "Open compressor",
  },
  {
    to: "/handtext",
    icon: PencilLine,
    title: "HandTextAI",
    description: "Typed text rendered as authentic handwriting. PNG & PDF export.",
    long: "An offline scribe powered by our Local Realism Engine — pressure, drift, paper grain. Composed entirely in your browser.",
    cta: "Open HandTextAI",
  },
  {
    to: "/writing-error-adder",
    icon: TypeIcon,
    title: "Writing Error Adder",
    description: "Add intentional grammar, spelling and punctuation mistakes to any text.",
    long: "A precise instrument for educators, testers and writers. Control the frequency of grammar, spelling and punctuation slips to humanise pristine prose.",
    cta: "Open the lab",
  },
  {
    to: "/similarity-checker",
    icon: Search,
    title: "Similarity Checker",
    description: "Compare text against public web sources using cosine + n-gram matching.",
    long: "An unofficial web-source similarity checker. Splits your text into sentences, searches the public web for each, and scores matches with cosine similarity and trigram overlap. Not a Turnitin report.",
    cta: "Open checker",
  },
  {
    to: "/background-remover",
    icon: Scissors,
    title: "Background Remover",
    description: "Erase image backgrounds automatically and download a transparent PNG.",
    long: "Upload a JPG, PNG or WEBP and let our background remover isolate the subject. The result is delivered as a clean, transparent PNG ready for design work.",
    cta: "Open remover",
  },
  {
    to: "/image-upscaler",
    icon: Maximize2,
    title: "AI Image Upscaler",
    description: "Enlarge images 2x, 3x, 4x or 8x with ESRGAN running locally.",
    long: "An on-device ESRGAN model upscales your photos with crisp detail. Compare before and after, export as PNG, JPG or WebP — nothing ever leaves your browser.",
    cta: "Open upscaler",
  },
  {
    to: "/tools/paraphraser-humanizer",
    icon: Wand2,
    title: "Paraphraser & Humanizer",
    description: "Rewrite, humanize, simplify or polish text with tone & strength controls.",
    long: "A precise rewrite studio. Paraphrase, humanize, improve clarity, simplify or change tone — all while preserving meaning, citations and your original intent.",
    cta: "Open rewriter",
  },
] as const;

const ChoiceCard = ({
  tool,
  index,
  onLearnMore,
}: {
  tool: (typeof TOOLS)[number];
  index: number;
  onLearnMore: () => void;
}) => {
  const Icon = tool.icon;
  return (
    <div
      className="group relative rounded-2xl border bg-card/70 backdrop-blur-sm p-7 hover-lift flex flex-col gap-5 animate-luxury-enter overflow-hidden"
      style={{ animationDelay: `${0.2 + index * 0.08}s` }}
    >
      <div className="absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-[hsl(var(--accent)/0.6)] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
      <div
        className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground transition-transform duration-500 group-hover:scale-105"
        style={{ background: "var(--gradient-dark)" }}
      >
        <Icon className="w-6 h-6 text-[hsl(var(--accent))]" />
      </div>
      <div className="flex-1">
        <h2 className="font-serif text-2xl tracking-tight">{tool.title}</h2>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{tool.description}</p>
      </div>
      <div className="flex items-center justify-between pt-2">
        <Link
          to={tool.to}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground group-hover:gap-2.5 transition-all"
        >
          Open <ArrowRight className="w-4 h-4 text-[hsl(var(--accent))]" />
        </Link>
        <button
          onClick={onLearnMore}
          className="text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-[hsl(var(--accent))] transition-colors"
        >
          Learn more
        </button>
      </div>
    </div>
  );
};

export default Home;
