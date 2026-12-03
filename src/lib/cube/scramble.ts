const FACES = ["U", "D", "R", "L", "F", "B"] as const;
const AXIS_OF: Record<(typeof FACES)[number], number> = {
  U: 0,
  D: 0,
  R: 1,
  L: 1,
  F: 2,
  B: 2,
};
const MODIFIERS = ["", "'", "2"] as const;

function randomIndex(max: number): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Pure-TS 20-move non-redundant 3x3 scramble generator (never repeats the same face
 * or redundant parallel-axis triplets like R L R). Instant, zero WebWorker/WASM bundle.
 */
export function generateScramble333Sync(length = 20): string {
  const moves: string[] = [];
  let prevFace: (typeof FACES)[number] | null = null;
  let prevPrevFace: (typeof FACES)[number] | null = null;

  while (moves.length < length) {
    const face = FACES[randomIndex(FACES.length)];
    if (face === prevFace) continue;
    if (
      prevFace &&
      prevPrevFace &&
      AXIS_OF[face] === AXIS_OF[prevFace] &&
      AXIS_OF[face] === AXIS_OF[prevPrevFace]
    ) {
      continue;
    }
    const mod = MODIFIERS[randomIndex(MODIFIERS.length)];
    moves.push(`${face}${mod}`);
    prevPrevFace = prevFace;
    prevFace = face;
  }
  return moves.join(" ");
}

export async function generateScramble333(length = 20): Promise<string> {
  return generateScramble333Sync(length);
}
