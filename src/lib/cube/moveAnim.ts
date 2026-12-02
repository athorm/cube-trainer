import { applyMoves, parseMoves, type MoveToken } from "@/lib/cube/engine";
import type { CubeState54, FaceColor } from "@/types/cube";

export type Axis3 = "x" | "y" | "z";

export interface CubieStickerSlot {
  face: FaceColor;
  /** Normal direction of this sticker on the cubie */
  normal: readonly [number, number, number];
  /** Index into CubeState54 (0..53) */
  stateIndex: number;
}

export interface CubieCoord {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
  z: -1 | 0 | 1;
  stickers: readonly CubieStickerSlot[];
}

export interface MoveAnimSpec {
  label: string;
  token: MoveToken;
  axis: Axis3;
  /** Signed radians in right-handed Three.js space (+x Right, +y Up, +z Front) */
  angleRad: number;
  /** Returns true if a cubie at integer (x, y, z) rotates with this move */
  includesCubie: (x: number, y: number, z: number) => boolean;
}

/**
 * Exact mapping from (x, y, z, face) to WCA 54-sticker index matching `engine.ts`.
 */
export function stickerIndexForCubieFace(
  x: number,
  y: number,
  z: number,
  face: FaceColor
): number {
  switch (face) {
    case "U":
      return (z + 1) * 3 + (x + 1);
    case "R":
      return 9 + (1 - y) * 3 + (1 - z);
    case "F":
      return 18 + (1 - y) * 3 + (x + 1);
    case "D":
      return 27 + (1 - z) * 3 + (x + 1);
    case "L":
      return 36 + (1 - y) * 3 + (z + 1);
    case "B":
      return 45 + (1 - y) * 3 + (1 - x);
  }
}

export function buildCubieGrid(): CubieCoord[] {
  const cubies: CubieCoord[] = [];
  for (const x of [-1, 0, 1] as const) {
    for (const y of [-1, 0, 1] as const) {
      for (const z of [-1, 0, 1] as const) {
        if (x === 0 && y === 0 && z === 0) continue;
        const stickers: CubieStickerSlot[] = [];
        if (y === 1) {
          stickers.push({ face: "U", normal: [0, 1, 0], stateIndex: stickerIndexForCubieFace(x, y, z, "U") });
        }
        if (x === 1) {
          stickers.push({ face: "R", normal: [1, 0, 0], stateIndex: stickerIndexForCubieFace(x, y, z, "R") });
        }
        if (z === 1) {
          stickers.push({ face: "F", normal: [0, 0, 1], stateIndex: stickerIndexForCubieFace(x, y, z, "F") });
        }
        if (y === -1) {
          stickers.push({ face: "D", normal: [0, -1, 0], stateIndex: stickerIndexForCubieFace(x, y, z, "D") });
        }
        if (x === -1) {
          stickers.push({ face: "L", normal: [-1, 0, 0], stateIndex: stickerIndexForCubieFace(x, y, z, "L") });
        }
        if (z === -1) {
          stickers.push({ face: "B", normal: [0, 0, -1], stateIndex: stickerIndexForCubieFace(x, y, z, "B") });
        }
        cubies.push({ x, y, z, stickers });
      }
    }
  }
  return cubies;
}

const BASE_ANIM: Record<
  string,
  { axis: Axis3; cwFromPos: boolean; pred: (x: number, y: number, z: number) => boolean }
> = {
  U: { axis: "y", cwFromPos: true, pred: (_x, y) => y === 1 },
  D: { axis: "y", cwFromPos: false, pred: (_x, y) => y === -1 },
  R: { axis: "x", cwFromPos: true, pred: (x) => x === 1 },
  L: { axis: "x", cwFromPos: false, pred: (x) => x === -1 },
  F: { axis: "z", cwFromPos: true, pred: (_x, _y, z) => z === 1 },
  B: { axis: "z", cwFromPos: false, pred: (_x, _y, z) => z === -1 },
  u: { axis: "y", cwFromPos: true, pred: (_x, y) => y >= 0 },
  d: { axis: "y", cwFromPos: false, pred: (_x, y) => y <= 0 },
  r: { axis: "x", cwFromPos: true, pred: (x) => x >= 0 },
  l: { axis: "x", cwFromPos: false, pred: (x) => x <= 0 },
  f: { axis: "z", cwFromPos: true, pred: (_x, _y, z) => z >= 0 },
  b: { axis: "z", cwFromPos: false, pred: (_x, _y, z) => z <= 0 },
  M: { axis: "x", cwFromPos: false, pred: (x) => x === 0 },
  E: { axis: "y", cwFromPos: false, pred: (_x, y) => y === 0 },
  S: { axis: "z", cwFromPos: true, pred: (_x, _y, z) => z === 0 },
  x: { axis: "x", cwFromPos: true, pred: () => true },
  y: { axis: "y", cwFromPos: true, pred: () => true },
  z: { axis: "z", cwFromPos: true, pred: () => true },
};

export function formatMoveToken(token: MoveToken): string {
  const suffix = token.amount === 2 ? "2" : token.amount === 3 ? "'" : "";
  return `${token.base}${suffix}`;
}

export function getMoveAnimSpec(token: MoveToken): MoveAnimSpec {
  const def = BASE_ANIM[token.base];
  if (!def) {
    throw new Error(`Unsupported 3D move base: ${token.base}`);
  }
  // In Three.js right-handed space, cwFromPos = true is a -90 deg (-PI/2) turn around +axis.
  const baseSign = def.cwFromPos ? -1 : 1;
  const quarterTurns = token.amount === 3 ? -1 : token.amount; // amount 3 = inverse (-1 quarter turn)
  return {
    label: formatMoveToken(token),
    token,
    axis: def.axis,
    angleRad: baseSign * quarterTurns * (Math.PI / 2),
    includesCubie: def.pred,
  };
}

/**
 * Precomputes the discrete 54-sticker CubeState54 at every step `0..moves.length`
 * so playback scrubbing and layer-turn snapping have zero floating-point drift.
 */
export function buildPlaybackTimeline(
  setupState: CubeState54,
  alg: string
): { moves: MoveAnimSpec[]; states: CubeState54[] } {
  const tokens = alg.trim() ? parseMoves(alg) : [];
  const moves = tokens.map(getMoveAnimSpec);
  const states: CubeState54[] = [setupState];
  let cur = setupState;
  for (const m of moves) {
    cur = applyMoves(cur, m.label);
    states.push(cur);
  }
  return { moves, states };
}
