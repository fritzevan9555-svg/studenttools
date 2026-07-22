# More language passes in the humanizer

Extend the pivot chain in `supabase/functions/rewrite-text/index.ts` → `humanizePipeline` so the text passes through more languages before being reconstructed. Each additional hop introduces more syntactic distortion, which the final LLM pass then smooths out.

## New pivot chain

Current: source → (LLM rewrite to Chinese) → Turkish → Japanese → (LLM reconstruct)

Proposed: source → (LLM rewrite to Chinese `zh-CN`) → Turkish `tr` → Japanese `ja` → Finnish `fi` → Arabic `ar` → German `de` → Vietnamese `vi` → back to source language `en` (as a normalization hop) → (LLM reconstruct to original language)

Languages chosen deliberately to span very different grammatical families (SOV, VSO, agglutinative, Semitic, tonal-adjacent) so each step actually reshuffles structure instead of round-tripping to near-identical output.

## How it will be built

- Replace the fixed 2-hop block with a `PIVOT_CHAIN: Array<[from, to]>` array and a loop that calls `googleTranslate` for each pair.
- Each hop is wrapped in `try/catch`; on failure the loop keeps the last successful text and continues (same graceful-degradation behavior as today).
- Keep the 1800-char chunking already in `googleTranslate` — no change needed.
- Keep the final LLM reconstruction prompt unchanged; it already receives the ORIGINAL + noisy pivoted version and rebuilds in the source language.
- No new secrets, no new dependencies, no client changes.

## Trade-offs

- Each extra hop adds ~300–800 ms of latency against the free Google Translate endpoint. 7 hops ≈ +3–5 s total; acceptable for the humanize mode which already runs an LLM twice.
- More hops = more meaning drift risk, but the final LLM pass is explicitly instructed to preserve facts/numbers/quotes from the ORIGINAL, so drift is corrected at the end.

## Files

- `supabase/functions/rewrite-text/index.ts` — expand `humanizePipeline` pivot chain only. No other files touched.
