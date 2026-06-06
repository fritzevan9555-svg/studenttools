import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;
let logHandler: (e: { message: string }) => void = () => {};
let progressHandler: (e: { progress: number; time?: number }) => void = () => {};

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
  onProgress?: (ratio: number, time?: number) => void,
): Promise<FFmpeg> => {
  const attach = (ff: FFmpeg) => {
    // Remove any previously attached listeners so progress/log routes to the
    // most recent caller (the cached instance is reused across exports).
    ff.off("log", logHandler);
    ff.off("progress", progressHandler);
    logHandler = ({ message }: { message: string }) => onLog?.(message);
    progressHandler = ({ progress, time }: { progress: number; time?: number }) =>
      onProgress?.(progress, time);
    if (onLog) ff.on("log", logHandler);
    if (onProgress) ff.on("progress", progressHandler);
  };

  if (ffmpegInstance) {
    attach(ffmpegInstance);
    return Promise.resolve(ffmpegInstance);
  }
  if (loadPromise) {
    return loadPromise.then((ff) => {
      attach(ff);
      return ff;
    });
  }

  const ff = new FFmpeg();
  attach(ff);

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
