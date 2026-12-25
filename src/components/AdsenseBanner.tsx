import React, { useEffect, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";

interface AdsenseBannerProps {
  placement?: "sidebar" | "composer";
  slot?: string;
}

export const AdsenseBanner: React.FC<AdsenseBannerProps> = ({
  placement = "sidebar",
  slot = "auto",
}) => {
  const [dismissed, setDismissed] = useState(false);
  const adRef = useRef<HTMLModElement | null>(null);

  useEffect(() => {
    if (dismissed) return;
    try {
      // @ts-expect-error adsbygoogle global
      ((window.adsbygoogle = window.adsbygoogle || []).push({}) );
    } catch {
      // ignore adblocker / load error
    }
  }, [dismissed]);

  if (dismissed) return null;

  if (placement === "composer") {
    return (
      <div className="mx-auto max-w-3xl px-3 sm:px-6 pt-1 pb-1">
        <div className="relative rounded-xl border border-line bg-surface-raised/40 px-3 py-1.5 overflow-hidden min-h-[50px] flex items-center justify-center">
          <div className="absolute top-1 left-2 text-[9px] uppercase tracking-wider text-ink-muted select-none">
            Sponsored Ad
          </div>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss ad"
            className="absolute top-1 right-2 p-0.5 text-ink-muted hover:text-ink-strong cursor-pointer z-10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <div className="w-full pt-3">
            <ins
              ref={adRef}
              className="adsbygoogle"
              style={{ display: "block", textAlign: "center" }}
              data-ad-client="ca-pub-8095019692187403"
              data-ad-slot={slot}
              data-ad-format="auto"
              data-full-width-responsive="true"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative rounded-xl border border-line bg-surface p-3 space-y-1.5 overflow-hidden">
      <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-ink-muted">
        <span className="flex items-center gap-1 font-semibold text-accent-text">
          <Sparkles className="w-3 h-3" />
          Sponsored Ad
        </span>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss ad"
          className="p-0.5 text-ink-muted hover:text-ink-strong cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="w-full min-h-[90px] flex items-center justify-center">
        <ins
          ref={adRef}
          className="adsbygoogle"
          style={{ display: "block", width: "100%", textAlign: "center" }}
          data-ad-client="ca-pub-8095019692187403"
          data-ad-slot={slot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </div>
  );
};
