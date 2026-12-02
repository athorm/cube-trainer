import { describe, expect, it } from "vitest";
import { getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isOLLSolved,
  isPLLSolvedUpToAUF,
} from "@/lib/cube/engine";
import {
  CELLS,
  decodeObservationToPartialZ2,
  matchPartialCube,
  mergePartialCubes,
  type PartialCubeZ2,
} from "@/lib/vision/onnxCube";
import type { CubeState54, FaceColor } from "@/types/cube";

const WCA_FACE_INDEX: Record<FaceColor, number> = {
  U: 0,
  R: 1,
  F: 2,
  D: 3,
  L: 4,
  B: 5,
};

/**
 * Simulates the 27x7 softmax probability output of cubecheck's reader-3.onnx
 * for a given WCA 54-sticker state viewed from orientation hypothesis `h`.
 */
function simulateReaderProbs(wcaState: CubeState54, h: number): Float32Array {
  const probs = new Float32Array(27 * 7);
  const cells = CELLS[h];
  for (let n = 0; n < 27; n++) {
    const colorIdx = WCA_FACE_INDEX[wcaState[cells[n]]];
    for (let c = 0; c < 7; c++) {
      probs[n * 7 + c] = c === colorIdx ? 0.94 : 0.01;
    }
  }
  return probs;
}

function alignCentersToHome(state: CubeState54, frontColor: FaceColor): CubeState54 {
  let s = state;
  for (let k = 0; k < 4; k++) {
    if (s[22] === frontColor) return s;
    s = applyMoves(s, "y");
  }
  return s;
}

const ALL_INSIDE = Array<boolean>(27).fill(true);

// Find all orientation hypotheses h where Yellow (D face, facelet 31) is one of the 3 visible centers
const YELLOW_CORNER_HYPOTHESES = CELLS.map((cells, h) => ({ cells, h }))
  .filter(({ cells }) => [cells[4], cells[13], cells[22]].includes(31))
  .map(({ h }) => h);

describe("ONNX 24-orientation decoder and partial-cube OLL/PLL matcher", () => {
  it("has 24 distinct orientation hypotheses with 12 showing the Yellow (D) corner", () => {
    expect(CELLS).toHaveLength(24);
    expect(YELLOW_CORNER_HYPOTHESES).toHaveLength(12);
  });

  it("recognizes all 21 PLLs from a single glance at ANY of the 12 Yellow-corner views", () => {
    for (const c of PLL_CASES) {
      // Build a real WCA cube (White U, Yellow D, Green F) with the PLL set up on Yellow D:
      const wcaState = alignCentersToHome(
        getStateFromMoves(`z2 ${invertMoves(c.algs[0])} z2`),
        "F"
      );
      const z2Setup = applyMoves(wcaState, "z2");

      // Test all 4 distinct Yellow corners (every 3rd hypothesis rotates which face is image face 0)
      for (const h of YELLOW_CORNER_HYPOTHESES) {
        const probs = simulateReaderProbs(wcaState, h);
        const obs = decodeObservationToPartialZ2(probs, ALL_INSIDE);
        expect(obs, `decode failed for ${c.id} h=${h}`).not.toBeNull();

        const match = matchPartialCube(obs!.partial, "PLL", "full", obs!.frontFace);
        expect(match?.algCase.id, `PLL ${c.id} h=${h}`).toBe(c.id);

        // Verify executing preAuf + alg from the cube held with Yellow U and `frontFace` in front solves PLL
        const yToFront =
          obs!.frontFace === "F"
            ? ""
            : obs!.frontFace === "R"
              ? "y"
              : obs!.frontFace === "B"
                ? "y2"
                : "y'";
        const holdState = yToFront ? applyMoves(z2Setup, yToFront) : z2Setup;
        const solved = applyMoves(
          holdState,
          `${match!.preAuf} ${match!.algCase.algs[0]}`.trim()
        );
        expect(
          isPLLSolvedUpToAUF(solved),
          `PLL ${c.id} h=${h} front=${obs!.frontFace} preAuf="${match!.preAuf}"`
        ).toBe(true);
      }
    }
  });

  it("accumulates 2 opposite Yellow-corner glances to recognize all 57 Full OLLs with accurate preAuf", () => {
    // Pick two opposite Yellow-corner hypotheses: one seeing F+R (Green+Orange in z2), one seeing B+L (Blue+Red in z2)
    // In WCA, z2's (F, R) are WCA (F=22, L=40) and z2's (B, L) are WCA (B=49, R=13).
    const hFR = CELLS.findIndex((cells) => {
      const ctrs = [cells[4], cells[13], cells[22]];
      return ctrs.includes(31) && ctrs.includes(22) && ctrs.includes(40);
    });
    const hBL = CELLS.findIndex((cells) => {
      const ctrs = [cells[4], cells[13], cells[22]];
      return ctrs.includes(31) && ctrs.includes(49) && ctrs.includes(13);
    });
    expect(hFR).toBeGreaterThanOrEqual(0);
    expect(hBL).toBeGreaterThanOrEqual(0);

    for (const c of getAlgCasesBySet("OLL", "full")) {
      const wcaState = alignCentersToHome(
        getStateFromMoves(`z2 ${invertMoves(c.algs[0])} z2`),
        "F"
      );
      const z2Setup = applyMoves(wcaState, "z2");

      const obs1 = decodeObservationToPartialZ2(
        simulateReaderProbs(wcaState, hFR),
        ALL_INSIDE
      )!;
      const obs2 = decodeObservationToPartialZ2(
        simulateReaderProbs(wcaState, hBL),
        ALL_INSIDE
      )!;

      const merged: PartialCubeZ2 = mergePartialCubes(obs1.partial, obs2.partial);
      const match = matchPartialCube(merged, "OLL", "full", obs2.frontFace);
      expect(match?.algCase.id, `OLL ${c.id}`).toBe(c.id);

      const yToFront =
        obs2.frontFace === "F"
          ? ""
          : obs2.frontFace === "R"
            ? "y"
            : obs2.frontFace === "B"
              ? "y2"
              : "y'";
      const holdState = yToFront ? applyMoves(z2Setup, yToFront) : z2Setup;
      const solved = applyMoves(
        holdState,
        `${match!.preAuf} ${match!.algCase.algs[0]}`.trim()
      );
      expect(
        isOLLSolved(solved),
        `OLL ${c.id} front=${obs2.frontFace} preAuf="${match!.preAuf}"`
      ).toBe(true);
    }
  });
});
