"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Camera, FlipHorizontal2, Loader2, RotateCcw } from "lucide-react";
import { DetectedCubeOverlaySvg } from "@/components/scanner/DetectedCubeOverlaySvg";
import { ActionButton, StatusBadge, SurfaceCard } from "@/components/ui/primitives";
import { useWebcam } from "@/hooks/useWebcam";
import { isValidAlg } from "@/lib/cube/engine";
import { db } from "@/lib/db";
import { drawCoverFrame } from "@/lib/vision/canvas";
import type { CubeColorName } from "@/lib/vision/color";
import {
  decodeObservationToPartialZ2,
  insideImage,
  matchAutoLastLayer,
  type Point,
} from "@/lib/vision/onnxCube";
import {
  findCubeInCanvas,
  loadOnnxCubeModels,
  readCubeStickersOnnx,
  type OnnxCubeModels,
} from "@/lib/vision/onnxRunner";
import type { ScannedMatch } from "@/lib/vision/recognize";
import { StabilityTracker } from "@/lib/vision/stability";
import { useSettingsStore } from "@/store/settings";
import type { UserAlgPref } from "@/types/cube";

const FRAME_W = 640;
const FRAME_H = 480;
const EMPTY_PREFS: UserAlgPref[] = [];

interface LockedAutoMatch {
  stage: "OLL" | "PLL";
  match: ScannedMatch;
}

interface LiveAlgGuidePanelProps {
  active: boolean;
  paused: boolean;
  resetKey: number;
}

export function LiveAlgGuidePanel({
  active,
  paused,
  resetKey,
}: LiveAlgGuidePanelProps) {
  const { lookMode } = useSettingsStore();
  const webcam = useWebcam();
  const {
    start: startWebcam,
    stop: stopWebcam,
    status: webcamStatus,
    videoRef,
  } = webcam;

  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">(
    "idle"
  );
  const [modelError, setModelError] = useState<string | null>(null);
  const [detectedCorners, setDetectedCorners] = useState<Point[] | null>(null);
  const [detectedColors, setDetectedColors] = useState<(CubeColorName | null)[] | null>(
    null
  );
  const [lockProgress, setLockProgress] = useState(0);
  const [locked, setLocked] = useState<LockedAutoMatch | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const modelsRef = useRef<OnnxCubeModels | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevCornersRef = useRef<Point[] | null>(null);
  const trackerRef = useRef(new StabilityTracker(3));
  const wasRunningCamRef = useRef(false);

  const prefsList = useLiveQuery(() => db.algPrefs.toArray(), []) ?? EMPTY_PREFS;
  const prefById = useMemo(
    () => new Map(prefsList.map((p) => [p.caseId, p])),
    [prefsList]
  );

  // Clear stale case automatically when a new solve starts
  useEffect(() => {
    trackerRef.current.reset();
    setLocked(null);
    setLockProgress(0);
    setStatusNote(null);
  }, [resetKey]);

  const shouldRunCamera = active && !paused;

  useEffect(() => {
    if (!shouldRunCamera) {
      if (wasRunningCamRef.current) {
        stopWebcam();
        wasRunningCamRef.current = false;
      }
      setDetectedCorners(null);
      setDetectedColors(null);
      setLockProgress(0);
      return;
    }
    wasRunningCamRef.current = true;
    prevCornersRef.current = null;
    setModelError(null);
    void startWebcam();
    return () => {
      stopWebcam();
    };
  }, [shouldRunCamera, startWebcam, stopWebcam]);

  // Load ONNX only after camera is active (keeps headless Playwright free of fetch errors)
  useEffect(() => {
    if (!shouldRunCamera || webcamStatus !== "active") return;
    if (modelsRef.current) {
      setModelState("ready");
      return;
    }
    let cancelled = false;
    setModelState("loading");
    setModelError(null);
    void loadOnnxCubeModels("/models/")
      .then((loaded) => {
        if (cancelled) return;
        modelsRef.current = loaded;
        setModelState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setModelState("error");
        setModelError(
          err instanceof Error
            ? err.message
            : "Could not load ONNX models. Run `npm run setup:onnx`."
        );
      });
    return () => {
      cancelled = true;
    };
  }, [shouldRunCamera, webcamStatus]);

  // Live auto OLL/PLL detection loop
  useEffect(() => {
    if (!shouldRunCamera || webcamStatus !== "active" || modelState !== "ready") {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled) return;
      const models = modelsRef.current;
      const video = videoRef.current;

      if (models && video && video.readyState >= 2) {
        try {
          if (!frameCanvasRef.current) {
            const c = document.createElement("canvas");
            c.width = FRAME_W;
            c.height = FRAME_H;
            frameCanvasRef.current = c;
          }
          if (!cropCanvasRef.current) {
            cropCanvasRef.current = document.createElement("canvas");
          }

          const frameCanvas = frameCanvasRef.current;
          const ctx = frameCanvas.getContext("2d", { willReadFrequently: true });
          if (ctx && drawCoverFrame(ctx, video, FRAME_W, FRAME_H, flipHorizontal)) {
            const found = await findCubeInCanvas(
              models,
              frameCanvas,
              prevCornersRef.current,
              cropCanvasRef.current
            );
            if (cancelled) return;
            prevCornersRef.current = found.corners;
            setDetectedCorners(found.corners);

            if (found.corners) {
              const pixels = ctx.getImageData(0, 0, FRAME_W, FRAME_H);
              const probs = await readCubeStickersOnnx(models, pixels, found.corners);
              if (cancelled) return;

              const inside = insideImage(FRAME_W, FRAME_H, found.corners);
              const obs = decodeObservationToPartialZ2(probs, inside);
              if (obs) {
                setDetectedColors(obs.cellColors);
                const nowMs = Date.now();

                if (obs.seesYellowTop) {
                  const auto = matchAutoLastLayer(
                    obs.partial,
                    lookMode,
                    obs.frontFace
                  );
                  if (auto.status === "matched") {
                    const key = `${auto.stage}:${auto.match.algCase.id}:${auto.match.auf}`;
                    const stab = trackerRef.current.pushFrame({
                      key,
                      valid: true,
                      nowMs,
                    });
                    setLockProgress(stab.progress);
                    if (stab.locked) {
                      setLocked({ stage: auto.stage, match: auto.match });
                      setStatusNote(null);
                      trackerRef.current.markLocked(key, nowMs, 2500, true);
                      setLockProgress(0);
                    }
                  } else if (auto.status === "solved") {
                    const stab = trackerRef.current.pushFrame({
                      key: "SOLVED",
                      valid: true,
                      nowMs,
                    });
                    if (stab.locked) {
                      setLocked(null);
                      setStatusNote("Last layer solved!");
                      trackerRef.current.markLocked("SOLVED", nowMs, 2000, true);
                      setLockProgress(0);
                    }
                  } else {
                    trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                    setLockProgress(0);
                  }
                } else {
                  setLockProgress(0);
                }
              } else {
                setDetectedColors(null);
                setLockProgress(0);
              }
            } else {
              setDetectedColors(null);
              setLockProgress(0);
            }
          }
        } catch {
          // Swallow transient frame decode errors
        }
      }

      if (!cancelled) {
        timer = setTimeout(() => void tick(), 65);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [flipHorizontal, lookMode, modelState, shouldRunCamera, videoRef, webcamStatus]);

  if (!active) return null;

  const pref = locked ? prefById.get(locked.match.algCase.id) : undefined;
  const hasCustomAlg = Boolean(pref?.customAlg && isValidAlg(pref.customAlg));
  const activeAlg = locked
    ? hasCustomAlg
      ? pref!.customAlg!
      : locked.match.algCase.algs[pref?.preferredAlgIndex ?? 0] ??
        locked.match.algCase.algs[0]
    : "";

  return (
    <SurfaceCard
      data-testid="live-alg-guide"
      className="w-full max-w-2xl p-3.5 flex flex-col sm:flex-row items-center gap-4 border-white/15 bg-[#111114]/95"
    >
      {/* Compact live webcam thumbnail */}
      <div className="relative w-40 shrink-0 aspect-[4/3] overflow-hidden rounded-lg bg-[#09090b] border border-white/[0.08]">
        <video
          ref={webcam.videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${
            flipHorizontal ? "scale-x-[-1]" : ""
          } ${webcamStatus === "active" ? "opacity-100" : "opacity-0"}`}
        />

        {webcamStatus === "active" && (
          <DetectedCubeOverlaySvg
            width={FRAME_W}
            height={FRAME_H}
            corners={detectedCorners}
            cellColors={detectedColors}
            locked={Boolean(locked)}
            lockProgress={lockProgress}
            lockRequired={trackerRef.current.requiredFrames}
          />
        )}

        {webcamStatus === "active" && modelState === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <Loader2 className="h-4 w-4 animate-spin text-zinc-300" />
          </div>
        )}

        {webcamStatus !== "active" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center bg-[#09090b]/85">
            <Camera className="h-4 w-4 text-zinc-500" />
            <span className="text-[10px] text-zinc-400">
              {paused
                ? "Paused"
                : webcamStatus === "starting"
                  ? "Starting..."
                  : "Camera off"}
            </span>
          </div>
        )}
      </div>

      {/* High-contrast OLL / PLL alg readout */}
      <div className="flex-1 min-w-0 w-full space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge tone="emerald">Auto OLL / PLL</StatusBadge>
            {locked && (
              <>
                <StatusBadge>{locked.stage}</StatusBadge>
                {hasCustomAlg ? (
                  <StatusBadge tone="amber">Custom</StatusBadge>
                ) : (
                  <StatusBadge tone={locked.match.preAuf ? "amber" : "emerald"}>
                    {locked.match.preAufLabel}
                  </StatusBadge>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            <ActionButton
              size="sm"
              variant={flipHorizontal ? "primary" : "ghost"}
              aria-label="Flip live guide camera"
              onClick={(e) => {
                setFlipHorizontal((v) => !v);
                e.currentTarget.blur();
              }}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </ActionButton>
            {locked && (
              <ActionButton
                size="sm"
                variant="ghost"
                aria-label="Clear detected algorithm"
                onClick={(e) => {
                  trackerRef.current.reset();
                  setLocked(null);
                  setStatusNote(null);
                  e.currentTarget.blur();
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </ActionButton>
            )}
          </div>
        </div>

        {webcam.error || modelError ? (
          <p role="alert" className="text-xs text-red-400">
            {webcam.error ?? modelError}
          </p>
        ) : locked ? (
          <div className="space-y-1">
            <div
              data-testid="live-guide-case"
              className="text-sm font-semibold text-zinc-200"
            >
              {locked.match.algCase.name}
            </div>
            <p
              data-testid="live-guide-alg"
              className="font-mono text-lg md:text-xl font-medium text-white tracking-wide break-words"
            >
              {activeAlg}
            </p>
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            {statusNote ??
              "Flash Yellow top + 2 sides toward the camera mid-solve — detects OLL or PLL automatically."}
          </p>
        )}
      </div>
    </SurfaceCard>
  );
}
