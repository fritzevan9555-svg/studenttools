import jsPDF from "jspdf";
import type { AICheckResult } from "./aiDetection";

export function exportAIReportPDF(result: AICheckResult, sourcePreview: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  let y = M;

  const line = (txt: string, size = 11, bold = false, color: [number, number, number] = [30, 30, 30]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const wrapped = doc.splitTextToSize(txt, W - M * 2);
    for (const ln of wrapped) {
      if (y > H - M) { doc.addPage(); y = M; }
      doc.text(ln, M, y);
      y += size * 1.25;
    }
  };
  const gap = (n = 8) => { y += n; };
  const hr = () => {
    doc.setDrawColor(200); doc.setLineWidth(0.5);
    doc.line(M, y, W - M, y); y += 10;
  };

  line("CleanPic Maison", 10, false, [140, 140, 140]);
  line("AI Checker Report", 22, true);
  line(new Date().toLocaleString(), 10, false, [120, 120, 120]);
  gap(6); hr();

  line(`AI Probability: ${result.aiProbability}%`, 14, true);
  line(`Human-likeness: ${result.humanProbability}%`, 12);
  line(`Confidence: ${result.confidence}`, 12);
  line(`Word count: ${result.wordCount}`, 11, false, [110, 110, 110]);
  gap(); hr();

  line("Summary", 14, true);
  line(result.summary, 11);
  gap(); hr();

  line("Metric breakdown (0 = human-like, 100 = AI-like)", 14, true);
  const m = result.metrics;
  const rows: [string, number][] = [
    ["Repetition", m.repetitionScore],
    ["Sentence variation", m.sentenceVariationScore],
    ["Vocabulary diversity", m.vocabularyDiversityScore],
    ["Predictability", m.predictabilityScore],
    ["Burstiness", m.burstinessScore],
    ["Generic phrasing", m.genericPhrasingScore],
  ];
  for (const [k, v] of rows) line(`• ${k}: ${v}`, 11);
  gap(); hr();

  line("Sentence-level risk", 14, true);
  for (const s of result.sentenceAnalysis.slice(0, 60)) {
    const tag = s.risk.toUpperCase();
    const color: [number, number, number] =
      s.risk === "high" ? [180, 40, 40] : s.risk === "medium" ? [180, 130, 30] : [60, 130, 70];
    line(`[${tag}] ${s.sentence}`, 10, true, color);
    line(`Reason: ${s.reason}`, 9, false, [110, 110, 110]);
    gap(4);
  }
  gap(); hr();
  line("Disclaimer", 12, true);
  line(
    "AI detection is probabilistic and may produce false positives or false negatives. Use this as guidance, not final proof.",
    10, false, [110, 110, 110]
  );

  doc.save("ai-checker-report.pdf");
}
