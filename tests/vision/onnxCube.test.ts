import { describe, expect, it } from "vitest";
import { F2L_CASES, getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isF2LSolved,
  isOLLSolved,
  isPLLSolvedUpToAUF,
} from "@/lib/cube/engine";
import { CubeAccumulator } from "@/lib/vision/accumulator";
import {
  buildCameraMatched3DPlayback,
  canAdvanceAutoStage,
  CELLS,
  classifyAutoStage,
  decodeObservationToPartialZ2,
  matchAutoLastLayer,
  matchPartialCube,
  type SideFace,
} from "@/lib/vision/onnxCube";
import { recognizeScannedF2L } from "@/lib/vision/recognize";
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

  it("recognizes all 41 F2L cases across all 4 slots and 12 Yellow-corner views (1-glance front, 2-glance back)", () => {
    const OPPOSITE_SIDE: Record<SideFace, SideFace> = {
      F: "B",
      R: "L",
      B: "F",
      L: "R",
    };

    // Group the 12 Yellow-corner hypotheses by which frontFace they expose
    const hypByFront: Record<SideFace, number[]> = { F: [], R: [], B: [], L: [] };
    const solvedWca = getStateFromMoves("");
    for (const h of YELLOW_CORNER_HYPOTHESES) {
      const obs = decodeObservationToPartialZ2(
        simulateReaderProbs(solvedWca, h),
        ALL_INSIDE
      );
      if (obs?.frontFace) hypByFront[obs.frontFace].push(h);
    }

    let oneGlanceCount = 0;
    let twoGlanceCount = 0;

    for (const c of F2L_CASES) {
      for (const ySetup of ["", "y", "y2", "y'"] as const) {
        // Set up case `c` in z2 (Yellow U) rotated by ySetup: the unsolved slot is at FR in `holdState`
        const holdState = getStateFromMoves(
          `z2 ${ySetup} ${invertMoves(c.algs[0])}`.trim()
        );
        // Align centers to canonical WCA (White=U, Green=F) to simulate the physical cube
        const wcaState = alignCentersToHome(applyMoves(holdState, "z2"), "F");
        // Find which canonical z2 SideFace corresponds to `holdState`'s Front center (`holdState[22]`)
        const z2Aligned = applyMoves(wcaState, "z2");
        const slot = (
          [
            ["F", 22],
            ["R", 13],
            ["B", 49],
            ["L", 40],
          ] as const
        ).find(([, idx]) => z2Aligned[idx] === holdState[22])![0];

        for (const h of hypByFront[slot]) {
          const acc = new CubeAccumulator();
          const probs1 = simulateReaderProbs(wcaState, h);
          let frame1 = null;
          for (let k = 0; k < 3; k++) {
            frame1 = acc.pushFrame(probs1, ALL_INSIDE);
          }
          expect(frame1?.frontFace).toBe(slot);

          let res = recognizeScannedF2L(acc.getStateZ2(), slot);
          if (res.status === "need_back_glimpse") {
            twoGlanceCount += 1;
            const oppH = hypByFront[OPPOSITE_SIDE[slot]][0];
            const probs2 = simulateReaderProbs(wcaState, oppH);
            for (let k = 0; k < 3; k++) {
              acc.pushFrame(probs2, ALL_INSIDE);
            }
            res = recognizeScannedF2L(acc.getStateZ2(), slot);
          } else {
            oneGlanceCount += 1;
          }

          expect(res.status, `F2L ${c.id} slot=${slot} h=${h}`).toBe("matched");
          if (res.status === "matched") {
            expect(res.match.algCase.id, `F2L ${c.id} slot=${slot} h=${h}`).toBe(c.id);
            const solved = applyMoves(
              holdState,
              `${res.match.preAuf} ${res.match.algCase.algs[0]}`.trim()
            );
            expect(
              isF2LSolved(solved),
              `F2L ${c.id} slot=${slot} preAuf="${res.match.preAuf}"`
            ).toBe(true);
          }
        }
      }
    }

    // Both 1-glance fast path and 2-glance back-glimpse path must be exercised
    expect(oneGlanceCount).toBeGreaterThan(0);
    expect(twoGlanceCount).toBeGreaterThan(0);
  });

  it("reports solved FR slot and trapped-in-other-slot F2L states cleanly", () => {
    const solvedWca = getStateFromMoves("");
    const accSolved = new CubeAccumulator();
    for (let k = 0; k < 3; k++) {
      accSolved.pushFrame(simulateReaderProbs(solvedWca, YELLOW_CORNER_HYPOTHESES[0]), ALL_INSIDE);
    }
    const obsSolved = decodeObservationToPartialZ2(
      simulateReaderProbs(solvedWca, YELLOW_CORNER_HYPOTHESES[0]),
      ALL_INSIDE
    )!;
    expect(recognizeScannedF2L(accSolved.getStateZ2(), obsSolved.frontFace!).status).toBe(
      "solved"
    );

    // Move the FR corner into the FL (DFL) slot via R U R' U' (to UFR) + L' U L (into DFL)
    const trappedWca = alignCentersToHome(
      getStateFromMoves("z2 R U R' U' L' U L z2"),
      "F"
    );
    const accTrapped = new CubeAccumulator();
    const fHyps = YELLOW_CORNER_HYPOTHESES.filter(
      (h) =>
        decodeObservationToPartialZ2(simulateReaderProbs(trappedWca, h), ALL_INSIDE)
          ?.frontFace === "F"
    );
    for (let k = 0; k < 3; k++) {
      accTrapped.pushFrame(simulateReaderProbs(trappedWca, fHyps[0]), ALL_INSIDE);
    }
    // Check across all 6 faces (or 1 glance if U0/U1/U3 already rule out back)
    const bHyps = YELLOW_CORNER_HYPOTHESES.filter(
      (h) =>
        decodeObservationToPartialZ2(simulateReaderProbs(trappedWca, h), ALL_INSIDE)
          ?.frontFace === "B"
    );
    for (let k = 0; k < 3; k++) {
      accTrapped.pushFrame(simulateReaderProbs(trappedWca, bHyps[0]), ALL_INSIDE);
    }
    expect(recognizeScannedF2L(accTrapped.getStateZ2(), "F").status).toBe(
      "not_in_u_or_fr"
    );
  });

  it("auto-detects OLL vs PLL vs solved in one glance without manual mode switching", () => {
    const h = YELLOW_CORNER_HYPOTHESES[0];

    // All 57 OLLs -> auto-detected as stage "OLL"
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const wcaState = alignCentersToHome(
        getStateFromMoves(`z2 ${invertMoves(c.algs[0])} z2`),
        "F"
      );
      const obs = decodeObservationToPartialZ2(simulateReaderProbs(wcaState, h), ALL_INSIDE)!;
      const auto = matchAutoLastLayer(obs.partial, "full", obs.frontFace);
      expect(auto.status, `Auto OLL ${c.id}`).toBe("matched");
      if (auto.status === "matched") {
        expect(auto.stage).toBe("OLL");
        expect(auto.match.algCase.id).toBe(c.id);
      }
    }

    // All 21 PLLs -> auto-detected as stage "PLL"
    for (const c of PLL_CASES) {
      const wcaState = alignCentersToHome(
        getStateFromMoves(`z2 ${invertMoves(c.algs[0])} z2`),
        "F"
      );
      const obs = decodeObservationToPartialZ2(simulateReaderProbs(wcaState, h), ALL_INSIDE)!;
      const auto = matchAutoLastLayer(obs.partial, "full", obs.frontFace);
      expect(auto.status, `Auto PLL ${c.id}`).toBe("matched");
      if (auto.status === "matched") {
        expect(auto.stage).toBe("PLL");
        expect(auto.match.algCase.id).toBe(c.id);
      }
    }

    // Solved cube -> "solved"
    const solvedObs = decodeObservationToPartialZ2(
      simulateReaderProbs(getStateFromMoves(""), h),
      ALL_INSIDE
    )!;
    expect(matchAutoLastLayer(solvedObs.partial, "full", solvedObs.frontFace).status).toBe(
      "solved"
    );
  });

  it("enforces one-way stage progression (EOLL -> OLL -> PLL -> SOLVED) so mid-alg turns never overwrite a locked alg", () => {
    expect(classifyAutoStage("OLL", "2-Look EOLL")).toBe("EOLL");
    expect(classifyAutoStage("OLL", "OCLL")).toBe("OLL");
    expect(classifyAutoStage("PLL", "Adjacent Corner Swap")).toBe("PLL");

    // Unlocked accepts EOLL/OLL/PLL, ignores SOLVED
    expect(canAdvanceAutoStage(null, "EOLL")).toBe(true);
    expect(canAdvanceAutoStage(null, "OLL")).toBe(true);
    expect(canAdvanceAutoStage(null, "PLL")).toBe(true);
    expect(canAdvanceAutoStage(null, "SOLVED")).toBe(false);

    // Locked on EOLL: blocks random EOLL swaps, allows advancing to OLL/PLL/SOLVED
    expect(canAdvanceAutoStage("EOLL", "EOLL")).toBe(false);
    expect(canAdvanceAutoStage("EOLL", "OLL")).toBe(true);
    expect(canAdvanceAutoStage("EOLL", "PLL")).toBe(true);

    // Locked on OLL: blocks random OLL/EOLL mid-alg shapes, allows advancing to PLL/SOLVED
    expect(canAdvanceAutoStage("OLL", "EOLL")).toBe(false);
    expect(canAdvanceAutoStage("OLL", "OLL")).toBe(false);
    expect(canAdvanceAutoStage("OLL", "PLL")).toBe(true);
    expect(canAdvanceAutoStage("OLL", "SOLVED")).toBe(true);

    // Locked on PLL: blocks ALL OLL/PLL mid-alg shapes, only unlocks on SOLVED
    expect(canAdvanceAutoStage("PLL", "EOLL")).toBe(false);
    expect(canAdvanceAutoStage("PLL", "OLL")).toBe(false);
    expect(canAdvanceAutoStage("PLL", "PLL")).toBe(false);
    expect(canAdvanceAutoStage("PLL", "SOLVED")).toBe(true);
  });

  it("replicates the exact camera front face, pre-AUF, and top-layer colors onto the 3D model while keeping the same alg", () => {
    const tPerm = PLL_CASES.find((c) => c.id === "pll-t")!;
    const sune = getAlgCasesBySet("OLL", "full").find((c) => c.id === "oll-27")!;
    const FACE_TO_NAME = {
      U: "white",
      D: "yellow",
      F: "green",
      B: "blue",
      R: "red",
      L: "orange",
    } as const;
    const SIDE_COLOR: Record<SideFace, string> = {
      F: "green",
      R: "orange",
      B: "blue",
      L: "red",
    };

    // Group Yellow-corner hypotheses by exposed frontFace
    const solvedWca = getStateFromMoves("");
    const hypForSide = (side: SideFace) =>
      YELLOW_CORNER_HYPOTHESES.find(
        (h) =>
          decodeObservationToPartialZ2(simulateReaderProbs(solvedWca, h), ALL_INSIDE)
            ?.frontFace === side
      )!;

    // 1. PLL (T-Perm) on Red front ("L"), with non-zero pre-AUF ("U'") AND post-AUF ("U")
    const pllHold = getStateFromMoves(
      `z2 y' ${invertMoves("U")} ${invertMoves(`U' ${tPerm.algs[0]}`)}`
    );
    const pllWca = alignCentersToHome(applyMoves(pllHold, "z2"), "F");
    const pllObs = decodeObservationToPartialZ2(
      simulateReaderProbs(pllWca, hypForSide("L")),
      ALL_INSIDE
    )!;
    expect(pllObs.frontFace).toBe("L");
    const pllAuto = matchAutoLastLayer(pllObs.partial, "full", pllObs.frontFace);
    expect(pllAuto.status).toBe("matched");
    if (pllAuto.status === "matched") {
      expect(pllAuto.match.algCase.id).toBe("pll-t");
      const playback = buildCameraMatched3DPlayback({
        frontFace: pllObs.frontFace!,
        activeAlg: tPerm.algs[0],
        preAuf: pllAuto.match.preAuf,
        caseSet: "PLL",
        observedPartial: pllObs.partial,
      });
      const start3D = getStateFromMoves(`z2 ${playback.setupAlg}`.trim());
      // Exact front center (Red) and top center (Yellow)
      expect(FACE_TO_NAME[start3D[22]]).toBe(SIDE_COLOR.L);
      expect(FACE_TO_NAME[start3D[4]]).toBe("yellow");
      // Exact sticker-for-sticker match on visible U0..8, F0..2, R0..2 against physical cube!
      for (const idx of [0, 1, 2, 3, 4, 5, 6, 7, 8, 18, 19, 20, 9, 10, 11]) {
        expect(start3D[idx]).toBe(pllHold[idx]);
      }
      // Playing playback.playAlg solves the 3D cube completely!
      const end3D = applyMoves(start3D, playback.playAlg);
      for (let f = 0; f < 6; f++) {
        const ctr = end3D[f * 9 + 4];
        for (let k = 0; k < 9; k++) {
          expect(end3D[f * 9 + k]).toBe(ctr);
        }
      }
    }

    // 2. OLL (Sune) on Blue front ("B") with pre-AUF ("U2") and non-zero U-layer side colors
    const ollHold = getStateFromMoves(
      `z2 y2 ${invertMoves("U'")} ${invertMoves(`U2 ${sune.algs[0]}`)}`
    );
    const ollWca = alignCentersToHome(applyMoves(ollHold, "z2"), "F");
    const ollObs = decodeObservationToPartialZ2(
      simulateReaderProbs(ollWca, hypForSide("B")),
      ALL_INSIDE
    )!;
    expect(ollObs.frontFace).toBe("B");
    const ollAuto = matchAutoLastLayer(ollObs.partial, "full", ollObs.frontFace);
    expect(ollAuto.status).toBe("matched");
    if (ollAuto.status === "matched") {
      expect(ollAuto.match.algCase.id).toBe("oll-27");
      const playback = buildCameraMatched3DPlayback({
        frontFace: ollObs.frontFace!,
        activeAlg: sune.algs[0],
        preAuf: ollAuto.match.preAuf,
        caseSet: "OLL",
        observedPartial: ollObs.partial,
      });
      const start3D = getStateFromMoves(`z2 ${playback.setupAlg}`.trim());
      expect(FACE_TO_NAME[start3D[22]]).toBe(SIDE_COLOR.B);
      for (const idx of [0, 1, 2, 3, 4, 5, 6, 7, 8, 18, 19, 20, 9, 10, 11]) {
        expect(start3D[idx]).toBe(ollHold[idx]);
      }
      // Playing playback.playAlg solves OLL (all U stickers Yellow)
      const end3D = applyMoves(start3D, playback.playAlg);
      for (let i = 0; i < 9; i++) {
        expect(end3D[i]).toBe(end3D[4]);
      }
    }
  });
});
