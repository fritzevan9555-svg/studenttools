import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Search, Upload, Sparkles, Trash2, Loader2, AlertTriangle, Info, ShieldCheck, ExternalLink, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { extractTextFromFile, SUPPORTED_EXTS } from "@/lib/extractFileText";

type Source = { url: string; title: string; score: number };
type SentenceResult = { text: string; status: "clean" | "review" | "flagged"; topScore: number; sources: Source[] };
type CheckResult = {
  overallSimilarity: number;
  plagiarismPercent: number;
  checkedSentences: number;
  flaggedSentences: number;
  totalSentences: number;
  truncated: boolean;
  sentences: SentenceResult[];
};

const SAMPLE = "The mitochondrion is a double-membrane-bound organelle found in most eukaryotic cells. Mitochondria generate most of the cell's supply of adenosine triphosphate, used as a source of chemical energy. They were first discovered by Albert von Kölliker in 1857 in the muscles of insects. The number of mitochondria in a cell varies widely by organism, tissue, and cell type.";

const statusStyles: Record<SentenceResult["status"], string> = {
  clean: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  review: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  flagged: "bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30",
};

export default function SimilarityChecker() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const charCount = text.length;
  const wordCount = useMemo(() => (text.trim() ? text.trim().split(/\s+/).length : 0), [text]);
  const canCheck = charCount >= 100 && !loading;

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const t = await extractTextFromFile(file);
      setText(t);
      toast({ title: "File loaded", description: `${file.name}` });
    } catch (e: any) {
      toast({ title: "Couldn't read file", description: e?.message ?? String(e), variant: "destructive" });
    }
  };

  const runCheck = async () => {
    if (charCount < 100) {
      toast({ title: "Need more text", description: "Please enter at least 100 characters.", variant: "destructive" });
      return;
    }
    setLoading(true); setResult(null); setError(null);
    try {
      const { data, error } = await supabase.functions.invoke("similarity-check", { body: { text } });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      setResult(data as CheckResult);
    } catch (e: any) {
      const msg = e?.message ?? "Failed to run similarity check.";
      setError(msg);
      toast({ title: "Check failed", description: msg, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const clearAll = () => { setText(""); setResult(null); setError(null); };

  return (
    <div className="min-h-screen container max-w-6xl py-10">
      <div className="flex items-center justify-between mb-8 animate-fade-in">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Maison
        </Link>
        <span className="hidden sm:inline-flex items-center gap-2 text-xs glass rounded-full px-4 py-2 text-muted-foreground">
          <ShieldCheck className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> Unofficial web-source similarity checker
        </span>
      </div>

      <header className="mb-10 animate-luxury-enter">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground" style={{ background: "var(--gradient-dark)" }}>
            <Search className="w-6 h-6 text-[hsl(var(--accent))]" />
          </div>
          <div>
            <h1 className="font-serif text-4xl sm:text-5xl tracking-tight">Similarity Checker</h1>
            <p className="text-muted-foreground mt-1 text-sm sm:text-base">
              Compare your writing against public web sources using cosine + n-gram matching.
            </p>
          </div>
        </div>
      </header>

      <div className="grid lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 rounded-2xl border bg-card/70 backdrop-blur-sm p-6 space-y-4 animate-luxury-enter">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl">Your text</h2>
            <div className="text-xs text-muted-foreground">
              {wordCount} words · <span className={charCount < 100 ? "text-amber-500" : ""}>{charCount}/100 chars min</span>
            </div>
          </div>

          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste at least 100 characters of text to check for similarity against public web sources."
            className="min-h-[280px] resize-y font-sans leading-relaxed"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="w-4 h-4" /> Upload file
            </Button>
            <input ref={fileRef} type="file" accept={SUPPORTED_EXTS.join(",")} className="hidden"
              onChange={(e) => { handleFile(e.target.files?.[0]); e.currentTarget.value = ""; }} />
            <Button variant="ghost" size="sm" onClick={() => setText(SAMPLE)}>
              <Sparkles className="w-4 h-4" /> Try sample text
            </Button>
            <Button variant="ghost" size="sm" onClick={clearAll}>
              <Trash2 className="w-4 h-4" /> Clear
            </Button>
          </div>

          <div className="text-[11px] text-muted-foreground flex items-start gap-2">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Supports .txt, .doc, .docx, .pdf — up to 10 MB. Long texts are capped at 25 sentences per check.
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button variant="luxury" size="lg" onClick={runCheck} disabled={!canCheck}>
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Searching the web…</> : <>Check Similarity</>}
            </Button>
          </div>
        </section>

        <aside className="lg:col-span-2 rounded-2xl border bg-card/70 backdrop-blur-sm p-6 animate-luxury-enter">
          {loading ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
              <p className="max-w-xs text-sm">Searching public sources and comparing each sentence. This may take 30–90 seconds.</p>
            </div>
          ) : error ? (
            <div className="flex flex-col gap-3">
              <AlertTriangle className="w-8 h-8 text-rose-500" />
              <h3 className="font-serif text-xl">Something went wrong</h3>
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={runCheck} className="w-fit">Try again</Button>
            </div>
          ) : !result ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
              <Search className="w-10 h-10 text-[hsl(var(--accent))]" />
              <p className="max-w-xs text-sm">Paste or upload text (100+ characters) to estimate similarity to public web sources.</p>
            </div>
          ) : (
            <SummaryDial result={result} />
          )}
        </aside>
      </div>

      {result && !error && (
        <section className="mt-6 rounded-2xl border bg-card/70 backdrop-blur-sm p-6 animate-luxury-enter">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-serif text-xl">Sentence-by-sentence results</h3>
            {result.truncated && (
              <span className="text-xs text-amber-600 dark:text-amber-400">
                Showing first {result.checkedSentences} of {result.totalSentences} sentences
              </span>
            )}
          </div>
          {result.sentences.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sentences long enough to check (min 6 words).</p>
          ) : (
            <ol className="space-y-3">
              {result.sentences.map((s, i) => <SentenceRow key={i} s={s} />)}
            </ol>
          )}
        </section>
      )}

      <div className="mt-8 rounded-xl border border-dashed bg-muted/30 p-4 text-xs text-muted-foreground flex items-start gap-2">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[hsl(var(--accent))]" />
        <p>
          <strong className="text-foreground">Unofficial.</strong> This is a web-source similarity checker — not a
          certified Turnitin report. It compares each sentence against public web pages found via search and is meant
          for guidance only. Not affiliated with or endorsed by Turnitin.
        </p>
      </div>
    </div>
  );
}

function SummaryDial({ result }: { result: CheckResult }) {
  const v = result.overallSimilarity;
  const color = v >= 55 ? "hsl(0 70% 55%)" : v >= 35 ? "hsl(38 80% 55%)" : "hsl(150 50% 45%)";
  const C = 2 * Math.PI * 70;
  const offset = C * (1 - v / 100);
  return (
    <div className="flex flex-col items-center text-center gap-4">
      <div className="relative w-44 h-44">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle cx="80" cy="80" r="70" fill="none" stroke="hsl(var(--muted))" strokeWidth="10" />
          <circle cx="80" cy="80" r="70" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={offset} style={{ transition: "stroke-dashoffset 0.8s ease-out" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="font-serif text-5xl">{v}%</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Overall similarity</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 w-full">
        <Stat label="Possible plagiarism" value={`${result.plagiarismPercent}%`} />
        <Stat label="Flagged / checked" value={`${result.flaggedSentences} / ${result.checkedSentences}`} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-background/50 p-3 text-center">
      <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</div>
      <div className="font-serif text-xl mt-1">{value}</div>
    </div>
  );
}

function SentenceRow({ s }: { s: SentenceResult }) {
  const [open, setOpen] = useState(s.status === "flagged");
  const pct = Math.round(s.topScore * 100);
  return (
    <li className={`rounded-xl border p-4 ${statusStyles[s.status]}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm leading-relaxed flex-1">{s.text}</p>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-[10px] uppercase tracking-[0.2em] font-medium">{s.status}</span>
          <span className="font-serif text-lg">{pct}%</span>
        </div>
      </div>
      {s.sources.length > 0 && (
        <div className="mt-3">
          <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-xs hover:underline">
            <ChevronDown className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
            {s.sources.length} source{s.sources.length > 1 ? "s" : ""}
          </button>
          {open && (
            <ul className="mt-2 space-y-1.5">
              {s.sources.map((src, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-xs bg-background/40 rounded-lg px-3 py-2">
                  <a href={src.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:underline truncate">
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{src.title || new URL(src.url).hostname}</span>
                  </a>
                  <span className="font-mono shrink-0">{Math.round(src.score * 100)}%</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
