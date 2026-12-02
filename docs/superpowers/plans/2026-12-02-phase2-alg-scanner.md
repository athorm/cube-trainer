# CubeLens Phase 2 (Webcam Alg Scanner) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a hands-free desktop webcam Alg Scanner (`/scanner`) that automatically recognizes PLL (1 shot) and OLL (2 shots, plus 1-shot 2-Look EOLL) using a tilted 3-face Canvas 2D + CIE LAB pipeline, 2-shot 6-center calibration, tap-to-fix sticker correction, and animated 3D preferred-algorithm playback.

**Architecture:** Pure TypeScript vision modules under `src/lib/vision/` (`color.ts`, `geometry.ts`, `recognize.ts`, `stability.ts`) handle glare-trimmed RGB→CIE LAB classification, shared isometric cell geometry, partial-sticker matching against Phase 0's `fingerprints.ts` tables, and hands-free stability locking — all with zero DOM imports and 100% Vitest coverage. Client-only webcam capture (`useWebcam.ts`) and UI (`src/components/scanner/`) overlay the exact same geometry on `<video>` and wire matched cases into Dexie `algPrefs` and `<TwistyPlayer cfopYellowTop />`.

**Tech Stack:** Existing Next.js 15 App Router, React 19, TypeScript 5, Tailwind CSS v4, native Browser MediaDevices + Canvas 2D API, Zustand persisted settings, Dexie `algPrefs`, `cubing/twisty`, Vitest, Playwright. Zero new npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-phase2-alg-scanner-design.md`

## Global Constraints

- Zero new external CV/ML dependencies (pure Canvas 2D + CIE LAB).
- Un-mirrored webcam feed by default (`flipHorizontal: false`) to preserve true physical cube chirality; when user enables `Flip camera`, both video preview and sampled canvas flip horizontally together.
- Calibration uses physically reachable WCA orientations: Shot 1 (`Yellow U, Green F, Orange R`), Shot 2 (`White U, Red F, Blue R`).
- Hands-free `Auto-scan` is ON by default (5 consecutive stable frames at ~10fps, confidence `>= 0.20`, `U4 === "yellow"`), keeping matched algorithms visible while hands execute them, with a secondary `Manual capture` fallback and `Scan next` / `Reset`.
- Every `MediaStreamTrack` must stop cleanly on unmount/stop (zero leaked camera LEDs).
- Interactive tap-to-fix sticker grid works both post-scan and without a camera active.
- Atomic conventional commits on `feat/phase-2-scanner` after each passing task.

## Review Focus

1. **False auto-capture on empty background or double-capture of OLL Shot 1:** Empty desk background must never trigger a lock (`U4 === "yellow"` + valid match required), and OLL Shot 2 must require a cooldown + changed side stickers from Shot 1 so holding steady after Shot 1 never locks Shot 2 prematurely. *(Pinned in Task 2.)*
2. **Post-`y2` OLL pre-AUF sign & `customAlg` suppression:** Executing `${preAuf} ${alg}` directly from the user's current hold (including post-Shot-2 `y2` hold for 2-shot OLL) must mathematically solve OLL/PLL; when `customAlg` is saved, suppress the pre-AUF badge so it never gives a wrong U-turn. *(Pinned in Tasks 2 & 5.)*
3. **Webcam stream leak & error resilience:** Navigating away from `/scanner`, clicking `Stop camera`, or switching camera devices must call `.stop()` on every active `MediaStreamTrack`; permission-denied / missing-device errors must show actionable copy while leaving manual sticker lookup usable. *(Pinned in Task 3.)*
4. **Glare & red-vs-orange misclassification:** Specular white highlight pixels in a sticker cell must be trimmed before averaging (`samplePatchRgb`), and low-confidence tiles (`confidence < 0.25`) must be visually flagged for one-tap correction. *(Pinned in Tasks 1 & 4.)*
5. **Flip-camera geometry parity:** When `flipHorizontal` is toggled ON for pre-mirrored virtual webcams, the canvas sampling pass must mirror horizontally to match the flipped `<video>` preview so `FRONT` and `RIGHT` never swap. *(Pinned in Task 5.)*

---

## File Structure

```text
src/
  lib/
    config.ts                            # Add /scanner route to NAV_ROUTES
    cube/
      fingerprints.ts                    # Export lookupOLLFingerprint, lookupPLL2SideFingerprint
    vision/
      color.ts                           # RGB->LAB, deltaE76, glare-trimmed samplePatchRgb, classifyRgb, DEFAULT_CALIBRATION
      geometry.ts                        # Isometric U/F/R 27-cell polygon & inner-35% sample geometry
      recognize.ts                       # recognizeScannedPLL, recognizeScannedOLL (with fromShot2Hold), recognizeScannedEOLL, preAufFromOffset
      stability.ts                       # Pure StabilityTracker state machine for hands-free 5-frame auto-capture & cooldowns
  store/
    settings.ts                          # Add persisted colorCalibration: ColorCalibration | null
  hooks/
    useWebcam.ts                         # MediaDevices lifecycle, device selector, clean track.stop() teardown
  components/
    layout/AppShell.tsx                  # Add Camera icon for /scanner
    scanner/
      GuideOverlaySvg.tsx                # Tilted 3-face wireframe, face labels, live color dots, lock progress
      CalibrationModal.tsx               # 2-shot 6-center WCA calibration wizard
      StickerEditor.tsx                  # Clickable PLL/OLL sticker tiles with low-confidence highlight
      ScannerView.tsx                    # Full /scanner page (webcam loop, auto-scan, tap-to-fix, 3D result card)
    settings/SettingsView.tsx            # Add color calibration status + reset row
  app/
    scanner/page.tsx                     # /scanner route
tests/
  config.test.ts                         # Updated for /scanner route
  vision/
    color.test.ts
    geometry.test.ts
    recognize.test.ts
    stability.test.ts
    webcam.test.ts
e2e/
  smoke.spec.ts                          # Add /scanner navigation + manual PLL/OLL lookup E2E tests
```

---

### Task 1: CIE LAB Color Pipeline & Tilted 3-Face Isometric Geometry

**Files:**
- Create: `src/lib/vision/color.ts`, `src/lib/vision/geometry.ts`
- Test: `tests/vision/color.test.ts`, `tests/vision/geometry.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - From `@/lib/vision/color`: `CubeColorName` (`"yellow" | "white" | "green" | "orange" | "blue" | "red"`), `RgbColor`, `LabColor`, `ColorCalibration`, `ColorClassification`, `DEFAULT_CALIBRATION`, `CUBE_COLOR_HEX`, `rgbToLab(rgb)`, `deltaE76(a, b)`, `samplePatchRgb(pixels, width, height, cx, cy, radius)`, `classifyRgb(rgb, calibration?)`
  - From `@/lib/vision/geometry`: `TiltedFace = "U" | "F" | "R"`, `StickerCell` (`{ face: TiltedFace; index: number; polygon: [number, number][]; cx: number; cy: number; sampleRadius: number }`), `TiltedGuideLayout` (`{ width: number; height: number; center: [number, number]; radius: number; cells: Record<TiltedFace, StickerCell[]>; labelPoints: Record<TiltedFace, [number, number]> }`), `getTiltedFaceCells(width, height)`

- [ ] **Step 1: Write failing tests `tests/vision/color.test.ts` and `tests/vision/geometry.test.ts`**

Test:
- `rgbToLab` converts pure white `(255,255,255)` to `L≈100, a≈0, b≈0`, pure black `(0,0,0)` to `L≈0`, and distinguishes red vs orange vs yellow vs white cleanly via `classifyRgb`.
- `samplePatchRgb` ignores bright specular glare pixels (top 15% luminance) and dark gap pixels (bottom 15% luminance) inside a patch (Review Focus #4).
- `getTiltedFaceCells(640, 480)` returns 9 cells each for `U`, `F`, `R`, all inside `[0..640, 0..480]`, with `sampleRadius > 0`, non-overlapping cell sample disks, and geometric adjacency: `dist(U[8], F[2]) < dist(U[8], F[0])`, `dist(U[8], R[0]) < dist(U[8], R[2])`, `dist(U[6], F[0]) < dist(U[6], F[2])`, `dist(U[2], R[2]) < dist(U[2], R[0])`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/vision/color.test.ts tests/vision/geometry.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/lib/vision/color.ts` and `src/lib/vision/geometry.ts`**

Implement sRGB D65→XYZ→LAB conversion, luminance-trimmed `samplePatchRgb`, `DEFAULT_CALIBRATION`, `classifyRgb` with confidence margin `1 - d1 / (d2 + 1e-6)`, and exact isometric hexagonal 3-face cell projection (`radius = 0.36 * min(width, height)`, `sampleRadius = 0.35 * (radius / 3) / 2`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/vision/color.test.ts tests/vision/geometry.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/vision/color.ts src/lib/vision/geometry.ts tests/vision/color.test.ts tests/vision/geometry.test.ts
git commit -m "feat(vision): add CIE LAB color classifier and tilted 3-face isometric geometry"
```

---

### Task 2: Partial-Sticker Recognition Adapter & Hands-Free Stability Tracker

**Files:**
- Modify: `src/lib/cube/fingerprints.ts`
- Create: `src/lib/vision/recognize.ts`, `src/lib/vision/stability.ts`
- Test: `tests/vision/recognize.test.ts`, `tests/vision/stability.test.ts`

**Interfaces:**
- Consumes: `getAlgCaseById`, `getAlgCasesBySet`, `PLL_CASES` (`@/data/algs`), `applyMoves`, `getStateFromMoves`, `invertMoves`, `isOLLSolved`, `isPLLSolvedUpToAUF` (`@/lib/cube/engine`), `CubeColorName` (`@/lib/vision/color`)
- Produces:
  - From `@/lib/cube/fingerprints`: `lookupOLLFingerprint(fp21: string): RecognitionMatch | null`, `lookupPLL2SideFingerprint(fp6: string): RecognitionMatch | null`
  - From `@/lib/vision/recognize`: `PreAuf = "" | "U" | "U2" | "U'"`, `ScannedMatch` (`{ algCase: AlgCase; auf: 0 | 1 | 2 | 3; preAuf: PreAuf; preAufLabel: string }`), `SIDE_CYCLE_Z2`, `preAufFromOffset(auf)`, `recognizeScannedPLL(frontTop3, rightTop3)`, `recognizeScannedOLL(input: { u9, frontTop3, rightTop3, backTop3, leftTop3, uColor?, fromShot2Hold? })`, `recognizeScannedEOLL(u9, uColor?)`
  - From `@/lib/vision/stability`: `StabilityTracker` (`pushFrame({ key, valid, nowMs }): { locked: boolean; progress: number; required: number }`, `markLocked(key, nowMs, cooldownMs)`, `reset()`)

- [ ] **Step 1: Write failing tests `tests/vision/recognize.test.ts` and `tests/vision/stability.test.ts`**

`tests/vision/recognize.test.ts`:
- Maps every `FaceColor` of a `CubeState54` to `z2` WCA `CubeColorName` (`U->"yellow", D->"white", F->"green", R->"orange", B->"blue", L->"red"`).
- Verifies **all 21 PLLs × 4 AUFs × 4 front-face `y`-rotations** match `recognizeScannedPLL`, and executing `applyMoves(scannedState, `${match.preAuf} ${match.algCase.algs[0]}`)` satisfies `isPLLSolvedUpToAUF` (Review Focus #2).
- Verifies **all 57 Full OLLs × 4 AUFs** match `recognizeScannedOLL` in both `fromShot2Hold: false` AND `fromShot2Hold: true` (after `y2`), and executing `applyMoves(holdState, `${match.preAuf} ${match.algCase.algs[0]}`)` satisfies `isOLLSolved` (Review Focus #2).
- Verifies all 3 2-Look EOLL shapes (`Dot`, `Line`, `L-Shape`) match `recognizeScannedEOLL`, and oriented edges (`1111`) return `null`.
- Verifies invalid inputs (e.g., yellow sticker in PLL side row, impossible sticker combo) return `null` cleanly.

`tests/vision/stability.test.ts`:
- Requires 5 consecutive identical valid frames before returning `locked: true`; any flicker/invalid frame resets count to 0 (Review Focus #1).
- Enforces cooldown after `markLocked` and rejects re-locking the identical key (`requireDifferentKey`), preventing accidental OLL Shot 2 double-capture or PLL jitter re-locking (Review Focus #1).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/vision/recognize.test.ts tests/vision/stability.test.ts`
Expected: FAIL (modules/exports not found).

- [ ] **Step 3: Update `src/lib/cube/fingerprints.ts` and implement `src/lib/vision/recognize.ts` & `src/lib/vision/stability.ts`**

Export `lookupOLLFingerprint` and `lookupPLL2SideFingerprint` reusing the cached lookup tables in `fingerprints.ts`. Implement `recognizeScannedPLL`, `recognizeScannedOLL` (shifting offset by `+2 mod 4` when `fromShot2Hold` is `true` before inverting via `preAufFromOffset`), `recognizeScannedEOLL`, and `StabilityTracker`.

- [ ] **Step 4: Run full Vitest suite to verify pass**

Run: `npm test`
Expected: PASS (all existing + new vision tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/cube/fingerprints.ts src/lib/vision/recognize.ts src/lib/vision/stability.ts tests/vision/recognize.test.ts tests/vision/stability.test.ts
git commit -m "feat(vision): add partial-sticker OLL/PLL recognition and hands-free stability tracker"
```

---

### Task 3: Settings Calibration Store, Sidebar `/scanner` Route & Webcam Hook

**Files:**
- Modify: `src/lib/config.ts`, `src/components/layout/AppShell.tsx`, `src/store/settings.ts`, `tests/config.test.ts`
- Create: `src/hooks/useWebcam.ts`
- Test: `tests/vision/webcam.test.ts`

**Interfaces:**
- Consumes: `ColorCalibration` (`@/lib/vision/color`)
- Produces:
  - `NAV_ROUTES` in `@/lib/config` now includes `{ href: "/scanner", label: "Alg Scanner", icon: "camera" }` after `Timer`
  - `useSettingsStore` adds `colorCalibration: ColorCalibration | null` and `setColorCalibration(cal: ColorCalibration | null)`
  - `useWebcam()` from `@/hooks/useWebcam`: `{ videoRef, status: "idle" | "starting" | "active" | "error", error: string | null, devices: MediaDeviceInfo[], activeDeviceId: string, start: (deviceId?: string) => Promise<void>, stop: () => void, switchDevice: (deviceId: string) => Promise<void> }`

- [ ] **Step 1: Update `tests/config.test.ts` and write failing `tests/vision/webcam.test.ts`**

Update `tests/config.test.ts` to assert `NAV_ROUTES.map(r => r.href)` equals `["/", "/scanner", "/trainer", "/library", "/stats", "/settings"]`.
Write `tests/vision/webcam.test.ts` testing `useWebcam` with mocked `navigator.mediaDevices`:
- `start()` acquires stream and transitions to `"active"`; unmounting calls `track.stop()` on every track (Review Focus #3).
- `NotAllowedError` transitions to `"error"` with an actionable permission message (Review Focus #3).
- Missing `navigator.mediaDevices` transitions to `"error"` cleanly without throwing.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/config.test.ts tests/vision/webcam.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `src/lib/config.ts`, `src/components/layout/AppShell.tsx`, `src/store/settings.ts`, and implement `src/hooks/useWebcam.ts`**

Wire `Camera` icon from `lucide-react` in `AppShell.tsx`. Add `colorCalibration: null` + `setColorCalibration` to `useSettingsStore`. Implement `useWebcam` ensuring any previous stream is stopped before opening a new one, and all tracks stop on `stop()` and unmount.

- [ ] **Step 4: Run tests and typecheck to verify pass**

Run: `npm test && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/config.ts src/components/layout/AppShell.tsx src/store/settings.ts src/hooks/useWebcam.ts tests/config.test.ts tests/vision/webcam.test.ts
git commit -m "feat(scanner): add /scanner nav route, calibration setting, and webcam hook"
```

---

### Task 4: Tilted Guide Overlay, 2-Shot Calibration Modal & Tap-to-Fix Sticker Editor

**Files:**
- Create: `src/components/scanner/GuideOverlaySvg.tsx`
- Create: `src/components/scanner/CalibrationModal.tsx`
- Create: `src/components/scanner/StickerEditor.tsx`

**Interfaces:**
- Consumes: `getTiltedFaceCells`, `TiltedFace` (`@/lib/vision/geometry`), `ColorCalibration`, `ColorClassification`, `CubeColorName`, `CUBE_COLOR_HEX`, `DEFAULT_CALIBRATION`, `LabColor` (`@/lib/vision/color`), UI primitives (`@/components/ui/primitives`)
- Produces:
  - `GuideOverlaySvg({ width, height, mode, ollStep, liveColors, lockProgress, lockRequired })`
  - `CalibrationModal({ open, currentCalibration, sampleCenters: () => Record<TiltedFace, LabColor> | null, cameraActive, onSave, onReset, onClose })`
  - `StickerEditor({ mode, pllStickers, ollStickers, lowConfidenceKeys, onChangePll, onChangeOll })`

- [ ] **Step 1: Implement `GuideOverlaySvg.tsx`, `CalibrationModal.tsx`, and `StickerEditor.tsx`**

- `GuideOverlaySvg`: Uses `getTiltedFaceCells(width, height)` to draw the hexagonal 3-face wireframe, clearly labels `TOP` / `FRONT` / `RIGHT` (or `BACK` / `LEFT` during OLL Shot 2), highlights only the cells relevant to the current step (`F0..2 + R0..2` for PLL; `U0..8 + F0..2 + R0..2` for OLL Shot 1; `B0..2 + L0..2` for OLL Shot 2), displays live classified color dots in active cells, and shows a crisp progress bar/ring (`lockProgress / lockRequired`) while holding steady.
- `CalibrationModal`: Guides user through 2 physically valid WCA shots:
  - Shot 1: **Yellow top, Green front, Orange right** → captures `yellow` (`U4`), `green` (`F4`), `orange` (`R4`).
  - Shot 2: **White top, Red front, Blue right** → captures `white` (`U4`), `red` (`F4`), `blue` (`R4`).
  - Displays all 6 LAB swatches, `Save calibration`, and `Reset defaults`.
- `StickerEditor`: Renders clickable color tiles (`data-testid` on each tile for deterministic Playwright E2E) — clicking a tile cycles valid colors (`green -> orange -> blue -> red` for PLL; toggles `yellow` vs `other` for OLL) and highlights low-confidence tiles (`confidence < 0.25`) with a subtle amber ring (Review Focus #4).

- [ ] **Step 2: Verify typecheck and lint pass**

Run: `npm run typecheck && npm run lint`
Expected: PASS (0 errors, 0 warnings).

- [ ] **Step 3: Commit**

```bash
git add src/components/scanner/GuideOverlaySvg.tsx src/components/scanner/CalibrationModal.tsx src/components/scanner/StickerEditor.tsx
git commit -m "feat(scanner): add tilted guide overlay, 2-shot calibration modal, and sticker editor"
```

---

### Task 5: Scanner Page (`/scanner`) & Settings Calibration Row

**Files:**
- Create: `src/components/scanner/ScannerView.tsx`, `src/app/scanner/page.tsx`
- Modify: `src/components/settings/SettingsView.tsx`

**Interfaces:**
- Consumes: `useWebcam`, `GuideOverlaySvg`, `CalibrationModal`, `StickerEditor`, `getTiltedFaceCells`, `samplePatchRgb`, `classifyRgb`, `rgbToLab`, `DEFAULT_CALIBRATION`, `recognizeScannedPLL`, `recognizeScannedOLL`, `recognizeScannedEOLL`, `StabilityTracker`, `TwistyPlayer`, `db`, `upsertAlgPref`, `useSettingsStore`, `invertMoves`, `isValidAlg`
- Produces: Complete hands-free `/scanner` route and Settings calibration status/reset control

- [ ] **Step 1: Implement `ScannerView.tsx`, `src/app/scanner/page.tsx`, and update `SettingsView.tsx`**

- `ScannerView`:
  - Toolbar: Mode toggle (`PLL · 1 shot` / `OLL · 2 shots`), `Auto-scan` toggle (default ON), `Flip camera` toggle (default OFF; mirrors both `<video>` CSS and offscreen `<canvas>` context `ctx.translate(w, 0); ctx.scale(-1, 1)` before `drawImage` per Review Focus #5), `Calibrate colors` button, camera device dropdown when `devices.length > 1`.
  - 100ms sampling loop (when camera is active & calibration modal closed): draws current video frame onto hidden `<canvas>`, samples active `getTiltedFaceCells` patches with `samplePatchRgb`, classifies with `classifyRgb(rgb, colorCalibration ?? DEFAULT_CALIBRATION)`, updates live dots, and feeds `StabilityTracker` when `autoScan` is ON:
    - **PLL:** requires `U4 === "yellow"`, all 6 side tiles confidence `>= 0.20`, and `recognizeScannedPLL !== null`; locks after 5 stable frames and sets 2.5s cooldown requiring a different case key before auto-updating.
    - **OLL Shot 1:** requires `U4 === "yellow"` and 15 active tiles confidence `>= 0.20`; locks after 5 stable frames. If `lookMode === "2look"` and `recognizeScannedEOLL !== null`, immediately displays the 1-shot EOLL case; otherwise transitions to Shot 2 (`"Shot 1 locked — rotate 180° (y2)"`) with 700ms cooldown + `requireDifferentKey` on Shot 1's side stickers.
    - **OLL Shot 2:** requires `U4 === "yellow"`, 6 side tiles (`B0..2, L0..2`) confidence `>= 0.20`, and `recognizeScannedOLL({ ..., fromShot2Hold: true }) !== null`; locks after 5 stable frames and keeps the matched algorithm visible on screen.
  - Secondary `Manual capture` button (captures current frame immediately) and `Scan next` / `Reset` button.
  - Right column: `StickerEditor` (always interactive, even when camera is stopped — updates match live!) + Result card showing Case Name (`data-testid="scanner-case-name"`), group badge, actionable pre-AUF badge (`No AUF` / `Pre-AUF: U` / `U2` / `U'`, or `"Custom alg"` badge when user has a custom alg per Review Focus #2), preferred/custom alg (`data-testid="scanner-alg"`), single live `<TwistyPlayer cfopYellowTop />`, and `New` / `Learning` / `Learned` status selector saved to Dexie `algPrefs`.
- `SettingsView`: Add a compact "Scanner color calibration" row showing `Calibrated` or `Default` with a `Reset` button (when calibrated) and link to `/scanner`.

- [ ] **Step 2: Verify typecheck, lint, unit tests, and build pass**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: PASS (all routes including `/scanner` build cleanly with zero warnings).

- [ ] **Step 3: Commit**

```bash
git add src/components/scanner/ScannerView.tsx src/app/scanner/page.tsx src/components/settings/SettingsView.tsx
git commit -m "feat(scanner): build hands-free /scanner page with auto-capture and 3D alg display"
```

---

### Task 6: Playwright E2E Tests for `/scanner` & Full Verification

**Files:**
- Modify: `e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: Running built Next.js app with `/scanner` route
- Produces: Passing E2E coverage for `/scanner` navigation, zero console errors, manual PLL recognition, and manual OLL recognition

- [ ] **Step 1: Add `/scanner` E2E tests to `e2e/smoke.spec.ts`**

Add a test verifying:
1. Clicking `Alg Scanner` in sidebar navigates to `/scanner` with zero console/page errors.
2. In PLL mode, tapping the 6 sticker tiles to set an **H Perm** pattern (`F = green, blue, green`, `R = orange, red, orange`) immediately displays `H Perm` in `data-testid="scanner-case-name"`, shows the algorithm in `data-testid="scanner-alg"`, and mounts a `<twisty-player>`.
3. Switching to OLL mode and tapping the Sune stickers displays `OLL 27 (Sune)` and its algorithm.

- [ ] **Step 2: Run full verification suite**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`
Expected: All commands exit 0 cleanly.

- [ ] **Step 3: Commit**

```bash
git add e2e/smoke.spec.ts
git commit -m "test(scanner): add Playwright E2E smoke tests for Alg Scanner"
```
