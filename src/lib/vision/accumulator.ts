import type { CubeColorName } from "@/lib/vision/color";
import {
  CELLS,
  CLASS_TO_COLOR,
  createEmptyPartialCube,
  FACES_ORDER,
  WCA_TO_Z2_INDEX,
  type PartialCubeZ2,
  type SideFace,
} from "@/lib/vision/onnxCube";
import type { CubeState54, FaceColor } from "@/types/cube";

const SIDE_PAIRS: readonly [SideFace, SideFace][] = [
  ["F", "R"],
  ["R", "B"],
  ["B", "L"],
  ["L", "F"],
];

const Z2_CENTER_TO_SIDE: Record<number, SideFace> = {
  22: "F",
  13: "R",
  49: "B",
  40: "L",
};

const CENTER_INDICES = new Set([4, 13, 22, 31, 40, 49]);

export interface CubeAccumulatorOptions {
  minFaceletFrames?: number;
  maxEffectiveFrames?: number;
  decay?: number;
  minPosterior?: number;
  coveredMax?: number;
  minCenterProb?: number;
}

export interface AccumulatorFrameResult {
  hypothesis: number;
  cellColors: (CubeColorName | null)[];
  visibleFaces: FaceColor[];
  frontFace: SideFace | null;
  seesYellowTop: boolean;
}

/**
 * Multi-glance Bayesian log-probability accumulator over all 54 WCA facelets.
 * Fuses `reader-3.onnx` softmax probabilities across frames with capped exponential decay
 * so 2 opposite corners lock all 6 faces while rejecting transient mid-turn blur.
 */
export class CubeAccumulator {
  private readonly logScores = new Float64Array(54 * 6);
  private readonly weights = new Float64Array(54);
  private readonly counts = new Uint16Array(54);
  private readonly minFaceletFrames: number;
  private readonly maxEffectiveFrames: number;
  private readonly decay: number;
  private readonly minPosterior: number;
  private readonly coveredMax: number;
  private readonly minCenterProb: number;

  constructor(options: CubeAccumulatorOptions = {}) {
    this.minFaceletFrames = options.minFaceletFrames ?? 3;
    this.maxEffectiveFrames = options.maxEffectiveFrames ?? 8;
    this.decay = options.decay ?? 0.85;
    this.minPosterior = options.minPosterior ?? 0.7;
    this.coveredMax = options.coveredMax ?? 0.5;
    this.minCenterProb = options.minCenterProb ?? 0.45;
  }

  reset(): void {
    this.logScores.fill(0);
    this.weights.fill(0);
    this.counts.fill(0);
  }

  pushFrame(
    probs: Float32Array,
    inside: readonly boolean[]
  ): AccumulatorFrameResult | null {
    const centerCells = [4, 13, 22].filter(
      (n) => inside[n] && probs[n * 7 + 6] <= this.coveredMax
    );
    if (centerCells.length < 2) return null;

    let bestH = -1;
    let bestCost = Infinity;
    let bestMinProb = 0;

    for (let h = 0; h < CELLS.length; h++) {
      const cells = CELLS[h];
      let cost = 0;
      let minProb = 1;
      for (const c of centerCells) {
        const expectedClass = Math.floor(cells[c] / 9);
        const p = probs[c * 7 + expectedClass];
        if (p < minProb) minProb = p;
        cost += -Math.log(Math.max(1e-4, p));
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestH = h;
        bestMinProb = minProb;
      }
    }

    if (bestH < 0 || bestMinProb < this.minCenterProb) return null;

    const cells = CELLS[bestH];
    const cellColors: (CubeColorName | null)[] = Array<CubeColorName | null>(27).fill(
      null
    );

    for (let n = 0; n < 27; n++) {
      if (!inside[n] || probs[n * 7 + 6] > this.coveredMax) continue;
      const wcaIdx = cells[n];
      const offset = wcaIdx * 6;

      if (this.counts[wcaIdx] >= this.maxEffectiveFrames) {
        for (let c = 0; c < 6; c++) {
          this.logScores[offset + c] *= this.decay;
        }
        this.weights[wcaIdx] *= this.decay;
      }

      let bestClass = 0;
      let bestProb = -1;
      for (let c = 0; c < 6; c++) {
        const p = probs[n * 7 + c];
        if (p > bestProb) {
          bestProb = p;
          bestClass = c;
        }
        this.logScores[offset + c] += Math.log(Math.max(1e-3, p));
      }

      this.weights[wcaIdx] += 1;
      if (this.counts[wcaIdx] < 65535) {
        this.counts[wcaIdx] += 1;
      }
      cellColors[n] = CLASS_TO_COLOR[bestClass];
    }

    const visibleFaces: FaceColor[] = [4, 13, 22].map(
      (c) => FACES_ORDER[Math.floor(cells[c] / 9)]
    );

    const z2Centers = [4, 13, 22].map((c) => WCA_TO_Z2_INDEX[cells[c]]);
    const seesYellowTop = z2Centers.includes(4);
    const visibleSides = new Set<SideFace>();
    for (const ctr of z2Centers) {
      const side = Z2_CENTER_TO_SIDE[ctr];
      if (side) visibleSides.add(side);
    }

    let frontFace: SideFace | null = null;
    for (const [first, second] of SIDE_PAIRS) {
      if (visibleSides.has(first) && visibleSides.has(second)) {
        frontFace = first;
        break;
      }
    }

    return {
      hypothesis: bestH,
      cellColors,
      visibleFaces,
      frontFace,
      seesYellowTop,
    };
  }

  getFacelet(wcaIdx: number): FaceColor | null {
    if (CENTER_INDICES.has(wcaIdx)) {
      return this.counts[wcaIdx] >= 1 ? FACES_ORDER[Math.floor(wcaIdx / 9)] : null;
    }
    if (this.counts[wcaIdx] < this.minFaceletFrames) return null;

    const offset = wcaIdx * 6;
    let maxScore = -Infinity;
    let bestClass = 0;
    for (let c = 0; c < 6; c++) {
      const s = this.logScores[offset + c];
      if (s > maxScore) {
        maxScore = s;
        bestClass = c;
      }
    }

    let sumExp = 0;
    for (let c = 0; c < 6; c++) {
      sumExp += Math.exp(this.logScores[offset + c] - maxScore);
    }
    const posterior = 1 / sumExp;
    if (posterior < this.minPosterior) return null;

    return FACES_ORDER[bestClass];
  }

  getStateWca(): (FaceColor | null)[] {
    return Array.from({ length: 54 }, (_, i) => this.getFacelet(i));
  }

  getFullStateWca(): CubeState54 | null {
    const out: FaceColor[] = [];
    for (let i = 0; i < 54; i++) {
      const f = this.getFacelet(i);
      if (!f) return null;
      out.push(f);
    }
    return out;
  }

  /**
   * Returns a globally optimal 54-sticker WCA state enforcing the physical 3x3 invariant
   * (exactly 8 non-center stickers of each color + 6 fixed centers) via exact shortest-augmenting-path
   * min-cost flow over mean-normalized log-probabilities. Self-corrects Red/Orange & Yellow/White lighting bias.
   */
  getBalancedFullStateWca(): CubeState54 | null {
    const nonCenters: number[] = [];
    for (let i = 0; i < 54; i++) {
      if (CENTER_INDICES.has(i)) {
        if (this.counts[i] < 1) return null;
      } else {
        if (this.counts[i] < this.minFaceletFrames || this.weights[i] <= 0) {
          return null;
        }
        nonCenters.push(i);
      }
    }

    const n = nonCenters.length; // 48
    const mean = new Float64Array(n * 6);
    const assign = new Int8Array(n);
    const colorCounts = new Int16Array(6);

    for (let k = 0; k < n; k++) {
      const wcaIdx = nonCenters[k];
      const w = this.weights[wcaIdx];
      let bestC = 0;
      let bestScore = -Infinity;
      for (let c = 0; c < 6; c++) {
        const m = this.logScores[wcaIdx * 6 + c] / w;
        mean[k * 6 + c] = m;
        if (m > bestScore) {
          bestScore = m;
          bestC = c;
        }
      }
      assign[k] = bestC;
      colorCounts[bestC] += 1;
    }

    // Successive shortest augmenting paths on the 6-color residual graph (exact global optimum)
    for (let iter = 0; iter < 48; iter++) {
      let hasExcess = false;
      for (let c = 0; c < 6; c++) {
        if (colorCounts[c] > 8) {
          hasExcess = true;
          break;
        }
      }
      if (!hasExcess) break;

      const edgeCost = new Float64Array(36).fill(Infinity);
      const edgeItem = new Int16Array(36).fill(-1);
      for (let k = 0; k < n; k++) {
        const u = assign[k];
        const base = mean[k * 6 + u];
        for (let v = 0; v < 6; v++) {
          if (v === u) continue;
          const cost = base - mean[k * 6 + v];
          const idx = u * 6 + v;
          if (cost < edgeCost[idx]) {
            edgeCost[idx] = cost;
            edgeItem[idx] = k;
          }
        }
      }

      const dist = new Float64Array(6).fill(Infinity);
      const prevColor = new Int8Array(6).fill(-1);
      for (let c = 0; c < 6; c++) {
        if (colorCounts[c] > 8) dist[c] = 0;
      }

      for (let step = 0; step < 5; step++) {
        for (let u = 0; u < 6; u++) {
          if (!Number.isFinite(dist[u])) continue;
          for (let v = 0; v < 6; v++) {
            if (u === v) continue;
            const cand = dist[u] + edgeCost[u * 6 + v];
            if (cand < dist[v] - 1e-12) {
              dist[v] = cand;
              prevColor[v] = u;
            }
          }
        }
      }

      let target = -1;
      let bestDist = Infinity;
      for (let c = 0; c < 6; c++) {
        if (colorCounts[c] < 8 && dist[c] < bestDist) {
          bestDist = dist[c];
          target = c;
        }
      }
      if (target < 0) break;

      let cur = target;
      while (prevColor[cur] !== -1) {
        const u = prevColor[cur];
        const item = edgeItem[u * 6 + cur];
        assign[item] = cur;
        colorCounts[u] -= 1;
        colorCounts[cur] += 1;
        cur = u;
      }
    }

    const out: FaceColor[] = Array<FaceColor>(54);
    for (const cIdx of CENTER_INDICES) {
      out[cIdx] = FACES_ORDER[Math.floor(cIdx / 9)];
    }
    for (let k = 0; k < n; k++) {
      out[nonCenters[k]] = FACES_ORDER[assign[k]];
    }
    return out;
  }

  /** Reports whether each face has enough frame samples to enter balanced 54-sticker decoding. */
  getSampledFaceCoverage(): Record<FaceColor, boolean> {
    const coverage = { U: true, R: true, F: true, D: true, L: true, B: true };
    for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
      const face = FACES_ORDER[faceIdx];
      for (let local = 0; local < 9; local++) {
        const idx = faceIdx * 9 + local;
        const req = CENTER_INDICES.has(idx) ? 1 : this.minFaceletFrames;
        if (this.counts[idx] < req) {
          coverage[face] = false;
          break;
        }
      }
    }
    return coverage;
  }

  getFaceCoverage(): Record<FaceColor, boolean> {
    const coverage = { U: true, R: true, F: true, D: true, L: true, B: true };
    for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
      const face = FACES_ORDER[faceIdx];
      for (let local = 0; local < 9; local++) {
        if (!this.getFacelet(faceIdx * 9 + local)) {
          coverage[face] = false;
          break;
        }
      }
    }
    return coverage;
  }

  /**
   * Projects accumulated WCA stickers into CFOP z2 (Yellow-on-U) PartialCubeZ2 coordinates
   * without applying OLL's white->yellow glare remap (F2L needs White distinct from Yellow).
   */
  getStateZ2(): PartialCubeZ2 {
    const out = createEmptyPartialCube();
    for (let wcaIdx = 0; wcaIdx < 54; wcaIdx++) {
      const face = this.getFacelet(wcaIdx);
      if (!face) continue;
      const classIdx = FACES_ORDER.indexOf(face);
      out[WCA_TO_Z2_INDEX[wcaIdx]] = CLASS_TO_COLOR[classIdx];
    }
    return out;
  }
}
