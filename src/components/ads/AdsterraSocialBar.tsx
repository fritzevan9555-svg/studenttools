import { useEffect } from "react";
import { SOCIAL_BAR, hasSocialBar } from "@/config/ads";

/**
 * Mounts the Adsterra Social Bar (sticky bottom bar) once globally.
 */
export const AdsterraSocialBar = () => {
  useEffect(() => {
    if (!hasSocialBar()) return;
    if (document.querySelector('script[data-adsterra-social="1"]')) return;

    const s = document.createElement("script");
    s.type = "text/javascript";
    s.src = SOCIAL_BAR.key.startsWith("//") || SOCIAL_BAR.key.startsWith("http")
      ? SOCIAL_BAR.key
      : `//${SOCIAL_BAR.key}`;
    s.async = true;
    s.dataset.adsterraSocial = "1";
    document.body.appendChild(s);
  }, []);

  return null;
};
