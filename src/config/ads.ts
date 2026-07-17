/**
 * Adsterra ad configuration.
 *
 * Set ADS_ENABLED = false to kill all ads instantly.
 */

export const ADS_ENABLED = false;

/** Delay before starting the actual download (ms). */
export const DOWNLOAD_AD_DELAY_MS = 0;

/**
 * Adsterra "Banner" ad unit (display banner).
 */
export const BANNER_300x250 = {
  key: "6f5eb7412736d6c4bb2bb5d4795fa79b",
  width: 300,
  height: 250,
  format: "iframe" as const,
};

/**
 * Adsterra "Social Bar" — sticky bar at bottom of viewport.
 */
export const SOCIAL_BAR = {
  key: "//pl29649593.effectivecpmnetwork.com/c2/b4/c7/c2b4c73dfdb8997faddc9e883c036b2a.js",
};

export const hasBanner = () => ADS_ENABLED && BANNER_300x250.key.length > 0;
export const hasSocialBar = () => ADS_ENABLED && SOCIAL_BAR.key.length > 0;
