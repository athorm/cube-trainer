import { describe, expect, it } from "vitest";
import { getStateFromMoves } from "@/lib/cube/engine";
import { CubeAccumulator } from "@/lib/vision/accumulator";
import { CELLS, hasBalancedFaceAreas, type Point } from "@/lib/vision/onnxCube";
import type { CubeState54, FaceColor } from "@/types/cube";

const WCA_FACE_INDEX: Record<FaceColor, number> = {
  U: 0,
  R: 1,
  F: 2,
  D: 3,
  L: 4,
  B: 5,
};

const ALL_INSIDE = Array<boolean>(27).fill(true);

function simulateProbs(
  wcaState: CubeState54,
  h: number,
  options: { confidence?: number; coveredCells?: number[]; wrongColor?: boolean } = {}
): Float32Array {
  const conf = options.confidence ?? 0.94;
  const covered = new Set(options.coveredCells ?? []);
  const probs = new Float32Array(27 * 7);
  const cells = CELLS[h];
  for (let n = 0; n < 27; n++) {
    if (covered.has(n)) {
      for (let c = 0; c < 6; c++) probs[n * 7 + c] = 0.05;
      probs[n * 7 + 6] = 0.7;
      continue;
    }
    const trueClass = WCA_FACE_INDEX[wcaState[cells[n]]];
    const targetClass = options.wrongColor && n !== 4 && n !== 13 && n !== 22
      ? (trueClass + 1) % 6
      : trueClass;
    const rest = (1 - conf) / 6;
    for (let c = 0; c < 7; c++) {
      probs[n * 7 + c] = c === targetClass ? conf : rest;
    }
  }
  return probs;
}

// Find two opposite corner hypotheses: one showing U+R+F (centers 4,13,22), one showing D+L+B (centers 31,40,49)
const URF_H = CELLS.findIndex((cells) => {
  const c = new Set([cells[4], cells[13], cells[22]]);
  return c.has(4) && c.has(13) && c.has(22);
});
const DLB_H = CELLS.findIndex((cells) => {
  const c = new Set([cells[4], cells[13], cells[22]]);
  return c.has(31) && c.has(40) && c.has(49);
});

describe("CubeAccumulator (54-sticker Bayesian multi-glance fusion)", () => {
  it("locks all 54 WCA stickers accurately from 2 opposite corners in 3 clean frames each", () => {
    const scramble = "R U R' U' F2 D' L2 B U2 R' F D2 L' U";
    const expected = getStateFromMoves(scramble);
    const acc = new CubeAccumulator();

    // Glance 1: U+R+F corner (3 frames)
    for (let i = 0; i < 3; i++) {
      const res = acc.pushFrame(simulateProbs(expected, URF_H), ALL_INSIDE);
      expect(res).not.toBeNull();
    }
    expect(acc.getFaceCoverage()).toEqual({
      U: true,
      R: true,
      F: true,
      D: false,
      L: false,
      B: false,
    });
    expect(acc.getStateWca().filter((v) => v !== null)).toHaveLength(27);
    expect(acc.getFullStateWca()).toBeNull();

    // Glance 2: D+L+B corner (3 frames)
    for (let i = 0; i < 3; i++) {
      const res = acc.pushFrame(simulateProbs(expected, DLB_H), ALL_INSIDE);
      expect(res).not.toBeNull();
    }
    expect(acc.getFaceCoverage()).toEqual({
      U: true,
      R: true,
      F: true,
      D: true,
      L: true,
      B: true,
    });
    expect(acc.getFullStateWca()).toEqual(expected);
  });

  it("resists a single blurry/wrong mid-turn frame without corrupting locked stickers", () => {
    const expected = getStateFromMoves("R U2 F' L D' B2");
    const acc = new CubeAccumulator();

    // 3 clean frames, 1 low-confidence wrong frame, 1 clean frame on each opposite corner
    acc.pushFrame(simulateProbs(expected, URF_H), ALL_INSIDE);
    acc.pushFrame(simulateProbs(expected, URF_H), ALL_INSIDE);
    acc.pushFrame(
      simulateProbs(expected, URF_H, { confidence: 0.45, wrongColor: true }),
      ALL_INSIDE
    );
    acc.pushFrame(simulateProbs(expected, URF_H), ALL_INSIDE);

    acc.pushFrame(simulateProbs(expected, DLB_H), ALL_INSIDE);
    acc.pushFrame(
      simulateProbs(expected, DLB_H, { confidence: 0.45, wrongColor: true }),
      ALL_INSIDE
    );
    acc.pushFrame(simulateProbs(expected, DLB_H), ALL_INSIDE);
    acc.pushFrame(simulateProbs(expected, DLB_H), ALL_INSIDE);

    expect(acc.getFullStateWca()).toEqual(expected);
  });

  it("ignores finger-covered stickers and resets cleanly", () => {
    const expected = getStateFromMoves("U R F D L B");
    const acc = new CubeAccumulator();

    // Cover cell 0 during 3 frames -> that facelet should NOT lock
    for (let i = 0; i < 3; i++) {
      acc.pushFrame(
        simulateProbs(expected, URF_H, { coveredCells: [0] }),
        ALL_INSIDE
      );
    }
    expect(acc.getFacelet(CELLS[URF_H][0])).toBeNull();

    // Reset clears everything
    acc.reset();
    expect(acc.getFaceCoverage()).toEqual({
      U: false,
      R: false,
      F: false,
      D: false,
      L: false,
      B: false,
    });
  });

  it("self-corrects Red/Orange lighting bias via exact global 8-per-color assignment even with unequal frame counts", () => {
    const expected = getStateFromMoves("R U R' U' F2 D' L2 B U2 R' F D2");
    const acc = new CubeAccumulator();

    // Observe Corner 1 (U+R+F) 20 times cleanly
    for (let i = 0; i < 20; i++) {
      acc.pushFrame(simulateProbs(expected, URF_H), ALL_INSIDE);
    }

    // Observe Corner 2 (D+L+B) 5 times, with 2 Orange (L=4) stickers biased slightly toward Red (R=1: 0.52 vs L=4: 0.44)
    const biasedProbs = simulateProbs(expected, DLB_H);
    const cells2 = CELLS[DLB_H];
    let biasedCount = 0;
    for (let n = 0; n < 27 && biasedCount < 2; n++) {
      if (n === 4 || n === 13 || n === 22) continue;
      if (expected[cells2[n]] === "L") {
        for (let c = 0; c < 7; c++) biasedProbs[n * 7 + c] = 0.008;
        biasedProbs[n * 7 + 1] = 0.52; // Red (slightly higher due to lighting!)
        biasedProbs[n * 7 + 4] = 0.44; // True Orange
        biasedCount += 1;
      }
    }
    expect(biasedCount).toBe(2);

    for (let i = 0; i < 5; i++) {
      acc.pushFrame(biasedProbs, ALL_INSIDE);
    }

    // Naive per-sticker argmax would have 10 Red / 6 Orange, but balanced global assignment recovers exact 54/54!
    expect(acc.getBalancedFullStateWca()).toEqual(expected);
  });

  it("rejects severely oblique grazing-angle cube projections via hasBalancedFaceAreas", () => {
    // Symmetric regular hexagon centered at (100,100), radius 60 -> all 3 faces equal area
    const regular: Point[] = [
      [100, 40],
      [152, 70],
      [152, 130],
      [100, 160],
      [48, 130],
      [48, 70],
      [100, 100],
    ];
    expect(hasBalancedFaceAreas(regular, 0.25)).toBe(true);

    // Squashed face 0 (grazing sliver when turning cube)
    const oblique: Point[] = [
      [100, 95],
      [152, 97],
      [152, 145],
      [100, 165],
      [48, 145],
      [48, 97],
      [100, 100],
    ];
    expect(hasBalancedFaceAreas(oblique, 0.25)).toBe(false);
  });
});
