"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppSettings, ScramblePreviewMode } from "@/types/cube";

interface SettingsStore extends AppSettings {
  sidebarCollapsed: boolean;
  setLookMode: (lookMode: "full" | "2look") => void;
  setInspectionEnabled: (enabled: boolean) => void;
  setTimerHoldMs: (holdMs: number) => void;
  setScramblePreviewMode: (mode: ScramblePreviewMode) => void;
  setActiveSessionId: (sessionId: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      lookMode: "full",
      inspectionEnabled: false,
      timerHoldMs: 300,
      scramblePreviewMode: "2d",
      activeSessionId: "",
      sidebarCollapsed: false,
      setLookMode: (lookMode) => set({ lookMode }),
      setInspectionEnabled: (inspectionEnabled) => set({ inspectionEnabled }),
      setTimerHoldMs: (timerHoldMs) => set({ timerHoldMs }),
      setScramblePreviewMode: (scramblePreviewMode) =>
        set({ scramblePreviewMode }),
      setActiveSessionId: (activeSessionId) => set({ activeSessionId }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
    }),
    {
      name: "cubelens-settings",
    }
  )
);
