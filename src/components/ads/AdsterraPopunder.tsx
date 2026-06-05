import { useEffect } from "react";
import { POPUNDER, POPUNDER_COOLDOWN_MS, hasPopunder } from "@/config/ads";

const STORAGE_KEY = "st_popunder_last";

/**
 * Mounts the Adsterra popunder script once globally.
 * Place near the root of the app (App.tsx).
 */
export const AdsterraPopunderMount = () => {
  useEffect(() => {
    if (!hasPopunder()) return;
    if (document.querySelector('script[data-adsterra-popunder="1"]')) return;

    const s = document.createElement("script");
    s.type = "text/javascript";
    s.src = POPUNDER.key.startsWith("//") || POPUNDER.key.startsWith("http")
      ? POPUNDER.key
      : `//${POPUNDER.key}`;
    s.async = true;
    s.dataset.adsterraPopunder = "1";
    document.body.appendChild(s);
  }, []);

  return null;
};

/**
 * Returns true if a popunder was "armed" (script will fire on next click).
 * Respects the cooldown so frequent downloads don't spam.
 */
export const triggerPopunder = (): boolean => {
  if (!hasPopunder()) return false;
  try {
    const last = Number(sessionStorage.getItem(STORAGE_KEY) || "0");
    if (Date.now() - last < POPUNDER_COOLDOWN_MS) return false;
    sessionStorage.setItem(STORAGE_KEY, String(Date.now()));

    // Lazy-load the popunder script only when a download is triggered, so
    // random clicks elsewhere on the site don't get hijacked.
    if (!document.querySelector('script[data-adsterra-popunder="1"]')) {
      const s = document.createElement("script");
      s.type = "text/javascript";
      s.src = POPUNDER.key.startsWith("//") || POPUNDER.key.startsWith("http")
        ? POPUNDER.key
        : `//${POPUNDER.key}`;
      s.async = true;
      s.dataset.adsterraPopunder = "1";
      document.body.appendChild(s);
    }
    return true;
  } catch {
    return false;
  }
};

