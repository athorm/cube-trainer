# CubeLens Phase 3 (6-Face Scan, Scramble Verification & F2L Recognition) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared 54-sticker ONNX log-probability accumulator powering optional Timer Scramble Verification (with 2D mismatch net and `Solve.verified` tracking) and 1-to-2-glance Front-Right F2L recognition in `/scanner`.

**Architecture:** One pure-TypeScript `CubeAccumulator` fuses `reader-3.onnx` softmax frames in canonical WCA 54-facelet coordinates (`CELLS[0..23]`), eliminating mid-turn blur corruption. Both `ScrambleVerifyModal` (6-face verification on `/`) and F2L mode in `/scanner` (1-glance CW corner chirality + pinned-slot back-layer glimpse) consume it, sharing the singleton ONNX sessions in `onnxRunner.ts`.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, Dexie, Zustand, ONNX Runtime Web (`darshanvss/cubecheck` models), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-phase3-six-face-and-f2l-design.md`

## Global Constraints
- Pure cube math and vision decoders (`fingerprints.ts`, `accumulator.ts`, `verifyScramble.ts`, `recognize.ts`) must have zero React/DOM imports so Vitest runs them directly under Node.
- Never reload ONNX models per component — reuse `loadOnnxCubeModels()` singleton in `src/lib/vision/onnxRunner.ts`.
- Never allow Spacebar/Escape inside `ScrambleVerifyModal` to arm, inspect, or start the Timer.
- Never kill the user's running `npm run dev` on port 3000; run isolated builds/E2E with `NEXT_DIST_DIR=.next-build` and `PLAYWRIGHT_PORT=3001` (restoring `tsconfig.json` and removing `.next-build` afterward).
- `public/models/` and `public/ort/` stay git-ignored.

## Review Focus
1. **F2L catalog uniqueness (`f2l-40` vs `f2l-41`):** `buildF2LTable()` asserts 0 collisions across all 41 cases × 4 AUFs = 149 distinct states (pinned in Task 1).
2. **Mid-turn blur & finger-occlusion resistance:** A blurry/wrong frame or covered sticker injected into `CubeAccumulator` between clean frames must not corrupt the locked 54-sticker output (pinned in Task 2).
3. **Consistent CW corner chirality across all 5 F2L corner slots:** 2-sticker detection on `UFL`, `UBR`, and `DFR` must match exact orientation across all 41 F2L cases × 12 Yellow-corner views (pinned in Task 3).
4. **Target-slot pinning & post-lock freeze in F2L:** Tilting to show `B`/`L` must keep the original `lockedFrontFace`, and locking a match must freeze accumulation until `"Scan next"` (pinned in Task 5).
5. **Timer Spacebar isolation & zero headless console errors:** Opening `ScrambleVerifyModal` on `/` must block Spacebar timer arming, blur focus on close, and produce 0 console errors in headless Playwright without camera access (pinned in Tasks 4 & 6).

---

### Task 1: Fix `f2l-41` Collision & Add Deterministic F2L Fingerprinting

**Files:**
- Modify: `src/data/algs/f2l.ts:55-61`
- Modify: `src/lib/cube/fingerprints.ts`
- Test: `tests/cube/fingerprints.test.ts`

**Interfaces:**
- Consumes: `F2L_CASES` (`src/data/algs`), `applyMoves`, `getStateFromMoves`, `invertMoves` (`src/lib/cube/engine`)
- Produces:
  - `export type F2lCornerSlot = "UFR" | "UFL" | "UBL" | "UBR" | "DFR";`
  - `export type F2lEdgeSlot = "UF" | "UR" | "UB" | "UL" | "FR";`
  - `export interface F2lCornerPose { slot: F2lCornerSlot; ori: 0 | 1 | 2; }`
  - `export interface F2lEdgePose { slot: F2lEdgeSlot; ori: 0 | 1; }`
  - `export const F2L_CORNER_SLOTS: Record<F2lCornerSlot, readonly [number, number, number]>` (consistent CW: `UFR:[8,9,20], UFL:[6,18,38], UBL:[0,36,47], UBR:[2,45,11], DFR:[29,26,15]`)
  - `export const F2L_EDGE_SLOTS: Record<F2lEdgeSlot, readonly [number, number]>` (`UF:[7,19], UR:[5,10], UB:[1,46], UL:[3,37], FR:[23,12]`)
  - `export function getF2LFingerprint(state: CubeState54): string | null`
  - `export function lookupF2LFingerprint(fp: string): RecognitionMatch | null`
  - `export function recognizeF2L(state: CubeState54): RecognitionMatch | null`

- [ ] **Step 1: Write failing test in `tests/cube/fingerprints.test.ts`**
  Assert all 41 `F2L_CASES` × 4 AUFs (`"", "U", "U2", "U'"`) produce 149 unique non-null fingerprints, `recognizeF2L(s)` matches `c.id`, and applying `preAuf + c.algs[0]` satisfies `isF2LSolved`.
- [ ] **Step 2: Run `npx vitest run tests/cube/fingerprints.test.ts` — expect FAIL**
- [ ] **Step 3: Fix `f2l-41` in `src/data/algs/f2l.ts` to `"R U' R' U' R U' R' U y' R' U' R"` and implement F2L fingerprinting & table in `src/lib/cube/fingerprints.ts`**
- [ ] **Step 4: Run `npx vitest run tests/cube/fingerprints.test.ts tests/cube/algs.test.ts` — expect PASS**
- [ ] **Step 5: Commit `feat(cube): fix f2l-41 collision and add deterministic F2L fingerprinting`**

---

### Task 2: Shared Multi-Glance `CubeAccumulator` & `verifyScannedScramble`

**Files:**
- Modify: `src/lib/vision/onnxCube.ts` (export `WCA_TO_Z2_INDEX` and `CLASS_TO_COLOR`)
- Create: `src/lib/vision/accumulator.ts`
- Create: `src/lib/vision/verifyScramble.ts`
- Test: `tests/vision/accumulator.test.ts`
- Test: `tests/vision/verifyScramble.test.ts`

**Interfaces:**
- Consumes: `CELLS`, `WCA_TO_Z2_INDEX`, `CLASS_TO_COLOR`, `type PartialCubeZ2`, `type SideFace` (`src/lib/vision/onnxCube.ts`); `getStateFromMoves` (`src/lib/cube/engine.ts`)
- Produces:
  - `export interface AccumulatorFrameResult { hypothesis: number; cellColors: (CubeColorName | null)[]; visibleFaces: FaceColor[]; frontFace: SideFace | null; seesYellowTop: boolean; }`
  - `export class CubeAccumulator` with `pushFrame(probs, inside, options?)`, `getFacelet(wcaIdx)`, `getStateWca()`, `getFullStateWca()`, `getFaceCoverage()`, `getStateZ2()`, `reset()`
  - `export interface ScrambleVerificationResult { matched: boolean; expected: CubeState54; scanned: CubeState54; diffIndices: number[]; diffFaces: FaceColor[]; }`
  - `export function verifyScannedScramble(scanned: CubeState54, scramble: string): ScrambleVerificationResult`

- [ ] **Step 1: Write failing tests in `tests/vision/accumulator.test.ts` and `tests/vision/verifyScramble.test.ts`**
  Cover: 2 opposite corners lock 54/54 WCA stickers; blurry frame injection does not corrupt locked output; covered stickers (`prob[6] > 0.5`) ignored; `reset()` clears state; exact scramble match vs off-by-one turn diff indices/faces.
- [ ] **Step 2: Run `npx vitest run tests/vision/accumulator.test.ts tests/vision/verifyScramble.test.ts` — expect FAIL**
- [ ] **Step 3: Export `WCA_TO_Z2_INDEX` & `CLASS_TO_COLOR` from `src/lib/vision/onnxCube.ts`; implement `CubeAccumulator` in `src/lib/vision/accumulator.ts` and `verifyScannedScramble` in `src/lib/vision/verifyScramble.ts`**
- [ ] **Step 4: Run `npx vitest run tests/vision/accumulator.test.ts tests/vision/verifyScramble.test.ts` — expect PASS**
- [ ] **Step 5: Commit `feat(vision): add 54-sticker log-prob CubeAccumulator and scramble verifier`**

---

### Task 3: Chirality-Aware Partial F2L Recognition (`recognize.ts`)

**Files:**
- Modify: `src/lib/vision/recognize.ts`
- Test: `tests/vision/recognize.test.ts`
- Test: `tests/vision/onnxCube.test.ts`

**Interfaces:**
- Consumes: `F2L_CORNER_SLOTS`, `F2L_EDGE_SLOTS`, `lookupF2LFingerprint`, `F2lCornerPose`, `F2lEdgePose` (`src/lib/cube/fingerprints.ts`); `PartialCubeZ2`, `SideFace` (`src/lib/vision/onnxCube.ts`); `getAlgCaseById` (`src/data/algs`)
- Produces:
  - `export type ScannerMode = "PLL" | "OLL" | "F2L";`
  - `export type F2lScanResult = { status: "matched"; match: ScannedMatch; corner: F2lCornerPose; edge: F2lEdgePose } | { status: "solved" } | { status: "need_back_glimpse"; missing: ("corner" | "edge")[]; neededSides: ("B" | "L")[] } | { status: "not_in_u_or_fr" };`
  - `export function recognizeF2LPose(corner: F2lCornerPose, edge: F2lEdgePose): ScannedMatch | null`
  - `export function recognizeScannedF2L(partialZ2: PartialCubeZ2, targetFrontFace: SideFace): F2lScanResult`

- [ ] **Step 1: Write failing tests in `tests/vision/recognize.test.ts` and `tests/vision/onnxCube.test.ts`**
  Cover: `recognizeF2LPose` for `F2L 4` (`UFR:1|UB:0`); all 41 F2L cases × 4 target slots (`F/R/B/L`) × 3 corner-face permutations = 12 views per case (1-glance match when front-visible, `need_back_glimpse` + 2nd-glance match via `CubeAccumulator` when hidden in back); solved FR slot (`status: "solved"`); piece trapped in `FL`/`BL`/`BR` (`status: "not_in_u_or_fr"`).
- [ ] **Step 2: Run `npx vitest run tests/vision/recognize.test.ts tests/vision/onnxCube.test.ts` — expect FAIL**
- [ ] **Step 3: Implement `recognizeF2LPose` and `recognizeScannedF2L` in `src/lib/vision/recognize.ts`**
  Include `y`-rotation permutation of `PartialCubeZ2` by `SIDE_Y_SHIFT[targetFrontFace]`, 2-sticker CW corner chirality (`(D,F)`, `(F,R)`, `(R,D)`), and smart `U0/U1/U3` back-glimpse filtering.
- [ ] **Step 4: Run `npx vitest run tests/vision/recognize.test.ts tests/vision/onnxCube.test.ts` — expect PASS**
- [ ] **Step 5: Commit `feat(vision): add chirality-aware 1-to-2-glance F2L recognition`**

---

### Task 4: Scramble Verification Modal, 2D Diff Net & Timer / SolveList / Stats Wiring

**Files:**
- Create: `src/lib/vision/canvas.ts` (`drawCoverFrame`)
- Create: `src/components/timer/ScrambleDiffNetSvg.tsx`
- Create: `src/components/timer/ScrambleVerifyModal.tsx`
- Modify: `src/components/timer/TimerView.tsx`
- Modify: `src/components/timer/SolveList.tsx`
- Modify: `src/components/stats/StatsView.tsx`

**Interfaces:**
- Consumes: `CubeAccumulator`, `verifyScannedScramble`, `useWebcam`, `loadOnnxCubeModels`, `findCubeInCanvas`, `readCubeStickersOnnx`, `insideImage`, `DetectedCubeOverlaySvg`
- Produces:
  - `drawCoverFrame(ctx, video, dstW, dstH, flipHorizontal): boolean`
  - `ScrambleDiffNetSvg({ expected, scanned, diffIndices })`
  - `ScrambleVerifyModal({ open, scramble, onVerified, onClose })`

- [ ] **Step 1: Create `src/lib/vision/canvas.ts` with `drawCoverFrame`**
- [ ] **Step 2: Create `src/components/timer/ScrambleDiffNetSvg.tsx`**
  Pure-SVG WCA `U / L F R B / D` net showing scanned colors, red stroke highlights on `diffIndices`, and expected-color inner dots on mismatched stickers.
- [ ] **Step 3: Create `src/components/timer/ScrambleVerifyModal.tsx`**
  Accessible dialog (`role="dialog"`, `aria-label="Verify scramble"`), auto-starts camera on open, loads ONNX only after `getUserMedia` succeeds, shows `U R F D L B` pills, Escape-to-close, blurs active element on close, stops webcam cleanly on match/mismatch/close.
- [ ] **Step 4: Wire `TimerView.tsx`, `SolveList.tsx`, and `StatsView.tsx`**
  Add `"Verify"` button (disabled when `!scramble || isRunning || isInspecting`, blurs on click), `scrambleVerified` badge/reset, disable `useTimerMachine` when `verifyOpen`, save `verified: scrambleVerified || undefined`, and show subtle emerald check icon / `Verified` badge on verified solves.
- [ ] **Step 5: Run `npm run lint && npm run typecheck && npm test` — expect PASS**
- [ ] **Step 6: Commit `feat(timer): add optional 6-face webcam scramble verification and verified badges`**

---

### Task 5: F2L Mode & `F2lPieceEditor` in Alg Scanner

**Files:**
- Create: `src/components/scanner/F2lPieceEditor.tsx`
- Modify: `src/components/scanner/ScannerView.tsx`

**Interfaces:**
- Consumes: `drawCoverFrame` (`src/lib/vision/canvas.ts`), `CubeAccumulator` (`src/lib/vision/accumulator.ts`), `recognizeF2LPose`, `recognizeScannedF2L`, `type ScannerMode` (`src/lib/vision/recognize.ts`), `F2lCornerPose`, `F2lEdgePose` (`src/lib/cube/fingerprints.ts`)
- Produces: `F2lPieceEditor({ corner, edge, onChange })`

- [ ] **Step 1: Create `src/components/scanner/F2lPieceEditor.tsx`**
  Compact FR Corner slot (`UFR/UFL/UBL/UBR/DFR`) + orientation (`White Up / CW / CCW`) and FR Edge slot (`UF/UR/UB/UL/FR`) + orientation (`Front-match / Flipped`) controls with stable `data-testid` attributes.
- [ ] **Step 2: Update `src/components/scanner/ScannerView.tsx`**
  Use shared `drawCoverFrame`, add `"F2L · FR slot"` to mode selector, run `CubeAccumulator` in F2L mode with `lockedFrontFace` pinning on `need_back_glimpse`, directional back/left tilt prompt, post-lock freeze until `"Scan next"`, and sync `F2lPieceEditor` on lock.
- [ ] **Step 3: Run `npm run lint && npm run typecheck && npm test` — expect PASS**
- [ ] **Step 4: Commit `feat(scanner): add F2L FR-slot scanning mode and F2lPieceEditor`**

---

### Task 6: Playwright E2E Smoke Tests & Full Verification

**Files:**
- Modify: `e2e/smoke.spec.ts`

- [ ] **Step 1: Extend `e2e/smoke.spec.ts`**
  - Verify clicking `"Verify"` on `/` opens `ScrambleVerifyModal`, Spacebar while open does NOT start the timer, Escape closes it cleanly, zero console errors.
  - Verify switching to `"F2L · FR slot"` on `/scanner` and selecting `UFR:1` + `UB:0` displays `"F2L 4"` and `"R U R'"` with zero console errors.
- [ ] **Step 2: Run full verification suite (`npm run lint`, `npm run typecheck`, `npm test`, isolated `next build`, isolated `npm run test:e2e`)**
- [ ] **Step 3: Commit `test(e2e): add Phase 3 scramble verification modal and F2L scanner smoke tests`**
- [ ] **Step 4: Run a fresh whole-branch code review (`research` subagent) before reporting ready for merge**
