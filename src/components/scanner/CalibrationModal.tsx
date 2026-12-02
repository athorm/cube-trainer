"use client";

import { useEffect, useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { ActionButton, StatusBadge } from "@/components/ui/primitives";
import {
  ALL_CUBE_COLORS,
  CUBE_COLOR_HEX,
  DEFAULT_CALIBRATION,
  type ColorCalibration,
  type CubeColorName,
  type LabColor,
} from "@/lib/vision/color";
import type { TiltedFace } from "@/lib/vision/geometry";

interface CalibrationModalProps {
  open: boolean;
  currentCalibration: ColorCalibration | null;
  cameraActive: boolean;
  sampleCenters: () => Record<TiltedFace, LabColor> | null;
  onSave: (calibration: ColorCalibration) => void;
  onReset: () => void;
  onClose: () => void;
}

export function CalibrationModal({
  open,
  currentCalibration,
  cameraActive,
  sampleCenters,
  onSave,
  onReset,
  onClose,
}: CalibrationModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<ColorCalibration>(
    () => currentCalibration ?? { ...DEFAULT_CALIBRATION }
  );
  const [captured, setCaptured] = useState<Set<CubeColorName>>(
    () => new Set(currentCalibration ? ALL_CUBE_COLORS : [])
  );
  const [error, setError] = useState<string | null>(null);

  // Reset wizard state cleanly every time the drawer opens
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setDraft(currentCalibration ? { ...currentCalibration } : { ...DEFAULT_CALIBRATION });
    setCaptured(new Set(currentCalibration ? ALL_CUBE_COLORS : []));
    setError(null);
  }, [currentCalibration, open]);

  if (!open) return null;

  function captureStep() {
    setError(null);
    const centers = sampleCenters();
    if (!centers) {
      setError("Start the camera first so the three center stickers can be sampled.");
      return;
    }

    if (step === 1) {
      // Shot 1: Yellow U, Green F, Orange R (standard WCA z2 orientation)
      setDraft((prev) => ({
        ...prev,
        yellow: centers.U,
        green: centers.F,
        orange: centers.R,
      }));
      setCaptured((prev) => new Set([...prev, "yellow", "green", "orange"]));
      setStep(2);
    } else {
      // Shot 2: White U, Red F, Blue R (standard WCA z2 y from Shot 1)
      const nextCal: ColorCalibration = {
        ...draft,
        white: centers.U,
        red: centers.F,
        blue: centers.R,
      };
      setDraft(nextCal);
      setCaptured((prev) => new Set([...prev, "white", "red", "blue"]));
      onSave(nextCal);
      onClose();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Color calibration"
      className="fixed inset-0 z-50 flex justify-end pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-md h-full bg-[#0e0e12]/95 border-l border-white/10 p-6 shadow-2xl flex flex-col justify-between gap-5 overflow-y-auto">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Color calibration
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                {step === 1
                  ? "Step 1 of 2: Hold Yellow on top, Green in front, Orange on right."
                  : "Step 2 of 2: Hold White on top, Red in front, Blue on right."}
              </p>
            </div>
            <ActionButton
              size="sm"
              variant="ghost"
              aria-label="Close calibration"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </ActionButton>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {ALL_CUBE_COLORS.map((color) => {
              const isDone = captured.has(color);
              return (
                <div
                  key={color}
                  className="surface-inset rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2 text-xs text-zinc-200 capitalize">
                    <span
                      className="h-3.5 w-3.5 rounded-sm border border-black/40"
                      style={{ backgroundColor: CUBE_COLOR_HEX[color] }}
                    />
                    {color}
                  </span>
                  {isDone && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                </div>
              );
            })}
          </div>

          {!cameraActive && (
            <StatusBadge tone="amber">
              Start the webcam on the Scanner page before capturing centers.
            </StatusBadge>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.08]">
          <ActionButton
            size="sm"
            variant="ghost"
            onClick={() => {
              onReset();
              setDraft({ ...DEFAULT_CALIBRATION });
              setCaptured(new Set());
              setStep(1);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset defaults</span>
          </ActionButton>

          <div className="flex items-center gap-2">
            {step === 2 && (
              <ActionButton size="sm" onClick={() => setStep(1)}>
                Back
              </ActionButton>
            )}
            <ActionButton
              variant="primary"
              disabled={!cameraActive}
              onClick={captureStep}
            >
              {step === 1 ? "Capture step 1" : "Capture & save"}
            </ActionButton>
          </div>
        </div>
      </div>
    </div>
  );
}
