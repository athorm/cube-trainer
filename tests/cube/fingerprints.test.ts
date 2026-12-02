import { describe, expect, it } from "vitest";
import { getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import { applyMoves, getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import {
  recognizeOLL,
  recognizeOLL1Corner,
  recognizePLL,
  recognizePLL2Side,
} from "@/lib/cube/fingerprints";

const AUF_MOVES = ["", "U", "U2", "U'"] as const;

describe("deterministic case fingerprints", () => {
  it("uniquely recognizes all 57 Full OLL cases across all 4 AUFs (full 21-bit and 1-corner 15-bit)", () => {
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (let auf = 0; auf < 4; auf++) {
        const state = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
        const match = recognizeOLL(state);
        expect(match?.caseId, `21-bit ${c.id} at AUF ${auf}`).toBe(c.id);
        const match1 = recognizeOLL1Corner(state);
        expect(match1?.caseId, `15-bit 1-corner ${c.id} at AUF ${auf}`).toBe(c.id);
      }
    }
  });

  it("uniquely recognizes all 21 PLL cases (4-side and 2-side) across all 4 AUFs", () => {
    for (const c of PLL_CASES) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (let auf = 0; auf < 4; auf++) {
        const state = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
        expect(recognizePLL(state)?.caseId, `4-side ${c.id} AUF ${auf}`).toBe(c.id);
        expect(recognizePLL2Side(state)?.caseId, `2-side ${c.id} AUF ${auf}`).toBe(c.id);
      }
    }
  });
});
