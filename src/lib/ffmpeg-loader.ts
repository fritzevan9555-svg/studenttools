import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

// Try multiple CDNs — unpkg sometimes serves a partial body that fails to import in the worker.
const CORE_BASES = [
  "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd",
  "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd",
];

const loadFrom = async (
  base: string,
  ff: FFmpeg,
) => {
  const [coreURL, wasmURL] = await Promise.all([
    toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
    toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
  ]);
  await ff.load({ coreURL, wasmURL });
};

export const getFFmpeg = (
  onLog?: (msg: string) => void,
  onProgress?: (ratio: number) => void,
): Promise<FFmpeg> => {
  if (ffmpegInstance) return Promise.resolve(ffmpegInstance);
  if (loadPromise) return loadPromise;

  const ff = new FFmpeg();
  if (onLog) ff.on("log", ({ message }) => onLog(message));
  if (onProgress) ff.on("progress", ({ progress }) => onProgress(progress));

  loadPromise = (async () => {
    let lastErr: unknown;
    for (const base of CORE_BASES) {
      try {
        await loadFrom(base, ff);
        ffmpegInstance = ff;
        return ff;
      } catch (e) {
        lastErr = e;
        console.warn(`[ffmpeg] failed to load core from ${base}`, e);
      }
    }
    // Reset so the next call can retry from scratch
    loadPromise = null;
    throw new Error(
      `Could not load video engine from any CDN. Please check your connection and try again. (${
        (lastErr as Error)?.message ?? lastErr
      })`,
    );
  })();

  return loadPromise.catch((e) => {
    loadPromise = null;
    throw e;
  });
};

export const resetFFmpeg = () => {
  ffmpegInstance = null;
  loadPromise = null;
};
