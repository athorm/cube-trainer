import { getStateFromMoves } from "@/lib/cube/engine";
import { FACES_ORDER } from "@/lib/vision/onnxCube";
import type { CubeState54, FaceColor } from "@/types/cube";

export interface ScrambleVerificationResult {
  matched: boolean;
  expected: CubeState54;
  scanned: CubeState54;
  diffIndices: number[];
  diffFaces: FaceColor[];
}

/**
 * Compares a 54-sticker WCA-oriented scanned cube against the expected state of `scramble`.
 */
export function verifyScannedScramble(
  scanned: CubeState54,
  scramble: string
): ScrambleVerificationResult {
  const expected = getStateFromMoves(scramble);
  const diffIndices: number[] = [];
  const diffFaceSet = new Set<FaceColor>();

  for (let i = 0; i < 54; i++) {
    if (scanned[i] !== expected[i]) {
      diffIndices.push(i);
      diffFaceSet.add(FACES_ORDER[Math.floor(i / 9)]);
    }
  }

  return {
    matched: diffIndices.length === 0,
    expected,
    scanned,
    diffIndices,
    diffFaces: FACES_ORDER.filter((f) => diffFaceSet.has(f)),
  };
}
