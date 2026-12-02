import { getAlgCaseById, OLL_CASES } from "@/data/algs";
import { applyMoves, getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import {
  F2L_CORNER_SLOTS,
  F2L_EDGE_SLOTS,
  formatF2LFingerprint,
  getEOLLFingerprint,
  lookupF2LFingerprint,
  lookupOLL1CornerFingerprint,
  lookupOLLFingerprint,
  lookupPLL2SideFingerprint,
  type F2lCornerPose,
  type F2lCornerSlot,
  type F2lEdgePose,
  type F2lEdgeSlot,
  type RecognitionMatch,
} from "@/lib/cube/fingerprints";
import type { CubeColorName } from "@/lib/vision/color";
import type { AlgCase } from "@/types/cube";

export type ScannerMode = "AUTO" | "PLL" | "OLL" | "F2L";

export type PreAuf = "" | "U" | "U2" | "U'";

export interface ScannedMatch {
  algCase: AlgCase;
  auf: 0 | 1 | 2 | 3;
  preAuf: PreAuf;
  preAufLabel: string;
}

/**
 * Standard WCA cyclic side order around Yellow-on-U (z2) going F -> R -> B -> L.
 */
export const SIDE_CYCLE_Z2: readonly CubeColorName[] = [
  "green",
  "orange",
  "blue",
  "red",
] as const;

const AUF_MOVES = ["", "U", "U2", "U'"] as const;

/**
 * Converts a stored forward AUF offset (0..3) into the actionable pre-AUF turn
 * the user executes BEFORE the algorithm.
 */
export function preAufFromOffset(auf: 0 | 1 | 2 | 3): {
  preAuf: PreAuf;
  preAufLabel: string;
} {
  switch (auf) {
    case 0:
      return { preAuf: "", preAufLabel: "No AUF" };
    case 1:
      return { preAuf: "U'", preAufLabel: "Pre-AUF: U'" };
    case 2:
      return { preAuf: "U2", preAufLabel: "Pre-AUF: U2" };
    case 3:
      return { preAuf: "U", preAufLabel: "Pre-AUF: U" };
  }
}

export function recognizeScannedPLL(
  frontTop3: readonly CubeColorName[],
  rightTop3: readonly CubeColorName[]
): ScannedMatch | null {
  if (frontTop3.length !== 3 || rightTop3.length !== 3) return null;
  const six = [...frontTop3, ...rightTop3];

  const ranks: number[] = [];
  for (const color of six) {
    const rank = SIDE_CYCLE_Z2.indexOf(color);
    if (rank === -1) return null;
    ranks.push(rank);
  }

  const anchor = ranks[0];
  const fp6 = ranks.map((r) => String((r - anchor + 4) % 4)).join("");
  const match = lookupPLL2SideFingerprint(fp6);
  if (!match) return null;

  const algCase = getAlgCaseById(match.caseId);
  if (!algCase) return null;

  const { preAuf, preAufLabel } = preAufFromOffset(match.auf);
  return { algCase, auf: match.auf, preAuf, preAufLabel };
}

export interface ScannedOLLInput {
  u9: readonly CubeColorName[];
  frontTop3: readonly CubeColorName[];
  rightTop3: readonly CubeColorName[];
  backTop3: readonly CubeColorName[];
  leftTop3: readonly CubeColorName[];
  uColor?: CubeColorName;
  /** True after a 2-shot scan where the user rotated y2 and holds Shot 2's orientation. */
  fromShot2Hold?: boolean;
}

export function recognizeScannedOLL({
  u9,
  frontTop3,
  rightTop3,
  backTop3,
  leftTop3,
  uColor = "yellow",
  fromShot2Hold = false,
}: ScannedOLLInput): ScannedMatch | null {
  if (
    u9.length !== 9 ||
    frontTop3.length !== 3 ||
    rightTop3.length !== 3 ||
    backTop3.length !== 3 ||
    leftTop3.length !== 3
  ) {
    return null;
  }

  const all21 = [...u9, ...frontTop3, ...rightTop3, ...backTop3, ...leftTop3];
  const fp21 = all21.map((c) => (c === uColor ? "1" : "0")).join("");
  const match = lookupOLLFingerprint(fp21);
  if (!match) return null;

  const algCase = getAlgCaseById(match.caseId);
  if (!algCase) return null;

  // After y2 (Shot 2), the cube's U-layer pattern is rotated 180° relative to Shot 1
  const effectiveAuf = (
    fromShot2Hold ? (match.auf + 2) % 4 : match.auf
  ) as 0 | 1 | 2 | 3;
  const { preAuf, preAufLabel } = preAufFromOffset(effectiveAuf);
  return { algCase, auf: effectiveAuf, preAuf, preAufLabel };
}

/**
 * Recognizes any of the 57 Full OLL cases from ONE single corner view (U0..8 + F0..2 + R0..2).
 */
export function recognizeScannedOLL1Corner(
  u9: readonly CubeColorName[],
  frontTop3: readonly CubeColorName[],
  rightTop3: readonly CubeColorName[],
  uColor: CubeColorName = "yellow"
): ScannedMatch | null {
  if (u9.length !== 9 || frontTop3.length !== 3 || rightTop3.length !== 3) {
    return null;
  }
  const all15 = [...u9, ...frontTop3, ...rightTop3];
  const fp15 = all15.map((c) => (c === uColor ? "1" : "0")).join("");
  const match = lookupOLL1CornerFingerprint(fp15);
  if (!match) return null;

  const algCase = getAlgCaseById(match.caseId);
  if (!algCase) return null;

  const { preAuf, preAufLabel } = preAufFromOffset(match.auf);
  return { algCase, auf: match.auf, preAuf, preAufLabel };
}

let eollTableCache: Map<string, RecognitionMatch> | null = null;

function buildEOLLTable(): Map<string, RecognitionMatch> {
  const table = new Map<string, RecognitionMatch>();
  for (const c of OLL_CASES.filter((x) => x.group === "2-Look EOLL")) {
    const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
    for (let auf = 0; auf < 4; auf++) {
      const s = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
      const fp = getEOLLFingerprint(s);
      if (!table.has(fp)) {
        table.set(fp, { caseId: c.id, auf: auf as 0 | 1 | 2 | 3 });
      }
    }
  }
  return table;
}

export function recognizeScannedEOLL(
  u9: readonly CubeColorName[],
  uColor: CubeColorName = "yellow"
): ScannedMatch | null {
  if (u9.length !== 9) return null;
  const fp4 = [1, 3, 5, 7].map((i) => (u9[i] === uColor ? "1" : "0")).join("");
  if (fp4 === "1111") return null; // Edges already oriented; use OCLL/Full OLL

  if (!eollTableCache) eollTableCache = buildEOLLTable();
  const match = eollTableCache.get(fp4);
  if (!match) return null;

  const algCase = getAlgCaseById(match.caseId);
  if (!algCase) return null;

  const { preAuf, preAufLabel } = preAufFromOffset(match.auf);
  return { algCase, auf: match.auf, preAuf, preAufLabel };
}

export type F2lScanResult =
  | {
      status: "matched";
      match: ScannedMatch;
      corner: F2lCornerPose;
      edge: F2lEdgePose;
    }
  | { status: "solved" }
  | {
      status: "need_back_glimpse";
      missing: ("corner" | "edge")[];
      neededSides: ("B" | "L")[];
    }
  | { status: "not_in_u_or_fr" };

type SideFaceId = "F" | "R" | "B" | "L";

const SIDE_SHIFT: Record<SideFaceId, 0 | 1 | 2 | 3> = {
  F: 0,
  R: 1,
  B: 2,
  L: 3,
};

const SIDE_COLOR_Z2: Record<SideFaceId, CubeColorName> = {
  F: "green",
  R: "orange",
  B: "blue",
  L: "red",
};

const NEXT_SIDE: Record<SideFaceId, SideFaceId> = {
  F: "R",
  R: "B",
  B: "L",
  L: "F",
};

const CW_FACE = [6, 3, 0, 7, 4, 1, 8, 5, 2] as const;
const CCW_FACE = [2, 5, 8, 1, 4, 7, 0, 3, 6] as const;

function rotatePartialYOnce(
  src: readonly (CubeColorName | null)[]
): (CubeColorName | null)[] {
  const out = Array<CubeColorName | null>(54).fill(null);
  for (let i = 0; i < 9; i++) {
    out[i] = src[CW_FACE[i]]; // U rotates CW
    out[27 + i] = src[27 + CCW_FACE[i]]; // D rotates CCW
    out[18 + i] = src[9 + i]; // new F <- old R
    out[9 + i] = src[45 + i]; // new R <- old B
    out[45 + i] = src[36 + i]; // new B <- old L
    out[36 + i] = src[18 + i]; // new L <- old F
  }
  return out;
}

function rotatePartialY(
  src: readonly (CubeColorName | null)[],
  times: number
): (CubeColorName | null)[] {
  let cur = [...src];
  for (let t = 0; t < times; t++) {
    cur = rotatePartialYOnce(cur);
  }
  return cur;
}

const F2L_CORNER_KEYS: readonly F2lCornerSlot[] = ["UFR", "UFL", "UBL", "UBR", "DFR"];
const F2L_EDGE_KEYS: readonly F2lEdgeSlot[] = ["UF", "UR", "UB", "UL", "FR"];

function matchCornerTupleCW(
  s0: CubeColorName | null,
  s1: CubeColorName | null,
  s2: CubeColorName | null,
  dColor: CubeColorName,
  fColor: CubeColorName,
  rColor: CubeColorName
): 0 | 1 | 2 | null {
  const triple = [s0, s1, s2] as const;
  const knownCount = (s0 ? 1 : 0) + (s1 ? 1 : 0) + (s2 ? 1 : 0);
  if (knownCount < 2) return null;

  if (knownCount === 3) {
    if (s0 === dColor && s1 === fColor && s2 === rColor) return 0;
    if (s1 === dColor && s2 === fColor && s0 === rColor) return 1;
    if (s2 === dColor && s0 === fColor && s1 === rColor) return 2;
    return null;
  }

  for (let k = 0; k < 3; k++) {
    const a = triple[k];
    const b = triple[(k + 1) % 3];
    if (!a || !b) continue;
    if (a === dColor && b === fColor) return k as 0 | 1 | 2;
    if (a === fColor && b === rColor) return ((k + 2) % 3) as 0 | 1 | 2;
    if (a === rColor && b === dColor) return ((k + 1) % 3) as 0 | 1 | 2;
  }
  return null;
}

/**
 * Recognizes an F2L case directly from an explicit corner and edge pose (used by F2lPieceEditor).
 */
export function recognizeF2LPose(
  corner: F2lCornerPose,
  edge: F2lEdgePose
): ScannedMatch | null {
  const fp = formatF2LFingerprint(corner, edge);
  const match = lookupF2LFingerprint(fp);
  if (!match) return null;
  const algCase = getAlgCaseById(match.caseId);
  if (!algCase) return null;
  const { preAuf, preAufLabel } = preAufFromOffset(match.auf);
  return { algCase, auf: match.auf, preAuf, preAufLabel };
}

/**
 * Recognizes the Front-Right (FR) F2L pair from a partial CFOP z2 state (1-glance when both
 * pieces are front-visible via 2-sticker CW chirality, or 2-glance after glimpsing B/L).
 */
export function recognizeScannedF2L(
  partialZ2: readonly (CubeColorName | null)[],
  targetFrontFace: SideFaceId
): F2lScanResult {
  const rotated = rotatePartialY(partialZ2, SIDE_SHIFT[targetFrontFace]);
  const dColor: CubeColorName = "white";
  const fColor = SIDE_COLOR_Z2[targetFrontFace];
  const rColor = SIDE_COLOR_Z2[NEXT_SIDE[targetFrontFace]];
  const cornerColors = new Set<CubeColorName>([dColor, fColor, rColor]);
  const edgeColors = new Set<CubeColorName>([fColor, rColor]);

  let cornerPose: F2lCornerPose | null = null;
  for (const slot of F2L_CORNER_KEYS) {
    const [i0, i1, i2] = F2L_CORNER_SLOTS[slot];
    const ori = matchCornerTupleCW(
      rotated[i0],
      rotated[i1],
      rotated[i2],
      dColor,
      fColor,
      rColor
    );
    if (ori !== null) {
      cornerPose = { slot, ori };
      break;
    }
  }

  let edgePose: F2lEdgePose | null = null;
  for (const slot of F2L_EDGE_KEYS) {
    const [i0, i1] = F2L_EDGE_SLOTS[slot];
    const c0 = rotated[i0];
    const c1 = rotated[i1];
    if (!c0 || !c1) continue;
    if (c0 === fColor && c1 === rColor) {
      edgePose = { slot, ori: 0 };
      break;
    }
    if (c0 === rColor && c1 === fColor) {
      edgePose = { slot, ori: 1 };
      break;
    }
  }

  if (cornerPose && edgePose) {
    if (
      cornerPose.slot === "DFR" &&
      cornerPose.ori === 0 &&
      edgePose.slot === "FR" &&
      edgePose.ori === 0
    ) {
      return { status: "solved" };
    }
    const match = recognizeF2LPose(cornerPose, edgePose);
    if (match) {
      return { status: "matched", match, corner: cornerPose, edge: edgePose };
    }
    return { status: "not_in_u_or_fr" };
  }

  const missing: ("corner" | "edge")[] = [];
  const neededSideSet = new Set<"B" | "L">();

  if (!cornerPose) {
    const [u0, l0, b2] = F2L_CORNER_SLOTS.UBL;
    const ublVals = [rotated[u0], rotated[l0], rotated[b2]];
    const ublKnown = ublVals.filter((v): v is CubeColorName => v !== null);
    const ublPossible =
      ublKnown.length < 2 && ublKnown.every((v) => cornerColors.has(v));
    if (ublPossible) {
      missing.push("corner");
      if (!rotated[l0]) neededSideSet.add("L");
      if (!rotated[b2]) neededSideSet.add("B");
    }
  }

  if (!edgePose) {
    const [u1, b1] = F2L_EDGE_SLOTS.UB;
    const ubPossible =
      !rotated[b1] && (!rotated[u1] || edgeColors.has(rotated[u1]));
    const [u3, l1] = F2L_EDGE_SLOTS.UL;
    const ulPossible =
      !rotated[l1] && (!rotated[u3] || edgeColors.has(rotated[u3]));

    if (ubPossible || ulPossible) {
      missing.push("edge");
      if (ubPossible) neededSideSet.add("B");
      if (ulPossible) neededSideSet.add("L");
    }
  }

  if (missing.length > 0) {
    return {
      status: "need_back_glimpse",
      missing,
      neededSides: Array.from(neededSideSet),
    };
  }

  return { status: "not_in_u_or_fr" };
}
