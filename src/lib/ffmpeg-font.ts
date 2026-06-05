// Lazy-load a TTF and write it into the FFmpeg MEMFS as "font.ttf".
// Required for drawtext / subtitle burn-in (the core build ships no font).
import type { FFmpeg } from "@ffmpeg/ffmpeg";

const FONT_URL =
  "https://cdn.jsdelivr.net/gh/google/fonts@main/apache/roboto/static/Roboto-Regular.ttf";

let cached: Uint8Array | null = null;
const written = new WeakSet<FFmpeg>();

export const ensureFont = async (ff: FFmpeg) => {
  if (written.has(ff)) return "font.ttf";
  if (!cached) {
    const res = await fetch(FONT_URL);
    if (!res.ok) throw new Error("font load failed");
    cached = new Uint8Array(await res.arrayBuffer());
  }
  await ff.writeFile("font.ttf", cached);
  written.add(ff);
  return "font.ttf";
};
