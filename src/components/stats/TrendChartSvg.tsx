"use client";

import type { RollingPoint } from "@/lib/stats";
import { formatTimeMs } from "@/lib/stats";

interface TrendChartSvgProps {
  points: RollingPoint[];
}

export function TrendChartSvg({ points }: TrendChartSvgProps) {
  const validValues: number[] = [];
  for (const p of points) {
    if (p.timeMs !== null) validValues.push(p.timeMs);
    if (p.ao5 !== null) validValues.push(p.ao5);
    if (p.ao12 !== null) validValues.push(p.ao12);
  }

  if (validValues.length < 2) {
    return (
      <div className="h-[220px] flex items-center justify-center text-xs text-zinc-500">
        Complete at least 2 valid solves to plot trends.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padLeft = 52;
  const padRight = 56;
  const padTop = 16;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const rawMin = Math.min(...validValues);
  const rawMax = Math.max(...validValues);
  const span = Math.max(1000, rawMax - rawMin);
  const minVal = Math.max(0, rawMin - span * 0.08);
  const maxVal = rawMax + span * 0.08;

  const xOf = (idx: number) =>
    padLeft + (points.length === 1 ? plotW / 2 : (idx / (points.length - 1)) * plotW);
  const yOf = (val: number) =>
    padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

  const buildPath = (getter: (p: RollingPoint) => number | null): string => {
    const segs: string[] = [];
    let drawing = false;
    points.forEach((p, idx) => {
      const v = getter(p);
      if (v === null) {
        drawing = false;
        return;
      }
      const cmd = drawing ? "L" : "M";
      segs.push(`${cmd}${xOf(idx).toFixed(1)},${yOf(v).toFixed(1)}`);
      drawing = true;
    });
    return segs.join(" ");
  };

  const singlePath = buildPath((p) => p.timeMs);
  const ao5Path = buildPath((p) => p.ao5);
  const ao12Path = buildPath((p) => p.ao12);

  const lastAo5 = [...points].reverse().find((p) => p.ao5 !== null);
  const lastAo12 = [...points].reverse().find((p) => p.ao12 !== null);

  const ticks = [minVal, (minVal + maxVal) / 2, maxVal];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-[220px]"
      role="img"
      aria-label="Solve times and rolling averages"
    >
      {/* Minimal hairline horizontal grid */}
      {ticks.map((t, i) => {
        const y = yOf(t);
        return (
          <g key={i}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth={1}
            />
            <text
              x={padLeft - 8}
              y={y + 3.5}
              textAnchor="end"
              fill="#71717a"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {formatTimeMs(t)}
            </text>
          </g>
        );
      })}

      {/* Individual solves */}
      <path
        d={singlePath}
        fill="none"
        stroke="rgba(244,244,245,0.28)"
        strokeWidth={1.25}
      />

      {/* Rolling ao5 */}
      {ao5Path && (
        <path
          d={ao5Path}
          fill="none"
          stroke="#34d399"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}

      {/* Rolling ao12 */}
      {ao12Path && (
        <path
          d={ao12Path}
          fill="none"
          stroke="#fbbf24"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}

      {/* Direct series labels at line end */}
      {lastAo5 && lastAo5.ao5 !== null && (
        <text
          x={width - padRight + 8}
          y={yOf(lastAo5.ao5) + 3.5}
          fill="#34d399"
          fontSize="11"
          fontFamily="var(--font-mono)"
        >
          ao5
        </text>
      )}
      {lastAo12 && lastAo12.ao12 !== null && (
        <text
          x={width - padRight + 8}
          y={yOf(lastAo12.ao12) + 3.5}
          fill="#fbbf24"
          fontSize="11"
          fontFamily="var(--font-mono)"
        >
          ao12
        </text>
      )}
    </svg>
  );
}
