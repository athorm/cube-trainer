import { describe, expect, it } from "vitest";
import {
  classifyRgb,
  DEFAULT_CALIBRATION,
  deltaE76,
  rgbToLab,
  samplePatchRgb,
  type CubeColorName,
  type RgbColor,
} from "@/lib/vision/color";

describe("CIE LAB color pipeline", () => {
  it("converts reference sRGB values accurately to CIE LAB", () => {
    const white = rgbToLab({ r: 255, g: 255, b: 255 });
    expect(white.l).toBeCloseTo(100, 0);
    expect(Math.abs(white.a)).toBeLessThan(1);
    expect(Math.abs(white.b)).toBeLessThan(1);

    const black = rgbToLab({ r: 0, g: 0, b: 0 });
    expect(black.l).toBeCloseTo(0, 1);

    expect(deltaE76(white, black)).toBeCloseTo(100, 0);
  });

  it("classifies all 6 standard cube colors including red vs orange and white vs yellow", () => {
    const samples: Record<CubeColorName, RgbColor> = {
      yellow: { r: 245, g: 215, b: 25 },
      white: { r: 242, g: 244, b: 246 },
      green: { r: 20, g: 165, b: 70 },
      orange: { r: 245, g: 120, b: 20 },
      blue: { r: 25, g: 85, b: 215 },
      red: { r: 195, g: 25, b: 35 },
    };

    for (const [expected, rgb] of Object.entries(samples) as [
      CubeColorName,
      RgbColor,
    ][]) {
      const result = classifyRgb(rgb, DEFAULT_CALIBRATION);
      expect(result.color, `sample ${expected}`).toBe(expected);
      expect(result.confidence).toBeGreaterThan(0.25);
    }
  });

  it("trims bright specular glare and dark border pixels when sampling a patch", () => {
    // 20x20 image filled with orange (240, 120, 20), plus 10% white glare and 10% black gaps
    const width = 20;
    const height = 20;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      let r = 240;
      let g = 120;
      let b = 20;
      if (i % 10 === 0) {
        r = 255;
        g = 255;
        b = 255; // specular glare
      } else if (i % 10 === 1) {
        r = 0;
        g = 0;
        b = 0; // dark sticker border
      }
      pixels[i * 4] = r;
      pixels[i * 4 + 1] = g;
      pixels[i * 4 + 2] = b;
      pixels[i * 4 + 3] = 255;
    }

    const avg = samplePatchRgb(pixels, width, height, 10, 10, 5);
    expect(avg.r).toBeCloseTo(240, 0);
    expect(avg.g).toBeCloseTo(120, 0);
    expect(avg.b).toBeCloseTo(20, 0);
  });
});
