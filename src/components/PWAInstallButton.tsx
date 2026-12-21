import React, { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-xl bg-accent font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? "min-h-[40px] px-3 py-1.5 text-xs" : "w-full min-h-[44px] px-4 py-2 text-sm"
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install Rk Ai</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border border-line bg-surface font-medium text-ink-strong hover:bg-surface-hover transition whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? "min-h-[40px] px-3 py-1.5 text-xs" : "w-full min-h-[44px] px-4 py-2 text-sm"
          }`}
        >
          <Share className="w-4 h-4 shrink-0 text-accent-text" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <h3
                  id="ios-install-title"
                  className="text-lg font-semibold text-ink-strong"
                >
                  Install Rk Ai on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-ink">
                <li>
                  1. Tap the <strong className="text-ink-strong">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  2. Scroll down and select{" "}
                  <strong className="text-ink-strong">Add to Home Screen</strong>.
                </li>
                <li>
                  3. Tap <strong className="text-ink-strong">Add</strong> to launch Rk Ai like a native app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-accent py-2.5 text-sm font-medium text-white hover:bg-accent-hover transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
