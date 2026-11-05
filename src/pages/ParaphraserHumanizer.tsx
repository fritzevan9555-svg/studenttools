import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Sparkles, Loader2, Copy, Download, RefreshCw, ClipboardPaste,
  Trash2, Upload, Wand2, ArrowLeftRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { extractTextFromFile, SUPPORTED_EXTS } from "@/lib/extractFileText";
import { useDownloadWithAd } from "@/hooks/useDownloadWithAd";
import { humanizeTurnitout } from "../../supabase/functions/rewrite-text/turnitout";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const MAX_CHARS = 5000;

const REWRITE_TYPES = [
  { value: "paraphrase", label: "Paraphrase" },
  { value: "humanize", label: "Humanize" },
  { value: "clarity", label: "Improve clarity" },
  { value: "simplify", label: "Simplify" },
  { value: "formal", label: "Make formal" },
  { value: "casual", label: "Make casual" },
  { value: "shorten", label: "Shorten" },
  { value: "expand", label: "Expand" },
];

const TONES = [
  { value: "neutral", label: "Neutral" },
  { value: "professional", label: "Professional" },
  { value: "academic", label: "Academic" },
  { value: "friendly", label: "Friendly" },
  { value: "confident", label: "Confident" },
  { value: "conversational", label: "Conversational" },
  { value: "persuasive", label: "Persuasive" },
];

const LANGUAGES = [
  { value: "auto", label: "Auto-detect" },
  { value: "English", label: "English" },
  { value: "Indonesian", label: "Indonesian" },
  { value: "Spanish", label: "Spanish" },
  { value: "French", label: "French" },
  { value: "German", label: "German" },
  { value: "Italian", label: "Italian" },
  { value: "Portuguese", label: "Portuguese" },
  { value: "Dutch", label: "Dutch" },
  { value: "Japanese", label: "Japanese" },
  { value: "Chinese", label: "Chinese" },
  { value: "Korean", label: "Korean" },
  { value: "Arabic", label: "Arabic" },
];

type Strength = "light" | "balanced" | "strong";

interface Stats {
  originalWordCount: number;
  rewrittenWordCount: number;
  changeLevel: string;
}

export default function ParaphraserHumanizer() {
  const downloadWithAd = useDownloadWithAd();
  const [text, setText] = useState("");
  const [output, setOutput] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [rewriteType, setRewriteType] = useState("paraphrase");
  const [strength, setStrength] = useState<Strength>("balanced");
  const [tone, setTone] = useState("neutral");
  const [language, setLanguage] = useState("auto");

  const [preserveMeaning, setPreserveMeaning] = useState(true);
  const [keepFormatting, setKeepFormatting] = useState(true);
  const [improveGrammar, setImproveGrammar] = useState(true);
  const [removeRepetition, setRemoveRepetition] = useState(false);
  const [varySentenceStructure, setVarySentenceStructure] = useState(false);
  const [keepCitationsAndQuotes, setKeepCitationsAndQuotes] = useState(true);

  const charCount = text.length;
  const wordCount = useMemo(
    () => (text.trim() ? text.trim().split(/\s+/).length : 0),
    [text],
  );
  const outWordCount = useMemo(
    () => (output.trim() ? output.trim().split(/\s+/).length : 0),
    [output],
  );

  const overLimit = charCount > MAX_CHARS;
  const canRewrite = charCount > 0 && !overLimit && !loading;

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        toast({ title: "Clipboard empty", description: "Nothing to paste." });
        return;
      }
      setText(clip);
    } catch {
      toast({
        title: "Couldn't read clipboard",
        description: "Browser blocked clipboard access. Paste with Ctrl/Cmd+V instead.",
        variant: "destructive",
      });
    }
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const t = await extractTextFromFile(file);
      setText(t);
      toast({ title: "File loaded", description: file.name });
    } catch (e: any) {
      toast({
        title: "Couldn't read file",
        description: e?.message ?? String(e),
        variant: "destructive",
      });
    }
  };

  const rewrite = async () => {
    if (!text.trim()) {
      toast({ title: "Add some text first", variant: "destructive" });
      return;
    }
    if (overLimit) {
      toast({
        title: "Text too long",
        description: `Maximum is ${MAX_CHARS.toLocaleString()} characters.`,
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    setError(null);
    setOutput("");
    setStats(null);
    try {
      if (rewriteType === "humanize") {
        const result = humanizeTurnitout(text);
        setOutput(result.rewrittenText);
        const rewrittenWords = result.rewrittenText.trim().split(/\s+/).filter(Boolean);
        const originalWords = new Set(text.toLowerCase().split(/\s+/).filter(Boolean));
        const overlap = rewrittenWords.filter(word => originalWords.has(word.toLowerCase())).length;
        const ratio = rewrittenWords.length ? overlap / rewrittenWords.length : 1;
        setStats({
          originalWordCount: wordCount,
          rewrittenWordCount: rewrittenWords.length,
          changeLevel: result.replacementCount === 0 ? "none" : ratio > 0.85 ? "light" : ratio > 0.6 ? "moderate" : "strong",
        });
        if (result.replacementCount === 0) {
          toast({ title: "No matching phrases", description: "Turnitout’s published English phrase rules left this text unchanged." });
        }
        return;
      }
      const { data, error } = await supabase.functions.invoke("rewrite-text", {
        body: {
          text,
          rewriteType,
          strength,
          tone,
          language,
          preserveMeaning,
          keepFormatting,
          improveGrammar,
          removeRepetition,
          varySentenceStructure,
          keepCitationsAndQuotes,
        },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      const rewritten = (data as any)?.rewrittenText as string;
      if (!rewritten) throw new Error("No rewritten text returned.");
      setOutput(rewritten);
      setStats((data as any).stats ?? null);
    } catch (e: any) {
      const msg = e?.message ?? "Rewrite failed";
      setError(msg);
      toast({ title: "Rewrite failed", description: msg, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const copyOutput = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      toast({ title: "Copied to clipboard" });
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  };

  const downloadTxt = () => {
    if (!output) return;
    downloadWithAd(() => {
      const blob = new Blob([output], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "rewritten.txt";
      a.click();
      URL.revokeObjectURL(url);
    });
  };

  const replaceOriginal = () => {
    if (!output) return;
    setText(output);
    setOutput("");
    setStats(null);
    toast({ title: "Original replaced" });
  };

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none absolute inset-x-0 -top-40 h-[500px] opacity-50"
        style={{ background: "radial-gradient(ellipse at center, hsl(38 55% 70% / 0.18), transparent 60%)" }}
      />

      <header className="container max-w-6xl pt-8 pb-6 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Home
        </Link>
        <div className="flex items-center gap-2 text-xs text-muted-foreground glass rounded-full px-4 py-2">
          <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
          AI-powered rewrite
        </div>
      </header>

      <main className="container max-w-6xl pb-20">
        <section className="text-center max-w-3xl mx-auto space-y-3 mb-10">
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight">
            Paraphraser & <span className="text-gold italic">Humanizer</span>
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            Rewrite, humanize, simplify, or polish your text. Preserve meaning, change the voice.
          </p>
          <div className="luxury-divider mx-auto max-w-xs" />
        </section>

        {/* Settings */}
        <section className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 mb-8 space-y-5">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Rewrite type</Label>
              <Select value={rewriteType} onValueChange={setRewriteType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REWRITE_TYPES.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {rewriteType !== "humanize" && <>
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Strength</Label>
              <Select value={strength} onValueChange={(v) => setStrength(v as Strength)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="light">Light — small wording improvements</SelectItem>
                  <SelectItem value="balanced">Balanced — moderate rewriting</SelectItem>
                  <SelectItem value="strong">Strong — deeper restructuring</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Tone</Label>
              <Select value={tone} onValueChange={setTone}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TONES.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Language</Label>
              <Select value={language} onValueChange={setLanguage}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            </>}
          </div>

          {rewriteType !== "humanize" && <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 pt-2">
            {[
              { id: "preserveMeaning", label: "Preserve meaning strictly", checked: preserveMeaning, set: setPreserveMeaning },
              { id: "keepFormatting", label: "Keep formatting", checked: keepFormatting, set: setKeepFormatting },
              { id: "improveGrammar", label: "Improve grammar", checked: improveGrammar, set: setImproveGrammar },
              { id: "removeRepetition", label: "Remove repetition", checked: removeRepetition, set: setRemoveRepetition },
              { id: "varySentenceStructure", label: "Vary sentence structure", checked: varySentenceStructure, set: setVarySentenceStructure },
              { id: "keepCitationsAndQuotes", label: "Keep citations & quotes unchanged", checked: keepCitationsAndQuotes, set: setKeepCitationsAndQuotes },
            ].map((opt) => (
              <label key={opt.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                <Checkbox
                  id={opt.id}
                  checked={opt.checked}
                  onCheckedChange={(v) => opt.set(!!v)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>}
        </section>

        {/* Editor */}
        <section className="grid lg:grid-cols-2 gap-6">
          {/* Original */}
          <div className="rounded-2xl border bg-card/70 backdrop-blur-sm p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg">Original Text</h2>
              <div className={`text-xs ${overLimit ? "text-rose-500" : "text-muted-foreground"}`}>
                {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars · {wordCount} words
              </div>
            </div>
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste your text here…"
              className="min-h-[320px] resize-y"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={handlePaste}>
                <ClipboardPaste className="w-4 h-4" /> Paste
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="w-4 h-4" /> Upload file
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept={SUPPORTED_EXTS.join(",")}
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => { setText(""); setOutput(""); setStats(null); setError(null); }}
                disabled={!text && !output}
                className="ml-auto"
              >
                <Trash2 className="w-4 h-4" /> Clear
              </Button>
            </div>
            <Button
              variant="luxury"
              size="lg"
              onClick={rewrite}
              disabled={!canRewrite}
              className="mt-2"
            >
              {loading ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Rewriting…</>
              ) : (
                <><Wand2 className="w-4 h-4" /> {rewriteType === "humanize" ? "Humanize Text" : "Rewrite Text"}</>
              )}
            </Button>
          </div>

          {/* Output */}
          <div className="rounded-2xl border bg-card/70 backdrop-blur-sm p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg">Rewritten Text</h2>
              <div className="text-xs text-muted-foreground">
                {outWordCount} words
                {stats && <> · change: {stats.changeLevel}</>}
              </div>
            </div>

            <div className="min-h-[320px] rounded-md border bg-background p-3 text-sm whitespace-pre-wrap leading-relaxed">
              {loading ? (
                <div className="h-full min-h-[300px] flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-sm">Rewriting your text…</span>
                </div>
              ) : error ? (
                <div className="text-rose-500 text-sm">{error}</div>
              ) : output ? (
                output
              ) : (
                <div className="h-full min-h-[300px] flex items-center justify-center text-muted-foreground text-sm text-center px-6">
                  Your improved version will appear here.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={copyOutput} disabled={!output}>
                <Copy className="w-4 h-4" /> Copy
              </Button>
              <Button size="sm" variant="outline" onClick={downloadTxt} disabled={!output}>
                <Download className="w-4 h-4" /> Download .txt
              </Button>
              <Button size="sm" variant="outline" onClick={replaceOriginal} disabled={!output}>
                <ArrowLeftRight className="w-4 h-4" /> Replace original
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={rewrite}
                disabled={!canRewrite}
                className="ml-auto"
              >
                <RefreshCw className="w-4 h-4" /> Regenerate
              </Button>
            </div>
          </div>
        </section>

        {output && <PostProcessAdCard className="mt-6" />}

        <p className="text-[11px] text-muted-foreground text-center mt-8 max-w-2xl mx-auto leading-relaxed">
          This tool rewrites your text using AI. It does not guarantee bypassing AI-detection systems.
          Always review the output for accuracy before publishing.
        </p>
      </main>
    </div>
  );
}
