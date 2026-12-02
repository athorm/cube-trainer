"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Palette,
  RotateCcw,
  Scan,
} from "lucide-react";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import { CalibrationModal } from "@/components/scanner/CalibrationModal";
import {
  GuideOverlaySvg,
  type ScannerMode,
} from "@/components/scanner/GuideOverlaySvg";
import {
  StickerEditor,
  type OllStickers,
  type PllStickers,
} from "@/components/scanner/StickerEditor";
import {
  buildShot1U9,
  computeScannerMatch,
  nextOllFromShot2OnManualEdit,
} from "@/components/scanner/scannerHelpers";
import {
  ActionButton,
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import { useWebcam } from "@/hooks/useWebcam";
import { invertMoves, isValidAlg } from "@/lib/cube/engine";
import { db, upsertAlgPref } from "@/lib/db";
import {
  classifyRgb,
  DEFAULT_CALIBRATION,
  rgbToLab,
  samplePatchRgb,
  type ColorClassification,
  type CubeColorName,
  type LabColor,
} from "@/lib/vision/color";
import { getTiltedFaceCells, type TiltedFace } from "@/lib/vision/geometry";
import {
  recognizeScannedEOLL,
  recognizeScannedOLL,
  recognizeScannedPLL,
  type ScannedMatch,
} from "@/lib/vision/recognize";
import { StabilityTracker } from "@/lib/vision/stability";
import { useSettingsStore } from "@/store/settings";
import type { LearnedStatus, UserAlgPref } from "@/types/cube";

const SAMPLE_W = 640;
const SAMPLE_H = 480;
const MIN_AUTO_CONFIDENCE = 0.2;
const LOW_CONFIDENCE_THRESHOLD = 0.25;
const EMPTY_PREFS: UserAlgPref[] = [];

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

/**
 * Draws the exact CSS `object-cover` crop of `video` onto a 640x480 sampling canvas
 * so sampled pixel coordinates match the visible GuideOverlaySvg on any webcam aspect ratio.
 */
function drawCoverFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dstW: number,
  dstH: number,
  flipHorizontal: boolean
): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return false;

  const srcAspect = vw / vh;
  const dstAspect = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (srcAspect > dstAspect) {
    sw = vh * dstAspect;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / dstAspect;
    sy = (vh - sh) / 2;
  }

  ctx.save();
  if (flipHorizontal) {
    ctx.translate(dstW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dstW, dstH);
  ctx.restore();
  return true;
}

export function ScannerView() {
  const { lookMode, colorCalibration, setColorCalibration } = useSettingsStore();
  const webcam = useWebcam();

  const [mode, setMode] = useState<ScannerMode>("PLL");
  const [autoScan, setAutoScan] = useState(true);
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [calibrationOpen, setCalibrationOpen] = useState(false);

  const [ollStep, setOllStep] = useState<1 | 2>(1);
  const [ollLocked, setOllLocked] = useState(false);
  const [ollFromShot2, setOllFromShot2] = useState(false);
  const [ollEollMatch, setOllEollMatch] = useState<ScannedMatch | null>(null);

  const [pllStickers, setPllStickers] = useState<PllStickers>(INITIAL_PLL);
  const [ollStickers, setOllStickers] = useState<OllStickers>(INITIAL_OLL);
  const [lowConfidenceKeys, setLowConfidenceKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [liveColors, setLiveColors] = useState<
    Partial<Record<string, ColorClassification>>
  >({});
  const [lockProgress, setLockProgress] = useState(0);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerRef = useRef(new StabilityTracker(5));
  const ollShot1Ref = useRef<{
    u9: CubeColorName[];
    frontTop3: [CubeColorName, CubeColorName, CubeColorName];
    rightTop3: [CubeColorName, CubeColorName, CubeColorName];
  } | null>(null);

  const activeCalibration = colorCalibration ?? DEFAULT_CALIBRATION;
  const guideLayout = useMemo(() => getTiltedFaceCells(SAMPLE_W, SAMPLE_H), []);

  const prefsList = useLiveQuery(() => db.algPrefs.toArray(), []) ?? EMPTY_PREFS;
  const prefById = useMemo(
    () => new Map(prefsList.map((p) => [p.caseId, p])),
    [prefsList]
  );

  const readCurrentFrame = useCallback(() => {
    const video = webcam.videoRef.current;
    if (!video || webcam.status !== "active") return null;

    if (!canvasRef.current) {
      const c = document.createElement("canvas");
      c.width = SAMPLE_W;
      c.height = SAMPLE_H;
      canvasRef.current = c;
    }
    const ctx = canvasRef.current.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    if (!drawCoverFrame(ctx, video, SAMPLE_W, SAMPLE_H, flipHorizontal)) {
      return null;
    }
    return ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
  }, [flipHorizontal, webcam.status, webcam.videoRef]);

  const sampleCenters = useCallback((): Record<TiltedFace, LabColor> | null => {
    const img = readCurrentFrame();
    if (!img) return null;

    const sampleFace = (face: TiltedFace): LabColor => {
      const cell = guideLayout.cells[face][4];
      const rgb = samplePatchRgb(
        img.data,
        SAMPLE_W,
        SAMPLE_H,
        cell.cx,
        cell.cy,
        cell.sampleRadius
      );
      return rgbToLab(rgb);
    };

    return { U: sampleFace("U"), F: sampleFace("F"), R: sampleFace("R") };
  }, [guideLayout, readCurrentFrame]);

  const sampleGuideStickers = useCallback(() => {
    const img = readCurrentFrame();
    if (!img) return null;

    const map: Record<string, ColorClassification> = {};
    for (const face of ["U", "F", "R"] as const) {
      for (const cell of guideLayout.cells[face]) {
        const rgb = samplePatchRgb(
          img.data,
          SAMPLE_W,
          SAMPLE_H,
          cell.cx,
          cell.cy,
          cell.sampleRadius
        );
        map[`${face}${cell.index}`] = classifyRgb(rgb, activeCalibration);
      }
    }
    return map;
  }, [activeCalibration, guideLayout, readCurrentFrame]);

  const resetScan = useCallback(() => {
    trackerRef.current.reset();
    ollShot1Ref.current = null;
    setOllStep(1);
    setOllLocked(false);
    setOllFromShot2(false);
    setOllEollMatch(null);
    setLowConfidenceKeys(new Set());
    setLockProgress(0);
    setStatusBanner(null);
  }, []);

  const commitFrame = useCallback(
    (sampled: Record<string, ColorClassification>, nowMs: number) => {
      const fTop3: [CubeColorName, CubeColorName, CubeColorName] = [
        sampled.F0.color,
        sampled.F1.color,
        sampled.F2.color,
      ];
      const rTop3: [CubeColorName, CubeColorName, CubeColorName] = [
        sampled.R0.color,
        sampled.R1.color,
        sampled.R2.color,
      ];

      if (mode === "PLL") {
        const lowKeys = new Set<string>();
        for (const k of ["F0", "F1", "F2", "R0", "R1", "R2"]) {
          if (sampled[k].confidence < LOW_CONFIDENCE_THRESHOLD) lowKeys.add(k);
        }
        setPllStickers({ frontTop3: fTop3, rightTop3: rTop3 });
        setLowConfidenceKeys(lowKeys);
        const match = recognizeScannedPLL(fTop3, rTop3);
        if (match) {
          setStatusBanner(`Matched ${match.algCase.name}`);
          trackerRef.current.markLocked(
            `${match.algCase.id}:${match.auf}`,
            nowMs,
            2500,
            true
          );
        } else {
          setStatusBanner("Captured — tap any misread tile to fix.");
        }
        setLockProgress(0);
        return;
      }

      // OLL mode
      if (ollStep === 1) {
        const u9 = buildShot1U9(sampled);
        const lowKeys = new Set<string>();
        for (let i = 0; i < 9; i++) {
          if (i !== 4 && sampled[`U${i}`].confidence < LOW_CONFIDENCE_THRESHOLD) {
            lowKeys.add(`U${i}`);
          }
        }
        for (const k of ["F0", "F1", "F2", "R0", "R1", "R2"]) {
          if (sampled[k].confidence < LOW_CONFIDENCE_THRESHOLD) lowKeys.add(k);
        }

        setOllStickers({
          u9,
          frontTop3: fTop3,
          rightTop3: rTop3,
          backTop3: ["green", "green", "green"],
          leftTop3: ["green", "green", "green"],
        });
        setLowConfidenceKeys(lowKeys);
        setOllFromShot2(false);

        if (lookMode === "2look") {
          const eoll = recognizeScannedEOLL(u9);
          if (eoll) {
            setOllEollMatch(eoll);
            setOllLocked(true);
            setStatusBanner(`Matched ${eoll.algCase.name} (1 shot)`);
            trackerRef.current.markLocked(
              `eoll:${eoll.algCase.id}:${eoll.auf}`,
              nowMs,
              2500,
              true
            );
            setLockProgress(0);
            return;
          }
        }

        ollShot1Ref.current = { u9, frontTop3: fTop3, rightTop3: rTop3 };
        setOllEollMatch(null);
        setOllStep(2);
        setOllLocked(false);
        setStatusBanner("Shot 1 locked — rotate 180° (y2) for Back & Left.");
        trackerRef.current.markLocked(
          [...fTop3, ...rTop3].join(","),
          nowMs,
          700,
          true
        );
        setLockProgress(0);
      } else {
        const shot1 = ollShot1Ref.current;
        const lowKeys = new Set(lowConfidenceKeys);
        (["B0", "B1", "B2"] as const).forEach((k, idx) => {
          if (sampled[`F${idx}`].confidence < LOW_CONFIDENCE_THRESHOLD) {
            lowKeys.add(k);
          } else {
            lowKeys.delete(k);
          }
        });
        (["L0", "L1", "L2"] as const).forEach((k, idx) => {
          if (sampled[`R${idx}`].confidence < LOW_CONFIDENCE_THRESHOLD) {
            lowKeys.add(k);
          } else {
            lowKeys.delete(k);
          }
        });

        setOllStickers((prev) => ({
          u9: shot1?.u9 ?? prev.u9,
          frontTop3: shot1?.frontTop3 ?? prev.frontTop3,
          rightTop3: shot1?.rightTop3 ?? prev.rightTop3,
          backTop3: fTop3,
          leftTop3: rTop3,
        }));
        setLowConfidenceKeys(lowKeys);
        setOllFromShot2(true);
        setOllLocked(true);
        setStatusBanner("Shot 2 locked.");
        trackerRef.current.reset();
        setLockProgress(0);
      }
    },
    [lookMode, lowConfidenceKeys, mode, ollStep]
  );

  // Hands-free 10fps live preview + auto-capture stability loop
  useEffect(() => {
    if (webcam.status !== "active" || calibrationOpen) {
      setLiveColors({});
      setLockProgress(0);
      return;
    }

    const interval = setInterval(() => {
      const sampled = sampleGuideStickers();
      if (!sampled) return;
      setLiveColors(sampled);

      if (!autoScan) {
        setLockProgress(0);
        return;
      }

      if (mode === "OLL" && ollLocked) {
        setLockProgress(0);
        return;
      }

      const nowMs = Date.now();
      const uCenterIsYellow =
        sampled.U4.color === "yellow" && sampled.U4.confidence >= MIN_AUTO_CONFIDENCE;

      if (!uCenterIsYellow) {
        const res = trackerRef.current.pushFrame({ key: "", valid: false, nowMs });
        setLockProgress(res.progress);
        return;
      }

      const fTop3: [CubeColorName, CubeColorName, CubeColorName] = [
        sampled.F0.color,
        sampled.F1.color,
        sampled.F2.color,
      ];
      const rTop3: [CubeColorName, CubeColorName, CubeColorName] = [
        sampled.R0.color,
        sampled.R1.color,
        sampled.R2.color,
      ];

      if (mode === "PLL") {
        const sideConfOk = ["F0", "F1", "F2", "R0", "R1", "R2"].every(
          (k) => sampled[k].confidence >= MIN_AUTO_CONFIDENCE
        );
        const match = sideConfOk ? recognizeScannedPLL(fTop3, rTop3) : null;
        const res = trackerRef.current.pushFrame({
          key: match ? `${match.algCase.id}:${match.auf}` : "",
          valid: Boolean(match),
          nowMs,
        });
        setLockProgress(res.progress);
        if (res.locked) {
          commitFrame(sampled, nowMs);
        }
        return;
      }

      // OLL auto-capture
      if (ollStep === 1) {
        const activeKeys = [
          "U0", "U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8",
          "F0", "F1", "F2", "R0", "R1", "R2",
        ];
        const confOk = activeKeys.every(
          (k) => sampled[k].confidence >= MIN_AUTO_CONFIDENCE
        );
        const maskKey = activeKeys
          .map((k) => (sampled[k].color === "yellow" ? "1" : "0"))
          .join("");
        const res = trackerRef.current.pushFrame({
          key: maskKey,
          valid: confOk,
          nowMs,
        });
        setLockProgress(res.progress);
        if (res.locked) {
          commitFrame(sampled, nowMs);
        }
      } else {
        const sideKeys = ["F0", "F1", "F2", "R0", "R1", "R2"];
        const confOk = sideKeys.every(
          (k) => sampled[k].confidence >= MIN_AUTO_CONFIDENCE
        );
        const shot1 = ollShot1Ref.current;
        const match =
          confOk && shot1
            ? recognizeScannedOLL({
                u9: shot1.u9,
                frontTop3: shot1.frontTop3,
                rightTop3: shot1.rightTop3,
                backTop3: fTop3,
                leftTop3: rTop3,
                fromShot2Hold: true,
              })
            : null;
        const shot2SideKey = [...fTop3, ...rTop3].join(",");
        const res = trackerRef.current.pushFrame({
          key: shot2SideKey,
          valid: Boolean(match),
          nowMs,
        });
        setLockProgress(res.progress);
        if (res.locked) {
          commitFrame(sampled, nowMs);
        }
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    autoScan,
    calibrationOpen,
    commitFrame,
    mode,
    ollLocked,
    ollStep,
    sampleGuideStickers,
    webcam.status,
  ]);

  // Compute live match from current sticker state (works seamlessly for both webcam and tap-to-fix)
  const matched: ScannedMatch | null = useMemo(
    () =>
      computeScannerMatch({
        mode,
        lookMode,
        ollStep,
        ollLocked,
        ollFromShot2,
        ollEollMatch,
        pllStickers,
        ollStickers,
      }),
    [lookMode, mode, ollEollMatch, ollFromShot2, ollLocked, ollStep, ollStickers, pllStickers]
  );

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

  function handleManualCapture() {
    const sampled = sampleGuideStickers();
    if (!sampled) return;
    commitFrame(sampled, Date.now());
  }

  return (
    <div className="p-8 max-w-[1280px] mx-auto space-y-6">
      {/* Header & controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-zinc-100">Alg Scanner</h1>
          {colorCalibration && (
            <StatusBadge tone="emerald">Calibrated</StatusBadge>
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
              { value: "PLL", label: "PLL · 1 shot" },
              { value: "OLL", label: "OLL · 2 shots" },
            ]}
          />

          <SegmentedControl<"auto" | "manual">
            ariaLabel="Capture mode"
            value={autoScan ? "auto" : "manual"}
            onChange={(v) => {
              setAutoScan(v === "auto");
              trackerRef.current.reset();
              setLockProgress(0);
            }}
            options={[
              { value: "auto", label: "Auto-scan" },
              { value: "manual", label: "Manual" },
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

          <ActionButton size="sm" onClick={() => setCalibrationOpen(true)}>
            <Palette className="h-3.5 w-3.5" />
            <span>Calibrate colors</span>
          </ActionButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Webcam & Tilted 3-face Guide */}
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

            <GuideOverlaySvg
              width={SAMPLE_W}
              height={SAMPLE_H}
              mode={mode}
              ollStep={ollStep}
              liveColors={liveColors}
              lockProgress={lockProgress}
              lockRequired={trackerRef.current.requiredFrames}
              isCalibration={calibrationOpen}
            />

            {webcam.status !== "active" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#09090b]/80">
                <Camera className="h-8 w-8 text-zinc-500" />
                {webcam.error ? (
                  <p role="alert" className="max-w-sm text-xs text-red-400">
                    {webcam.error}
                  </p>
                ) : (
                  <p className="max-w-sm text-xs text-zinc-400">
                    Start your webcam to scan automatically hands-free, or tap
                    stickers on the right to look up a case without a camera.
                  </p>
                )}
                <ActionButton
                  variant="primary"
                  disabled={webcam.status === "starting"}
                  onClick={() => void webcam.start()}
                >
                  <Camera className="h-4 w-4" />
                  <span>
                    {webcam.status === "starting" ? "Starting..." : "Start camera"}
                  </span>
                </ActionButton>
              </div>
            )}
          </div>

          {/* Camera toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {webcam.status === "active" ? (
                <>
                  <ActionButton size="sm" onClick={webcam.stop}>
                    <CameraOff className="h-3.5 w-3.5" />
                    <span>Stop camera</span>
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="default"
                    onClick={handleManualCapture}
                  >
                    <Scan className="h-3.5 w-3.5" />
                    <span>Manual capture</span>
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
                  onClick={() => void webcam.start()}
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

          {statusBanner && (
            <div className="surface-inset rounded-lg px-3 py-2 text-xs text-zinc-300 flex items-center justify-between gap-2">
              <span>{statusBanner}</span>
              {mode === "OLL" && ollStep === 2 && !ollLocked && (
                <StatusBadge tone="amber">Waiting for Shot 2 (y2)</StatusBadge>
              )}
            </div>
          )}
        </SurfaceCard>

        {/* Right: Tap-to-fix stickers + Match Result */}
        <div className="lg:col-span-5 space-y-4">
          <SurfaceCard className="p-4">
            <StickerEditor
              mode={mode}
              pllStickers={pllStickers}
              ollStickers={ollStickers}
              lowConfidenceKeys={lowConfidenceKeys}
              onChangePll={(next) => {
                setPllStickers(next);
                setLowConfidenceKeys(new Set());
              }}
              onChangeOll={(next) => {
                setOllStickers(next);
                setOllFromShot2((prev) => nextOllFromShot2OnManualEdit(prev));
                if (ollStep === 2 && !ollLocked) {
                  setOllStep(1);
                  trackerRef.current.reset();
                }
                setOllEollMatch(null);
                setLowConfidenceKeys(new Set());
              }}
            />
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
                  Hold your cube inside the guide or tap any sticker above to
                  adjust colors.
                </p>
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>

      <CalibrationModal
        open={calibrationOpen}
        currentCalibration={colorCalibration}
        cameraActive={webcam.status === "active"}
        sampleCenters={sampleCenters}
        onSave={(cal) => setColorCalibration(cal)}
        onReset={() => setColorCalibration(null)}
        onClose={() => setCalibrationOpen(false)}
      />
    </div>
  );
}
