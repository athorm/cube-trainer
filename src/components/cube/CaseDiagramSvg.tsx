"use client";

import { useMemo } from "react";
import { getStateFromMoves, invertMoves } from "@/lib/cube/engine";
import type { AlgCase, CubeState54, FaceColor } from "@/types/cube";

/**
 * CFOP yellow-top palette matching TwistyPlayer's z2 rotation of a standard WCA cube:
 * U = Yellow, D = White, F = Green, R = Orange, B = Blue, L = Red.
 */
const CFOP_PALETTE: Record<FaceColor, string> = {
  U: "#facc15", // Yellow
  D: "#f4f4f5", // White
  F: "#22c55e", // Green
  R: "#f97316", // Orange (WCA z2 right face)
  B: "#3b82f6", // Blue
  L: "#ef4444", // Red (WCA z2 left face)
};

const DIM_STICKER = "#27272a";

interface CaseDiagramSvgProps {
  algCase: AlgCase;
  size?: number;
  className?: string;
}

function getSetupState(alg: string): CubeState54 {
  return getStateFromMoves(invertMoves(alg));
}

function renderTopLayerSvg(state: CubeState54, mode: "OLL" | "PLL", size: number) {
  const uCenter = state[4];
  // Side sticker indices matching top-down U orientation:
  // Top (back): B2, B1, B0 (47, 46, 45)
  // Bottom (front): F0, F1, F2 (18, 19, 20)
  // Left: L0, L1, L2 (36, 37, 38)
  // Right: R2, R1, R0 (11, 10, 9)
  const topBars = [47, 46, 45];
  const bottomBars = [18, 19, 20];
  const leftBars = [36, 37, 38];
  const rightBars = [11, 10, 9];

  // For PLL, map side colors relative to actual face centers so rotations don't scramble colors
  const colorFor = (idx: number): string => {
    const sticker = state[idx];
    if (mode === "OLL") {
      return sticker === uCenter ? CFOP_PALETTE.U : DIM_STICKER;
    }
    return CFOP_PALETTE[sticker];
  };

  const cell = 24;
  const gap = 3;
  const offset = 14;
  const barThick = 7;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 106 106"
      role="img"
      aria-label={`${mode} diagram`}
      className="shrink-0"
    >
      {/* Top bars (B face) */}
      {topBars.map((idx, col) => (
        <rect
          key={`t-${idx}`}
          x={offset + col * (cell + gap)}
          y={4}
          width={cell}
          height={barThick}
          rx={2}
          fill={colorFor(idx)}
        />
      ))}

      {/* Bottom bars (F face) */}
      {bottomBars.map((idx, col) => (
        <rect
          key={`b-${idx}`}
          x={offset + col * (cell + gap)}
          y={95}
          width={cell}
          height={barThick}
          rx={2}
          fill={colorFor(idx)}
        />
      ))}

      {/* Left bars (L face) */}
      {leftBars.map((idx, row) => (
        <rect
          key={`l-${idx}`}
          x={4}
          y={offset + row * (cell + gap)}
          width={barThick}
          height={cell}
          rx={2}
          fill={colorFor(idx)}
        />
      ))}

      {/* Right bars (R face) */}
      {rightBars.map((idx, row) => (
        <rect
          key={`r-${idx}`}
          x={95}
          y={offset + row * (cell + gap)}
          width={barThick}
          height={cell}
          rx={2}
          fill={colorFor(idx)}
        />
      ))}

      {/* 3x3 U face */}
      {Array.from({ length: 9 }, (_, i) => {
        const row = Math.floor(i / 3);
        const col = i % 3;
        return (
          <rect
            key={`u-${i}`}
            x={offset + col * (cell + gap)}
            y={offset + row * (cell + gap)}
            width={cell}
            height={cell}
            rx={3.5}
            fill={colorFor(i)}
            stroke="#09090b"
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
}

/**
 * Isometric 3-face SVG (U, F, R) for F2L cases, highlighting FR slot colors (D/F/R).
 */
function renderF2LIsoSvg(state: CubeState54, size: number) {
  const cx = 53;
  const cy = 53;
  const dx = 13.5;
  const dy = 7.8;
  const dz = 15;

  const project = (u: number, v: number, w: number): [number, number] => [
    cx + (u - v) * dx,
    cy + (u + v) * dy - w * dz,
  ];

  const quad = (pts: [number, number][]) =>
    pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  // Derive FR target slot colors from actual face centers so y/d rotations stay accurate
  const dColor = state[31];
  const fColor = state[22];
  const rColor = state[13];
  const colorForF2L = (sticker: FaceColor, isCenter: boolean): string => {
    if (isCenter) return CFOP_PALETTE[sticker];
    if (sticker === dColor || sticker === fColor || sticker === rColor) {
      return CFOP_PALETTE[sticker];
    }
    return "#3f3f46";
  };

  const polys: Array<{ key: string; points: string; fill: string }> = [];

  // U face (w = 3): row 0..2 back-to-front (v = 0..2), col 0..2 left-to-right (u = 0..2)
  // Using coordinates centered at front-bottom-center:
  // u along +R (0..3), v along +F (0..3), w along +U (0..3) -> invert origin so (0,0,0) is BLD
  // Actually let's use clean isometric basis:
  // right vector (+R): (+dx, -dy)
  // front-left vector (-F?): let's view from Front-Right-Up:
  // +X (Right) goes down-right: (+dx, +dy)
  // +Z (Front) goes down-left: (-dx, +dy)
  // +Y (Up) goes straight up: (0, -dz)
  const iso = (x: number, y: number, z: number): [number, number] => [
    cx + (x - z) * dx,
    cy + (x + z) * dy - y * dz,
  ];
  void project;

  const pad = 0.08;

  // U face (y = 1.5): row 0..2 (z = -1.5..1.5), col 0..2 (x = -1.5..1.5)
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const x0 = -1.5 + col + pad;
    const x1 = -1.5 + col + 1 - pad;
    const z0 = -1.5 + row + pad;
    const z1 = -1.5 + row + 1 - pad;
    polys.push({
      key: `u-${i}`,
      points: quad([
        iso(x0, 1.5, z0),
        iso(x1, 1.5, z0),
        iso(x1, 1.5, z1),
        iso(x0, 1.5, z1),
      ]),
      fill: colorForF2L(state[i], i === 4),
    });
  }

  // F face (z = 1.5): row 0..2 (y = 1.5..-1.5), col 0..2 (x = -1.5..1.5)
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const x0 = -1.5 + col + pad;
    const x1 = -1.5 + col + 1 - pad;
    const y0 = 1.5 - row - pad;
    const y1 = 1.5 - row - 1 + pad;
    polys.push({
      key: `f-${i}`,
      points: quad([
        iso(x0, y0, 1.5),
        iso(x1, y0, 1.5),
        iso(x1, y1, 1.5),
        iso(x0, y1, 1.5),
      ]),
      fill: colorForF2L(state[18 + i], i === 4),
    });
  }

  // R face (x = 1.5): row 0..2 (y = 1.5..-1.5), col 0..2 (z = 1.5..-1.5)
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const z0 = 1.5 - col - pad;
    const z1 = 1.5 - col - 1 + pad;
    const y0 = 1.5 - row - pad;
    const y1 = 1.5 - row - 1 + pad;
    polys.push({
      key: `r-${i}`,
      points: quad([
        iso(1.5, y0, z0),
        iso(1.5, y0, z1),
        iso(1.5, y1, z1),
        iso(1.5, y1, z0),
      ]),
      fill: colorForF2L(state[9 + i], i === 4),
    });
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 106 106"
      role="img"
      aria-label="F2L isometric diagram"
      className="shrink-0"
    >
      {polys.map((p) => (
        <polygon
          key={p.key}
          points={p.points}
          fill={p.fill}
          stroke="#09090b"
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function CaseDiagramSvg({
  algCase,
  size = 84,
  className = "",
}: CaseDiagramSvgProps) {
  const state = useMemo(() => getSetupState(algCase.algs[0]), [algCase.algs]);

  return (
    <div className={`inline-flex items-center justify-center ${className}`}>
      {algCase.set === "F2L"
        ? renderF2LIsoSvg(state, size)
        : renderTopLayerSvg(state, algCase.set, size)}
    </div>
  );
}
