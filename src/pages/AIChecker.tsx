import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Brain, Upload, Sparkles, Trash2, FileDown, Loader2, AlertTriangle, Info, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/hooks/use-toast";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis, Cell,
} from "recharts";
import { analyzeText, SAMPLE_TEXT, type AICheckResult } from "@/lib/aiDetection";
import { extractTextFromFile, SUPPORTED_EXTS } from "@/lib/extractFileText";
import { exportAIReportPDF } from "@/lib/aiReportPdf";

const riskClasses: Record<string, string> = {
  low: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 underline decoration-emerald-500/50 decoration-2 underline-offset-2",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300 underline decoration-amber-500/60 decoration-2 underline-offset-2",
  high: "bg-rose-500/20 text-rose-700 dark:text-rose-300 underline decoration-rose-500/70 decoration-2 underline-offset-2",
};

export default function AIChecker() {
  const [text, setText] = useState("");
  const [excludeCitations, setExcludeCitations] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AICheckResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const wordCount = useMemo(() => (text.trim() ? text.trim().split(/\s+/).length : 0), [text]);
  const charCount = text.length;

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const t = await extractTextFromFile(file);
      setText(t);
      toast({ title: "File loaded", description: `${file.name} (${(file.size / 1024).toFixed(1)} KB)` });
    } catch (e: any) {
      toast({ title: "Couldn't read file", description: e?.message ?? String(e), variant: "destructive" });
    }
  };

  const runCheck = async () => {
    if (!text.trim()) {
      toast({ title: "No text", description: "Please paste or upload some text first.", variant: "destructive" });
      return;
    }
    setLoading(true);
    setResult(null);
    // simulate slight delay so users see the loading state
    await new Promise((r) => setTimeout(r, 250));
    const r = analyzeText(text, { excludeCitations });
    setResult(r);
    setLoading(false);
  };

  const clearAll = () => { setText(""); setResult(null); };

  return (
    <div className="min-h-screen container max-w-6xl py-10">
      <div className="flex items-center justify-between mb-8 animate-fade-in">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Maison
        </Link>
        <span className="hidden sm:inline-flex items-center gap-2 text-xs glass rounded-full px-4 py-2 text-muted-foreground">
          <ShieldCheck className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> Analysis runs entirely in your browser
        </span>
      </div>

      <header className="mb-10 animate-luxury-enter">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-dark)" }}>
            <Brain className="w-6 h-6 text-[hsl(var(--accent))]" />
          </div>
          <div>
            <h1 className="font-serif text-4xl sm:text-5xl tracking-tight">AI Checker</h1>
            <p className="text-muted-foreground mt-1 text-sm sm:text-base">
              Estimate whether writing may be AI-generated. Heuristic, private, on-device.
            </p>
          </div>
        </div>
      </header>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Input */}
        <section className="lg:col-span-3 rounded-2xl border bg-card/70 backdrop-blur-sm p-6 space-y-4 animate-luxury-enter">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl">Your text</h2>
            <div className="text-xs text-muted-foreground">{wordCount} words · {charCount} chars</div>
          </div>

          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste or upload text to estimate whether it may contain AI-generated writing."
            className="min-h-[280px] resize-y font-sans leading-relaxed"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="w-4 h-4" /> Upload file
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept={SUPPORTED_EXTS.join(",")}
              className="hidden"
              onChange={(e) => { handleFile(e.target.files?.[0]); e.currentTarget.value = ""; }}
            />
            <Button variant="ghost" size="sm" onClick={() => setText(SAMPLE_TEXT)}>
              <Sparkles className="w-4 h-4" /> Try sample text
            </Button>
            <Button variant="ghost" size="sm" onClick={clearAll}>
              <Trash2 className="w-4 h-4" /> Clear
            </Button>
            <div className="ml-auto flex items-center gap-2">
              <Switch id="cite" checked={excludeCitations} onCheckedChange={setExcludeCitations} />
              <Label htmlFor="cite" className="text-xs cursor-pointer">Ignore quoted / cited text</Label>
            </div>
          </div>

          <div className="text-[11px] text-muted-foreground flex items-start gap-2">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Supports .txt, .doc, .docx, .pdf — up to 10 MB. Your text is processed only for this analysis.
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button variant="luxury" size="lg" onClick={runCheck} disabled={loading}>
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Analysing…</> : <>Check AI Probability</>}
            </Button>
            {result && (
              <Button variant="outline" size="lg" onClick={() => exportAIReportPDF(result, text.slice(0, 500))}>
                <FileDown className="w-4 h-4" /> Download AI Report PDF
              </Button>
            )}
          </div>
        </section>

        {/* Score side card */}
        <aside className="lg:col-span-2 rounded-2xl border bg-card/70 backdrop-blur-sm p-6 animate-luxury-enter">
          {!result ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
              <Brain className="w-10 h-10 text-[hsl(var(--accent))]" />
              <p className="max-w-xs text-sm">
                Paste or upload text to estimate whether it may contain AI-generated writing.
              </p>
            </div>
          ) : result.warning ? (
            <div className="flex flex-col gap-3">
              <AlertTriangle className="w-8 h-8 text-amber-500" />
              <h3 className="font-serif text-xl">Not enough text</h3>
              <p className="text-sm text-muted-foreground">{result.warning}</p>
            </div>
          ) : (
            <ScoreDial result={result} />
          )}
        </aside>
      </div>

      {result && !result.warning && (
        <div className="grid lg:grid-cols-2 gap-6 mt-6 animate-luxury-enter">
          <section className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6">
            <h3 className="font-serif text-xl mb-4">Metric breakdown</h3>
            <p className="text-xs text-muted-foreground mb-4">0 = more human-like · 100 = more AI-like</p>
            <MetricsChart result={result} />
          </section>

          <section className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6">
            <h3 className="font-serif text-xl mb-2">Summary</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{result.summary}</p>
            <div className="luxury-divider my-5" />
            <h4 className="font-serif text-lg mb-3">Highlighted sentences</h4>
            <TooltipProvider delayDuration={150}>
              <p className="text-[15px] leading-loose">
                {result.sentenceAnalysis.map((s, i) => (
                  <Tooltip key={i}>
                    <TooltipTrigger asChild>
                      <span className={`px-1 py-0.5 mr-1 rounded ${riskClasses[s.risk]}`}>{s.sentence}</span>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      <div className="text-xs"><strong className="capitalize">{s.risk} risk</strong> — {s.reason}</div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </p>
            </TooltipProvider>
            <div className="flex gap-4 mt-4 text-xs text-muted-foreground">
              <Legend swatch="bg-emerald-500/40" label="Low" />
              <Legend swatch="bg-amber-500/50" label="Medium" />
              <Legend swatch="bg-rose-500/60" label="High" />
            </div>
          </section>
        </div>
      )}

      <div className="mt-8 rounded-xl border border-dashed bg-muted/30 p-4 text-xs text-muted-foreground flex items-start gap-2">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[hsl(var(--accent))]" />
        <p>
          <strong className="text-foreground">Disclaimer.</strong> AI detection is probabilistic and may produce false
          positives or false negatives. Use this as guidance, not final proof. This tool is intended to support
          academic-integrity discussion — not to bypass any detection system. CleanPic is not affiliated with Turnitin
          or any third-party detector.
        </p>
      </div>
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block w-3 h-3 rounded ${swatch}`} /> {label}
    </span>
  );
}

function ScoreDial({ result }: { result: AICheckResult }) {
  const ai = result.aiProbability;
  const color = ai >= 65 ? "hsl(0 70% 55%)" : ai >= 45 ? "hsl(38 80% 55%)" : "hsl(150 50% 45%)";
  const circumference = 2 * Math.PI * 70;
  const offset = circumference * (1 - ai / 100);
  return (
    <div className="flex flex-col items-center text-center gap-4">
      <div className="relative w-44 h-44">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle cx="80" cy="80" r="70" fill="none" stroke="hsl(var(--muted))" strokeWidth="10" />
          <circle cx="80" cy="80" r="70" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 0.8s ease-out" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="font-serif text-5xl">{ai}%</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">AI probability</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 w-full">
        <Stat label="Human-likeness" value={`${result.humanProbability}%`} />
        <Stat label="Confidence" value={result.confidence} />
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

function MetricsChart({ result }: { result: AICheckResult }) {
  const m = result.metrics;
  const data = [
    { name: "Repetition", value: m.repetitionScore },
    { name: "Sentence variation", value: m.sentenceVariationScore },
    { name: "Vocabulary", value: m.vocabularyDiversityScore },
    { name: "Predictability", value: m.predictabilityScore },
    { name: "Burstiness", value: m.burstinessScore },
    { name: "Generic phrasing", value: m.genericPhrasingScore },
  ];
  return (
    <div className="w-full h-72">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 20, right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
          <XAxis type="number" domain={[0, 100]} fontSize={11} />
          <YAxis type="category" dataKey="name" width={120} fontSize={11} />
          <Bar dataKey="value" radius={[0, 6, 6, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.value >= 65 ? "hsl(0 70% 55%)" : d.value >= 40 ? "hsl(38 80% 55%)" : "hsl(150 50% 45%)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
