import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

/**
 * Image upscaler powered by Replicate's Real-ESRGAN
 * (nightmareai/real-esrgan — the maintained ESRGAN model used by
 * tools like Upscayl and the ImageUpscaler Flask repo).
 *
 * Input  (JSON):
 *   image:       string  — data URL or raw base64
 *   scale:       2 | 4   — upscale factor (default 2)
 *   enhancement: "default" | "photo" | "art" | "anime" | "text"
 *                         — "photo" enables face_enhance
 *
 * Output (JSON): { image: string (url), scale, enhancement }
 */

interface Body {
  image?: string;
  scale?: 2 | 4;
  enhancement?: "default" | "photo" | "art" | "anime" | "text";
}

const MODEL_OWNER = "nightmareai";
const MODEL_NAME = "real-esrgan";

function parseDataUrl(input: string): { mime: string; base64: string } {
  const m = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/);
  if (m) return { mime: m[1], base64: m[2] };
  return { mime: "image/png", base64: input };
}

async function pollPrediction(id: string, token: string, signal?: AbortSignal) {
  // Up to ~110s total: 55 attempts * 2s
  for (let i = 0; i < 55; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`https://api.replicate.com/v1/predictions/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    if (!res.ok) {
      throw new Error(`Replicate poll failed: ${res.status} ${await res.text()}`);
    }
    const data = await res.json();
    if (data.status === "succeeded") return data;
    if (data.status === "failed" || data.status === "canceled") {
      throw new Error(data.error || `Prediction ${data.status}`);
    }
  }
  throw new Error("Upscale timed out. Try a smaller image or 2× scale.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const token = Deno.env.get("REPLICATE_API_TOKEN");
    if (!token) {
      return new Response(
        JSON.stringify({ error: "REPLICATE_API_TOKEN not configured." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const body = (await req.json()) as Body;
    if (!body?.image || typeof body.image !== "string") {
      return new Response(
        JSON.stringify({ error: "Missing 'image' (base64 data URL)" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const scale = body.scale === 4 ? 4 : 2;
    const enhancement = body.enhancement ?? "default";

    const { mime, base64 } = parseDataUrl(body.image);
    const approxBytes = Math.floor((base64.length * 3) / 4);
    if (approxBytes > 8 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: "Image too large. Max 8 MB." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const input = {
      image: `data:${mime};base64,${base64}`,
      scale,
      face_enhance: enhancement === "photo",
    };

    // Start prediction with Prefer: wait — Replicate will hold the connection
    // for up to 60s and return the finished result inline if it's fast enough.
    const startRes = await fetch(
      `https://api.replicate.com/v1/models/${MODEL_OWNER}/${MODEL_NAME}/predictions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Prefer: "wait=60",
        },
        body: JSON.stringify({ input }),
      },
    );

    if (!startRes.ok) {
      const text = await startRes.text();
      const status = startRes.status === 429 ? 429 : startRes.status === 402 ? 402 : 502;
      const msg =
        status === 429
          ? "Rate limited by Replicate. Please wait a moment and try again."
          : status === 402
          ? "Replicate billing required. Add credits to your Replicate account."
          : `Replicate error: ${text.slice(0, 280)}`;
      return new Response(JSON.stringify({ error: msg }), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let prediction = await startRes.json();

    // If it didn't finish during the wait window, poll until terminal state.
    if (prediction.status !== "succeeded" && prediction.status !== "failed") {
      prediction = await pollPrediction(prediction.id, token);
    }

    if (prediction.status === "failed") {
      return new Response(
        JSON.stringify({ error: prediction.error || "Upscale failed" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const output = prediction.output;
    const url = Array.isArray(output) ? output[0] : typeof output === "string" ? output : undefined;
    if (!url) {
      return new Response(
        JSON.stringify({ error: "Model returned no image." }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ image: url, scale, enhancement }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
