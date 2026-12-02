# Third-Party Attribution

## CubeCheck 3×3 ONNX Models & Vision Pipeline (`AGPL-3.0`)

The browser ML cube corner finder (`finder.onnx`), corner refiner (`refiner.onnx`), and 3×3 sticker reader (`reader-3.onnx`) models — along with the browser ONNX inference, 24-orientation hypothesis mapping, and perspective-warp utilities in `src/lib/vision/onnxCube.ts` and `src/lib/vision/onnxRunner.ts` — are derived from **[darshanvss/cubecheck](https://github.com/darshanvss/cubecheck)** (weights hosted at [darshanvss/cubecheck on Hugging Face](https://huggingface.co/darshanvss/cubecheck)), licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.

Model weights are fetched locally into `public/models/` via `npm run setup:onnx` and are not committed directly to git.
