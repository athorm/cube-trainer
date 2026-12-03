"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Box, Camera, FlipHorizontal2, Loader2, RotateCcw, SwitchCamera } from "lucide-react";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import { DetectedCubeOverlaySvg } from "@/components/scanner/DetectedCubeOverlaySvg";
import {
  ActionButton,
  CustomSelect,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { useWebcam } from "@/hooks/useWebcam";
import { isCube3DInteracting } from "@/lib/cube/cube3dActivity";
import { isValidAlg } from "@/lib/cube/engine";
import { db } from "@/lib/db";
import { drawCoverFrame } from "@/lib/vision/canvas";
import type { CubeColorName } from "@/lib/vision/color";
import {
  buildCameraMatched3DPlayback,
  canAdvanceAutoStage,
  classifyAutoStage,
  decodeObservationToPartialZ2,
  insideImage,
  matchAutoLastLayer,
  type AutoGuideStage,
  type PartialCubeZ2,
  type Point,
  type SideFace,
} from "@/lib/vision/onnxCube";
import {
  findCubeInCanvas,
  loadOnnxCubeModels,
  readCubeStickersOnnx,
  type OnnxCubeModels,
  type OnnxLoadProgress,
} from "@/lib/vision/onnxRunner";
import type { PreAuf, ScannedMatch } from "@/lib/vision/recognize";
import {
  AutoRearmGate,
  StabilityTracker,
  type RearmState,
} from "@/lib/vision/stability";
import { useSettingsStore } from "@/store/settings";
import type { UserAlgPref } from "@/types/cube";

const FRAME_W = 640;
const FRAME_H = 480;
const EMPTY_PREFS: UserAlgPref[] = [];

const FRONT_COLOR_NAME: Record<SideFace, string> = {
  F: "Green",
  R: "Orange",
  B: "Blue",
  L: "Red",
};

function formatTopTurnInstruction(preAuf: PreAuf, frontFace: SideFace): string {
  const front = FRONT_COLOR_NAME[frontFace];
  switch (preAuf) {
    case "":
      return `Hold Yellow on top, ${front} in front — ready`;
    case "U":
      return `Keep ${front} in front, turn top clockwise (U) first`;
    case "U'":
      return `Keep ${front} in front, turn top counter-clockwise (U') first`;
    case "U2":
      return `Keep ${front} in front, turn top 180° (U2) first`;
  }
}

interface LockedAutoMatch {
  stage: "OLL" | "PLL";
  guideStage: AutoGuideStage;
  frontFace: SideFace;
  match: ScannedMatch;
  observedPartial: PartialCubeZ2;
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
  const [showMobile3d, setShowMobile3d] = useState(true);
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">(
    "idle"
  );
  const [modelError, setModelError] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState<OnnxLoadProgress | null>(null);
  const [detectedCorners, setDetectedCorners] = useState<Point[] | null>(null);
  const [detectedColors, setDetectedColors] = useState<(CubeColorName | null)[] | null>(
    null
  );
  const [lockProgress, setLockProgress] = useState(0);
  const [lockRequired, setLockRequired] = useState(3);
  const [gateState, setGateState] = useState<RearmState>("ready");
  const [locked, setLocked] = useState<LockedAutoMatch | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const modelsRef = useRef<OnnxCubeModels | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevCornersRef = useRef<Point[] | null>(null);
  const trackerRef = useRef(new StabilityTracker(3));
  const rearmGateRef = useRef(new AutoRearmGate());
  const currentStageRef = useRef<AutoGuideStage | null>(null);
  const wasRunningCamRef = useRef(false);

  const prefsList = useLiveQuery(() => db.algPrefs.toArray(), []) ?? EMPTY_PREFS;
  const prefById = useMemo(
    () => new Map(prefsList.map((p) => [p.caseId, p])),
    [prefsList]
  );

  const clearLock = useCallback(() => {
    trackerRef.current.reset();
    rearmGateRef.current.reset();
    currentStageRef.current = null;
    setGateState("ready");
    setLocked(null);
    setLockProgress(0);
    setLockRequired(trackerRef.current.requiredFrames);
    setStatusNote(null);
  }, []);

  // Clear stale case automatically when a new solve starts
  useEffect(() => {
    clearLock();
  }, [clearLock, resetKey]);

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
    void loadOnnxCubeModels("/models/", (p) => {
      if (!cancelled) setLoadProgress(p);
    })
      .then((loaded) => {
        if (cancelled) return;
        modelsRef.current = loaded;
        rearmGateRef.current = new AutoRearmGate({
          overrideFrames: loaded.backend === "wasm" ? 3 : 6,
        });
        setModelState("ready");
        setLoadProgress(null);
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

  // Live auto OLL -> PLL detection loop with one-way stage lock
  useEffect(() => {
    if (!shouldRunCamera || webcamStatus !== "active" || modelState !== "ready") {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let consecutiveErrors = 0;

    const tick = async () => {
      if (cancelled) return;
      const models = modelsRef.current;
      const video = videoRef.current;

      // Yield main thread completely while user is dragging or playing the 3D cube on mobile WASM
      if (models?.backend === "wasm" && isCube3DInteracting()) {
        timer = setTimeout(() => void tick(), 120);
        return;
      }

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
            consecutiveErrors = 0;
            prevCornersRef.current = found.corners;
            setDetectedCorners(found.corners);

            const nowMs = Date.now();
            const presence = rearmGateRef.current.reportPresence(
              Boolean(found.corners),
              nowMs
            );
            if (presence.justRearmed) {
              trackerRef.current.reset();
              currentStageRef.current = null;
              setGateState("rearmed");
              setLockProgress(0);
              setLockRequired(trackerRef.current.requiredFrames);
              setStatusNote("Ready for next cube");
            }

            if (found.corners) {
              const pixels = ctx.getImageData(0, 0, FRAME_W, FRAME_H);
              const probs = await readCubeStickersOnnx(models, pixels, found.corners);
              if (cancelled) return;

              const inside = insideImage(FRAME_W, FRAME_H, found.corners);
              const obs = decodeObservationToPartialZ2(probs, inside);
              if (obs) {
                setDetectedColors(obs.cellColors);

                if (obs.seesYellowTop) {
                  const auto = matchAutoLastLayer(
                    obs.partial,
                    lookMode,
                    obs.frontFace
                  );
                  if (auto.status === "matched") {
                    const nextGuideStage = classifyAutoStage(
                      auto.stage,
                      auto.match.algCase.group
                    );
                    const key = `${nextGuideStage}:${auto.match.algCase.id}:${auto.match.auf}`;
                    const applyMatch = () => {
                      currentStageRef.current = nextGuideStage;
                      rearmGateRef.current.markLocked(key, nowMs);
                      trackerRef.current.reset();
                      setGateState("locked");
                      setLocked({
                        stage: auto.stage,
                        guideStage: nextGuideStage,
                        frontFace: obs.frontFace ?? "F",
                        match: auto.match,
                        observedPartial: [...obs.partial],
                      });
                      setStatusNote(null);
                      setLockProgress(0);
                      setLockRequired(trackerRef.current.requiredFrames);
                    };

                    if (canAdvanceAutoStage(currentStageRef.current, nextGuideStage)) {
                      const stab = trackerRef.current.pushFrame({
                        key,
                        valid: true,
                        nowMs,
                      });
                      setLockRequired(stab.required);
                      setLockProgress(stab.progress);
                      if (stab.locked) applyMatch();
                    } else if (rearmGateRef.current.state === "locked") {
                      const stab = rearmGateRef.current.pushInFrameOverride({
                        key,
                        valid: true,
                        nowMs,
                      });
                      setLockRequired(stab.required);
                      setLockProgress(stab.progress);
                      if (stab.locked) applyMatch();
                    } else {
                      setLockProgress(0);
                    }
                  } else if (
                    auto.status === "solved" &&
                    canAdvanceAutoStage(currentStageRef.current, "SOLVED")
                  ) {
                    const stab = trackerRef.current.pushFrame({
                      key: "SOLVED",
                      valid: true,
                      nowMs,
                    });
                    setLockRequired(stab.required);
                    setLockProgress(stab.progress);
                    if (stab.locked) {
                      currentStageRef.current = null;
                      rearmGateRef.current.reset();
                      trackerRef.current.reset();
                      setGateState("ready");
                      setLocked(null);
                      setStatusNote("Last layer solved!");
                      setLockProgress(0);
                      setLockRequired(trackerRef.current.requiredFrames);
                    }
                  } else {
                    trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                    rearmGateRef.current.pushInFrameOverride({
                      key: "",
                      valid: false,
                      nowMs,
                    });
                    setLockProgress(0);
                  }
                } else {
                  trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                  rearmGateRef.current.pushInFrameOverride({
                    key: "",
                    valid: false,
                    nowMs,
                  });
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
        } catch (err) {
          consecutiveErrors += 1;
          if (consecutiveErrors === 3 && !cancelled) {
            setStatusNote(
              `AI frame error: ${err instanceof Error ? err.message : "inference failed"}`
            );
          }
        }
      }

      if (!cancelled) {
        const isWasm = modelsRef.current?.backend === "wasm";
        const delayMs = isWasm
          ? rearmGateRef.current.state === "locked"
            ? 320
            : 180
          : 65;
        timer = setTimeout(() => void tick(), delayMs);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [flipHorizontal, lookMode, modelState, shouldRunCamera, videoRef, webcamStatus]);

  const pref = locked ? prefById.get(locked.match.algCase.id) : undefined;
  const hasCustomAlg = Boolean(pref?.customAlg && isValidAlg(pref.customAlg));
  const activeAlg = locked
    ? hasCustomAlg
      ? pref!.customAlg!
      : locked.match.algCase.algs[pref?.preferredAlgIndex ?? 0] ??
        locked.match.algCase.algs[0]
    : "";
  const playback3D = useMemo(() => {
    if (!locked) return { setupAlg: "", playAlg: "", postAuf: "" as PreAuf };
    return buildCameraMatched3DPlayback({
      frontFace: locked.frontFace,
      activeAlg,
      preAuf: locked.match.preAuf,
      caseSet: locked.match.algCase.set,
      observedPartial: locked.observedPartial,
      hasCustomAlg,
    });
  }, [activeAlg, hasCustomAlg, locked]);

  if (!active) return null;

  return (
    <SurfaceCard
      data-testid="live-alg-guide"
      className="anim-panel w-full max-w-5xl p-3 md:p-4 border-white/15 bg-[#111114]/95"
    >
      <div className="flex flex-col gap-3 md:grid md:grid-cols-12 md:gap-4 md:items-center">
        {/* Mobile compact 1-line header above camera */}
        <div className="flex md:hidden items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <StatusBadge tone="emerald">Auto OLL → PLL</StatusBadge>
            {locked && <StatusBadge>{locked.stage}</StatusBadge>}
            {locked && hasCustomAlg && <StatusBadge tone="amber">Custom</StatusBadge>}
          </div>
          {locked ? (
            <span className="text-sm font-semibold text-zinc-100 truncate">
              {locked.match.algCase.name}
            </span>
          ) : (
            <span className="text-xs text-zinc-400 truncate">
              {statusNote ?? "Show Yellow top + 2 sides"}
            </span>
          )}
        </div>

        {/* Left: Comfortable 270px camera on mobile, 4-col feed on desktop */}
        <div className="w-full max-w-[270px] mx-auto md:max-w-none md:mx-0 md:col-span-4 space-y-2">
          <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg bg-[#09090b] border border-white/[0.08]">
            <video
              ref={webcam.videoRef}
              autoPlay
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
                locked={gateState === "locked" && lockProgress === 0}
                lockProgress={lockProgress}
                lockRequired={lockRequired}
              />
            )}

            {webcamStatus === "active" && modelState === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/70 text-xs text-zinc-200 text-center px-3">
                <Loader2 className="h-5 w-5 animate-spin text-zinc-300" />
                <span className="leading-tight">
                  {loadProgress
                    ? loadProgress.phase === "initializing"
                      ? "Initializing AI..."
                      : `Downloading AI · ${loadProgress.percent}%`
                    : "Loading AI..."}
                </span>
                {loadProgress && (
                  <div className="w-32 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-[width] duration-150"
                      style={{ width: `${loadProgress.percent}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {webcamStatus !== "active" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-4 text-center bg-[#09090b]/85">
                <Camera className="h-6 w-6 text-zinc-500" />
                <span className="text-xs text-zinc-400 leading-tight">
                  {paused
                    ? "Paused while Verify is open"
                    : webcamStatus === "starting"
                      ? "Starting camera..."
                      : "Camera inactive"}
                </span>
              </div>
            )}
          </div>

          {/* Desktop camera controls stay under desktop video */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <ActionButton
                size="sm"
                variant="ghost"
                aria-label="Switch front or rear camera"
                onClick={(e) => {
                  void webcam.toggleFacingMode();
                  e.currentTarget.blur();
                }}
              >
                <SwitchCamera className="h-3.5 w-3.5" />
                <span>{webcam.facingMode === "environment" ? "Rear" : "Front"}</span>
              </ActionButton>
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
                <span>Flip</span>
              </ActionButton>
              <ActionButton
                size="sm"
                variant="ghost"
                aria-label="Rescan current stage"
                onClick={(e) => {
                  clearLock();
                  e.currentTarget.blur();
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Rescan</span>
              </ActionButton>
            </div>

            {webcam.devices.length > 1 && (
              <CustomSelect
                ariaLabel="Select live guide webcam"
                align="right"
                value={webcam.activeDeviceId}
                onChange={(id) => void webcam.switchDevice(id)}
                options={webcam.devices.map((d, idx) => ({
                  value: d.deviceId,
                  label: d.label || `Camera ${idx + 1}`,
                }))}
                className="max-w-[175px]"
              />
            )}
          </div>
        </div>

        {/* Center: Desktop OLL / PLL alg & holding direction */}
        <div className="hidden md:block md:col-span-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge tone="emerald">Auto OLL → PLL</StatusBadge>
            {locked && <StatusBadge>{locked.stage}</StatusBadge>}
            {locked && hasCustomAlg && <StatusBadge tone="amber">Custom</StatusBadge>}
          </div>

          {webcam.error || modelError ? (
            <p role="alert" className="text-xs text-red-400">
              {webcam.error ?? modelError}
            </p>
          ) : locked ? (
            <div className="space-y-2.5">
              <div
                data-testid="live-guide-case"
                className="text-lg font-semibold text-zinc-100 truncate"
              >
                {locked.match.algCase.name}
              </div>

              {!hasCustomAlg && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                    locked.match.preAuf
                      ? "bg-amber-500/10 text-amber-200 border-amber-500/25"
                      : "bg-emerald-500/10 text-emerald-200 border-emerald-500/25"
                  }`}
                >
                  {formatTopTurnInstruction(locked.match.preAuf, locked.frontFace)}
                </div>
              )}

              <div className="surface-inset rounded-lg px-3.5 py-3">
                <p
                  data-testid="live-guide-alg"
                  className="font-mono text-xl font-medium text-white tracking-wide break-words"
                >
                  {activeAlg}
                </p>
              </div>

              <p className="text-[11px] text-zinc-500">
                {locked.guideStage === "PLL"
                  ? "Locked on PLL while you execute. Finish the cube or click Rescan."
                  : locked.guideStage === "EOLL"
                    ? "Locked while you orient edges — advances automatically once Yellow cross is done."
                    : "Locked on OLL while you execute — advances automatically to PLL once top is all Yellow."}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 py-4">
              <p className="text-sm font-medium text-zinc-200">
                {statusNote ?? "Ready for last layer"}
              </p>
              <p className="text-xs text-zinc-400 leading-snug">
                Finish F2L, then show Yellow on top + 2 side faces. Locks your OLL alg
                steady while you turn, then automatically advances to PLL once the top is
                all Yellow.
              </p>
            </div>
          )}
        </div>

        {/* Mobile error banner */}
        {(webcam.error || modelError) && (
          <p role="alert" className="md:hidden text-xs text-red-400">
            {webcam.error ?? modelError}
          </p>
        )}

        {/* Mobile full-width holding hint & algorithm (no cramped strip beside thumbnail) */}
        {locked && !(webcam.error || modelError) && (
          <div className="md:hidden space-y-2">
            {!hasCustomAlg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                  locked.match.preAuf
                    ? "bg-amber-500/10 text-amber-200 border-amber-500/25"
                    : "bg-emerald-500/10 text-emerald-200 border-emerald-500/25"
                }`}
              >
                {formatTopTurnInstruction(locked.match.preAuf, locked.frontFace)}
              </div>
            )}

            <div className="surface-inset rounded-lg px-3.5 py-2.5">
              <p className="font-mono text-base font-medium text-white tracking-wide break-words">
                {activeAlg}
              </p>
            </div>
          </div>
        )}

        {/* Mobile compact camera controls bar (wraps cleanly, zero overflow) */}
        <div className="flex md:hidden flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-1">
            <ActionButton
              size="sm"
              variant="ghost"
              aria-label="Switch front or rear camera"
              onClick={(e) => {
                void webcam.toggleFacingMode();
                e.currentTarget.blur();
              }}
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              <span>{webcam.facingMode === "environment" ? "Rear" : "Front"}</span>
            </ActionButton>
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
              <span>Flip</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="ghost"
              aria-label="Rescan current stage"
              onClick={(e) => {
                clearLock();
                e.currentTarget.blur();
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Rescan</span>
            </ActionButton>
          </div>

          {(webcam.devices.length > 1 || locked) && (
            <div className="flex w-full items-center justify-between gap-2">
              {webcam.devices.length > 1 ? (
                <CustomSelect
                  ariaLabel="Select live guide webcam"
                  align="left"
                  value={webcam.activeDeviceId}
                  onChange={(id) => void webcam.switchDevice(id)}
                  options={webcam.devices.map((d, idx) => ({
                    value: d.deviceId,
                    label: d.label || `Camera ${idx + 1}`,
                  }))}
                  className="flex-1 min-w-0 max-w-[200px]"
                />
              ) : (
                <span />
              )}

              {locked && (
                <ActionButton
                  size="sm"
                  variant={showMobile3d ? "default" : "ghost"}
                  onClick={(e) => {
                    setShowMobile3d((v) => !v);
                    e.currentTarget.blur();
                  }}
                  className="shrink-0"
                >
                  <Box className="h-3.5 w-3.5" />
                  <span>{showMobile3d ? "Hide 3D" : "Show 3D"}</span>
                </ActionButton>
              )}
            </div>
          )}
        </div>

        {/* Right: 3D cube — always shown on desktop; on mobile only shown when locked & expanded */}
        <div
          className={`${
            locked && showMobile3d ? "flex" : "hidden md:flex"
          } md:col-span-4 flex-col items-center gap-1.5`}
        >
          <div className="w-full h-[245px] md:h-[290px] surface-inset rounded-xl p-2 flex items-center justify-center">
            {locked ? (
              <TwistyPlayer
                alg={playback3D.playAlg}
                setupAlg={playback3D.setupAlg}
                visualization="3D"
                controlPanel="bottom-row"
                cfopYellowTop
                className="w-full h-full"
              />
            ) : (
              <span className="text-[11px] text-zinc-500 text-center px-3">
                3D cube preview appears when OLL or PLL locks
              </span>
            )}
          </div>
          {locked && (
            <span className="text-[11px] text-zinc-400 text-center">
              Match this orientation ({FRONT_COLOR_NAME[locked.frontFace]} in front)
            </span>
          )}
        </div>
      </div>
    </SurfaceCard>
  );
}
