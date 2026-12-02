"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ColorCalibration } from "@/lib/vision/color";
import type { AppSettings, ScramblePreviewMode } from "@/types/cube";

interface SettingsStore extends AppSettings {
  colorCalibration: ColorCalibration | null;
  setLookMode: (lookMode: "full" | "2look") => void;
  setInspectionEnabled: (enabled: boolean) => void;
  setTimerHoldMs: (holdMs: number) => void;
  setScramblePreviewMode: (mode: ScramblePreviewMode) => void;
  setActiveSessionId: (sessionId: string) => void;
  setColorCalibration: (calibration: ColorCalibration | null) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      lookMode: "full",
      inspectionEnabled: false,
      timerHoldMs: 300,
      scramblePreviewMode: "2d",
      activeSessionId: "",
      colorCalibration: null,
      setLookMode: (lookMode) => set({ lookMode }),
      setInspectionEnabled: (inspectionEnabled) => set({ inspectionEnabled }),
      setTimerHoldMs: (timerHoldMs) => set({ timerHoldMs }),
      setScramblePreviewMode: (scramblePreviewMode) =>
        set({ scramblePreviewMode }),
      setActiveSessionId: (activeSessionId) => set({ activeSessionId }),
      setColorCalibration: (colorCalibration) => set({ colorCalibration }),
    }),
    {
      name: "cubelens-settings",
    }
  )
);
