"use client";

import { useMemo } from "react";
import {
  CUBE_COLOR_HEX,
  type ColorClassification,
} from "@/lib/vision/color";
import { getTiltedFaceCells, type TiltedFace } from "@/lib/vision/geometry";

export type ScannerMode = "PLL" | "OLL";

interface GuideOverlaySvgProps {
  width?: number;
  height?: number;
  mode: ScannerMode;
  ollStep: 1 | 2;
  liveColors?: Partial<Record<string, ColorClassification>>;
  lockProgress: number;
  lockRequired: number;
  isCalibration?: boolean;
}

function isActiveCell(
  face: TiltedFace,
  index: number,
  mode: ScannerMode,
  ollStep: 1 | 2,
  isCalibration: boolean
): boolean {
  if (isCalibration) return index === 4;
  if (mode === "PLL") {
    return (face === "U" && index === 4) || (face !== "U" && index < 3);
  }
  if (ollStep === 1) {
    return face === "U" || index < 3;
  }
  return (face === "U" && index === 4) || (face !== "U" && index < 3);
}

export function GuideOverlaySvg({
  width = 640,
  height = 480,
  mode,
  ollStep,
  liveColors,
  lockProgress,
  lockRequired,
  isCalibration = false,
}: GuideOverlaySvgProps) {
  const layout = useMemo(() => getTiltedFaceCells(width, height), [width, height]);
  const allCells = useMemo(
    () => [...layout.cells.U, ...layout.cells.F, ...layout.cells.R],
    [layout]
  );

  const fLabel = mode === "OLL" && ollStep === 2 && !isCalibration ? "BACK" : "FRONT";
  const rLabel = mode === "OLL" && ollStep === 2 && !isCalibration ? "LEFT" : "RIGHT";

  const progressRatio = lockRequired > 0 ? Math.min(1, lockProgress / lockRequired) : 0;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      {/* Sticker polygons */}
      {allCells.map((cell) => {
        const key = `${cell.face}${cell.index}`;
        const active = isActiveCell(cell.face, cell.index, mode, ollStep, isCalibration);
        const live = liveColors?.[key];
        const lowConf = live && live.confidence < 0.25;
        const pts = cell.polygon
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(" ");

        return (
          <g key={key}>
            <polygon
              points={pts}
              fill={active ? "rgba(9,9,11,0.06)" : "rgba(9,9,11,0.34)"}
              stroke={
                active
                  ? progressRatio >= 1
                    ? "rgba(52,211,153,0.9)"
                    : "rgba(255,255,255,0.72)"
                  : "rgba(255,255,255,0.22)"
              }
              strokeWidth={active ? 1.75 : 1}
              strokeLinejoin="round"
            />
            {active && live && (
              <circle
                cx={cell.cx}
                cy={cell.cy}
                r={Math.max(5, cell.sampleRadius * 0.65)}
                fill={CUBE_COLOR_HEX[live.color]}
                stroke={lowConf ? "#fbbf24" : "#09090b"}
                strokeWidth={lowConf ? 2.2 : 1.5}
              />
            )}
          </g>
        );
      })}

      {/* Face labels */}
      <text
        x={layout.labelPoints.U[0]}
        y={layout.labelPoints.U[1]}
        textAnchor="middle"
        fill="rgba(244,244,245,0.85)"
        fontSize="13"
        fontWeight="600"
        fontFamily="var(--font-mono)"
      >
        TOP (YELLOW)
      </text>
      <text
        x={layout.labelPoints.F[0]}
        y={layout.labelPoints.F[1]}
        textAnchor="middle"
        fill="rgba(244,244,245,0.85)"
        fontSize="13"
        fontWeight="600"
        fontFamily="var(--font-mono)"
      >
        {fLabel}
      </text>
      <text
        x={layout.labelPoints.R[0]}
        y={layout.labelPoints.R[1]}
        textAnchor="middle"
        fill="rgba(244,244,245,0.85)"
        fontSize="13"
        fontWeight="600"
        fontFamily="var(--font-mono)"
      >
        {rLabel}
      </text>

      {/* Subtle stability lock progress bar at bottom of guide */}
      {progressRatio > 0 && !isCalibration && (
        <g>
          <rect
            x={width / 2 - 70}
            y={height - 26}
            width={140}
            height={5}
            rx={2.5}
            fill="rgba(255,255,255,0.16)"
          />
          <rect
            x={width / 2 - 70}
            y={height - 26}
            width={140 * progressRatio}
            height={5}
            rx={2.5}
            fill="#34d399"
          />
        </g>
      )}
    </svg>
  );
}
