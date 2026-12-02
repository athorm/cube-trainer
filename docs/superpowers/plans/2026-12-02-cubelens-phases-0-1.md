# CubeLens (Phases 0–1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build CubeLens Phases 0–1 — a desktop-first dark-mode 3×3 Rubik's cube web app with a WCA timer, mathematically verified CFOP algorithm database & fingerprint engine, pure-SVG + 3D Alg Library, Case Trainer, Stats, and Settings persisted locally via Dexie.

**Architecture:** Next.js App Router (React 19, TypeScript, Tailwind CSS v4) with a pure TypeScript 54-facelet 3×3 cube engine and deterministic OLL/PLL fingerprint tables under `src/lib/cube/` (zero DOM imports, 100% Vitest-testable). Browser-only `cubing.js` (`<twisty-player>`, `randomScrambleForEvent`) is strictly isolated behind `"use client"` dynamic imports (`ssr: false`), while Dexie (IndexedDB) persists solves/sessions/alg preferences and Zustand (`persist`) stores UI settings.

**Tech Stack:** Next.js 15+ (App Router), React 19, TypeScript 5, Tailwind CSS v4, selective source-copied Shipbits UI components, `cubing` (`cubing/twisty`, `cubing/scramble`), Dexie 4 + `dexie-react-hooks`, Zustand 5, Lucide icons, Vitest + `fake-indexeddb`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-cubelens-design.md`

## Global Constraints

- Desktop-first dark mode (`#09090b` canvas, `#111114` cards, hairline `white/10` borders); Timer stage stays quiet and high-contrast with zero distracting chrome.
- Brand name centralized in `src/lib/config.ts` (`APP_NAME = "CubeLens"`).
- Sidebar contains only working Phases 0–1 routes: `/`, `/trainer`, `/library`, `/stats`, `/settings` (no placeholder `/scanner`).
- All `cubing.js` UI/scramble imports live strictly inside `"use client"` modules loaded with `ssr: false`; zero SSR crashes or hydration mismatches.
- Orientation: Timer scrambles & preview use WCA standard (White U, Green F); Alg Library & Trainer 3D views use CFOP standard (Yellow U, White D via `z2`).
- Alg Library grid cards render pure SVG diagrams (zero WebGL contexts on the grid); at most one live `<twisty-player>` mounts at a time inside the active detail drawer/modal or Trainer reveal panel.
- UUID v4 primary keys and ISO-8601 `createdAt`/`updatedAt` timestamps on all Dexie records for Phase 4 Supabase compatibility.
- No premature Phase 2–6 boilerplate (no camera code, no Supabase client, no auth stubs).
- Atomic conventional commits after each passing task; never commit `.next/`, `node_modules/`, or `.env*`.

## Review Focus

1. **Spacebar/keyboard misfires:** Pressing Space while focused inside an input/textarea/select or button, or releasing the stop key immediately after stopping a solve, must not arm or start the timer. *(Pinned in Tasks 6 & 10.)*
2. **Invalid custom algorithm notation:** Entering invalid moves (e.g. `"R Q X2"`) in custom alg input must be rejected cleanly without crashing the SVG diagram, `<twisty-player>`, or Trainer setup generator. *(Pinned in Tasks 2, 5 & 8.)*
3. **Destructive storage edge cases:** Deleting the sole remaining session must be refused; importing malformed JSON backup must fail cleanly without wiping existing IndexedDB data. *(Pinned in Task 5.)*
4. **WebGL context exhaustion on Alg Library:** Rendering 57 OLL cards must mount zero `<twisty-player>` elements until a single case detail drawer is opened. *(Pinned in Tasks 8 & 10.)*
5. **WCA penalty & inspection edge cases:** Toggling `+2` on/off must preserve raw `timeMs` (`+2000ms` applied at read time), 1 DNF drops as worst in `ao5`/`ao12` while 2+ DNFs yield `DNF`, and inspection > 15s / > 17s auto-applies `+2` / `DNF`. *(Pinned in Tasks 4 & 6.)*

---

## File Structure

```text
.gitignore
package.json
tsconfig.json
next.config.ts
postcss.config.mjs
vitest.config.ts
playwright.config.ts
src/
  types/
    cube.ts                      # Shared domain interfaces (Solve, Session, AlgCase, UserAlgPref, AppSettings, CubeState54)
  lib/
    config.ts                    # APP_NAME and static app constants
    stats.ts                     # WCA effective time, formatting, mo3, ao5, ao12, ao100, rolling series
    cube/
      engine.ts                  # Pure 54-facelet 3x3 state engine, WCA move parser, invert, state predicates
      fingerprints.ts            # Deterministic OLL, EOLL, 4-side PLL, 2-side PLL fingerprints & lookup tables
      scramble.ts                # Client-only WCA 3x3 scramble generator (cubing/scramble + fallback)
    db/
      index.ts                   # Dexie CubeLensDB, session/solve/algPref helpers, JSON export/import
  store/
    settings.ts                  # Zustand persisted AppSettings store
  data/
    algs/
      oll.ts                     # 57 Full OLL + 3 2-Look EOLL cases (10 marked twoLook)
      pll.ts                     # 21 Full PLL cases (6 marked twoLook)
      f2l.ts                     # 41 Full F2L cases
      index.ts                   # Combined catalog & lookup helpers
  hooks/
    useTimerMachine.ts           # Pure timer reducer + React keyboard/inspection timer hook
  components/
    ui/                          # Minimal Shipbits-inspired dark primitives (Card, Button, Badge, SegmentedControl, Modal)
    layout/
      AppShell.tsx               # Fixed 220px left sidebar + main workspace
    cube/
      TwistyPlayer.tsx           # Client-only dynamic wrapper for cubing/twisty <twisty-player>
      CaseDiagramSvg.tsx         # Pure-SVG OLL/PLL/F2L diagrams derived from engine.ts state
    timer/
      TimerView.tsx              # Timer stage, scramble bar, session switcher, last-solve actions, preview & solve list
    library/
      LibraryView.tsx            # Filter bar, SVG case grid, CaseDetailDrawer with single <twisty-player>
    trainer/
      TrainerView.tsx            # Pool selector, setup scramble, isolated drill timer, reveal & status controls
    stats/
      StatsView.tsx              # KPI strip, pure-SVG rolling trend chart, searchable solve table
    settings/
      SettingsView.tsx           # Look mode, timer options, preview mode, JSON backup/restore/reset
  app/
    layout.tsx                   # Root dark layout + Geist/JetBrains fonts + AppShell
    globals.css                  # Tailwind v4 imports + dark theme tokens
    page.tsx                     # Timer home (/)
    library/page.tsx             # Alg Library (/library)
    trainer/page.tsx             # Case Trainer (/trainer)
    stats/page.tsx               # Stats (/stats)
    settings/page.tsx            # Settings (/settings)
tests/
  cube/
    engine.test.ts
    fingerprints.test.ts
    algs.test.ts
  stats.test.ts
  db.test.ts
  timerMachine.test.ts
  caseDiagram.test.tsx
e2e/
  smoke.spec.ts
```

---

### Task 1: Project Scaffold, Tooling & Dark App Shell

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`
- Create: `src/lib/config.ts`, `src/types/cube.ts`
- Create: `src/app/globals.css`, `src/app/layout.tsx`, `src/components/layout/AppShell.tsx`
- Create: `src/components/ui/primitives.tsx`
- Create: `src/app/page.tsx`, `src/app/library/page.tsx`, `src/app/trainer/page.tsx`, `src/app/stats/page.tsx`, `src/app/settings/page.tsx`
- Test: `tests/config.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `APP_NAME: string` from `src/lib/config.ts`
  - `Penalty`, `Session`, `Solve`, `AlgSet`, `LearnedStatus`, `AlgCase`, `UserAlgPref`, `AppSettings`, `FaceColor` (`"U" | "R" | "F" | "D" | "L" | "B"`), `CubeState54` (length-54 readonly array of `FaceColor`) from `src/types/cube.ts`
  - Dark UI primitives (`SurfaceCard`, `ActionButton`, `StatusBadge`, `SegmentedControl`) from `src/components/ui/primitives.tsx`
  - `AppShell` navigation layout with links to `/`, `/trainer`, `/library`, `/stats`, `/settings`

- [ ] **Step 1: Initialize `package.json`, configs, and `.gitignore`**

Create `.gitignore` (excluding `node_modules/`, `.next/`, `out/`, `playwright-report/`, `test-results/`, `.env*`), `package.json` with Next.js 15+, React 19, Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/postcss`), `cubing`, `dexie`, `dexie-react-hooks`, `zustand`, `lucide-react`, and devDependencies (`typescript`, `@types/react`, `@types/node`, `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `fake-indexeddb`, `@playwright/test`, `eslint`, `eslint-config-next`). Add scripts: `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `test:e2e` (`playwright test`). Install dependencies (`npm install`).

- [ ] **Step 2: Write the failing smoke test `tests/config.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { APP_NAME, NAV_ROUTES } from "@/lib/config";

describe("app config", () => {
  it("centralizes brand name and working Phase 1 routes without scanner", () => {
    expect(APP_NAME).toBe("CubeLens");
    expect(NAV_ROUTES.map((r) => r.href)).toEqual([
      "/",
      "/trainer",
      "/library",
      "/stats",
      "/settings",
    ]);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/config.test.ts`
Expected: FAIL because `@/lib/config` does not exist yet.

- [ ] **Step 4: Implement `src/lib/config.ts`, `src/types/cube.ts`, dark theme, Shipbits-inspired primitives, `AppShell`, and route stubs**

Create `src/lib/config.ts` (`APP_NAME`, `NAV_ROUTES`), `src/types/cube.ts` (all exact interfaces from Spec §8.1 plus `FaceColor` and `CubeState54`), `src/app/globals.css` (Tailwind v4 `@import "tailwindcss";` + dark zinc/slate palette `#09090b` / `#111114` + `tabular-nums` helper), `src/components/ui/primitives.tsx` (tactile Shipbits-style dark surfaces, hairline borders, mono badges, segmented control), `src/components/layout/AppShell.tsx` (fixed 220px left sidebar with active route highlight), `src/app/layout.tsx` (dark HTML class, sans + mono Google/next fonts), and clean stub pages for `/`, `/trainer`, `/library`, `/stats`, `/settings`.

- [ ] **Step 5: Verify test, typecheck, and build pass**

Run: `npx vitest run tests/config.test.ts && npm run typecheck && npm run build`
Expected: PASS (1 test file green, 0 TS errors, clean production build).

- [ ] **Step 6: Commit**

```bash
git add .gitignore package.json package-lock.json tsconfig.json next.config.ts postcss.config.mjs vitest.config.ts src tests/config.test.ts
git commit -m "chore: scaffold Next.js app shell, dark theme, and shared types"
```

---

### Task 2: 3×3 Cube State Engine & WCA Move Parser

**Files:**
- Create: `src/lib/cube/engine.ts`
- Test: `tests/cube/engine.test.ts`

**Interfaces:**
- Consumes: `FaceColor`, `CubeState54` from `@/types/cube`
- Produces from `@/lib/cube/engine`:
  - `SOLVED_STATE: CubeState54` (URFDLB order: `U=0..8, R=9..17, F=18..26, D=27..35, L=36..44, B=45..53`)
  - `MoveToken`: `{ base: string; amount: 1 | 2 | 3 }`
  - `parseMoves(alg: string): MoveToken[]` (throws descriptive `Error` on invalid token; ignores empty whitespace and grouping parentheses `(` `)`)
  - `isValidAlg(alg: string): boolean`
  - `formatMoves(tokens: MoveToken[]): string`
  - `invertMoves(alg: string): string`
  - `applyMove(state: CubeState54, token: MoveToken): CubeState54`
  - `applyMoves(state: CubeState54, alg: string): CubeState54`
  - `getStateFromMoves(alg: string): CubeState54`
  - `isOLLSolved(state: CubeState54): boolean` (all 9 U stickers match U center, AND D face + first two layers of R/F/L/B match their respective centers)
  - `isPLLSolvedUpToAUF(state: CubeState54): boolean` (there exists `k in 0..3` such that applying `U^k` makes every face uniform with its center)
  - `isF2LSolved(state: CubeState54): boolean` (D face + bottom two rows of F/R/B/L match their respective centers)

- [ ] **Step 1: Write the failing test `tests/cube/engine.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  SOLVED_STATE,
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isF2LSolved,
  isOLLSolved,
  isPLLSolvedUpToAUF,
  isValidAlg,
  parseMoves,
} from "@/lib/cube/engine";

describe("3x3 cube state engine", () => {
  it("satisfies fundamental group identities and preserves 9 stickers per color", () => {
    expect(getStateFromMoves("R R R R")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'")).toEqual(SOLVED_STATE);
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    expect(getStateFromMoves(`${tPerm} ${tPerm}`)).toEqual(SOLVED_STATE);
    const scrambled = getStateFromMoves("R U2 D' B' L2 F R' U D2 B L'");
    for (const face of ["U", "R", "F", "D", "L", "B"] as const) {
      expect(scrambled.filter((c) => c === face)).toHaveLength(9);
    }
  });

  it("supports wide moves, slice moves, and cube rotations consistently", () => {
    expect(getStateFromMoves("r L' x'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("Rw L' x'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("M R' L x")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("E U' D y")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("S F' B z'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("u D' y'")).toEqual(SOLVED_STATE);
    expect(getStateFromMoves("f B' z'")).toEqual(SOLVED_STATE);
  });

  it("inverts algorithms so alg + invert(alg) returns solved", () => {
    const alg = "r U R' U' M U R U' R'";
    const inv = invertMoves(alg);
    expect(getStateFromMoves(`${alg} ${inv}`)).toEqual(SOLVED_STATE);
    expect(getStateFromMoves(`${inv} ${alg}`)).toEqual(SOLVED_STATE);
  });

  it("rejects invalid move notation cleanly (Review Focus #2)", () => {
    expect(isValidAlg("R U R' U'")).toBe(true);
    expect(isValidAlg("(R U R' U') R' F R F'")).toBe(true);
    expect(isValidAlg("R Q X2")).toBe(false);
    expect(() => parseMoves("R Q X2")).toThrow(/invalid move/i);
  });

  it("evaluates OLL, PLL (up to AUF), and F2L solved predicates accurately", () => {
    const sune = "R U R' U R U2 R'";
    const suneSetup = getStateFromMoves(invertMoves(sune));
    expect(isOLLSolved(suneSetup)).toBe(false);
    expect(isF2LSolved(suneSetup)).toBe(true);
    expect(isOLLSolved(applyMoves(suneSetup, sune))).toBe(true);

    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    expect(isPLLSolvedUpToAUF(getStateFromMoves("U"))).toBe(true);
    expect(isPLLSolvedUpToAUF(getStateFromMoves(tPerm))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cube/engine.test.ts`
Expected: FAIL (module `@/lib/cube/engine` not found).

- [ ] **Step 3: Implement `src/lib/cube/engine.ts`**

Implement the 6 basic face quarter-turn permutations (`U, R, F, D, L, B`) and 3 whole-cube rotations (`x, y, z`) as explicit verified 54-index cycles in standard URFDLB layout (each face read top-left to bottom-right when looking straight at that face; U has B at top and F at bottom; D has F at top and B at bottom). Derive slice moves (`M = R L' x'`, `E = U D' y'`, `S = F' B z`) and wide moves (`r/Rw = L x`, `l/Lw = R x'`, `u/Uw = D y`, `d/Dw = U y'`, `f/Fw = B z`, `b/Bw = F z'`) from those primitives so orientation consistency is guaranteed by construction. Implement `parseMoves`, `isValidAlg`, `formatMoves`, `invertMoves`, `applyMove`, `applyMoves`, `getStateFromMoves`, `isOLLSolved`, `isPLLSolvedUpToAUF`, `isF2LSolved`. Note: `isOLLSolved`/`isF2LSolved` compare stickers against their respective center stickers (`state[4], state[13], state[22], state[31], state[40], state[49]`) so algorithms containing cube rotations (`y`, `x`) still evaluate accurately.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cube/engine.test.ts`
Expected: PASS (all 5 test cases green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/cube/engine.ts tests/cube/engine.test.ts
git commit -m "feat: add pure 54-facelet 3x3 cube state engine and WCA move parser"
```

---

### Task 3: CFOP Algorithm Database (Full + 2-Look) & Deterministic Fingerprint Engine

**Files:**
- Create: `src/data/algs/oll.ts`, `src/data/algs/pll.ts`, `src/data/algs/f2l.ts`, `src/data/algs/index.ts`
- Create: `src/lib/cube/fingerprints.ts`
- Test: `tests/cube/algs.test.ts`, `tests/cube/fingerprints.test.ts`

**Interfaces:**
- Consumes: `AlgCase`, `AlgSet`, `CubeState54` from `@/types/cube`; `applyMoves`, `getStateFromMoves`, `invertMoves`, `isF2LSolved`, `isOLLSolved`, `isPLLSolvedUpToAUF` from `@/lib/cube/engine`
- Produces:
  - `OLL_CASES: AlgCase[]` (57 Full OLL `oll-01`..`oll-57` where `oll-21`..`oll-27` have `twoLook: true`, plus 3 EOLL cases `oll-eoll-dot`, `oll-eoll-line`, `oll-eoll-l` with `twoLook: true` and `group: "2-Look EOLL"`)
  - `PLL_CASES: AlgCase[]` (21 Full PLL cases, 6 marked `twoLook: true`: `pll-t`, `pll-y`, `pll-ua`, `pll-ub`, `pll-h`, `pll-z`)
  - `F2L_CASES: AlgCase[]` (41 Full F2L cases `f2l-01`..`f2l-41`)
  - `ALL_ALG_CASES: AlgCase[]`, `getAlgCasesBySet(set: AlgSet, lookMode?: "full" | "2look"): AlgCase[]`, `getAlgCaseById(id: string): AlgCase | undefined` from `@/data/algs`
  - `getOLLFingerprint(state: CubeState54): string` (21-char `'0'/'1'` string: 9 U stickers + 12 U-layer side stickers `F0..2, R0..2, B0..2, L0..2`)
  - `getEOLLFingerprint(state: CubeState54): string` (4-char `'0'/'1'` string for U edges `U1, U3, U5, U7`)
  - `getPLLFingerprint(state: CubeState54): string` (12-char `'0'..'3'` cyclic-relative side sticker pattern invariant to color rotation)
  - `getPLL2SideFingerprint(state: CubeState54): string` (6-char `'0'..'3'` cyclic-relative pattern on `F0..2, R0..2`)
  - `recognizeOLL(state: CubeState54): { caseId: string; auf: 0 | 1 | 2 | 3 } | null`
  - `recognizePLL(state: CubeState54): { caseId: string; auf: 0 | 1 | 2 | 3 } | null`
  - `recognizePLL2Side(state: CubeState54): { caseId: string; auf: 0 | 1 | 2 | 3 } | null`

- [ ] **Step 1: Write the failing tests `tests/cube/algs.test.ts` and `tests/cube/fingerprints.test.ts`**

`tests/cube/algs.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { getAlgCasesBySet, OLL_CASES, PLL_CASES, F2L_CASES } from "@/data/algs";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isF2LSolved,
  isOLLSolved,
  isPLLSolvedUpToAUF,
} from "@/lib/cube/engine";
import { getEOLLFingerprint } from "@/lib/cube/fingerprints";

describe("CFOP algorithm database integrity", () => {
  it("contains exact Full and 2-Look counts", () => {
    expect(getAlgCasesBySet("OLL", "full")).toHaveLength(57);
    expect(getAlgCasesBySet("OLL", "2look")).toHaveLength(10);
    expect(getAlgCasesBySet("PLL", "full")).toHaveLength(21);
    expect(getAlgCasesBySet("PLL", "2look")).toHaveLength(6);
    expect(getAlgCasesBySet("F2L", "full")).toHaveLength(41);
    expect(OLL_CASES.length).toBe(60); // 57 full + 3 EOLL
    expect(PLL_CASES.length).toBe(21);
    expect(F2L_CASES.length).toBe(41);
  });

  it("verifies every Full OLL alg orients U and preserves F2L, and every EOLL alg orients all 4 U edges", () => {
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      expect(isF2LSolved(setup), `${c.id} setup broke F2L`).toBe(true);
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(isOLLSolved(after), `${c.id} alg "${alg}" did not solve OLL`).toBe(true);
      }
    }
    for (const c of OLL_CASES.filter((x) => x.group === "2-Look EOLL")) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(getEOLLFingerprint(after), `${c.id} alg "${alg}" did not orient U edges`).toBe("1111");
      }
    }
  });

  it("verifies every PLL alg solves its case up to AUF", () => {
    for (const c of PLL_CASES) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      expect(isOLLSolved(setup), `${c.id} setup broke OLL`).toBe(true);
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(isPLLSolvedUpToAUF(after), `${c.id} alg "${alg}" did not solve PLL`).toBe(true);
      }
    }
  });

  it("verifies every F2L alg solves all 4 F2L slots + cross from its setup", () => {
    for (const c of F2L_CASES) {
      const setup = getStateFromMoves(invertMoves(c.algs[0]));
      for (const alg of c.algs) {
        const after = applyMoves(setup, alg);
        expect(isF2LSolved(after), `${c.id} alg "${alg}" did not solve F2L`).toBe(true);
      }
    }
  });
});
```

`tests/cube/fingerprints.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { getAlgCasesBySet, PLL_CASES } from "@/data/algs";
import { applyMoves, getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import {
  recognizeOLL,
  recognizePLL,
  recognizePLL2Side,
} from "@/lib/cube/fingerprints";

const AUF_MOVES = ["", "U", "U2", "U'"] as const;

describe("deterministic case fingerprints", () => {
  it("uniquely recognizes all 57 Full OLL cases across all 4 AUFs", () => {
    for (const c of getAlgCasesBySet("OLL", "full")) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (let auf = 0; auf < 4; auf++) {
        const state = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
        const match = recognizeOLL(state);
        expect(match?.caseId, `${c.id} at AUF ${auf}`).toBe(c.id);
      }
    }
  });

  it("uniquely recognizes all 21 PLL cases (4-side and 2-side) across all 4 AUFs", () => {
    for (const c of PLL_CASES) {
      const baseSetup = getStateFromMoves(invertMoves(c.algs[0]));
      for (let auf = 0; auf < 4; auf++) {
        const state = AUF_MOVES[auf] ? applyMoves(baseSetup, AUF_MOVES[auf]) : baseSetup;
        expect(recognizePLL(state)?.caseId, `4-side ${c.id} AUF ${auf}`).toBe(c.id);
        expect(recognizePLL2Side(state)?.caseId, `2-side ${c.id} AUF ${auf}`).toBe(c.id);
      }
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/cube/algs.test.ts tests/cube/fingerprints.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/data/algs/{oll,pll,f2l,index}.ts` and `src/lib/cube/fingerprints.ts`**

Populate standard SpeedCubeDB / WCA-standard algorithms for all 57 Full OLL + 3 2-Look EOLL, 21 Full PLL (with 6 marked `twoLook: true`), and 41 Full F2L cases (1–2 popular algs per case, index 0 = primary standard alg). Ensure `getAlgCasesBySet("OLL", "full")` returns the 57 Full OLLs (excluding the 3 synthetic EOLL-only entries) and `getAlgCasesBySet("OLL", "2look")` returns the 10 2-Look cases (3 EOLL + 7 OCLL `oll-21`..`oll-27`). Note: For `algs[1..]` of any case, make sure secondary algs solve the exact same case orientation (or include pre-AUF if standard), so the mathematical test proves every listed alg matches its case!
Implement `src/lib/cube/fingerprints.ts` by computing fingerprints dynamically from `getStateFromMoves(invertMoves(c.algs[0]))` across `["", "U", "U2", "U'"]` and caching the resulting `Map<string, { caseId: string; auf: 0|1|2|3 }>`. For `getPLLFingerprint` and `getPLL2SideFingerprint`, map the 4 side face colors (`F, R, B, L` via centers `[22, 13, 49, 40]`) to cyclic indices `0, 1, 2, 3`, then subtract the first sticker's cyclic index mod 4 from all stickers so the fingerprint is invariant to cube y-rotation and color scheme while preserving adjacent vs opposite relationships (critical for 2-side PLL uniqueness!).

- [ ] **Step 4: Run tests to verify every single case and fingerprint passes**

Run: `npx vitest run tests/cube/algs.test.ts tests/cube/fingerprints.test.ts`
Expected: PASS — all 57 OLL, 21 PLL, 41 F2L cases verified mathematically and all 57×4 OLL + 21×4 (4-side & 2-side) PLL fingerprints uniquely recognized.

- [ ] **Step 5: Commit**

```bash
git add src/data/algs src/lib/cube/fingerprints.ts tests/cube/algs.test.ts tests/cube/fingerprints.test.ts
git commit -m "feat: add verified CFOP alg catalog and deterministic OLL/PLL fingerprints"
```

---

### Task 4: WCA Statistics Math & Formatting

**Files:**
- Create: `src/lib/stats.ts`
- Test: `tests/stats.test.ts`

**Interfaces:**
- Consumes: `Solve` from `@/types/cube`
- Produces from `@/lib/stats`:
  - `effectiveTimeMs(solve: Pick<Solve, "timeMs" | "penalty">): number | null` (`null` for `DNF`, `timeMs + 2000` for `+2`, `timeMs` for `none`)
  - `formatTimeMs(ms: number | null, options?: { penalty?: Penalty }): string` (`12.34`, `1:02.34`, `14.34+` when penalty `"+2"`, `DNF` when `DNF`, `—` when `null`)
  - `computeMo3(solves: Solve[]): number | "DNF" | null`
  - `computeTrimmedAverage(solves: Solve[], windowSize: number): number | "DNF" | null` (WCA 5% trim rounded up: `trim = Math.ceil(windowSize * 0.05)`)
  - `computeSessionStats(solves: Solve[]): SessionStats` (`count`, `bestSingle`, `currentSingle`, `currentMo3`, `bestMo3`, `currentAo5`, `bestAo5`, `currentAo12`, `bestAo12`, `currentAo100`, `bestAo100`, `mean`)
  - `computeRollingSeries(solves: Solve[]): Array<{ index: number; timeMs: number | null; ao5: number | null; ao12: number | null }>`

- [ ] **Step 1: Write the failing test `tests/stats.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import type { Solve } from "@/types/cube";
import {
  computeMo3,
  computeSessionStats,
  computeTrimmedAverage,
  effectiveTimeMs,
  formatTimeMs,
} from "@/lib/stats";

const mkSolve = (timeMs: number, penalty: Solve["penalty"] = "none", i = 0): Solve => ({
  id: `s-${i}`,
  sessionId: "sess-1",
  timeMs,
  penalty,
  scramble: "R U R' U'",
  createdAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
});

describe("WCA statistics and formatting (Review Focus #5)", () => {
  it("formats centiseconds, minutes, +2, DNF, and null cleanly", () => {
    expect(formatTimeMs(0)).toBe("0.00");
    expect(formatTimeMs(12345)).toBe("12.34");
    expect(formatTimeMs(62340)).toBe("1:02.34");
    expect(formatTimeMs(14340, { penalty: "+2" })).toBe("14.34+");
    expect(formatTimeMs(null)).toBe("—");
  });

  it("applies +2 without mutating raw timeMs", () => {
    const s = mkSolve(10000, "+2");
    expect(effectiveTimeMs(s)).toBe(12000);
    expect(s.timeMs).toBe(10000);
    expect(effectiveTimeMs(mkSolve(10000, "DNF"))).toBeNull();
  });

  it("computes ao5 with 1 best / 1 worst trimmed and WCA DNF rules", () => {
    const solves = [10000, 12000, 11000, 15000, 9000].map((t, i) => mkSolve(t, "none", i));
    expect(computeTrimmedAverage(solves, 5)).toBe(11000);

    const oneDnf = [mkSolve(10000), mkSolve(12000), mkSolve(11000), mkSolve(9000), mkSolve(8000, "DNF")];
    expect(computeTrimmedAverage(oneDnf, 5)).toBe(11000);

    const twoDnf = [mkSolve(10000), mkSolve(12000), mkSolve(11000), mkSolve(9000, "DNF"), mkSolve(8000, "DNF")];
    expect(computeTrimmedAverage(twoDnf, 5)).toBe("DNF");
    expect(computeTrimmedAverage(solves.slice(0, 4), 5)).toBeNull();
  });

  it("computes mo3 and ao100 (5% trim = drop 5 best & 5 worst)", () => {
    expect(computeMo3([mkSolve(10000), mkSolve(11000), mkSolve(12000)])).toBe(11000);
    expect(computeMo3([mkSolve(10000), mkSolve(11000, "DNF"), mkSolve(12000)])).toBe("DNF");

    const hundred = Array.from({ length: 100 }, (_, i) => mkSolve(i < 5 ? 5000 : i >= 95 ? 25000 : 12000, "none", i));
    expect(computeTrimmedAverage(hundred, 100)).toBe(12000);

    const stats = computeSessionStats(hundred);
    expect(stats.count).toBe(100);
    expect(stats.bestSingle).toBe(5000);
    expect(stats.currentAo100).toBe(12000);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/stats.test.ts`
Expected: FAIL (`@/lib/stats` not found).

- [ ] **Step 3: Implement `src/lib/stats.ts`**

Implement pure WCA time formatting (truncate to centiseconds matching WCA regulation 9f2: `Math.floor(ms / 10)`), trimmed average with `trim = Math.ceil(windowSize * 0.05)` (sorting valid times ascending with DNFs at `Infinity`; if `dnfCount > trim` return `"DNF"`), `computeMo3`, `computeSessionStats`, and `computeRollingSeries`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/stats.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stats.ts tests/stats.test.ts
git commit -m "feat: add WCA statistics calculations and time formatting"
```

---

### Task 5: Local Persistence (Dexie DB, Backup JSON & Zustand Settings Store)

**Files:**
- Create: `src/lib/db/index.ts`, `src/store/settings.ts`
- Test: `tests/db.test.ts`

**Interfaces:**
- Consumes: `AppSettings`, `LearnedStatus`, `Penalty`, `Session`, `Solve`, `UserAlgPref` from `@/types/cube`; `isValidAlg` from `@/lib/cube/engine`
- Produces:
  - From `@/lib/db`: `db` (`CubeLensDB`), `ensureDefaultSession(): Promise<Session>`, `createSession(name: string): Promise<Session>`, `renameSession(id: string, name: string): Promise<void>`, `deleteSession(id: string): Promise<void>` (throws if ≤ 1 session remains; cascades solves), `addSolve(input: Omit<Solve, "id" | "createdAt">): Promise<Solve>`, `updateSolvePenalty(id: string, penalty: Penalty): Promise<void>`, `deleteSolve(id: string): Promise<void>`, `upsertAlgPref(pref: Omit<UserAlgPref, "updatedAt">): Promise<UserAlgPref>` (validates `customAlg` with `isValidAlg` if non-empty), `exportBackupJson(): Promise<string>`, `importBackupJson(raw: string): Promise<{ sessions: number; solves: number; algPrefs: number }>`, `clearAllData(): Promise<void>`
  - From `@/store/settings`: `useSettingsStore` (Zustand persisted `AppSettings` + setters `setLookMode`, `setInspectionEnabled`, `setTimerHoldMs`, `setScramblePreviewMode`, `setActiveSessionId`)

- [ ] **Step 1: Write the failing test `tests/db.test.ts`**

```ts
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addSolve,
  clearAllData,
  createSession,
  db,
  deleteSession,
  ensureDefaultSession,
  exportBackupJson,
  importBackupJson,
  updateSolvePenalty,
  upsertAlgPref,
} from "@/lib/db";

describe("Dexie local persistence (Review Focus #2, #3)", () => {
  beforeEach(async () => {
    await clearAllData();
  });

  it("creates a default session, saves solves with UUID/ISO timestamps, and refuses deleting the last session", async () => {
    const def = await ensureDefaultSession();
    expect(def.id).toMatch(/^[0-9a-f-]{36}$/i);
    await expect(deleteSession(def.id)).rejects.toThrow(/last session/i);

    const s2 = await createSession("OH");
    const solve = await addSolve({
      sessionId: s2.id,
      timeMs: 11234,
      penalty: "none",
      scramble: "R U R' U'",
    });
    await updateSolvePenalty(solve.id, "+2");
    const updated = await db.solves.get(solve.id);
    expect(updated?.penalty).toBe("+2");
    expect(updated?.timeMs).toBe(11234);

    await deleteSession(s2.id);
    expect(await db.solves.where("sessionId").equals(s2.id).count()).toBe(0);
  });

  it("rejects invalid customAlg notation on upsertAlgPref", async () => {
    await expect(
      upsertAlgPref({
        caseId: "pll-t",
        preferredAlgIndex: 0,
        customAlg: "R Q Z9",
        learned: "learning",
      })
    ).rejects.toThrow(/invalid/i);
  });

  it("roundtrips JSON backup export/import and aborts safely on corrupt JSON", async () => {
    const def = await ensureDefaultSession();
    await addSolve({ sessionId: def.id, timeMs: 9500, penalty: "none", scramble: "U2 R2" });
    const json = await exportBackupJson();

    await expect(importBackupJson("{not valid json")).rejects.toThrow();
    expect(await db.solves.count()).toBe(1); // Existing data untouched

    await clearAllData();
    const summary = await importBackupJson(json);
    expect(summary.solves).toBe(1);
    expect(await db.solves.count()).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/db.test.ts`
Expected: FAIL (`@/lib/db` not found).

- [ ] **Step 3: Implement `src/lib/db/index.ts` and `src/store/settings.ts`**

Define `CubeLensDB extends Dexie` with schema `sessions: "id, createdAt"`, `solves: "id, sessionId, createdAt"`, `algPrefs: "caseId, learned, updatedAt"`. Run `importBackupJson` inside a single `db.transaction("rw", ...)` AFTER fully parsing and validating the JSON payload structure so malformed input never touches existing records. Implement `src/store/settings.ts` with Zustand `persist` (`name: "cubelens-settings"`, defaults: `lookMode: "full"`, `inspectionEnabled: false`, `timerHoldMs: 300`, `scramblePreviewMode: "2d"`, `activeSessionId: ""`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/db.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/index.ts src/store/settings.ts tests/db.test.ts
git commit -m "feat: add Dexie IndexedDB persistence, JSON backup, and settings store"
```

---

### Task 6: Timer State Machine Hook & Client-Only `cubing.js` Wrappers

**Files:**
- Create: `src/hooks/useTimerMachine.ts`
- Create: `src/lib/cube/scramble.ts`
- Create: `src/components/cube/TwistyPlayer.tsx`
- Test: `tests/timerMachine.test.ts`

**Interfaces:**
- Consumes: `Penalty` from `@/types/cube`
- Produces:
  - From `@/hooks/useTimerMachine`:
    - `TimerPhase = "idle" | "holding" | "ready" | "inspection" | "inspection_holding" | "inspection_ready" | "running" | "stopped"`
    - `isEditableTarget(target: EventTarget | null): boolean`
    - `computeInspectionPenalty(inspectionElapsedMs: number): Penalty` (`"none"` ≤ 15000, `"+2"` 15001..17000, `"DNF"` > 17000)
    - `useTimerMachine(options: { holdMs: number; inspectionEnabled: boolean; enabled?: boolean; onComplete: (result: { timeMs: number; penalty: Penalty }) => void }): { phase: TimerPhase; elapsedMs: number; inspectionRemainingMs: number; inspectionPenalty: Penalty; cancel: () => void }`
  - From `@/lib/cube/scramble`: `generateScramble333(): Promise<string>` (client-only dynamic import of `cubing/scramble` with a pure WCA-valid 20-move non-canceling fallback if WebWorker is unavailable)
  - From `@/components/cube/TwistyPlayer`: `TwistyPlayer` React component (`alg?: string`, `setupAlg?: string`, `visualization?: "3D" | "2D"`, `controlPanel?: "bottom-row" | "none"`, `cfopYellowTop?: boolean`, `tempoScale?: number`, `className?: string`) using `next/dynamic` (`ssr: false`)

- [ ] **Step 1: Write the failing test `tests/timerMachine.test.ts`**

Test `computeInspectionPenalty` (14999 -> `"none"`, 15000 -> `"none"`, 15001 -> `"+2"`, 17000 -> `"+2"`, 17001 -> `"DNF"`), `isEditableTarget` (returns `true` for `INPUT`, `TEXTAREA`, `SELECT`, `BUTTON`, and `contentEditable`), and `useTimerMachine` via `@testing-library/react` + `vi.useFakeTimers()`:
- Holding Space for < `holdMs` and releasing returns to `idle` without starting.
- Holding Space for ≥ `holdMs` transitions to `ready`; releasing starts `running`; pressing any key stops, fires `onComplete` with accurate `timeMs`, and enforces a 300ms stop lockout before Space can arm again.
- Pressing `Escape` during `running` or `inspection` resets to `idle` without calling `onComplete`.
- With `inspectionEnabled: true`: first Space release enters `inspection`; holding Space ≥ `holdMs` and releasing at 15.5s starts `running`, and stopping records `penalty: "+2"`; exceeding 17s in inspection auto-records `DNF`.
- Key events with `ctrlKey`/`metaKey`/`altKey` or targeting an `<input>` are completely ignored.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/timerMachine.test.ts`
Expected: FAIL (`@/hooks/useTimerMachine` not found).

- [ ] **Step 3: Implement `src/hooks/useTimerMachine.ts`, `src/lib/cube/scramble.ts`, and `src/components/cube/TwistyPlayer.tsx`**

Implement `useTimerMachine` using `performance.now()` + `requestAnimationFrame` for smooth timer display, `300ms` stop lockout (`STOP_LOCKOUT_MS = 300`), `event.repeat` guard on `keydown`, and `isEditableTarget` check (including `button` so pressing Space on a focused UI button clicks the button rather than hijacking the timer).
Implement `TwistyPlayer` as a `"use client"` component loaded via `next/dynamic(() => import("./TwistyPlayerInner"), { ssr: false })` that mounts `<twisty-player>` cleanly inside a `useEffect`, applies `z2` setup anchor when `cfopYellowTop` is true, and cleans up on unmount so WebGL contexts are released immediately.

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `npx vitest run tests/timerMachine.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useTimerMachine.ts src/lib/cube/scramble.ts src/components/cube/TwistyPlayer.tsx src/components/cube/TwistyPlayerInner.tsx tests/timerMachine.test.ts
git commit -m "feat: add WCA timer state machine hook and client-only cubing.js wrappers"
```

---

### Task 7: Timer Home Page (`/`)

**Files:**
- Create: `src/components/timer/TimerView.tsx`, `src/components/timer/SessionBar.tsx`, `src/components/timer/SolveList.tsx`
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `useTimerMachine` (`@/hooks/useTimerMachine`), `generateScramble333` (`@/lib/cube/scramble`), `TwistyPlayer` (`@/components/cube/TwistyPlayer`), `computeSessionStats`, `formatTimeMs`, `effectiveTimeMs` (`@/lib/stats`), Dexie helpers + `useLiveQuery` (`@/lib/db`), `useSettingsStore` (`@/store/settings`)
- Produces: Complete Timer home route `/`

- [ ] **Step 1: Implement `SessionBar.tsx`, `SolveList.tsx`, and `TimerView.tsx`, and wire `src/app/page.tsx`**

Build the Timer workspace per Spec §7.2:
- **Top bar (`SessionBar`):** Session selector dropdown + create/rename/delete actions (guarding last session), large readable monospace scramble display, `New scramble` and `Copy` buttons (blur button on click so Spacebar immediately arms timer afterward).
- **Center stage (`TimerView`):** High-contrast tabular-nums timer digits with phase colors (`idle` off-white, `holding` amber/red, `ready` emerald, `inspection` amber countdown showing seconds / `+2` / `DNF`, `running` pure white with side chrome dimmed to `opacity-20 pointer-events-none`). Last-solve quick strip (`+2`, `DNF`, `Delete`) shown directly below digits when idle and a solve exists.
- **Bottom/right panels:** Live session summary (`Single`, `mo3`, `ao5`, `ao12`, count), toggleable scramble preview (`2D` / `3D` / `Hidden` via `TwistyPlayer` with WCA White-U Green-F orientation), and scrollable recent solves list (`SolveList`) with click-to-inspect scramble modal and delete.
- Auto-bootstrap default session via `ensureDefaultSession()` on mount if `activeSessionId` is empty or missing.

- [ ] **Step 2: Verify typecheck, unit tests, and production build**

Run: `npm run typecheck && npm test && npm run build`
Expected: PASS (0 TS errors, all unit tests pass, Next.js build succeeds with zero SSR errors).

- [ ] **Step 3: Commit**

```bash
git add src/components/timer src/app/page.tsx
git commit -m "feat: build Timer home page with scrambles, sessions, and live WCA stats"
```

---

### Task 8: Pure-SVG Case Diagrams & Alg Library Page (`/library`)

**Files:**
- Create: `src/components/cube/CaseDiagramSvg.tsx`
- Create: `src/components/library/LibraryView.tsx`, `src/components/library/CaseDetailDrawer.tsx`
- Modify: `src/app/library/page.tsx`
- Test: `tests/caseDiagram.test.tsx`

**Interfaces:**
- Consumes: `AlgCase`, `UserAlgPref`, `LearnedStatus` (`@/types/cube`), `getAlgCasesBySet` (`@/data/algs`), `getStateFromMoves`, `invertMoves`, `isValidAlg` (`@/lib/cube/engine`), `upsertAlgPref`, `db` (`@/lib/db`), `useSettingsStore` (`@/store/settings`), `TwistyPlayer` (`@/components/cube/TwistyPlayer`)
- Produces:
  - `CaseDiagramSvg({ algCase, size }: { algCase: AlgCase; size?: number })` — pure SVG (zero WebGL) rendered from `getStateFromMoves(invertMoves(algCase.algs[0]))` with CFOP Yellow-top color palette
  - Complete `/library` route

- [ ] **Step 1: Write the failing test `tests/caseDiagram.test.tsx`**

```tsx
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { CaseDiagramSvg } from "@/components/cube/CaseDiagramSvg";
import { getAlgCaseById } from "@/data/algs";

describe("CaseDiagramSvg (Review Focus #4)", () => {
  it("renders pure SVG without mounting any twisty-player WebGL element for OLL, PLL, and F2L", () => {
    for (const id of ["oll-21", "pll-t", "f2l-01"]) {
      const algCase = getAlgCaseById(id)!;
      const { container } = render(<CaseDiagramSvg algCase={algCase} />);
      expect(container.querySelector("svg")).not.toBeNull();
      expect(container.querySelector("twisty-player")).toBeNull();
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/caseDiagram.test.tsx`
Expected: FAIL (`CaseDiagramSvg` not found).

- [ ] **Step 3: Implement `CaseDiagramSvg.tsx`, `CaseDetailDrawer.tsx`, `LibraryView.tsx`, and wire `src/app/library/page.tsx`**

- `CaseDiagramSvg`: Computes setup state via `getStateFromMoves(invertMoves(algCase.algs[0]))` (mapped to CFOP Yellow-top palette). For OLL: renders 3×3 top grid (yellow vs dark gray) + 12 thin side orientation bars around all 4 edges. For PLL: renders 3×3 yellow top grid + 12 colored side bars (G/R/B/O) + clean SVG cycle arrows between swapped corners/edges. For F2L: renders clean isometric/front-right slot + U-face 2D diagram highlighting the target corner and edge stickers.
- `LibraryView`: `OLL` / `PLL` / `F2L` tabs, `Full` vs `2-Look` segmented toggle (reads/writes `useSettingsStore().lookMode`), subgroup dropdown, status filter (`All` / `New` / `Learning` / `Learned`), search input, responsive grid of cards using `CaseDiagramSvg` + preferred alg preview + learned badge.
- `CaseDetailDrawer`: Opens on card click; mounts a single `<TwistyPlayer cfopYellowTop setupAlg={invertMoves(activeAlg)} alg={activeAlg} visualization="3D" controlPanel="bottom-row" />` with tempo slider, list of standard algorithms with star-to-select-preferred button, custom algorithm input validated with `isValidAlg` (shows inline error on invalid notation per Review Focus #2), and one-click `New` / `Learning` / `Learned` toggle persisted via `upsertAlgPref`.

- [ ] **Step 4: Run tests, typecheck, and build**

Run: `npx vitest run tests/caseDiagram.test.tsx && npm run typecheck && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/cube/CaseDiagramSvg.tsx src/components/library src/app/library/page.tsx tests/caseDiagram.test.tsx
git commit -m "feat: add pure-SVG case diagrams and Alg Library with 3D detail drawer"
```

---

### Task 9: Case Trainer (`/trainer`), Stats (`/stats`) & Settings (`/settings`) Pages

**Files:**
- Create: `src/components/trainer/TrainerView.tsx`
- Create: `src/components/stats/StatsView.tsx`, `src/components/stats/TrendChartSvg.tsx`
- Create: `src/components/settings/SettingsView.tsx`
- Modify: `src/app/trainer/page.tsx`, `src/app/stats/page.tsx`, `src/app/settings/page.tsx`

**Interfaces:**
- Consumes: `getAlgCasesBySet`, `ALL_ALG_CASES` (`@/data/algs`), `invertMoves` (`@/lib/cube/engine`), `useTimerMachine` (`@/hooks/useTimerMachine`), `TwistyPlayer` (`@/components/cube/TwistyPlayer`), `CaseDiagramSvg` (`@/components/cube/CaseDiagramSvg`), `computeSessionStats`, `computeRollingSeries`, `formatTimeMs` (`@/lib/stats`), Dexie helpers (`@/lib/db`), `useSettingsStore` (`@/store/settings`)
- Produces: Working `/trainer`, `/stats`, and `/settings` routes

- [ ] **Step 1: Implement `TrainerView.tsx` and wire `src/app/trainer/page.tsx`**

- Collapsible side panel to select set (`OLL` / `PLL` / `F2L`), quick presets (`2-Look`, `Learning`, `All`, individual checkboxes), and `Random pre-AUF` toggle.
- Picks next case at random from selected pool (no immediate repeat when pool > 1). Generates setup scramble = `[optional random U/U2/U'] + invertMoves(preferredAlg)`.
- Reuses `useTimerMachine` (`inspectionEnabled: false` for fast drilling, isolated in React state — never writes to Dexie `solves` table). Also includes a `Reveal` button for untimed practice.
- On stop or reveal: shows Case Name, preferred alg, single live `<TwistyPlayer cfopYellowTop />`, one-click `New` / `Learning` / `Learned` buttons (saved via `upsertAlgPref`), `Next case` button (also Enter/N shortcut when revealed), and current drill session counter + mean drill time.

- [ ] **Step 2: Implement `TrendChartSvg.tsx`, `StatsView.tsx`, and wire `src/app/stats/page.tsx`**

- Session filter (`All sessions` or individual session).
- KPI strip: Total Solves, Best Single, Best `ao5`, Best `ao12`, Best `ao100`, Session Mean.
- `TrendChartSvg`: clean pure-SVG line chart plotting individual solves (subtle points/line) + rolling `ao5` and `ao12` lines, minimal axis ticks, zero decorative chart clutter (following `unslop-ui`).
- Searchable/filterable solve history table (chronological newest first) with date, formatted time, inline `OK`/`+2`/`DNF` toggle, copy scramble, delete, and quick `Export JSON` button.

- [ ] **Step 3: Implement `SettingsView.tsx` and wire `src/app/settings/page.tsx`**

- Alg set mode (`Full CFOP` vs `2-Look`).
- Timer settings: WCA 15s inspection toggle, hold-to-start delay (`0ms` / `300ms` / `550ms`), scramble preview mode (`2D` / `3D` / `Hidden`).
- Local data management: Export JSON download, Import JSON file input (with error/success toast & atomic validation), Clear All Local Data button with explicit confirmation step.

- [ ] **Step 4: Run typecheck, unit tests, and build**

Run: `npm run typecheck && npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/trainer src/components/stats src/components/settings src/app/trainer/page.tsx src/app/stats/page.tsx src/app/settings/page.tsx
git commit -m "feat: add Case Trainer, Stats dashboard, and Settings pages"
```

---

### Task 10: Playwright E2E Smoke Suite & Full Verification

**Files:**
- Create: `playwright.config.ts`, `e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: All routes (`/`, `/library`, `/trainer`, `/stats`, `/settings`) running on local Next.js server
- Produces: Automated Playwright E2E smoke test suite covering all 5 scenarios in Spec §9 plus Review Focus checks #1 and #4

- [ ] **Step 1: Configure `playwright.config.ts` and write `e2e/smoke.spec.ts`**

Configure Playwright with `webServer` running `npm run start` (or `npm run dev` on port 3000) and Chromium headless. Write `e2e/smoke.spec.ts` verifying:
1. Home page (`/`) renders Timer with non-empty scramble and **zero** console errors or uncaught page errors.
2. Holding Spacebar (≥ 350ms) → releasing starts timer; waiting briefly and pressing Space stops timer and records solve #1; reloading page preserves solve #1 from IndexedDB; pressing Space while focused in session-name input does NOT trigger timer (Review Focus #1).
3. Clicking `+2` then `DNF` on the recorded solve updates the displayed time and session stats.
4. Navigating to `/library`, switching `OLL`/`PLL`/`F2L`, toggling `2-Look` (verifying 10 OLL / 6 PLL cards) vs `Full` (57 OLL / 21 PLL cards), asserting `0` `<twisty-player>` elements exist on the grid (Review Focus #4), then opening a case detail drawer renders the case, allows marking `Learned` and starring an alg, and persists across reload.
5. Navigating to `/trainer` displays a setup scramble and clicking `Reveal` displays the case name and algorithm.

- [ ] **Step 2: Install Chromium browser binary if needed and run Playwright E2E suite**

Run: `npx playwright install chromium && npm run build && npm run test:e2e`
Expected: PASS (all 5 E2E tests pass with 0 console errors).

- [ ] **Step 3: Run full quality & verification pass**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`
Expected: All commands exit 0 cleanly.

- [ ] **Step 4: Commit**

```bash
git add playwright.config.ts e2e/smoke.spec.ts
git commit -m "test: add Playwright E2E smoke suite for Phases 0-1"
```

---

## Self-Review Checklist (Completed)

- **Spec coverage:** Every requirement in `docs/superpowers/specs/2026-12-02-cubelens-design.md` (§7.1–§7.6, §8.1–§8.2, §9) maps to Tasks 1–10.
- **Type consistency:** `Solve`, `Session`, `AlgCase`, `UserAlgPref`, `AppSettings`, `CubeState54`, `getStateFromMoves`, `invertMoves`, `useTimerMachine`, `upsertAlgPref`, `computeSessionStats` match identically across every task's `Interfaces` block.
- **Review Focus:** All 5 high-risk failure modes are explicitly pinned to unit/E2E tests.
- **Proportion:** Plan documents file boundaries, interfaces, exact spec constraints, and test assertions without turning into a code transcript.
