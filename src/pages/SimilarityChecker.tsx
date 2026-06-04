import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Search, Upload, Sparkles, Trash2, Loader2, AlertTriangle, Info, ShieldCheck, ExternalLink, ChevronDown, Bot, Brain } from "lucide-react";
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

type AiResult = {
  percent: number | null;
  isAi: boolean | null;
  analysis: any[];
  raw?: any;
};

const SAMPLE = "The mitochondrion is a double-membrane-bound organelle found in most eukaryotic cells. Mitochondria generate most of the cell's supply of adenosine triphosphate, used as a source of chemical energy. They were first discovered by Albert von Kölliker in 1857 in the muscles of insects. The number of mitochondria in a cell varies widely by organism, tissue, and cell type.";

const statusStyles: Record<SentenceResult["status"], string> = {
  clean: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  review: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  flagged: "bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30",
};

function aiLabel(percent: number): { label: string; tone: string; explanation: string } {
  if (percent >= 70) return {
    label: "Likely AI-generated",
    tone: "text-rose-600 dark:text-rose-400",
    explanation: "Strong signals suggest this text was produced by an AI model. Consider reviewing or rewriting in your own voice.",
  };
  if (percent >= 40) return {
    label: "Possibly AI-assisted",
    tone: "text-amber-600 dark:text-amber-400",
    explanation: "Some patterns resemble AI writing. The text may have been partially generated or heavily edited by AI.",
  };
  return {
    label: "Likely human-written",
    tone: "text-emerald-600 dark:text-emerald-400",
    explanation: "The text reads as human-authored. No strong indicators of AI generation were detected.",
  };
}

export default function SimilarityChecker() {
  const [text, setText] = useState("");
  const [loadingSim, setLoadingSim] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [aiResult, setAiResult] = useState<AiResult | null>(null);
  const [errorSim, setErrorSim] = useState<string | null>(null);
  const [errorAi, setErrorAi] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const charCount = text.length;
  const wordCount = useMemo(() => (text.trim() ? text.trim().split(/\s+/).length : 0), [text]);
  const canCheckSim = charCount >= 100 && !loadingSim;
  const canCheckAi = charCount >= 50 && !loadingAi;
  const busy = loadingSim || loadingAi;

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

  const runSimilarity = async () => {
    if (charCount < 100) {
      toast({ title: "Need more text", description: "Similarity check needs at least 100 characters.", variant: "destructive" });
      return;
    }
    setLoadingSim(true); setResult(null); setErrorSim(null);
    try {
      const { data, error } = await supabase.functions.invoke("similarity-check", { body: { text } });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      setResult(data as CheckResult);
    } catch (e: any) {
      const msg = e?.message ?? "Failed to run similarity check.";
      setErrorSim(msg);
      toast({ title: "Similarity check failed", description: msg, variant: "destructive" });
    } finally {
      setLoadingSim(false);
    }
  };

  const runAi = async () => {
    if (charCount < 50) {
      toast({ title: "Need more text", description: "AI detection needs at least 50 characters.", variant: "destructive" });
      return;
    }
    setLoadingAi(true); setAiResult(null); setErrorAi(null);
    try {
      const { data, error } = await supabase.functions.invoke("ai-detect", { body: { text } });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      setAiResult(data as AiResult);
    } catch (e: any) {
      const msg = e?.message ?? "Failed to run AI detection.";
      setErrorAi(msg);
      toast({ title: "AI detection failed", description: msg, variant: "destructive" });
    } finally {
      setLoadingAi(false);
    }
  };

  const runBoth = async () => {
    if (!text.trim()) {
      toast({ title: "Empty text", description: "Please paste or upload some text first.", variant: "destructive" });
      return;
    }
    await Promise.all([runAi(), runSimilarity()]);
  };

  const clearAll = () => {
    setText(""); setResult(null); setAiResult(null); setErrorSim(null); setErrorAi(null);
  };

  return (
    <div className="min-h-screen container max-w-6xl py-10">
      <div className="flex items-center justify-between mb-8 animate-fade-in">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to StudentTools
        </Link>
        <span className="hidden sm:inline-flex items-center gap-2 text-xs glass rounded-full px-4 py-2 text-muted-foreground">
          <ShieldCheck className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> Unofficial AI & web-source checker
        </span>
      </div>

      <header className="mb-10 animate-luxury-enter">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground" style={{ background: "var(--gradient-dark)" }}>
            <Brain className="w-6 h-6 text-[hsl(var(--accent))]" />
          </div>
          <div>
            <h1 className="font-serif text-4xl sm:text-5xl tracking-tight">AI & Similarity Checker</h1>
            <p className="text-muted-foreground mt-1 text-sm sm:text-base">
              Check whether your text may be AI-generated and compare it for similarity in one place.
            </p>
          </div>
        </div>
      </header>

      <section className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 space-y-4 animate-luxury-enter">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl">Your text</h2>
          <div className="text-xs text-muted-foreground">
            {wordCount} words · <span className={charCount < 100 ? "text-amber-500" : ""}>{charCount} chars</span>
          </div>
        </div>

        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste your text here. 50+ characters for AI detection, 100+ for similarity check."
          className="min-h-[260px] resize-y font-sans leading-relaxed"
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
          Supports .txt, .doc, .docx, .pdf — up to 10 MB. Similarity is capped at 25 sentences per check.
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-2">
          <Button variant="luxury" size="lg" onClick={runBoth} disabled={busy || !text.trim()} className="w-full sm:w-auto">
            {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Checking…</> : <>Check AI & Similarity</>}
          </Button>
          <Button variant="outline" size="lg" onClick={runAi} disabled={!canCheckAi} className="w-full sm:w-auto">
            <Bot className="w-4 h-4" /> Check AI Only
          </Button>
          <Button variant="outline" size="lg" onClick={runSimilarity} disabled={!canCheckSim} className="w-full sm:w-auto">
            <Search className="w-4 h-4" /> Check Similarity Only
          </Button>
        </div>
      </section>

      {(aiResult || result || errorAi || errorSim) && (
        <SummaryBanner aiResult={aiResult} simResult={result} errorAi={errorAi} errorSim={errorSim} />
      )}

      <div className="grid md:grid-cols-2 gap-6 mt-6">
        <article className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 animate-luxury-enter">
          <div className="flex items-center gap-2 mb-4">
            <Bot className="w-5 h-5 text-[hsl(var(--accent))]" />
            <h3 className="font-serif text-xl">AI Detection</h3>
          </div>
          <AiCard loading={loadingAi} error={errorAi} result={aiResult} onRetry={runAi} />
        </article>

        <article className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 animate-luxury-enter">
          <div className="flex items-center gap-2 mb-4">
            <Search className="w-5 h-5 text-[hsl(var(--accent))]" />
            <h3 className="font-serif text-xl">Similarity</h3>
          </div>
          <SimilarityCard loading={loadingSim} error={errorSim} result={result} onRetry={runSimilarity} />
        </article>
      </div>

      {result && !errorSim && result.sentences.length > 0 && (
        <section className="mt-6 rounded-2xl border bg-card/70 backdrop-blur-sm p-6 animate-luxury-enter">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-serif text-xl">Sentence-by-sentence similarity</h3>
            {result.truncated && (
              <span className="text-xs text-amber-600 dark:text-amber-400">
                Showing first {result.checkedSentences} of {result.totalSentences} sentences
              </span>
            )}
          </div>
          <ol className="space-y-3">
            {result.sentences.map((s, i) => <SentenceRow key={i} s={s} />)}
          </ol>
        </section>
      )}

      <div className="mt-8 rounded-xl border border-dashed bg-muted/30 p-4 text-xs text-muted-foreground flex items-start gap-2">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[hsl(var(--accent))]" />
        <p>
          <strong className="text-foreground">Unofficial.</strong> AI detection and web-source similarity are
          probabilistic guidance, not certified reports. Your text is sent to a detection service for analysis and
          is not stored by this app.
        </p>
      </div>
    </div>
  );
}

function SummaryBanner({
  aiResult, simResult, errorAi, errorSim,
}: { aiResult: AiResult | null; simResult: CheckResult | null; errorAi: string | null; errorSim: string | null }) {
  const aiText = errorAi
    ? "AI Detection: failed"
    : aiResult && aiResult.percent !== null
      ? `AI Detection: ${aiLabel(aiResult.percent).label} — ${aiResult.percent}%`
      : aiResult ? "AI Detection: result unavailable" : null;
  const simText = errorSim
    ? "Similarity: failed"
    : simResult ? `Similarity: ${simResult.overallSimilarity}%` : null;

  if (!aiText && !simText) return null;
  return (
    <div className="mt-6 rounded-2xl border bg-background/60 backdrop-blur-sm p-4 flex flex-col sm:flex-row gap-3 sm:gap-6 sm:items-center animate-fade-in">
      {aiText && <div className="text-sm"><span className="text-muted-foreground">Summary · </span>{aiText}</div>}
      {simText && <div className="text-sm"><span className="text-muted-foreground sm:hidden">Summary · </span>{simText}</div>}
    </div>
  );
}

function AiCard({ loading, error, result, onRetry }: { loading: boolean; error: string | null; result: AiResult | null; onRetry: () => void }) {
  if (loading) {
    return (
      <div className="min-h-[220px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        <p className="max-w-xs text-sm">Analyzing writing patterns…</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <AlertTriangle className="w-8 h-8 text-rose-500" />
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry} className="w-fit">Try again</Button>
      </div>
    );
  }
  if (!result) {
    return (
      <div className="min-h-[220px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
        <Bot className="w-10 h-10 text-[hsl(var(--accent))]" />
        <p className="max-w-xs text-sm">Run a check to see how AI-like your text reads.</p>
      </div>
    );
  }
  if (result.percent === null) {
    return <p className="text-sm text-muted-foreground">The detection service returned no score for this text.</p>;
  }
  const v = result.percent;
  const meta = aiLabel(v);
  const color = v >= 70 ? "hsl(0 70% 55%)" : v >= 40 ? "hsl(38 80% 55%)" : "hsl(150 50% 45%)";
  const C = 2 * Math.PI * 70;
  const offset = C * (1 - v / 100);
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-44 h-44">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle cx="80" cy="80" r="70" fill="none" stroke="hsl(var(--muted))" strokeWidth="10" />
          <circle cx="80" cy="80" r="70" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={offset} style={{ transition: "stroke-dashoffset 0.8s ease-out" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="font-serif text-5xl">{v}%</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">AI probability</div>
        </div>
      </div>
      <div className="text-center">
        <div className={`font-serif text-lg ${meta.tone}`}>{meta.label}</div>
        <p className="text-xs text-muted-foreground max-w-sm mt-1">{meta.explanation}</p>
      </div>
      {result.analysis && result.analysis.length > 0 && (
        <details className="w-full text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Analysis details</summary>
          <ul className="mt-2 space-y-1.5">
            {result.analysis.slice(0, 10).map((a: any, i: number) => (
              <li key={i} className="rounded-lg bg-background/40 px-3 py-2">
                {typeof a === "string" ? a : <pre className="whitespace-pre-wrap break-words">{JSON.stringify(a, null, 2)}</pre>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function SimilarityCard({ loading, error, result, onRetry }: { loading: boolean; error: string | null; result: CheckResult | null; onRetry: () => void }) {
  if (loading) {
    return (
      <div className="min-h-[220px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        <p className="max-w-xs text-sm">Searching public sources and comparing each sentence. This may take 30–90 seconds.</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <AlertTriangle className="w-8 h-8 text-rose-500" />
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry} className="w-fit">Try again</Button>
      </div>
    );
  }
  if (!result) {
    return (
      <div className="min-h-[220px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
        <Search className="w-10 h-10 text-[hsl(var(--accent))]" />
        <p className="max-w-xs text-sm">Run a check to compare your text against public web sources.</p>
      </div>
    );
  }
  return <SummaryDial result={result} />;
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
      <p className="text-xs text-muted-foreground max-w-sm">
        Overall similarity is the average match against the top web source for each sentence. Higher percentages mean
        more of your text closely matches public pages.
      </p>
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
