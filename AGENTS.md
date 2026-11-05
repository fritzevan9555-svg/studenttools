# Project rules

- Keep the shared deterministic Turnitout humanizer under `supabase/functions/rewrite-text/` and import it in the browser; one rules module keeps client and endpoint results consistent.
- Humanize uses only Turnitout's published English phrase rules, without AI calls or translation pivots; ordinary rewrite modes retain their existing providers.
- Serve `/sw.js` as a one-shot cache-clearing, self-unregistering worker so old app caches cannot survive worker updates.