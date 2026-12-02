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

  it("recognizes all 57 Full OLLs from a SINGLE glance at ANY of the 12 Yellow-corner views (no rotation needed)", () => {
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const wcaState = alignCentersToHome(
        getStateFromMoves(`z2 ${invertMoves(c.algs[0])} z2`),
        "F"
      );
      const z2Setup = applyMoves(wcaState, "z2");

      for (const h of YELLOW_CORNER_HYPOTHESES) {
        const obs = decodeObservationToPartialZ2(
          simulateReaderProbs(wcaState, h),
          ALL_INSIDE
        );
        expect(obs, `decode failed for OLL ${c.id} h=${h}`).not.toBeNull();

        const match = matchPartialCube(obs!.partial, "OLL", "full", obs!.frontFace);
        expect(match?.algCase.id, `1-glance OLL ${c.id} h=${h}`).toBe(c.id);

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
          isOLLSolved(solved),
          `1-glance OLL ${c.id} h=${h} front=${obs!.frontFace} preAuf="${match!.preAuf}"`
        ).toBe(true);
      }
    }
  });

  it("classifies red/orange split-probability tiles accurately as non-yellow for OLL", () => {
    // Take OLL 27 (Sune) and split probability on non-yellow side stickers (0.42 red + 0.44 orange, 0.01 yellow)
    const sune = getAlgCasesBySet("OLL", "full").find((x) => x.id === "oll-27")!;
    const wcaState = alignCentersToHome(
      getStateFromMoves(`z2 ${invertMoves(sune.algs[0])} z2`),
      "F"
    );
    const h = YELLOW_CORNER_HYPOTHESES[0];
    const probs = simulateReaderProbs(wcaState, h);
    const cells = CELLS[h];
    for (let n = 0; n < 27; n++) {
      // Leave centers high-confidence, split probability on all non-yellow non-center stickers
      if (n === 4 || n === 13 || n === 22) continue;
      if (wcaState[cells[n]] !== "D") {
        probs[n * 7 + 0] = 0.03;
        probs[n * 7 + 1] = 0.43; // Red
        probs[n * 7 + 2] = 0.04;
        probs[n * 7 + 3] = 0.01; // Yellow (very low!)
        probs[n * 7 + 4] = 0.44; // Orange (split with red, both < 0.45!)
        probs[n * 7 + 5] = 0.03;
        probs[n * 7 + 6] = 0.02;
      }
    }

    const obs = decodeObservationToPartialZ2(probs, ALL_INSIDE);
    expect(obs).not.toBeNull();
    const match = matchPartialCube(obs!.partial, "OLL", "full", obs!.frontFace);
    expect(match?.algCase.id).toBe("oll-27");
  });

  it("treats white-glare confusion on U-layer Yellow tiles as Yellow in OLL mode", () => {
    const sune = getAlgCasesBySet("OLL", "full").find((x) => x.id === "oll-27")!;
    const wcaState = alignCentersToHome(
      getStateFromMoves(`z2 ${invertMoves(sune.algs[0])} z2`),
      "F"
    );
    const h = YELLOW_CORNER_HYPOTHESES[0];
    const probs = simulateReaderProbs(wcaState, h);
    const cells = CELLS[h];
    // Simulate harsh glare on Yellow non-center tiles (White 0.48, Yellow 0.39)
    for (let n = 0; n < 27; n++) {
      if (n === 4 || n === 13 || n === 22) continue;
      if (wcaState[cells[n]] === "D") {
        probs[n * 7 + 0] = 0.48; // White glare
        probs[n * 7 + 1] = 0.02;
        probs[n * 7 + 2] = 0.02;
        probs[n * 7 + 3] = 0.39; // Yellow
        probs[n * 7 + 4] = 0.03;
        probs[n * 7 + 5] = 0.03;
        probs[n * 7 + 6] = 0.03;
      }
    }

    const obs = decodeObservationToPartialZ2(probs, ALL_INSIDE);
    expect(obs).not.toBeNull();
    const match = matchPartialCube(obs!.partial, "OLL", "full", obs!.frontFace);
    expect(match?.algCase.id).toBe("oll-27");
  });
});
