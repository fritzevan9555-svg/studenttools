/**
 * Adsterra ad configuration.
 *
 * HOW TO SET UP:
 * 1. Sign up at https://adsterra.com (free, no approval needed)
 * 2. Add `studenttools.lovable.app` (or your custom domain) as a website
 * 3. Create 3 ad units and paste their keys below:
 *      - Banner 300x250  → BANNER_300x250.key
 *      - Popunder        → POPUNDER.key
 *      - Social Bar      → SOCIAL_BAR.key
 *
 * Keys are PUBLIC (they're embedded in the page JS), no secret storage needed.
 *
 * Set ADS_ENABLED = false to kill all ads instantly.
 */

export const ADS_ENABLED = true;

/** Cooldown between popunder triggers (ms). Prevents spamming users. */
export const POPUNDER_COOLDOWN_MS = 30_000;

/** Delay between firing popunder and starting the actual download (ms). */
export const DOWNLOAD_AD_DELAY_MS = 800;

/**
 * Adsterra "Banner" ad unit (display banner).
 * After creating a Banner 300x250 unit, Adsterra gives you a key like "a1b2c3d4e5f6...".
 */
export const BANNER_300x250 = {
  key: "6f5eb7412736d6c4bb2bb5d4795fa79b", // Adsterra banner 300x250 key
  width: 300,
  height: 250,
  format: "iframe" as const,
};

/**
 * Adsterra "Popunder" ad unit.
 * Triggers a new background tab on the next user click after the script loads.
 * Paste the full src URL from the snippet Adsterra gives you (looks like
 *   "//pl12345678.profitableratecpm.com/abcdef.../invoke.js" or similar).
 */
export const POPUNDER = {
  key: "//pl29649591.effectivecpmnetwork.com/f3/5a/1b/f35a1b8540c6cb514b54d99300842111.js",
};

/**
 * Adsterra "Social Bar" — sticky bar at bottom of viewport.
 * Same format as POPUNDER: paste the full script URL.
 * Leave blank to disable.
 */
export const SOCIAL_BAR = {
  key: "//pl29649593.effectivecpmnetwork.com/c2/b4/c7/c2b4c73dfdb8997faddc9e883c036b2a.js",
};

export const hasBanner = () => ADS_ENABLED && BANNER_300x250.key.length > 0;
export const hasPopunder = () => ADS_ENABLED && POPUNDER.key.length > 0;
export const hasSocialBar = () => ADS_ENABLED && SOCIAL_BAR.key.length > 0;
