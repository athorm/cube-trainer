import { describe, expect, it } from "vitest";
import { applyMoves, getStateFromMoves, parseMoves } from "@/lib/cube/engine";
import {
  buildCubieGrid,
  buildPlaybackTimeline,
  getMoveAnimSpec,
  stickerIndexForCubieFace,
} from "@/lib/cube/moveAnim";
import type { FaceColor } from "@/types/cube";

function rotateVec3(
  [x, y, z]: readonly [number, number, number],
  axis: "x" | "y" | "z",
  angleRad: number
): [number, number, number] {
  const c = Math.round(Math.cos(angleRad));
  const s = Math.round(Math.sin(angleRad));
  if (axis === "x") return [x, y * c - z * s, y * s + z * c];
  if (axis === "y") return [x * c + z * s, y, -x * s + z * c];
  return [x * c - y * s, x * s + y * c, z];
}

function normalToFace([nx, ny, nz]: [number, number, number]): FaceColor {
  if (ny === 1) return "U";
  if (nx === 1) return "R";
  if (nz === 1) return "F";
  if (ny === -1) return "D";
  if (nx === -1) return "L";
  return "B";
}

describe("3D cube move kinematics parity with engine.ts", () => {
  it("matches engine.ts on all 54 stickers for every WCA move, wide move, slice, and rotation", () => {
    const start = getStateFromMoves("R U F' D2 L B' r M U2");
    const cubies = buildCubieGrid();
    expect(cubies).toHaveLength(26);

    const bases = [
      "U", "D", "R", "L", "F", "B",
      "u", "d", "r", "l", "f", "b",
      "M", "E", "S",
      "x", "y", "z",
    ];
    const suffixes = ["", "'", "2"];

    for (const base of bases) {
      for (const suf of suffixes) {
        const moveStr = `${base}${suf}`;
        const [token] = parseMoves(moveStr);
        const spec = getMoveAnimSpec(token);

        const simulated: FaceColor[] = [...start];
        for (const cubie of cubies) {
          if (!spec.includesCubie(cubie.x, cubie.y, cubie.z)) continue;
          const [nx, ny, nz] = rotateVec3(
            [cubie.x, cubie.y, cubie.z],
            spec.axis,
            spec.angleRad
          );
          for (const st of cubie.stickers) {
            const rotNormal = rotateVec3(st.normal, spec.axis, spec.angleRad);
            const destFace = normalToFace(rotNormal);
            const destIdx = stickerIndexForCubieFace(nx, ny, nz, destFace);
            simulated[destIdx] = start[st.stateIndex];
          }
        }

        const expected = applyMoves(start, moveStr);
        expect(simulated, `3D kinematics mismatch on move "${moveStr}"`).toEqual(
          expected
        );
      }
    }
  });

  it("builds a zero-drift playback timeline from setup to solved", () => {
    const alg = "R U R' U R U2 R'";
    const setup = getStateFromMoves("z2 R U2 R' U' R U' R'");
    const { moves, states } = buildPlaybackTimeline(setup, alg);
    expect(moves).toHaveLength(7);
    expect(states).toHaveLength(8);
    // Final state has all 9 U stickers matching U center (Yellow OLL solved)
    const end = states[states.length - 1];
    for (let i = 0; i < 9; i++) {
      expect(end[i]).toBe(end[4]);
    }
  });
});
