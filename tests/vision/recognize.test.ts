import { describe, expect, it } from "vitest";
import { getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isOLLSolved,
  isPLLSolvedUpToAUF,
} from "@/lib/cube/engine";
import type { CubeColorName } from "@/lib/vision/color";
import {
  recognizeF2LPose,
  recognizeScannedEOLL,
  recognizeScannedOLL,
  recognizeScannedPLL,
} from "@/lib/vision/recognize";
import type { CubeState54, FaceColor } from "@/types/cube";

const FACE_TO_Z2_COLOR: Record<FaceColor, CubeColorName> = {
  U: "yellow",
  D: "white",
  F: "green",
  R: "orange",
  B: "blue",
  L: "red",
};

function toColors(state: CubeState54, indices: readonly number[]): CubeColorName[] {
  return indices.map((i) => FACE_TO_Z2_COLOR[state[i]]);
}

const AUF_MOVES = ["", "U", "U2", "U'"] as const;
const Y_ROTATIONS = ["", "y", "y2", "y'"] as const;

describe("scanned sticker recognition adapter", () => {
  it("recognizes all 21 PLLs across all 4 AUFs and all 4 front-face y-rotations with actionable preAuf", () => {
    for (const c of PLL_CASES) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (const yRot of Y_ROTATIONS) {
        const rotated = yRot ? applyMoves(baseSetup, yRot) : baseSetup;
        for (const auf of AUF_MOVES) {
          const state = auf ? applyMoves(rotated, auf) : rotated;
          const frontTop3 = toColors(state, [18, 19, 20]);
          const rightTop3 = toColors(state, [9, 10, 11]);
          const match = recognizeScannedPLL(frontTop3, rightTop3);
          expect(match?.algCase.id, `${c.id} y="${yRot}" auf="${auf}"`).toBe(c.id);

          const solved = applyMoves(
            state,
            `${match!.preAuf} ${match!.algCase.algs[0]}`.trim()
          );
          expect(
            isPLLSolvedUpToAUF(solved),
            `${c.id} preAuf "${match!.preAuf}" failed to solve PLL`
          ).toBe(true);
        }
      }
    }
  });

  it("recognizes all 57 Full OLLs across all 4 AUFs in both Shot-1 and post-y2 Shot-2 holds", () => {
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (const auf of AUF_MOVES) {
        const shot1State = auf ? applyMoves(baseSetup, auf) : baseSetup;
        const shot2State = applyMoves(shot1State, "y2");

        const payload = {
          u9: toColors(shot1State, [0, 1, 2, 3, 4, 5, 6, 7, 8]),
          frontTop3: toColors(shot1State, [18, 19, 20]),
          rightTop3: toColors(shot1State, [9, 10, 11]),
          // After y2, the cube's original B and L faces sit in the guide's Front and Right slots
          backTop3: toColors(shot2State, [18, 19, 20]),
          leftTop3: toColors(shot2State, [9, 10, 11]),
        };

        // Manual / Shot-1 frame
        const matchShot1 = recognizeScannedOLL({ ...payload, fromShot2Hold: false });
        expect(matchShot1?.algCase.id, `Shot1 ${c.id} auf="${auf}"`).toBe(c.id);
        expect(
          isOLLSolved(
            applyMoves(
              shot1State,
              `${matchShot1!.preAuf} ${matchShot1!.algCase.algs[0]}`.trim()
            )
          ),
          `Shot1 ${c.id} preAuf "${matchShot1!.preAuf}" failed`
        ).toBe(true);

        // Live 2-shot post-y2 hold frame
        const matchShot2 = recognizeScannedOLL({ ...payload, fromShot2Hold: true });
        expect(matchShot2?.algCase.id, `Shot2 ${c.id} auf="${auf}"`).toBe(c.id);
        expect(
          isOLLSolved(
            applyMoves(
              shot2State,
              `${matchShot2!.preAuf} ${matchShot2!.algCase.algs[0]}`.trim()
            )
          ),
          `Shot2 ${c.id} preAuf "${matchShot2!.preAuf}" failed`
        ).toBe(true);
      }
    }
  });

  it("recognizes all 3 2-Look EOLL shapes and returns null when edges are already oriented", () => {
    const dotU: CubeColorName[] = [
      "red", "green", "blue",
      "orange", "yellow", "red",
      "green", "blue", "orange",
    ];
    expect(recognizeScannedEOLL(dotU)?.algCase.id).toBe("oll-eoll-dot");

    const lineHorizU: CubeColorName[] = [
      "red", "green", "blue",
      "yellow", "yellow", "yellow",
      "green", "blue", "orange",
    ];
    expect(recognizeScannedEOLL(lineHorizU)?.algCase.id).toBe("oll-eoll-line");

    const lShapeU: CubeColorName[] = [
      "red", "yellow", "blue",
      "yellow", "yellow", "red",
      "green", "blue", "orange",
    ];
    expect(recognizeScannedEOLL(lShapeU)?.algCase.id).toBe("oll-eoll-l");

    const crossU: CubeColorName[] = [
      "red", "yellow", "blue",
      "yellow", "yellow", "yellow",
      "green", "yellow", "orange",
    ];
    expect(recognizeScannedEOLL(crossU)).toBeNull();
  });

  it("rejects invalid or impossible scanned sticker combos cleanly", () => {
    // Yellow sticker in PLL side row is invalid
    expect(
      recognizeScannedPLL(["yellow", "green", "green"], ["orange", "orange", "orange"])
    ).toBeNull();
    // Solved U-layer (all 6 matching sides) is not an unsolved PLL case
    expect(
      recognizeScannedPLL(["green", "green", "green"], ["orange", "orange", "orange"])
    ).toBeNull();
  });

  it("recognizes F2L cases from explicit corner and edge poses", () => {
    // F2L 4 (R U R') base setup has corner at UFR:1 (D facing R) and edge at UB:0 (F facing U)
    const match = recognizeF2LPose(
      { slot: "UFR", ori: 1 },
      { slot: "UB", ori: 0 }
    );
    expect(match?.algCase.id).toBe("f2l-04");
    expect(match?.preAuf).toBe("");

    // Solved FR slot returns null
    expect(
      recognizeF2LPose({ slot: "DFR", ori: 0 }, { slot: "FR", ori: 0 })
    ).toBeNull();
  });
});
