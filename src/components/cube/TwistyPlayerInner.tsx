"use client";

import { useEffect, useRef } from "react";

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
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    let playerEl: HTMLElement | null = null;

    void import("cubing/twisty")
      .then(({ TwistyPlayer }) => {
        if (cancelled || !host) return;
        const fullSetup = cfopYellowTop
          ? `z2 ${setupAlg}`.trim()
          : setupAlg.trim();

        const player = new TwistyPlayer({
          puzzle: "3x3x3",
          alg: alg.trim(),
          experimentalSetupAlg: fullSetup,
          visualization,
          controlPanel,
          background: "none",
          hintFacelets: visualization === "3D" ? "floating" : "none",
          tempoScale,
        });

        player.style.width = "100%";
        player.style.height = "100%";
        host.innerHTML = "";
        host.appendChild(player);
        playerEl = player;
      })
      .catch(() => {
        // WebGL unavailable in headless/software environments — keep container clean
      });

    return () => {
      cancelled = true;
      if (playerEl && host.contains(playerEl)) {
        host.removeChild(playerEl);
      }
    };
  }, [alg, setupAlg, visualization, controlPanel, cfopYellowTop, tempoScale]);

  return (
    <div
      ref={hostRef}
      className={`relative overflow-hidden ${className}`}
      aria-label={visualization === "2D" ? "2D cube scramble preview" : "3D cube viewer"}
    />
  );
}
