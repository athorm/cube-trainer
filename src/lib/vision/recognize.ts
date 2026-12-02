import { getAlgCaseById, OLL_CASES } from "@/data/algs";
import { applyMoves, getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import {
  getEOLLFingerprint,
  lookupOLL1CornerFingerprint,
  lookupOLLFingerprint,
  lookupPLL2SideFingerprint,
  type RecognitionMatch,
} from "@/lib/cube/fingerprints";
import type { CubeColorName } from "@/lib/vision/color";
import type { AlgCase } from "@/types/cube";

export type ScannerMode = "PLL" | "OLL";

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
