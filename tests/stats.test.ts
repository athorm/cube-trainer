import { describe, expect, it } from "vitest";
import type { Solve } from "@/types/cube";
import {
  computeMo3,
  computeRollingSeries,
  computeSessionStats,
  computeTrimmedAverage,
  effectiveTimeMs,
  formatTimeMs,
} from "@/lib/stats";

const mkSolve = (
  timeMs: number,
  penalty: Solve["penalty"] = "none",
  i = 0
): Solve => ({
  id: `s-${i}`,
  sessionId: "sess-1",
  timeMs,
  penalty,
  scramble: "R U R' U'",
  createdAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
});

describe("WCA statistics and formatting", () => {
  it("formats centiseconds, minutes, +2, DNF, and null cleanly", () => {
    expect(formatTimeMs(0)).toBe("0.00");
    expect(formatTimeMs(12345)).toBe("12.34");
    expect(formatTimeMs(62340)).toBe("1:02.34");
    expect(formatTimeMs(14340, { penalty: "+2" })).toBe("14.34+");
    expect(formatTimeMs(10000, { penalty: "DNF" })).toBe("DNF");
    expect(formatTimeMs("DNF")).toBe("DNF");
    expect(formatTimeMs(null)).toBe("—");
  });

  it("applies +2 without mutating raw timeMs", () => {
    const s = mkSolve(10000, "+2");
    expect(effectiveTimeMs(s)).toBe(12000);
    expect(s.timeMs).toBe(10000);
    expect(effectiveTimeMs(mkSolve(10000, "DNF"))).toBeNull();
  });

  it("computes ao5 with 1 best / 1 worst trimmed and WCA DNF rules", () => {
    const solves = [10000, 12000, 11000, 15000, 9000].map((t, i) =>
      mkSolve(t, "none", i)
    );
    expect(computeTrimmedAverage(solves, 5)).toBe(11000);

    const oneDnf = [
      mkSolve(10000),
      mkSolve(12000),
      mkSolve(11000),
      mkSolve(9000),
      mkSolve(8000, "DNF"),
    ];
    expect(computeTrimmedAverage(oneDnf, 5)).toBe(11000);

    const twoDnf = [
      mkSolve(10000),
      mkSolve(12000),
      mkSolve(11000),
      mkSolve(9000, "DNF"),
      mkSolve(8000, "DNF"),
    ];
    expect(computeTrimmedAverage(twoDnf, 5)).toBe("DNF");
    expect(computeTrimmedAverage(solves.slice(0, 4), 5)).toBeNull();
  });

  it("computes mo3, ao100 (5% trim), session stats, and rolling series", () => {
    expect(computeMo3([mkSolve(10000), mkSolve(11000), mkSolve(12000)])).toBe(
      11000
    );
    expect(
      computeMo3([mkSolve(10000), mkSolve(11000, "DNF"), mkSolve(12000)])
    ).toBe("DNF");

    const hundred = Array.from({ length: 100 }, (_, i) =>
      mkSolve(i < 5 ? 5000 : i >= 95 ? 25000 : 12000, "none", i)
    );
    expect(computeTrimmedAverage(hundred, 100)).toBe(12000);

    const stats = computeSessionStats(hundred);
    expect(stats.count).toBe(100);
    expect(stats.bestSingle).toBe(5000);
    expect(stats.currentAo100).toBe(12000);

    const series = computeRollingSeries(hundred.slice(0, 12));
    expect(series).toHaveLength(12);
    expect(series[3].ao5).toBeNull();
    expect(series[4].ao5).toBe(5000);
    expect(series[11].ao12).not.toBeNull();
  });
});
