"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Box,
  Camera,
  Settings,
  Target,
  Timer,
} from "lucide-react";
import type { ReactNode } from "react";
import { APP_NAME, NAV_ROUTES, type NavRoute } from "@/lib/config";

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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen bg-[#09090b] text-zinc-100">
      <aside
        aria-label="Primary navigation"
        className="w-[220px] shrink-0 border-r border-white/[0.08] bg-[#0c0c0f] flex flex-col justify-between p-4"
      >
        <div className="space-y-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-white/[0.04] transition-colors"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800/90 border border-white/15 shadow-inner">
              <Box className="h-4 w-4 text-zinc-100" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-zinc-100">
              {APP_NAME}
            </span>
          </Link>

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
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                    active
                      ? "bg-white/[0.08] text-zinc-100 font-medium border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] border border-transparent"
                  }`}
                >
                  <NavIcon icon={route.icon} />
                  <span>{route.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="px-2.5 pt-4 border-t border-white/[0.07] text-xs text-zinc-500">
          3×3 CFOP · Local
        </div>
      </aside>

      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
