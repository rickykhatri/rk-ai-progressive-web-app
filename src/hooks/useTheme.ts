import { useEffect, useState } from "react";
import type { ThemePreference } from "../types/chat";

const VALID_THEMES: ThemePreference[] = [
  "dark",
  "light",
  "obsidian",
  "sepia",
  "nord",
  "amethyst",
  "cyber",
  "emerald",
  "sunset",
];

const THEME_META_COLORS: Record<ThemePreference, string> = {
  dark: "#0B0F19",
  light: "#F8FAFC",
  obsidian: "#000000",
  sepia: "#FBF0D9",
  nord: "#2E3440",
  amethyst: "#120E1C",
  cyber: "#050A14",
  emerald: "#05130E",
  sunset: "#160B10",
};

export function useTheme(preference: ThemePreference) {
  const safeTheme: ThemePreference = VALID_THEMES.includes(preference) ? preference : "light";
  const [resolvedTheme, setResolvedTheme] = useState<ThemePreference>(safeTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove(
      "dark",
      "light",
      "obsidian",
      "sepia",
      "nord",
      "amethyst",
      "cyber",
      "emerald",
      "sunset"
    );
    root.classList.add(safeTheme);

    // Keep .dark active for dark-based themes so Tailwind dark:* fallbacks never flip to light mode
    if (safeTheme !== "light" && safeTheme !== "sepia") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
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
