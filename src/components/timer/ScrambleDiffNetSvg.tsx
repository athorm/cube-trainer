"use client";

import type { CubeState54, FaceColor } from "@/types/cube";

const FACE_HEX: Record<FaceColor, string> = {
  U: "#f4f4f5",
  R: "#ef4444",
  F: "#22c55e",
  D: "#facc15",
  L: "#f97316",
  B: "#3b82f6",
};

// Standard unfolded WCA net grid positions (col, row) in 3x3 face blocks:
//      [U]
// [L]  [F]  [R]  [B]
//      [D]
const NET_FACES: readonly { face: FaceColor; offset: number; col: number; row: number }[] = [
  { face: "U", offset: 0, col: 1, row: 0 },
  { face: "L", offset: 36, col: 0, row: 1 },
  { face: "F", offset: 18, col: 1, row: 1 },
  { face: "R", offset: 9, col: 2, row: 1 },
  { face: "B", offset: 45, col: 3, row: 1 },
  { face: "D", offset: 27, col: 1, row: 2 },
];

interface ScrambleDiffNetSvgProps {
  expected: CubeState54;
  scanned: CubeState54;
  diffIndices: readonly number[];
}

export function ScrambleDiffNetSvg({
  expected,
  scanned,
  diffIndices,
}: ScrambleDiffNetSvgProps) {
  const diffSet = new Set(diffIndices);
  const cell = 18;
  const gap = 2;
  const faceGap = 8;
  const faceSize = cell * 3 + gap * 2;
  const width = faceSize * 4 + faceGap * 3 + 16;
  const height = faceSize * 3 + faceGap * 2 + 16;

  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[300px] h-auto"
        role="img"
        aria-label={`Scramble mismatch diagram showing ${diffIndices.length} differing stickers`}
      >
        {NET_FACES.map(({ face, offset, col, row }) => {
          const fx = 8 + col * (faceSize + faceGap);
          const fy = 8 + row * (faceSize + faceGap);
          return (
            <g key={face}>
              {Array.from({ length: 9 }, (_, local) => {
                const idx = offset + local;
                const x = fx + (local % 3) * (cell + gap);
                const y = fy + Math.floor(local / 3) * (cell + gap);
                const isDiff = diffSet.has(idx);
                return (
                  <g key={idx}>
                    <rect
                      x={x}
                      y={y}
                      width={cell}
                      height={cell}
                      rx={3}
                      fill={FACE_HEX[scanned[idx]]}
                      fillOpacity={isDiff ? 0.95 : 0.35}
                      stroke={isDiff ? "#f87171" : "rgba(255,255,255,0.12)"}
                      strokeWidth={isDiff ? 2 : 0.75}
                    />
                    {isDiff && (
                      <circle
                        cx={x + cell / 2}
                        cy={y + cell / 2}
                        r={4.2}
                        fill={FACE_HEX[expected[idx]]}
                        stroke="#09090b"
                        strokeWidth={1.2}
                      />
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <p className="text-[11px] text-zinc-400">
        Highlighted tiles differ from the scramble; center dots show expected colors.
      </p>
    </div>
  );
}
