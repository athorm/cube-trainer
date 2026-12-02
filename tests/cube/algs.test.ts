import { describe, expect, it } from "vitest";
import { F2L_CASES, getAlgCasesBySet, OLL_CASES, PLL_CASES } from "@/data/algs";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isF2LSolved,
  isOLLSolved,
  isPLLSolvedUpToAUF,
} from "@/lib/cube/engine";
import { getEOLLFingerprint } from "@/lib/cube/fingerprints";

describe("CFOP algorithm database integrity", () => {
  it("contains exact Full and 2-Look counts", () => {
    expect(getAlgCasesBySet("OLL", "full")).toHaveLength(57);
    expect(getAlgCasesBySet("OLL", "2look")).toHaveLength(10);
    expect(getAlgCasesBySet("PLL", "full")).toHaveLength(21);
    expect(getAlgCasesBySet("PLL", "2look")).toHaveLength(6);
    expect(getAlgCasesBySet("F2L", "full")).toHaveLength(41);
    expect(OLL_CASES.length).toBe(60);
    expect(PLL_CASES.length).toBe(21);
    expect(F2L_CASES.length).toBe(41);
  });

  it("verifies every Full OLL alg orients U and preserves F2L, and every EOLL alg orients all 4 U edges", () => {
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      expect(isF2LSolved(setup), `${c.id} setup broke F2L`).toBe(true);
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(isOLLSolved(after), `${c.id} alg "${alg}" did not solve OLL`).toBe(true);
      }
    }
    for (const c of OLL_CASES.filter((x) => x.group === "2-Look EOLL")) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(getEOLLFingerprint(after), `${c.id} alg "${alg}" did not orient U edges`).toBe("1111");
      }
    }
  });

  it("verifies every PLL alg solves its case up to AUF", () => {
    for (const c of PLL_CASES) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      expect(isOLLSolved(setup), `${c.id} setup broke OLL`).toBe(true);
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(isPLLSolvedUpToAUF(after), `${c.id} alg "${alg}" did not solve PLL`).toBe(true);
      }
    }
  });

  it("verifies every F2L alg solves all 4 F2L slots + cross from its setup", () => {
    for (const c of F2L_CASES) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(isF2LSolved(after), `${c.id} alg "${alg}" did not solve F2L`).toBe(true);
      }
    }
  });
});
