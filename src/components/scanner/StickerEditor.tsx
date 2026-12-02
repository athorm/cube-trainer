"use client";

import { CUBE_COLOR_HEX, type CubeColorName } from "@/lib/vision/color";
import { SIDE_CYCLE_Z2 } from "@/lib/vision/recognize";
import type { ScannerMode } from "@/components/scanner/GuideOverlaySvg";

export interface PllStickers {
  frontTop3: [CubeColorName, CubeColorName, CubeColorName];
  rightTop3: [CubeColorName, CubeColorName, CubeColorName];
}

export interface OllStickers {
  u9: CubeColorName[];
  frontTop3: [CubeColorName, CubeColorName, CubeColorName];
  rightTop3: [CubeColorName, CubeColorName, CubeColorName];
  backTop3: [CubeColorName, CubeColorName, CubeColorName];
  leftTop3: [CubeColorName, CubeColorName, CubeColorName];
}

interface StickerEditorProps {
  mode: ScannerMode;
  pllStickers: PllStickers;
  ollStickers: OllStickers;
  lowConfidenceKeys: ReadonlySet<string>;
  onChangePll: (next: PllStickers) => void;
  onChangeOll: (next: OllStickers) => void;
}

function nextSideColor(color: CubeColorName): CubeColorName {
  const idx = SIDE_CYCLE_Z2.indexOf(color);
  return SIDE_CYCLE_Z2[(idx + 1) % SIDE_CYCLE_Z2.length];
}

function toggleYellow(color: CubeColorName): CubeColorName {
  return color === "yellow" ? "green" : "yellow";
}

export function StickerEditor({
  mode,
  pllStickers,
  ollStickers,
  lowConfidenceKeys,
  onChangePll,
  onChangeOll,
}: StickerEditorProps) {
  if (mode === "PLL") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-300">
            Captured PLL stickers
          </span>
          <span className="text-[11px] text-zinc-500">Tap a tile to cycle color</span>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] text-zinc-500">FRONT top row</div>
            <div className="grid grid-cols-3 gap-1.5">
              {pllStickers.frontTop3.map((color, idx) => {
                const key = `F${idx}`;
                const low = lowConfidenceKeys.has(key);
                return (
                  <button
                    key={key}
                    type="button"
                    data-testid={`pll-tile-${key}`}
                    aria-label={`Front ${idx + 1}: ${color}`}
                    onClick={() => {
                      const next = [...pllStickers.frontTop3] as PllStickers["frontTop3"];
                      next[idx] = nextSideColor(color);
                      onChangePll({ ...pllStickers, frontTop3: next });
                    }}
                    className={`h-10 rounded-lg border transition-transform active:scale-95 cursor-pointer ${
                      low
                        ? "ring-2 ring-amber-400 border-amber-300"
                        : "border-black/40"
                    }`}
                    style={{ backgroundColor: CUBE_COLOR_HEX[color] }}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-mono text-[11px] text-zinc-500">RIGHT top row</div>
            <div className="grid grid-cols-3 gap-1.5">
              {pllStickers.rightTop3.map((color, idx) => {
                const key = `R${idx}`;
                const low = lowConfidenceKeys.has(key);
                return (
                  <button
                    key={key}
                    type="button"
                    data-testid={`pll-tile-${key}`}
                    aria-label={`Right ${idx + 1}: ${color}`}
                    onClick={() => {
                      const next = [...pllStickers.rightTop3] as PllStickers["rightTop3"];
                      next[idx] = nextSideColor(color);
                      onChangePll({ ...pllStickers, rightTop3: next });
                    }}
                    className={`h-10 rounded-lg border transition-transform active:scale-95 cursor-pointer ${
                      low
                        ? "ring-2 ring-amber-400 border-amber-300"
                        : "border-black/40"
                    }`}
                    style={{ backgroundColor: CUBE_COLOR_HEX[color] }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // OLL interactive top-layer grid (3x3 U + 12 side bars: Back, Left, Right, Front)
  const tileBg = (color: CubeColorName) =>
    color === "yellow" ? CUBE_COLOR_HEX.yellow : "#27272a";

  const toggleSide = (
    face: "frontTop3" | "rightTop3" | "backTop3" | "leftTop3",
    idx: number
  ) => {
    const nextArr = [...ollStickers[face]] as [
      CubeColorName,
      CubeColorName,
      CubeColorName,
    ];
    nextArr[idx] = toggleYellow(nextArr[idx]);
    onChangeOll({ ...ollStickers, [face]: nextArr });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-300">
          Captured OLL pattern
        </span>
        <span className="text-[11px] text-zinc-500">Tap any tile to toggle yellow</span>
      </div>

      <div className="flex justify-center">
        <div className="inline-grid grid-cols-[18px_repeat(3,40px)_18px] grid-rows-[18px_repeat(3,40px)_18px] gap-1.5 items-center justify-items-center">
          {/* Top row: Back B2, B1, B0 (top-left -> top-right) */}
          <div />
          {[2, 1, 0].map((bIdx) => {
            const key = `B${bIdx}`;
            return (
              <button
                key={key}
                type="button"
                data-testid={`oll-tile-${key}`}
                aria-label={`Back ${bIdx + 1}: ${ollStickers.backTop3[bIdx] === "yellow" ? "yellow" : "other"}`}
                onClick={() => toggleSide("backTop3", bIdx)}
                className={`h-3.5 w-9 rounded cursor-pointer border ${
                  lowConfidenceKeys.has(key)
                    ? "ring-2 ring-amber-400 border-amber-300"
                    : "border-white/10"
                }`}
                style={{ backgroundColor: tileBg(ollStickers.backTop3[bIdx]) }}
              />
            );
          })}
          <div />

          {/* Middle 3 rows: Left[row], U[row*3 + col], Right[2-row] */}
          {[0, 1, 2].map((row) => {
            const lKey = `L${row}`;
            const rIdx = 2 - row;
            const rKey = `R${rIdx}`;
            return (
              <div key={`row-${row}`} className="contents">
                <button
                  type="button"
                  data-testid={`oll-tile-${lKey}`}
                  aria-label={`Left ${row + 1}: ${ollStickers.leftTop3[row] === "yellow" ? "yellow" : "other"}`}
                  onClick={() => toggleSide("leftTop3", row)}
                  className={`w-3.5 h-9 rounded cursor-pointer border ${
                    lowConfidenceKeys.has(lKey)
                      ? "ring-2 ring-amber-400 border-amber-300"
                      : "border-white/10"
                  }`}
                  style={{ backgroundColor: tileBg(ollStickers.leftTop3[row]) }}
                />

                {[0, 1, 2].map((col) => {
                  const uIdx = row * 3 + col;
                  const uKey = `U${uIdx}`;
                  const isCenter = uIdx === 4;
                  return (
                    <button
                      key={uKey}
                      type="button"
                      disabled={isCenter}
                      data-testid={`oll-tile-${uKey}`}
                      aria-label={`Top ${uIdx + 1}: ${ollStickers.u9[uIdx] === "yellow" ? "yellow" : "other"}`}
                      onClick={() => {
                        const nextU = [...ollStickers.u9];
                        nextU[uIdx] = toggleYellow(nextU[uIdx]);
                        onChangeOll({ ...ollStickers, u9: nextU });
                      }}
                      className={`h-10 w-10 rounded-md border ${
                        isCenter ? "cursor-default" : "cursor-pointer"
                      } ${
                        lowConfidenceKeys.has(uKey)
                          ? "ring-2 ring-amber-400 border-amber-300"
                          : "border-white/10"
                      }`}
                      style={{ backgroundColor: tileBg(ollStickers.u9[uIdx]) }}
                    />
                  );
                })}

                <button
                  type="button"
                  data-testid={`oll-tile-${rKey}`}
                  aria-label={`Right ${rIdx + 1}: ${ollStickers.rightTop3[rIdx] === "yellow" ? "yellow" : "other"}`}
                  onClick={() => toggleSide("rightTop3", rIdx)}
                  className={`w-3.5 h-9 rounded cursor-pointer border ${
                    lowConfidenceKeys.has(rKey)
                      ? "ring-2 ring-amber-400 border-amber-300"
                      : "border-white/10"
                  }`}
                  style={{ backgroundColor: tileBg(ollStickers.rightTop3[rIdx]) }}
                />
              </div>
            );
          })}

          {/* Bottom row: Front F0, F1, F2 */}
          <div />
          {[0, 1, 2].map((fIdx) => {
            const key = `F${fIdx}`;
            return (
              <button
                key={key}
                type="button"
                data-testid={`oll-tile-${key}`}
                aria-label={`Front ${fIdx + 1}: ${ollStickers.frontTop3[fIdx] === "yellow" ? "yellow" : "other"}`}
                onClick={() => toggleSide("frontTop3", fIdx)}
                className={`h-3.5 w-9 rounded cursor-pointer border ${
                  lowConfidenceKeys.has(key)
                    ? "ring-2 ring-amber-400 border-amber-300"
                    : "border-white/10"
                }`}
                style={{ backgroundColor: tileBg(ollStickers.frontTop3[fIdx]) }}
              />
            );
          })}
          <div />
        </div>
      </div>
    </div>
  );
}
