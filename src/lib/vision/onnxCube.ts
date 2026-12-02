// Adapted from darshanvss/cubecheck (AGPL-3.0) geometry & 24-orientation hypothesis mapping
// combined with CubeLens's CFOP z2 (Yellow-on-U) partial-cube OLL/PLL recognition.

import { getStateFromMoves } from "@/lib/cube/engine";
import type { CubeColorName } from "@/lib/vision/color";
import {
  preAufFromOffset,
  recognizeScannedEOLL,
  recognizeScannedOLL,
  recognizeScannedPLL,
  type ScannedMatch,
} from "@/lib/vision/recognize";
import type { ScannerMode } from "@/components/scanner/GuideOverlaySvg";
import type { FaceColor } from "@/types/cube";

export type Point = [number, number];
export type SideFace = "F" | "R" | "B" | "L";

/**
 * Partial 54-sticker state in CFOP z2 orientation (U=Yellow, D=White, F=Green, R=Orange, B=Blue, L=Red).
 * Null entries have not been confidently observed yet.
 */
export type PartialCubeZ2 = (CubeColorName | null)[];

export function createEmptyPartialCube(): PartialCubeZ2 {
  return Array<CubeColorName | null>(54).fill(null);
}

// 7 visible corners: 0..5 outer hexagon, 6 shared center corner C
export const FACE_QUADS: readonly (readonly [number, number, number, number])[] = [
  [6, 1, 0, 5],
  [6, 3, 2, 1],
  [6, 5, 4, 3],
] as const;

export const SKELETON: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 0],
  [6, 1],
  [6, 3],
  [6, 5],
] as const;

const FACES_ORDER: readonly FaceColor[] = ["U", "R", "F", "D", "L", "B"];
// reader-3.onnx output class order: "URFDLBx" -> WCA colors
const CLASS_TO_COLOR: readonly CubeColorName[] = [
  "white", // 0 = U
  "red", // 1 = R
  "green", // 2 = F
  "yellow", // 3 = D
  "orange", // 4 = L
  "blue", // 5 = B
];

type V3 = [number, number, number];

const NORMALS: Record<FaceColor, V3> = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
};

function facePositions(face: FaceColor): V3[] {
  const pts: V3[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const a = r - 1;
      const b = c - 1;
      const map: Record<FaceColor, V3> = {
        U: [b, 1, a],
        R: [1, -a, -b],
        F: [b, -a, 1],
        D: [b, -1, -a],
        L: [-1, -a, b],
        B: [-b, -a, -1],
      };
      pts.push(map[face]);
    }
  }
  return pts;
}

const FACELETS: [V3, V3][] = FACES_ORDER.flatMap((f) =>
  facePositions(f).map((p): [V3, V3] => [p, NORMALS[f]])
);
const coordKey = (p: number[], n: number[]) =>
  `${p.map((v) => v + 0).join(",")}|${n.map((v) => v + 0).join(",")}`;
const FACELET_INDEX = new Map(
  FACELETS.map(([p, n], i) => [coordKey(p, n), i])
);

const U_FLIP = [2, 0, 1];
const V_FLIP = [1, 2, 0];

function buildHypotheses(): [V3, number[]][] {
  const out: [V3, number[]][] = [];
  for (const s0 of [1, -1]) {
    for (const s1 of [1, -1]) {
      for (const s2 of [1, -1]) {
        const s: V3 = [s0, s1, s2];
        const order = s0 * s1 * s2 > 0 ? [1, 0, 2] : [1, 2, 0];
        for (let r = 0; r < 3; r++) {
          out.push([s, [0, 1, 2].map((k) => order[(k + r) % 3])]);
        }
      }
    }
  }
  return out;
}

function cellFacelets(s: V3, axes: number[]): number[] {
  const idx: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = axes[k];
    const au = axes[U_FLIP[k]];
    const av = axes[V_FLIP[k]];
    const normal = [0, 0, 0];
    normal[a] = s[a];
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const p = [0, 0, 0];
        p[a] = s[a];
        p[au] = s[au] * (1 - i);
        p[av] = s[av] * (1 - j);
        idx.push(FACELET_INDEX.get(coordKey(p, normal))!);
      }
    }
  }
  return idx;
}

/** 24 orientation hypotheses mapping each of the 27 reader cells -> WCA facelet index 0..53. */
export const CELLS: readonly (readonly number[])[] = buildHypotheses().map(
  ([s, axes]) => cellFacelets(s, axes)
);

/**
 * Exact lookup: WCA facelet index (0..53) -> z2 (Yellow-on-U) facelet index (0..53).
 * Derived directly from z2 3D rotation `(x, y, z) -> (-x, -y, z)`.
 */
const WCA_TO_Z2_INDEX: readonly number[] = FACELETS.map(([p, n]) => {
  const rp: V3 = [-p[0], -p[1], p[2]];
  const rn: V3 = [-n[0], -n[1], n[2]];
  return FACELET_INDEX.get(coordKey(rp, rn))!;
});

// Sanity reference to ensure engine.ts stays imported/linked cleanly
void getStateFromMoves;

/** Projective unit-square -> quad homography (Heckbert). */
export function squareToQuad([
  [x0, y0],
  [x1, y1],
  [x2, y2],
  [x3, y3],
]: readonly Point[]) {
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let a: number;
  let b: number;
  let c: number;
  let d: number;
  let e: number;
  let f: number;
  let g = 0;
  let h = 0;

  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    [a, b, c, d, e, f] = [x1 - x0, x2 - x1, x0, y1 - y0, y2 - y1, y0];
  } else {
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
    [a, b, c] = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0];
    [d, e, f] = [y1 - y0 + g * y1, y3 - y0 + h * y3, y0];
  }
  return (u: number, v: number): Point => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
  };
}

export function cellCentres(corners: readonly Point[]): Point[] {
  return FACE_QUADS.flatMap((quad) => {
    const map = squareToQuad(quad.map((j) => corners[j]));
    return Array.from({ length: 9 }, (_, n) =>
      map(((n % 3) + 0.5) / 3, (Math.floor(n / 3) + 0.5) / 3)
    );
  });
}

export function insideImage(
  width: number,
  height: number,
  corners: readonly Point[]
): boolean[] {
  return cellCentres(corners).map(
    ([x, y]) => x >= 0 && x < width && y >= 0 && y < height
  );
}

function faceWindings(kp: readonly Point[]): number[] {
  return FACE_QUADS.map((quad) => {
    const pts = quad.map((j) => kp[j]);
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % 4];
      area += ax * by - bx * ay;
    }
    return area / 2;
  });
}

export function cubeShaped(kp: readonly Point[], twoFaces = false): boolean {
  const turns = FACE_QUADS.map((quad) => {
    const pts = quad.map((j) => kp[j]);
    return [0, 1, 2, 3].map((i) => {
      const [a, b, c] = [pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4]];
      return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    });
  });
  const all = turns.flat();
  if (all.every((t) => t > 0) || all.every((t) => t < 0)) return true;
  if (!twoFaces) return false;
  const sign = turns.map((t) =>
    t.every((v) => v > 0) ? 1 : t.every((v) => v < 0) ? -1 : 0
  );
  const area = faceWindings(kp).map(Math.abs);
  return [0, 1, 2].some((third) => {
    const [a, b] = [0, 1, 2].filter((f) => f !== third);
    return (
      sign[a] !== 0 &&
      sign[a] === sign[b] &&
      sign[third] !== sign[a] &&
      Math.min(area[a], area[b]) > 0.2 * Math.max(...area)
    );
  });
}

const SIDE_PAIRS: readonly [SideFace, SideFace][] = [
  ["F", "R"],
  ["R", "B"],
  ["B", "L"],
  ["L", "F"],
];

const Z2_CENTER_TO_SIDE: Record<number, SideFace> = {
  22: "F",
  13: "R",
  49: "B",
  40: "L",
};

const SIDE_TOP_INDICES: Record<SideFace, readonly [number, number, number]> = {
  F: [18, 19, 20],
  R: [9, 10, 11],
  B: [45, 46, 47],
  L: [36, 37, 38],
};

const SIDE_Y_SHIFT: Record<SideFace, 0 | 1 | 2 | 3> = {
  F: 0,
  R: 1,
  B: 2,
  L: 3,
};

export interface DecodedObservation {
  hypothesis: number;
  partial: PartialCubeZ2;
  /** Which Yellow-adjacent pair of sides was visible; frontFace is the left/Front face of that pair. */
  frontFace: SideFace | null;
  seesYellowTop: boolean;
  /** Per-cell predicted color (length 27, null if covered/outside) for live overlay dots. */
  cellColors: (CubeColorName | null)[];
}

/**
 * Decodes `reader-3.onnx`'s 27x7 softmax probabilities into a partial CFOP z2 (Yellow-on-U)
 * 54-sticker state by locking orientation via the 3 invariant center stickers.
 */
export function decodeObservationToPartialZ2(
  probs: Float32Array,
  inside: readonly boolean[],
  options: { coveredMax?: number; minCenterProb?: number; minStickerProb?: number } = {}
): DecodedObservation | null {
  const coveredMax = options.coveredMax ?? 0.5;
  const minCenterProb = options.minCenterProb ?? 0.45;
  const minStickerProb = options.minStickerProb ?? 0.45;

  const centerCells = [4, 13, 22].filter(
    (n) => inside[n] && probs[n * 7 + 6] <= coveredMax
  );
  if (centerCells.length < 2) return null;

  let bestH = -1;
  let bestCost = Infinity;
  let bestMinProb = 0;

  for (let h = 0; h < CELLS.length; h++) {
    const cells = CELLS[h];
    let cost = 0;
    let minProb = 1;
    for (const c of centerCells) {
      const expectedClass = Math.floor(cells[c] / 9);
      const p = probs[c * 7 + expectedClass];
      if (p < minProb) minProb = p;
      cost += -Math.log(Math.max(1e-4, p));
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestH = h;
      bestMinProb = minProb;
    }
  }

  if (bestH < 0 || bestMinProb < minCenterProb) return null;

  const cells = CELLS[bestH];
  const partial = createEmptyPartialCube();
  const cellColors: (CubeColorName | null)[] = Array<CubeColorName | null>(27).fill(
    null
  );

  for (let n = 0; n < 27; n++) {
    if (!inside[n] || probs[n * 7 + 6] > coveredMax) continue;
    let bestClass = 0;
    let bestProb = -1;
    for (let c = 0; c < 6; c++) {
      const p = probs[n * 7 + c];
      if (p > bestProb) {
        bestProb = p;
        bestClass = c;
      }
    }
    if (bestProb < minStickerProb) continue;
    const color = CLASS_TO_COLOR[bestClass];
    cellColors[n] = color;
    const z2Idx = WCA_TO_Z2_INDEX[cells[n]];
    partial[z2Idx] = color;
  }

  // Check which Yellow-top faces are visible
  const z2Centers = [4, 13, 22].map((c) => WCA_TO_Z2_INDEX[cells[c]]);
  const seesYellowTop = z2Centers.includes(4);
  const visibleSides = new Set<SideFace>();
  for (const ctr of z2Centers) {
    const side = Z2_CENTER_TO_SIDE[ctr];
    if (side) visibleSides.add(side);
  }

  let frontFace: SideFace | null = null;
  for (const [first, second] of SIDE_PAIRS) {
    if (visibleSides.has(first) && visibleSides.has(second)) {
      frontFace = first;
      break;
    }
  }

  return {
    hypothesis: bestH,
    partial,
    frontFace,
    seesYellowTop,
    cellColors,
  };
}

export function mergePartialCubes(
  prev: PartialCubeZ2,
  next: PartialCubeZ2
): PartialCubeZ2 {
  const out = [...prev];
  for (let i = 0; i < 54; i++) {
    if (next[i] !== null) {
      out[i] = next[i];
    }
  }
  return out;
}

function readRow(
  partial: PartialCubeZ2,
  indices: readonly [number, number, number]
): [CubeColorName, CubeColorName, CubeColorName] | null {
  const a = partial[indices[0]];
  const b = partial[indices[1]];
  const c = partial[indices[2]];
  if (!a || !b || !c) return null;
  return [a, b, c];
}

export function matchPartialCube(
  partial: PartialCubeZ2,
  mode: ScannerMode,
  lookMode: "full" | "2look",
  frontFace: SideFace | null
): ScannedMatch | null {
  if (mode === "PLL") {
    // Prefer the pair currently facing the camera so preAuf matches the user's current hold
    const orderedPairs = frontFace
      ? [
          SIDE_PAIRS.find(([f]) => f === frontFace)!,
          ...SIDE_PAIRS.filter(([f]) => f !== frontFace),
        ]
      : SIDE_PAIRS;

    for (const [f, r] of orderedPairs) {
      const fRow = readRow(partial, SIDE_TOP_INDICES[f]);
      const rRow = readRow(partial, SIDE_TOP_INDICES[r]);
      if (fRow && rRow) {
        const match = recognizeScannedPLL(fRow, rRow);
        if (match) return match;
      }
    }
    return null;
  }

  // OLL mode
  const u9: CubeColorName[] = [];
  for (let i = 0; i < 9; i++) {
    const c = i === 4 ? "yellow" : partial[i];
    if (!c) return null;
    u9.push(c);
  }

  const fRow = readRow(partial, SIDE_TOP_INDICES.F);
  const rRow = readRow(partial, SIDE_TOP_INDICES.R);
  const bRow = readRow(partial, SIDE_TOP_INDICES.B);
  const lRow = readRow(partial, SIDE_TOP_INDICES.L);

  if (fRow && rRow && bRow && lRow) {
    const baseMatch = recognizeScannedOLL({
      u9,
      frontTop3: fRow,
      rightTop3: rRow,
      backTop3: bRow,
      leftTop3: lRow,
      fromShot2Hold: false,
    });
    if (baseMatch) {
      const yShift = frontFace ? SIDE_Y_SHIFT[frontFace] : 0;
      const effectiveAuf = ((baseMatch.auf + yShift) % 4) as 0 | 1 | 2 | 3;
      const { preAuf, preAufLabel } = preAufFromOffset(effectiveAuf);
      return {
        algCase: baseMatch.algCase,
        auf: effectiveAuf,
        preAuf,
        preAufLabel,
      };
    }
  }

  if (lookMode === "2look") {
    const eoll = recognizeScannedEOLL(u9);
    if (eoll) {
      const yShift = frontFace ? SIDE_Y_SHIFT[frontFace] : 0;
      const effectiveAuf = ((eoll.auf + yShift) % 4) as 0 | 1 | 2 | 3;
      const { preAuf, preAufLabel } = preAufFromOffset(effectiveAuf);
      return {
        algCase: eoll.algCase,
        auf: effectiveAuf,
        preAuf,
        preAufLabel,
      };
    }
  }

  return null;
}

/** Reports which of the 5 OLL regions (U, F, R, B, L) are populated in `partial`. */
export function getObservedOllRegions(partial: PartialCubeZ2): {
  U: boolean;
  F: boolean;
  R: boolean;
  B: boolean;
  L: boolean;
} {
  const uOk = [0, 1, 2, 3, 5, 6, 7, 8].every((i) => partial[i] !== null);
  return {
    U: uOk,
    F: readRow(partial, SIDE_TOP_INDICES.F) !== null,
    R: readRow(partial, SIDE_TOP_INDICES.R) !== null,
    B: readRow(partial, SIDE_TOP_INDICES.B) !== null,
    L: readRow(partial, SIDE_TOP_INDICES.L) !== null,
  };
}
