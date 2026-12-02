import { F2L_CASES, getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import { applyMoves, getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import type { CubeState54, FaceColor } from "@/types/cube";

export interface RecognitionMatch {
  caseId: string;
  auf: 0 | 1 | 2 | 3;
}

const AUF_MOVES = ["", "U", "U2", "U'"] as const;

// U-layer side sticker indices in cyclic F -> R -> B -> L order:
// F0..2 (18..20), R0..2 (9..11), B0..2 (45..47), L0..2 (36..38)
const U_SIDE_12 = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38] as const;
const U_SIDE_2SIDE = [18, 19, 20, 9, 10, 11] as const;

/**
 * 21-char binary fingerprint: 9 U-face stickers + 12 U-layer side stickers (1 = matches U center).
 */
export function getOLLFingerprint(state: CubeState54): string {
  const uColor = state[4];
  let out = "";
  for (let i = 0; i < 9; i++) {
    out += state[i] === uColor ? "1" : "0";
  }
  for (const idx of U_SIDE_12) {
    out += state[idx] === uColor ? "1" : "0";
  }
  return out;
}

/**
 * 15-char binary fingerprint for 1-glance (U + F + R corner) OLL recognition:
 * 9 U-face stickers + 6 side stickers (F0..2, R0..2).
 * By the 3x3 corner orientation invariant (sum of corner twists = 0 mod 3) and edge visibility
 * on U, this 15-bit pattern uniquely identifies all 57 Full OLL cases across all 4 AUFs.
 */
export function getOLL1CornerFingerprint(state: CubeState54): string {
  const uColor = state[4];
  let out = "";
  for (let i = 0; i < 9; i++) {
    out += state[i] === uColor ? "1" : "0";
  }
  for (const idx of U_SIDE_2SIDE) {
    out += state[idx] === uColor ? "1" : "0";
  }
  return out;
}

/**
 * 4-char binary fingerprint for U edges (U1, U3, U5, U7).
 */
export function getEOLLFingerprint(state: CubeState54): string {
  const uColor = state[4];
  return [1, 3, 5, 7].map((idx) => (state[idx] === uColor ? "1" : "0")).join("");
}

function encodeSideRelative(state: CubeState54, indices: readonly number[]): string {
  // Cyclic side order around U looking from top: F (22) -> R (13) -> B (49) -> L (40)
  const sideOrder: readonly FaceColor[] = [state[22], state[13], state[49], state[40]];
  const rank = (color: FaceColor): number => {
    const idx = sideOrder.indexOf(color);
    if (idx === -1) {
      throw new Error(`Sticker color "${color}" is not a side color (OLL not solved)`);
    }
    return idx;
  };
  const anchor = rank(state[indices[0]]);
  return indices.map((idx) => String((rank(state[idx]) - anchor + 4) % 4)).join("");
}

/**
 * 12-char cyclic-relative PLL fingerprint invariant to y-rotations and color scheme.
 */
export function getPLLFingerprint(state: CubeState54): string {
  return encodeSideRelative(state, U_SIDE_12);
}

/**
 * 6-char cyclic-relative 2-side (F + R) PLL fingerprint.
 */
export function getPLL2SideFingerprint(state: CubeState54): string {
  return encodeSideRelative(state, U_SIDE_2SIDE);
}

let ollTableCache: Map<string, RecognitionMatch> | null = null;
let oll1CornerTableCache: Map<string, RecognitionMatch> | null = null;
let pllTableCache: Map<string, RecognitionMatch> | null = null;
let pll2SideTableCache: Map<string, RecognitionMatch> | null = null;

function buildOLLTable(oneCorner = false): Map<string, RecognitionMatch> {
  const table = new Map<string, RecognitionMatch>();
  for (const c of getAlgCasesBySet("OLL", "full")) {
    const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
    for (let auf = 0; auf < 4; auf++) {
      const s = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
      const fp = oneCorner ? getOLL1CornerFingerprint(s) : getOLLFingerprint(s);
      const existing = table.get(fp);
      if (existing && existing.caseId !== c.id) {
        throw new Error(
          `OLL${oneCorner ? " 1-corner" : ""} fingerprint collision between ${existing.caseId} and ${c.id}`
        );
      }
      if (!existing) {
        table.set(fp, { caseId: c.id, auf: auf as 0 | 1 | 2 | 3 });
      }
    }
  }
  return table;
}

function buildPLLTable(twoSide: boolean): Map<string, RecognitionMatch> {
  const table = new Map<string, RecognitionMatch>();
  for (const c of PLL_CASES) {
    const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
    for (let auf = 0; auf < 4; auf++) {
      const s = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
      const fp = twoSide ? getPLL2SideFingerprint(s) : getPLLFingerprint(s);
      const existing = table.get(fp);
      if (existing && existing.caseId !== c.id) {
        throw new Error(
          `PLL${twoSide ? " 2-side" : ""} fingerprint collision between ${existing.caseId} and ${c.id}`
        );
      }
      if (!existing) {
        table.set(fp, { caseId: c.id, auf: auf as 0 | 1 | 2 | 3 });
      }
    }
  }
  return table;
}

export function lookupOLLFingerprint(fp21: string): RecognitionMatch | null {
  if (!ollTableCache) ollTableCache = buildOLLTable(false);
  return ollTableCache.get(fp21) ?? null;
}

export function lookupOLL1CornerFingerprint(fp15: string): RecognitionMatch | null {
  if (!oll1CornerTableCache) oll1CornerTableCache = buildOLLTable(true);
  return oll1CornerTableCache.get(fp15) ?? null;
}

export function lookupPLL2SideFingerprint(fp6: string): RecognitionMatch | null {
  if (!pll2SideTableCache) pll2SideTableCache = buildPLLTable(true);
  return pll2SideTableCache.get(fp6) ?? null;
}

export function recognizeOLL(state: CubeState54): RecognitionMatch | null {
  return lookupOLLFingerprint(getOLLFingerprint(state));
}

export function recognizeOLL1Corner(state: CubeState54): RecognitionMatch | null {
  return lookupOLL1CornerFingerprint(getOLL1CornerFingerprint(state));
}

export function recognizePLL(state: CubeState54): RecognitionMatch | null {
  if (!pllTableCache) pllTableCache = buildPLLTable(false);
  return pllTableCache.get(getPLLFingerprint(state)) ?? null;
}

export function recognizePLL2Side(state: CubeState54): RecognitionMatch | null {
  return lookupPLL2SideFingerprint(getPLL2SideFingerprint(state));
}

export type F2lCornerSlot = "UFR" | "UFL" | "UBL" | "UBR" | "DFR";
export type F2lEdgeSlot = "UF" | "UR" | "UB" | "UL" | "FR";

export interface F2lCornerPose {
  slot: F2lCornerSlot;
  ori: 0 | 1 | 2;
}

export interface F2lEdgePose {
  slot: F2lEdgeSlot;
  ori: 0 | 1;
}

/**
 * Consistent CW corner sticker tuples looking from outside each corner: [U/D, CW1, CW2].
 * Matches physical {D, F, R} corner cyclic order (D -> F -> R).
 */
export const F2L_CORNER_SLOTS: Record<F2lCornerSlot, readonly [number, number, number]> = {
  UFR: [8, 9, 20],
  UFL: [6, 18, 38],
  UBL: [0, 36, 47],
  UBR: [2, 45, 11],
  DFR: [29, 26, 15],
};

export const F2L_EDGE_SLOTS: Record<F2lEdgeSlot, readonly [number, number]> = {
  UF: [7, 19],
  UR: [5, 10],
  UB: [1, 46],
  UL: [3, 37],
  FR: [23, 12],
};

const F2L_CORNER_KEYS: readonly F2lCornerSlot[] = ["UFR", "UFL", "UBL", "UBR", "DFR"];
const F2L_EDGE_KEYS: readonly F2lEdgeSlot[] = ["UF", "UR", "UB", "UL", "FR"];

export function formatF2LFingerprint(corner: F2lCornerPose, edge: F2lEdgePose): string {
  return `${corner.slot}:${corner.ori}|${edge.slot}:${edge.ori}`;
}

/**
 * Fingerprints the Front-Right (FR) F2L pair relative to current centers (D=31, F=22, R=13).
 * Independent of the other 3 F2L slots and U-layer OLL state.
 * Returns null if either piece is outside the 4 U-layer slots + FR slot.
 */
export function getF2LFingerprint(state: CubeState54): string | null {
  const dColor = state[31];
  const fColor = state[22];
  const rColor = state[13];

  let cornerPose: F2lCornerPose | null = null;
  for (const slot of F2L_CORNER_KEYS) {
    const [i0, i1, i2] = F2L_CORNER_SLOTS[slot];
    const c0 = state[i0];
    const c1 = state[i1];
    const c2 = state[i2];
    const hasD = c0 === dColor || c1 === dColor || c2 === dColor;
    const hasF = c0 === fColor || c1 === fColor || c2 === fColor;
    const hasR = c0 === rColor || c1 === rColor || c2 === rColor;
    if (hasD && hasF && hasR) {
      const ori = (c0 === dColor ? 0 : c1 === dColor ? 1 : 2) as 0 | 1 | 2;
      cornerPose = { slot, ori };
      break;
    }
  }
  if (!cornerPose) return null;

  let edgePose: F2lEdgePose | null = null;
  for (const slot of F2L_EDGE_KEYS) {
    const [i0, i1] = F2L_EDGE_SLOTS[slot];
    const c0 = state[i0];
    const c1 = state[i1];
    if ((c0 === fColor && c1 === rColor) || (c0 === rColor && c1 === fColor)) {
      edgePose = { slot, ori: c0 === fColor ? 0 : 1 };
      break;
    }
  }
  if (!edgePose) return null;

  return formatF2LFingerprint(cornerPose, edgePose);
}

let f2lTableCache: Map<string, RecognitionMatch> | null = null;

function buildF2LTable(): Map<string, RecognitionMatch> {
  const table = new Map<string, RecognitionMatch>();
  for (const c of F2L_CASES) {
    const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
    for (let auf = 0; auf < 4; auf++) {
      const s = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
      const fp = getF2LFingerprint(s);
      if (!fp) {
        throw new Error(`F2L setup for ${c.id} AUF ${auf} placed target pair outside U/FR`);
      }
      const existing = table.get(fp);
      if (existing && existing.caseId !== c.id) {
        throw new Error(`F2L fingerprint collision between ${existing.caseId} and ${c.id} (${fp})`);
      }
      if (!existing) {
        table.set(fp, { caseId: c.id, auf: auf as 0 | 1 | 2 | 3 });
      }
    }
  }
  return table;
}

export function lookupF2LFingerprint(fp: string): RecognitionMatch | null {
  if (!f2lTableCache) f2lTableCache = buildF2LTable();
  return f2lTableCache.get(fp) ?? null;
}

export function recognizeF2L(state: CubeState54): RecognitionMatch | null {
  const fp = getF2LFingerprint(state);
  return fp ? lookupF2LFingerprint(fp) : null;
}
