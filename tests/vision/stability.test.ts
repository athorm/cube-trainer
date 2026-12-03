import { describe, expect, it } from "vitest";
import { AutoRearmGate, StabilityTracker } from "@/lib/vision/stability";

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

describe("AutoRearmGate", () => {
  it("ignores brief tracking dropouts (< 800ms) and resets the absence clock when cube returns", () => {
    const gate = new AutoRearmGate({
      absenceMs: 800,
      overrideCooldownMs: 2000,
      overrideFrames: 6,
    });
    gate.markLocked("PLL:pll-na:0", 1000);
    expect(gate.state).toBe("locked");

    // 700ms absence — still locked
    expect(gate.reportPresence(false, 1100)).toEqual({
      justRearmed: false,
      state: "locked",
    });
    expect(gate.reportPresence(false, 1800)).toEqual({
      justRearmed: false,
      state: "locked",
    });

    // Cube briefly reappears at 1850ms — resets absence clock
    expect(gate.reportPresence(true, 1850)).toEqual({
      justRearmed: false,
      state: "locked",
    });

    // Another 750ms absence after reappearing — still locked (not cumulative with earlier 700ms)
    expect(gate.reportPresence(false, 1900)).toEqual({
      justRearmed: false,
      state: "locked",
    });
    expect(gate.reportPresence(false, 2650)).toEqual({
      justRearmed: false,
      state: "locked",
    });
  });

  it("transitions to rearmed after >= 800ms continuous absence and clears lockedKey", () => {
    const gate = new AutoRearmGate();
    gate.markLocked("PLL:pll-na:0", 1000);

    expect(gate.reportPresence(false, 1200)).toEqual({
      justRearmed: false,
      state: "locked",
    });
    expect(gate.reportPresence(false, 2000)).toEqual({
      justRearmed: true,
      state: "rearmed",
    });
    expect(gate.state).toBe("rearmed");
    expect(gate.lockedKey).toBeNull();

    // Subsequent absence ticks do not fire justRearmed twice
    expect(gate.reportPresence(false, 2500)).toEqual({
      justRearmed: false,
      state: "rearmed",
    });

    // Holding the same case again after rearm locks cleanly via markLocked
    gate.markLocked("PLL:pll-na:0", 2700);
    expect(gate.state).toBe("locked");
    expect(gate.lockedKey).toBe("PLL:pll-na:0");
  });

  it("enforces 2000ms cooldown, rejects identical lockedKey, and requires 6 frames for in-frame override", () => {
    const gate = new AutoRearmGate();
    gate.markLocked("PLL:pll-na:0", 1000);

    // During 2000ms cooldown, even a different key makes zero progress
    expect(
      gate.pushInFrameOverride({ key: "OLL:oll-27:0", valid: true, nowMs: 2500 })
    ).toEqual({ locked: false, progress: 0, required: 6 });

    // After cooldown, the SAME locked key is still rejected
    for (let i = 0; i < 7; i++) {
      expect(
        gate.pushInFrameOverride({
          key: "PLL:pll-na:0",
          valid: true,
          nowMs: 3100 + i * 70,
        })
      ).toEqual({ locked: false, progress: 0, required: 6 });
    }

    // A DIFFERENT key after cooldown locks on the 6th consecutive frame
    for (let i = 1; i <= 5; i++) {
      expect(
        gate.pushInFrameOverride({
          key: "OLL:oll-27:0",
          valid: true,
          nowMs: 4000 + i * 70,
        })
      ).toEqual({ locked: false, progress: i, required: 6 });
    }
    expect(
      gate.pushInFrameOverride({
        key: "OLL:oll-27:0",
        valid: true,
        nowMs: 4420,
      })
    ).toEqual({ locked: true, progress: 6, required: 6 });
  });

  it("resets back to ready cleanly", () => {
    const gate = new AutoRearmGate();
    gate.markLocked("F2L:f2l-01:0:F", 1000);
    gate.reset();
    expect(gate.state).toBe("ready");
    expect(gate.lockedKey).toBeNull();
    expect(gate.reportPresence(false, 5000)).toEqual({
      justRearmed: false,
      state: "ready",
    });
  });
});
