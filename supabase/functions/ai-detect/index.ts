import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = Deno.env.get("AI_CHECKER_API_URL");
  const key = Deno.env.get("AI_CHECKER_API_KEY");

  if (!url || !key) {
    return new Response(
      JSON.stringify({ error: "AI detection is not configured (missing API URL or key)." }),
      { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const { text } = await req.json();
    if (typeof text !== "string" || text.trim().length < 50) {
      return new Response(
        JSON.stringify({ error: "Please provide at least 50 characters of text." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (text.length > 50_000) {
      return new Response(
        JSON.stringify({ error: "Text is too long. Please keep it under 50,000 characters." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const upstream = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": key,
      },
      body: JSON.stringify({ text }),
    });

    const raw = await upstream.text();
    let data: any = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = { raw }; }

    if (!upstream.ok) {
      return new Response(
        JSON.stringify({ error: `AI detection API error (${upstream.status}).`, details: data }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Normalize across possible shapes
    const rawScore =
      typeof data.score === "number" ? data.score :
      typeof data.ai_score === "number" ? data.ai_score :
      typeof data.probability === "number" ? data.probability :
      typeof data.ai_probability === "number" ? data.ai_probability :
      typeof data?.result?.score === "number" ? data.result.score :
      null;

    const normalized = rawScore === null ? null : (rawScore > 1 ? rawScore / 100 : rawScore);
    const percent = normalized === null ? null : Math.round(Math.max(0, Math.min(1, normalized)) * 100);

    const isAi =
      typeof data.is_ai_generated === "boolean" ? data.is_ai_generated :
      typeof data.isAiGenerated === "boolean" ? data.isAiGenerated :
      percent !== null ? percent >= 70 : null;

    const analysis = Array.isArray(data.analysis) ? data.analysis :
                     Array.isArray(data.details) ? data.details : [];

    return new Response(
      JSON.stringify({ percent, isAi, analysis, raw: data }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
