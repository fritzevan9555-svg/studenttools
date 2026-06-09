// Free, no-API-key image generation via Pollinations.ai.
// Returns a data URL (base64) so it can be embedded into pptx/pdf and shown in previews.

export function pollinationsUrl(prompt: string, opts: { width?: number; height?: number; seed?: number } = {}) {
  const w = opts.width ?? 1280;
  const h = opts.height ?? 720;
  const seed = opts.seed ?? Math.floor(Math.random() * 1_000_000);
  const q = encodeURIComponent(prompt);
  return `https://image.pollinations.ai/prompt/${q}?width=${w}&height=${h}&seed=${seed}&nologo=true&model=flux`;
}

export async function fetchImageAsDataUrl(url: string, timeoutMs = 45000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`);
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function generateSlideImage(prompt: string, opts?: { width?: number; height?: number }): Promise<string> {
  return await fetchImageAsDataUrl(pollinationsUrl(prompt, opts));
}
