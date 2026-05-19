import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, ImageIcon, FileText, ArrowRight, Lock, FileVideo, PencilLine } from "lucide-react";

const Home = () => {
  useEffect(() => {
    document.title = "CleanPic — Privacy tools for images & PDFs";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" })
      );
    meta.setAttribute(
      "content",
      "Pick a tool: strip hidden metadata from images, or work with PDFs — all in your browser."
    );
  }, []);

  return (
    <div className="min-h-screen">
      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">CleanPic</span>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
          <Lock className="w-3.5 h-3.5 text-success" />
          100% in your browser
        </div>
      </header>

      <main className="container max-w-5xl pb-24">
        <section className="text-center space-y-5 pt-10 sm:pt-20">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" /> Privacy first
          </span>
          <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight">
            What would you like to clean today?
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Pick a tool below. Everything runs entirely in your browser — no uploads, no accounts,
            no tracking.
          </p>
        </section>

        <section className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <ChoiceCard
            to="/image-cleaner"
            icon={ImageIcon}
            title="Metadata Cleaner"
            description="Remove hidden EXIF, GPS and camera data from JPEG, PNG and WebP images."
            cta="Open metadata cleaner"
          />
          <ChoiceCard
            to="/pdf-toolkit"
            icon={FileText}
            title="PDF Toolkit"
            description="Merge, split, compress, rotate, reorder, extract pages and create N-up layouts."
            cta="Open PDF toolkit"
          />
          <ChoiceCard
            to="/media-compressor"
            icon={FileVideo}
            title="Video & Picture Compressor"
            description="Compress images and videos to reduce file size while keeping good quality."
            cta="Open compressor"
          />
          <ChoiceCard
            to="/handtext"
            icon={PencilLine}
            title="HandTextAI"
            description="Turn typed text into realistic handwriting with a local realism engine. PNG & PDF export."
            cta="Open HandTextAI"
          />
        </section>

        <footer className="text-center text-sm text-muted-foreground pt-16 mt-16 border-t">
          <p>CleanPic · Built for privacy. No uploads, no tracking, no accounts.</p>
        </footer>
      </main>
    </div>
  );
};

const ChoiceCard = ({
  to,
  icon: Icon,
  title,
  description,
  cta,
}: {
  to: string;
  icon: typeof ImageIcon;
  title: string;
  description: string;
  cta: string;
}) => (
  <Link
    to={to}
    className="group rounded-2xl border bg-card/70 backdrop-blur p-6 sm:p-8 transition-all hover:border-primary/50 hover:shadow-[var(--shadow-card)] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 flex flex-col gap-5"
  >
    <div
      className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground"
      style={{ background: "var(--gradient-primary)" }}
    >
      <Icon className="w-7 h-7" />
    </div>
    <div className="flex-1">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-muted-foreground mt-2">{description}</p>
    </div>
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary group-hover:gap-2.5 transition-all">
      {cta} <ArrowRight className="w-4 h-4" />
    </span>
  </Link>
);

export default Home;
