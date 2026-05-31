import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const REPLICATE_TOKEN = Deno.env.get("REPLICATE_API_TOKEN");
// rembg model — generic background removal returning transparent PNG
const MODEL_VERSION = "fb8af171cfa1616ddcf1242c093f9c46bcada5ad4cf6f2fbe8b81b330ec5c003";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    if (!REPLICATE_TOKEN) {
      return json({ error: "REPLICATE_API_TOKEN is not configured" }, 500);
    }

    const { image } = await req.json().catch(() => ({}));
    if (typeof image !== "string" || !image.startsWith("data:image/")) {
      return json({ error: "Invalid 'image' — expected a data URL (data:image/...;base64,...)" }, 400);
    }

    // Rough size guard (base64 ≈ 4/3 of bytes). 12MB raw cap.
    const approxBytes = Math.floor((image.length - image.indexOf(",") - 1) * 0.75);
    if (approxBytes > 12 * 1024 * 1024) {
      return json({ error: "Image too large. Max 12 MB." }, 413);
    }

    // Create prediction
    const startRes = await fetch("https://api.replicate.com/v1/predictions", {
      method: "POST",
      headers: {
        Authorization: `Token ${REPLICATE_TOKEN}`,
        "Content-Type": "application/json",
        Prefer: "wait=60",
      },
      body: JSON.stringify({
        version: MODEL_VERSION,
        input: { image },
      }),
    });

    let pred = await startRes.json();
    if (!startRes.ok) {
      console.error("replicate start error", pred);
      return json({ error: pred?.detail || "Failed to start background removal" }, 502);
    }

    // Poll if still running
    const deadline = Date.now() + 110_000;
    while (pred.status !== "succeeded" && pred.status !== "failed" && pred.status !== "canceled") {
      if (Date.now() > deadline) {
        return json({ error: "Background removal timed out" }, 504);
      }
      await new Promise((r) => setTimeout(r, 1500));
      const pollRes = await fetch(pred.urls.get, {
        headers: { Authorization: `Token ${REPLICATE_TOKEN}` },
      });
      pred = await pollRes.json();
    }

    if (pred.status !== "succeeded") {
      console.error("replicate failed", pred);
      return json({ error: pred?.error || "Background removal failed" }, 502);
    }

    const output: string | string[] = pred.output;
    const outputUrl = Array.isArray(output) ? output[0] : output;
    if (!outputUrl) return json({ error: "No output returned" }, 502);

    // Fetch image and return as base64 to avoid CORS on download.
    const imgRes = await fetch(outputUrl);
    if (!imgRes.ok) return json({ error: "Failed to fetch processed image" }, 502);
    const buf = new Uint8Array(await imgRes.arrayBuffer());
    let binary = "";
    for (let i = 0; i < buf.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, Array.from(buf.subarray(i, i + 0x8000)));
    }
    const b64 = btoa(binary);

    return json({ image: `data:image/png;base64,${b64}` }, 200);
  } catch (err) {
    console.error("remove-background error", err);
    return json({ error: (err as Error).message || "Unexpected error" }, 500);
  }
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
