import type { ScannerMode } from "@/components/scanner/GuideOverlaySvg";
import type { OllStickers, PllStickers } from "@/components/scanner/StickerEditor";
import type { CubeColorName } from "@/lib/vision/color";
import {
  recognizeScannedEOLL,
  recognizeScannedOLL,
  recognizeScannedPLL,
  type ScannedMatch,
} from "@/lib/vision/recognize";

/**
 * Extracts U0..U8 from sampled Shot-1 cells, pinning invariant center U4 to "yellow"
 * so glare on the center sticker during Manual capture cannot break OLL matching.
 */
export function buildShot1U9(
  sampled: Record<string, { color: CubeColorName }>
): CubeColorName[] {
  return Array.from({ length: 9 }, (_, i) =>
    i === 4 ? "yellow" : sampled[`U${i}`].color
  );
}

/**
 * Preserves the active hold frame (Shot 1 vs post-y2 Shot 2) when the user taps
 * a sticker in StickerEditor to fix a glare misread.
 */
export function nextOllFromShot2OnManualEdit(currentFromShot2: boolean): boolean {
  return currentFromShot2;
}

export interface ComputeScannerMatchInput {
  mode: ScannerMode;
  lookMode: "full" | "2look";
  ollStep: 1 | 2;
  ollLocked: boolean;
  ollFromShot2: boolean;
  ollEollMatch: ScannedMatch | null;
  pllStickers: PllStickers;
  ollStickers: OllStickers;
}

export function computeScannerMatch({
  mode,
  lookMode,
  ollStep,
  ollLocked,
  ollFromShot2,
  ollEollMatch,
  pllStickers,
  ollStickers,
}: ComputeScannerMatchInput): ScannedMatch | null {
  if (mode === "PLL") {
    return recognizeScannedPLL(pllStickers.frontTop3, pllStickers.rightTop3);
  }
  if (ollEollMatch) return ollEollMatch;
  // Never display a stale hybrid OLL match between Shot 1 and Shot 2
  if (ollStep === 2 && !ollLocked) return null;

  const fullOll = recognizeScannedOLL({
    ...ollStickers,
    fromShot2Hold: ollFromShot2,
  });
  if (fullOll) return fullOll;
  if (lookMode === "2look") {
    return recognizeScannedEOLL(ollStickers.u9);
  }
  return null;
}
