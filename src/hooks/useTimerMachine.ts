"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Penalty } from "@/types/cube";

export type TimerPhase =
  | "idle"
  | "holding"
  | "ready"
  | "inspection"
  | "inspection_holding"
  | "inspection_ready"
  | "running"
  | "stopped";

export interface TimerResult {
  timeMs: number;
  penalty: Penalty;
}

export interface UseTimerMachineOptions {
  holdMs: number;
  inspectionEnabled: boolean;
  enabled?: boolean;
  onComplete: (result: TimerResult) => void;
}

export const STOP_LOCKOUT_MS = 300;
const INSPECTION_LIMIT_MS = 15000;
const INSPECTION_DNF_MS = 17000;

export function computeInspectionPenalty(inspectionElapsedMs: number): Penalty {
  if (inspectionElapsedMs > INSPECTION_DNF_MS) return "DNF";
  if (inspectionElapsedMs > INSPECTION_LIMIT_MS) return "+2";
  return "none";
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as HTMLElement;
  const tag = el.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") {
    return true;
  }
  if (el.isContentEditable) return true;
  return false;
}

export function useTimerMachine({
  holdMs,
  inspectionEnabled,
  enabled = true,
  onComplete,
}: UseTimerMachineOptions) {
  const [phase, setPhase] = useState<TimerPhase>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [inspectionRemainingMs, setInspectionRemainingMs] = useState(INSPECTION_LIMIT_MS);
  const [inspectionPenalty, setInspectionPenalty] = useState<Penalty>("none");

  const phaseRef = useRef<TimerPhase>("idle");
  const startTimeRef = useRef(0);
  const inspectionStartRef = useRef(0);
  const activePenaltyRef = useRef<Penalty>("none");
  const stoppedAtRef = useRef(0);
  const inspectionArmPendingRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inspectionIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const setPhaseSync = useCallback((next: TimerPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (tickIntervalRef.current !== null) {
      clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
    if (inspectionIntervalRef.current !== null) {
      clearInterval(inspectionIntervalRef.current);
      inspectionIntervalRef.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    clearTimers();
    inspectionArmPendingRef.current = false;
    activePenaltyRef.current = "none";
    setInspectionPenalty("none");
    setInspectionRemainingMs(INSPECTION_LIMIT_MS);
    setElapsedMs(0);
    setPhaseSync("idle");
  }, [clearTimers, setPhaseSync]);

  const startSolve = useCallback(
    (penalty: Penalty) => {
      clearTimers();
      activePenaltyRef.current = penalty;
      startTimeRef.current = Date.now();
      setElapsedMs(0);
      setPhaseSync("running");
      tickIntervalRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, 16);
    },
    [clearTimers, setPhaseSync]
  );

  const stopSolve = useCallback(() => {
    clearTimers();
    inspectionArmPendingRef.current = false;
    const finalMs = Math.max(1, Date.now() - startTimeRef.current);
    const penalty = activePenaltyRef.current;
    stoppedAtRef.current = Date.now();
    setElapsedMs(finalMs);
    setPhaseSync("stopped");
    onCompleteRef.current({ timeMs: finalMs, penalty });
  }, [clearTimers, setPhaseSync]);

  const startInspection = useCallback(() => {
    clearTimers();
    inspectionStartRef.current = Date.now();
    activePenaltyRef.current = "none";
    setInspectionPenalty("none");
    setInspectionRemainingMs(INSPECTION_LIMIT_MS);
    setPhaseSync("inspection");

    inspectionIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - inspectionStartRef.current;
      const pen = computeInspectionPenalty(elapsed);
      setInspectionPenalty(pen);
      setInspectionRemainingMs(INSPECTION_LIMIT_MS - elapsed);

      if (pen === "DNF") {
        clearTimers();
        stoppedAtRef.current = Date.now();
        setElapsedMs(0);
        setPhaseSync("stopped");
        onCompleteRef.current({ timeMs: 0, penalty: "DNF" });
      }
    }, 50);
  }, [clearTimers, setPhaseSync]);

  const pressDown = useCallback(() => {
    if (!enabled) return;
    const current = phaseRef.current;

    if (current === "running") {
      stopSolve();
      return;
    }

    if (current === "idle" || current === "stopped") {
      if (current === "stopped" && Date.now() - stoppedAtRef.current < STOP_LOCKOUT_MS) {
        return;
      }
      if (inspectionEnabled) {
        inspectionArmPendingRef.current = true;
        return;
      }
      if (holdMs <= 0) {
        setPhaseSync("ready");
      } else {
        setPhaseSync("holding");
        holdTimerRef.current = setTimeout(() => {
          if (phaseRef.current === "holding") {
            setPhaseSync("ready");
          }
        }, holdMs);
      }
    } else if (current === "inspection") {
      if (holdMs <= 0) {
        setPhaseSync("inspection_ready");
      } else {
        setPhaseSync("inspection_holding");
        holdTimerRef.current = setTimeout(() => {
          if (phaseRef.current === "inspection_holding") {
            setPhaseSync("inspection_ready");
          }
        }, holdMs);
      }
    }
  }, [enabled, holdMs, inspectionEnabled, setPhaseSync, stopSolve]);

  const pressUp = useCallback(() => {
    if (!enabled) return;
    const current = phaseRef.current;

    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    if (current === "ready") {
      startSolve("none");
    } else if (current === "holding") {
      setPhaseSync("idle");
    } else if ((current === "idle" || current === "stopped") && inspectionEnabled) {
      if (!inspectionArmPendingRef.current) return;
      inspectionArmPendingRef.current = false;
      if (current === "stopped" && Date.now() - stoppedAtRef.current < STOP_LOCKOUT_MS) {
        return;
      }
      startInspection();
    } else if (current === "inspection_ready") {
      const penalty = computeInspectionPenalty(Date.now() - inspectionStartRef.current);
      if (penalty === "DNF") {
        clearTimers();
        stoppedAtRef.current = Date.now();
        setElapsedMs(0);
        setPhaseSync("stopped");
        onCompleteRef.current({ timeMs: 0, penalty: "DNF" });
      } else {
        startSolve(penalty);
      }
    } else if (current === "inspection_holding") {
      setPhaseSync("inspection");
    }
  }, [clearTimers, enabled, inspectionEnabled, setPhaseSync, startInspection, startSolve]);

  const cancelHold = useCallback(() => {
    inspectionArmPendingRef.current = false;
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const current = phaseRef.current;
    if (current === "holding" || current === "ready") {
      setPhaseSync("idle");
    } else if (current === "inspection_holding" || current === "inspection_ready") {
      setPhaseSync("inspection");
    }
  }, [setPhaseSync]);

  useEffect(() => {
    if (!enabled) {
      if (phaseRef.current !== "idle" && phaseRef.current !== "stopped") {
        cancel();
      }
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Prevent browser page-scroll on Space even for OS key-repeat events while holding
      if (e.code === "Space" && !isEditableTarget(e.target)) {
        e.preventDefault();
      }

      if (e.repeat) return;

      const current = phaseRef.current;

      if (e.code === "Escape") {
        if (current !== "idle" && current !== "stopped") {
          e.preventDefault();
          cancel();
        }
        return;
      }

      if (current === "running") {
        e.preventDefault();
        stopSolve();
        return;
      }

      if (e.code !== "Space") return;
      if (isEditableTarget(e.target)) return;

      pressDown();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      e.preventDefault();
      pressUp();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [cancel, enabled, pressDown, pressUp, stopSolve]);

  useEffect(() => clearTimers, [clearTimers]);

  return {
    phase,
    elapsedMs,
    inspectionRemainingMs,
    inspectionPenalty,
    cancel,
    pressDown,
    pressUp,
    cancelHold,
  };
}
