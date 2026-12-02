# CubeLens — Phase 2 Design Specification: Webcam Alg Scanner

- **Date:** 2026-12-02
- **Branch:** `feat/phase-2-scanner` (forked from `main`)
- **Depends On:** Phases 0–1 (`src/lib/cube/engine.ts`, `src/lib/cube/fingerprints.ts`, `src/data/algs/`, `src/lib/db/`, `src/components/cube/TwistyPlayer.tsx`)
- **Scope:** `/scanner` page, sidebar entry, tilted 3-face webcam capture (`U+F+R`), 6-center CIE LAB color calibration, 1-shot PLL & 2-shot OLL recognition, tap-to-fix sticker correction, and 3D preferred-alg display.

---

## 1. Intent & Why

When practicing CFOP with a normal physical 3×3 cube, stopping to scroll through a 57-case OLL or 21-case PLL sheet breaks focus. Phase 2 lets the user hold their physical cube up to their desktop webcam inside a tilted 3-face guide, immediately identify the PLL or OLL case, and see their saved preferred algorithm animated on the 3D cube — without buying a smart cube or loading a heavy ML/WASM vision bundle.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **New `/scanner` route** added to `NAV_ROUTES` in `src/lib/config.ts` right after `Timer` (`/` → `/scanner` → `/trainer` → `/library` → `/stats` → `/settings`).
- **Tilted 3-face corner guide (`U + F + R`):** Hexagonal isometric wireframe overlaid on the live webcam feed with clear `TOP`, `FRONT`, `RIGHT` edge labels.
- **1-shot PLL recognition:** Single capture reads `F0..2` + `R0..2` (6 stickers) and matches all 21 PLLs (or 6 2-Look PLLs) regardless of which side color faces front (`y`-rotation invariant) or AUF.
- **2-shot OLL recognition (+ 1-shot 2-Look EOLL):**
  - Shot 1 captures `U0..8`, `F0..2`, `R0..2`.
  - In `2-Look` mode, if the 4 U edges are not all oriented (`getEOLLFingerprint !== "1111"`), immediately identifies the 2-Look EOLL case (`Dot`, `Line`, or `L-Shape`) in 1 shot.
  - Otherwise (Full OLL, or 2-Look OCLL), user rotates the cube `y2` (180° around vertical axis) and takes Shot 2 to capture `B0..2` + `L0..2`, producing the exact 21-bit OLL fingerprint for `recognizeOLL`.
- **Pure Canvas 2D + CIE LAB color pipeline:** Zero external CV dependencies. Samples the inner 35% of each sticker cell (safe for both stickered and stickerless cubes), trims the top/bottom 15% luminance pixels to reject specular glare and border bleed, converts RGB → CIE LAB, and matches nearest calibrated center color (`ΔE76`).
- **2-shot 6-center LAB calibration wizard:** Built-in default LAB palette works immediately; users can calibrate under their real room lighting in 2 quick shots (`Yellow U, Green F, Orange R` centers, then `White U, Red F, Blue R` centers — both physically valid WCA orientations) persisted in `useSettingsStore`.
- **Tap-to-fix sticker editor & no-camera fallback:** Captured stickers render as clickable color tiles so a user can fix any single glare-misread sticker in one click and instantly re-match without re-scanning. Users can also tap stickers directly without starting a camera.
- **Seamless Library integration:** Matched case shows case name, subgroup, AUF/hold note, user's preferred/custom alg from Dexie `algPrefs`, live 3D `<twisty-player>` (`cfopYellowTop`), and one-click `New` / `Learning` / `Learned` status buttons.

### Non-Goals (Deferred to Phases 3–6)
- Guided 6-face full-cube scanning, scramble verification on Timer, or F2L camera recognition (Phase 3).
- Automatic cube contour tracking anywhere in the frame / OpenCV.js WASM.
- Cloud sync of calibration data (Phase 4).
- Mobile/rear-camera UX (Phase 5).
- Live video turn tracking (Phase 6).

### Anti-Goals (Failure Conditions)
- **Mirrored chirality bugs:** Mirroring the webcam stream by default swaps left and right faces, flipping chiral pairs (Sune ↔ Anti-Sune, Ua ↔ Ub, Ja ↔ Jb, Ga ↔ Gb). The camera stream and overlay MUST stay un-mirrored by default so physical cube chirality matches WCA/CFOP orientation.
- **Leaked webcam streams:** Leaving the camera LED active after navigating away from `/scanner` or closing the page. Every `MediaStreamTrack` must stop cleanly on unmount.
- **Unrecoverable glare errors:** Forcing a user to rescan repeatedly when one orange sticker reads as red instead of letting them tap that single tile to correct it.

---

## 3. Approaches Considered

### Approach A: Pure Canvas 2D Sampling + CIE LAB Classification *(Selected by user)*
- Uses native `<video>` + offscreen `<canvas>` (`getImageData`), mathematical isometric cell projection, glare-trimmed inner-patch RGB averaging, and CIE LAB nearest-center matching.
- Zero extra npm/WASM packages, works on both stickered and stickerless cubes, loads instantly, and is 100% unit-testable in Vitest.
- Tradeoff: User aligns the cube inside the on-screen hexagonal wireframe.

### Approach B: OpenCV.js Contour Detection *(Rejected)*
- Downloads ~8–10 MB WASM to auto-find sticker contours anywhere in the frame.
- Slow initial load and unreliable on stickerless cubes (no black borders) and cluttered backgrounds.

**Decision:** User explicitly chose **Approach A** with **Option 1 (Tilted 3-face corner guide)**.

---

## 4. Decisions Made by User vs. Agent Calls

### Decided by User
1. Capture UX: **Option 1 — Tilted 3-face corner guide** (1 shot for PLL, 2 shots for OLL).
2. Capture trigger: **Hands-free automatic capture** on stability lock so both hands stay on the cube while executing algorithms.
3. Vision pipeline: **Approach A — Pure Canvas 2D + CIE LAB color classification**.
4. Branching: Feature branch `feat/phase-2-scanner` off `main`.

### Agent Calls (Proposals for User Verification)
1. **Un-mirrored camera default + optional stream-flip toggle:** Default `flipHorizontal: false` so cube chirality is never reversed; provide a `"Flip camera"` toggle in the scanner toolbar only for webcams/drivers that pre-mirror their feed (when enabled, both preview and canvas sampling flip together).
2. **2-shot 6-center calibration:** Calibrate all 6 colors in 2 shots using the exact same tilted wireframe (`Shot 1: Yellow U, Green F, Orange R` → `Shot 2: White U, Red F, Blue R`, physically reachable via `z2 y` on any WCA cube), plus a `Reset to defaults` button. Calibration is saved in `useSettingsStore` (`localStorage`) under `colorCalibration` and is also accessible from `/settings`.
3. **Standard WCA color scheme (`z2` Yellow-top cyclic order):** Assumes standard WCA color scheme (Yellow opposite White; with Yellow on U, going `F → R → B → L` is `Green → Orange → Blue → Red`). Any side color may face Front during scanning; recognition is automatically `y`-rotation invariant.
4. **Hands-free automatic capture (user-requested):** When the camera is running, a stability detector samples the wireframe every ~100ms (`10 fps`) and automatically locks without touching the keyboard:
   - **Stability rule:** Requires **5 consecutive identical readings (~0.5s)** with minimum per-cell confidence (`>= 0.20`), `U4 === "yellow"` (prevents triggering on an empty room background), and a valid match (for PLL and OLL Shot 2).
   - **PLL (1 shot):** Auto-locks as soon as 6 side stickers (`F0..2 + R0..2`) match a valid PLL for 5 consecutive frames; keeps the matched alg visible while the user executes it with both hands. After a 2.5s cooldown, holding a *different* valid PLL steady for 5 frames automatically updates to the new case (or user can click `Scan next` immediately).
   - **OLL (2 shots):** Auto-locks Shot 1 after 5 stable frames (`U4 === "yellow"`). In `2-Look` mode, if edges are unoriented (`recognizeScannedEOLL !== null`), locks immediately in 1 shot. Otherwise displays `"Shot 1 locked — rotate 180° (y2)"`, waits until a 700ms cooldown elapses *and* the sampled side stickers differ from Shot 1 (preventing accidental double-capture of Shot 1), then auto-locks Shot 2 once `B0..2 + L0..2` stabilize for 5 frames and yield a valid `recognizeScannedOLL` match.
   - **Manual fallback:** Keep a secondary `Manual capture` button (and `Auto-scan` toggle defaulting to ON) in case lighting makes stability lock tricky, plus live per-cell color dots and a subtle lock-progress ring on the wireframe.
5. **Tap-to-fix sticker palette:** Clicking any sampled sticker opens/cycles through the valid colors for that slot (`yellow` vs `other` for OLL; `green | orange | blue | red` for PLL) and immediately re-runs recognition.
6. **Direct lookup without camera:** Keep the interactive sticker grid usable even when no webcam is active or permission is denied, so users (and Playwright tests) can still recognize cases manually.

---

## 5. Technical Design

### 5.1 Color Space & Calibration (`src/lib/vision/color.ts`)
Pure TypeScript (zero DOM imports):

```ts
export type CubeColorName = "yellow" | "white" | "green" | "orange" | "blue" | "red";

export interface RgbColor { r: number; g: number; b: number }
export interface LabColor { l: number; a: number; b: number }
export type ColorCalibration = Record<CubeColorName, LabColor>;

export interface ColorClassification {
  color: CubeColorName;
  distance: number;     // ΔE76 to winning center
  confidence: number;   // 0..1 based on margin between 1st and 2nd nearest colors
}
```

- `rgbToLab(rgb: RgbColor): LabColor`: standard sRGB (D65) → linear RGB → XYZ → CIE L*a*b*.
- `deltaE76(c1: LabColor, c2: LabColor): number`: Euclidean distance in LAB.
- `samplePatchRgb(pixels: Uint8ClampedArray, width: number, height: number, cx: number, cy: number, radius: number): RgbColor`: collects pixels in `[cx-r..cx+r, cy-r..cy+r]`, sorts by perceived luminance (`0.299r + 0.587g + 0.114b`), trims top 15% and bottom 15% to remove specular highlights and dark sticker gaps, and averages the middle 70%.
- `classifyRgb(rgb: RgbColor, calibration?: ColorCalibration): ColorClassification`: compares against `calibration ?? DEFAULT_CALIBRATION`; computes confidence `clamp(1 - d1 / (d2 + 1e-6), 0, 1)`.
- `DEFAULT_CALIBRATION`: empirically chosen standard cube sticker LAB centers for Yellow, White, Green, Orange, Blue, Red.

### 5.2 Tilted 3-Face Isometric Geometry (`src/lib/vision/geometry.ts`)
Pure TypeScript (zero DOM imports):
- Defines a normalized hexagonal cube projection centered in any `(width, height)` frame with configurable scale (`radius = 0.36 * min(width, height)`):
  - Center vertex `O = (cx, cy)` (the shared U-F-R front-right-up corner!).
  - Three axis vectors from `O` (length `R`, 120° apart):
    - `vBackLeft` (`-cos 30°, -sin 30°`) along U-L / F-left direction (`-x`)
    - `vBackRight` (`+cos 30°, -sin 30°`) along U-B / R-right direction (`-z`)
    - `vDown` (`0, +1`) along F-R vertical edge (`-y`)
  - Wait — verify the exact sticker grid coordinates on each of the 3 visible faces!
    - **U face** (`U0..U8`, row `r=0..2` back-to-front, col `c=0..2` left-to-right):
      - Back-left corner `U0` is at the top of the hexagon (`O + vBackLeft + vBackRight`), `U8` (front-right) is at `O`!
      - Cell `(r, c)` center in `[0..3, 0..3]` face coords:
        - `p = O + ((2.5 - c) / 3) * vBackLeft + ((2.5 - r) / 3) * vBackRight`!
        - Check all 4 corners:
          - `U0 (r=0, c=0)`: `O + 5/6 vBL + 5/6 vBR` (top apex)
          - `U2 (r=0, c=2)`: `O + 1/6 vBL + 5/6 vBR` (top-right, meets `R2`!)
          - `U6 (r=2, c=0)`: `O + 5/6 vBL + 1/6 vBR` (top-left, meets `F0`!)
          - `U8 (r=2, c=2)`: `O + 1/6 vBL + 1/6 vBR` (front-right center vertex, meets `F2` and `R0`!)
    - **F face** (bottom-left parallelogram, `F0..F8`, row `r=0..2` top-to-bottom, col `c=0..2` left-to-right):
      - Top-right `F2` is adjacent to `O` and `U8`; top-left `F0` is adjacent to `U6` (`O + vBackLeft`)!
      - Cell `(r, c)` center:
        - `p = O + ((2.5 - c) / 3) * vBackLeft + ((r + 0.5) / 3) * vDown`!
        - Check: `F0 (r=0, c=0)` is top-left (`5/6 vBL + 1/6 vDown`), `F2 (r=0, c=2)` is top-right (`1/6 vBL + 1/6 vDown`, right below `U8`!), `F4 (r=1, c=1)` is F center!
    - **R face** (bottom-right parallelogram, `R0..R8`, row `r=0..2` top-to-bottom, col `c=0..2` front-to-back):
      - Top-left `R0` is adjacent to `O` and `U8`; top-right `R2` is adjacent to `U2` (`O + vBackRight`)!
      - Cell `(r, c)` center:
        - `p = O + ((c + 0.5) / 3) * vBackRight + ((r + 0.5) / 3) * vDown`!
        - Check: `R0 (r=0, c=0)` is top-left (`1/6 vBR + 1/6 vDown`, right below `U8` and next to `F2`!), `R2 (r=0, c=2)` is top-right (`5/6 vBR + 1/6 vDown`, right below `U2`!), `R4 (r=1, c=1)` is R center!
- Exports:
  - `getTiltedFaceCells(width, height)`: returns polygon corners and sample `(cx, cy, sampleRadius)` for all 27 cells (`U[0..8]`, `F[0..8]`, `R[0..8]`), with `sampleRadius = 0.35 * cellSize / 2` (inner 35% patch).
  - Same geometry renders the SVG overlay on top of `<video>` AND drives `samplePatchRgb` on the hidden `<canvas>` — guaranteeing pixel-perfect alignment between what the user sees and what gets sampled!

### 5.3 Scanned Sticker Recognition (`src/lib/vision/recognize.ts`)
Pure TypeScript reusing our Phase 0 fingerprint lookup tables:
- Exports a clean helper in `src/lib/cube/fingerprints.ts`:
  - `lookupOLLFingerprint(fp21: string): RecognitionMatch | null`
  - `lookupPLL2SideFingerprint(fp6: string): RecognitionMatch | null`
- `src/lib/vision/recognize.ts`:
  - `SIDE_CYCLE_Z2 = ["green", "orange", "blue", "red"] as const` (exact cyclic order around `U=yellow` going `F → R → B → L` on a standard WCA cube).
  - `recognizeScannedPLL(frontTop3: readonly CubeColorName[], rightTop3: readonly CubeColorName[]): ScannedMatch | null`
    - Validates all 6 stickers are in `SIDE_CYCLE_Z2`.
    - Computes cyclic-relative 6-char fingerprint anchored at `frontTop3[0]`, calls `lookupPLL2SideFingerprint(fp6)`.
    - Returns `{ algCase, auf }` (and in `2-Look` mode flags whether it's a 2-Look case or Full PLL case — always showing the exact matched case so the user isn't left empty-handed!).
  - `recognizeScannedOLL(input: { u9: readonly CubeColorName[]; frontTop3: readonly CubeColorName[]; rightTop3: readonly CubeColorName[]; backTop3: readonly CubeColorName[]; leftTop3: readonly CubeColorName[]; uColor?: CubeColorName }): ScannedMatch | null`
    - Converts each of the 21 stickers to `'1'` if `=== uColor` (default `"yellow"`) else `'0'`, calls `lookupOLLFingerprint(fp21)`.
  - `recognizeScannedEOLL(u9: readonly CubeColorName[], uColor?: CubeColorName): ScannedMatch | null`
    - Checks U edges `[u9[1], u9[3], u9[5], u9[7]]`: 0 yellow → `oll-eoll-dot`, 2 opposite yellow → `oll-eoll-line`, 2 adjacent yellow → `oll-eoll-l`, 4 yellow → `null` (edges already oriented; proceed to OCLL/Full OLL).
  - `preAuf` contract (actionable U-turn to execute BEFORE `algCase.algs[0]`):
    - `fingerprints.ts` stores `match.auf` (`0..3`) as the forward `U^auf` offset applied to `invertMoves(algs[0])`, so the corrective pre-AUF to execute before the algorithm is `preAufFromOffset(auf)`: `0 → ""` (`"No AUF"`), `1 → "U'"`, `2 → "U2"`, `3 → "U"`.
    - For 2-shot OLL scans (where the user rotated `y2` for Shot 2 and is currently holding the cube in Shot 2's orientation), `recognizeScannedOLL` accepts `fromShot2Hold?: boolean`: when `true`, it shifts the offset by `+2 mod 4` before inverting so executing `${preAuf} ${alg}` directly from the user's current post-Shot-2 hold solves OLL without rotating back. For manual tap-to-fix or 1-shot 2-Look EOLL, `fromShot2Hold` is `false`.
    - When the user has a saved `customAlg` for the matched case, the UI suppresses the pre-AUF badge (displays `"Custom alg"` instead, since `customAlg` may solve from a different angle than `algs[0]`).
    - `<TwistyPlayer>` displays the canonical algorithm playback (`setupAlg={invertMoves(activeAlg)}`, `alg={activeAlg}`, `cfopYellowTop`), matching Library's `CaseDetailDrawer`.

### 5.4 Scanner Page UX (`/scanner`)
- **Header:** Mode toggle (`PLL · 1 shot` vs `OLL · 2 shots`), `Calibrate colors` button, `Flip camera` toggle, camera device selector (when > 1 device).
- **Left column (Webcam & Guide Stage):**
  - Live `<video>` feed with responsive SVG tilted 3-face wireframe (`TOP`, `FRONT`, `RIGHT` labels; Shot 2 of OLL highlights `BACK` and `LEFT` top rows while dimming `U`).
  - Live subtle color indicator dots at the center of each active sample cell (only cells relevant to the current step: `F0..2 + R0..2` for PLL; `U0..8 + F0..2 + R0..2` for OLL Shot 1; `B0..2 + L0..2` for OLL Shot 2) plus a subtle stability lock progress indicator (`0..5` frames).
  - Primary controls: `Start camera` / `Stop camera`, `Auto-scan` toggle (ON by default), `Scan next` / `Reset`, and a secondary `Manual capture` button.
  - Clean permission/no-camera state explaining how to enable camera access while keeping manual sticker tap-to-lookup active.
- **Right column (Captured Stickers + Match Result):**
  - **Tap-to-fix sticker panel:** Shows the captured stickers (`F0..2`, `R0..2` for PLL; 3×3 `U` + 12 side bars for OLL) as clickable color tiles. Low-confidence tiles (`confidence < 0.25`) get a subtle amber outline so the user immediately sees which tile might need a tap.
  - **Result card:** Once recognized, shows Case Name, group badge, hold/AUF hint (e.g. `No AUF` / `U` / `U2` / `U'`), user's preferred/custom alg from Dexie `algPrefs`, single live 3D `<twisty-player cfopYellowTop />` with playback controls, and `New` / `Learning` / `Learned` status toggle.
  - If stickers don't match any valid case (e.g., glare misread a tile), shows a clear inline message: *"No exact match — tap any misread sticker above to adjust."*
- **Calibration Modal:** Guided 2-shot flow (`Shot 1: Yellow top, Green front, Orange right` → `Shot 2: White top, Red front, Blue right`), displays sampled LAB swatches for all 6 colors, `Save calibration` and `Reset defaults`.

### 5.5 Settings Store Update (`src/store/settings.ts`)
Add optional `colorCalibration: ColorCalibration | null` (default `null`, meaning use `DEFAULT_CALIBRATION`) and `setColorCalibration(cal: ColorCalibration | null)` to `useSettingsStore` (persisted in `localStorage`). Keep Dexie schema untouched in Phase 2.

---

## 6. Verification Plan

### Unit Tests (Vitest)
1. `tests/vision/color.test.ts`: RGB→LAB reference values, glare-trimmed `samplePatchRgb` ignoring bright specular outliers, `classifyRgb` accurately separating all 6 colors including red vs orange and white vs yellow under default & custom calibrated centers.
2. `tests/vision/geometry.test.ts`: All 27 cells inside frame bounds, non-overlapping sample radii, and exact geometric adjacency (`U8` closest to `F2` and `R0`, `U6` closest to `F0`, `U2` closest to `R2`).
3. `tests/vision/recognize.test.ts`: All 21 PLLs × 4 AUFs × 4 front-face `y`-rotations recognized by `recognizeScannedPLL` with `applyMoves(scannedState, preAuf + " " + alg)` solving PLL; all 57 Full OLLs × 4 AUFs recognized by `recognizeScannedOLL` (both Shot 1 and `fromShot2Hold: true` frames) with `preAuf + alg` solving OLL; all 3 2-Look EOLL shapes recognized by `recognizeScannedEOLL`; invalid/impossible sticker combos return `null` cleanly.

### End-to-End Smoke Tests (Playwright)
- Update `tests/config.test.ts` for `/scanner` in `NAV_ROUTES`.
- Add Phase 2 E2E tests in `e2e/smoke.spec.ts`:
  - Sidebar navigates to `/scanner` cleanly with zero console/page errors.
  - Manual tap-to-fix sticker input recognizes a PLL case (e.g., H Perm / T Perm) and displays the case name, preferred algorithm, and `<twisty-player>`.
  - Switching to OLL mode and entering a Sune pattern recognizes `OLL 27 (Sune)` cleanly.
- **Manual (user):** Live webcam calibration + scanning a real physical 3×3 cube under desk lighting.

---

## 7. What Is Left to the Builder

- Exact SVG stroke/opacity styling for the hexagonal wireframe and live color lock dots.
- Exact layout of the tap-to-fix color popover or click-to-cycle behavior on sticker tiles.
- Exact `DEFAULT_CALIBRATION` LAB values (verified by `tests/vision/color.test.ts`).
- Wiring a link/shortcut to the calibration wizard or reset from `/settings` if helpful.
