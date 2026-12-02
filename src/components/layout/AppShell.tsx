"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Box,
  Camera,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Target,
  Timer,
} from "lucide-react";
import { APP_NAME, NAV_ROUTES, type NavRoute } from "@/lib/config";
import { useSettingsStore } from "@/store/settings";

function NavIcon({ icon }: { icon: NavRoute["icon"] }) {
  const cls = "h-4 w-4 shrink-0";
  switch (icon) {
    case "timer":
      return <Timer className={cls} />;
    case "camera":
      return <Camera className={cls} />;
    case "target":
      return <Target className={cls} />;
    case "book":
      return <BookOpen className={cls} />;
    case "chart":
      return <BarChart3 className={cls} />;
    case "settings":
      return <Settings className={cls} />;
  }
}

const MOBILE_LABELS: Record<NavRoute["href"], string> = {
  "/": "Timer",
  "/scanner": "Scanner",
  "/trainer": "Trainer",
  "/library": "Library",
  "/stats": "Stats",
  "/settings": "Settings",
};

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { sidebarCollapsed, setSidebarCollapsed } = useSettingsStore();

  // Keyboard shortcut: `[` toggles sidebar when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      const cur = useSettingsStore.getState().sidebarCollapsed;
      setSidebarCollapsed(!cur);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSidebarCollapsed]);

  return (
    <div className="flex min-h-screen bg-[#09090b] text-zinc-100">
      <aside
        aria-label="Primary navigation"
        aria-hidden={sidebarCollapsed}
        className={`hidden md:block shrink-0 overflow-hidden bg-[#0c0c0f] transition-[width,border-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          sidebarCollapsed
            ? "w-0 border-r border-transparent"
            : "w-[220px] border-r border-white/[0.08]"
        }`}
      >
        <div
          className={`w-[220px] h-full min-h-screen flex flex-col justify-between p-4 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
            sidebarCollapsed
              ? "-translate-x-4 opacity-0 pointer-events-none"
              : "translate-x-0 opacity-100"
          }`}
        >
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-1">
              <Link
                href="/"
                tabIndex={sidebarCollapsed ? -1 : 0}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] transition-colors"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800/90 border border-white/15 shadow-inner">
                  <Box className="h-4 w-4 text-zinc-100" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-zinc-100">
                  {APP_NAME}
                </span>
              </Link>

              <button
                type="button"
                tabIndex={sidebarCollapsed ? -1 : 0}
                aria-label="Collapse sidebar"
                title="Collapse sidebar ([)"
                onClick={(e) => {
                  setSidebarCollapsed(true);
                  e.currentTarget.blur();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] active:scale-95 transition-[background-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <nav className="space-y-1">
              {NAV_ROUTES.map((route) => {
                const active =
                  route.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(route.href);
                return (
                  <Link
                    key={route.href}
                    href={route.href}
                    tabIndex={sidebarCollapsed ? -1 : 0}
                    aria-current={active ? "page" : undefined}
                    className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-[background-color,color,border-color,transform] duration-150 ${
                      active
                        ? "bg-white/[0.08] text-zinc-100 font-medium border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] border border-transparent"
                    }`}
                  >
                    <span className="transition-transform duration-150 group-hover:scale-105">
                      <NavIcon icon={route.icon} />
                    </span>
                    <span>{route.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="px-2.5 pt-4 border-t border-white/[0.07] flex items-center justify-between text-xs text-zinc-500">
            <span>3×3 CFOP · Local</span>
            <kbd className="rounded bg-white/[0.05] border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              [
            </kbd>
          </div>
        </div>
      </aside>

      {/* Floating reopen button when desktop sidebar is collapsed to full screen */}
      <button
        type="button"
        aria-label="Expand sidebar"
        title="Show sidebar ([)"
        tabIndex={sidebarCollapsed ? 0 : -1}
        onClick={(e) => {
          setSidebarCollapsed(false);
          e.currentTarget.blur();
        }}
        className={`hidden md:flex fixed top-4 left-4 z-40 h-8 w-8 items-center justify-center rounded-lg bg-[#121216]/90 border border-white/12 text-zinc-300 shadow-[0_6px_20px_rgba(0,0,0,0.45)] hover:bg-zinc-800 hover:text-zinc-100 hover:border-white/20 active:scale-95 transition-[opacity,transform,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${
          sidebarCollapsed
            ? "opacity-100 translate-x-0 pointer-events-auto"
            : "opacity-0 -translate-x-2 pointer-events-none"
        }`}
      >
        <PanelLeftOpen className="h-4 w-4" />
      </button>

      <main className="flex-1 min-w-0 pb-20 md:pb-0">{children}</main>

      {/* Mobile bottom tab navigation (< md) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#0c0c0f]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6">
          {NAV_ROUTES.map((route) => {
            const active =
              route.href === "/"
                ? pathname === "/"
                : pathname.startsWith(route.href);
            return (
              <Link
                key={route.href}
                href={route.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[56px] px-1 py-2 text-[10px] font-medium transition-colors ${
                  active
                    ? "text-zinc-100"
                    : "text-zinc-500 active:text-zinc-200"
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                    active ? "bg-white/[0.1] text-zinc-100" : "bg-transparent"
                  }`}
                >
                  <NavIcon icon={route.icon} />
                </span>
                <span className="truncate">{MOBILE_LABELS[route.href] ?? route.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
