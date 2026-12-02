import type { Penalty, Solve } from "@/types/cube";

export type StatValue = number | "DNF" | null;

export interface SessionStats {
  count: number;
  currentSingle: StatValue;
  bestSingle: number | null;
  currentMo3: StatValue;
  bestMo3: number | null;
  currentAo5: StatValue;
  bestAo5: number | null;
  currentAo12: StatValue;
  bestAo12: number | null;
  currentAo100: StatValue;
  bestAo100: number | null;
  mean: number | null;
}

export interface RollingPoint {
  index: number;
  timeMs: number | null;
  ao5: number | null;
  ao12: number | null;
}

export function effectiveTimeMs(
  solve: Pick<Solve, "timeMs" | "penalty">
): number | null {
  if (solve.penalty === "DNF") return null;
  return solve.penalty === "+2" ? solve.timeMs + 2000 : solve.timeMs;
}

export function formatTimeMs(
  ms: StatValue,
  options?: { penalty?: Penalty }
): string {
  if (options?.penalty === "DNF" || ms === "DNF") return "DNF";
  if (ms === null || !Number.isFinite(ms)) return "—";

  const clamped = Math.max(0, Math.floor(ms / 10)); // centiseconds (WCA 9f2)
  const cs = clamped % 100;
  const totalSeconds = Math.floor(clamped / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);

  const csStr = String(cs).padStart(2, "0");
  const base =
    minutes > 0
      ? `${minutes}:${String(seconds).padStart(2, "0")}.${csStr}`
      : `${seconds}.${csStr}`;

  return options?.penalty === "+2" ? `${base}+` : base;
}

export function computeMo3(solves: readonly Solve[]): StatValue {
  if (solves.length < 3) return null;
  const window = solves.slice(-3);
  let sum = 0;
  for (const s of window) {
    const t = effectiveTimeMs(s);
    if (t === null) return "DNF";
    sum += t;
  }
  return Math.round(sum / 3);
}

/**
 * WCA trimmed average: trim = ceil(windowSize * 0.05) from both ends.
 * Valid for ao5 (trim 1), ao12 (trim 1), ao100 (trim 5), etc.
 */
export function computeTrimmedAverage(
  solves: readonly Solve[],
  windowSize: number
): StatValue {
  if (solves.length < windowSize) return null;
  const window = solves.slice(-windowSize);
  const trim = Math.ceil(windowSize * 0.05);

  const valid: number[] = [];
  let dnfCount = 0;
  for (const s of window) {
    const t = effectiveTimeMs(s);
    if (t === null) {
      dnfCount++;
    } else {
      valid.push(t);
    }
  }

  if (dnfCount > trim) return "DNF";
  valid.sort((a, b) => a - b);

  // Drop `trim` fastest valid times and `trim` slowest (DNFs occupy slowest slots first)
  const remainingWorstToDrop = trim - dnfCount;
  const counted = valid.slice(trim, valid.length - remainingWorstToDrop);
  const sum = counted.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / counted.length);
}

function bestNumeric(values: StatValue[]): number | null {
  let best: number | null = null;
  for (const v of values) {
    if (typeof v === "number" && (best === null || v < best)) {
      best = v;
    }
  }
  return best;
}

/**
 * Expects solves in chronological order (oldest -> newest).
 */
export function computeSessionStats(solves: readonly Solve[]): SessionStats {
  const count = solves.length;
  if (count === 0) {
    return {
      count: 0,
      currentSingle: null,
      bestSingle: null,
      currentMo3: null,
      bestMo3: null,
      currentAo5: null,
      bestAo5: null,
      currentAo12: null,
      bestAo12: null,
      currentAo100: null,
      bestAo100: null,
      mean: null,
    };
  }

  const last = solves[count - 1];
  const currentSingle: StatValue =
    last.penalty === "DNF" ? "DNF" : effectiveTimeMs(last);

  let validSum = 0;
  let validCount = 0;
  let bestSingle: number | null = null;

  const mo3s: StatValue[] = [];
  const ao5s: StatValue[] = [];
  const ao12s: StatValue[] = [];
  const ao100s: StatValue[] = [];

  for (let i = 0; i < count; i++) {
    const t = effectiveTimeMs(solves[i]);
    if (t !== null) {
      validSum += t;
      validCount++;
      if (bestSingle === null || t < bestSingle) bestSingle = t;
    }
    const prefix = solves.slice(0, i + 1);
    if (i + 1 >= 3) mo3s.push(computeMo3(prefix));
    if (i + 1 >= 5) ao5s.push(computeTrimmedAverage(prefix, 5));
    if (i + 1 >= 12) ao12s.push(computeTrimmedAverage(prefix, 12));
    if (i + 1 >= 100) ao100s.push(computeTrimmedAverage(prefix, 100));
  }

  return {
    count,
    currentSingle,
    bestSingle,
    currentMo3: mo3s.at(-1) ?? null,
    bestMo3: bestNumeric(mo3s),
    currentAo5: ao5s.at(-1) ?? null,
    bestAo5: bestNumeric(ao5s),
    currentAo12: ao12s.at(-1) ?? null,
    bestAo12: bestNumeric(ao12s),
    currentAo100: ao100s.at(-1) ?? null,
    bestAo100: bestNumeric(ao100s),
    mean: validCount > 0 ? Math.round(validSum / validCount) : null,
  };
}

export function computeRollingSeries(solves: readonly Solve[]): RollingPoint[] {
  return solves.map((s, idx) => {
    const prefix = solves.slice(0, idx + 1);
    const ao5 = computeTrimmedAverage(prefix, 5);
    const ao12 = computeTrimmedAverage(prefix, 12);
    return {
      index: idx + 1,
      timeMs: effectiveTimeMs(s),
      ao5: typeof ao5 === "number" ? ao5 : null,
      ao12: typeof ao12 === "number" ? ao12 : null,
    };
  });
}
