/**
 * Adapted with the user's confirmed permission from Ahmad Hassan's Turnitout.
 * Source: docs/script.js, commit 133de29d215ff30089a53004971256165aed1462.
 * Copyright (c) 2026 Ahmad Hassan. Proprietary; original rights retained.
 * This is the published phrase demo, not the unpublished production engine.
 */
const replacements: ReadonlyArray<{ pattern: RegExp; replace: string }> = [
  { pattern: /\bIn conclusion\b,?/gi, replace: "To wrap up," },
  { pattern: /\bit is important to delve into\b/gi, replace: "we look closely at" },
  { pattern: /\bdelve into\b/gi, replace: "explore" },
  { pattern: /\bcomprehensive tapestry\b/gi, replace: "broad range" },
  { pattern: /\bplays a pivotal role in illustrating\b/gi, replace: "clearly shows" },
  { pattern: /\bplays a pivotal role\b/gi, replace: "is essential" },
  { pattern: /\bstands as a testament to\b/gi, replace: "reflects" },
  { pattern: /\bFurthermore, the interplay between\b/gi, replace: "Also, balancing" },
  { pattern: /\bFurthermore\b,?/gi, replace: "Also," },
  { pattern: /\bprovides a robust framework\b/gi, replace: "gives a solid basis" },
  { pattern: /\bMoreover, in today's fast-paced digital era\b,?/gi, replace: "Today," },
  { pattern: /\bMoreover\b,?/gi, replace: "In addition," },
  { pattern: /\bserves as a critical milestone\b/gi, replace: "is a major turning point" },
  { pattern: /\bcannot be overlooked\b/gi, replace: "we must address" },
  { pattern: /\bdelve deep into the multifaceted dimensions of\b/gi, replace: "examine the details of" },
  { pattern: /\bUltimately, this paradigm shift\b/gi, replace: "In the end, this shift" },
];

// Keep quoted text, citations, code, URLs, and LaTeX out of the replacement path.
const protectedSpans = /```[\s\S]*?```|`[^`\n]*`|"[^"\n]*"|“[^”]*”|‘[^’]*’|'[^'\n]*'|\[[^\]\n]*\]|\([^()\n]*(?:\b(?:19|20)\d{2}\b)[^()\n]*\)|https?:\/\/[^\s]+|\\[a-zA-Z]+(?:\[[^\]]*\])?(?:\{[^}]*\})*|\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g;

export function humanizeTurnitout(text: string): { rewrittenText: string; replacementCount: number } {
  let replacementCount = 0;
  const rewrite = (segment: string) => {
    let output = segment;
    for (const rule of replacements) {
      output = output.replace(rule.pattern, (match, offset: number, current: string) => {
        replacementCount++;
        const before = current.slice(0, offset).trimEnd();
        const sentenceStart = !before || /[.!?]\s*$/.test(before) || /\n\s*$/.test(current.slice(0, offset));
        return sentenceStart && /^[A-Z]/.test(match)
          ? rule.replace.charAt(0).toUpperCase() + rule.replace.slice(1)
          : rule.replace;
      });
    }
    return output;
  };
  let cursor = 0;
  const parts: string[] = [];
  for (const match of text.matchAll(protectedSpans)) {
    const start = match.index;
    parts.push(rewrite(text.slice(cursor, start)), match[0]);
    cursor = start + match[0].length;
  }
  parts.push(rewrite(text.slice(cursor)));
  return { rewrittenText: parts.join(""), replacementCount };
}