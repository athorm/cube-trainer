export type CubeColorName =
  | "yellow"
  | "white"
  | "green"
  | "orange"
  | "blue"
  | "red";

export const ALL_CUBE_COLORS: readonly CubeColorName[] = [
  "yellow",
  "white",
  "green",
  "orange",
  "blue",
  "red",
] as const;

export const CUBE_COLOR_HEX: Record<CubeColorName, string> = {
  yellow: "#facc15",
  white: "#f4f4f5",
  green: "#22c55e",
  orange: "#f97316",
  blue: "#3b82f6",
  red: "#ef4444",
};

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface LabColor {
  l: number;
  a: number;
  b: number;
}

export type ColorCalibration = Record<CubeColorName, LabColor>;

export interface ColorClassification {
  color: CubeColorName;
  distance: number;
  confidence: number;
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function labPivot(t: number): number {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
}

/**
 * Converts sRGB (0..255) to CIE L*a*b* using D65 reference illuminant.
 */
export function rgbToLab({ r, g, b }: RgbColor): LabColor {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);

  // sRGB -> XYZ (D65)
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175) / 1.0;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;

  const fx = labPivot(x);
  const fy = labPivot(y);
  const fz = labPivot(z);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export function deltaE76(c1: LabColor, c2: LabColor): number {
  const dl = c1.l - c2.l;
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return Math.sqrt(dl * dl + da * da + db * db);
}

export const DEFAULT_CALIBRATION: ColorCalibration = {
  yellow: rgbToLab({ r: 240, g: 215, b: 30 }),
  white: rgbToLab({ r: 238, g: 240, b: 242 }),
  green: rgbToLab({ r: 22, g: 162, b: 74 }),
  orange: rgbToLab({ r: 242, g: 120, b: 22 }),
  blue: rgbToLab({ r: 28, g: 88, b: 210 }),
  red: rgbToLab({ r: 192, g: 28, b: 38 }),
};

/**
 * Samples pixels in [cx-r..cx+r, cy-r..cy+r], drops the brightest 15% (specular glare)
 * and darkest 15% (shadow/border gaps) by luminance, and averages the middle 70%.
 */
export function samplePatchRgb(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number
): RgbColor {
  const rInt = Math.max(1, Math.round(radius));
  const x0 = Math.max(0, Math.floor(cx - rInt));
  const x1 = Math.min(width - 1, Math.ceil(cx + rInt));
  const y0 = Math.max(0, Math.floor(cy - rInt));
  const y1 = Math.min(height - 1, Math.ceil(cy + rInt));

  const samples: Array<{ r: number; g: number; b: number; lum: number }> = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y * width + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      samples.push({ r, g, b, lum: 0.299 * r + 0.587 * g + 0.114 * b });
    }
  }

  if (samples.length === 0) {
    return { r: 0, g: 0, b: 0 };
  }

  samples.sort((a, b) => a.lum - b.lum);
  const trim = Math.floor(samples.length * 0.15);
  const slice =
    samples.length - trim * 2 > 0
      ? samples.slice(trim, samples.length - trim)
      : samples;

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const s of slice) {
    rSum += s.r;
    gSum += s.g;
    bSum += s.b;
  }

  return {
    r: rSum / slice.length,
    g: gSum / slice.length,
    b: bSum / slice.length,
  };
}

export function classifyRgb(
  rgb: RgbColor,
  calibration: ColorCalibration = DEFAULT_CALIBRATION
): ColorClassification {
  const lab = rgbToLab(rgb);
  let bestColor: CubeColorName = "yellow";
  let bestDist = Infinity;
  let secondDist = Infinity;

  for (const color of ALL_CUBE_COLORS) {
    const d = deltaE76(lab, calibration[color]);
    if (d < bestDist) {
      secondDist = bestDist;
      bestDist = d;
      bestColor = color;
    } else if (d < secondDist) {
      secondDist = d;
    }
  }

  const confidence = Math.max(
    0,
    Math.min(1, 1 - bestDist / (secondDist + 1e-6))
  );
  return { color: bestColor, distance: bestDist, confidence };
}
