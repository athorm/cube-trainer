"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, Copy, Eye, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import { SessionBar } from "@/components/timer/SessionBar";
import { SolveList } from "@/components/timer/SolveList";

const LiveAlgGuidePanel = dynamic(
  () =>
    import("@/components/timer/LiveAlgGuidePanel").then(
      (m) => m.LiveAlgGuidePanel
    ),
  { ssr: false }
);

const ScrambleVerifyModal = dynamic(
  () =>
    import("@/components/timer/ScrambleVerifyModal").then(
      (m) => m.ScrambleVerifyModal
    ),
  { ssr: false }
);
import {
  ActionButton,
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { useTimerMachine } from "@/hooks/useTimerMachine";
import { generateScramble333 } from "@/lib/cube/scramble";
import {
  addSolve,
  db,
  deleteSolve,
  ensureDefaultSession,
  updateSolvePenalty,
} from "@/lib/db";
import { computeSessionStats, effectiveTimeMs, formatTimeMs } from "@/lib/stats";
import { useSettingsStore } from "@/store/settings";
import type { Penalty, ScramblePreviewMode, Session, Solve } from "@/types/cube";

const EMPTY_SESSIONS: Session[] = [];
const EMPTY_SOLVES: Solve[] = [];

function isInteractiveTouchTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      "button, a, input, select, textarea, [role='combobox'], [role='listbox'], [role='radio'], [data-testid='live-alg-guide']"
    )
  );
}

export function TimerView() {
  const {
    inspectionEnabled,
    timerHoldMs,
    scramblePreviewMode,
    activeSessionId,
    setScramblePreviewMode,
    setActiveSessionId,
  } = useSettingsStore();

  const [scramble, setScramble] = useState("");
  const [copied, setCopied] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [scrambleVerified, setScrambleVerified] = useState(false);
  const [liveGuideEnabled, setLiveGuideEnabled] = useState(false);
  const [guideResetKey, setGuideResetKey] = useState(0);
  const [activeMobileCard, setActiveMobileCard] = useState(0);
  const cardsRailRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const sessions =
    useLiveQuery(() => db.sessions.orderBy("createdAt").toArray(), []) ??
    EMPTY_SESSIONS;

  useEffect(() => {
    void ensureDefaultSession().then((def) => {
      const current = useSettingsStore.getState().activeSessionId;
      if (!current) {
        setActiveSessionId(def.id);
      }
    });
  }, [setActiveSessionId]);

  useEffect(() => {
    if (sessions.length > 0 && !sessions.some((s) => s.id === activeSessionId)) {
      setActiveSessionId(sessions[0].id);
    }
  }, [sessions, activeSessionId, setActiveSessionId]);

  const effectiveSessionId = activeSessionId || sessions[0]?.id || "";

  const solves =
    useLiveQuery(
      async (): Promise<Solve[]> =>
        effectiveSessionId
          ? db.solves
              .where("sessionId")
              .equals(effectiveSessionId)
              .sortBy("createdAt")
          : EMPTY_SOLVES,
      [effectiveSessionId]
    ) ?? EMPTY_SOLVES;

  const loadNewScramble = useCallback(async () => {
    const next = await generateScramble333();
    setScramble(next);
    setScrambleVerified(false);
  }, []);

  useEffect(() => {
    void loadNewScramble();
  }, [loadNewScramble]);

  const handleComplete = useCallback(
    async ({ timeMs, penalty }: { timeMs: number; penalty: Penalty }) => {
      const sessionId =
        useSettingsStore.getState().activeSessionId ||
        (await ensureDefaultSession()).id;
      await addSolve({
        sessionId,
        timeMs,
        penalty,
        scramble,
        verified: scrambleVerified || undefined,
      });
      await loadNewScramble();
    },
    [loadNewScramble, scramble, scrambleVerified]
  );

  const timer = useTimerMachine({
    holdMs: timerHoldMs,
    inspectionEnabled,
    enabled: Boolean(effectiveSessionId) && !verifyOpen,
    onComplete: (res) => {
      void handleComplete(res);
    },
  });

  const isRunning = timer.phase === "running";
  const isInspecting =
    timer.phase === "inspection" ||
    timer.phase === "inspection_holding" ||
    timer.phase === "inspection_ready";

  // Clear previous solve's detected OLL/PLL alg automatically when a new solve starts
  useEffect(() => {
    if (isRunning) {
      setGuideResetKey((k) => k + 1);
    }
  }, [isRunning]);

  const lastSolve = solves.length > 0 ? solves[solves.length - 1] : null;
  const stats = useMemo(() => computeSessionStats(solves), [solves]);

  const displayText = useMemo(() => {
    if (isInspecting) {
      if (timer.inspectionPenalty === "DNF") return "DNF";
      if (timer.inspectionPenalty === "+2") return "+2";
      return String(Math.max(1, Math.ceil(timer.inspectionRemainingMs / 1000)));
    }
    if (timer.phase === "running" || timer.phase === "holding" || timer.phase === "ready") {
      return formatTimeMs(timer.phase === "running" ? timer.elapsedMs : 0);
    }
    if (lastSolve) {
      return formatTimeMs(effectiveTimeMs(lastSolve), {
        penalty: lastSolve.penalty,
      });
    }
    return "0.00";
  }, [
    isInspecting,
    lastSolve,
    timer.elapsedMs,
    timer.inspectionPenalty,
    timer.inspectionRemainingMs,
    timer.phase,
  ]);

  const digitColor =
    timer.phase === "ready" || timer.phase === "inspection_ready"
      ? "text-emerald-400"
      : timer.phase === "holding" || timer.phase === "inspection_holding"
        ? "text-amber-400"
        : timer.phase === "inspection"
          ? timer.inspectionPenalty === "+2"
            ? "text-red-400"
            : "text-amber-300"
          : timer.phase === "running"
            ? "text-white"
            : lastSolve?.penalty === "DNF"
              ? "text-red-400"
              : "text-zinc-100";

  async function toggleLastPenalty(next: Penalty) {
    if (!lastSolve) return;
    await updateSolvePenalty(
      lastSolve.id,
      lastSolve.penalty === next ? "none" : next
    );
  }

  return (
    <div
      className={`flex flex-col px-4 py-4 sm:px-6 lg:px-7 lg:py-3.5 gap-4 lg:gap-3.5 max-w-[1200px] mx-auto ${
        liveGuideEnabled ? "min-h-screen" : "min-h-screen lg:h-screen lg:overflow-hidden"
      }`}
    >
      {/* Top bar: session controls & scramble */}
      <header
        className={`space-y-2.5 lg:space-y-2.5 transition-opacity duration-150 ${
          isRunning ? "opacity-10 pointer-events-none" : "opacity-100"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 md:gap-4">
          <SessionBar
            sessions={sessions}
            activeSessionId={effectiveSessionId}
            onSelectSession={setActiveSessionId}
            disabled={isRunning || isInspecting}
          />
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {inspectionEnabled && (
              <StatusBadge tone="amber">15s inspection</StatusBadge>
            )}
            {scrambleVerified && (
              <StatusBadge tone="emerald">Verified</StatusBadge>
            )}
            <ActionButton
              size="sm"
              variant={liveGuideEnabled ? "primary" : "default"}
              aria-pressed={liveGuideEnabled}
              onClick={(e) => {
                setLiveGuideEnabled((v) => !v);
                e.currentTarget.blur();
              }}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Live guide</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant={scrambleVerified ? "ghost" : "default"}
              disabled={!scramble || isRunning || isInspecting}
              onClick={(e) => {
                setVerifyOpen(true);
                e.currentTarget.blur();
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Verify</span>
            </ActionButton>
            <ActionButton
              size="sm"
              onClick={(e) => {
                void loadNewScramble();
                e.currentTarget.blur();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>New scramble</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="ghost"
              disabled={!scramble}
              onClick={(e) => {
                void navigator.clipboard?.writeText(scramble);
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
                e.currentTarget.blur();
              }}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </ActionButton>
          </div>
        </div>

        <div className="surface-inset rounded-xl px-4 py-2.5 lg:px-5 lg:py-2.5 text-center">
          <p
            data-testid="scramble-display"
            className="font-mono text-base sm:text-lg md:text-xl tracking-wide text-zinc-100 select-all break-words"
          >
            {scramble || "Generating scramble..."}
          </p>
        </div>
      </header>

      {/* Center timer stage — supports Spacebar AND scroll-safe touch-hold on mobile/tablets */}
      <section
        data-testid="timer-touch-zone"
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          if (isInteractiveTouchTarget(e.target)) return;
          pointerStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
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
          if (isInteractiveTouchTarget(e.target)) return;
          const start = pointerStartRef.current;
          if (!start || start.id !== e.pointerId) return;
          pointerStartRef.current = null;
          timer.pressUp();
        }}
        onPointerCancel={() => {
          pointerStartRef.current = null;
          timer.cancelHold();
        }}
        className={`relative z-20 flex-1 flex flex-col items-center justify-center select-none touch-pan-y cursor-pointer ${
          liveGuideEnabled
            ? "py-3 md:py-4 min-h-[120px] md:min-h-[150px]"
            : "py-6 lg:py-2 min-h-[180px] lg:min-h-0"
        }`}
      >
        <div
          data-testid="timer-display"
          className={`font-mono text-6xl sm:text-7xl md:text-8xl font-semibold tracking-tight tabular-nums leading-none transition-colors duration-75 ${digitColor}`}
        >
          {displayText}
        </div>

        <div
          className={`mt-4 lg:mt-3.5 h-9 flex items-center gap-2 transition-opacity duration-150 ${
            isRunning || isInspecting
              ? "opacity-0 pointer-events-none"
              : "opacity-100"
          }`}
        >
          {lastSolve ? (
            <>
              <ActionButton
                size="sm"
                data-testid="last-solve-plus2"
                variant={lastSolve.penalty === "+2" ? "primary" : "default"}
                onClick={(e) => {
                  void toggleLastPenalty("+2");
                  e.currentTarget.blur();
                }}
              >
                +2
              </ActionButton>
              <ActionButton
                size="sm"
                data-testid="last-solve-dnf"
                variant={lastSolve.penalty === "DNF" ? "danger" : "default"}
                onClick={(e) => {
                  void toggleLastPenalty("DNF");
                  e.currentTarget.blur();
                }}
              >
                DNF
              </ActionButton>
              <ActionButton
                size="sm"
                variant="ghost"
                aria-label="Delete last solve"
                onClick={(e) => {
                  void deleteSolve(lastSolve.id);
                  e.currentTarget.blur();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </ActionButton>
            </>
          ) : (
            <span className="text-xs text-zinc-500 font-mono text-center">
              {inspectionEnabled
                ? "Tap timer or press Space for 15s inspection"
                : timerHoldMs > 0
                  ? `Hold timer or Space (${timerHoldMs}ms) to start`
                  : "Tap timer or press Space to start"}
            </span>
          )}
        </div>
      </section>

      {/* Live Guide lives outside timer-touch-zone so vertical page scrolling is always native */}
      {liveGuideEnabled && (
        <div className="relative z-20 w-full flex justify-center">
          <LiveAlgGuidePanel
            active={liveGuideEnabled}
            paused={verifyOpen}
            resetKey={guideResetKey}
          />
        </div>
      )}

      {/* Bottom workspace: Horizontally swipeable cards on mobile, 3-column grid on desktop */}
      <section
        className={`relative z-10 space-y-2.5 transition-opacity duration-150 ${
          isRunning ? "opacity-10 pointer-events-none" : "opacity-100"
        }`}
      >
        <div
          ref={cardsRailRef}
          data-testid="timer-cards-rail"
          onScroll={(e) => {
            const el = e.currentTarget;
            const children = Array.from(el.children) as HTMLElement[];
            if (children.length === 0) return;
            const center = el.scrollLeft + el.clientWidth / 2;
            let closestIdx = 0;
            let bestDist = Infinity;
            children.forEach((child, idx) => {
              const childCenter = child.offsetLeft + child.offsetWidth / 2;
              const dist = Math.abs(childCenter - center);
              if (dist < bestDist) {
                bestDist = dist;
                closestIdx = idx;
              }
            });
            setActiveMobileCard(closestIdx);
          }}
          className="relative flex flex-nowrap overflow-x-auto snap-x snap-mandatory gap-3 no-scrollbar lg:grid lg:grid-cols-12 lg:gap-4 lg:overflow-visible"
        >
          <div className="w-[88%] sm:w-[75%] shrink-0 snap-center lg:w-auto lg:shrink lg:col-span-4">
            <SolveList solves={solves} />
          </div>

          <SurfaceCard className="w-[88%] sm:w-[75%] shrink-0 snap-center lg:w-auto lg:shrink lg:col-span-4 p-4 flex flex-col justify-between h-[265px] lg:h-[245px] xl:h-[275px]">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium text-zinc-300">Session stats</h2>
              <span className="font-mono text-xs text-zinc-500 tabular-nums">
                Mean {formatTimeMs(stats.mean)}
              </span>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="text-zinc-500 border-b border-white/[0.07]">
                  <th className="py-1.5 text-left font-normal">Metric</th>
                  <th className="py-1.5 text-right font-normal">Current</th>
                  <th className="py-1.5 text-right font-normal">Best</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums divide-y divide-white/[0.05]">
                <tr>
                  <td className="py-2 font-sans text-zinc-400">Single</td>
                  <td className="py-2 text-right text-zinc-100" data-testid="stat-current-single">
                    {formatTimeMs(stats.currentSingle)}
                  </td>
                  <td className="py-2 text-right text-emerald-400" data-testid="stat-best-single">
                    {formatTimeMs(stats.bestSingle)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-zinc-400">mo3</td>
                  <td className="py-2 text-right text-zinc-100">
                    {formatTimeMs(stats.currentMo3)}
                  </td>
                  <td className="py-2 text-right text-zinc-300">
                    {formatTimeMs(stats.bestMo3)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-zinc-400">ao5</td>
                  <td className="py-2 text-right text-zinc-100">
                    {formatTimeMs(stats.currentAo5)}
                  </td>
                  <td className="py-2 text-right text-zinc-300">
                    {formatTimeMs(stats.bestAo5)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-sans text-zinc-400">ao12</td>
                  <td className="py-2 text-right text-zinc-100">
                    {formatTimeMs(stats.currentAo12)}
                  </td>
                  <td className="py-2 text-right text-zinc-300">
                    {formatTimeMs(stats.bestAo12)}
                  </td>
                </tr>
              </tbody>
            </table>
          </SurfaceCard>

          <SurfaceCard className="w-[88%] sm:w-[75%] shrink-0 snap-center lg:w-auto lg:shrink lg:col-span-4 p-4 flex flex-col justify-between h-[265px] lg:h-[245px] xl:h-[275px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-zinc-300">Preview</h2>
              <SegmentedControl<ScramblePreviewMode>
                ariaLabel="Scramble preview mode"
                value={scramblePreviewMode}
                onChange={setScramblePreviewMode}
                options={[
                  { value: "2d", label: "2D" },
                  { value: "3d", label: "3D" },
                  { value: "hidden", label: "Hide" },
                ]}
              />
            </div>

            <div className="flex-1 mt-3 flex items-center justify-center min-h-0">
              {scramblePreviewMode === "hidden" ? (
                <span className="text-xs text-zinc-500">Preview hidden</span>
              ) : (
                <TwistyPlayer
                  setupAlg={scramble}
                  visualization={scramblePreviewMode === "3d" ? "3D" : "2D"}
                  controlPanel="none"
                  className="w-full h-full"
                />
              )}
            </div>
          </SurfaceCard>
        </div>

        {/* Mobile quick-jump pills / swipe indicator */}
        <div
          aria-label="Timer panels"
          className="flex lg:hidden items-center justify-center gap-1.5"
        >
          {(["Solves", "Stats", "Preview"] as const).map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={(e) => {
                const rail = cardsRailRef.current;
                const child = rail?.children[idx] as HTMLElement | undefined;
                if (rail && child) {
                  const targetLeft =
                    child.offsetLeft - (rail.clientWidth - child.offsetWidth) / 2;
                  rail.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
                  setActiveMobileCard(idx);
                }
                e.currentTarget.blur();
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                activeMobileCard === idx
                  ? "bg-white/[0.12] text-zinc-100 border border-white/15"
                  : "text-zinc-500 border border-transparent hover:text-zinc-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {verifyOpen && (
        <ScrambleVerifyModal
          open={verifyOpen}
          scramble={scramble}
          onVerified={() => setScrambleVerified(true)}
          onMismatch={() => setScrambleVerified(false)}
          onClose={() => setVerifyOpen(false)}
        />
      )}
    </div>
  );
}
