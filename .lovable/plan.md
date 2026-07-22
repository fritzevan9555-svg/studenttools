## Goal
Tie the humanizer's translation-chain length to the rewrite Strength setting.

## Change
In `supabase/functions/rewrite-text/index.ts`, update the humanizer pipeline so the pivot chain length depends on `strength`:

- **Light** → 7-hop chain
- **Balanced** → 14-hop chain
- **Strong** → 21-hop chain

## How
1. Define a master pool of ~21 diverse language codes (mixing scripts and families for maximum phrasing drift), e.g.:
   `zh-CN, tr, ja, fi, ar, de, vi, ko, sw, hi, el, he, th, hu, is, ms, pl, uk, fa, no, en`
2. Add a `chainForStrength(strength)` helper returning the first 7 / 14 / 21 codes.
3. Replace the current hard-coded 7-hop array in `humanizePipeline` with the strength-derived chain.
4. Keep the final LLM reconstruction pass and all other rewrite modes unchanged.
5. Redeploy the edge function.

No frontend changes — the Strength selector already sends `light | balanced | strong`.

## Notes
- More hops = slower + more Google Translate calls; acceptable per user request.
- Chain always ends by translating back toward English before the LLM reconstructs into the original language, to keep the final pass reliable.
