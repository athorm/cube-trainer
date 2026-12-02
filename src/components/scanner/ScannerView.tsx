"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import { DetectedCubeOverlaySvg } from "@/components/scanner/DetectedCubeOverlaySvg";
import { F2lPieceEditor } from "@/components/scanner/F2lPieceEditor";
import {
  StickerEditor,
  type OllStickers,
  type PllStickers,
} from "@/components/scanner/StickerEditor";
import {
  ActionButton,
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { useWebcam } from "@/hooks/useWebcam";
import {
  applyMoves,
  getStateFromMoves,
  invertMoves,
  isValidAlg,
} from "@/lib/cube/engine";
import type { F2lCornerPose, F2lEdgePose } from "@/lib/cube/fingerprints";
import { db, upsertAlgPref } from "@/lib/db";
import { CubeAccumulator } from "@/lib/vision/accumulator";
import { drawCoverFrame } from "@/lib/vision/canvas";
import type { CubeColorName } from "@/lib/vision/color";
import {
  canAdvanceAutoStage,
  classifyAutoStage,
  decodeObservationToPartialZ2,
  insideImage,
  matchAutoLastLayer,
  matchPartialCube,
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
} from "@/lib/vision/onnxRunner";
import {
  recognizeF2LPose,
  recognizeScannedEOLL,
  recognizeScannedF2L,
  recognizeScannedOLL,
  recognizeScannedPLL,
  type ScannedMatch,
  type ScannerMode,
} from "@/lib/vision/recognize";
import { StabilityTracker } from "@/lib/vision/stability";
import { useSettingsStore } from "@/store/settings";
import type { LearnedStatus, UserAlgPref } from "@/types/cube";

const FRAME_W = 640;
const FRAME_H = 480;
const EMPTY_PREFS: UserAlgPref[] = [];
const EMPTY_LOW_CONF = new Set<string>();

const INITIAL_PLL: PllStickers = {
  frontTop3: ["green", "green", "green"],
  rightTop3: ["orange", "orange", "orange"],
};

const INITIAL_OLL: OllStickers = {
  u9: [
    "green", "yellow", "green",
    "yellow", "yellow", "yellow",
    "green", "yellow", "green",
  ],
  frontTop3: ["green", "green", "green"],
  rightTop3: ["green", "green", "green"],
  backTop3: ["green", "green", "green"],
  leftTop3: ["green", "green", "green"],
};

const INITIAL_F2L_CORNER: F2lCornerPose = { slot: "DFR", ori: 0 };
const INITIAL_F2L_EDGE: F2lEdgePose = { slot: "FR", ori: 0 };

const SLOT_COLOR_LABEL: Record<SideFace, string> = {
  F: "Green / Orange",
  R: "Orange / Blue",
  B: "Blue / Red",
  L: "Red / Green",
};

function partialToPllStickers(
  partial: PartialCubeZ2,
  frontFace: SideFace | null
): PllStickers | null {
  const pair: [SideFace, SideFace] =
    frontFace === "R"
      ? ["R", "B"]
      : frontFace === "B"
        ? ["B", "L"]
        : frontFace === "L"
          ? ["L", "F"]
          : ["F", "R"];
  const idxMap: Record<SideFace, [number, number, number]> = {
    F: [18, 19, 20],
    R: [9, 10, 11],
    B: [45, 46, 47],
    L: [36, 37, 38],
  };
  const f = idxMap[pair[0]].map((i) => partial[i]);
  const r = idxMap[pair[1]].map((i) => partial[i]);
  if (f.some((c) => !c) || r.some((c) => !c)) return null;
  return {
    frontTop3: f as [CubeColorName, CubeColorName, CubeColorName],
    rightTop3: r as [CubeColorName, CubeColorName, CubeColorName],
  };
}

const AUF_MOVES = ["", "U", "U2", "U'"] as const;

function ollStickersFromMatch(match: ScannedMatch): OllStickers {
  const base = getStateFromMoves(invertMoves(match.algCase.algs[0]));
  const state = AUF_MOVES[match.auf]
    ? applyMoves(base, AUF_MOVES[match.auf])
    : base;
  const uColor = state[4];
  const colorOf = (idx: number): CubeColorName =>
    state[idx] === uColor ? "yellow" : "green";
  return {
    u9: Array.from({ length: 9 }, (_, i) => colorOf(i)),
    frontTop3: [colorOf(18), colorOf(19), colorOf(20)],
    rightTop3: [colorOf(9), colorOf(10), colorOf(11)],
    backTop3: [colorOf(45), colorOf(46), colorOf(47)],
    leftTop3: [colorOf(36), colorOf(37), colorOf(38)],
  };
}

export function ScannerView() {
  const { lookMode } = useSettingsStore();
  const webcam = useWebcam();

  const [mode, setMode] = useState<ScannerMode>("AUTO");
  const [autoStage, setAutoStage] = useState<"PLL" | "OLL">("PLL");
  const [flipHorizontal, setFlipHorizontal] = useState(false);

  const [modelState, setModelState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [modelBackend, setModelBackend] = useState<"webgpu" | "wasm" | null>(
    null
  );
  const [modelError, setModelError] = useState<string | null>(null);

  const [detectedCorners, setDetectedCorners] = useState<Point[] | null>(null);
  const [detectedColors, setDetectedColors] = useState<
    (CubeColorName | null)[] | null
  >(null);
  const [lockProgress, setLockProgress] = useState(0);
  const [aiMatch, setAiMatch] = useState<ScannedMatch | null>(null);
  const [manualOverride, setManualOverride] = useState(false);

  const [pllStickers, setPllStickers] = useState<PllStickers>(INITIAL_PLL);
  const [ollStickers, setOllStickers] = useState<OllStickers>(INITIAL_OLL);
  const [f2lCorner, setF2lCorner] = useState<F2lCornerPose>(INITIAL_F2L_CORNER);
  const [f2lEdge, setF2lEdge] = useState<F2lEdgePose>(INITIAL_F2L_EDGE);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const modelsRef = useRef<OnnxCubeModels | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevCornersRef = useRef<Point[] | null>(null);
  const trackerRef = useRef(new StabilityTracker(3));
  const autoStageRef = useRef<AutoGuideStage | null>(null);
  const f2lAccRef = useRef<CubeAccumulator>(new CubeAccumulator({ minFaceletFrames: 2 }));
  const f2lLockedSlotRef = useRef<SideFace | null>(null);
  const f2lLockedRef = useRef(false);

  const prefsList = useLiveQuery(() => db.algPrefs.toArray(), []) ?? EMPTY_PREFS;
  const prefById = useMemo(
    () => new Map(prefsList.map((p) => [p.caseId, p])),
    [prefsList]
  );

  const ensureModelsLoaded = useCallback(async () => {
    if (modelsRef.current) return modelsRef.current;
    setModelState("loading");
    setModelError(null);
    try {
      const loaded = await loadOnnxCubeModels("/models/");
      modelsRef.current = loaded;
      setModelBackend(loaded.backend);
      setModelState("ready");
      return loaded;
    } catch (err) {
      setModelState("error");
      setModelError(
        err instanceof Error
          ? err.message
          : "Could not load ONNX models. Run `npm run setup:onnx`."
      );
      return null;
    }
  }, []);

  const resetScan = useCallback(() => {
    trackerRef.current.reset();
    autoStageRef.current = null;
    f2lAccRef.current.reset();
    f2lLockedSlotRef.current = null;
    f2lLockedRef.current = false;
    prevCornersRef.current = null;
    setAiMatch(null);
    setManualOverride(false);
    setLockProgress(0);
    setStatusNote(null);
  }, []);

  async function handleStartCamera() {
    await Promise.all([webcam.start(), ensureModelsLoaded()]);
  }

  // Real-time guide-free ONNX cube detection + sticker reading loop
  useEffect(() => {
    if (webcam.status !== "active" || modelState !== "ready") {
      setDetectedCorners(null);
      setDetectedColors(null);
      setLockProgress(0);
      return;
    }

    let cancelled = false;
    let rafTimer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled) return;
      const models = modelsRef.current;
      const video = webcam.videoRef.current;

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
              const probs = await readCubeStickersOnnx(
                models,
                pixels,
                found.corners
              );
              if (cancelled) return;

              const inside = insideImage(FRAME_W, FRAME_H, found.corners);

              if (mode === "F2L") {
                if (f2lLockedRef.current) {
                  // Frozen after lock until user clicks "Scan next" so alg execution does not poison back-layer stickers
                  const previewObs = decodeObservationToPartialZ2(probs, inside);
                  setDetectedColors(previewObs ? previewObs.cellColors : null);
                } else {
                  const frame = f2lAccRef.current.pushFrame(probs, inside);
                  if (frame) {
                    setDetectedColors(frame.cellColors);
                    const nowMs = Date.now();
                    const targetSlot =
                      f2lLockedSlotRef.current ??
                      (frame.seesYellowTop ? frame.frontFace : null);

                    if (targetSlot) {
                      const stateZ2 = f2lAccRef.current.getStateZ2();
                      const hasUFace = [0, 1, 2, 3, 5, 6, 7, 8].every(
                        (i) => stateZ2[i] !== null
                      );
                      if (!hasUFace) {
                        trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                        setStatusNote(
                          "Hold steady with Yellow on top — reading FR slot..."
                        );
                        setLockProgress(0);
                      } else {
                        const f2lRes = recognizeScannedF2L(stateZ2, targetSlot);
                        if (f2lRes.status === "matched") {
                          const key = `${f2lRes.match.algCase.id}:${f2lRes.match.auf}`;
                          const stab = trackerRef.current.pushFrame({
                            key,
                            valid: true,
                            nowMs,
                          });
                          setLockProgress(stab.progress);
                          if (stab.locked) {
                            f2lLockedRef.current = true;
                            setF2lCorner(f2lRes.corner);
                            setF2lEdge(f2lRes.edge);
                            setAiMatch(f2lRes.match);
                            setManualOverride(false);
                            setStatusNote(
                              `Detected ${f2lRes.match.algCase.name} (${SLOT_COLOR_LABEL[targetSlot]} slot) — click Scan next after executing.`
                            );
                            setLockProgress(0);
                          } else {
                            setStatusNote(
                              `Reading ${f2lRes.match.algCase.name}...`
                            );
                          }
                        } else if (f2lRes.status === "need_back_glimpse") {
                          trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                          f2lLockedSlotRef.current = targetSlot;
                          const sideHint =
                            f2lRes.neededSides.length === 1
                              ? f2lRes.neededSides[0] === "B"
                                ? "back"
                                : "left"
                              : "back / left";
                          setStatusNote(
                            `${SLOT_COLOR_LABEL[targetSlot]} slot locked — tilt slightly to glimpse the ${sideHint} top row.`
                          );
                          setLockProgress(0);
                        } else if (f2lRes.status === "solved") {
                          trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                          f2lLockedSlotRef.current = null;
                          setStatusNote(
                            "Front-right F2L slot is already solved — rotate an unsolved slot to Front-Right."
                          );
                          setLockProgress(0);
                        } else {
                          trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                          setStatusNote(
                            "Target FR corner or edge is in another F2L slot — bring both pieces to U or FR."
                          );
                          setLockProgress(0);
                        }
                      }
                    } else {
                      trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                      setStatusNote(
                        "Hold Yellow on top with your target unsolved F2L slot in Front-Right."
                      );
                      setLockProgress(0);
                    }
                  } else {
                    setDetectedColors(null);
                    setLockProgress(0);
                  }
                }
              } else {
                const obs = decodeObservationToPartialZ2(probs, inside);

                if (obs) {
                  setDetectedColors(obs.cellColors);
                  const nowMs = Date.now();

                  if (mode === "AUTO") {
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
                        if (canAdvanceAutoStage(autoStageRef.current, nextGuideStage)) {
                          const key = `${nextGuideStage}:${auto.match.algCase.id}:${auto.match.auf}`;
                          const stab = trackerRef.current.pushFrame({
                            key,
                            valid: true,
                            nowMs,
                          });
                          setLockProgress(stab.progress);
                          if (stab.locked) {
                            autoStageRef.current = nextGuideStage;
                            setAutoStage(auto.stage);
                            if (auto.stage === "PLL") {
                              const nextPll = partialToPllStickers(
                                obs.partial,
                                obs.frontFace
                              );
                              if (nextPll) setPllStickers(nextPll);
                            } else {
                              setOllStickers(ollStickersFromMatch(auto.match));
                            }
                            setAiMatch(auto.match);
                            setManualOverride(false);
                            setStatusNote(
                              `Detected ${auto.stage}: ${auto.match.algCase.name}`
                            );
                            trackerRef.current.reset();
                            setLockProgress(0);
                          }
                        } else {
                          setLockProgress(0);
                        }
                      } else if (
                        auto.status === "solved" &&
                        canAdvanceAutoStage(autoStageRef.current, "SOLVED")
                      ) {
                        const stab = trackerRef.current.pushFrame({
                          key: "SOLVED",
                          valid: true,
                          nowMs,
                        });
                        if (stab.locked) {
                          autoStageRef.current = null;
                          setStatusNote("Last layer looks solved!");
                          trackerRef.current.reset();
                          setLockProgress(0);
                        }
                      } else {
                        trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                        if (!autoStageRef.current) {
                          setStatusNote(
                            obs.frontFace
                              ? "Hold steady with Yellow on top — auto-detecting OLL / PLL..."
                              : "Show the Yellow top face and two adjacent side faces."
                          );
                        }
                        setLockProgress(0);
                      }
                    } else {
                      trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                      if (!autoStageRef.current) {
                        setStatusNote(
                          "Show the Yellow top face and two side faces (auto-detects OLL or PLL)."
                        );
                      }
                      setLockProgress(0);
                    }
                  } else if (mode === "PLL") {
                    if (obs.seesYellowTop && obs.frontFace) {
                      const match = matchPartialCube(
                        obs.partial,
                        "PLL",
                        lookMode,
                        obs.frontFace
                      );
                      const key = match ? `${match.algCase.id}:${match.auf}` : "";
                      const stab = trackerRef.current.pushFrame({
                        key,
                        valid: Boolean(match),
                        nowMs,
                      });
                      setLockProgress(stab.progress);

                      if (stab.locked && match) {
                        const nextPll = partialToPllStickers(
                          obs.partial,
                          obs.frontFace
                        );
                        if (nextPll) setPllStickers(nextPll);
                        setAiMatch(match);
                        setManualOverride(false);
                        setStatusNote(`Detected ${match.algCase.name}`);
                        trackerRef.current.markLocked(key, nowMs, 2500, true);
                        setLockProgress(0);
                      } else if (!match) {
                        const nextPll = partialToPllStickers(
                          obs.partial,
                          obs.frontFace
                        );
                        const solved =
                          nextPll &&
                          nextPll.frontTop3.every((c) => c === nextPll.frontTop3[0]) &&
                          nextPll.rightTop3.every((c) => c === nextPll.rightTop3[0]);
                        if (solved) {
                          setStatusNote("Last layer looks solved — no PLL needed.");
                        }
                      }
                    } else {
                      setStatusNote("Show the Yellow top face and two side faces.");
                      setLockProgress(0);
                    }
                  } else {
                    // OLL mode: single-glance recognition from Yellow top + any 2 adjacent sides
                    if (obs.seesYellowTop) {
                      const allYellowTop = [0, 1, 2, 3, 5, 6, 7, 8].every(
                        (i) =>
                          obs.partial[i] === "yellow" || obs.partial[i] === "white"
                      );
                      if (allYellowTop) {
                        setStatusNote(
                          "Top face is already Yellow — switch to PLL to scan the last layer."
                        );
                        setLockProgress(0);
                      } else {
                        const match = matchPartialCube(
                          obs.partial,
                          "OLL",
                          lookMode,
                          obs.frontFace
                        );
                        const key = match ? `${match.algCase.id}:${match.auf}` : "";
                        const stab = trackerRef.current.pushFrame({
                          key,
                          valid: Boolean(match),
                          nowMs,
                        });
                        setLockProgress(stab.progress);

                        if (stab.locked && match) {
                          setOllStickers(ollStickersFromMatch(match));
                          setAiMatch(match);
                          setManualOverride(false);
                          setStatusNote(`Detected ${match.algCase.name}`);
                          trackerRef.current.markLocked(key, nowMs, 2500, true);
                          setLockProgress(0);
                        } else if (!match) {
                          setStatusNote(
                            obs.frontFace
                              ? "Hold steady with Yellow on top — reading OLL pattern..."
                              : "Show the Yellow top face and two adjacent side faces."
                          );
                        }
                      }
                    } else {
                      setStatusNote(
                        "Tilt cube so the Yellow top face and two side faces are visible."
                      );
                      setLockProgress(0);
                    }
                  }
                } else {
                  setDetectedColors(null);
                  setLockProgress(0);
                }
              }
            } else {
              setDetectedColors(null);
              setLockProgress(0);
            }
          }
        } catch {
          // Swallow transient frame decode errors without crashing loop
        }
      }

      if (!cancelled) {
        rafTimer = setTimeout(() => void tick(), 65);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (rafTimer !== null) clearTimeout(rafTimer);
    };
  }, [flipHorizontal, lookMode, mode, modelState, webcam.status, webcam.videoRef]);

  // Manual tap-to-fix match (used when camera is off or user adjusts stickers/pieces)
  const effectiveStickerMode: "PLL" | "OLL" =
    mode === "AUTO" ? autoStage : mode === "OLL" ? "OLL" : "PLL";

  const manualMatch: ScannedMatch | null = useMemo(() => {
    if (mode === "F2L") {
      return recognizeF2LPose(f2lCorner, f2lEdge);
    }
    if (effectiveStickerMode === "PLL") {
      return recognizeScannedPLL(pllStickers.frontTop3, pllStickers.rightTop3);
    }
    const full = recognizeScannedOLL({ ...ollStickers, fromShot2Hold: false });
    if (full) return full;
    if (lookMode === "2look") {
      return recognizeScannedEOLL(ollStickers.u9);
    }
    return null;
  }, [effectiveStickerMode, f2lCorner, f2lEdge, lookMode, mode, ollStickers, pllStickers]);

  const matched = manualOverride ? manualMatch : aiMatch ?? manualMatch;

  const matchedPref = matched ? prefById.get(matched.algCase.id) : undefined;
  const hasCustomAlg = Boolean(
    matchedPref?.customAlg && isValidAlg(matchedPref.customAlg)
  );
  const activeAlg = matched
    ? hasCustomAlg
      ? matchedPref!.customAlg!
      : matched.algCase.algs[matchedPref?.preferredAlgIndex ?? 0] ??
        matched.algCase.algs[0]
    : "";
  const learned: LearnedStatus = matchedPref?.learned ?? "new";

  async function updateLearned(status: LearnedStatus) {
    if (!matched) return;
    await upsertAlgPref({
      caseId: matched.algCase.id,
      preferredAlgIndex: matchedPref?.preferredAlgIndex ?? 0,
      customAlg: matchedPref?.customAlg,
      learned: status,
    });
  }

  return (
    <div className="p-8 max-w-[1280px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-zinc-100">Alg Scanner</h1>
          {modelState === "ready" && modelBackend && (
            <StatusBadge tone="emerald">
              AI tracking ({modelBackend.toUpperCase()})
            </StatusBadge>
          )}
          {modelState === "loading" && (
            <StatusBadge tone="amber">Loading ONNX models...</StatusBadge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl<ScannerMode>
            ariaLabel="Scanner mode"
            value={mode}
            onChange={(next) => {
              setMode(next);
              resetScan();
            }}
            options={[
              { value: "AUTO", label: "Auto · OLL/PLL" },
              { value: "PLL", label: "PLL" },
              { value: "OLL", label: "OLL" },
              { value: "F2L", label: "F2L" },
            ]}
          />

          <ActionButton
            size="sm"
            variant={flipHorizontal ? "primary" : "default"}
            onClick={() => setFlipHorizontal((v) => !v)}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            <span>Flip camera</span>
          </ActionButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Guide-free live webcam + AI tracked 3D skeleton */}
        <SurfaceCard className="lg:col-span-7 p-4 space-y-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#09090b] border border-white/[0.08]">
            <video
              ref={webcam.videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${
                flipHorizontal ? "scale-x-[-1]" : ""
              } ${webcam.status === "active" ? "opacity-100" : "opacity-0"}`}
            />

            {webcam.status === "active" && (
              <DetectedCubeOverlaySvg
                width={FRAME_W}
                height={FRAME_H}
                corners={detectedCorners}
                cellColors={detectedColors}
                locked={Boolean(aiMatch)}
                lockProgress={lockProgress}
                lockRequired={trackerRef.current.requiredFrames}
              />
            )}

            {webcam.status === "active" && modelState === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-xs text-zinc-200">
                <Loader2 className="h-6 w-6 animate-spin text-zinc-300" />
                <span>Loading 3×3 AI models...</span>
              </div>
            )}

            {webcam.status !== "active" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#09090b]/85">
                <Camera className="h-8 w-8 text-zinc-500" />
                {webcam.error || modelError ? (
                  <p role="alert" className="max-w-sm text-xs text-red-400">
                    {webcam.error ?? modelError}
                  </p>
                ) : (
                  <p className="max-w-sm text-xs text-zinc-400">
                    Hold your stickered or stickerless cube anywhere in view —
                    no guide box needed. Or tap stickers on the right without a
                    camera.
                  </p>
                )}
                <ActionButton
                  variant="primary"
                  disabled={webcam.status === "starting"}
                  onClick={() => void handleStartCamera()}
                >
                  <Camera className="h-4 w-4" />
                  <span>
                    {webcam.status === "starting" ? "Starting..." : "Start camera"}
                  </span>
                </ActionButton>
              </div>
            )}
          </div>

          {/* Camera controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {webcam.status === "active" ? (
                <>
                  <ActionButton size="sm" onClick={webcam.stop}>
                    <CameraOff className="h-3.5 w-3.5" />
                    <span>Stop camera</span>
                  </ActionButton>
                  <ActionButton size="sm" variant="ghost" onClick={resetScan}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Scan next</span>
                  </ActionButton>
                </>
              ) : (
                <ActionButton
                  size="sm"
                  variant="primary"
                  disabled={webcam.status === "starting"}
                  onClick={() => void handleStartCamera()}
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Start camera</span>
                </ActionButton>
              )}
            </div>

            {webcam.devices.length > 1 && (
              <select
                aria-label="Select webcam"
                value={webcam.activeDeviceId}
                onChange={(e) => void webcam.switchDevice(e.target.value)}
                className="h-8 rounded-lg bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
              >
                {webcam.devices.map((d, idx) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          {modelError && webcam.status === "active" && (
            <p role="alert" className="text-xs text-red-400">
              {modelError}
            </p>
          )}

          {statusNote && (
            <div className="surface-inset rounded-lg px-3 py-2 text-xs text-zinc-300">
              {statusNote}
            </div>
          )}
        </SurfaceCard>

        {/* Right: Tap-to-fix stickers + Match Result */}
        <div className="lg:col-span-5 space-y-4">
          <SurfaceCard className="p-4">
            {mode === "F2L" ? (
              <F2lPieceEditor
                corner={f2lCorner}
                edge={f2lEdge}
                onChangeCorner={(next) => {
                  setF2lCorner(next);
                  setManualOverride(true);
                }}
                onChangeEdge={(next) => {
                  setF2lEdge(next);
                  setManualOverride(true);
                }}
              />
            ) : (
              <StickerEditor
                mode={effectiveStickerMode}
                pllStickers={pllStickers}
                ollStickers={ollStickers}
                lowConfidenceKeys={EMPTY_LOW_CONF}
                onChangePll={(next) => {
                  setPllStickers(next);
                  setManualOverride(true);
                }}
                onChangeOll={(next) => {
                  setOllStickers(next);
                  setManualOverride(true);
                }}
              />
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-4">
            {matched ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2
                      data-testid="scanner-case-name"
                      className="text-lg font-semibold text-zinc-100"
                    >
                      {matched.algCase.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <StatusBadge>{matched.algCase.set}</StatusBadge>
                      <StatusBadge>{matched.algCase.group}</StatusBadge>
                      {hasCustomAlg ? (
                        <StatusBadge tone="amber">Custom alg</StatusBadge>
                      ) : (
                        <StatusBadge
                          tone={matched.preAuf ? "amber" : "emerald"}
                        >
                          {matched.preAufLabel}
                        </StatusBadge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="surface-inset rounded-lg px-3.5 py-2.5">
                  <p
                    data-testid="scanner-alg"
                    className="font-mono text-sm text-zinc-100 break-words"
                  >
                    {activeAlg}
                  </p>
                </div>

                <div className="h-[220px] surface-inset rounded-xl p-2">
                  <TwistyPlayer
                    alg={activeAlg}
                    setupAlg={invertMoves(activeAlg)}
                    visualization="3D"
                    controlPanel="bottom-row"
                    cfopYellowTop
                    className="w-full h-full"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-400">Status</span>
                  <SegmentedControl<LearnedStatus>
                    ariaLabel="Scanned case status"
                    value={learned}
                    onChange={(s) => void updateLearned(s)}
                    options={[
                      { value: "new", label: "New" },
                      { value: "learning", label: "Learning" },
                      { value: "learned", label: "Learned" },
                    ]}
                  />
                </div>
              </>
            ) : (
              <div className="py-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-zinc-300">No case matched</p>
                <p className="text-xs text-zinc-500">
                  Show your cube anywhere in the webcam frame or tap stickers
                  above.
                </p>
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
