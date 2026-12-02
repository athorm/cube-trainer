import type { CubeState54, FaceColor } from "@/types/cube";

export const FACE_ORDER: readonly FaceColor[] = ["U", "R", "F", "D", "L", "B"];

export const SOLVED_STATE: CubeState54 = FACE_ORDER.flatMap((f) =>
  Array<FaceColor>(9).fill(f)
);

type Vec3 = readonly [number, number, number];

interface StickerCoord {
  index: number;
  pos: Vec3;
  normal: Vec3;
}

function buildStickerCoords(): StickerCoord[] {
  const coords: StickerCoord[] = [];
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    coords.push({ index: i, pos: [col - 1, 1, row - 1], normal: [0, 1, 0] }); // U: 0..8
  }
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    coords.push({ index: 9 + i, pos: [1, 1 - row, 1 - col], normal: [1, 0, 0] }); // R: 9..17
  }
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    coords.push({ index: 18 + i, pos: [col - 1, 1 - row, 1], normal: [0, 0, 1] }); // F: 18..26
  }
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    coords.push({ index: 27 + i, pos: [col - 1, -1, 1 - row], normal: [0, -1, 0] }); // D: 27..35
  }
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    coords.push({ index: 36 + i, pos: [-1, 1 - row, col - 1], normal: [-1, 0, 0] }); // L: 36..44
  }
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    coords.push({ index: 45 + i, pos: [1 - col, 1 - row, -1], normal: [0, 0, -1] }); // B: 45..53
  }
  return coords;
}

const STICKER_COORDS = buildStickerCoords();
const COORD_KEY = (p: Vec3, n: Vec3) =>
  `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
const COORD_TO_INDEX = new Map<string, number>(
  STICKER_COORDS.map((s) => [COORD_KEY(s.pos, s.normal), s.index])
);

type Axis = "x" | "y" | "z";

function rotateVec([x, y, z]: Vec3, axis: Axis, cwLookingFromPositive: boolean): Vec3 {
  if (axis === "x") {
    return cwLookingFromPositive ? [x, z, -y] : [x, -z, y];
  }
  if (axis === "y") {
    return cwLookingFromPositive ? [-z, y, x] : [z, y, -x];
  }
  return cwLookingFromPositive ? [y, -x, z] : [-y, x, z];
}

/**
 * Build a 54-sticker permutation table where nextState[dest] = prevState[table[dest]].
 */
function buildMoveTable(
  axis: Axis,
  cwLookingFromPositive: boolean,
  predicate: (pos: Vec3) => boolean
): readonly number[] {
  const table = Array.from({ length: 54 }, (_, i) => i);
  for (const s of STICKER_COORDS) {
    if (!predicate(s.pos)) continue;
    const newPos = rotateVec(s.pos, axis, cwLookingFromPositive);
    const newNormal = rotateVec(s.normal, axis, cwLookingFromPositive);
    const dest = COORD_TO_INDEX.get(COORD_KEY(newPos, newNormal));
    if (dest === undefined) {
      throw new Error(`Invalid sticker rotation for index ${s.index}`);
    }
    table[dest] = s.index;
  }
  return table;
}

const MOVE_TABLES: Record<string, readonly number[]> = {
  // Outer faces
  U: buildMoveTable("y", true, ([, y]) => y === 1),
  D: buildMoveTable("y", false, ([, y]) => y === -1),
  R: buildMoveTable("x", true, ([x]) => x === 1),
  L: buildMoveTable("x", false, ([x]) => x === -1),
  F: buildMoveTable("z", true, ([, , z]) => z === 1),
  B: buildMoveTable("z", false, ([, , z]) => z === -1),
  // Wide moves (2 layers)
  u: buildMoveTable("y", true, ([, y]) => y >= 0),
  d: buildMoveTable("y", false, ([, y]) => y <= 0),
  r: buildMoveTable("x", true, ([x]) => x >= 0),
  l: buildMoveTable("x", false, ([x]) => x <= 0),
  f: buildMoveTable("z", true, ([, , z]) => z >= 0),
  b: buildMoveTable("z", false, ([, , z]) => z <= 0),
  // Slices (WCA convention: M follows L, E follows D, S follows F)
  M: buildMoveTable("x", false, ([x]) => x === 0),
  E: buildMoveTable("y", false, ([, y]) => y === 0),
  S: buildMoveTable("z", true, ([, , z]) => z === 0),
  // Whole-cube rotations (x follows R, y follows U, z follows F)
  x: buildMoveTable("x", true, () => true),
  y: buildMoveTable("y", true, () => true),
  z: buildMoveTable("z", true, () => true),
};

const WIDE_ALIAS: Record<string, string> = {
  Uw: "u",
  Dw: "d",
  Rw: "r",
  Lw: "l",
  Fw: "f",
  Bw: "b",
};

export interface MoveToken {
  base: string;
  amount: 1 | 2 | 3;
}

const MOVE_TOKEN_RE = /^(Uw|Dw|Rw|Lw|Fw|Bw|[URFDLBurfdlbMESxyz])(2'|2|')?$/;

export function parseMoves(alg: string): MoveToken[] {
  if (/[\[\]]/.test(alg)) {
    throw new Error("Invalid bracket syntax in algorithm");
  }
  let depth = 0;
  for (const ch of alg) {
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth < 0) throw new Error("Unbalanced parentheses in algorithm");
    }
  }
  if (depth !== 0) {
    throw new Error("Unbalanced parentheses in algorithm");
  }

  const cleaned = alg.replace(/[()]/g, " ").trim();
  if (!cleaned) return [];

  const tokens: MoveToken[] = [];
  for (const raw of cleaned.split(/\s+/)) {
    const match = MOVE_TOKEN_RE.exec(raw);
    if (!match) {
      throw new Error(`Invalid move token: "${raw}"`);
    }
    const rawBase = match[1];
    const mod = match[2] ?? "";
    const base = WIDE_ALIAS[rawBase] ?? rawBase;
    const amount: 1 | 2 | 3 = mod === "'" ? 3 : mod === "2" || mod === "2'" ? 2 : 1;
    tokens.push({ base, amount });
  }
  return tokens;
}

export function isValidAlg(alg: string): boolean {
  try {
    parseMoves(alg);
    return true;
  } catch {
    return false;
  }
}

export function formatMoves(tokens: readonly MoveToken[]): string {
  return tokens
    .map((t) => `${t.base}${t.amount === 3 ? "'" : t.amount === 2 ? "2" : ""}`)
    .join(" ");
}

export function invertMoves(alg: string): string {
  const tokens = parseMoves(alg);
  const inverted: MoveToken[] = [];
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    const amount: 1 | 2 | 3 = t.amount === 1 ? 3 : t.amount === 3 ? 1 : 2;
    inverted.push({ base: t.base, amount });
  }
  return formatMoves(inverted);
}

export function applyMove(state: CubeState54, token: MoveToken): CubeState54 {
  const table = MOVE_TABLES[token.base];
  if (!table) {
    throw new Error(`Unknown move base: "${token.base}"`);
  }
  let current = state;
  for (let step = 0; step < token.amount; step++) {
    const next = new Array<FaceColor>(54);
    for (let i = 0; i < 54; i++) {
      next[i] = current[table[i]];
    }
    current = next;
  }
  return current;
}

export function applyMoves(state: CubeState54, alg: string): CubeState54 {
  let current = state;
  for (const token of parseMoves(alg)) {
    current = applyMove(current, token);
  }
  return current;
}

export function getStateFromMoves(alg: string): CubeState54 {
  return applyMoves(SOLVED_STATE, alg);
}

function isUniform(state: CubeState54, indices: readonly number[], centerIndex: number): boolean {
  const color = state[centerIndex];
  for (const idx of indices) {
    if (state[idx] !== color) return false;
  }
  return true;
}

const F2L_SIDE_INDICES: ReadonlyArray<{ center: number; indices: readonly number[] }> = [
  { center: 13, indices: [12, 13, 14, 15, 16, 17] }, // R middle & bottom rows
  { center: 22, indices: [21, 22, 23, 24, 25, 26] }, // F middle & bottom rows
  { center: 40, indices: [39, 40, 41, 42, 43, 44] }, // L middle & bottom rows
  { center: 49, indices: [48, 49, 50, 51, 52, 53] }, // B middle & bottom rows
];

export function isF2LSolved(state: CubeState54): boolean {
  if (!isUniform(state, [27, 28, 29, 30, 31, 32, 33, 34, 35], 31)) {
    return false;
  }
  for (const side of F2L_SIDE_INDICES) {
    if (!isUniform(state, side.indices, side.center)) return false;
  }
  return true;
}

export function isOLLSolved(state: CubeState54): boolean {
  if (!isF2LSolved(state)) return false;
  return isUniform(state, [0, 1, 2, 3, 4, 5, 6, 7, 8], 4);
}

export function isSolvedState(state: CubeState54): boolean {
  for (let face = 0; face < 6; face++) {
    const start = face * 9;
    const center = state[start + 4];
    for (let i = start; i < start + 9; i++) {
      if (state[i] !== center) return false;
    }
  }
  return true;
}

export function isPLLSolvedUpToAUF(state: CubeState54): boolean {
  let current = state;
  for (let auf = 0; auf < 4; auf++) {
    if (isSolvedState(current)) return true;
    current = applyMove(current, { base: "U", amount: 1 });
  }
  return false;
}
