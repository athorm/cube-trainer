# CubeLens — Phase 3 Design Specification: 6-Face Scan, Scramble Verification & F2L Recognition

- **Date:** 2026-12-02
- **Repository:** `https://github.com/athorm/cube-trainer.git` (local workspace `C:\dev\Rubiks`, base branch `main` at `3bca5e5`)
- **Scope:** Phase 3 — Shared multi-glance log-probability 54-sticker accumulator, optional webcam Scramble Verification on the Timer page (`/`), and F2L pair recognition in the Alg Scanner (`/scanner`).

---

## 1. Intent & Why

Phases 0–2 delivered a distraction-free 3×3 Timer, complete CFOP Alg Library/Trainer, Stats, Settings, and a guide-free 1-glance ONNX Alg Scanner for OLL and PLL.

Two key daily speedcubing pain points remain:
1. **Mis-scrambles on the Timer:** Applying one wrong turn during a 20-move WCA scramble invalidates a PB or practice solve. Speedcubers want an optional, fast way to verify their physical cube matches the displayed scramble before starting the timer, and to tag verified solves in history.
2. **F2L recognition during practice:** Beginners and intermediates often pause mid-F2L unsure of the efficient alg for the Front-Right (`FR`) pair. Unlike OLL/PLL, F2L pieces can sit in the back of the U layer (`UB`, `UL`, `UBL`), where one sticker is hidden from a single `U+F+R` glance.

Phase 3 solves both cleanly by building **one shared multi-glance ONNX Bayesian accumulator** on top of our existing `cubecheck` 3×3 models (`finder.onnx`, `refiner.onnx`, `reader-3.onnx`).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Shared 54-sticker multi-glance accumulator (`CubeAccumulator`):** Fuses `reader-3.onnx` softmax probabilities across frames in canonical WCA 54-facelet coordinates (`U=White, R=Red, F=Green, D=Yellow, L=Orange, B=Blue`) using log-probability accumulation with capped decay so mid-turn blur never corrupts clean faces and 2 opposite corners lock all 6 faces automatically.
- **Optional Scramble Verification on Timer (`/`):**
  - A compact `"Verify"` button in the Timer header opens a modal (`ScrambleVerifyModal`).
  - Show any **2 opposite corners** to the webcam; live `U R F D L B` progress pills turn green as each face locks.
  - Exact 54/54 match against `getStateFromMoves(scramble)` marks the current scramble as verified, displays a crisp `"Verified"` badge, and persists `verified: true` on the next recorded `Solve` (displayed subtly in `SolveList` and `StatsView`).
  - Any mismatch renders a pure-SVG 2D unfolded cube net (`ScrambleDiffNetSvg`) highlighting mismatched stickers and their expected colors, with a `"Rescan"` action so the user can fix the turn and re-check.
- **F2L Recognition in Alg Scanner (`/scanner`):**
  - Adds `"F2L"` as a third scanner mode (`PLL · 1 glance` | `OLL · 1 glance` | `F2L · FR slot`).
  - Deterministically fingerprints all 41 standard `FR`-slot F2L cases (`f2l-01`..`f2l-41`) across all 4 U-layer AUFs by locating the target `{D, F, R}` corner and `{F, R}` edge in `{UFR, UFL, UBL, UBR, DFR}` and `{UF, UR, UB, UL, FR}` — independent of the other 3 F2L slots and U-layer OLL state.
  - **1-glance fast path:** Locks immediately (~0.3s) whenever both target pieces sit in front-visible slots (`UFR, UFL, UBR, DFR` and `UF, UR, FR` — using 2-sticker corner chirality on `UFL`, `UBR`, and `DFR`).
  - **Seamless 2-glance fallback:** When a target piece sits in `UBL`, `UB`, or `UL`, uses `CubeAccumulator` to prompt a quick tilt to glimpse the back/left side and locks automatically as soon as the missing sticker is seen.
  - Compact offline/manual F2L piece picker (`F2lPieceEditor`) allows selecting/adjusting the FR corner and FR edge positions & orientations without a camera (and shows the detected positions live).

### Non-Goals
- Standalone cube solver (Kociemba 20-move solver for arbitrary scrambled cubes).
- Automatic slot switching for back-slot (`BL`/`BR`) or left-slot (`FL`) mirrored F2L algorithms (our catalog covers the 41 standard `FR`-slot cases; users hold the unsolved slot in Front-Right).
- Cloud sync, auth, or Vercel deployment (Phase 4).
- Mobile/touch camera layout (Phase 5).

### Anti-Goals
- **Timer interference:** Spacebar/Escape inside `ScrambleVerifyModal` must NEVER arm, inspect, or start the timer. Closing the modal or generating a new scramble must leave the timer cleanly idle and reset `scrambleVerified`.
- **Reloading ONNX models across pages:** Model loading must reuse the existing module-level singleton in `onnxRunner.ts` so verifying on `/` and scanning on `/scanner` share one model session.
- **Stale blur poisoning:** Never overwrite clean facelets with single noisy mid-turn frames; use log-probability fusion with confidence/count gating and explicit reset.
- **Cluttering the Timer center stage:** No webcam feed embedded permanently on `/`; verification stays strictly inside the optional modal.

---

## 3. Approaches Considered

### Approach A — Shared Multi-Glance Log-Probability Accumulator *(Selected by user)*
- **What it looks like:** One pure TypeScript `CubeAccumulator` class (`src/lib/vision/accumulator.ts`) fuses per-frame `reader-3.onnx` probabilities into a 54×6 log-likelihood table. Both `ScrambleVerifyModal` (6-face scramble verification on `/`) and F2L mode in `/scanner` (1-glance fast path + automatic back-layer glimpse via the same accumulator) consume it.
- **Pros:** Eliminates mid-turn blur corruption via Bayesian log-prob fusion; handles all 41 F2L cases hands-free (1 glance when front-visible, seamless tilt when in back) without asking the user to manually turn `U`; one unified multi-glance engine powers both Phase 3 features.
- **Tradeoffs:** Slightly more upfront pure-TS math (log-prob accumulation + chirality-aware F2L piece lookup), fully covered by deterministic Vitest unit tests.

### Approach B — 6-Face Verification + 1-Glance-Only F2L *(Not selected)*
- **What it looks like:** Uses the accumulator only for 6-face scramble verification; F2L only inspects a single `U+F+R` frame and asks the user to do a `U`/`U2` turn if a piece sits at `UB`/`UL`/`UBL`.
- **Tradeoffs:** Simpler F2L state machine, but interrupts hands-free flow and alters Pre-AUF whenever a piece starts in the back layer.

---

## 4. Technical Design & Data Contracts

### 4.1 Multi-Glance Accumulator (`src/lib/vision/accumulator.ts`)
Pure TypeScript (zero DOM/React dependencies). Reuses `CELLS`, `WCA_TO_Z2_INDEX`, and `CLASS_TO_COLOR` exported from `src/lib/vision/onnxCube.ts` (no duplicated 3D geometry):
- **Internal state:**
  - `logScores: Float64Array` (`54 * 6`, initialized to `0`), indexed by canonical WCA facelet `0..53` and class `0..5` (`U=white, R=red, F=green, D=yellow, L=orange, B=blue`).
  - `counts: Uint16Array` (`54`, initialized to `0`, clamped at `65535`).
  - `minFaceletFrames` (default `3`), `maxEffectiveFrames` (default `8`, decay `0.85`), `minPosterior` (default `0.70`).
- **Methods:**
  - `pushFrame(probs: Float32Array, inside: readonly boolean[], options?): AccumulatorFrameResult | null`
    - Locks orientation hypothesis `h` using the 3 center cells `[4, 13, 22]` (requires `>= 2` uncovered in-bounds centers and `minCenterProb >= 0.45`).
    - For each uncovered in-bounds cell `n`: maps `wcaIdx = CELLS[h][n]`. If `counts[wcaIdx] >= maxEffectiveFrames`, multiplies `logScores[wcaIdx*6 .. +5]` by `0.85` before adding `Math.log(Math.max(1e-3, probs[n*7 + c]))`, preventing infinite inertia while keeping noise damped. Increments `counts[wcaIdx]` (clamped to `65535`).
    - Returns `{ hypothesis, cellColors, visibleFaces, frontFace, seesYellowTop }` for live overlay rendering.
  - `getFacelet(wcaIdx: number): FaceColor | null` — computes numerically stable softmax (subtracting `maxScore` before `Math.exp`) and returns argmax class mapped to `FaceColor` (`"U"|"R"|"F"|"D"|"L"|"B"`) if `counts[wcaIdx] >= minFaceletFrames` and normalized posterior `>= minPosterior`; otherwise `null`. Center facelets (`4, 13, 22, 31, 40, 49`) return their invariant face color once `counts[idx] >= 1`.
  - `getStateWca(): (FaceColor | null)[]` (length 54).
  - `getFullStateWca(): CubeState54 | null` — returns 54-element `CubeState54` iff all 54 facelets are non-null.
  - `getFaceCoverage(): Record<FaceColor, boolean>` — `true` for a face when all 9 of its facelets are non-null.
  - `getStateZ2(): PartialCubeZ2` — projects `getStateWca()` into CFOP `z2` indexing (`WCA_TO_Z2_INDEX`) and `CubeColorName` for F2L matching (never remapping `"white"` → `"yellow"`, since both White and Yellow appear on U during F2L).
  - `reset(): void`.

### 4.2 Scramble Verification (`src/lib/vision/verifyScramble.ts`)
Pure TypeScript:
- `verifyScannedScramble(scanned: CubeState54, scramble: string): ScrambleVerificationResult`
  - Computes `expected = getStateFromMoves(scramble)`.
  - Compares all 54 stickers (`scanned[i] === expected[i]`).
  - Returns:
    ```ts
    export interface ScrambleVerificationResult {
      matched: boolean;
      expected: CubeState54;
      scanned: CubeState54;
      diffIndices: number[];
      diffFaces: FaceColor[];
    }
    ```
- **Note on orientation:** Because `CELLS[0..23]` fixes centers to WCA (`U=White, F=Green`), `scanned` is automatically in WCA orientation regardless of how the user holds the cube in front of the webcam. Users must scramble in standard WCA orientation (White top, Green front), matching the Timer's 2D/3D preview.

### 4.3 F2L Fingerprinting & Partial Recognition (`src/data/algs/f2l.ts` + `src/lib/cube/fingerprints.ts` + `src/lib/vision/recognize.ts`)
Pure TypeScript:
- **Existing catalog bugfix (`src/data/algs/f2l.ts`):** `f2l-40` and `f2l-41` currently share the same setup state (D facing R + flipped edge), leaving the 5th "Both in Slot" case (D facing F + flipped edge) missing. Fix `f2l-41` to `"R U' R' U' R U' R' U y' R' U' R"` (verified against `engine.ts` to cover all 149 unique F2L states with 0 collisions).
- **Canonical piece model (consistent CW handedness looking from outside each corner, relative to current centers `D = state[31]`, `F = state[22]`, `R = state[13]`):**
  - 5 corner slots for the `{D, F, R}` corner (all CW cyclic order `[U/D, CW1, CW2]`, matching physical corner cyclic order `(D, F, R)`):
    - `UFR: [8, 9, 20]` (`U, R, F`)
    - `UFL: [6, 18, 38]` (`U, F, L`)
    - `UBL: [0, 36, 47]` (`U, L, B`)
    - `UBR: [2, 45, 11]` (`U, B, R`)
    - `DFR: [29, 26, 15]` (`D, F, R`)
    - Orientation `0 | 1 | 2`: index within the CW 3-tuple where the `D`-color sticker sits (`0` = facing U/D, `1` = first CW sticker, `2` = second CW sticker).
  - 5 edge slots for the `{F, R}` edge:
    - `UF: [7, 19]` (`U, F`)
    - `UR: [5, 10]` (`U, R`)
    - `UB: [1, 46]` (`U, B`)
    - `UL: [3, 37]` (`U, L`)
    - `FR: [23, 12]` (`F, R`)
    - Orientation `0 | 1`: index within the 2-tuple where the `F`-color sticker sits.
  - **Fingerprint string:** `"${cornerSlot}:${cornerOri}|${edgeSlot}:${edgeOri}"` (e.g. `"UFR:1|UB:0"` for `F2L 4` base setup).
- **Table build (`buildF2LTable()` in `fingerprints.ts`):**
  - For each of the 41 `F2L_CASES`:
    - `baseSetup = getStateFromMoves(invertMoves(c.algs[0]))`.
    - For `auf` in `0..3` (`"", "U", "U2", "U'"`): compute `s = applyMoves(baseSetup, AUF_MOVES[auf])` and compute `fp = getF2LFingerprint(s)`.
    - Assert zero collisions across different `caseId`s (all 41 cases × 4 AUFs = 149 unique states, verified by Vitest!).
- **Chirality-aware partial piece lookup (`recognizeScannedF2L` in `recognize.ts`):**
  - Accepts `partialZ2: PartialCubeZ2` and `targetFrontFace: SideFace` (`"F"|"R"|"B"|"L"`).
  - First rotates `partialZ2` by `y` `SIDE_Y_SHIFT[targetFrontFace]` times (using our engine's `y` permutation map) into canonical Front=`F` / Right=`R` coordinates so one single lookup path handles all 4 slots and returns `preAuf` directly in the user's holding orientation!
  - Target colors in canonical rotated coordinates: `dColor = "white"`, `fColor = sideColor(targetFrontFace)`, `rColor = sideColor(nextSide(targetFrontFace))`.
  - **2-sticker CW corner chirality:** Because all 5 corner tuples use identical CW handedness, any 2 observed stickers `(a, b)` at cyclic positions `(i, (i+1)%3)` uniquely prove the corner is `{D, F, R}` iff `(a, b)` is one of the 3 CW pairs `(D, F)`, `(F, R)`, or `(R, D)`, immediately yielding the exact `0 | 1 | 2` orientation of `D`!
  - Thus `UFR`, `UFL` (`U6`+`F0`), `UBR` (`U2`+`R2`), and `DFR` (`F8`+`R6`) are 100% detectable from a **single `U+F+R` glance**.
  - **Smart back-glimpse filtering:** If a piece is not found among the front slots, inspect the already-visible `U0` (`UBL`), `U1` (`UB`), and `U3` (`UL`) stickers! Only request a back glimpse when a hidden back slot is still viable (`U0 ∈ {D,F,R}` with `L0`/`B2` null, or `U1 ∈ {F,R}` with `B1` null, or `U3 ∈ {F,R}` with `L1` null). Otherwise return `not_in_u_or_fr` immediately without asking the user to tilt!
  - Returns a discriminated status:
    - `{ status: "matched", match: ScannedMatch, corner: F2lCornerPose, edge: F2lEdgePose }`
    - `{ status: "solved" }` (when `DFR:0` and `FR:0`)
    - `{ status: "need_back_glimpse", missing: ("corner" | "edge")[], neededSides: ("B" | "L")[] }`
    - `{ status: "not_in_u_or_fr" }`

### 4.4 UI Components & Integration
1. **Shared canvas helper (`src/lib/vision/canvas.ts`):** Extract `drawCoverFrame` from `ScannerView.tsx` so both `ScannerView` and `ScrambleVerifyModal` share it without duplication.
2. **`src/components/timer/ScrambleDiffNetSvg.tsx`:** Pure SVG 2D unfolded cube net (standard WCA `U / L F R B / D` cross layout) showing scanned colors with crisp red rings on `diffIndices` and inner dots showing the expected color on mismatched tiles.
3. **`src/components/timer/ScrambleVerifyModal.tsx`:**
   - Accessible dialog (`role="dialog"`, `aria-label="Verify scramble"`), Escape-to-close, cleanly stops webcam on unmount/close and blurs active element on close so Spacebar never re-triggers the button.
   - Starts webcam automatically on open (calling `loadOnnxCubeModels()` only after `getUserMedia` succeeds, with a `"Retry camera"` fallback if camera access fails — keeping headless Playwright E2E free of `/models/` fetch errors). `flipHorizontal` defaults to `false`.
   - Uses `useWebcam`, `loadOnnxCubeModels`, `findCubeInCanvas`, `readCubeStickersOnnx`, `DetectedCubeOverlaySvg`, and `CubeAccumulator`.
   - Displays 6 face-coverage pills (`U R F D L B`), live status prompt (`"Show any two opposite corners"`), flip-camera toggle, camera selector, and `"Rescan"` button.
   - On 6/6 match → stops camera, notifies parent `onVerified()`, shows emerald confirmation + `"Done"` button.
   - On 6/6 mismatch → stops camera, shows `ScrambleDiffNetSvg` + mismatched face summary + `"Rescan"` button.
4. **`src/components/timer/TimerView.tsx`:**
   - Tracks `scrambleVerified` boolean (reset whenever `scramble` changes).
   - Adds `"Verify"` button (with `ShieldCheck` icon, disabled when `!scramble || isRunning || isInspecting`, calls `e.currentTarget.blur()` on click) in the top header beside `New scramble` / `Copy`; when verified, shows emerald `Verified` badge.
   - Disables `useTimerMachine` while `verifyOpen` is `true` (`enabled: Boolean(effectiveSessionId) && !verifyOpen`).
   - Passes `verified: scrambleVerified || undefined` to `addSolve(...)`.
5. **`src/components/timer/SolveList.tsx` & `src/components/stats/StatsView.tsx`:**
   - Subtle emerald check icon (`aria-label="Verified scramble"`) on verified solves in `SolveList` rows and `StatsView` history table rows, plus a `Verified` `StatusBadge` in `SolveList`'s selected-solve detail panel.
6. **`src/components/scanner/F2lPieceEditor.tsx` & `src/components/scanner/ScannerView.tsx`:**
   - Adds `"F2L"` (`"F2L · FR slot"`) to the `ScannerMode` segmented control.
   - In F2L mode, feeds decoded frames into `CubeAccumulator` (locked by `StabilityTracker(3)`):
     - **Target-slot pinning:** As soon as Glance 1 sees `U+F+R` and returns `need_back_glimpse`, pin `lockedFrontFace = obs.frontFace` in a ref/state (displaying the locked slot colors, e.g. `"Green / Orange slot — tilt slightly to show the back/left top row"`). While pinned, feed all valid decoded frames into `CubeAccumulator` (even if `seesYellowTop` temporarily dips during tilt) and always evaluate `recognizeScannedF2L(acc.getStateZ2(), lockedFrontFace)`.
     - **Post-lock freeze:** Once `stab.locked && match` fires in F2L mode, freeze F2L accumulation (`f2lLockedRef.current = true`) until the user clicks `"Scan next"` or switches mode, so executing the F2L alg doesn't poison the accumulated back-layer state with newly turned faces.
   - `F2lPieceEditor` renders two compact interactive selectors (**FR Corner** slot+orientation and **FR Edge** slot+orientation) synced on AI lock and editable offline without a camera.
   - `TwistyPlayer` for F2L uses `cfopYellowTop` with `setupAlg={invertMoves(activeAlg)}` so 3D playback matches how the user holds the cube (Yellow U, target slot FR).

---

## 5. Verification Plan

### Unit Tests (Vitest)
1. **`tests/cube/fingerprints.test.ts`:** All 41 F2L cases × 4 AUFs produce zero collisions (149 unique states) and round-trip to their exact `caseId` + `auf`; executing `preAuf + algs[0]` solves F2L (`isF2LSolved === true`).
2. **`tests/vision/accumulator.test.ts`:**
   - Two opposite corners (`U+R+F` + `D+L+B`) across 3 clean frames each lock all 54 stickers to exact WCA ground truth.
   - Single blurry/noisy frame injected between clean frames does NOT corrupt the locked state.
   - Covered stickers (`prob[6] > 0.5`) are ignored without corrupting prior observations.
   - `reset()` clears all counts and scores cleanly.
3. **`tests/vision/verifyScramble.test.ts`:**
   - Exact match returns `{ matched: true, diffIndices: [], diffFaces: [] }`.
   - Off-by-one turn (e.g. `R` vs `R'`) returns `{ matched: false }` with exact differing indices and faces.
4. **`tests/vision/recognize.test.ts` & `tests/vision/onnxCube.test.ts`:**
   - All 41 F2L cases × 4 target slots (`F/R/B/L` via `y` rotations) × 3 corner-face permutations = 12 Yellow-corner views per case: front-visible cases lock in **1 glance** (including 2-sticker CW chirality on `UFL`, `UBR`, `DFR`); back-layer cases return `need_back_glimpse` on glance 1 (with `neededSides`) and lock cleanly on glance 2!
   - Already-solved FR slot returns `{ status: "solved" }`.
   - Piece trapped in `FL`/`BL`/`BR` returns `{ status: "not_in_u_or_fr" }` immediately when `U0/U1/U3` rule out the back layer.

### End-to-End Smoke Tests (Playwright)
- Extend `e2e/smoke.spec.ts`:
  - Timer page: `"Verify"` button opens `ScrambleVerifyModal`, Spacebar while modal is open does NOT start the timer, Escape/Close closes cleanly with zero console errors.
  - Alg Scanner: switching to `"F2L · FR slot"` and selecting `UFR:1` + `UB:0` in `F2lPieceEditor` renders `"F2L 4"` and `"R U R'"` with zero console errors.

---

## 6. What Is Left to the Builder
- Exact SVG layout dimensions for `ScrambleDiffNetSvg` and compact styling of `F2lPieceEditor`.
- Exact `CubeAccumulator` threshold constants (tunable via optional constructor options with tested defaults).
- Exact Tailwind utility classes matching existing dark surfaces (`#09090b`, `#111114`, hairline borders).
