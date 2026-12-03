"use client";

import { useState } from "react";
import { Copy, ShieldCheck, Trash2, X } from "lucide-react";
import { ActionButton, StatusBadge, SurfaceCard } from "@/components/ui/primitives";
import { deleteSolve, updateSolvePenalty } from "@/lib/db";
import { effectiveTimeMs, formatTimeMs } from "@/lib/stats";
import type { Penalty, Solve } from "@/types/cube";

interface SolveListProps {
  solves: Solve[];
  className?: string;
}

export function SolveList({ solves, className = "" }: SolveListProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedSolve = solves.find((s) => s.id === selectedId) ?? null;
  const newestFirst = [...solves].reverse();

  async function setPenalty(solve: Solve, next: Penalty) {
    const target: Penalty = solve.penalty === next ? "none" : next;
    await updateSolvePenalty(solve.id, target);
  }

  async function handleDelete(id: string) {
    await deleteSolve(id);
    if (selectedId === id) setSelectedId(null);
  }

  return (
    <SurfaceCard className={`flex flex-col h-[265px] lg:h-[245px] xl:h-[275px] ${className}`}>
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.07]">
        <h2 className="text-xs font-medium text-zinc-300">Solves</h2>
        <span className="font-mono text-xs text-zinc-500 tabular-nums">
          {solves.length}
        </span>
      </div>

      {newestFirst.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-6 text-xs text-zinc-500">
          No solves in this session yet.
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
          {newestFirst.map((solve, idx) => {
            const number = solves.length - idx;
            const eff = effectiveTimeMs(solve);
            const display = formatTimeMs(eff, { penalty: solve.penalty });
            const active = solve.id === selectedId;
            return (
              <button
                key={solve.id}
                type="button"
                onClick={(e) => {
                  setSelectedId(active ? null : solve.id);
                  e.currentTarget.blur();
                }}
                className={`w-full flex items-center justify-between px-4 py-2 text-left text-xs transition-colors cursor-pointer ${
                  active ? "bg-white/[0.07]" : "hover:bg-white/[0.03]"
                }`}
              >
                <span className="font-mono text-zinc-500 tabular-nums w-8">
                  #{number}
                </span>
                <span
                  className={`font-mono font-medium tabular-nums flex-1 flex items-center gap-1.5 ${
                    solve.penalty === "DNF"
                      ? "text-red-400"
                      : solve.penalty === "+2"
                        ? "text-amber-300"
                        : "text-zinc-100"
                  }`}
                >
                  <span>{display}</span>
                  {solve.verified && (
                    <ShieldCheck
                      className="h-3 w-3 text-emerald-400 shrink-0"
                      aria-label="Verified scramble"
                    />
                  )}
                </span>
                <span className="font-mono text-[11px] text-zinc-500 truncate max-w-[160px]">
                  {solve.scramble}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selectedSolve && (
        <div className="border-t border-white/10 bg-[#141418] p-3 space-y-2 rounded-b-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold tabular-nums text-zinc-100">
                {formatTimeMs(effectiveTimeMs(selectedSolve), {
                  penalty: selectedSolve.penalty,
                })}
              </span>
              {selectedSolve.penalty !== "none" && (
                <StatusBadge tone={selectedSolve.penalty === "DNF" ? "red" : "amber"}>
                  {selectedSolve.penalty}
                </StatusBadge>
              )}
              {selectedSolve.verified && (
                <StatusBadge tone="emerald">Verified</StatusBadge>
              )}
            </div>
            <button
              type="button"
              aria-label="Close solve details"
              onClick={() => setSelectedId(null)}
              className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="font-mono text-[11px] text-zinc-400 break-words">
            {selectedSolve.scramble}
          </p>
          <div className="flex items-center gap-1.5">
            <ActionButton
              size="sm"
              variant={selectedSolve.penalty === "+2" ? "primary" : "default"}
              onClick={(e) => {
                void setPenalty(selectedSolve, "+2");
                e.currentTarget.blur();
              }}
            >
              +2
            </ActionButton>
            <ActionButton
              size="sm"
              variant={selectedSolve.penalty === "DNF" ? "danger" : "default"}
              onClick={(e) => {
                void setPenalty(selectedSolve, "DNF");
                e.currentTarget.blur();
              }}
            >
              DNF
            </ActionButton>
            <ActionButton
              size="sm"
              variant="ghost"
              onClick={(e) => {
                void navigator.clipboard?.writeText(selectedSolve.scramble);
                setCopiedId(selectedSolve.id);
                setTimeout(() => setCopiedId(null), 1200);
                e.currentTarget.blur();
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedId === selectedSolve.id ? "Copied" : "Copy"}</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="ghost"
              aria-label="Delete solve"
              className="ml-auto text-zinc-400 hover:text-red-300"
              onClick={(e) => {
                void handleDelete(selectedSolve.id);
                e.currentTarget.blur();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </ActionButton>
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
