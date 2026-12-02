"use client";

import { CUBE_COLOR_HEX, type CubeColorName } from "@/lib/vision/color";
import { cellCentres, SKELETON, type Point } from "@/lib/vision/onnxCube";

interface DetectedCubeOverlaySvgProps {
  width: number;
  height: number;
  corners: Point[] | null;
  cellColors: (CubeColorName | null)[] | null;
  locked: boolean;
  lockProgress: number;
  lockRequired: number;
}

export function DetectedCubeOverlaySvg({
  width,
  height,
  corners,
  cellColors,
  locked,
  lockProgress,
  lockRequired,
}: DetectedCubeOverlaySvgProps) {
  const centres = corners ? cellCentres(corners) : null;
  const progressRatio =
    lockRequired > 0 ? Math.min(1, lockProgress / lockRequired) : 0;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      {corners && (
        <>
          {/* Live 3D cube edges hugging the detected cube */}
          {SKELETON.map(([a, b], idx) => (
            <line
              key={idx}
              x1={corners[a][0]}
              y1={corners[a][1]}
              x2={corners[b][0]}
              y2={corners[b][1]}
              stroke={locked ? "#34d399" : "rgba(255,255,255,0.85)"}
              strokeWidth={locked ? 3 : 2.2}
              strokeLinecap="round"
            />
          ))}

          {/* Corner keypoints */}
          {corners.map(([x, y], idx) => (
            <circle
              key={`c-${idx}`}
              cx={x}
              cy={y}
              r={idx === 6 ? 4.5 : 3.2}
              fill={locked ? "#34d399" : "#f4f4f5"}
              stroke="#09090b"
              strokeWidth={1.2}
            />
          ))}

          {/* Detected sticker color dots */}
          {centres &&
            cellColors &&
            centres.map(([x, y], idx) => {
              const color = cellColors[idx];
              if (!color) return null;
              return (
                <circle
                  key={`s-${idx}`}
                  cx={x}
                  cy={y}
                  r={5}
                  fill={CUBE_COLOR_HEX[color]}
                  stroke="#09090b"
                  strokeWidth={1.5}
                />
              );
            })}
        </>
      )}

      {/* Subtle stability progress bar */}
      {progressRatio > 0 && !locked && (
        <g>
          <rect
            x={width / 2 - 70}
            y={height - 24}
            width={140}
            height={5}
            rx={2.5}
            fill="rgba(255,255,255,0.16)"
          />
          <rect
            x={width / 2 - 70}
            y={height - 24}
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
