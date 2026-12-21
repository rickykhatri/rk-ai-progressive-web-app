import { useEffect, useState } from "react";
import type { ThemePreference } from "../types/chat";

const VALID_THEMES: ThemePreference[] = ["dark", "light", "cyber", "emerald", "sunset"];

const THEME_META_COLORS: Record<ThemePreference, string> = {
  dark: "#0B0F19",
  light: "#F8FAFC",
  cyber: "#050A14",
  emerald: "#05130E",
  sunset: "#160B10",
};

export function useTheme(preference: ThemePreference) {
  const safeTheme: ThemePreference = VALID_THEMES.includes(preference) ? preference : "dark";
  const [resolvedTheme, setResolvedTheme] = useState<ThemePreference>(safeTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light", "cyber", "emerald", "sunset");
    root.classList.add(safeTheme);

    // Keep .dark active for dark-based themes so Tailwind dark:* fallbacks never flip to light mode
    if (safeTheme !== "light" && safeTheme !== "dark") {
      root.classList.add("dark");
    }

    root.setAttribute("data-theme", safeTheme);

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", THEME_META_COLORS[safeTheme]);
    }

    setResolvedTheme(safeTheme);
  }, [safeTheme]);

  return resolvedTheme;
}
