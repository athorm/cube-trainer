"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Eye, RefreshCw, SlidersHorizontal } from "lucide-react";
import { CaseDiagramSvg } from "@/components/cube/CaseDiagramSvg";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import {
  ActionButton,
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { getAlgCasesBySet } from "@/data/algs";
import { useTimerMachine } from "@/hooks/useTimerMachine";
import { invertMoves, isValidAlg } from "@/lib/cube/engine";
import { db, upsertAlgPref } from "@/lib/db";
import { formatTimeMs } from "@/lib/stats";
import { useSettingsStore } from "@/store/settings";
import type { AlgCase, AlgSet, LearnedStatus, UserAlgPref } from "@/types/cube";

const EMPTY_PREFS: UserAlgPref[] = [];
const PRE_AUFS = ["", "U", "U2", "U'"] as const;

interface DrillRecord {
  caseId: string;
  timeMs: number;
}

export function TrainerView() {
  const { lookMode, timerHoldMs } = useSettingsStore();
  const [activeSet, setActiveSet] = useState<AlgSet>("PLL");
  const [randomAuf, setRandomAuf] = useState(true);
  const [showPool, setShowPool] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = getAlgCasesBySet("PLL", lookMode);
    return new Set(initial.map((c) => c.id));
  });

  const [currentCase, setCurrentCase] = useState<AlgCase | null>(null);
  const [setupScramble, setSetupScramble] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [lastDrillMs, setLastDrillMs] = useState<number | null>(null);
  const [drillHistory, setDrillHistory] = useState<DrillRecord[]>([]);
  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const prefsList = useLiveQuery(() => db.algPrefs.toArray(), []) ?? EMPTY_PREFS;
  const prefById = useMemo(
    () => new Map(prefsList.map((p) => [p.caseId, p])),
    [prefsList]
  );

  const setCases = useMemo(() => getAlgCasesBySet(activeSet, "full"), [activeSet]);

  const activePool = useMemo(
    () => setCases.filter((c) => selectedIds.has(c.id)),
    [selectedIds, setCases]
  );

  const getPreferredAlg = useCallback(
    (c: AlgCase): string => {
      const pref = prefById.get(c.id);
      if (pref?.customAlg && isValidAlg(pref.customAlg)) return pref.customAlg;
      return c.algs[pref?.preferredAlgIndex ?? 0] ?? c.algs[0];
    },
    [prefById]
  );

  const pickNextCase = useCallback(
    (pool: AlgCase[], avoidId?: string) => {
      if (pool.length === 0) {
        setCurrentCase(null);
        setSetupScramble("");
        setRevealed(false);
        return;
      }
      const candidates =
        pool.length > 1 && avoidId
          ? pool.filter((c) => c.id !== avoidId)
          : pool;
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      const alg = getPreferredAlg(chosen);
      const inv = invertMoves(alg);
      const auf =
        randomAuf && chosen.set !== "F2L"
          ? PRE_AUFS[Math.floor(Math.random() * PRE_AUFS.length)]
          : "";
      setCurrentCase(chosen);
      setSetupScramble(auf ? `${auf} ${inv}` : inv);
      setRevealed(false);
      setLastDrillMs(null);
    },
    [getPreferredAlg, randomAuf]
  );

  // Sync pool when switching sets
  function handleSwitchSet(nextSet: AlgSet) {
    timer.cancel();
    setActiveSet(nextSet);
    const defaultCases = getAlgCasesBySet(
      nextSet,
      nextSet === "F2L" ? "full" : lookMode
    );
    const nextIds = new Set(defaultCases.map((c) => c.id));
    setSelectedIds(nextIds);
    pickNextCase(defaultCases);
  }

  // Pick initial case once on mount or when currentCase falls out of pool
  useEffect(() => {
    if (!currentCase || !selectedIds.has(currentCase.id)) {
      pickNextCase(activePool);
    }
  }, [activePool, currentCase, pickNextCase, selectedIds]);

  const timer = useTimerMachine({
    holdMs: timerHoldMs,
    inspectionEnabled: false,
    enabled: Boolean(currentCase) && !revealed,
    onComplete: ({ timeMs }) => {
      if (!currentCase) return;
      setLastDrillMs(timeMs);
      setRevealed(true);
      setDrillHistory((prev) => [...prev, { caseId: currentCase.id, timeMs }]);
    },
  });

  function applyPreset(preset: "all" | "2look" | "learning") {
    timer.cancel();
    let subset: AlgCase[];
    if (preset === "2look" && activeSet !== "F2L") {
      subset = getAlgCasesBySet(activeSet, "2look");
    } else if (preset === "learning") {
      subset = setCases.filter(
        (c) => (prefById.get(c.id)?.learned ?? "new") === "learning"
      );
    } else {
      subset = setCases;
    }
    setSelectedIds(new Set(subset.map((c) => c.id)));
    pickNextCase(subset);
  }

  function toggleCaseId(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function setCaseStatus(status: LearnedStatus) {
    if (!currentCase) return;
    const existing = prefById.get(currentCase.id);
    await upsertAlgPref({
      caseId: currentCase.id,
      preferredAlgIndex: existing?.preferredAlgIndex ?? 0,
      customAlg: existing?.customAlg,
      learned: status,
    });
  }

  const drillMean = useMemo(() => {
    if (drillHistory.length === 0) return null;
    const sum = drillHistory.reduce((acc, d) => acc + d.timeMs, 0);
    return Math.round(sum / drillHistory.length);
  }, [drillHistory]);

  const activeAlg = currentCase ? getPreferredAlg(currentCase) : "";
  const currentLearned: LearnedStatus = currentCase
    ? prefById.get(currentCase.id)?.learned ?? "new"
    : "new";

  const digitColor =
    timer.phase === "ready"
      ? "text-emerald-400"
      : timer.phase === "holding"
        ? "text-amber-400"
        : timer.phase === "running"
          ? "text-white"
          : "text-zinc-100";

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-[1280px] mx-auto space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-xl font-semibold text-zinc-100">Trainer</h1>
          <span className="font-mono text-xs text-zinc-500 tabular-nums">
            {drillHistory.length} drilled · Mean {formatTimeMs(drillMean)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl<AlgSet>
            ariaLabel="Trainer set"
            value={activeSet}
            onChange={handleSwitchSet}
            options={[
              { value: "OLL", label: "OLL" },
              { value: "PLL", label: "PLL" },
              { value: "F2L", label: "F2L" },
            ]}
          />
          <ActionButton
            size="sm"
            onClick={(e) => {
              setShowPool((v) => !v);
              e.currentTarget.blur();
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Pool ({activePool.length})</span>
          </ActionButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {showPool && (
          <SurfaceCard className="lg:col-span-4 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <ActionButton
                size="sm"
                onClick={(e) => {
                  applyPreset("all");
                  e.currentTarget.blur();
                }}
              >
                All
              </ActionButton>
              {activeSet !== "F2L" && (
                <ActionButton
                  size="sm"
                  onClick={(e) => {
                    applyPreset("2look");
                    e.currentTarget.blur();
                  }}
                >
                  2-Look
                </ActionButton>
              )}
              <ActionButton
                size="sm"
                onClick={(e) => {
                  applyPreset("learning");
                  e.currentTarget.blur();
                }}
              >
                Learning
              </ActionButton>
            </div>

            {activeSet !== "F2L" && (
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={randomAuf}
                  onChange={(e) => setRandomAuf(e.target.checked)}
                  className="rounded border-white/20 bg-zinc-900 accent-zinc-200"
                />
                <span>Random pre-AUF</span>
              </label>
            )}

            <div className="max-h-[420px] overflow-y-auto divide-y divide-white/[0.05] border border-white/[0.06] rounded-lg">
              {setCases.map((c) => {
                const checked = selectedIds.has(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-white/[0.03] cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCaseId(c.id)}
                        className="rounded border-white/20 bg-zinc-900 accent-zinc-200"
                      />
                      <span className="text-zinc-200 truncate">{c.name}</span>
                    </span>
                    <span className="text-[11px] text-zinc-500 shrink-0">
                      {c.group}
                    </span>
                  </label>
                );
              })}
            </div>
          </SurfaceCard>
        )}

        <div className={showPool ? "lg:col-span-8 space-y-4" : "lg:col-span-12 space-y-4"}>
          {!currentCase ? (
            <SurfaceCard className="p-10 text-center text-sm text-zinc-500">
              Select at least one case in the pool to start drilling.
            </SurfaceCard>
          ) : (
            <>
              <SurfaceCard className="p-6 space-y-6">
                <div className="space-y-2 text-center">
                  <div className="text-xs text-zinc-500">Setup scramble</div>
                  <p
                    data-testid="trainer-setup"
                    className="font-mono text-lg md:text-xl text-zinc-100 select-all"
                  >
                    {setupScramble}
                  </p>
                </div>

                <div
                  data-testid="trainer-touch-zone"
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse" && e.button !== 0) return;
                    if (
                      e.target instanceof Element &&
                      e.target.closest("button, a, input")
                    ) {
                      return;
                    }
                    pointerStartRef.current = {
                      id: e.pointerId,
                      x: e.clientX,
                      y: e.clientY,
                    };
                    timer.pressDown();
                  }}
                  onPointerMove={(e) => {
                    const start = pointerStartRef.current;
                    if (!start || start.id !== e.pointerId) return;
                    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
                      pointerStartRef.current = null;
                      timer.cancelHold();
                    }
                  }}
                  onPointerUp={(e) => {
                    if (
                      e.target instanceof Element &&
                      e.target.closest("button, a, input")
                    ) {
                      return;
                    }
                    const start = pointerStartRef.current;
                    if (!start || start.id !== e.pointerId) return;
                    pointerStartRef.current = null;
                    timer.pressUp();
                  }}
                  onPointerCancel={() => {
                    pointerStartRef.current = null;
                    timer.cancelHold();
                  }}
                  className="py-4 flex flex-col items-center gap-4 select-none touch-pan-y cursor-pointer"
                >
                  <div
                    className={`font-mono text-5xl sm:text-6xl font-semibold tabular-nums tracking-tight ${digitColor}`}
                  >
                    {formatTimeMs(
                      timer.phase === "running"
                        ? timer.elapsedMs
                        : lastDrillMs ?? 0
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {!revealed ? (
                      <ActionButton
                        data-testid="trainer-reveal"
                        variant="primary"
                        disabled={
                          timer.phase === "running" ||
                          timer.phase === "holding" ||
                          timer.phase === "ready"
                        }
                        onClick={(e) => {
                          timer.cancel();
                          setRevealed(true);
                          e.currentTarget.blur();
                        }}
                      >
                        <Eye className="h-4 w-4" />
                        <span>Reveal</span>
                      </ActionButton>
                    ) : (
                      <ActionButton
                        data-testid="trainer-next"
                        variant="primary"
                        onClick={(e) => {
                          pickNextCase(activePool, currentCase.id);
                          e.currentTarget.blur();
                        }}
                      >
                        <RefreshCw className="h-4 w-4" />
                        <span>Next case</span>
                      </ActionButton>
                    )}
                    <ActionButton
                      variant="ghost"
                      onClick={(e) => {
                        timer.cancel();
                        pickNextCase(activePool, currentCase.id);
                        e.currentTarget.blur();
                      }}
                    >
                      Skip
                    </ActionButton>
                  </div>
                </div>
              </SurfaceCard>

              {revealed && (
                <SurfaceCard className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  <div className="md:col-span-5 h-[290px] surface-inset rounded-xl p-2">
                    <TwistyPlayer
                      alg={activeAlg}
                      setupAlg={invertMoves(activeAlg)}
                      visualization="3D"
                      controlPanel="bottom-row"
                      cfopYellowTop
                      className="w-full h-full"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-4">
                    <div className="flex items-center gap-3">
                      <CaseDiagramSvg algCase={currentCase} size={56} />
                      <div>
                        <h2
                          data-testid="trainer-case-name"
                          className="text-base font-semibold text-zinc-100"
                        >
                          {currentCase.name}
                        </h2>
                        <div className="mt-1 flex items-center gap-1.5">
                          <StatusBadge>{currentCase.set}</StatusBadge>
                          <StatusBadge>{currentCase.group}</StatusBadge>
                        </div>
                      </div>
                    </div>

                    <div className="surface-inset rounded-lg px-3.5 py-2.5">
                      <p
                        data-testid="trainer-alg"
                        className="font-mono text-sm text-zinc-100 break-words"
                      >
                        {activeAlg}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-zinc-400">Status</span>
                      <SegmentedControl<LearnedStatus>
                        ariaLabel="Mark case status"
                        value={currentLearned}
                        onChange={(s) => void setCaseStatus(s)}
                        options={[
                          { value: "new", label: "New" },
                          { value: "learning", label: "Learning" },
                          { value: "learned", label: "Learned" },
                        ]}
                      />
                    </div>
                  </div>
                </SurfaceCard>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
