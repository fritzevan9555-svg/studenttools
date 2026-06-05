import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Copy, RotateCcw, Sparkles, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { addWritingErrors } from "@/lib/writingErrors";
import { PostProcessAdCard } from "@/components/ads/PostProcessAdCard";

const WritingErrorAdder = () => {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [grammar, setGrammar] = useState(0);
  const [spelling, setSpelling] = useState(0);
  const [punctuation, setPunctuation] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.title = "Writing Error Adder — StudentTools";
  }, []);

  const handleGenerate = () => {
    if (!input.trim()) {
      toast({ title: "Please enter some text first." });
      return;
    }
    if (grammar === 0 && spelling === 0 && punctuation === 0) {
      setOutput(input);
      toast({ title: "No errors selected", description: "Output matches your original text." });
      return;
    }
    const result = addWritingErrors(input, {
      grammar: grammar / 100,
      spelling: spelling / 100,
      punctuation: punctuation / 100,
    });
    setOutput(result);
  };

  const handleCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleReset = () => {
    setInput("");
    setOutput("");
    setGrammar(0);
    setSpelling(0);
    setPunctuation(0);
  };

  return (
    <div className="min-h-screen">
      <header className="container max-w-6xl pt-8 pb-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
      </header>

      <main className="container max-w-6xl pb-24 animate-luxury-enter">
        <section className="mb-10">
          <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold font-medium">
            <Sparkles className="w-3 h-3" /> Writing Lab
          </span>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight mt-2">Writing Error Adder</h1>
          <p className="text-muted-foreground mt-3 max-w-2xl leading-relaxed">
            Paste clean text, choose how often grammar, spelling, and punctuation mistakes should
            appear, then generate a version with intentional writing errors.
          </p>
        </section>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Input */}
          <div className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 flex flex-col gap-4 hover-lift">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl">Original</h2>
              <span className="text-xs text-muted-foreground">{input.length} chars</span>
            </div>
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste your clean text here…"
              className="min-h-[280px] resize-y text-base leading-relaxed"
            />
          </div>

          {/* Output */}
          <div className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 flex flex-col gap-4 hover-lift">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl">With errors</h2>
              <Button variant="outline" size="sm" onClick={handleCopy} disabled={!output}>
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? "Copied" : "Copy Output"}
              </Button>
            </div>
            <Textarea
              value={output}
              onChange={(e) => setOutput(e.target.value)}
              placeholder="Generated text will appear here…"
              className="min-h-[280px] resize-y text-base leading-relaxed"
            />
          </div>
        </div>

        {/* Controls */}
        <div className="rounded-2xl border bg-card/70 backdrop-blur-sm p-6 sm:p-8 mt-6">
          <h2 className="font-serif text-xl mb-6">Error frequencies</h2>
          <div className="grid sm:grid-cols-3 gap-8">
            <FreqSlider label="Grammar" value={grammar} onChange={setGrammar} />
            <FreqSlider label="Spelling" value={spelling} onChange={setSpelling} />
            <FreqSlider label="Punctuation" value={punctuation} onChange={setPunctuation} />
          </div>

          <div className="luxury-divider my-8" />

          <div className="flex flex-wrap gap-3 justify-end">
            <Button variant="outline" onClick={handleReset}>
              <RotateCcw className="w-4 h-4" /> Reset
            </Button>
            <Button variant="luxury" size="lg" onClick={handleGenerate}>
              <Sparkles className="w-4 h-4" /> Add Writing Errors
            </Button>
          </div>
        </div>

        {output && <PostProcessAdCard className="mt-6" />}
      </main>
    </div>
  );
};

const FreqSlider = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) => (
  <div className="space-y-3">
    <div className="flex items-center justify-between">
      <Label className="text-sm font-medium">{label} Frequency</Label>
      <span className="text-sm tabular-nums text-[hsl(var(--accent))] font-medium">{value}%</span>
    </div>
    <Slider
      value={[value]}
      onValueChange={(v) => onChange(v[0])}
      min={0}
      max={100}
      step={5}
    />
    <p className="text-xs text-muted-foreground">
      {value === 0 ? "None" : value <= 25 ? "Low" : value <= 50 ? "Medium" : value <= 75 ? "High" : "Very frequent"}
    </p>
  </div>
);

export default WritingErrorAdder;
