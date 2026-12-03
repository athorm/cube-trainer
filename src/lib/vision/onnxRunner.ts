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

export interface OnnxLoadProgress {
  phase: "downloading" | "initializing";
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  label: string;
}

const ONNX_CACHE_NAME = "cubelens-onnx-v0.3.0";
const MODEL_SIZE_ESTIMATES: Record<string, number> = {
  finder: 9_916_112,
  refiner: 9_916_112,
  "reader-3": 2_917_241,
};

const progressListeners = new Set<(p: OnnxLoadProgress) => void>();
let lastProgress: OnnxLoadProgress | null = null;

function emitProgress(progress: OnnxLoadProgress): void {
  lastProgress = progress;
  for (const listener of progressListeners) {
    try {
      listener(progress);
    } catch {
      // Ignore subscriber errors
    }
  }
}

async function fetchModelBytesCached(
  url: string,
  estimatedBytes: number,
  onDelta: (loaded: number, total: number) => void
): Promise<Uint8Array> {
  let cache: Cache | null = null;
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      cache = await window.caches.open(ONNX_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit && hit.ok) {
        const buf = await hit.arrayBuffer();
        const bytes = new Uint8Array(buf);
        onDelta(bytes.byteLength, bytes.byteLength);
        return bytes;
      }
    } catch {
      cache = null;
    }
  }

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Missing model ${url}. Run \`npm run setup:onnx\`.`);
  }

  const headerLen = Number(resp.headers.get("content-length") || 0);
  const total = headerLen > 0 ? headerLen : estimatedBytes;

  let bytes: Uint8Array;
  if (resp.body && typeof resp.body.getReader === "function") {
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onDelta(loaded, Math.max(total, loaded));
      }
    }
    bytes = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buf = await resp.arrayBuffer();
    bytes = new Uint8Array(buf);
    onDelta(bytes.byteLength, bytes.byteLength);
  }

  if (cache) {
    try {
      await cache.put(
        url,
        new Response(bytes.slice().buffer, {
          headers: { "Content-Type": "application/octet-stream" },
        })
      );
    } catch {
      // Ignore quota / private-browsing cache write errors
    }
  }

  return bytes;
}

export function loadOnnxCubeModels(
  base = "/models/",
  onProgress?: (progress: OnnxLoadProgress) => void
): Promise<OnnxCubeModels> {
  if (onProgress) {
    progressListeners.add(onProgress);
    if (lastProgress) onProgress(lastProgress);
  }

  const cleanup = () => {
    if (onProgress) progressListeners.delete(onProgress);
  };

  if (typeof window !== "undefined" && window.__cubelensOrtModels) {
    return window.__cubelensOrtModels.finally(cleanup);
  }

  const promise = runSerialized(() => openOnnxCubeModels(base)).catch((err) => {
    if (typeof window !== "undefined") {
      window.__cubelensOrtModels = null;
    }
    lastProgress = null;
    throw err;
  });
  if (typeof window !== "undefined") {
    window.__cubelensOrtModels = promise;
  }
  return promise.finally(cleanup);
}

function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

async function verifyCornerSessionWorks(
  ort: OrtModule,
  session: Ort.InferenceSession,
  size: number
): Promise<boolean> {
  const dummy = new Float32Array(3 * size * size).fill(0.5);
  const tensor = new ort.Tensor("float32", dummy, [1, 3, size, size]);
  let out: Ort.InferenceSession.OnnxValueMapType | null = null;
  try {
    out = await session.run({ image: tensor });
    const xy = out.corners?.data as Float32Array | undefined;
    const pr = out.present?.data as Float32Array | undefined;
    if (!xy || !pr || xy.length < 14 || pr.length < 1) return false;
    if (!Number.isFinite(pr[0])) return false;
    for (let i = 0; i < 14; i++) {
      if (!Number.isFinite(xy[i])) return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    disposeTensor(tensor);
    if (out) {
      for (const value of Object.values(out)) disposeTensor(value);
    }
  }
}

async function openOnnxCubeModels(base: string): Promise<OnnxCubeModels> {
  const modelNames = ["finder", "refiner", "reader-3"] as const;
  const loadedPerModel = [0, 0, 0];
  const totalPerModel = modelNames.map((n) => MODEL_SIZE_ESTIMATES[n] ?? 1);

  const reportDownload = () => {
    const loadedBytes = loadedPerModel[0] + loadedPerModel[1] + loadedPerModel[2];
    const totalBytes = totalPerModel[0] + totalPerModel[1] + totalPerModel[2];
    const percent = Math.min(99, Math.round((loadedBytes / Math.max(1, totalBytes)) * 100));
    const loadedMb = (loadedBytes / (1024 * 1024)).toFixed(1);
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
    emitProgress({
      phase: "downloading",
      loadedBytes,
      totalBytes,
      percent,
      label: `Downloading AI models (${loadedMb} / ${totalMb} MB · ${percent}%)`,
    });
  };
  reportDownload();

  // Fetch ORT script, metadata, and all 3 ONNX binaries in parallel (with Cache API)
  const [ort, metaResp, finderBytes, refinerBytes, reader3Bytes] = await Promise.all([
    loadOrtRuntime(),
    fetch(`${base}meta.json`),
    fetchModelBytesCached(`${base}finder.onnx`, totalPerModel[0], (l, t) => {
      loadedPerModel[0] = l;
      totalPerModel[0] = t;
      reportDownload();
    }),
    fetchModelBytesCached(`${base}refiner.onnx`, totalPerModel[1], (l, t) => {
      loadedPerModel[1] = l;
      totalPerModel[1] = t;
      reportDownload();
    }),
    fetchModelBytesCached(`${base}reader-3.onnx`, totalPerModel[2], (l, t) => {
      loadedPerModel[2] = l;
      totalPerModel[2] = t;
      reportDownload();
    }),
  ]);

  if (!metaResp.ok) {
    throw new Error(
      "ONNX model files not found in public/models/. Run `npm run setup:onnx`."
    );
  }
  const meta: OnnxMeta = await metaResp.json();

  const totalBytes =
    finderBytes.byteLength + refinerBytes.byteLength + reader3Bytes.byteLength;
  emitProgress({
    phase: "initializing",
    loadedBytes: totalBytes,
    totalBytes,
    percent: 100,
    label: "Initializing AI engine...",
  });

  // Mobile WebGPU (Android Mali/Adreno & iOS Safari) frequently outputs NaNs or stalls
  // in onnxruntime-web convnets; use deterministic SIMD WASM directly on mobile devices.
  let backend: "webgpu" | "wasm" = "wasm";
  if (
    !isMobileBrowser() &&
    typeof navigator !== "undefined" &&
    Reflect.has(navigator, "gpu")
  ) {
    try {
      const gpu = (navigator as Navigator & {
        gpu?: { requestAdapter: () => Promise<unknown> };
      }).gpu;
      const adapter = await gpu?.requestAdapter();
      if (adapter) backend = "webgpu";
    } catch {
      backend = "wasm";
    }
  }

  let options: Ort.InferenceSession.SessionOptions = {
    executionProviders: backend === "webgpu" ? ["webgpu", "wasm"] : ["wasm"],
  };

  // Create sessions sequentially on already-downloaded buffers so WebGPU init never races.
  // Run a 1-frame sanity test on WebGPU to catch driver NaNs/errors and auto-fallback to WASM.
  let finder = await ort.InferenceSession.create(finderBytes, options);
  if (backend === "webgpu") {
    const webgpuHealthy = await verifyCornerSessionWorks(ort, finder, meta.in_px);
    if (!webgpuHealthy) {
      try {
        await finder.release();
      } catch {
        // Ignore release errors on broken WebGPU session
      }
      backend = "wasm";
      options = { executionProviders: ["wasm"] };
      finder = await ort.InferenceSession.create(finderBytes, options);
    }
  }

  const refiner = await ort.InferenceSession.create(refinerBytes, options);
  const reader3 = await ort.InferenceSession.create(reader3Bytes, options);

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
