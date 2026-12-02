import { describe, expect, it } from "vitest";
import { StabilityTracker } from "@/lib/vision/stability";

describe("hands-free StabilityTracker", () => {
  it("locks only after 5 consecutive identical valid frames and resets on flicker", () => {
    const tracker = new StabilityTracker(5);
    expect(tracker.pushFrame({ key: "A", valid: true, nowMs: 100 })).toEqual({
      locked: false,
      progress: 1,
      required: 5,
    });
    expect(tracker.pushFrame({ key: "A", valid: true, nowMs: 200 }).progress).toBe(2);
    // Flicker to invalid resets progress
    expect(tracker.pushFrame({ key: "A", valid: false, nowMs: 300 })).toEqual({
      locked: false,
      progress: 0,
      required: 5,
    });

    for (let i = 1; i <= 4; i++) {
      const r = tracker.pushFrame({ key: "B", valid: true, nowMs: 300 + i * 100 });
      expect(r.locked).toBe(false);
      expect(r.progress).toBe(i);
    }
    expect(tracker.pushFrame({ key: "B", valid: true, nowMs: 800 })).toEqual({
      locked: true,
      progress: 5,
      required: 5,
    });
  });

  it("enforces cooldown and blocks re-locking the identical key after markLocked", () => {
    const tracker = new StabilityTracker(5);
    tracker.markLocked("SHOT1", 1000, 700, true);

    // During 700ms cooldown, even a different key cannot progress
    expect(tracker.pushFrame({ key: "SHOT2", valid: true, nowMs: 1500 })).toEqual({
      locked: false,
      progress: 0,
      required: 5,
    });

    // After cooldown, the SAME key ("SHOT1") must never re-lock (prevents Shot 2 double-capture)
    for (let i = 0; i < 6; i++) {
      const r = tracker.pushFrame({ key: "SHOT1", valid: true, nowMs: 1800 + i * 100 });
      expect(r.locked).toBe(false);
      expect(r.progress).toBe(0);
    }

    // A DIFFERENT key ("SHOT2") after cooldown locks cleanly in 5 frames
    for (let i = 0; i < 4; i++) {
      expect(
        tracker.pushFrame({ key: "SHOT2", valid: true, nowMs: 2500 + i * 100 }).locked
      ).toBe(false);
    }
    expect(tracker.pushFrame({ key: "SHOT2", valid: true, nowMs: 2900 }).locked).toBe(
      true
    );
  });
});
