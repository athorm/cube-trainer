// Adapted from darshanvss/cubecheck (AGPL-3.0) geometry & 24-orientation hypothesis mapping
// combined with CubeLens's CFOP z2 (Yellow-on-U) partial-cube OLL/PLL recognition.

import { getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import type { CubeColorName } from "@/lib/vision/color";
import {
  preAufFromOffset,
  recognizeScannedEOLL,
  recognizeScannedOLL,
  recognizeScannedOLL1Corner,
  recognizeScannedPLL,
  type PreAuf,
  type ScannedMatch,
  type ScannerMode,
} from "@/lib/vision/recognize";
import type { AlgSet, FaceColor } from "@/types/cube";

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

export const FACES_ORDER: readonly FaceColor[] = ["U", "R", "F", "D", "L", "B"];
// reader-3.onnx output class order: "URFDLBx" -> WCA colors
export const CLASS_TO_COLOR: readonly CubeColorName[] = [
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
export const WCA_TO_Z2_INDEX: readonly number[] = FACELETS.map(([p, n]) => {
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

/**
 * Returns true when all 3 projected visible faces have balanced screen area
 * (rejects grazing oblique angles during fast cube rotation where colors distort).
 */
export function hasBalancedFaceAreas(
  kp: readonly Point[],
  minRatio = 0.25
): boolean {
  const areas = faceWindings(kp).map(Math.abs);
  const maxArea = Math.max(...areas);
  if (maxArea <= 0) return false;
  return Math.min(...areas) >= minRatio * maxArea;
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
    const pWhite = probs[n * 7 + 0];
    const pYellow = probs[n * 7 + 3];
    // For OLL, a tile split between e.g. Red (0.43) and Orange (0.44) is still 99% non-yellow,
    // and a glared-out Yellow tile split between Yellow and White is still Yellow.
    const confident =
      bestProb >= minStickerProb ||
      (bestClass !== 3 && pYellow <= 0.25) ||
      ((bestClass === 3 || bestClass === 0) && pYellow + pWhite >= minStickerProb);
    if (!confident) continue;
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

function rotateU9CW(u: readonly CubeColorName[], times: number): CubeColorName[] {
  let cur = [...u];
  for (let t = 0; t < times; t++) {
    cur = [cur[6], cur[3], cur[0], cur[7], cur[4], cur[1], cur[8], cur[5], cur[2]];
  }
  return cur;
}

export function matchPartialCube(
  partial: PartialCubeZ2,
  mode: ScannerMode,
  lookMode: "full" | "2look",
  frontFace: SideFace | null
): ScannedMatch | null {
  const orderedPairs = frontFace
    ? [
        SIDE_PAIRS.find(([f]) => f === frontFace)!,
        ...SIDE_PAIRS.filter(([f]) => f !== frontFace),
      ]
    : SIDE_PAIRS;

  if (mode === "PLL") {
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

  // OLL mode — after F2L is solved, White never appears on the U layer, so any "white"
  // glare reading on U-layer tiles is treated as Yellow.
  const ollColor = (c: CubeColorName): CubeColorName =>
    c === "white" ? "yellow" : c;
  const readOllRow = (
    indices: readonly [number, number, number]
  ): [CubeColorName, CubeColorName, CubeColorName] | null => {
    const row = readRow(partial, indices);
    return row ? [ollColor(row[0]), ollColor(row[1]), ollColor(row[2])] : null;
  };

  const u9: CubeColorName[] = [];
  for (let i = 0; i < 9; i++) {
    const c = i === 4 ? "yellow" : partial[i];
    if (!c) return null;
    u9.push(ollColor(c));
  }

  // 2-Look EOLL check first when user is in 2-Look mode and edges are unoriented
  if (lookMode === "2look") {
    const yShift = frontFace ? SIDE_Y_SHIFT[frontFace] : 0;
    const u9ForHold = rotateU9CW(u9, yShift);
    const eoll = recognizeScannedEOLL(u9ForHold);
    if (eoll) return eoll;
  }

  // Try full 21-sticker match if all 4 sides happen to be present
  const fRowAll = readOllRow(SIDE_TOP_INDICES.F);
  const rRowAll = readOllRow(SIDE_TOP_INDICES.R);
  const bRowAll = readOllRow(SIDE_TOP_INDICES.B);
  const lRowAll = readOllRow(SIDE_TOP_INDICES.L);

  if (fRowAll && rRowAll && bRowAll && lRowAll) {
    const baseMatch = recognizeScannedOLL({
      u9,
      frontTop3: fRowAll,
      rightTop3: rRowAll,
      backTop3: bRowAll,
      leftTop3: lRowAll,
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

  // Single-glance 1-corner OLL match (U0..8 + any 2 adjacent visible sides — uniquely identifies all 57 OLLs!)
  for (const [f, r] of orderedPairs) {
    const fRow = readOllRow(SIDE_TOP_INDICES[f]);
    const rRow = readOllRow(SIDE_TOP_INDICES[r]);
    if (fRow && rRow) {
      const u9ForPair = rotateU9CW(u9, SIDE_Y_SHIFT[f]);
      const match1 = recognizeScannedOLL1Corner(u9ForPair, fRow, rRow);
      if (match1) return match1;
    }
  }

  return null;
}

export type AutoLastLayerResult =
  | { status: "matched"; stage: "OLL" | "PLL"; match: ScannedMatch }
  | { status: "solved" }
  | { status: "none" };

const SIDE_COLORS = new Set<CubeColorName>(["green", "orange", "blue", "red"]);

/**
 * Automatically determines whether the cube is on OLL, PLL, or solved from ONE Yellow-corner glance:
 * - If all 9 U stickers are Yellow (or White glare) -> matches PLL (or reports solved).
 * - If any U sticker is non-Yellow -> matches OLL (Full or 2-Look).
 */
export function matchAutoLastLayer(
  partial: PartialCubeZ2,
  lookMode: "full" | "2look",
  frontFace: SideFace | null
): AutoLastLayerResult {
  let allYellowTop = true;
  for (let i = 0; i < 9; i++) {
    if (i === 4) continue;
    const c = partial[i];
    if (!c) return { status: "none" };
    if (c !== "yellow" && c !== "white") {
      allYellowTop = false;
    }
  }

  if (allYellowTop) {
    const pllMatch = matchPartialCube(partial, "PLL", lookMode, frontFace);
    if (pllMatch) {
      return { status: "matched", stage: "PLL", match: pllMatch };
    }
    if (frontFace) {
      const pair = SIDE_PAIRS.find(([f]) => f === frontFace);
      if (pair) {
        const fRow = readRow(partial, SIDE_TOP_INDICES[pair[0]]);
        const rRow = readRow(partial, SIDE_TOP_INDICES[pair[1]]);
        const solved =
          fRow &&
          rRow &&
          SIDE_COLORS.has(fRow[0]) &&
          SIDE_COLORS.has(rRow[0]) &&
          fRow[0] !== rRow[0] &&
          fRow.every((c) => c === fRow[0]) &&
          rRow.every((c) => c === rRow[0]);
        if (solved) return { status: "solved" };
      }
    }
    return { status: "none" };
  }

  const ollMatch = matchPartialCube(partial, "OLL", lookMode, frontFace);
  if (ollMatch) {
    return { status: "matched", stage: "OLL", match: ollMatch };
  }
  return { status: "none" };
}

export type AutoGuideStage = "EOLL" | "OLL" | "PLL";

export function classifyAutoStage(
  stage: "OLL" | "PLL",
  group: string
): AutoGuideStage {
  if (stage === "PLL") return "PLL";
  return group === "2-Look EOLL" ? "EOLL" : "OLL";
}

/**
 * One-way progression gate for hands-free live solving:
 * Holds a locked OLL/PLL steady while the user turns the cube mid-algorithm, only advancing
 * forward along EOLL -> OLL -> PLL -> SOLVED (until manual Rescan or a new solve).
 */
export function canAdvanceAutoStage(
  current: AutoGuideStage | null,
  next: AutoGuideStage | "SOLVED"
): boolean {
  if (current === null) return next !== "SOLVED";
  if (next === "SOLVED") return true;
  if (current === "EOLL") return next === "OLL" || next === "PLL";
  if (current === "OLL") return next === "PLL";
  return false;
}

const FACE_COLOR_TO_NAME: Record<FaceColor, CubeColorName> = {
  U: "white",
  D: "yellow",
  F: "green",
  B: "blue",
  R: "red",
  L: "orange",
};

const SIDE_FRONT_COLOR: Record<SideFace, CubeColorName> = {
  F: "green",
  R: "orange",
  B: "blue",
  L: "red",
};

const SIDE_Y_SETUP: Record<SideFace, string> = {
  F: "",
  R: "y",
  B: "y2",
  L: "y'",
};

const AUF_CANDIDATES: readonly PreAuf[] = ["", "U", "U2", "U'"];
const Y_CANDIDATES: readonly string[] = ["", "y", "y2", "y'"];

export interface CameraMatched3DPlayback {
  setupAlg: string;
  playAlg: string;
  postAuf: PreAuf;
}

function rotateU9PartialCW(
  u: readonly (CubeColorName | null)[],
  times: number
): (CubeColorName | null)[] {
  let cur = [...u];
  for (let t = 0; t < times; t++) {
    cur = [cur[6], cur[3], cur[0], cur[7], cur[4], cur[1], cur[8], cur[5], cur[2]];
  }
  return cur;
}

/**
 * Computes `setupAlg` (for `cfopYellowTop` TwistyPlayer) and `playAlg` so the 3D model
 * at step 0 replicates the exact cube orientation, pre-AUF, and top-layer colors seen on camera,
 * while playing the user's same algorithm (`preAuf` + `activeAlg` [+ final alignment for PLL]).
 */
export function buildCameraMatched3DPlayback(params: {
  frontFace: SideFace;
  activeAlg: string;
  preAuf: PreAuf;
  caseSet: AlgSet;
  observedPartial?: PartialCubeZ2 | null;
  hasCustomAlg?: boolean;
}): CameraMatched3DPlayback {
  const {
    frontFace,
    activeAlg,
    preAuf,
    caseSet,
    observedPartial,
    hasCustomAlg = false,
  } = params;

  const effectivePreAuf: PreAuf = hasCustomAlg ? "" : preAuf;
  const coreAlg = effectivePreAuf ? `${effectivePreAuf} ${activeAlg}`.trim() : activeAlg.trim();
  const invCore = coreAlg ? invertMoves(coreAlg) : "";

  // Find which y-rotation places the user's scanned frontFace in front at step 0
  // (also handles algorithms containing unbalanced y-rotations).
  const targetFrontColor = SIDE_FRONT_COLOR[frontFace];
  let ySetup = SIDE_Y_SETUP[frontFace];
  for (const yCand of Y_CANDIDATES) {
    const testSetup = [yCand, invCore].filter(Boolean).join(" ");
    try {
      const s = getStateFromMoves(`z2 ${testSetup}`.trim());
      if (
        FACE_COLOR_TO_NAME[s[22]] === targetFrontColor &&
        FACE_COLOR_TO_NAME[s[4]] === "yellow"
      ) {
        ySetup = yCand;
        break;
      }
    } catch {
      // Fall back to canonical SIDE_Y_SETUP
    }
  }

  let bestPostAuf: PreAuf = "";

  // For OLL/PLL, pick the post-AUF (0/1/2/3) whose top-layer stickers best match
  // the actual colors observed on camera so the 3D cube replicates what the user holds.
  if (observedPartial && !hasCustomAlg && caseSet !== "F2L") {
    const shift = SIDE_Y_SHIFT[frontFace];
    const rotatedU = rotateU9PartialCW(observedPartial.slice(0, 9), shift);
    const sideOrder: SideFace[] = ["F", "R", "B", "L"];
    const rotatedSideIndices: Record<SideFace, readonly [number, number, number]> = {
      F: SIDE_TOP_INDICES[sideOrder[shift % 4]],
      R: SIDE_TOP_INDICES[sideOrder[(shift + 1) % 4]],
      B: SIDE_TOP_INDICES[sideOrder[(shift + 2) % 4]],
      L: SIDE_TOP_INDICES[sideOrder[(shift + 3) % 4]],
    };

    const targetSideTop: Array<[number, CubeColorName | null]> = [
      [18, observedPartial[rotatedSideIndices.F[0]]],
      [19, observedPartial[rotatedSideIndices.F[1]]],
      [20, observedPartial[rotatedSideIndices.F[2]]],
      [9, observedPartial[rotatedSideIndices.R[0]]],
      [10, observedPartial[rotatedSideIndices.R[1]]],
      [11, observedPartial[rotatedSideIndices.R[2]]],
      [45, observedPartial[rotatedSideIndices.B[0]]],
      [46, observedPartial[rotatedSideIndices.B[1]]],
      [47, observedPartial[rotatedSideIndices.B[2]]],
      [36, observedPartial[rotatedSideIndices.L[0]]],
      [37, observedPartial[rotatedSideIndices.L[1]]],
      [38, observedPartial[rotatedSideIndices.L[2]]],
    ];

    let bestScore = -1;
    for (const postCand of AUF_CANDIDATES) {
      const invPost = postCand ? invertMoves(postCand) : "";
      const candSetup = [ySetup, invPost, invCore].filter(Boolean).join(" ");
      try {
        const s = getStateFromMoves(`z2 ${candSetup}`.trim());
        let score = 0;
        for (let i = 0; i < 9; i++) {
          const obsC = rotatedU[i];
          if (obsC && FACE_COLOR_TO_NAME[s[i]] === obsC) score += 1;
        }
        for (const [idx, obsC] of targetSideTop) {
          if (obsC && FACE_COLOR_TO_NAME[s[idx]] === obsC) score += 1;
        }
        if (score > bestScore) {
          bestScore = score;
          bestPostAuf = postCand;
        }
      } catch {
        // Ignore invalid custom alg candidate
      }
    }
  }

  const invBestPost = bestPostAuf ? invertMoves(bestPostAuf) : "";
  const setupAlg = [ySetup, invBestPost, invCore].filter(Boolean).join(" ");
  const playAlg =
    caseSet === "PLL" && bestPostAuf
      ? `${coreAlg} ${bestPostAuf}`.trim()
      : coreAlg;

  return { setupAlg, playAlg, postAuf: bestPostAuf };
}
