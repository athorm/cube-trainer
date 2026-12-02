"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Download, RotateCcw, Trash2, Upload } from "lucide-react";
import {
  ActionButton,
  SegmentedControl,
  StatusBadge,
  SurfaceCard,
} from "@/components/ui/primitives";
import {
  clearAllData,
  ensureDefaultSession,
  exportBackupJson,
  importBackupJson,
} from "@/lib/db";
import { useSettingsStore } from "@/store/settings";
import type { ScramblePreviewMode } from "@/types/cube";

export function SettingsView() {
  const {
    lookMode,
    inspectionEnabled,
    timerHoldMs,
    scramblePreviewMode,
    colorCalibration,
    setLookMode,
    setInspectionEnabled,
    setTimerHoldMs,
    setScramblePreviewMode,
    setActiveSessionId,
    setColorCalibration,
  } = useSettingsStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );
  const [confirmClear, setConfirmClear] = useState(false);

  async function handleExport() {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cubelens-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ tone: "ok", text: "Backup downloaded." });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const raw = await file.text();
      const summary = await importBackupJson(raw);
      const def = await ensureDefaultSession();
      setActiveSessionId(def.id);
      setStatusMsg({
        tone: "ok",
        text: `Imported ${summary.sessions} sessions, ${summary.solves} solves, and ${summary.algPrefs} alg preferences.`,
      });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Could not import backup file.",
      });
    }
  }

  async function handleClearAll() {
    await clearAllData();
    const def = await ensureDefaultSession();
    setActiveSessionId(def.id);
    setConfirmClear(false);
    setStatusMsg({ tone: "ok", text: "Local data cleared." });
  }

  return (
    <div className="p-8 max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-semibold text-zinc-100">Settings</h1>

      <SurfaceCard className="p-5 divide-y divide-white/[0.07]">
        <div className="pb-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-zinc-100">Algorithm set</div>
            <div className="text-xs text-zinc-500">
              Full CFOP (57 OLL / 21 PLL) or 2-Look (10 OLL / 6 PLL)
            </div>
          </div>
          <SegmentedControl<"full" | "2look">
            ariaLabel="Algorithm set mode"
            value={lookMode}
            onChange={setLookMode}
            options={[
              { value: "full", label: "Full CFOP" },
              { value: "2look", label: "2-Look" },
            ]}
          />
        </div>

        <div className="py-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-zinc-100">WCA inspection</div>
            <div className="text-xs text-zinc-500">
              15s countdown (+2 over 15s, DNF over 17s)
            </div>
          </div>
          <SegmentedControl<"off" | "on">
            ariaLabel="WCA 15 second inspection"
            value={inspectionEnabled ? "on" : "off"}
            onChange={(v) => setInspectionEnabled(v === "on")}
            options={[
              { value: "off", label: "Off" },
              { value: "on", label: "15s" },
            ]}
          />
        </div>

        <div className="py-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-zinc-100">Hold delay</div>
            <div className="text-xs text-zinc-500">
              Time to hold Space before timer arms
            </div>
          </div>
          <SegmentedControl<string>
            ariaLabel="Timer hold delay"
            value={String(timerHoldMs)}
            onChange={(v) => setTimerHoldMs(Number(v))}
            options={[
              { value: "0", label: "0ms" },
              { value: "300", label: "300ms" },
              { value: "550", label: "550ms" },
            ]}
          />
        </div>

        <div className="py-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-zinc-100">Scramble preview</div>
            <div className="text-xs text-zinc-500">
              Shown on the Timer page in WCA orientation
            </div>
          </div>
          <SegmentedControl<ScramblePreviewMode>
            ariaLabel="Default scramble preview"
            value={scramblePreviewMode}
            onChange={setScramblePreviewMode}
            options={[
              { value: "2d", label: "2D" },
              { value: "3d", label: "3D" },
              { value: "hidden", label: "Hidden" },
            ]}
          />
        </div>

        <div className="pt-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-zinc-100">Scanner color calibration</div>
            <div className="text-xs text-zinc-500">
              6-center CIE LAB targets for webcam recognition
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge tone={colorCalibration ? "emerald" : "neutral"}>
              {colorCalibration ? "Calibrated" : "Default"}
            </StatusBadge>
            {colorCalibration && (
              <ActionButton
                size="sm"
                variant="ghost"
                onClick={() => setColorCalibration(null)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </ActionButton>
            )}
            <Link
              href="/scanner"
              className="inline-flex items-center justify-center h-8 px-2.5 text-xs rounded-lg bg-zinc-900/90 text-zinc-200 border border-white/10 hover:bg-zinc-800/90 transition-colors"
            >
              Open scanner
            </Link>
          </div>
        </div>
      </SurfaceCard>

      <SurfaceCard className="p-5 space-y-4">
        <h2 className="text-sm font-medium text-zinc-100">Local data</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <ActionButton onClick={() => void handleExport()}>
            <Download className="h-4 w-4" />
            <span>Export backup</span>
          </ActionButton>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImport(e)}
            className="hidden"
            aria-label="Import backup JSON"
          />
          <ActionButton onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            <span>Import backup</span>
          </ActionButton>

          {!confirmClear ? (
            <ActionButton
              variant="danger"
              className="ml-auto"
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear all data</span>
            </ActionButton>
          ) : (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs text-red-300">Delete all solves and prefs?</span>
              <ActionButton variant="danger" size="sm" onClick={() => void handleClearAll()}>
                Confirm delete
              </ActionButton>
              <ActionButton
                variant="ghost"
                size="sm"
                onClick={() => setConfirmClear(false)}
              >
                Cancel
              </ActionButton>
            </div>
          )}
        </div>

        {statusMsg && (
          <p
            role={statusMsg.tone === "err" ? "alert" : "status"}
            className={`text-xs ${
              statusMsg.tone === "err" ? "text-red-400" : "text-emerald-400"
            }`}
          >
            {statusMsg.text}
          </p>
        )}
      </SurfaceCard>
    </div>
  );
}
