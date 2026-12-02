"use client";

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

function fallbackScramble333(length = 20): string {
  const moves: string[] = [];
  let prevFace: (typeof FACES)[number] | null = null;
  let prevPrevFace: (typeof FACES)[number] | null = null;

  while (moves.length < length) {
    const face = FACES[Math.floor(Math.random() * FACES.length)];
    if (face === prevFace) continue;
    if (
      prevFace &&
      prevPrevFace &&
      AXIS_OF[face] === AXIS_OF[prevFace] &&
      AXIS_OF[face] === AXIS_OF[prevPrevFace]
    ) {
      continue;
    }
    const mod = MODIFIERS[Math.floor(Math.random() * MODIFIERS.length)];
    moves.push(`${face}${mod}`);
    prevPrevFace = prevFace;
    prevFace = face;
  }
  return moves.join(" ");
}

/**
 * Generates a WCA random-state 3x3 scramble via cubing/scramble in the browser,
 * falling back cleanly to a non-canceling 20-move scramble if WebWorkers are unavailable.
 */
export async function generateScramble333(): Promise<string> {
  if (typeof window === "undefined") {
    return fallbackScramble333();
  }
  try {
    const { randomScrambleForEvent } = await import("cubing/scramble");
    const alg = await Promise.race([
      randomScrambleForEvent("333"),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("scramble timeout")), 2500)
      ),
    ]);
    const text = alg.toString().trim();
    return text || fallbackScramble333();
  } catch {
    return fallbackScramble333();
  }
}
