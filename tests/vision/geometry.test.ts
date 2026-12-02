import { describe, expect, it } from "vitest";
import { getTiltedFaceCells, type StickerCell } from "@/lib/vision/geometry";

function dist(a: StickerCell, b: StickerCell): number {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy);
}

describe("tilted 3-face isometric geometry", () => {
  it("places all 27 cells cleanly inside bounds with non-overlapping sample disks", () => {
    const layout = getTiltedFaceCells(640, 480);
    const all = [...layout.cells.U, ...layout.cells.F, ...layout.cells.R];
    expect(layout.cells.U).toHaveLength(9);
    expect(layout.cells.F).toHaveLength(9);
    expect(layout.cells.R).toHaveLength(9);

    for (const c of all) {
      expect(c.polygon).toHaveLength(4);
      expect(c.sampleRadius).toBeGreaterThan(3);
      expect(c.cx - c.sampleRadius).toBeGreaterThan(0);
      expect(c.cx + c.sampleRadius).toBeLessThan(640);
      expect(c.cy - c.sampleRadius).toBeGreaterThan(0);
      expect(c.cy + c.sampleRadius).toBeLessThan(480);
    }

    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        expect(dist(all[i], all[j])).toBeGreaterThan(
          all[i].sampleRadius + all[j].sampleRadius
        );
      }
    }
  });

  it("preserves exact 3D sticker adjacency across U, F, and R faces", () => {
    const { U, F, R } = getTiltedFaceCells(640, 480).cells;
    // U8 (front-right) meets F2 (front top-right) and R0 (right top-left)
    expect(dist(U[8], F[2])).toBeLessThan(dist(U[8], F[0]));
    expect(dist(U[8], R[0])).toBeLessThan(dist(U[8], R[2]));
    // U6 (front-left) meets F0 (front top-left)
    expect(dist(U[6], F[0])).toBeLessThan(dist(U[6], F[2]));
    // U2 (back-right) meets R2 (right top-right)
    expect(dist(U[2], R[2])).toBeLessThan(dist(U[2], R[0]));
    // U0 (back-left) is at the top of the hexagon
    expect(U[0].cy).toBeLessThan(U[8].cy);
    // F face is to the left of R face
    expect(F[4].cx).toBeLessThan(R[4].cx);
  });
});
