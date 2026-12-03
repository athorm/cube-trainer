# CubeLens — Hands-Free Auto Re-arm for Alg Scanner

- **Date:** 2026-12-03
- **Branch:** `feat/scanner-auto-rearm` (from `main`)
- **Scope:** Automatic hands-free re-arming across all 4 `/scanner` modes (`AUTO`, `PLL`, `OLL`, `F2L`) while retaining the manual `Scan next` button. Does not alter `LiveAlgGuidePanel` on `/`.

## Intent & Why
After `/scanner` locks onto a case (especially `PLL` in `Auto · OLL/PLL` or any case in `F2L`), the user currently has to click **Scan next** before scanning another cube state — even after lowering the cube out of frame. Cubers want to keep both hands on the cube: lower the cube (or hold up a different case) and automatically scan the next alg without touching the mouse or screen.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Automatically re-arm the scanner after the cube leaves the camera frame for `800ms`, while **keeping the last scanned case, algorithm, and 3D player visible** until a new case locks.
  - Preserve fast 3-frame one-way progression (`EOLL → OLL → PLL → SOLVED`) in `AUTO` mode when executing in front of the camera.
  - Support in-frame switching (without lowering the cube) via a `2000ms` post-lock cooldown + `6` consecutive identical frames for any different case (and FR-slot-solved detection in `F2L`).
  - Keep **Scan next** as a manual immediate full reset (clears both gate state and the right-hand card).
- **Non-Goals:** Changing `LiveAlgGuidePanel` on the Timer page or modifying ONNX model inference.
- **Anti-Goals:** Mid-algorithm flickering while the user turns the cube in frame, or clearing the displayed alg the moment the user lowers the cube to read it.

## Constraints
- Must be deterministic and unit-testable in Vitest (pure TypeScript state machine with injected `nowMs`, zero DOM/React dependencies).
- Must tolerate brief 1–3 frame tracking dropouts (~65–200ms) while turning the cube without prematurely re-arming.

## Approaches Considered
1. **Absence re-arm + steady-hold fallback *(Selected)*:** Silently re-arm after `800ms` of continuous cube absence (keeping the right panel readable), plus a `2000ms` cooldown + `6`-frame steady override for in-frame case switches. Protects against mid-alg flicker while making hands-free rescanning effortless.
2. **Pure steady-hold auto-switch *(Not selected)*:** Removing the one-way lock risks overwriting the displayed alg if the user pauses mid-algorithm in front of the camera.
3. **Absence auto-reset that clears the card *(Not selected)*:** Hides the algorithm and 3D player as soon as the user lowers the cube to look at the screen.

## Key Contracts
1. **`AutoRearmGate` (`src/lib/vision/stability.ts`):**
   - States: `"ready" | "locked" | "rearmed"`.
   - `markLocked(key: string, nowMs: number)`: enters `"locked"`, records `lockedKey` & `lockedAtMs`, clears `absentSinceMs`, resets internal override `StabilityTracker(6)`.
   - `reportPresence(cubeVisible: boolean, nowMs: number)`: while `"locked"`, resets `absentSinceMs` whenever `cubeVisible` is `true`; once `!cubeVisible` persists `>= 800ms`, transitions to `"rearmed"` and returns `{ justRearmed: true, state: "rearmed" }`.
   - `pushInFrameOverride({ key, valid, nowMs })`: while `"locked"`, rejects frames until `nowMs - lockedAtMs >= 2000` and `key !== lockedKey`, then requires `6` consecutive identical valid frames.
   - `reset()`: returns to `"ready"` and clears all state.
2. **`ScannerView` (`src/components/scanner/ScannerView.tsx`):**
   - Calls `reportPresence(Boolean(found.corners), nowMs)` every tick.
   - On `justRearmed`: resets `trackerRef`, `autoStageRef`, and F2L accumulator/slot locks; sets status note to `"Ready for next cube — hold up any case to scan"`; **keeps `lockedScan` rendered** until a new case locks.
   - Applies to all 4 modes (`AUTO`, `PLL`, `OLL`, `F2L`). In `F2L`, while locked in-frame, checks single-glance `previewObs` via `pushInFrameOverride` to switch to a different F2L case or re-arm when the locked FR slot becomes `"solved"`.
   - Passes `locked={gateState === "locked" && lockProgress === 0}` and active `lockRequired` (`3` vs `6`) to `DetectedCubeOverlaySvg` so the stability progress bar renders cleanly when re-armed or overriding in-frame.
   - **Scan next** button remains intact and calls `resetScan()` (clears gate + card).

## Verification
- Vitest unit tests in `tests/vision/stability.test.ts` covering: brief dropouts (<800ms) not re-arming, ≥800ms absence transitioning to `"rearmed"`, re-arm accepting even the same case immediately, in-frame override enforcing 2000ms cooldown + different key + 6 frames, and `reset()`.
- Existing Vitest suite (`npm test`), `npm run typecheck`, `npm run lint`, and Playwright E2E smoke check.
