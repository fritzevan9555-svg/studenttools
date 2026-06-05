import { useCallback } from "react";

/**
 * Simple wrapper that immediately invokes the download action.
 * (Previously handled ad-triggering logic; now ads are disabled.)
 */
export const useDownloadWithAd = () => {
  return useCallback((doDownload: () => void) => {
    doDownload();
  }, []);
};
