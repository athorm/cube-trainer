import { describe, expect, it } from "vitest";
import { F2L_CASES, getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isF2LSolved,
} from "@/lib/cube/engine";
import {
  getF2LFingerprint,
  recognizeF2L,
  recognizeOLL,
  recognizeOLL1Corner,
  recognizePLL,
  recognizePLL2Side,
} from "@/lib/cube/fingerprints";

const AUF_MOVES = ["", "U", "U2", "U'"] as const;
const PRE_AUF_MOVES = ["", "U'", "U2", "U"] as const;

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

  it("uniquely recognizes all 41 F2L cases across all 4 AUFs (149 unique states, zero collisions)", () => {
    const seen = new Set<string>();
    for (const c of F2L_CASES) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (let auf = 0; auf < 4; auf++) {
        const state = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
        const fp = getF2LFingerprint(state);
        expect(fp, `${c.id} AUF ${auf} fp`).not.toBeNull();
        seen.add(fp!);

        const match = recognizeF2L(state);
        expect(match?.caseId, `F2L ${c.id} AUF ${auf}`).toBe(c.id);
        const solved = applyMoves(
          state,
          `${PRE_AUF_MOVES[match!.auf]} ${c.algs[0]}`.trim()
        );
        expect(isF2LSolved(solved), `F2L ${c.id} AUF ${auf} solve check`).toBe(true);
      }
    }
    expect(seen.size).toBe(149);
  });
});
