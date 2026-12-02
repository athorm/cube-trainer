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
