# Hands-Free Auto Re-arm for Alg Scanner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically re-arm `/scanner` across all 4 modes (`AUTO`, `PLL`, `OLL`, `F2L`) when the cube leaves view for `800ms` (keeping the last scanned case readable) or when a different steady case is held in frame for `6` frames after a `2000ms` cooldown, while preserving manual **Scan next**.

**Architecture:** Add a pure, deterministic `AutoRearmGate` class to `src/lib/vision/stability.ts` with injected `nowMs` timestamps. Wire `AutoRearmGate` into the ONNX tick loop in `src/components/scanner/ScannerView.tsx` so absence re-arms all scanner locks without clearing the displayed card, forward `AUTO` transitions remain 3 frames with zero cooldown, and in-frame overrides require `2000ms` cooldown + `6` consecutive identical frames.

**Tech Stack:** TypeScript, React 19, Next.js App Router, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-scanner-auto-rearm-design.md`

## Global Constraints
- `AutoRearmGate` must have zero DOM/React dependencies and accept `nowMs` explicitly.
- Absence threshold: `800ms` continuous absence; brief dropouts (< `800ms`) reset `absentSinceMs` on the next visible frame.
- In-frame override: `2000ms` cooldown after lock, must be a different `key !== lockedKey`, requires `6` consecutive identical valid frames.
- On absence re-arm, keep `lockedScan` displayed until a new case locks; only manual **Scan next** (or `SOLVED` in `AUTO` mode) clears `lockedScan`.
- Do not modify `LiveAlgGuidePanel.tsx`.

## Review Focus
1. **Brief tracking dropout mid-alg (1–3 frames / 65–200ms):** Must NOT trigger re-arm; any visible frame resets the absence clock.
2. **Re-arming with the exact same case after lowering the cube:** Once `"rearmed"`, holding up the *same* case key again must lock in 3 frames (not be blocked by the previous `lockedKey`).
3. **In-frame override during cooldown (< 2000ms):** Holding a different case immediately after locking must not build progress until `2000ms` has elapsed.
4. **In-frame override with the identical key after cooldown:** Holding the already-locked case steady in frame must never trigger an override loop.
5. **F2L locked in-frame state:** While locked, mid-alg frames must NOT mutate `CubeAccumulator`; only absence re-arm or a steady 6-frame in-frame override/FR-slot-solved resets F2L cleanly.

---

### Task 1: Add `AutoRearmGate` to `src/lib/vision/stability.ts` (TDD)

**Files:**
- Modify: `src/lib/vision/stability.ts`
- Test: `tests/vision/stability.test.ts`

**Interfaces:**
- Produces:
  - `export type RearmState = "ready" | "locked" | "rearmed";`
  - `export interface AutoRearmOptions { absenceMs?: number; overrideCooldownMs?: number; overrideFrames?: number; }`
  - `export class AutoRearmGate` with:
    - `readonly absenceMs: number` (default `800`)
    - `readonly overrideCooldownMs: number` (default `2000`)
    - `readonly overrideFrames: number` (default `6`)
    - `get state(): RearmState`
    - `get lockedKey(): string | null`
    - `markLocked(key: string, nowMs: number): void`
    - `reportPresence(cubeVisible: boolean, nowMs: number): { justRearmed: boolean; state: RearmState }`
    - `pushInFrameOverride(frame: StabilityFrame): StabilityResult`
    - `reset(): void`

- [ ] **Step 1: Write failing Vitest unit tests** in `tests/vision/stability.test.ts` covering all 5 review focus cases (brief dropout < 800ms, ≥ 800ms absence re-arm + same-key re-lock allowed, in-frame override cooldown < 2000ms, identical-key rejection, 6-frame different-key override, and `reset()`).
- [ ] **Step 2: Run `npx vitest run tests/vision/stability.test.ts`** — confirm RED (missing `AutoRearmGate` export).
- [ ] **Step 3: Implement `AutoRearmGate`** in `src/lib/vision/stability.ts` reusing `StabilityTracker` internally for the in-frame override streak.
- [ ] **Step 4: Run `npx vitest run tests/vision/stability.test.ts`** — confirm GREEN.

---

### Task 2: Wire `AutoRearmGate` into all 4 modes of `ScannerView.tsx`

**Files:**
- Modify: `src/components/scanner/ScannerView.tsx`

**Interfaces:**
- Consumes: `AutoRearmGate`, `RearmState` from `@/lib/vision/stability`

- [ ] **Step 1: Add `rearmGateRef` (`new AutoRearmGate()`), `gateState` (`RearmState`), and `lockRequired` state** to `ScannerView`. Reset them in `resetScan()` and when mode/camera resets.
- [ ] **Step 2: Call `reportPresence(Boolean(found.corners), nowMs)` every tick.** When `justRearmed` is true, reset `trackerRef`, `autoStageRef`, `f2lAccRef`, `f2lLockedSlotRef`, `f2lLockedRef`, set `lockProgress(0)`, set `gateState("rearmed")`, and set `statusNote("Ready for next cube — hold up any case to scan")` **without** clearing `lockedScan`.
- [ ] **Step 3: Wire locked vs ready/rearmed paths across `AUTO`, `PLL`, `OLL`, and `F2L`:**
  - `AUTO`: When ready/rearmed or `canAdvanceAutoStage(...)` is true, use 3-frame `trackerRef` (sets `lockRequired(3)`); on lock call `rearmGateRef.markLocked(key, nowMs)` (or `reset()` on `SOLVED`). When locked on same/earlier stage, feed `pushInFrameOverride` (`lockRequired(6)`); on lock update `autoStageRef`, `lockedScan`, and `markLocked`.
  - `PLL` & `OLL`: When ready/rearmed, use 3-frame `trackerRef` (no `markLocked` duplicate block on `trackerRef` since `AutoRearmGate` manages lock + re-arm). When locked in frame, feed `pushInFrameOverride` (`lockRequired(6)`).
  - `F2L`: When ready/rearmed, run existing `CubeAccumulator` + 3-frame `trackerRef`; on lock set `f2lLockedRef = true` and `rearmGateRef.markLocked(...)`. When locked in frame, inspect single-glance `previewObs`: if `recognizeScannedF2L` returns `"matched"`, feed `pushInFrameOverride` to switch directly to the new F2L case; if it returns `"solved"` on the locked slot, feed `"f2l-slot-solved"` to `pushInFrameOverride` to re-arm F2L for the next slot.
- [ ] **Step 4: Update `DetectedCubeOverlaySvg` props** to `locked={gateState === "locked" && lockProgress === 0}` and `lockRequired={lockRequired}`.
- [ ] **Step 5: Run full verification** (`npm run typecheck`, `npm run lint`, `npm test`, and Playwright E2E) and commit on `feat/scanner-auto-rearm`.
