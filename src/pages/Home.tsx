import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useSpring, useTransform, useScroll } from "framer-motion";
import {
  ShieldCheck, ImageIcon, FileText, ArrowRight, Lock, FileVideo, PencilLine,
  Sparkles, TypeIcon, Search, Scissors, Maximize2, Wand2, GraduationCap, Menu, X, Repeat, Film,
  Presentation, Mic, LifeBuoy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import logoAsset from "@/assets/student-tools-logo.png.asset.json";

const WELCOME_KEY = "studenttools_welcomed_v1";

const Home = () => {
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [learnMore, setLearnMore] = useState<null | (typeof TOOLS)[number]>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filteredTools = q
    ? TOOLS.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.long.toLowerCase().includes(q),
      )
    : TOOLS;

  // Cursor glow follower
  const cursorX = useMotionValue(-200);
  const cursorY = useMotionValue(-200);
  const glowX = useSpring(cursorX, { stiffness: 120, damping: 20 });
  const glowY = useSpring(cursorY, { stiffness: 120, damping: 20 });

  // Parallax hero
  const { scrollY } = useScroll();
  const heroY = useTransform(scrollY, [0, 600], [0, 120]);
  const heroOpacity = useTransform(scrollY, [0, 400], [1, 0.4]);

  useEffect(() => {
    document.title = "StudentTools — Free, private tools for students";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    meta.setAttribute(
      "content",
      "A free, private suite of in-browser tools for students: PDF toolkit, image cleaner, compressor, handwriting, paraphraser and more.",
    );
    if (!localStorage.getItem(WELCOME_KEY)) {
      const t = setTimeout(() => setWelcomeOpen(true), 700);
      return () => clearTimeout(t);
    }
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    const onMove = (e: MouseEvent) => {
      cursorX.set(e.clientX);
      cursorY.set(e.clientY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousemove", onMove);
    };
  }, [cursorX, cursorY]);

  const dismissWelcome = () => {
    localStorage.setItem(WELCOME_KEY, "1");
    setWelcomeOpen(false);
  };

  return (
    <div className="min-h-screen relative overflow-x-clip">
      {/* html-anything logo-outro ribbon */}
      <div
        aria-hidden
        className="fixed top-0 inset-x-0 h-[3px] z-[70]"
        style={{ background: "linear-gradient(90deg, transparent, #7c5cff 30%, #7c5cff 70%, transparent)" }}
      />
      {/* Cursor glow (desktop only) — purple bloom on dark cosmic bg */}
      <motion.div
        aria-hidden
        className="pointer-events-none fixed z-[60] h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full hidden md:block"
        style={{
          left: glowX,
          top: glowY,
          background:
            "radial-gradient(circle, hsl(252 100% 68% / 0.22), hsl(252 100% 68% / 0.08) 40%, transparent 70%)",
          mixBlendMode: "screen",
        }}
      />

      {/* Animated aurora background */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="aurora" />
        <div className="grid-pattern absolute inset-0 opacity-60" />
        <div className="noise" />
      </div>

      {/* Sticky glass nav */}
      <motion.header
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-500 ${
          scrolled ? "py-2" : "py-4"
        }`}
      >
        <div
          className={`container max-w-6xl flex items-center justify-between rounded-2xl px-4 sm:px-5 py-2.5 transition-all duration-500 ${
            scrolled ? "glass shadow-[var(--shadow-soft)]" : "bg-transparent"
          }`}
        >
          <Link to="/" className="flex items-center gap-3 group">
            <motion.div whileHover={{ rotate: -6, scale: 1.05 }} className="relative">
              <img
                src={logoAsset.url}
                alt="StudentTools logo"
                className="h-10 w-10 object-contain"
              />
            </motion.div>
            <div className="flex flex-col leading-tight">
              <span className="font-semibold tracking-tight text-lg">
                Student<span className="text-gold">Tools</span>
              </span>
              <span className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground hidden sm:block">
                Free · Private · In-browser
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                className="px-3 py-2 text-sm text-foreground/80 hover:text-foreground rounded-lg hover:bg-foreground/5 transition-colors relative group"
              >
                {n.label}
                <span className="absolute inset-x-3 -bottom-0.5 h-px bg-[hsl(var(--accent))] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300" />
              </a>
            ))}
            <div className="ml-3 flex items-center gap-2 text-xs text-muted-foreground glass rounded-full px-3 py-1.5">
              <Lock className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
              100% in your browser
            </div>
          </nav>

          <button
            className="md:hidden p-2 rounded-lg glass"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile drawer */}
        <motion.div
          initial={false}
          animate={{ height: mobileOpen ? "auto" : 0, opacity: mobileOpen ? 1 : 0 }}
          className="md:hidden overflow-hidden container max-w-6xl"
        >
          <div className="glass rounded-2xl mt-2 p-3 flex flex-col gap-1">
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 text-sm rounded-lg hover:bg-foreground/5"
              >
                {n.label}
              </a>
            ))}
          </div>
        </motion.div>
      </motion.header>

      <main className="container max-w-6xl pb-24 relative pt-28 sm:pt-36">
        {/* HERO */}
        <motion.section
          style={{ y: heroY, opacity: heroOpacity }}
          className="relative text-center space-y-7 pt-8 sm:pt-16"
        >
          {/* Floating 3D-ish orbs */}
          <FloatingOrb className="absolute -top-10 left-[10%] w-24 h-24" delay={0} />
          <FloatingOrb className="absolute top-32 right-[8%] w-32 h-32" delay={1.2} dark />
          <FloatingOrb className="absolute -bottom-10 left-[20%] w-20 h-20" delay={0.6} />

          <motion.span
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] font-medium glass rounded-full px-4 py-2 text-foreground/80"
          >
            <Sparkles className="w-3 h-3 text-[hsl(var(--accent))]" />
            A free toolkit for the modern student
          </motion.span>

          <h1 className="text-5xl sm:text-7xl md:text-8xl font-semibold tracking-tight leading-[1] text-balance max-w-4xl mx-auto">
            <RevealText text="Smart tools." />
            <br />
            <span className="text-gold animate-gradient inline-block">
              <RevealText text="Privately yours." delay={0.5} />
            </span>
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9, duration: 0.7 }}
            className="text-muted-foreground text-base sm:text-lg max-w-2xl mx-auto leading-relaxed text-balance"
          >
            Everything a student needs — PDF tools, image cleaners, compressors, handwriting,
            paraphraser and more. All running entirely in your browser. No uploads. No accounts.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.1, duration: 0.6 }}
            className="flex flex-wrap items-center justify-center gap-3 pt-2"
          >
            <Button variant="luxury" size="lg" className="shine group" asChild>
              <a href="#tools">
                Explore the toolkit
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </a>
            </Button>
            <Button variant="outline" size="lg" onClick={() => setWelcomeOpen(true)}>
              How it works
            </Button>
          </motion.div>

          {/* Trust strip */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.4 }}
            className="flex justify-center pt-10 text-xs text-muted-foreground"
          >
            <p className="uppercase tracking-[0.2em]">
              We use ads to support our operations
            </p>
          </motion.div>


          <div className="luxury-divider mx-auto max-w-xs mt-10" />
        </motion.section>

        {/* TOOLS GRID */}
        <section id="tools" className="mt-20 sm:mt-28 scroll-mt-24">
          <SectionHeader
            kicker="The collection"
            title="Every tool a student needs"
            subtitle="Nine premium, privacy-first utilities — designed to look good and feel fast."
          />
          <div className="mt-10 max-w-xl mx-auto">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tools — PDF, image, paraphrase…"
                aria-label="Search tools"
                className="w-full glass rounded-full pl-11 pr-4 py-3 text-sm bg-transparent border border-[hsl(var(--accent)/0.2)] focus:outline-none focus:border-[hsl(var(--accent)/0.6)] focus:ring-2 focus:ring-[hsl(var(--accent)/0.25)] transition"
              />
            </div>
          </div>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTools.map((t, i) => (
              <ChoiceCard key={t.to} tool={t} index={i} onLearnMore={() => setLearnMore(t)} />
            ))}
          </div>
          {filteredTools.length === 0 && (
            <p className="text-center text-sm text-muted-foreground mt-10">
              No tools match "{query}".
            </p>
          )}
        </section>

        {/* FEATURES */}
        <section id="features" className="mt-28 scroll-mt-24">
          <SectionHeader
            kicker="Why students choose us"
            title="Built for focus, not friction"
            subtitle="Premium feel, zero compromise on speed or privacy."
          />
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f, i) => (
              <FeatureCard key={f.title} feature={f} index={i} />
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mt-28">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="relative overflow-hidden rounded-3xl p-10 sm:p-16 text-center"
            style={{ background: "var(--gradient-hero)" }}
          >
            <div className="aurora opacity-40" />
            <div className="relative z-10 space-y-5">
              <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-[hsl(var(--accent))]">
                <Sparkles className="w-3 h-3" /> Get started in seconds
              </span>
              <h2 className="text-4xl sm:text-5xl font-semibold text-[hsl(38_40%_96%)] text-balance">
                Ready to make student life <span className="text-gold">simpler?</span>
              </h2>
              <p className="text-[hsl(38_20%_85%)] max-w-xl mx-auto">
                Open any tool. Nothing to install, nothing to sign up for, nothing leaves your device.
              </p>
              <div className="pt-2">
                <Button variant="gold" size="lg" className="shine" asChild>
                  <a href="#tools">
                    Browse tools <ArrowRight className="w-4 h-4" />
                  </a>
                </Button>
              </div>
            </div>
          </motion.div>
        </section>

        {/* FOOTER */}
        <footer className="text-center text-xs text-muted-foreground pt-20 mt-20">
          <div className="luxury-divider max-w-md mx-auto mb-6" />
          <div className="flex items-center justify-center gap-2 mb-3">
            <img src={logoAsset.url} alt="" className="h-7 w-7 object-contain" />
            <span className="font-semibold text-foreground">StudentTools</span>
          </div>
          <p className="tracking-[0.2em] uppercase">Free tools for students · Built with care</p>
          <p className="mt-2 text-[10px] tracking-widest uppercase opacity-60">Supported by ads</p>
        </footer>
      </main>

      {/* Welcome modal */}
      <Dialog open={welcomeOpen} onOpenChange={setWelcomeOpen}>
        <DialogContent className="glass border-[hsl(var(--accent)/0.3)] rounded-3xl max-w-md animate-modal-enter">
          <DialogHeader>
            <motion.div
              initial={{ scale: 0.6, rotate: -20, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 14 }}
              className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center shadow-[var(--shadow-glow)]"
              style={{ background: "var(--gradient-gold)" }}
            >
              <GraduationCap className="w-7 h-7 text-[hsl(220_22%_8%)]" />
            </motion.div>
            <DialogTitle className="text-3xl text-center font-semibold">
              Welcome to StudentTools
            </DialogTitle>
            <DialogDescription className="text-center text-base leading-relaxed pt-2">
              A premium toolkit for students — everything runs in your browser. Your files never
              leave your device. That's our promise.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button variant="gold" size="lg" onClick={dismissWelcome} className="shine">
              Let's go
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Learn-more modal */}
      <Dialog open={!!learnMore} onOpenChange={(o) => !o && setLearnMore(null)}>
        <DialogContent className="glass border-[hsl(var(--accent)/0.3)] rounded-3xl max-w-md animate-modal-enter">
          {learnMore && (
            <>
              <DialogHeader>
                <div
                  className="w-14 h-14 rounded-2xl mb-2 flex items-center justify-center text-primary-foreground"
                  style={{ background: "var(--gradient-dark)" }}
                >
                  <learnMore.icon className="w-6 h-6 text-[hsl(var(--accent))]" />
                </div>
                <DialogTitle className="text-2xl font-semibold">{learnMore.title}</DialogTitle>
                <DialogDescription className="text-base leading-relaxed pt-1">
                  {learnMore.long}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="luxury" className="shine" asChild>
                  <Link to={learnMore.to}>
                    {learnMore.cta} <ArrowRight className="w-4 h-4" />
                  </Link>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

/* ---------- Helpers & data ---------- */

const NAV = [
  { label: "Tools", href: "#tools" },
  { label: "Features", href: "#features" },
];

const STATS = [
  { value: "9", label: "Tools" },
  { value: "100%", label: "In-browser" },
  { value: "0", label: "Uploads" },
  { value: "Free", label: "Forever" },
];

const FEATURES = [
  {
    icon: Lock,
    title: "Total privacy",
    desc: "Every operation runs locally. Your files never touch a server. Ever.",
  },
  {
    icon: Sparkles,
    title: "Premium feel",
    desc: "Considered typography, smooth animations and tactile interactions on every page.",
  },
  {
    icon: ShieldCheck,
    title: "No accounts",
    desc: "Just open a tool and start. No signups, no trackers, no paywalls.",
  },
];

const TOOLS = [
  {
    to: "/image-cleaner",
    icon: ImageIcon,
    title: "Metadata Cleaner",
    description: "Strip hidden EXIF, GPS and camera data from JPEG, PNG and WebP.",
    long: "Photographs carry invisible passengers — location, device, timestamps. This cleaner removes them silently, in your browser.",
    cta: "Open cleaner",
  },
  {
    to: "/pdf-toolkit",
    icon: FileText,
    title: "PDF Toolkit",
    description: "Merge, split, compress, rotate, reorder, extract and N-up layouts.",
    long: "A complete bench of refined PDF instruments. Each operation runs locally with care for document integrity.",
    cta: "Open toolkit",
  },
  {
    to: "/media-compressor",
    icon: FileVideo,
    title: "Media Compressor",
    description: "Reduce image and video weight while preserving quality.",
    long: "Compress media to elegant proportions without surrendering the details that matter.",
    cta: "Open compressor",
  },
  {
    to: "/handtext",
    icon: PencilLine,
    title: "HandTextAI",
    description: "Typed text rendered as authentic handwriting. PNG & PDF export.",
    long: "An offline scribe with pressure, drift and paper grain. Composed entirely in your browser.",
    cta: "Open HandTextAI",
  },
  {
    to: "/writing-error-adder",
    icon: TypeIcon,
    title: "Writing Error Adder",
    description: "Add intentional grammar, spelling and punctuation mistakes to any text.",
    long: "For educators, testers and writers. Control the frequency of slips to humanise pristine prose.",
    cta: "Open the lab",
  },
  {
    to: "/similarity-checker",
    icon: Search,
    title: "Similarity Checker",
    description: "Compare text against public web sources with cosine + n-gram matching.",
    long: "Splits your text into sentences, searches the public web for each, and scores matches. Not a Turnitin report.",
    cta: "Open checker",
  },
  {
    to: "/background-remover",
    icon: Scissors,
    title: "Background Remover",
    description: "Erase image backgrounds automatically and download a transparent PNG.",
    long: "Upload a JPG, PNG or WEBP and isolate the subject. The result is delivered as a clean, transparent PNG.",
    cta: "Open remover",
  },
  {
    to: "/image-upscaler",
    icon: Maximize2,
    title: "AI Image Upscaler",
    description: "Enlarge images 2x, 3x, 4x or 8x with ESRGAN running locally.",
    long: "An on-device ESRGAN model upscales photos with crisp detail. Nothing ever leaves your browser.",
    cta: "Open upscaler",
  },
  {
    to: "/tools/paraphraser-humanizer",
    icon: Wand2,
    title: "Paraphraser & Humanizer",
    description: "Rewrite, humanize, simplify or polish text with tone & strength controls.",
    long: "A precise rewrite studio. Paraphrase, humanize, improve clarity, simplify or change tone.",
    cta: "Open rewriter",
  },
  {
    to: "/file-converter",
    icon: Repeat,
    title: "Universal File Converter",
    description: "Convert images, audio, video and documents — all in your browser.",
    long: "Inspired by VERT. Convert between JPG/PNG/WebP, MP3/WAV/FLAC, MP4/WebM/GIF, PDF/DOCX/MD/HTML — entirely on-device.",
    cta: "Open converter",
  },
  {
    to: "/video-editor",
    icon: Film,
    title: "Video Editor",
    description: "Trim, merge, crop, rotate, change speed, mute, add text & image overlays.",
    long: "A full in-browser video editor powered by ffmpeg.wasm. Cut clips, stitch them together, and overlay captions or logos — your files never leave the device.",
    cta: "Open editor",
  },
  {
    to: "/ppt-generator",
    icon: Presentation,
    title: "AI PPT Generator",
    description: "Describe a topic, get a structured slide deck and download a real .pptx.",
    long: "Type a topic, pick a theme, and we draft a complete PowerPoint outline with titles, bullets and presenter notes — then export it as a .pptx you can open and edit in PowerPoint, Keynote or Google Slides.",
    cta: "Open generator",
  },
  {
    to: "/video-transcript",
    icon: Mic,
    title: "Video Transcript",
    description: "Upload a video or audio file and get a transcript in 25+ languages, incl. Indonesian.",
    long: "Extract audio in your browser, then transcribe to text using AI. Supports Bahasa Indonesia, English and 25+ other languages, with timestamped .srt and plain .txt exports.",
    cta: "Open transcriber",
  },
  {
    to: "/data-recovery",
    icon: LifeBuoy,
    title: "Data Recovery",
    description: "Salvage content from corrupt PDF, Word, Excel, CSV, JPG and PNG files.",
    long: "When a file refuses to open, Data Recovery salvages every readable byte — pages, sheets, paragraphs or pixels — and rebuilds a clean copy. Optional AI deep repair reconstructs missing spans from what could be read.",
    cta: "Open recovery",
  },
] as const;

const SectionHeader = ({
  kicker, title, subtitle,
}: { kicker: string; title: string; subtitle: string }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: "-80px" }}
    transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    className="text-center max-w-2xl mx-auto"
  >
    <span className="text-[10px] uppercase tracking-[0.3em] text-[hsl(var(--accent))] font-semibold">
      {kicker}
    </span>
    <h2 className="mt-3 text-3xl sm:text-5xl font-semibold tracking-tight text-balance">{title}</h2>
    <p className="mt-3 text-muted-foreground text-balance">{subtitle}</p>
  </motion.div>
);

const RevealText = ({ text, delay = 0 }: { text: string; delay?: number }) => (
  <span className="inline-block overflow-hidden align-bottom">
    <motion.span
      initial={{ y: "110%" }}
      animate={{ y: "0%" }}
      transition={{ delay: 0.2 + delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      className="inline-block"
    >
      {text}
    </motion.span>
  </span>
);

const FloatingOrb = ({
  className = "", delay = 0, dark = false,
}: { className?: string; delay?: number; dark?: boolean }) => (
  <motion.div
    aria-hidden
    initial={{ opacity: 0, scale: 0.6 }}
    animate={{ opacity: 1, scale: 1 }}
    transition={{ duration: 1.2, delay }}
    className={`pointer-events-none rounded-full blur-2xl animate-float ${className}`}
    style={{
      background: dark
        ? "radial-gradient(circle at 30% 30%, hsl(220 30% 25% / 0.6), hsl(220 30% 10% / 0.2) 60%, transparent 70%)"
        : "radial-gradient(circle at 30% 30%, hsl(38 90% 75% / 0.6), hsl(38 70% 55% / 0.2) 60%, transparent 70%)",
      animationDelay: `${delay}s`,
    }}
  />
);

const FeatureCard = ({
  feature, index,
}: { feature: (typeof FEATURES)[number]; index: number }) => {
  const Icon = feature.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
      className="relative glass rounded-2xl p-7 hover-lift glow-ring overflow-hidden"
    >
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
        style={{ background: "var(--gradient-gold)" }}
      >
        <Icon className="w-5 h-5 text-[hsl(220_22%_8%)]" />
      </div>
      <h3 className="text-xl font-semibold tracking-tight">{feature.title}</h3>
      <p className="text-muted-foreground text-sm mt-2 leading-relaxed">{feature.desc}</p>
    </motion.div>
  );
};

const ChoiceCard = ({
  tool, index, onLearnMore,
}: {
  tool: (typeof TOOLS)[number];
  index: number;
  onLearnMore: () => void;
}) => {
  const Icon = tool.icon;
  const ref = useRef<HTMLDivElement>(null);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const sRx = useSpring(rx, { stiffness: 200, damping: 18 });
  const sRy = useSpring(ry, { stiffness: 200, damping: 18 });

  const handleMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    ry.set(px * 10);
    rx.set(-py * 10);
  };
  const reset = () => { rx.set(0); ry.set(0); };

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      onMouseMove={handleMove}
      onMouseLeave={reset}
      style={{ rotateX: sRx, rotateY: sRy, transformStyle: "preserve-3d" }}
      className="group relative rounded-2xl glass p-7 flex flex-col gap-5 overflow-hidden glow-ring hover:shadow-[var(--shadow-luxury)] transition-shadow"
    >
      {/* Top shimmer line on hover */}
      <div className="absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-[hsl(var(--accent)/0.7)] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

      <motion.div
        style={{ transform: "translateZ(40px)" }}
        className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground shadow-[0_10px_30px_-15px_hsl(220_30%_10%/0.5)] transition-transform duration-500 group-hover:scale-110"
      >
        <div
          className="w-full h-full rounded-2xl flex items-center justify-center"
          style={{ background: "var(--gradient-dark)" }}
        >
          <Icon className="w-6 h-6 text-[hsl(var(--accent))]" />
        </div>
      </motion.div>

      <div className="flex-1" style={{ transform: "translateZ(20px)" }}>
        <h3 className="text-2xl tracking-tight font-semibold">{tool.title}</h3>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{tool.description}</p>
      </div>

      <div className="flex items-center justify-between pt-2" style={{ transform: "translateZ(20px)" }}>
        <Link
          to={tool.to}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground group-hover:gap-2.5 transition-all"
        >
          Open
          <ArrowRight className="w-4 h-4 text-[hsl(var(--accent))] transition-transform group-hover:translate-x-1" />
        </Link>
        <button
          onClick={onLearnMore}
          className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-[hsl(var(--accent))] transition-colors"
        >
          Learn more
        </button>
      </div>
    </motion.div>
  );
};

export default Home;
