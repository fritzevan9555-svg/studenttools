import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

interface Body {
  image?: string; // data URL or raw base64
  scale?: 2 | 4;
  enhancement?: "default" | "photo" | "art" | "anime" | "text";
}

const PROMPTS: Record<NonNullable<Body["enhancement"]>, string> = {
  default:
    "Upscale this image to a higher resolution. Sharpen edges, recover fine detail, remove compression artifacts and noise. Preserve the original composition, colors, lighting, and subject exactly — do not add, remove, or change any content.",
  photo:
    "Upscale this photograph. Recover natural skin texture, hair detail, fabric weave, and background sharpness. Reduce noise and JPEG artifacts. Keep colors, lighting, and framing identical to the original.",
  art:
    "Upscale this artwork. Preserve brush strokes, line work and the artist's style. Sharpen edges without smoothing detail. Do not change colors or composition.",
  anime:
    "Upscale this anime / illustration. Keep clean line art, flat colors, and shading style. Remove jaggies and compression artifacts. Do not alter character design or composition.",
  text:
    "Upscale this image with a focus on making any text and small graphics razor sharp and legible. Preserve layout, colors, and composition exactly.",
};

const MODEL = "google/gemini-3.1-flash-image-preview";

function parseDataUrl(input: string): { mime: string; base64: string } {
  const m = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/);
  if (m) return { mime: m[1], base64: m[2] };
  return { mime: "image/png", base64: input };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "AI gateway not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = (await req.json()) as Body;
    if (!body?.image || typeof body.image !== "string") {
      return new Response(JSON.stringify({ error: "Missing 'image' (base64 data URL)" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const scale = body.scale === 4 ? 4 : 2;
    const enhancement = (body.enhancement && PROMPTS[body.enhancement]) ? body.enhancement : "default";

    const { mime, base64 } = parseDataUrl(body.image);
    const approxBytes = Math.floor((base64.length * 3) / 4);
    if (approxBytes > 8 * 1024 * 1024) {
      return new Response(JSON.stringify({ error: "Image too large. Max 8 MB." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const instruction = `${PROMPTS[enhancement]} Target an effective ${scale}x upscale. Output a single image only.`;

    const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        modalities: ["image", "text"],
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: instruction },
              { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } },
            ],
          },
        ],
      }),
    });

    if (!upstream.ok) {
      const text = await upstream.text();
      const status = upstream.status === 429 ? 429 : upstream.status === 402 ? 402 : 502;
      const msg =
        status === 429
          ? "Rate limited. Please wait a moment and try again."
          : status === 402
          ? "AI credits exhausted. Add credits in Settings → Workspace → Usage."
          : `Upscale failed: ${text.slice(0, 240)}`;
      return new Response(JSON.stringify({ error: msg }), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await upstream.json();
    // Find an image in the OpenAI-compatible chat response
    const message = data?.choices?.[0]?.message;
    const images = message?.images;
    let outUrl: string | undefined;
    if (Array.isArray(images) && images[0]?.image_url?.url) {
      outUrl = images[0].image_url.url as string;
    } else if (Array.isArray(message?.content)) {
      for (const part of message.content) {
        if (part?.type === "image_url" && part?.image_url?.url) {
          outUrl = part.image_url.url;
          break;
        }
      }
    }

    if (!outUrl) {
      return new Response(
        JSON.stringify({ error: "Model did not return an image." }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ image: outUrl, scale, enhancement }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
