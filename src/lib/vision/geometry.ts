export type TiltedFace = "U" | "F" | "R";

export interface StickerCell {
  face: TiltedFace;
  index: number;
  polygon: [number, number][];
  cx: number;
  cy: number;
  sampleRadius: number;
}

export interface TiltedGuideLayout {
  width: number;
  height: number;
  center: [number, number];
  radius: number;
  cells: Record<TiltedFace, StickerCell[]>;
  labelPoints: Record<TiltedFace, [number, number]>;
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = Math.sin(Math.PI / 6);

function add(
  o: [number, number],
  a: [number, number],
  sa: number,
  b: [number, number],
  sb: number
): [number, number] {
  return [o[0] + a[0] * sa + b[0] * sb, o[1] + a[1] * sa + b[1] * sb];
}

/**
 * Generates exact isometric hexagonal 3-face geometry (U top, F bottom-left, R bottom-right)
 * for any canvas/video frame dimensions. Both the SVG guide overlay and pixel sampler
 * consume this exact coordinate map so visual guide and sampled patches never drift.
 */
export function getTiltedFaceCells(
  width: number,
  height: number
): TiltedGuideLayout {
  const radius = Math.min(width, height) * 0.36;
  const center: [number, number] = [width / 2, height / 2];

  // Three isometric edges radiating from the shared U-F-R corner vertex `center`
  const vBackLeft: [number, number] = [-COS30 * radius, -SIN30 * radius];
  const vBackRight: [number, number] = [COS30 * radius, -SIN30 * radius];
  const vDown: [number, number] = [0, radius];

  // Inner ~35% of each sticker tile (safe for both stickered and stickerless cubes)
  const cellSpan = radius / 3;
  const sampleRadius = Math.max(3, cellSpan * 0.175);

  const cellsU: StickerCell[] = [];
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3); // 0=back .. 2=front
    const c = i % 3; // 0=left .. 2=right
    const bl0 = (3 - c) / 3;
    const bl1 = (2 - c) / 3;
    const br0 = (3 - r) / 3;
    const br1 = (2 - r) / 3;
    const polygon: [number, number][] = [
      add(center, vBackLeft, bl0, vBackRight, br0),
      add(center, vBackLeft, bl1, vBackRight, br0),
      add(center, vBackLeft, bl1, vBackRight, br1),
      add(center, vBackLeft, bl0, vBackRight, br1),
    ];
    const [cx, cy] = add(center, vBackLeft, (bl0 + bl1) / 2, vBackRight, (br0 + br1) / 2);
    cellsU.push({ face: "U", index: i, polygon, cx, cy, sampleRadius });
  }

  const cellsF: StickerCell[] = [];
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3); // 0=top .. 2=bottom
    const c = i % 3; // 0=left .. 2=right
    const bl0 = (3 - c) / 3;
    const bl1 = (2 - c) / 3;
    const d0 = r / 3;
    const d1 = (r + 1) / 3;
    const polygon: [number, number][] = [
      add(center, vBackLeft, bl0, vDown, d0),
      add(center, vBackLeft, bl1, vDown, d0),
      add(center, vBackLeft, bl1, vDown, d1),
      add(center, vBackLeft, bl0, vDown, d1),
    ];
    const [cx, cy] = add(center, vBackLeft, (bl0 + bl1) / 2, vDown, (d0 + d1) / 2);
    cellsF.push({ face: "F", index: i, polygon, cx, cy, sampleRadius });
  }

  const cellsR: StickerCell[] = [];
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3); // 0=top .. 2=bottom
    const c = i % 3; // 0=front (near center) .. 2=back (far right)
    const br0 = c / 3;
    const br1 = (c + 1) / 3;
    const d0 = r / 3;
    const d1 = (r + 1) / 3;
    const polygon: [number, number][] = [
      add(center, vBackRight, br0, vDown, d0),
      add(center, vBackRight, br1, vDown, d0),
      add(center, vBackRight, br1, vDown, d1),
      add(center, vBackRight, br0, vDown, d1),
    ];
    const [cx, cy] = add(center, vBackRight, (br0 + br1) / 2, vDown, (d0 + d1) / 2);
    cellsR.push({ face: "R", index: i, polygon, cx, cy, sampleRadius });
  }

  const labelPoints: Record<TiltedFace, [number, number]> = {
    U: [center[0], center[1] - radius - 14],
    F: [center[0] - COS30 * radius * 0.62, center[1] + radius * 0.94],
    R: [center[0] + COS30 * radius * 0.62, center[1] + radius * 0.94],
  };

  return {
    width,
    height,
    center,
    radius,
    cells: { U: cellsU, F: cellsF, R: cellsR },
    labelPoints,
  };
}
