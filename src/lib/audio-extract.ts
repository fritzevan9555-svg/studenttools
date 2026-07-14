import { fetchFile } from "@ffmpeg/util";
import { getFFmpeg } from "./ffmpeg-loader";

export interface AudioChunk {
  blob: Blob;
  offsetSeconds: number;
  index: number;
}

/**
 * Probe media duration in seconds using an HTMLMediaElement.
 * Works for both video and audio files.
 */
export const probeDuration = (file: File): Promise<number> =>
  new Promise((resolve) => {
    const isVideo = file.type.startsWith("video/");
    const el = document.createElement(isVideo ? "video" : "audio") as HTMLMediaElement;
    el.preload = "metadata";
    const url = URL.createObjectURL(file);
    el.src = url;
    const done = (v: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(v) && v > 0 ? v : 0);
    };
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(0);
    setTimeout(() => done(el.duration || 0), 10000);
  });

/**
 * Extract audio from a video/audio file, splitting into ~chunkSeconds pieces
 * as mono 16kHz MP3 (small, gateway-friendly, whisper-friendly).
 */
export async function extractAudioChunks(
  file: File,
  opts: {
    chunkSeconds?: number;
    onProgress?: (msg: string, ratio: number) => void;
  } = {},
): Promise<AudioChunk[]> {
  const chunkSeconds = opts.chunkSeconds ?? 600; // 10 min
  const onProgress = opts.onProgress ?? (() => {});

  onProgress("Loading engine…", 0.02);
  const ff = await getFFmpeg((msg) => console.debug("[ffmpeg]", msg));

  const ext = (file.name.split(".").pop() || "bin").toLowerCase();
  const inputName = `input.${ext}`;
  const data = await fetchFile(file);
  await ff.writeFile(inputName, data);

  onProgress("Extracting audio…", 0.1);
  // Segment straight to mp3 chunks for efficiency.
  const outPattern = "chunk_%03d.mp3";
  await ff.exec([
    "-i", inputName,
    "-vn",
    "-ac", "1",
    "-ar", "16000",
    "-b:a", "64k",
    "-f", "segment",
    "-segment_time", String(chunkSeconds),
    "-reset_timestamps", "1",
    outPattern,
  ]);

  // List produced chunk files
  const listing = await ff.listDir("/");
  const files = listing
    .filter((f) => !f.isDir && /^chunk_\d+\.mp3$/.test(f.name))
    .map((f) => f.name)
    .sort();

  const chunks: AudioChunk[] = [];
  for (let i = 0; i < files.length; i++) {
    const name = files[i];
    const buf = (await ff.readFile(name)) as Uint8Array;
    // Copy into a fresh ArrayBuffer for Blob compatibility
    const copy = new Uint8Array(buf.byteLength);
    copy.set(buf);
    chunks.push({
      blob: new Blob([copy], { type: "audio/mpeg" }),
      offsetSeconds: i * chunkSeconds,
      index: i,
    });
    try { await ff.deleteFile(name); } catch { /* ignore */ }
    onProgress(`Prepared chunk ${i + 1}/${files.length}`, 0.1 + (0.15 * (i + 1) / files.length));
  }

  try { await ff.deleteFile(inputName); } catch { /* ignore */ }

  return chunks;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export const formatSrtTime = (seconds: number): string => {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  return `${pad(h)}:${pad(m)}:${pad(sec)},${pad(ms, 3)}`;
};

export interface Segment {
  start: number;
  end: number;
  text: string;
}

export const buildSrt = (segments: Segment[]): string =>
  segments
    .map((seg, i) => {
      const start = formatSrtTime(seg.start);
      const end = formatSrtTime(seg.end);
      return `${i + 1}\n${start} --> ${end}\n${seg.text.trim()}\n`;
    })
    .join("\n");
