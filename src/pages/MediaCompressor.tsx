import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ImageIcon, Video, ArrowLeft, ArrowRight, ShieldCheck, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { ImageCompressor } from "@/components/media/ImageCompressor";
import { VideoCompressor } from "@/components/media/VideoCompressor";

const MediaCompressor = () => {
  const { tool } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = "Video & Picture Compressor — StudentTools";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" })
      );
    meta.setAttribute(
      "content",
      "Compress images and videos in your browser. Reduce file size while keeping good quality."
    );
  }, []);

  if (tool === "images") return <ImageCompressor />;
  if (tool === "videos") return <VideoCompressor />;

  return (
    <div className="min-h-screen">
      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4" /> Back to tools
        </Link>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
          <Lock className="w-3.5 h-3.5 text-success" />
          Image compression runs in your browser
        </div>
      </header>

      <main className="container max-w-5xl pb-24">
        <section className="text-center space-y-4 pt-6 sm:pt-12">
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" /> Media tools
          </span>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight">
            Video & Picture Compressor
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Compress images and videos to reduce file size while keeping good quality.
          </p>
        </section>

        <section className="mt-12 grid sm:grid-cols-2 gap-5">
          <ToolCard
            onClick={() => navigate("/media-compressor/images")}
            icon={ImageIcon}
            title="Picture Compressor"
            description="Compress JPG, PNG, WebP, and other image files for faster uploads, smaller storage, and easier sharing."
            formats="JPG · PNG · WebP · GIF · AVIF"
            cta="Open picture compressor"
          />
          <ToolCard
            onClick={() => navigate("/media-compressor/videos")}
            icon={Video}
            title="Video Compressor"
            description="Compress MP4, MOV, WebM, and other video files while balancing quality and file size."
            formats="MP4 · MOV · WebM"
            cta="Open video compressor"
          />
        </section>
      </main>
    </div>
  );
};

const ToolCard = ({
  onClick,
  icon: Icon,
  title,
  description,
  formats,
  cta,
}: {
  onClick: () => void;
  icon: typeof ImageIcon;
  title: string;
  description: string;
  formats: string;
  cta: string;
}) => (
  <button
    onClick={onClick}
    className="group text-left rounded-2xl border bg-card/70 backdrop-blur p-6 sm:p-8 transition-all hover:border-primary/50 hover:shadow-[var(--shadow-card)] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 flex flex-col gap-5"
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
      <p className="text-xs text-muted-foreground mt-3 uppercase tracking-wider">{formats}</p>
    </div>
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary group-hover:gap-2.5 transition-all">
      {cta} <ArrowRight className="w-4 h-4" />
    </span>
  </button>
);

export default MediaCompressor;
