# CubeLens — Design Specification (Phases 0–1 + Roadmap Contracts)

- **Date:** 2026-12-02
- **Repository:** `https://github.com/athorm/cube-trainer.git` (local workspace `C:\dev\Rubiks`, branch `main`)
- **Working Name:** CubeLens (temporary; keep branding centralized so renaming is trivial)
- **Scope of This Design:** Phases 0–1 (Foundation, Cube Engine & Alg Database, Timer, Alg Library, Trainer, Stats, Settings) plus the data and engine contracts needed so Phases 2–6 slot in without rework.

---

## 1. Intent & Why

Speedcubers learning or drilling CFOP (F2L, OLL, PLL) currently have to stop, scroll through algorithm sheets or websites to find the case in their hands, and jump between separate tools for timing, scramble checking, and case drilling.

CubeLens is a desktop-first 3×3 Rubik's cube training web app built as both a daily personal practice tool and a publishable portfolio project. The full vision combines:
1. A fast, distraction-free **Timer** with WCA-style scrambles, inspection, and stats.
2. An interactive **Alg Library** and **Case Trainer** with animated 3D playback for both Full CFOP and 2-Look subsets.
3. Camera-based **Alg Recognition** and **Scramble Verification** (Phases 2–3) for a normal, non-Bluetooth physical cube.
4. Cloud accounts and responsive mobile support (Phases 4–5).

Phases 0–1 deliver a complete, genuinely useful speedcubing app with zero camera code, while proving the cube state model and algorithm recognition fingerprints mathematically through automated tests before webcam vision begins.

---

## 2. Project Size & Phased Roadmap

This is a multi-phase project. Rather than specifying webcam computer vision or Supabase auth in premature detail now, this document specifies **Phases 0–1** in full buildable detail and defines the boundary contracts for later phases. Each later phase will get its own design pass when reached.

| Phase | Scope | Camera? |
|---|---|---|
| **0. Foundation** | Next.js App Router scaffold, dark theme + sidebar shell, `cubing.js` client wrapper, 3×3 alg database (Full + 2-Look), deterministic fingerprint generator + Vitest suite | No |
| **1. Timer, Library, Trainer & Stats** | Spacebar timer + WCA inspection + scrambles + 2D/3D preview, Dexie solve/session persistence, Stats page, Alg Library with 3D playback & favorites, Alg Trainer, Settings, Playwright E2E smoke tests | No |
| **2. Alg Scanner** | Webcam guide grid, center-sticker LAB color calibration, 2-side PLL and angled OLL recognition using Phase 0's fingerprint lookup table | Yes |
| **3. Full 6-Face Scan** | Guided 6-face capture, scramble verification from Timer page, F2L recognition | Yes |
| **4. Accounts & Deploy** | Supabase auth + Postgres sync of solves/sessions/prefs, Vercel deployment | No |
| **5. Mobile** | Responsive layout, touch-hold timer, phone camera UX | Yes |
| **6. Experimental** | Slow-turn camera tracking, optional Web Bluetooth smart-cube support | Yes |

---

## 3. Goals, Non-Goals & Anti-Goals

### Goals (Phases 0–1)
- **Timer-first entry (`/`):** Opening the app lands directly on a ready-to-use 3×3 speedcubing timer with a generated WCA random-state scramble, scramble preview, recent solve list, and live session stats (`best`, `mo3`, `ao5`, `ao12`).
- **Accurate WCA timer mechanics:** Spacebar hold-to-arm, optional 15-second WCA inspection (with automatic `+2` at 15–17s and `DNF` > 17s), quick penalty toggles (`OK`, `+2`, `DNF`, delete), and multiple sessions.
- **Complete 3×3 CFOP algorithm coverage:** Standard algorithm sets for **Full** (57 OLL, 21 PLL, 41 F2L) and **2-Look** (10 OLL, 6 PLL), toggleable via a `Full` / `2-Look` setting that filters the Library and Trainer.
- **Interactive 3D cube viewer:** Animated algorithm playback (play/pause, step, speed, reset) using `cubing.js` `<twisty-player>`.
- **Provably correct cube engine & generated fingerprints:** Algorithm case fingerprints are computed programmatically from the inverse of each case's algorithm on a 3×3 `KPuzzle` model — never hand-transcribed — and verified by Vitest across all 4 AUF (Adjust U Face) rotations.
- **Case Trainer:** Drill selected subsets (e.g., all 2-Look OLL, specific PLL group, or "learning" cases) using generated setup scrambles (inverse of the target alg + optional random AUF) with timing, hint/reveal, and learning-status tracking.
- **Local-first, cloud-ready persistence:** Solves, sessions, and per-case algorithm preferences stored in IndexedDB via Dexie with UUID primary keys and ISO-8601 timestamps.
- **Crafted dark-mode UI:** Dark mode by default using Tailwind CSS v4 with selective, source-copied Shipbits components/surfaces where they fit (sidebar, cards, settings controls).

### Non-Goals (Phases 0–1)
- Webcam capture, color classification, or camera calibration UI (Phase 2–3).
- Authentication, user accounts, database backend, or cloud sync (Phase 4).
- Mobile/phone layout or touch-timer controls (Phase 5).
- Puzzles other than 3×3 (2×2, 4×4, etc.).
- Smart-cube Bluetooth support or live move tracking (Phase 6).
- Multi-agent orchestration / ORCA setup (single agent builds Phases 0–1).

### Anti-Goals (Failure Conditions)
- **Visual clutter on the Timer:** Decorative glass effects, glowing badges, or animations that distract the user mid-solve or reduce contrast on the timer digits and scramble text.
- **Hand-coded lookup tables:** Hardcoding 57 OLL or 21 PLL sticker arrays by hand, which invites silent typos that break Phase 2 scanning.
- **SSR crashes from `cubing.js`:** Importing browser-only WebGL/WebWorker modules during Next.js server rendering.
- **Premature "for later" bloat:** Unused Supabase clients, empty auth scaffolding, fake/broken `/scanner` controls, or abstract repository wrappers nobody needs yet.

---

## 4. Constraints

- **Platform:** Desktop browsers (Chrome/Edge/Firefox) first.
- **Physical hardware assumption:** Standard non-smart 3×3 Rubik's cube.
- **Browser-only cube library:** `cubing.js` (`cubing/twisty`, `cubing/scramble`) relies on browser APIs (WebGL, custom elements, Web Workers). All UI wrappers around `cubing.js` must live in `"use client"` components loaded with SSR disabled (`next/dynamic` with `{ ssr: false }`). Pure puzzle/alg logic (`cubing/kpuzzle`, `cubing/alg`, `cubing/puzzles`) must run cleanly in Vitest under Node.
- **Shipbits (`cadornajansen/shipbits`):** Source-copy collection built for React 19 + Tailwind CSS v4 (not an npm dependency). Copy/adapt only the specific pieces needed; do not import a monolithic UI kit.
- **Version control:** Local repo at `C:\dev\Rubiks`, remote `origin` at `https://github.com/athorm/cube-trainer.git`, trunk-based atomic commits on `main`.

---

## 5. Approaches Considered

### Approach A: Next.js (App Router) + TypeScript + Tailwind CSS v4 + Selective Shipbits Pieces *(Selected by user)*
- **What it looks like:** Standard Next.js App Router app (`src/app/`), React 19, Tailwind CSS v4, selective Shipbits-styled UI components in `src/components/ui/`, client-only wrappers for `cubing.js`, Dexie for IndexedDB, Zustand for persisted settings, Vitest + Playwright for tests.
- **Pros:** Matches user's existing Next.js familiarity; matches Shipbits' native React 19 + Tailwind v4 stack; Phase 4 (Supabase SSR auth, API routes, Vercel deploy) slots in with zero framework migration.
- **Tradeoffs:** Requires explicit `"use client"` + `ssr: false` boundaries around `<twisty-player>` and `randomScrambleForEvent`.

### Approach B: Vite + React SPA *(Rejected)*
- **What it looks like:** Pure client-side React SPA with React Router and Tailwind v4.
- **Pros:** No SSR boundary friction with `cubing.js`; slightly faster dev-server startup.
- **Tradeoffs:** Loses user's Next.js familiarity and adds extra wiring later when accounts, server routes, and deployment enter in Phase 4.

**Decision:** User explicitly chose **Approach A**.

---

## 6. Decisions Made by User vs. Agent Calls

### Explicitly Decided by User
1. Working name: **CubeLens** (temporary, easy to rename).
2. Stack: **Approach A** — Next.js App Router + TypeScript + Tailwind CSS v4 + selective Shipbits pieces.
3. Home screen (`/`): **Timer-first**.
4. Theme: **Dark mode** by default.
5. Platform: **Desktop first** (phone responsive later).
6. Puzzle: **3×3 only**.
7. Alg sets: **Standard sets** supporting both **Full** (57 OLL, 21 PLL, 41 F2L) and **2-Look** (10 OLL, 6 PLL), user-selectable in Settings.
8. Hardware: **Normal cube** (no smart cube).
9. Persistence: **Local browser storage first** (Dexie), accounts later.
10. Testing: **Vitest + Playwright**.
11. Execution: **Single agent** for Phases 0–1 (no ORCA yet).

### Agent Calls (Proposals for User Verification)
The following design details were not explicitly specified by the user and are proposed as concrete defaults. Any of these can be overridden before planning starts:

1. **Sidebar navigation (working routes only):**
   - `/` — Timer (default home)
   - `/trainer` — Case Trainer
   - `/library` — Alg Library
   - `/stats` — Stats & History
   - `/settings` — Settings
   - *Why:* Omit a dead `/scanner` page in Phases 0–1 so there is no fake/broken chrome. Add `/scanner` in Phase 2 when webcam scanning is built.
2. **Cube orientation convention (WCA vs. CFOP Last Layer):**
   - **Timer scrambles & preview:** WCA standard orientation (**White on U, Green on F**).
   - **Alg Library & Trainer 3D display:** CFOP convention (**Yellow on U, White cross on D** — achieved via `z2` setup in `<twisty-player>` and sticker projection), because almost all CFOP cubers recognize OLL/PLL/F2L with white on bottom and yellow on top. (Configurable later if color-neutrality is requested.)
3. **Timer hold-to-arm behavior:**
   - Standard WCA/csTimer feel: holding `Space` for **300ms** transitions state `idle → holding (red/amber) → ready (green)`; releasing `Space` starts the timer (`running`); pressing **any key** stops the timer (`stopped`) with a **300ms lockout** so releasing/bouncing the stop key doesn't immediately re-arm.
   - Pressing `Escape` during inspection or a solve cancels/discards the attempt without saving.
   - Clicking buttons or typing in inputs never triggers the timer (keyboard handler ignores events when focus is inside an input/textarea/select or when modifier keys are held).
   - Inspection (when enabled in Settings): releasing `Space` starts a 15-second countdown (`inspection`); holding + releasing `Space` during inspection starts the solve (`running`). Starting between 15.00s and 17.00s auto-applies `+2`; exceeding 17.00s auto-records `DNF`.
4. **WCA statistics rules:**
   - Display times to **2 decimal places** (centiseconds, e.g. `12.34`, or `1:02.34` for ≥ 60s), while storing exact integer `timeMs` in Dexie.
   - `ao5` and `ao12` drop the single best and single worst solve (1 DNF = worst; ≥ 2 DNFs = `DNF`). `ao100` drops best 5 and worst 5 (WCA 5% trim rounded up). `mo3` is the arithmetic mean of 3 (any DNF = `DNF`).
   - `+2` adds `2000ms` to the effective time.
5. **Settings storage vs. Solve storage:**
   - **Dexie (IndexedDB)** stores `solves`, `sessions`, and `algPrefs` (grows unboundedly, queryable, clean migration to Supabase).
   - **Zustand (`persist` → `localStorage`)** stores `Settings` (`lookMode`, `inspectionEnabled`, `timerHoldMs`, `scramblePreviewMode`: `"2d" | "3d" | "hidden"`, `activeSessionId`). Small, synchronous on client, no async flash.
6. **Trainer drill mechanics:**
   - User filters by set (`OLL`, `PLL`, `F2L` — automatically filtered by `lookMode: "full" | "2look"` unless overridden) and by learning status (`all`, `new`, `learning`, `learned`) or specific case checkboxes.
   - For each drill turn, CubeLens picks a random case from the active pool (avoiding immediate repeat when pool size > 1), generates a **setup scramble** = `[optional random pre-AUF] + invert(preferredAlg)` (simplified via `cubing/alg`), and shows it on screen.
   - User applies the setup to their cube, runs the spacebar timer (or clicks Reveal without timing), sees the case name + their preferred alg + animated 3D cube, and can mark status (`new` / `learning` / `learned`) with one click. Trainer times are kept separate from main Timer sessions so they don't pollute session averages.
7. **2-Look OLL / PLL relationship to Full sets:**
   - 2-Look OLL (3 EOLL + 7 OCLL = 10 cases) and 2-Look PLL (2 corner perms + 4 edge perms = 6 cases) are **subsets/tags** pointing to canonical cases (using standard IDs like `oll-21`..`oll-27`, `pll-ua`, `pll-ub`, `pll-h`, `pll-z`, `pll-t`/`pll-jb`, `pll-y`, plus the 3 EOLL shapes: Dot, Line, L-shape). That way user preferences (`preferredAlgIndex`, `customAlg`, `learned`) carry over seamlessly if the user graduates from 2-Look to Full!
8. **Brand centralization:**
   - Store `APP_NAME = "CubeLens"` in a single `src/lib/config.ts` constant so renaming later is a one-line edit.

---

## 7. Functional Specification (Phases 0–1)

### 7.1 Visual & Layout Architecture
- **Shell:** Fixed left desktop sidebar (~220px) + fluid main workspace (`min-h-screen`, dark neutral canvas `#09090b`, elevated cards `#111114`, subtle hairline borders `white/10`).
- **Typography:** Clean sans-serif UI (`Geist` or `Inter`) paired with tabular-numerals monospace (`Geist Mono` or `JetBrains Mono`) for timer digits, scrambles, and algorithm notation.
- **Shipbits integration:** Source-copy tactile dark surface treatments, subtle borders, mono icons, and segmented controls for the sidebar, alg cards, and settings panel. Keep the Timer canvas quiet and high-contrast.

### 7.2 Page: Timer (`/`)
- **Top bar:** Session selector dropdown (+ create / rename / delete session; cannot delete the last remaining session), generated 3×3 scramble string in large readable monospace, and quick buttons: `New scramble`, `Copy scramble`.
- **Center stage:** Large tabular-nums timer display with clear visual state colors:
  - Idle: crisp off-white
  - Holding (< 300ms): muted amber/red
  - Ready (≥ 300ms): emerald green
  - Inspection: amber countdown (`15` → `1`, then `+2`, then `DNF`)
  - Running: pure white (side chrome subtly dims to reduce distraction while running)
- **Quick last-solve strip:** Immediately below the timer after a solve completes: `+2` toggle, `DNF` toggle, `Delete` button.
- **Bottom / Right compact panels:**
  - **Scramble preview:** Client-only `<twisty-player>` (2D net default for instant readability, toggleable to 3D or hidden).
  - **Session summary:** Current & best Single, `mo3`, `ao5`, `ao12`, solve count.
  - **Recent solves list:** Scrollable list of current session solves (index, formatted time + penalty badge, click to view scramble/notes or delete).

### 7.3 Page: Alg Library (`/library`)
- **Tabs / Filter bar:** `OLL`, `PLL`, `F2L` tabs; `Full` vs `2-Look` indicator/toggle (synced with Settings); filter by subgroup (e.g., `OCLL`, `T-Shapes`, `Adj Corner Swap`, `Basic Inserts`) and learning status (`All`, `New`, `Learning`, `Learned`); search by case name or alg moves.
- **Case grid:** Cards showing case name, subgroup, 2D top-view diagram (or lightweight `<twisty-player>` thumbnail / static SVG preview — *builder note: avoid mounting 57 WebGL contexts simultaneously! Render lightweight SVG sticker diagrams on grid cards and mount a single `<twisty-player>` in the detail modal/drawer*).
- **Case detail modal / drawer:**
  - Interactive 3D `<twisty-player>` initialized to the case setup (`experimental-setup-alg = invert(alg)`) with play/pause, step forward/back, speed control, and reset.
  - List of standard algorithms for the case; user can star/select their preferred alg or enter a custom alg.
  - Learning status toggle (`New` / `Learning` / `Learned`).

> **Performance call (Agent call):** Mounting 57+ WebGL `<twisty-player>` instances on one page hits browser WebGL context limits (~8–16 contexts). Therefore, grid cards MUST render lightweight pure-SVG top-layer/case diagrams generated directly from our cube state model, and only the active detail drawer/modal (or Trainer card) mounts a live 3D `<twisty-player>`.

### 7.4 Page: Case Trainer (`/trainer`)
- **Setup panel (collapsible/side):** Choose set (`OLL`, `PLL`, `F2L`), quick select presets (`2-Look`, `Learning`, `All`, or individual cases), toggle random AUF.
- **Drill area:**
  - Displays setup scramble (derived from `invert(selectedCase.preferredAlg)`).
  - Spacebar timer (reusing the same timer hook, without polluting main Timer sessions) or `Reveal` button.
  - After stop/reveal: shows Case Name, preferred algorithm, animated 3D `<twisty-player>`, and quick buttons to set status (`New` / `Learning` / `Learned`) and move to `Next case`.
  - Session drill counter (cases practiced, average drill time for current trainer session).

### 7.5 Page: Stats (`/stats`)
- **Session filter:** Current session or all sessions.
- **KPI strip:** Total solves, Best Single, Best `ao5`, Best `ao12`, Best `ao100`, Session Mean (excluding DNFs).
- **Trend chart:** Simple clean SVG/canvas line chart of solve times over time with rolling `ao5` and `ao12` overlays (no bloated charting library if a focused component or lightweight chart suffices; avoid chart junk).
- **Full solve history table:** Searchable/filterable list with date, time, penalty toggle (`OK`/`+2`/`DNF`), scramble copy, and delete; JSON export/import of local Dexie data for backup.

### 7.6 Page: Settings (`/settings`)
- **Alg set mode:** `Full CFOP` vs `2-Look` (applies to Library defaults & Trainer presets).
- **Timer:** WCA 15s inspection toggle; hold-to-start delay (`0ms` / `300ms` / `550ms`); scramble preview mode (`2D` / `3D` / `Hidden`).
- **Data management:** Export solves & alg prefs to JSON, Import JSON backup, Clear local data (with confirmation).

---

## 8. Core Cube Engine & Data Contracts (Phase 0 Foundation)

### 8.1 Data Model (`src/types/cube.ts`)

```ts
export type Penalty = "none" | "+2" | "DNF";

export interface Session {
  id: string;        // UUID v4
  name: string;
  createdAt: string; // ISO-8601
}

export interface Solve {
  id: string;        // UUID v4
  sessionId: string;
  timeMs: number;    // Raw recorded time before +2 penalty
  penalty: Penalty;
  scramble: string;
  createdAt: string; // ISO-8601
  verified?: boolean; // Populated in Phase 3 (camera scramble verification)
}

export type AlgSet = "OLL" | "PLL" | "F2L";
export type LearnedStatus = "new" | "learning" | "learned";

export interface AlgCase {
  id: string;        // e.g. "oll-21", "oll-eoll-line", "pll-t", "f2l-01"
  set: AlgSet;
  name: string;      // e.g. "OLL 21 (H)", "T Perm", "F2L 1"
  group: string;     // e.g. "OCLL", "Adjacent Corner Swap", "Basic Inserts"
  twoLook?: boolean; // True for the 10 2-Look OLL and 6 2-Look PLL cases
  algs: string[];    // Standard WCA-notation algorithms (index 0 = default)
}

export interface UserAlgPref {
  caseId: string;            // Primary key matching AlgCase.id
  preferredAlgIndex: number; // Index into AlgCase.algs
  customAlg?: string;
  learned: LearnedStatus;
  updatedAt: string;         // ISO-8601
}

export interface AppSettings {
  lookMode: "full" | "2look";
  inspectionEnabled: boolean;
  timerHoldMs: number;
  scramblePreviewMode: "2d" | "3d" | "hidden";
  activeSessionId: string;
}
```

### 8.2 Cube State & Fingerprint Engine (`src/lib/cube/`)
All cube math lives in pure TypeScript modules with zero React/DOM imports so Vitest can test them directly:
- **State representation:** 54 facelet stickers indexed in standard Kociemba/URFDLB order (`U0..U8`, `R0..R8`, `F0..F8`, `D0..D8`, `L0..L8`, `B0..B8`), derived deterministically from applying a `cubing/alg` sequence to the `3x3x3` `KPuzzle` (or an explicit verified 54-sticker permutation engine cross-checked against `cubing/kpuzzle`).
- **OLL fingerprint (for Phase 2 recognition + Phase 1 SVG diagrams):**
  - 9 booleans for U-face stickers (`isUColor`) + 12 booleans for the U-layer side stickers (`F0..2`, `R0..2`, `B0..2`, `L0..2`, each `isUColor`).
  - Computed by applying `invert(case.algs[0])` to a solved cube.
  - Lookup table indexes all 4 U-rotations (`y0`, `y1`, `y2`, `y3`) → returns `{ caseId, auf }`.
  - For 2-Look EOLL (3 edge-orientation cases), a separate edge-only OLL matcher ignores corners.
- **PLL fingerprint (for Phase 2 recognition + Phase 1 SVG diagrams):**
  - The 12 U-layer side stickers (`F0..2`, `R0..2`, `B0..2`, `L0..2`), canonicalized by mapping each side color to its relative offset (`0, 1, 2, 3`) from the first sticker's color in cyclic `F→R→B→L` order (so recognition is invariant to AUF and cube rotation).
  - Also supports **2-side PLL recognition** (the 6 stickers on `F0..2` and `R0..2`, canonicalized relative to `F0` with cyclic side-color relationships) — verified by tests to uniquely identify all 21 PLLs across all 4 AUF angles.
- **Scramble expected state (contract for Phase 3):**
  - `getStateFromMoves(scramble: string): CubeState54` returns the exact 54-sticker array after applying a scramble to a solved cube.

---

## 9. Verification Plan

### Unit Tests (Vitest)
1. **Cube engine:** Known move identities (`R4 = I`, `(R U R' U')6 = I`, `T-perm² = I`, `Sune^6 = I`), facelet counts (always 9 of each color), inverse correctness.
2. **Algorithm database integrity:**
   - Exact case counts: 57 Full OLL (+ 3 2-Look EOLL = 10 2-Look OLL total), 21 Full PLL (6 marked `twoLook`), 41 Full F2L.
   - Every algorithm in every `algs[]` array parses cleanly and solves its case's setup state (for OLL: all 9 U stickers become U-color while F2L remains intact; for PLL: full cube solved up to AUF; for F2L: F2L slots + cross solved).
3. **Fingerprint uniqueness:**
   - All 57 Full OLL cases produce distinct fingerprints across all 4 rotations and match back to their `caseId`.
   - All 21 PLL cases produce distinct 4-side and 2-side fingerprints across all 4 AUFs and match back to their `caseId`.
4. **WCA statistics:** `mo3`, `ao5`, `ao12`, `ao100` trimming, `+2` additions, single DNF vs. multi-DNF handling, time formatting.

### End-to-End Smoke Tests (Playwright)
1. Home page (`/`) renders Timer with a valid scramble and no console/hydration errors.
2. Spacebar hold → release starts timer; keypress stops timer and records a solve in the session list; solve persists across page reload (IndexedDB).
3. Penalty toggle (`+2`, `DNF`) updates displayed solve time and session stats.
4. Navigating to `/library`, switching `OLL`/`PLL`/`F2L`, toggling `2-Look` vs `Full`, and opening a case detail drawer renders the case and saves a favorite/learned status.
5. Navigating to `/trainer` generates a setup scramble and reveals the matching case.

---

## 10. What Is Left to the Builder

- Exact directory/file layout inside `src/` (following standard Next.js App Router conventions).
- Exact Tailwind CSS v4 theme tokens and which Shipbits component snippets to copy/adapt into `src/components/ui/`.
- Sourced standard WCA-notation algorithms for the 57 OLL, 21 PLL, and 41 F2L cases (all validated automatically by the Vitest suite).
- Exact SVG layout for the lightweight 2D case diagrams (OLL top-grid with side ticks, PLL top-grid with permutation arrows, F2L isometric/slot icon).
- Exact Playwright config and test fixture setup.
