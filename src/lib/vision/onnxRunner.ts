"use client";

// Adapted from darshanvss/cubecheck web/src/lib/vision.ts (AGPL-3.0) for 3x3 browser inference.

import type * as Ort from "onnxruntime-web";
import {
  cubeShaped,
  FACE_QUADS,
  squareToQuad,
  type Point,
} from "@/lib/vision/onnxCube";

type OrtModule = typeof Ort;

declare global {
  interface Window {
    ort?: OrtModule;
    __cubelensOrtQueue?: Promise<unknown>;
    __cubelensOrtModels?: Promise<OnnxCubeModels> | null;
  }
}

export interface OnnxMeta {
  corners: string;
  reader: string;
  in_px: number;
  sticker_px: number;
  sizes: number[];
  refine_margin: number;
  passes: number;
  min_present: number;
  min_find: number;
  zoom: number;
  two_faces: boolean;
  classes: string;
}

export interface OnnxCubeModels {
  ort: OrtModule;
  meta: OnnxMeta;
  finder: Ort.InferenceSession;
  refiner: Ort.InferenceSession;
  reader3: Ort.InferenceSession;
  backend: "webgpu" | "wasm";
}

interface View {
  cx: number;
  cy: number;
  side: number;
}

let runtimePromise: Promise<OrtModule> | null = null;

function loadOrtRuntime(): Promise<OrtModule> {
  if (runtimePromise) return runtimePromise;
  runtimePromise = new Promise<OrtModule>((resolve, reject) => {
    if (window.ort) {
      window.ort.env.wasm.wasmPaths = "/ort/";
      window.ort.env.wasm.numThreads = 1;
      resolve(window.ort);
      return;
    }
    const script = document.createElement("script");
    script.src = "/ort/ort.webgpu.min.js";
    script.onload = () => {
      if (!window.ort) {
        runtimePromise = null;
        reject(new Error("ONNX Runtime failed to initialize"));
        return;
      }
      window.ort.env.wasm.wasmPaths = "/ort/";
      window.ort.env.wasm.numThreads = 1;
      resolve(window.ort);
    };
    script.onerror = () => {
      runtimePromise = null;
      reject(new Error("Could not load /ort/ort.webgpu.min.js. Run `npm run setup:onnx`."));
    };
    document.head.append(script);
  });
  return runtimePromise;
}

// ONNX Runtime Web's asyncify WASM build is NOT re-entrant: concurrent session.run() calls
// (e.g. on Flip/Reset/HMR/mode switch) corrupt the WASM stack with "memory access out of bounds".
// Anchor the FIFO queue and loaded sessions on window so even Next.js Fast Refresh never overlaps calls.
function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const prev =
    (typeof window !== "undefined" ? window.__cubelensOrtQueue : undefined) ??
    Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.catch(() => undefined);
  if (typeof window !== "undefined") {
    window.__cubelensOrtQueue = tail;
  }
  return next;
}

function disposeTensor(t: unknown): void {
  if (
    t &&
    typeof t === "object" &&
    "dispose" in t &&
    typeof (t as { dispose?: unknown }).dispose === "function"
  ) {
    try {
      (t as { dispose: () => void }).dispose();
    } catch {
      // Ignore already-disposed tensors
    }
  }
}

export function loadOnnxCubeModels(base = "/models/"): Promise<OnnxCubeModels> {
  if (typeof window !== "undefined" && window.__cubelensOrtModels) {
    return window.__cubelensOrtModels;
  }
  const promise = runSerialized(() => openOnnxCubeModels(base)).catch((err) => {
    if (typeof window !== "undefined") {
      window.__cubelensOrtModels = null;
    }
    throw err;
  });
  if (typeof window !== "undefined") {
    window.__cubelensOrtModels = promise;
  }
  return promise;
}

async function openOnnxCubeModels(base: string): Promise<OnnxCubeModels> {
  const ort = await loadOrtRuntime();
  const metaResp = await fetch(`${base}meta.json`, { cache: "no-cache" });
  if (!metaResp.ok) {
    throw new Error(
      "ONNX model files not found in public/models/. Run `npm run setup:onnx`."
    );
  }
  const meta: OnnxMeta = await metaResp.json();

  const hasWebGpu = typeof navigator !== "undefined" && Reflect.has(navigator, "gpu");
  const backend: "webgpu" | "wasm" = hasWebGpu ? "webgpu" : "wasm";
  const options: Ort.InferenceSession.SessionOptions = {
    executionProviders: backend === "webgpu" ? ["webgpu", "wasm"] : ["wasm"],
  };

  const openSession = async (name: string) => {
    const resp = await fetch(`${base}${name}.onnx`);
    if (!resp.ok) {
      throw new Error(`Missing model ${base}${name}.onnx. Run \`npm run setup:onnx\`.`);
    }
    const bytes = await resp.arrayBuffer();
    return ort.InferenceSession.create(new Uint8Array(bytes), options);
  };

  // Create sequentially so WebGPU device initialization does not race
  const finder = await openSession("finder");
  const refiner = await openSession("refiner");
  const reader3 = await openSession("reader-3");

  return { ort, meta, finder, refiner, reader3, backend };
}

function fullView(w: number, h: number): View {
  return { cx: w / 2, cy: h / 2, side: Math.max(w, h) };
}

function meanPoint(pts: readonly Point[]): Point {
  const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return [x, y];
}

function refineView(corners: readonly Point[], margin: number): View {
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  return {
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    side: Math.max(1, Math.max(x1 - x0, y1 - y0) * margin),
  };
}

function cutCropTensor(
  source: HTMLCanvasElement,
  v: View,
  size: number,
  cropCanvas: HTMLCanvasElement
): Float32Array {
  const s = size / v.side;
  cropCanvas.width = size;
  cropCanvas.height = size;
  const ctx = cropCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "rgb(114, 114, 114)";
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.setTransform(
    s,
    0,
    0,
    s,
    size / 2 - v.cx * s + 0.5 * (1 - s),
    size / 2 - v.cy * s + 0.5 * (1 - s)
  );
  ctx.drawImage(source, 0, 0);

  const rgba = ctx.getImageData(0, 0, size, size).data;
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    out[i] = rgba[4 * i] / 255;
    out[n + i] = rgba[4 * i + 1] / 255;
    out[2 * n + i] = rgba[4 * i + 2] / 255;
  }
  return out;
}

async function runCornerNet(
  models: OnnxCubeModels,
  session: Ort.InferenceSession,
  source: HTMLCanvasElement,
  v: View,
  cropCanvas: HTMLCanvasElement
): Promise<{ corners: Point[]; present: number }> {
  const size = models.meta.in_px;
  const inputData = cutCropTensor(source, v, size, cropCanvas);
  return runSerialized(async () => {
    const tensor = new models.ort.Tensor("float32", inputData, [1, 3, size, size]);
    let out: Ort.InferenceSession.OnnxValueMapType | null = null;
    try {
      out = await session.run({ image: tensor });
      const xy = out.corners.data as Float32Array;
      const s = size / v.side;
      const corners: Point[] = [];
      for (let k = 0; k < xy.length / 2; k++) {
        corners.push([
          (xy[2 * k] * size - size / 2) / s + v.cx,
          (xy[2 * k + 1] * size - size / 2) / s + v.cy,
        ]);
      }
      const present = (out.present.data as Float32Array)[0];
      return { corners, present };
    } finally {
      disposeTensor(tensor);
      if (out) {
        for (const value of Object.values(out)) disposeTensor(value);
      }
    }
  });
}

export interface FoundCube {
  corners: Point[] | null;
  present: number;
}

/**
 * Locates the 7 visible 3D cube corners anywhere in `sourceCanvas`.
 * Uses fast single-pass refiner tracking when `previous` corners exist.
 */
export async function findCubeInCanvas(
  models: OnnxCubeModels,
  sourceCanvas: HTMLCanvasElement,
  previous: Point[] | null,
  cropCanvas: HTMLCanvasElement
): Promise<FoundCube> {
  const {
    passes,
    refine_margin: margin,
    min_present: minPresent,
    min_find: minFind,
    zoom,
    two_faces: twoFaces,
  } = models.meta;

  if (previous) {
    const tracked = await runCornerNet(
      models,
      models.refiner,
      sourceCanvas,
      refineView(previous, margin),
      cropCanvas
    );
    if (tracked.present >= minPresent && cubeShaped(tracked.corners, twoFaces)) {
      return { corners: tracked.corners, present: tracked.present };
    }
  }

  let step = await runCornerNet(
    models,
    models.finder,
    sourceCanvas,
    fullView(sourceCanvas.width, sourceCanvas.height),
    cropCanvas
  );

  if (zoom > 0 && step.present < minFind) {
    const [cx, cy] = meanPoint(step.corners);
    const closer = await runCornerNet(
      models,
      models.finder,
      sourceCanvas,
      { cx, cy, side: Math.min(sourceCanvas.width, sourceCanvas.height) / zoom },
      cropCanvas
    );
    if (closer.present > step.present) step = closer;
  }

  if (step.present < minFind) {
    return { corners: null, present: step.present };
  }

  let completedPasses = 0;
  for (let p = 0; p < passes && step.present >= minPresent; p++) {
    step = await runCornerNet(
      models,
      models.refiner,
      sourceCanvas,
      refineView(step.corners, margin),
      cropCanvas
    );
    completedPasses += 1;
  }

  const ok =
    completedPasses === passes &&
    step.present >= minPresent &&
    cubeShaped(step.corners, twoFaces);

  return { corners: ok ? step.corners : null, present: step.present };
}

function buildFaceMapsTensor(
  frame: ImageData,
  corners: readonly Point[],
  size: number
): Float32Array {
  const n = size * size;
  const out = new Float32Array(3 * 3 * n);
  const { data, width: W, height: H } = frame;
  const px = (x: number, y: number, ch: number) =>
    x < 0 || y < 0 || x >= W || y >= H ? 0 : data[4 * (y * W + x) + ch];

  FACE_QUADS.forEach((quad, f) => {
    const map = squareToQuad(quad.map((j) => corners[j]));
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const [sx, sy] = map(x / size, v);
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        for (let ch = 0; ch < 3; ch++) {
          const top = px(x0, y0, ch) * (1 - fx) + px(x0 + 1, y0, ch) * fx;
          const bottom =
            px(x0, y0 + 1, ch) * (1 - fx) + px(x0 + 1, y0 + 1, ch) * fx;
          out[f * 3 * n + ch * n + y * size + x] =
            (top * (1 - fy) + bottom * fy) / 255;
        }
      }
    }
  });
  return out;
}

/**
 * Perspective-warps the 3 detected faces to 72x72 and runs `reader-3.onnx`
 * -> 27x7 softmax probabilities (`U, R, F, D, L, B, covered`).
 */
export async function readCubeStickersOnnx(
  models: OnnxCubeModels,
  frame: ImageData,
  corners: readonly Point[]
): Promise<Float32Array> {
  const size = models.meta.sticker_px * 3;
  const faceData = buildFaceMapsTensor(frame, corners, size);
  return runSerialized(async () => {
    const faces = new models.ort.Tensor("float32", faceData, [1, 3, 3, size, size]);
    let out: Ort.InferenceSession.OnnxValueMapType | null = null;
    try {
      out = await models.reader3.run({ faces });
      // Copy output before disposing ORT tensor memory
      return new Float32Array(out.probs.data as Float32Array);
    } finally {
      disposeTensor(faces);
      if (out) {
        for (const value of Object.values(out)) disposeTensor(value);
      }
    }
  });
}
