import { useEffect, useRef } from "react";
import { BANNER_300x250, hasBanner } from "@/config/ads";

/**
 * Renders an Adsterra display banner (default 300x250).
 * Injects the Adsterra invoke script scoped to a unique container.
 */
export const AdsterraBanner = ({
  className,
}: {
  className?: string;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!hasBanner() || !containerRef.current || mountedRef.current) return;
    mountedRef.current = true;

    const { key, width, height } = BANNER_300x250;

    // Adsterra requires a global atOptions object set BEFORE the invoke script loads.
    const optsScript = document.createElement("script");
    optsScript.type = "text/javascript";
    optsScript.text = `atOptions = { 'key' : '${key}', 'format' : 'iframe', 'height' : ${height}, 'width' : ${width}, 'params' : {} };`;

    const invokeScript = document.createElement("script");
    invokeScript.type = "text/javascript";
    invokeScript.src = `//www.highperformanceformat.com/${key}/invoke.js`;
    invokeScript.async = true;

    containerRef.current.appendChild(optsScript);
    containerRef.current.appendChild(invokeScript);
  }, []);

  if (!hasBanner()) return null;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        width: BANNER_300x250.width,
        minHeight: BANNER_300x250.height,
        margin: "0 auto",
      }}
      aria-label="Advertisement"
    />
  );
};
