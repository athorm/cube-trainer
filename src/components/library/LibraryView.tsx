"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Search } from "lucide-react";
import { CaseDiagramSvg } from "@/components/cube/CaseDiagramSvg";
import { CaseDetailDrawer } from "@/components/library/CaseDetailDrawer";
import {
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { getAlgCasesBySet } from "@/data/algs";
import { db } from "@/lib/db";
import { useSettingsStore } from "@/store/settings";
import type { AlgCase, AlgSet, LearnedStatus, UserAlgPref } from "@/types/cube";

const EMPTY_PREFS: UserAlgPref[] = [];

export function LibraryView() {
  const { lookMode, setLookMode } = useSettingsStore();
  const [activeSet, setActiveSet] = useState<AlgSet>("OLL");
  const [groupFilter, setGroupFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | LearnedStatus>("all");
  const [query, setQuery] = useState("");
  const [selectedCase, setSelectedCase] = useState<AlgCase | null>(null);

  const prefsList =
    useLiveQuery(() => db.algPrefs.toArray(), []) ?? EMPTY_PREFS;

  const prefById = useMemo(
    () => new Map(prefsList.map((p) => [p.caseId, p])),
    [prefsList]
  );

  const setCases = useMemo(
    () => getAlgCasesBySet(activeSet, lookMode),
    [activeSet, lookMode]
  );

  const groups = useMemo(
    () => Array.from(new Set(setCases.map((c) => c.group))),
    [setCases]
  );

  const filteredCases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return setCases.filter((c) => {
      if (groupFilter !== "all" && c.group !== groupFilter) return false;
      const status: LearnedStatus = prefById.get(c.id)?.learned ?? "new";
      if (statusFilter !== "all" && status !== statusFilter) return false;
      if (q) {
        const pref = prefById.get(c.id);
        const hay = `${c.name} ${c.group} ${c.algs.join(" ")} ${pref?.customAlg ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, prefById, query, setCases, statusFilter]);

  const learnedCount = useMemo(
    () =>
      setCases.filter((c) => prefById.get(c.id)?.learned === "learned").length,
    [prefById, setCases]
  );

  return (
    <div className="p-8 max-w-[1280px] mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-xl font-semibold text-zinc-100">Alg Library</h1>
          <span className="font-mono text-xs text-zinc-500 tabular-nums">
            {learnedCount}/{setCases.length} learned
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl<AlgSet>
            ariaLabel="Algorithm set"
            value={activeSet}
            onChange={(next) => {
              setActiveSet(next);
              setGroupFilter("all");
            }}
            options={[
              { value: "OLL", label: "OLL" },
              { value: "PLL", label: "PLL" },
              { value: "F2L", label: "F2L" },
            ]}
          />

          {activeSet !== "F2L" && (
            <SegmentedControl<"full" | "2look">
              ariaLabel="Look mode"
              value={lookMode}
              onChange={(next) => {
                setLookMode(next);
                setGroupFilter("all");
              }}
              options={[
                { value: "full", label: "Full" },
                { value: "2look", label: "2-Look" },
              ]}
            />
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search cases"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search case or moves"
            className="h-9 w-full rounded-lg bg-zinc-900/90 border border-white/10 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
          />
        </div>

        <label htmlFor="group-filter" className="sr-only">
          Group
        </label>
        <select
          id="group-filter"
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          className="h-9 rounded-lg bg-zinc-900/90 border border-white/10 px-3 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
        >
          <option value="all">All groups</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <SegmentedControl<"all" | LearnedStatus>
          ariaLabel="Filter by learning status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "all", label: "All" },
            { value: "new", label: "New" },
            { value: "learning", label: "Learning" },
            { value: "learned", label: "Learned" },
          ]}
        />
      </div>

      {/* Case Grid — pure SVG, zero WebGL contexts */}
      {filteredCases.length === 0 ? (
        <SurfaceCard className="p-10 text-center text-sm text-zinc-500">
          No cases match those filters. Clear search or switch group to see all cases.
        </SurfaceCard>
      ) : (
        <div
          data-testid="alg-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
        >
          {filteredCases.map((c) => {
            const pref = prefById.get(c.id);
            const status: LearnedStatus = pref?.learned ?? "new";
            const displayAlg =
              pref?.customAlg || c.algs[pref?.preferredAlgIndex ?? 0] || c.algs[0];

            return (
              <button
                key={c.id}
                type="button"
                data-testid={`alg-card-${c.id}`}
                onClick={() => setSelectedCase(c)}
                className="surface-card rounded-xl p-3.5 text-left flex items-center gap-3.5 hover:border-white/20 transition-colors cursor-pointer"
              >
                <CaseDiagramSvg algCase={c} size={68} />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-100 truncate">
                      {c.name}
                    </span>
                    {status !== "new" && (
                      <StatusBadge
                        tone={status === "learned" ? "emerald" : "amber"}
                        className="shrink-0"
                      >
                        {status === "learned" ? "Learned" : "Learning"}
                      </StatusBadge>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 truncate">{c.group}</p>
                  <p className="font-mono text-[11px] text-zinc-300 line-clamp-2 leading-relaxed">
                    {displayAlg}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selectedCase && (
        <CaseDetailDrawer
          algCase={selectedCase}
          pref={prefById.get(selectedCase.id)}
          onClose={() => setSelectedCase(null)}
        />
      )}
    </div>
  );
}
