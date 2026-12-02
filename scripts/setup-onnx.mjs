import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";

// 1. Copy ONNX Runtime Web browser assets into public/ort/ (served locally, zero CDN dependency)
const ortFrom = new URL("../node_modules/onnxruntime-web/dist/", import.meta.url);
const ortTo = new URL("../public/ort/", import.meta.url);

if (existsSync(ortFrom)) {
  mkdirSync(ortTo, { recursive: true });
  for (const file of readdirSync(ortFrom)) {
    if (
      /^ort\.webgpu\.min\.js$|^ort-wasm-simd-threaded(\.(jsep|asyncify|jspi))?\.(mjs|wasm)$/.test(
        file
      )
    ) {
      cpSync(new URL(file, ortFrom), new URL(file, ortTo));
    }
  }
  console.log("setup-onnx: copied ONNX Runtime Web files to public/ort/");
} else {
  console.warn("setup-onnx: node_modules/onnxruntime-web/dist/ not found; skipping copy.");
}

// 2. Download 3x3 ONNX models from darshanvss/cubecheck (AGPL-3.0) into public/models/
const repo = "darshanvss/cubecheck";
const revision = "v0.3.0";
const files = ["meta.json", "finder.onnx", "refiner.onnx", "reader-3.onnx"];
const modelsDir = new URL("../public/models/", import.meta.url);
mkdirSync(modelsDir, { recursive: true });

for (const file of files) {
  const target = new URL(file, modelsDir);
  if (existsSync(target)) {
    console.log(`setup-onnx: ${file} already present`);
    continue;
  }
  const url = `https://huggingface.co/${repo}/resolve/${revision}/onnx/${file}`;
  console.log(`setup-onnx: downloading ${file}...`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  console.log(`setup-onnx: saved public/models/${file}`);
}
