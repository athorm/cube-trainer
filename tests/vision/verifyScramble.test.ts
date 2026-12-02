import { describe, expect, it } from "vitest";
import { getStateFromMoves } from "@/lib/cube/engine";
import { verifyScannedScramble } from "@/lib/vision/verifyScramble";

describe("verifyScannedScramble", () => {
  it("matches exact 54/54 WCA scramble state with zero diffs", () => {
    const scramble = "R U R' F' D2 L B' U2 R2 F2";
    const scanned = getStateFromMoves(scramble);
    const result = verifyScannedScramble(scanned, scramble);

    expect(result.matched).toBe(true);
    expect(result.diffIndices).toEqual([]);
    expect(result.diffFaces).toEqual([]);
  });

  it("detects an off-by-one scramble mistake and reports exact differing stickers and faces", () => {
    const scramble = "R U R' F' D2 L B' U2 R2 F2";
    const wrongScanned = getStateFromMoves("R U R' F' D2 L B' U2 R2 F");
    const result = verifyScannedScramble(wrongScanned, scramble);

    expect(result.matched).toBe(false);
    expect(result.diffIndices.length).toBeGreaterThan(0);
    // An F vs F2 mistake affects stickers on U, R, D, L (and F if non-uniform)
    expect(result.diffFaces.length).toBeGreaterThanOrEqual(4);
    for (const idx of result.diffIndices) {
      expect(result.scanned[idx]).not.toBe(result.expected[idx]);
    }
  });
});
