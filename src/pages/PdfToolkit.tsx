import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ShieldCheck,
  Layers,
  Scissors,
  Minimize2,
  RotateCw,
  LayoutGrid,
  FileOutput,
  Lock,
  ArrowLeft,
  LayoutPanelTop,
} from "lucide-react";
import { ToolCard } from "@/components/pdf/ToolCard";
import { MergeTool } from "@/components/pdf/tools/MergeTool";
import { SplitTool } from "@/components/pdf/tools/SplitTool";
import { CompressTool } from "@/components/pdf/tools/CompressTool";
import { RotateTool } from "@/components/pdf/tools/RotateTool";
import { ReorderTool } from "@/components/pdf/tools/ReorderTool";
import { ExtractTool } from "@/components/pdf/tools/ExtractTool";
import { NUpTool } from "@/components/pdf/tools/NUpTool";
import { ImageToPdfTool } from "@/components/pdf/tools/ImageToPdfTool";
import { Image as ImageIcon } from "lucide-react";

type ToolId =
  | "merge"
  | "split"
  | "compress"
  | "rotate"
  | "reorder"
  | "extract"
  | "multiple-pages-per-sheet"
  | "image-to-pdf";

const TOOLS: { id: ToolId; icon: typeof Layers; title: string; description: string }[] = [
  { id: "merge", icon: Layers, title: "Merge PDFs", description: "Combine multiple PDFs into a single document." },
  { id: "split", icon: Scissors, title: "Split PDF", description: "Break a PDF into one or several page ranges." },
  { id: "compress", icon: Minimize2, title: "Compress PDF", description: "Shrink file size with quality presets." },
  { id: "rotate", icon: RotateCw, title: "Rotate Pages", description: "Rotate all or selected pages." },
  { id: "reorder", icon: LayoutGrid, title: "Reorder / Remove", description: "Drag, drop and delete pages visually." },
  { id: "extract", icon: FileOutput, title: "Extract Pages", description: "Save selected pages as a new PDF." },
  {
    id: "multiple-pages-per-sheet",
    icon: LayoutPanelTop,
    title: "Multiple Pages Per Sheet",
    description: "Arrange several PDF pages on each output sheet.",
  },
  {
    id: "image-to-pdf",
    icon: ImageIcon,
    title: "Image to PDF",
    description: "Convert JPG, PNG or WebP images into a single PDF.",
  },
];

const VALID_TOOLS = new Set<ToolId>(TOOLS.map((t) => t.id));

const PdfToolkit = () => {
  const { tool } = useParams<{ tool?: string }>();
  const navigate = useNavigate();
  const active = tool && VALID_TOOLS.has(tool as ToolId) ? (tool as ToolId) : null;
  const [, setForceRender] = useState(0);

  useEffect(() => {
    document.title = active
      ? `${TOOLS.find((t) => t.id === active)?.title ?? "PDF Toolkit"} — StudentTools`
      : "PDF Toolkit — StudentTools";
    const meta =
      document.querySelector('meta[name="description"]') ||
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" })
      );
    meta.setAttribute(
      "content",
      "Merge, split, compress, rotate, reorder, extract pages and create multi-page layouts — all in your browser."
    );
    setForceRender((n) => n + 1);
  }, [active]);

  const openTool = (id: ToolId) => navigate(`/pdf-toolkit/${id}`);
  const back = () => navigate("/pdf-toolkit");

  const renderTool = () => {
    switch (active) {
      case "merge":
        return <MergeTool onBack={back} />;
      case "split":
        return <SplitTool onBack={back} />;
      case "compress":
        return <CompressTool onBack={back} />;
      case "rotate":
        return <RotateTool onBack={back} />;
      case "reorder":
        return <ReorderTool onBack={back} />;
      case "extract":
        return <ExtractTool onBack={back} />;
      case "multiple-pages-per-sheet":
        return <NUpTool onBack={back} />;
      case "image-to-pdf":
        return <ImageToPdfTool onBack={back} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen">
      <header className="container max-w-5xl pt-8 pb-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg">StudentTools</span>
        </Link>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground rounded-full border bg-card/60 px-3 py-1.5">
          <Lock className="w-3.5 h-3.5 text-success" />
          100% in your browser
        </div>
      </header>

      <main className="container max-w-5xl pb-24">
        {active ? (
          <div className="pt-4">{renderTool()}</div>
        ) : (
          <>
            <div className="pt-6 sm:pt-10 space-y-3">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="w-4 h-4" /> Back to home
              </Link>
              <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight">PDF Toolkit</h1>
              <p className="text-muted-foreground text-lg max-w-2xl">
                Merge, split, compress, rotate, reorder, extract pages and create multi-page
                layouts — all processed locally in your browser. No uploads, no accounts.
              </p>
            </div>
            <section className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {TOOLS.map((t) => (
                <ToolCard
                  key={t.id}
                  icon={t.icon}
                  title={t.title}
                  description={t.description}
                  onClick={() => openTool(t.id)}
                />
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
};

export default PdfToolkit;
