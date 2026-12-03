"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Loader2,
  RotateCcw,
  SwitchCamera,
} from "lucide-react";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import { DetectedCubeOverlaySvg } from "@/components/scanner/DetectedCubeOverlaySvg";
import {
  ActionButton,
  CustomSelect,
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { useWebcam } from "@/hooks/useWebcam";
import { isCube3DInteracting } from "@/lib/cube/cube3dActivity";
import { isValidAlg } from "@/lib/cube/engine";
import { db, upsertAlgPref } from "@/lib/db";
import { CubeAccumulator } from "@/lib/vision/accumulator";
import { drawCoverFrame } from "@/lib/vision/canvas";
import type { CubeColorName } from "@/lib/vision/color";
import {
  buildCameraMatched3DPlayback,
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
  type OnnxLoadProgress,
} from "@/lib/vision/onnxRunner";
import {
  recognizeScannedF2L,
  type PreAuf,
  type ScannedMatch,
  type ScannerMode,
} from "@/lib/vision/recognize";
import {
  AutoRearmGate,
  StabilityTracker,
  type RearmState,
} from "@/lib/vision/stability";
import { useSettingsStore } from "@/store/settings";
import type { LearnedStatus, UserAlgPref } from "@/types/cube";

const FRAME_W = 640;
const FRAME_H = 480;
const EMPTY_PREFS: UserAlgPref[] = [];

const SLOT_COLOR_LABEL: Record<SideFace, string> = {
  F: "Green / Orange",
  R: "Orange / Blue",
  B: "Blue / Red",
  L: "Red / Green",
};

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

function isPllRowsSolved(
  partial: PartialCubeZ2,
  frontFace: SideFace | null
): boolean {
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
  if (f.some((c) => !c) || r.some((c) => !c)) return false;
  return f.every((c) => c === f[0]) && r.every((c) => c === r[0]);
}

interface LockedScan {
  match: ScannedMatch;
  frontFace: SideFace;
  observedPartial: PartialCubeZ2;
}

export function ScannerView() {
  const { lookMode } = useSettingsStore();
  const webcam = useWebcam();

  const [mode, setMode] = useState<ScannerMode>("AUTO");
  const [flipHorizontal, setFlipHorizontal] = useState(false);

  const [modelState, setModelState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [modelBackend, setModelBackend] = useState<"webgpu" | "wasm" | null>(
    null
  );
  const [modelError, setModelError] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState<OnnxLoadProgress | null>(null);

  const [detectedCorners, setDetectedCorners] = useState<Point[] | null>(null);
  const [detectedColors, setDetectedColors] = useState<
    (CubeColorName | null)[] | null
  >(null);
  const [lockProgress, setLockProgress] = useState(0);
  const [lockRequired, setLockRequired] = useState(3);
  const [gateState, setGateState] = useState<RearmState>("ready");
  const [lockedScan, setLockedScan] = useState<LockedScan | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const modelsRef = useRef<OnnxCubeModels | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevCornersRef = useRef<Point[] | null>(null);
  const trackerRef = useRef(new StabilityTracker(3));
  const rearmGateRef = useRef(new AutoRearmGate());
  const autoStageRef = useRef<AutoGuideStage | null>(null);
  const f2lAccRef = useRef<CubeAccumulator>(
    new CubeAccumulator({ minFaceletFrames: 2 })
  );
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
      const loaded = await loadOnnxCubeModels("/models/", setLoadProgress);
      modelsRef.current = loaded;
      rearmGateRef.current = new AutoRearmGate({
        overrideFrames: loaded.backend === "wasm" ? 3 : 6,
      });
      setModelBackend(loaded.backend);
      setModelState("ready");
      setLoadProgress(null);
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
    rearmGateRef.current.reset();
    autoStageRef.current = null;
    f2lAccRef.current.reset();
    f2lLockedSlotRef.current = null;
    f2lLockedRef.current = false;
    prevCornersRef.current = null;
    setGateState("ready");
    setLockedScan(null);
    setLockProgress(0);
    setLockRequired(trackerRef.current.requiredFrames);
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
    let consecutiveErrors = 0;

    const tick = async () => {
      if (cancelled) return;
      const models = modelsRef.current;
      const video = webcam.videoRef.current;

      // Yield main thread completely while user is dragging or playing the 3D cube on mobile WASM
      if (models?.backend === "wasm" && isCube3DInteracting()) {
        rafTimer = setTimeout(() => void tick(), 120);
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
              autoStageRef.current = null;
              f2lAccRef.current.reset();
              f2lLockedSlotRef.current = null;
              f2lLockedRef.current = false;
              setGateState("rearmed");
              setLockProgress(0);
              setLockRequired(trackerRef.current.requiredFrames);
              setStatusNote("Ready for next cube — hold up any case to scan");
            }

            const lockCase = (key: string, scan: LockedScan, note: string) => {
              rearmGateRef.current.markLocked(key, nowMs);
              trackerRef.current.reset();
              setGateState("locked");
              setLockedScan(scan);
              setStatusNote(note);
              setLockProgress(0);
              setLockRequired(trackerRef.current.requiredFrames);
            };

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
                  const previewObs = decodeObservationToPartialZ2(probs, inside);
                  setDetectedColors(previewObs ? previewObs.cellColors : null);

                  if (previewObs && previewObs.seesYellowTop && previewObs.frontFace) {
                    const previewF2l = recognizeScannedF2L(
                      previewObs.partial,
                      previewObs.frontFace
                    );
                    if (previewF2l.status === "matched") {
                      const key = `F2L:${previewF2l.match.algCase.id}:${previewF2l.match.auf}:${previewObs.frontFace}`;
                      const stab = rearmGateRef.current.pushInFrameOverride({
                        key,
                        valid: true,
                        nowMs,
                      });
                      setLockRequired(stab.required);
                      setLockProgress(stab.progress);
                      if (stab.locked) {
                        f2lLockedSlotRef.current = previewObs.frontFace;
                        lockCase(
                          key,
                          {
                            match: previewF2l.match,
                            frontFace: previewObs.frontFace,
                            observedPartial: [...previewObs.partial],
                          },
                          `Detected ${previewF2l.match.algCase.name} (${SLOT_COLOR_LABEL[previewObs.frontFace]} slot) — lower cube or rotate to next slot.`
                        );
                      }
                    } else if (
                      previewF2l.status === "solved" &&
                      previewObs.frontFace === f2lLockedSlotRef.current
                    ) {
                      const stab = rearmGateRef.current.pushInFrameOverride({
                        key: "F2L:solved",
                        valid: true,
                        nowMs,
                      });
                      setLockRequired(stab.required);
                      setLockProgress(stab.progress);
                      if (stab.locked) {
                        rearmGateRef.current.reset();
                        trackerRef.current.reset();
                        f2lAccRef.current.reset();
                        f2lLockedSlotRef.current = null;
                        f2lLockedRef.current = false;
                        setGateState("rearmed");
                        setLockProgress(0);
                        setLockRequired(trackerRef.current.requiredFrames);
                        setStatusNote(
                          "Slot solved! Rotate an unsolved F2L slot to Front-Right."
                        );
                      }
                    } else {
                      rearmGateRef.current.pushInFrameOverride({
                        key: "",
                        valid: false,
                        nowMs,
                      });
                      setLockProgress(0);
                    }
                  } else {
                    rearmGateRef.current.pushInFrameOverride({
                      key: "",
                      valid: false,
                      nowMs,
                    });
                    setLockProgress(0);
                  }
                } else {
                  const frame = f2lAccRef.current.pushFrame(probs, inside);
                  if (frame) {
                    setDetectedColors(frame.cellColors);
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
                          const key = `F2L:${f2lRes.match.algCase.id}:${f2lRes.match.auf}:${targetSlot}`;
                          const stab = trackerRef.current.pushFrame({
                            key,
                            valid: true,
                            nowMs,
                          });
                          setLockRequired(stab.required);
                          setLockProgress(stab.progress);
                          if (stab.locked) {
                            f2lLockedRef.current = true;
                            f2lLockedSlotRef.current = targetSlot;
                            lockCase(
                              key,
                              {
                                match: f2lRes.match,
                                frontFace: targetSlot,
                                observedPartial: [...stateZ2],
                              },
                              `Detected ${f2lRes.match.algCase.name} (${SLOT_COLOR_LABEL[targetSlot]} slot) — lower cube or rotate to next slot.`
                            );
                          } else {
                            setStatusNote(`Reading ${f2lRes.match.algCase.name}...`);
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
                        const key = `${nextGuideStage}:${auto.match.algCase.id}:${auto.match.auf}`;
                        if (canAdvanceAutoStage(autoStageRef.current, nextGuideStage)) {
                          const stab = trackerRef.current.pushFrame({
                            key,
                            valid: true,
                            nowMs,
                          });
                          setLockRequired(stab.required);
                          setLockProgress(stab.progress);
                          if (stab.locked) {
                            autoStageRef.current = nextGuideStage;
                            lockCase(
                              key,
                              {
                                match: auto.match,
                                frontFace: obs.frontFace ?? "F",
                                observedPartial: [...obs.partial],
                              },
                              `Detected ${auto.stage}: ${auto.match.algCase.name}`
                            );
                          }
                        } else if (rearmGateRef.current.state === "locked") {
                          const stab = rearmGateRef.current.pushInFrameOverride({
                            key,
                            valid: true,
                            nowMs,
                          });
                          setLockRequired(stab.required);
                          setLockProgress(stab.progress);
                          if (stab.locked) {
                            autoStageRef.current = nextGuideStage;
                            lockCase(
                              key,
                              {
                                match: auto.match,
                                frontFace: obs.frontFace ?? "F",
                                observedPartial: [...obs.partial],
                              },
                              `Detected ${auto.stage}: ${auto.match.algCase.name}`
                            );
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
                        setLockRequired(stab.required);
                        setLockProgress(stab.progress);
                        if (stab.locked) {
                          autoStageRef.current = null;
                          rearmGateRef.current.reset();
                          trackerRef.current.reset();
                          setGateState("ready");
                          setLockedScan(null);
                          setStatusNote("Last layer looks solved!");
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
                        if (rearmGateRef.current.state !== "locked") {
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
                      rearmGateRef.current.pushInFrameOverride({
                        key: "",
                        valid: false,
                        nowMs,
                      });
                      if (rearmGateRef.current.state !== "locked") {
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
                      const key = match
                        ? `PLL:${match.algCase.id}:${match.auf}`
                        : "";
                      const stab =
                        rearmGateRef.current.state === "locked"
                          ? rearmGateRef.current.pushInFrameOverride({
                              key,
                              valid: Boolean(match),
                              nowMs,
                            })
                          : trackerRef.current.pushFrame({
                              key,
                              valid: Boolean(match),
                              nowMs,
                            });
                      setLockRequired(stab.required);
                      setLockProgress(stab.progress);

                      if (stab.locked && match) {
                        lockCase(
                          key,
                          {
                            match,
                            frontFace: obs.frontFace,
                            observedPartial: [...obs.partial],
                          },
                          `Detected ${match.algCase.name}`
                        );
                      } else if (
                        !match &&
                        isPllRowsSolved(obs.partial, obs.frontFace) &&
                        rearmGateRef.current.state !== "locked"
                      ) {
                        setStatusNote("Last layer looks solved — no PLL needed.");
                      }
                    } else {
                      trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                      rearmGateRef.current.pushInFrameOverride({
                        key: "",
                        valid: false,
                        nowMs,
                      });
                      if (rearmGateRef.current.state !== "locked") {
                        setStatusNote("Show the Yellow top face and two side faces.");
                      }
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
                        trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                        rearmGateRef.current.pushInFrameOverride({
                          key: "",
                          valid: false,
                          nowMs,
                        });
                        if (rearmGateRef.current.state !== "locked") {
                          setStatusNote(
                            "Top face is already Yellow — switch to Auto or PLL."
                          );
                        }
                        setLockProgress(0);
                      } else {
                        const match = matchPartialCube(
                          obs.partial,
                          "OLL",
                          lookMode,
                          obs.frontFace
                        );
                        const key = match
                          ? `OLL:${match.algCase.id}:${match.auf}`
                          : "";
                        const stab =
                          rearmGateRef.current.state === "locked"
                            ? rearmGateRef.current.pushInFrameOverride({
                                key,
                                valid: Boolean(match),
                                nowMs,
                              })
                            : trackerRef.current.pushFrame({
                                key,
                                valid: Boolean(match),
                                nowMs,
                              });
                        setLockRequired(stab.required);
                        setLockProgress(stab.progress);

                        if (stab.locked && match) {
                          lockCase(
                            key,
                            {
                              match,
                              frontFace: obs.frontFace ?? "F",
                              observedPartial: [...obs.partial],
                            },
                            `Detected ${match.algCase.name}`
                          );
                        } else if (
                          !match &&
                          rearmGateRef.current.state !== "locked"
                        ) {
                          setStatusNote(
                            obs.frontFace
                              ? "Hold steady with Yellow on top — reading OLL pattern..."
                              : "Show the Yellow top face and two adjacent side faces."
                          );
                        }
                      }
                    } else {
                      trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
                      rearmGateRef.current.pushInFrameOverride({
                        key: "",
                        valid: false,
                        nowMs,
                      });
                      if (rearmGateRef.current.state !== "locked") {
                        setStatusNote(
                          "Tilt cube so the Yellow top face and two side faces are visible."
                        );
                      }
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
        rafTimer = setTimeout(() => void tick(), delayMs);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (rafTimer !== null) clearTimeout(rafTimer);
    };
  }, [flipHorizontal, lookMode, mode, modelState, webcam.status, webcam.videoRef]);

  const matched = lockedScan?.match ?? null;
  const matchedFrontFace = lockedScan?.frontFace ?? "F";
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
  const playback3D = useMemo(() => {
    if (!matched) return { setupAlg: "", playAlg: "", postAuf: "" as PreAuf };
    return buildCameraMatched3DPlayback({
      frontFace: matchedFrontFace,
      activeAlg,
      preAuf: matched.preAuf,
      caseSet: matched.algCase.set,
      observedPartial: lockedScan?.observedPartial,
      hasCustomAlg,
    });
  }, [activeAlg, hasCustomAlg, lockedScan?.observedPartial, matched, matchedFrontFace]);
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
    <div className="p-4 sm:p-6 md:p-8 max-w-[1280px] mx-auto space-y-5 md:space-y-6">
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
              autoPlay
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
                locked={gateState === "locked" && lockProgress === 0}
                lockProgress={lockProgress}
                lockRequired={lockRequired}
              />
            )}

            {webcam.status === "active" && modelState === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/70 px-6 text-center text-xs text-zinc-200">
                <Loader2 className="h-6 w-6 animate-spin text-zinc-300" />
                <span>{loadProgress?.label ?? "Loading 3×3 AI models..."}</span>
                {loadProgress && (
                  <div className="w-48 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-[width] duration-150"
                      style={{ width: `${loadProgress.percent}%` }}
                    />
                  </div>
                )}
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
                    Hold your stickered or stickerless cube anywhere in view with
                    Yellow on top and two side faces visible — no guide box needed.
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
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    aria-label="Switch front or rear camera"
                    onClick={() => void webcam.toggleFacingMode()}
                  >
                    <SwitchCamera className="h-3.5 w-3.5" />
                    <span>{webcam.facingMode === "environment" ? "Rear" : "Front"}</span>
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
              <CustomSelect
                ariaLabel="Select webcam"
                align="right"
                value={webcam.activeDeviceId}
                onChange={(id) => void webcam.switchDevice(id)}
                options={webcam.devices.map((d, idx) => ({
                  value: d.deviceId,
                  label: d.label || `Camera ${idx + 1}`,
                }))}
                className="max-w-[200px]"
              />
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

        {/* Right: Matched Case, Holding Direction, Algorithm & 3D Cube */}
        <div className="lg:col-span-5">
          <SurfaceCard className="p-5 space-y-4">
            {matched ? (
              <>
                <div className="space-y-1.5">
                  <h2
                    data-testid="scanner-case-name"
                    className="text-lg font-semibold text-zinc-100"
                  >
                    {matched.algCase.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge>{matched.algCase.set}</StatusBadge>
                    <StatusBadge>{matched.algCase.group}</StatusBadge>
                    {hasCustomAlg && <StatusBadge tone="amber">Custom alg</StatusBadge>}
                  </div>
                </div>

                {!hasCustomAlg && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                      matched.preAuf
                        ? "bg-amber-500/10 text-amber-200 border-amber-500/25"
                        : "bg-emerald-500/10 text-emerald-200 border-emerald-500/25"
                    }`}
                  >
                    {formatTopTurnInstruction(matched.preAuf, matchedFrontFace)}
                  </div>
                )}

                <div className="surface-inset rounded-lg px-3.5 py-3">
                  <p
                    data-testid="scanner-alg"
                    className="font-mono text-base text-white break-words"
                  >
                    {activeAlg}
                  </p>
                </div>

                <div className="h-[340px] surface-inset rounded-xl p-2.5">
                  <TwistyPlayer
                    alg={playback3D.playAlg}
                    setupAlg={playback3D.setupAlg}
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
              <div className="py-16 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-200">
                  Ready to scan
                </p>
                <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                  Start the camera and show Yellow on top + any 2 side faces. Your
                  case, holding direction, algorithm, and 3D cube will appear here.
                </p>
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
