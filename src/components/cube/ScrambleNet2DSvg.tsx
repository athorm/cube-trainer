"use client";

import type { CubeState54, FaceColor } from "@/types/cube";

const FACE_HEX: Record<FaceColor, string> = {
  U: "#f4f4f6",
  R: "#e62835",
  F: "#18c456",
  D: "#ffd426",
  L: "#ff7315",
  B: "#1d6ef2",
};

const NET_FACES: readonly { face: FaceColor; offset: number; col: number; row: number }[] = [
  { face: "U", offset: 0, col: 1, row: 0 },
  { face: "L", offset: 36, col: 0, row: 1 },
  { face: "F", offset: 18, col: 1, row: 1 },
  { face: "R", offset: 9, col: 2, row: 1 },
  { face: "B", offset: 45, col: 3, row: 1 },
  { face: "D", offset: 27, col: 1, row: 2 },
];

interface ScrambleNet2DSvgProps {
  state: CubeState54;
  className?: string;
}

export function ScrambleNet2DSvg({ state, className = "" }: ScrambleNet2DSvgProps) {
  const cell = 18;
  const gap = 2;
  const faceGap = 8;
  const faceSize = cell * 3 + gap * 2;
  const width = faceSize * 4 + faceGap * 3 + 12;
  const height = faceSize * 3 + faceGap * 2 + 12;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`w-full h-full max-w-[260px] max-h-[195px] ${className}`}
      role="img"
      aria-label="2D cube scramble preview"
    >
      {NET_FACES.map(({ face, offset, col, row }) => {
        const fx = 6 + col * (faceSize + faceGap);
        const fy = 6 + row * (faceSize + faceGap);
        return (
          <g key={face}>
            {Array.from({ length: 9 }, (_, local) => {
              const idx = offset + local;
              const x = fx + (local % 3) * (cell + gap);
              const y = fy + Math.floor(local / 3) * (cell + gap);
              return (
                <rect
                  key={idx}
                  x={x}
                  y={y}
                  width={cell}
                  height={cell}
                  rx={3.5}
                  fill={FACE_HEX[state[idx]]}
                  stroke="rgba(9,9,11,0.55)"
                  strokeWidth={1}
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
