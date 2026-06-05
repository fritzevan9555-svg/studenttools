## Plan: Monetize StudentTools with Adsterra

Adsterra accepts the `lovable.app` subdomain and requires no manual approval, so we can ship without a custom domain or privacy policy upfront (a small footer disclosure will still be added for goodwill).

### 1. Sign-up (you do this, ~5 min)
You'll create a free Adsterra publisher account at adsterra.com, add `studenttools.lovable.app` as a website, and create three ad units:
- **Banner 300x250** (for the "after processing" card)
- **Popunder** (for the "before download" interstitial trigger — Adsterra's most reliable high-RPM format on tool sites)
- **Social Bar** (optional sticky bottom bar — easy passive revenue)

Each unit gives you a small JS snippet with a unique key. You'll paste those keys into the project (no secret storage needed — ad keys are public).

### 2. Code changes

**New file: `src/components/ads/AdsterraBanner.tsx`**
A reusable component that injects Adsterra's invoke script into a container div. Props: `adKey`, `width`, `height`. Cleans up on unmount.

**New file: `src/components/ads/AdsterraPopunder.tsx`**
Mounts the popunder script once globally (via a context/provider in `App.tsx`). Exposes a `triggerPopunder()` helper that the download buttons call right before initiating the file download. Adsterra popunders auto-fire on next user click, so we surface a small "Preparing download…" delay (1–2s) to let it execute, then trigger the actual download.

**New file: `src/components/ads/PostProcessAdCard.tsx`**
A glassmorphic card containing a 300x250 Adsterra banner + a small "Ads keep StudentTools free" label. Shown:
- Below the result/download button on each tool page after a successful process.

**New file: `src/hooks/useDownloadWithAd.ts`**
Wraps existing download triggers so every "Download" / "Download all" button:
1. Fires the popunder
2. Shows a brief toast ("Preparing your file…")
3. Executes the original download after ~800ms

### 3. Integration points
Wire `PostProcessAdCard` into the result/success state of:
- `src/pages/FileConverter.tsx` (after each conversion completes + on queue-complete)
- `src/pages/Index.tsx` (metadata stripper success)
- `src/pages/MediaCompressor.tsx`
- `src/pages/ImageUpscaler.tsx`
- `src/pages/BackgroundRemover.tsx`
- `src/pages/ParaphraserHumanizer.tsx`
- `src/pages/HandText.tsx`
- `src/pages/WritingErrorAdder.tsx`
- `src/pages/SimilarityChecker.tsx`
- All PDF tools in `src/components/pdf/tools/*` via a shared injection in `PDFToolLayout.tsx`'s `success` slot

Wrap download triggers with `useDownloadWithAd` in:
- `src/components/pdf/DownloadResultButton.tsx` (covers all PDF tools)
- `src/components/ResultCard.tsx` and `src/components/BatchList.tsx` (covers metadata stripper)
- `FileConverter.tsx`'s "Download" and "Download all" handlers
- `MediaCompressor`, `ImageUpscaler`, `BackgroundRemover` download buttons

### 4. Config & UX safety
- **`src/config/ads.ts`** — single file holding the three Adsterra keys + an `ADS_ENABLED` boolean, so you can kill-switch if needed.
- **Frequency cap**: popunder fires at most once per 30 seconds (sessionStorage timestamp) so a user converting 20 files doesn't get 20 popunders → AdBlock + bounce.
- **No ads on the Home/search page** — keeps first impression clean.
- **Tiny footer line**: "This site is supported by ads." added to `Home.tsx` footer.

### 5. What I need from you before building
Just the three Adsterra ad keys (banner, popunder, social bar). Once you have them, paste them in chat and I'll drop them into `src/config/ads.ts`.

### Realistic expectations
With Adsterra on a tools site, expect **~$1–4 per 1,000 page views**, heavily skewed by popunder fill. Earnings scale with traffic, not directly with conversions. If after a few weeks revenue feels low, the better long-term play is a "Pro" tier via Lovable Payments (remove ads + higher file limits) — I can add that later.
