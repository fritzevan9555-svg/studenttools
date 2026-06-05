export type SrtCue = { start: number; end: number; text: string };

const tc = (s: string) => {
  const m = s.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
};

export const parseSrt = (raw: string): SrtCue[] => {
  const blocks = raw.replace(/\r/g, "").split(/\n\n+/);
  const cues: SrtCue[] = [];
  for (const b of blocks) {
    const lines = b.split("\n").filter(Boolean);
    if (lines.length < 2) continue;
    const timing = lines.find((l) => l.includes("-->"));
    if (!timing) continue;
    const [a, c] = timing.split("-->");
    const txt = lines.slice(lines.indexOf(timing) + 1).join(" ").trim();
    if (!txt) continue;
    cues.push({ start: tc(a), end: tc(c), text: txt });
  }
  return cues;
};

// Escape for ffmpeg drawtext text='...'
export const escDraw = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\\\\\'")
    .replace(/%/g, "\\%")
    .replace(/\n/g, " ");
