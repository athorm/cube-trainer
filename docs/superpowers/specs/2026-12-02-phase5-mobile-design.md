# CubeLens — Phase 5 Design Specification: Mobile Layout, Touch Timer & Phone Camera UX

- **Date:** 2026-12-02
- **Base Branch:** `main` (`f80b3a0`)
- **Scope:** Mobile-first responsive shell (`< 768px`), touch-hold timer on `/` and `/trainer`, phone Front/Rear camera switching in `useWebcam`, and zero-overflow responsive layout across all 6 routes.

## Approaches Considered
- **Bottom tab bar on `< md` + desktop collapsible sidebar on `md+` (Selected):** Gives 1-tap switching across CubeLens's 6 routes with safe-area padding while keeping desktop untouched.
- **Slide-out hamburger drawer (Not selected):** Adds an extra tap every time a cuber jumps between Timer, Scanner, and Library.

## Key Contracts
1. **`useTimerMachine` (`src/hooks/useTimerMachine.ts`):** Expose `pressDown()`, `pressUp()`, and `cancelHold()` sharing the exact WCA hold-delay, 15s inspection, and 300ms stop-lockout state machine with keyboard Spacebar.
2. **`useWebcam` (`src/hooks/useWebcam.ts`):** Support `facingMode: "user" | "environment"` (default `"environment"` on coarse-pointer touch devices, `"user"` on desktop), `toggleFacingMode()`, and graceful fallback to `{ video: true }` if a facingMode constraint fails.
3. **`AppShell` (`src/components/layout/AppShell.tsx`):** Desktop sidebar (`hidden md:block`); mobile fixed bottom tab bar (`md:hidden`) with safe-area padding (`viewportFit: "cover"` in `layout.tsx`).
4. **Responsive polish:** `p-4 md:p-8`, zero horizontal overflow at `390×844` across all 6 routes, and 1-tap `Switch camera` button on Scanner, Verify Modal, and Live Guide.

## Verification
- Vitest unit tests for touch-hold timer states + webcam `facingMode` toggle/fallback.
- Playwright mobile viewport (`390×844`) E2E test checking bottom nav, touch-hold solve recording, zero horizontal overflow across all 6 pages, and zero console errors.
