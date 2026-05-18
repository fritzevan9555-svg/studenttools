import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

interface Props {
  title: string;
  description: string;
  children: ReactNode;
  backTo?: string;
  backLabel?: string;
}

export const MediaCompressorLayout = ({
  title,
  description,
  children,
  backTo = "/media-compressor",
  backLabel = "Back to compressor",
}: Props) => {
  return (
    <div className="min-h-screen">
      <header className="container max-w-6xl pt-8 pb-4">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> {backLabel}
        </Link>
      </header>
      <main className="container max-w-6xl pb-24">
        <section className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">{title}</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl">{description}</p>
        </section>
        {children}
      </main>
    </div>
  );
};
