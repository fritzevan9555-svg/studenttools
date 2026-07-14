import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;
let logHandler: (e: { message: string }) => void = () => {};
let progressHandler: (e: { progress: number; time?: number }) => void = () => {};

// Prefer multithreaded core when the page is cross-origin-isolated (COOP/COEP set
// + SharedArrayBuffer available). MT is roughly 2-3x faster on multi-core CPUs.
// Falls back to single-thread if MT can't load (e.g. no isolation in prod).
const canUseMT =
  typeof window !== "undefined" &&
  (window as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated === true &&
  typeof SharedArrayBuffer !== "undefined";

const MT_BASES = [
  "https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.10/dist/umd",
  "https://unpkg.com/@ffmpeg/core-mt@0.12.10/dist/umd",
];
const ST_BASES = [
  "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd",
  "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd",
];

const loadFrom = async (
  base: string,
  ff: FFmpeg,
  mt: boolean,
  useBlob: boolean,
) => {
  const files: { coreURL: string; wasmURL: string; workerURL?: string } = useBlob
    ? {
        coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
      }
    : {
        coreURL: `${base}/ffmpeg-core.js`,
        wasmURL: `${base}/ffmpeg-core.wasm`,
      };
  if (mt) {
    files.workerURL = useBlob
      ? await toBlobURL(`${base}/ffmpeg-core.worker.js`, "text/javascript")
      : `${base}/ffmpeg-core.worker.js`;
  }
  await ff.load(files);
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
    const attempts: Array<{ base: string; mt: boolean; useBlob: boolean }> = [];
    if (canUseMT) {
      for (const b of MT_BASES) attempts.push({ base: b, mt: true, useBlob: true });
      for (const b of MT_BASES) attempts.push({ base: b, mt: true, useBlob: false });
    }
    for (const b of ST_BASES) attempts.push({ base: b, mt: false, useBlob: true });
    for (const b of ST_BASES) attempts.push({ base: b, mt: false, useBlob: false });

    for (const { base, mt, useBlob } of attempts) {
      try {
        await loadFrom(base, ff, mt, useBlob);
        console.info(`[ffmpeg] loaded ${mt ? "multithreaded" : "single-thread"} core from ${base} (${useBlob ? "blob" : "direct"})`);
        ffmpegInstance = ff;
        return ff;
      } catch (e) {
        lastErr = e;
        console.warn(`[ffmpeg] failed to load ${mt ? "MT" : "ST"} core from ${base} (${useBlob ? "blob" : "direct"})`, e);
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
