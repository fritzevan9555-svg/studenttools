## Goal
Stop the "Requested texture size > WebGL maximum" error from ever reaching the user, and when the requested combo is genuinely impossible, explain it clearly instead of failing.

## Changes (all in `src/pages/ImageUpscaler.tsx`)

### 1. Tighten the pre-resize guard
- Drop the safety multiplier from `0.9` → `0.75`. UpscalerJS allocates the full output texture *plus* per-patch padding buffers, so 10% headroom isn't enough on GPUs that report exactly 16384.
- Cache the detected `MAX_TEXTURE_SIZE` once on mount instead of recomputing per run, and expose it in the UI.
- Round the resized dimensions *down* to the nearest multiple of `patchSize` (64) so UpscalerJS's tiling never overshoots.

### 2. Disable impossible model options in the dropdown
- For the loaded image, compute `maxAllowedScale = floor((MAX_TEXTURE * 0.75) / max(naturalWidth, naturalHeight))`.
- Mark any model whose `scale > maxAllowedScale` as disabled in the `<Select>` with a "would need downscale" hint, so the user sees up-front why 8× is greyed out on a 4K photo.

### 3. Pre-flight warning banner
- When the picked combo will trigger a source resize, show a small inline notice above the Enhance button: *"Source will be resized to 1843×1843 before 8× upscaling to fit your GPU (16384 px max)."* So the user understands why the output dimensions don't match `originalSize × scale`.

### 4. Friendlier error panel for texture errors
- Detect `WebGL maximum` / `Invalid array length` / `texture size` in the catch block and render a dedicated panel that explains:
  - the hardware limit reported by their GPU,
  - the scale that *would* fit (`maxAllowedScale`),
  - a one-click "Try at Nx" button that swaps the model selection.

### 5. Cache-bust UpscalerJS chunks
- Bump the page's `document.title` import path is not needed, but force a fresh model fetch by adding `?v=2` to the dynamic-import keys (only if step 1 alone doesn't reproduce-fix it after a hard refresh).

## Not changing
- The on-device UpscalerJS + TF.js architecture stays.
- Model list, before/after slider, download flow, and SEO meta stay as-is.
- No edge-function / network changes.

## Verification
- Load a ~3000×3000 image, pick ESRGAN Thick 8× → expect the "source will be resized" banner, then a successful 14000×14000-ish result with no WebGL error.
- Confirm 8× becomes disabled in the dropdown for a 5000×5000 image.
- Trigger the catch-block panel by temporarily forcing a too-large request and confirm the "Try at 2×" shortcut works.
