"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  Loader2,
  RotateCcw,
  ShieldAlert,
  SwitchCamera,
  X,
} from "lucide-react";
import { DetectedCubeOverlaySvg } from "@/components/scanner/DetectedCubeOverlaySvg";
import { ScrambleDiffNetSvg } from "@/components/timer/ScrambleDiffNetSvg";
import { ActionButton, CustomSelect, StatusBadge } from "@/components/ui/primitives";
import { useWebcam } from "@/hooks/useWebcam";
import { CubeAccumulator } from "@/lib/vision/accumulator";
import { drawCoverFrame } from "@/lib/vision/canvas";
import type { CubeColorName } from "@/lib/vision/color";
import {
  FACES_ORDER,
  hasBalancedFaceAreas,
  insideImage,
  type Point,
} from "@/lib/vision/onnxCube";
import {
  findCubeInCanvas,
  loadOnnxCubeModels,
  readCubeStickersOnnx,
  type OnnxCubeModels,
  type OnnxLoadProgress,
} from "@/lib/vision/onnxRunner";
import {
  verifyScannedScramble,
  type ScrambleVerificationResult,
} from "@/lib/vision/verifyScramble";
import type { FaceColor } from "@/types/cube";

const FRAME_W = 640;
const FRAME_H = 480;
const MISMATCH_CONFIRM_FRAMES = 12;

const EMPTY_COVERAGE: Record<FaceColor, boolean> = {
  U: false,
  R: false,
  F: false,
  D: false,
  L: false,
  B: false,
};

interface ScrambleVerifyModalProps {
  open: boolean;
  scramble: string;
  onVerified: () => void;
  onMismatch?: () => void;
  onClose: () => void;
}

export function ScrambleVerifyModal({
  open,
  scramble,
  onVerified,
  onMismatch,
  onClose,
}: ScrambleVerifyModalProps) {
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
  const [loadProgress, setLoadProgress] = useState<OnnxLoadProgress | null>(null);
  const [detectedCorners, setDetectedCorners] = useState<Point[] | null>(null);
  const [detectedColors, setDetectedColors] = useState<(CubeColorName | null)[] | null>(
    null
  );
  const [coverage, setCoverage] = useState<Record<FaceColor, boolean>>(EMPTY_COVERAGE);
  const [liveHint, setLiveHint] = useState<string | null>(null);
  const [result, setResult] = useState<ScrambleVerificationResult | null>(null);

  const modelsRef = useRef<OnnxCubeModels | null>(null);
  const accRef = useRef<CubeAccumulator>(
    new CubeAccumulator({
      minFaceletFrames: 5,
      minCenterProb: 0.6,
      minPosterior: 0.75,
    })
  );
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevCornersRef = useRef<Point[] | null>(null);
  const mismatchStreakRef = useRef(0);
  const wasOpenRef = useRef(false);
  const onVerifiedRef = useRef(onVerified);
  const onMismatchRef = useRef(onMismatch);

  useEffect(() => {
    onVerifiedRef.current = onVerified;
  }, [onVerified]);

  useEffect(() => {
    onMismatchRef.current = onMismatch;
  }, [onMismatch]);

  const handleClose = useCallback(() => {
    stopWebcam();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    onClose();
  }, [onClose, stopWebcam]);

  const resetAndStart = useCallback(() => {
    accRef.current.reset();
    prevCornersRef.current = null;
    mismatchStreakRef.current = 0;
    setCoverage(EMPTY_COVERAGE);
    setDetectedCorners(null);
    setDetectedColors(null);
    setLiveHint(null);
    setModelError(null);
    setResult(null);
    void startWebcam();
  }, [startWebcam]);

  // Open/close lifecycle: auto-start camera on open, stop cleanly on close (skip initial mount when closed)
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        stopWebcam();
        wasOpenRef.current = false;
      }
      return;
    }
    wasOpenRef.current = true;
    accRef.current.reset();
    prevCornersRef.current = null;
    mismatchStreakRef.current = 0;
    setCoverage(EMPTY_COVERAGE);
    setDetectedCorners(null);
    setDetectedColors(null);
    setLiveHint(null);
    setModelError(null);
    setResult(null);
    void startWebcam();
    return () => {
      stopWebcam();
    };
  }, [open, scramble, startWebcam, stopWebcam]);

  // Escape-to-close keyboard handler
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose, open]);

  // Load ONNX models only after camera is active (keeps headless E2E free of fetch errors)
  useEffect(() => {
    if (!open || webcamStatus !== "active") return;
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
  }, [open, webcamStatus]);

  // Live 6-face accumulation loop
  useEffect(() => {
    if (!open || webcamStatus !== "active" || modelState !== "ready" || result !== null) {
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
              if (!hasBalancedFaceAreas(found.corners, 0.25)) {
                setDetectedColors(null);
                setLiveHint("Angle the cube so all 3 faces are clearly visible.");
              } else {
                const pixels = ctx.getImageData(0, 0, FRAME_W, FRAME_H);
                const probs = await readCubeStickersOnnx(models, pixels, found.corners);
                if (cancelled) return;

                const inside = insideImage(FRAME_W, FRAME_H, found.corners);
                const obs = accRef.current.pushFrame(probs, inside);
                if (obs) {
                  setDetectedColors(obs.cellColors);
                  setCoverage(accRef.current.getSampledFaceCoverage());

                  const fullState = accRef.current.getBalancedFullStateWca();
                  if (fullState) {
                    const verification = verifyScannedScramble(fullState, scramble);
                    if (verification.matched) {
                      mismatchStreakRef.current = 0;
                      setResult(verification);
                      stopWebcam();
                      onVerifiedRef.current();
                      return;
                    }
                    // Patient mismatch: keep refining across ~1s so glare or mid-turn readings can self-correct
                    mismatchStreakRef.current += 1;
                    setLiveHint(
                      "Checking stickers — hold steady or tilt slightly to clear glare..."
                    );
                    if (mismatchStreakRef.current >= MISMATCH_CONFIRM_FRAMES) {
                      setResult(verification);
                      stopWebcam();
                      onMismatchRef.current?.();
                      return;
                    }
                  } else {
                    mismatchStreakRef.current = 0;
                    setLiveHint(null);
                  }
                } else {
                  setDetectedColors(null);
                }
              }
            } else {
              setDetectedColors(null);
            }
          }
        } catch {
          // Swallow transient frame decode errors without crashing loop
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
  }, [flipHorizontal, modelState, open, result, scramble, stopWebcam, videoRef, webcamStatus]);

  if (!open) return null;

  const lockedCount = FACES_ORDER.filter((f) => coverage[f]).length;

  return (
    <div
      className="anim-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Verify scramble"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="anim-modal w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111114] border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-zinc-100">Verify scramble</h2>
            <StatusBadge tone={result?.matched ? "emerald" : result ? "red" : "neutral"}>
              {result?.matched
                ? "Verified"
                : result
                  ? `${result.diffIndices.length} diff`
                  : `${lockedCount}/6 faces`}
            </StatusBadge>
          </div>
          <button
            type="button"
            aria-label="Close verify modal"
            onClick={handleClose}
            className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="surface-inset rounded-lg px-3 py-2 text-center font-mono text-xs text-zinc-300 break-words">
            {scramble}
          </div>

          {result ? (
            result.matched ? (
              <div className="py-6 flex flex-col items-center gap-3 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-zinc-100">Scramble matches!</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    All 54 stickers verified in WCA orientation (White top, Green front).
                  </p>
                </div>
                <ActionButton variant="primary" onClick={handleClose}>
                  Done — ready to solve
                </ActionButton>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-lg bg-red-500/10 border border-red-500/25 px-3 py-2 text-xs text-red-300">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>
                    Mismatch on {result.diffFaces.join(", ")} ({result.diffIndices.length}{" "}
                    stickers). Check White-top / Green-front scramble orientation.
                  </span>
                </div>
                <ScrambleDiffNetSvg
                  expected={result.expected}
                  scanned={result.scanned}
                  diffIndices={result.diffIndices}
                />
                <div className="flex justify-end gap-2">
                  <ActionButton variant="ghost" onClick={handleClose}>
                    Close
                  </ActionButton>
                  <ActionButton variant="primary" onClick={resetAndStart}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Rescan</span>
                  </ActionButton>
                </div>
              </div>
            )
          ) : (
            <>
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#09090b] border border-white/[0.08]">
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
                    locked={false}
                    lockProgress={lockedCount}
                    lockRequired={6}
                  />
                )}

                {webcamStatus === "active" && modelState === "loading" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/70 px-6 text-center text-xs text-zinc-200">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>{loadProgress?.label ?? "Loading 3×3 AI models..."}</span>
                    {loadProgress && (
                      <div className="w-44 h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-[width] duration-150"
                          style={{ width: `${loadProgress.percent}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {webcamStatus !== "active" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#09090b]/85">
                    <Camera className="h-7 w-7 text-zinc-500" />
                    {webcam.error || modelError ? (
                      <p role="alert" className="max-w-sm text-xs text-red-400">
                        {webcam.error ?? modelError}
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        {webcamStatus === "starting"
                          ? "Starting webcam..."
                          : "Enable your webcam to verify all 6 faces in 2 opposite corners."}
                      </p>
                    )}
                    <ActionButton
                      size="sm"
                      variant="primary"
                      disabled={webcamStatus === "starting"}
                      onClick={resetAndStart}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Retry camera</span>
                    </ActionButton>
                  </div>
                )}
              </div>

              {/* 6-face progress pills & camera controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  {FACES_ORDER.map((face) => (
                    <span
                      key={face}
                      className={`px-2 py-0.5 rounded border ${
                        coverage[face]
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-zinc-900 text-zinc-500 border-white/10"
                      }`}
                    >
                      {face}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {webcam.devices.length > 1 && (
                    <CustomSelect
                      ariaLabel="Select webcam"
                      align="right"
                      value={webcam.activeDeviceId}
                      onChange={(id) => void webcam.switchDevice(id)}
                      options={webcam.devices.map((d, idx) => ({
                        value: d.deviceId,
                        label: d.label || `Camera ${idx + 1}`,
                      }))}
                      className="max-w-[180px]"
                    />
                  )}
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    aria-label="Switch front or rear camera"
                    onClick={() => void webcam.toggleFacingMode()}
                  >
                    <SwitchCamera className="h-3.5 w-3.5" />
                    <span>{webcam.facingMode === "environment" ? "Rear" : "Front"}</span>
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant={flipHorizontal ? "primary" : "ghost"}
                    onClick={() => setFlipHorizontal((v) => !v)}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    <span>Flip</span>
                  </ActionButton>
                  <ActionButton size="sm" variant="ghost" onClick={resetAndStart}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </ActionButton>
                </div>
              </div>

              {modelError && webcamStatus === "active" && (
                <p role="alert" className="text-xs text-red-400">
                  {modelError}
                </p>
              )}

              <p className="text-xs text-zinc-400">
                {liveHint ?? (
                  <>
                    Hold your cube in view and show any{" "}
                    <span className="text-zinc-200">two opposite corners</span> (all 6
                    faces lock automatically).
                  </>
                )}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
