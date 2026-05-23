## Goal

Remove the AI Checker entirely and ship a new "Similarity Checker" that follows the same approach as the referenced GitHub repo (`cu-sanjay/Free-Turnitin-Plagiarism-Checker`): split text into sentences, web-search each sentence, fetch the candidate pages, and compute similarity using cosine + n-gram overlap.

Since the sandbox can't run Python/Selenium and Google scraping is unreliable, we'll use the **Firecrawl connector** (search + scrape) inside a Supabase edge function — same idea, production-grade.

## Remove

- `src/pages/AIChecker.tsx`
- `src/lib/aiDetection.ts`
- `src/lib/aiReportPdf.ts`
- Route `/ai-checker` in `src/App.tsx`
- Home card linking to AI Checker in `src/pages/Home.tsx`

(`extractFileText.ts` stays — reused by the new feature.)

## Build

### Backend — `supabase/functions/similarity-check/index.ts`

Input: `{ text: string }` (≥100 chars, validated with Zod).

Pipeline (mirrors the repo):
1. Sentence-split with a regex tuned for `. ! ?` and abbreviations; filter sentences shorter than ~6 words.
2. Cap to ~40 sentences per request to control credits/latency.
3. For each sentence, call Firecrawl `/v2/search` with the sentence as the query (limit 5, exclude obvious noise domains).
4. For the top 3 results per sentence, call Firecrawl `/v2/scrape` (`formats: ['markdown']`, `onlyMainContent: true`). Run scrapes in parallel with a small concurrency limit.
5. Similarity scoring in Deno:
   - Normalize (lowercase, strip punctuation, collapse whitespace).
   - **Cosine similarity** on TF vectors of the sentence vs sliding windows of the source text (window ≈ sentence length × 1.5).
   - **N-gram overlap** (trigrams) Jaccard between the sentence and the best matching window.
   - Combined score: `0.6 * cosine + 0.4 * ngram`, clamped 0–1.
6. Flag a sentence if combined ≥ 0.55 (configurable constant); record top match URL + title + per-source score.
7. Aggregate:
   - `overallSimilarity` = mean of per-sentence top scores.
   - `plagiarismPercent` = flagged / checked.
   - `checkedSentences`, `flaggedSentences`.
   - `sentences[]`: `{ text, status: 'clean'|'flagged'|'review', topScore, sources: [{ url, title, score }] }`.

Secrets: uses `FIRECRAWL_API_KEY` (already configured) and `LOVABLE_API_KEY`. Standard CORS headers. Reasonable timeouts and per-sentence try/catch so one failure doesn't kill the run.

### Frontend — `src/pages/SimilarityChecker.tsx`

- Header + back-to-home, matching `AIChecker` styling (glass cards, serif h1, luxury button).
- Left card: textarea (live word/char count, min 100 chars), Upload (.txt/.doc/.docx/.pdf via existing `extractFileText`), Sample text, Clear, "Check Similarity" button (disabled <100 chars or while loading).
- Right card: results summary dial
  - Overall similarity %
  - Plagiarism %
  - Checked vs flagged sentence counts
- Below: sentence-by-sentence list with status pill (clean/review/flagged), score, and expandable source list (title + domain + match %, opens in new tab).
- States: idle (illustration + tip), loading (spinner + progress copy "Searching the web for matches…"), error (toast + inline retry), empty-but-no-matches (friendly message).
- Disclaimer banner: "Unofficial web-source similarity checker. Not affiliated with or endorsed by Turnitin. Results are indicative, not a certified report."

### Wiring

- New route `/similarity-checker` in `src/App.tsx`.
- Replace AI Checker card on `Home.tsx` with Similarity Checker card (same visual slot, updated icon/copy).

## Technical notes

```text
text ──split──▶ sentences[]
                │ for each (parallel, capped)
                ▼
        firecrawl/search ─▶ top URLs
                │
                ▼
        firecrawl/scrape (markdown)
                │
                ▼
        cosine + trigram Jaccard
                │
                ▼
        per-sentence top match + score
                │
                ▼
        aggregate → JSON response
```

- Firecrawl credit guard: hard cap sentences (40) and sources per sentence (3) → max ~120 scrape calls per check; surface a notice when truncation happens.
- All similarity math is pure TS — no extra deps.
- If `FIRECRAWL_API_KEY` is missing, function returns a clear 503 the UI surfaces as "Web search isn't configured yet."

## Out of scope

- PDF export of the report (can add later if you want).
- Persisting checks to a database.
- Per-user auth/rate-limiting (single-user prototype).