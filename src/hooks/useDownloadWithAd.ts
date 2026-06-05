import { useCallback } from "react";
import { triggerPopunder } from "@/components/ads/AdsterraPopunder";
import { DOWNLOAD_AD_DELAY_MS, hasPopunder } from "@/config/ads";

/**
 * Wraps a download action so that a popunder is "armed" first, then the
 * actual download fires after a short delay. The delay lets the popunder
 * script intercept the click event before the browser starts the download.
 *
 * Usage:
 *   const downloadWithAd = useDownloadWithAd();
 *   <Button onClick={() => downloadWithAd(() => downloadBlob(blob, name))}>
 */
export const useDownloadWithAd = () => {
  return useCallback((doDownload: () => void) => {
    if (hasPopunder()) {
      triggerPopunder();
      window.setTimeout(doDownload, DOWNLOAD_AD_DELAY_MS);
    } else {
      doDownload();
    }
  }, []);
};
