import React, { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showManualModal, setShowManualModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowManualModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={`flex items-center justify-center gap-2 rounded-xl bg-accent font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? "min-h-[40px] px-3 py-1.5 text-xs" : "w-full min-h-[44px] px-4 py-2 text-sm"
        }`}
      >
        {isIOS && !isInstallable ? (
          <Share className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>Install Rk Ai</span>
      </button>

      {showManualModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <h3
                id="manual-install-title"
                className="text-lg font-semibold text-ink-strong"
              >
                {isIOS ? "Install Rk Ai on iPhone or iPad" : "Install Rk Ai App"}
              </h3>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                aria-label="Close guide"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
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
            ) : (
              <>
                <p className="mt-3 text-sm text-ink leading-relaxed">
                  To install Rk Ai as a standalone app on your device:
                </p>
                <ul className="mt-2.5 space-y-2 text-sm text-ink list-disc list-inside">
                  <li>
                    <strong className="text-ink-strong">Desktop (Chrome / Edge / Brave):</strong> Click the{" "}
                    <strong className="text-ink-strong">Install</strong> icon in the address bar or open the browser menu and select{" "}
                    <strong className="text-ink-strong">Install Rk Ai</strong>.
                  </li>
                  <li>
                    <strong className="text-ink-strong">Android (Chrome / Edge):</strong> Open the browser menu (⋮) and tap{" "}
                    <strong className="text-ink-strong">Add to Home screen</strong> or{" "}
                    <strong className="text-ink-strong">Install app</strong>.
                  </li>
                  <li>
                    <strong className="text-ink-strong">iOS / iPadOS (Safari):</strong> Tap{" "}
                    <strong className="text-ink-strong">Share</strong> and choose{" "}
                    <strong className="text-ink-strong">Add to Home Screen</strong>.
                  </li>
                </ul>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-accent py-2.5 text-sm font-medium text-white hover:bg-accent-hover transition cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
