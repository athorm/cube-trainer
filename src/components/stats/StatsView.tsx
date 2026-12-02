"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Download, Search, ShieldCheck, Trash2 } from "lucide-react";
import { TrendChartSvg } from "@/components/stats/TrendChartSvg";
import { ActionButton, SurfaceCard } from "@/components/ui/primitives";
import {
  db,
  deleteSolve,
  exportBackupJson,
  updateSolvePenalty,
} from "@/lib/db";
import {
  computeRollingSeries,
  computeSessionStats,
  effectiveTimeMs,
  formatTimeMs,
} from "@/lib/stats";
import type { Penalty, Session, Solve } from "@/types/cube";

const EMPTY_SESSIONS: Session[] = [];
const EMPTY_SOLVES: Solve[] = [];

export function StatsView() {
  const [sessionFilter, setSessionFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sessions =
    useLiveQuery(() => db.sessions.orderBy("createdAt").toArray(), []) ??
    EMPTY_SESSIONS;

  const allSolves =
    useLiveQuery(() => db.solves.orderBy("createdAt").toArray(), []) ??
    EMPTY_SOLVES;

  const scopedSolves = useMemo(() => {
    if (sessionFilter === "all") return allSolves;
    return allSolves.filter((s) => s.sessionId === sessionFilter);
  }, [allSolves, sessionFilter]);

  const stats = useMemo(() => computeSessionStats(scopedSolves), [scopedSolves]);
  const series = useMemo(() => computeRollingSeries(scopedSolves), [scopedSolves]);

  const tableSolves = useMemo(() => {
    const q = search.trim().toLowerCase();
    const reversed = [...scopedSolves].reverse();
    if (!q) return reversed;
    return reversed.filter((s) => {
      const formatted = formatTimeMs(effectiveTimeMs(s), { penalty: s.penalty });
      return (
        s.scramble.toLowerCase().includes(q) ||
        formatted.toLowerCase().includes(q)
      );
    });
  }, [scopedSolves, search]);

  async function handleExport() {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cubelens-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function togglePenalty(solve: Solve, next: Penalty) {
    await updateSolvePenalty(solve.id, solve.penalty === next ? "none" : next);
  }

  return (
    <div className="p-8 max-w-[1280px] mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-semibold text-zinc-100">Stats</h1>

        <div className="flex items-center gap-2.5">
          <label htmlFor="stats-session-filter" className="sr-only">
            Filter by session
          </label>
          <select
            id="stats-session-filter"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="h-9 rounded-lg bg-zinc-900/90 border border-white/10 px-3 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
          >
            <option value="all">All sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <ActionButton size="sm" onClick={() => void handleExport()}>
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </ActionButton>
        </div>
      </div>

      {/* Primary KPIs — Best Single leads visually, supporting averages follow */}
      <SurfaceCard className="p-5 grid grid-cols-2 md:grid-cols-6 gap-4 items-end">
        <div className="col-span-2 md:col-span-2 space-y-1">
          <div className="text-xs text-zinc-400">Best single</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-emerald-400">
            {formatTimeMs(stats.bestSingle)}
          </div>
          <div className="font-mono text-xs text-zinc-500 tabular-nums">
            {stats.count} solves · Mean {formatTimeMs(stats.mean)}
          </div>
        </div>

        <div>
          <div className="text-xs text-zinc-500">Best ao5</div>
          <div className="mt-1 font-mono text-lg font-medium tabular-nums text-zinc-100">
            {formatTimeMs(stats.bestAo5)}
          </div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">Best ao12</div>
          <div className="mt-1 font-mono text-lg font-medium tabular-nums text-zinc-100">
            {formatTimeMs(stats.bestAo12)}
          </div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">Best ao100</div>
          <div className="mt-1 font-mono text-lg font-medium tabular-nums text-zinc-100">
            {formatTimeMs(stats.bestAo100)}
          </div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">Best mo3</div>
          <div className="mt-1 font-mono text-lg font-medium tabular-nums text-zinc-100">
            {formatTimeMs(stats.bestMo3)}
          </div>
        </div>
      </SurfaceCard>

      {/* Rolling trend chart */}
      <SurfaceCard className="p-5 space-y-2">
        <h2 className="text-xs font-medium text-zinc-300">Solve times</h2>
        <TrendChartSvg points={series} />
      </SurfaceCard>

      {/* Solve history table */}
      <SurfaceCard className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/[0.07]">
          <h2 className="text-xs font-medium text-zinc-300">History</h2>
          <div className="relative w-64">
            <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Filter solve history"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by time or scramble"
              className="h-8 w-full rounded-lg bg-zinc-900 border border-white/10 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
            />
          </div>
        </div>

        {tableSolves.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            No solves recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#121216] sticky top-0 border-b border-white/[0.07] text-zinc-500">
                <tr>
                  <th className="py-2.5 px-4 text-left font-normal">Time</th>
                  <th className="py-2.5 px-4 text-left font-normal">Date</th>
                  <th className="py-2.5 px-4 text-left font-normal">Scramble</th>
                  <th className="py-2.5 px-4 text-right font-normal">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {tableSolves.map((s) => (
                  <tr key={s.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-mono font-medium tabular-nums text-zinc-100 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{formatTimeMs(effectiveTimeMs(s), { penalty: s.penalty })}</span>
                        {s.verified && (
                          <ShieldCheck
                            className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                            aria-label="Verified scramble"
                          />
                        )}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">
                      {new Date(s.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-400 max-w-md truncate">
                      {s.scramble}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <ActionButton
                          size="sm"
                          variant={s.penalty === "+2" ? "primary" : "ghost"}
                          onClick={() => void togglePenalty(s, "+2")}
                        >
                          +2
                        </ActionButton>
                        <ActionButton
                          size="sm"
                          variant={s.penalty === "DNF" ? "danger" : "ghost"}
                          onClick={() => void togglePenalty(s, "DNF")}
                        >
                          DNF
                        </ActionButton>
                        <ActionButton
                          size="sm"
                          variant="ghost"
                          aria-label="Copy scramble"
                          onClick={() => {
                            void navigator.clipboard?.writeText(s.scramble);
                            setCopiedId(s.id);
                            setTimeout(() => setCopiedId(null), 1200);
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedId === s.id && <span>Copied</span>}
                        </ActionButton>
                        <ActionButton
                          size="sm"
                          variant="ghost"
                          aria-label="Delete solve"
                          onClick={() => void deleteSolve(s.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </ActionButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
