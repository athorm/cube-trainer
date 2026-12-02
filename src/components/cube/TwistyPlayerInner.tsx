"use client";

import { useMemo } from "react";
import { CustomCube3D } from "@/components/cube/CustomCube3D";
import { ScrambleNet2DSvg } from "@/components/cube/ScrambleNet2DSvg";
import { getStateFromMoves } from "@/lib/cube/engine";
import { useSettingsStore } from "@/store/settings";

export interface TwistyPlayerProps {
  alg?: string;
  setupAlg?: string;
  visualization?: "3D" | "2D";
  controlPanel?: "bottom-row" | "none";
  cfopYellowTop?: boolean;
  tempoScale?: number;
  className?: string;
}

export default function TwistyPlayerInner({
  alg = "",
  setupAlg = "",
  visualization = "3D",
  controlPanel = "none",
  cfopYellowTop = false,
  tempoScale = 1,
  className = "",
}: TwistyPlayerProps) {
  const cubeStyle = useSettingsStore((s) => s.cubeStyle);

  const setupState = useMemo(() => {
    const fullSetup = cfopYellowTop
      ? `z2 ${setupAlg}`.trim()
      : setupAlg.trim();
    if (!fullSetup) return getStateFromMoves("");
    try {
      return getStateFromMoves(fullSetup);
    } catch {
      return getStateFromMoves("");
    }
  }, [cfopYellowTop, setupAlg]);

  if (visualization === "2D") {
    return (
      <div className={`flex items-center justify-center ${className}`}>
        <ScrambleNet2DSvg state={setupState} />
      </div>
    );
  }

  return (
    <CustomCube3D
      setupState={setupState}
      alg={alg}
      controlPanel={controlPanel}
      tempoScale={tempoScale}
      cubeStyle={cubeStyle}
      className={className}
    />
  );
}
