export interface StabilityFrame {
  key: string;
  valid: boolean;
  nowMs: number;
}

export interface StabilityResult {
  locked: boolean;
  progress: number;
  required: number;
}

/**
 * Pure hands-free stability gate: locks after `requiredFrames` consecutive identical
 * valid keys, with optional cooldown and duplicate-key rejection after a lock.
 */
export class StabilityTracker {
  readonly requiredFrames: number;
  private lastKey = "";
  private streak = 0;
  private cooldownUntilMs = 0;
  private blockedKey: string | null = null;

  constructor(requiredFrames = 5) {
    this.requiredFrames = Math.max(1, requiredFrames);
  }

  pushFrame({ key, valid, nowMs }: StabilityFrame): StabilityResult {
    if (!valid || !key || nowMs < this.cooldownUntilMs) {
      this.lastKey = "";
      this.streak = 0;
      return { locked: false, progress: 0, required: this.requiredFrames };
    }

    if (this.blockedKey !== null && key === this.blockedKey) {
      this.lastKey = "";
      this.streak = 0;
      return { locked: false, progress: 0, required: this.requiredFrames };
    }

    if (key === this.lastKey) {
      this.streak += 1;
    } else {
      this.lastKey = key;
      this.streak = 1;
    }

    if (this.streak >= this.requiredFrames) {
      return {
        locked: true,
        progress: this.requiredFrames,
        required: this.requiredFrames,
      };
    }

    return {
      locked: false,
      progress: this.streak,
      required: this.requiredFrames,
    };
  }

  markLocked(
    key: string,
    nowMs: number,
    cooldownMs: number,
    requireDifferentKey = true
  ): void {
    this.lastKey = "";
    this.streak = 0;
    this.cooldownUntilMs = nowMs + cooldownMs;
    this.blockedKey = requireDifferentKey ? key : null;
  }

  reset(): void {
    this.lastKey = "";
    this.streak = 0;
    this.cooldownUntilMs = 0;
    this.blockedKey = null;
  }
}

export type RearmState = "ready" | "locked" | "rearmed";

export interface AutoRearmOptions {
  absenceMs?: number;
  overrideCooldownMs?: number;
  overrideFrames?: number;
}

export interface PresenceResult {
  justRearmed: boolean;
  state: RearmState;
}

/**
 * Hands-free re-arming gate for the Alg Scanner:
 * - While locked, tolerates brief tracking dropouts (< absenceMs) while turning the cube.
 * - After continuous absence >= absenceMs, transitions to "rearmed" so the next cube
 *   locks immediately in 3 frames (while the caller keeps the previous alg card readable).
 * - While still in frame, allows switching to a different case via pushInFrameOverride
 *   after overrideCooldownMs + overrideFrames consecutive identical frames.
 */
export class AutoRearmGate {
  readonly absenceMs: number;
  readonly overrideCooldownMs: number;
  readonly overrideFrames: number;

  private _state: RearmState = "ready";
  private _lockedKey: string | null = null;
  private absentSinceMs: number | null = null;
  private readonly overrideTracker: StabilityTracker;

  constructor(options: AutoRearmOptions = {}) {
    this.absenceMs = Math.max(0, options.absenceMs ?? 800);
    this.overrideCooldownMs = Math.max(0, options.overrideCooldownMs ?? 2000);
    this.overrideFrames = Math.max(1, options.overrideFrames ?? 6);
    this.overrideTracker = new StabilityTracker(this.overrideFrames);
  }

  get state(): RearmState {
    return this._state;
  }

  get lockedKey(): string | null {
    return this._lockedKey;
  }

  markLocked(key: string, nowMs: number): void {
    this._state = "locked";
    this._lockedKey = key;
    this.absentSinceMs = null;
    this.overrideTracker.markLocked(key, nowMs, this.overrideCooldownMs, true);
  }

  reportPresence(cubeVisible: boolean, nowMs: number): PresenceResult {
    if (this._state !== "locked") {
      return { justRearmed: false, state: this._state };
    }
    if (cubeVisible) {
      this.absentSinceMs = null;
      return { justRearmed: false, state: "locked" };
    }
    if (this.absentSinceMs === null) {
      this.absentSinceMs = nowMs;
    }
    this.overrideTracker.pushFrame({ key: "", valid: false, nowMs });
    if (nowMs - this.absentSinceMs >= this.absenceMs) {
      this._state = "rearmed";
      this._lockedKey = null;
      this.absentSinceMs = null;
      this.overrideTracker.reset();
      return { justRearmed: true, state: "rearmed" };
    }
    return { justRearmed: false, state: "locked" };
  }

  pushInFrameOverride(frame: StabilityFrame): StabilityResult {
    if (this._state !== "locked") {
      return { locked: false, progress: 0, required: this.overrideFrames };
    }
    return this.overrideTracker.pushFrame(frame);
  }

  reset(): void {
    this._state = "ready";
    this._lockedKey = null;
    this.absentSinceMs = null;
    this.overrideTracker.reset();
  }
}
