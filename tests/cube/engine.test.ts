import { describe, expect, it } from "vitest";
import {
  SOLVED_STATE,
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isF2LSolved,
  isOLLSolved,
  isPLLSolvedUpToAUF,
  isValidAlg,
  parseMoves,
} from "@/lib/cube/engine";

describe("3x3 cube state engine", () => {
  it("satisfies fundamental group identities and preserves 9 stickers per color", () => {
    expect(getStateFromMoves("R R R R")).toEqual(SOLVED_STATE);
    expect(
      getStateFromMoves(
        "R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'"
      )
    ).toEqual(SOLVED_STATE);
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    expect(getStateFromMoves(`${tPerm} ${tPerm}`)).toEqual(SOLVED_STATE);

    const scrambled = getStateFromMoves("R U2 D' B' L2 F R' U D2 B L'");
    for (const face of ["U", "R", "F", "D", "L", "B"] as const) {
      expect(scrambled.filter((c) => c === face)).toHaveLength(9);
    }
  });

  it("supports wide moves, slice moves, and cube rotations consistently", () => {
    expect(getStateFromMoves("r L' x'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("Rw L' x'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("M R' L x")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("E U' D y")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("S F B' z'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("u D' y'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("f B' z'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("l R' x")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("d U' y")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("b F' z")).toEqual(SOLVED_STATE);
  });

  it("inverts algorithms so alg + invert(alg) returns solved", () => {
    const alg = "r U R' U' M U R U' R'";
    const inv = invertMoves(alg);
    expect(getStateFromMoves(`${alg} ${inv}`)).toEqual(SOLVED_STATE);
    expect(getStateFromMoves(`${inv} ${alg}`)).toEqual(SOLVED_STATE);
  });

  it("rejects invalid move notation cleanly", () => {
    expect(isValidAlg("R U R' U'")).toBe(true);
    expect(isValidAlg("(R U R' U') R' F R F'")).toBe(true);
    expect(isValidAlg("((R U) R')")).toBe(true);
    expect(isValidAlg("R Q X2")).toBe(false);
    expect(isValidAlg("[R U]")).toBe(false);
    expect(isValidAlg("(R U")).toBe(false);
    expect(isValidAlg("R U)")).toBe(false);
    expect(() => parseMoves("R Q X2")).toThrow(/invalid move/i);
    expect(() => parseMoves("[R U]")).toThrow(/invalid/i);
    expect(() => parseMoves("(R U")).toThrow(/unbalanced/i);
  });

  it("evaluates OLL, PLL (up to AUF), and F2L solved predicates accurately", () => {
    const sune = "R U R' U R U2 R'";
    const suneSetup = getStateFromMoves(invertMoves(sune));
    expect(isOLLSolved(suneSetup)).toBe(false);
    expect(isF2LSolved(suneSetup)).toBe(true);
    expect(isOLLSolved(applyMoves(suneSetup, sune))).toBe(true);

    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    expect(isPLLSolvedUpToAUF(getStateFromMoves("U"))).toBe(true);
    expect(isPLLSolvedUpToAUF(getStateFromMoves(tPerm))).toBe(false);
  });
});
