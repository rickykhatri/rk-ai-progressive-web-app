import React, { useState } from "react";
import { ExternalLink, Sparkles, X } from "lucide-react";
import { useInAppBrowser } from "./InAppBrowserModal";

interface SponsoredAdBannerProps {
  placement?: "sidebar" | "composer" | "studio";
}

const SPONSORED_ADS = [
  {
    title: "Google Workspace Pro",
    tagline: "Collaborate in real-time across Docs, Sheets & Drive.",
    cta: "Learn More",
    url: "https://workspace.google.com",
    badge: "Sponsored",
  },
  {
    title: "GitHub Enterprise",
    tagline: "The complete developer platform to build, scale, and secure your software.",
    cta: "Explore Plans",
    url: "https://github.com/enterprise",
    badge: "Sponsored",
  },
  {
    title: "Cloud SQL for PostgreSQL",
    tagline: "Fully managed relational database service with scale-to-zero pricing.",
    cta: "Get Started Free",
    url: "https://cloud.google.com/sql",
    badge: "Sponsored",
  },
];

export const SponsoredAdBanner: React.FC<SponsoredAdBannerProps> = ({
  placement = "sidebar",
}) => {
  const { openLink } = useInAppBrowser();
  const [dismissed, setDismissed] = useState(false);
  const [adIndex] = useState(() => Math.floor(Math.random() * SPONSORED_ADS.length));

  if (dismissed) return null;

  const ad = SPONSORED_ADS[adIndex];

  if (placement === "composer") {
    return (
      <div className="mx-auto max-w-3xl px-3 sm:px-6 pt-1 pb-1">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised/60 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent-text shrink-0">
              {ad.badge}
            </span>
            <div className="min-w-0 truncate">
              <strong className="text-ink-strong font-medium">{ad.title}</strong>
              <span className="text-ink-muted ml-1.5 hidden sm:inline">· {ad.tagline}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={ad.url}
              onClick={(e) => {
                e.preventDefault();
                openLink(ad.url, ad.title);
              }}
              className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline cursor-pointer"
            >
              <span>{ad.cta}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Dismiss ad"
              className="p-0.5 text-ink-muted hover:text-ink-strong cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-3 space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent-text">
          {ad.badge}
        </span>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss ad"
          className="text-ink-muted hover:text-ink-strong cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div>
        <div className="font-semibold text-ink-strong flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-accent-text shrink-0" />
          <span className="truncate">{ad.title}</span>
        </div>
        <p className="mt-1 text-[11px] text-ink-muted leading-relaxed line-clamp-2">
          {ad.tagline}
        </p>
      </div>
      <a
        href={ad.url}
        onClick={(e) => {
          e.preventDefault();
          openLink(ad.url, ad.title);
        }}
        className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline cursor-pointer pt-0.5"
      >
        <span>{ad.cta}</span>
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
};
