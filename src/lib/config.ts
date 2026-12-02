export const APP_NAME = "CubeLens";

export interface NavRoute {
  href: "/" | "/scanner" | "/trainer" | "/library" | "/stats" | "/settings";
  label: string;
  icon: "timer" | "camera" | "target" | "book" | "chart" | "settings";
}

export const NAV_ROUTES: readonly NavRoute[] = [
  { href: "/", label: "Timer", icon: "timer" },
  { href: "/scanner", label: "Alg Scanner", icon: "camera" },
  { href: "/trainer", label: "Trainer", icon: "target" },
  { href: "/library", label: "Alg Library", icon: "book" },
  { href: "/stats", label: "Stats", icon: "chart" },
  { href: "/settings", label: "Settings", icon: "settings" },
] as const;
