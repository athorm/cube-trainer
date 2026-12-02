"use client";

import { useEffect, useState } from "react";
import { Check, Star, X } from "lucide-react";
import { TwistyPlayer } from "@/components/cube/TwistyPlayer";
import {
  ActionButton,
  SegmentedControl,
  StatusBadge,
} from "@/components/ui/primitives";
import { invertMoves, isValidAlg } from "@/lib/cube/engine";
import { upsertAlgPref } from "@/lib/db";
import type { AlgCase, LearnedStatus, UserAlgPref } from "@/types/cube";

interface CaseDetailDrawerProps {
  algCase: AlgCase;
  pref?: UserAlgPref;
  onClose: () => void;
}

export function CaseDetailDrawer({
  algCase,
  pref,
  onClose,
}: CaseDetailDrawerProps) {
  const [tempo, setTempo] = useState("1");
  const [customDraft, setCustomDraft] = useState(pref?.customAlg ?? "");
  const [customError, setCustomError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const preferredIndex = pref?.preferredAlgIndex ?? 0;
  const learned: LearnedStatus = pref?.learned ?? "new";

  useEffect(() => {
    setCustomDraft(pref?.customAlg ?? "");
    setCustomError(null);
  }, [algCase.id, pref?.customAlg]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const activeAlg =
    pref?.customAlg && isValidAlg(pref.customAlg)
      ? pref.customAlg
      : algCase.algs[preferredIndex] ?? algCase.algs[0];

  const setupAlg = invertMoves(activeAlg);

  async function savePref(next: Partial<Omit<UserAlgPref, "caseId" | "updatedAt">>) {
    await upsertAlgPref({
      caseId: algCase.id,
      preferredAlgIndex: next.preferredAlgIndex ?? preferredIndex,
      customAlg: next.customAlg !== undefined ? next.customAlg : pref?.customAlg,
      learned: next.learned ?? learned,
    });
  }

  async function handleSaveCustom(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customDraft.trim();
    if (trimmed && !isValidAlg(trimmed)) {
      setCustomError("Invalid move notation. Use standard WCA moves like R U R' U'.");
      return;
    }
    setCustomError(null);
    await savePref({ customAlg: trimmed });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1400);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={algCase.name}
      className="anim-backdrop fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="anim-drawer w-full max-w-md h-full bg-[#0e0e12] border-l border-white/10 p-6 overflow-y-auto flex flex-col gap-5 shadow-[-16px_0_40px_rgba(0,0,0,0.55)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">{algCase.name}</h2>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge>{algCase.set}</StatusBadge>
              <StatusBadge>{algCase.group}</StatusBadge>
              {algCase.twoLook && <StatusBadge tone="amber">2-Look</StatusBadge>}
            </div>
          </div>
          <ActionButton size="sm" variant="ghost" aria-label="Close drawer" onClick={onClose}>
            <X className="h-4 w-4" />
          </ActionButton>
        </div>

        {/* Single live 3D player (CFOP yellow-top via z2) */}
        <div className="surface-inset rounded-xl p-3 space-y-3">
          <div className="h-[240px] w-full">
            <TwistyPlayer
              alg={activeAlg}
              setupAlg={setupAlg}
              visualization="3D"
              controlPanel="bottom-row"
              cfopYellowTop
              tempoScale={Number(tempo)}
              className="w-full h-full"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-400">Speed</span>
            <SegmentedControl
              ariaLabel="Playback speed"
              value={tempo}
              onChange={setTempo}
              options={[
                { value: "0.5", label: "0.5×" },
                { value: "1", label: "1×" },
                { value: "1.5", label: "1.5×" },
                { value: "2", label: "2×" },
              ]}
            />
          </div>
        </div>

        {/* Learning status */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-300">Status</span>
          <SegmentedControl<LearnedStatus>
            ariaLabel="Learning status"
            value={learned}
            onChange={(next) => void savePref({ learned: next })}
            options={[
              { value: "new", label: "New" },
              { value: "learning", label: "Learning" },
              { value: "learned", label: "Learned" },
            ]}
          />
        </div>

        {/* Standard algorithms */}
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-zinc-300">Algorithms</h3>
          <div className="space-y-1.5">
            {algCase.algs.map((alg, idx) => {
              const isPreferred = !pref?.customAlg && idx === preferredIndex;
              return (
                <button
                  key={alg}
                  type="button"
                  onClick={() => void savePref({ preferredAlgIndex: idx, customAlg: "" })}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                    isPreferred
                      ? "bg-white/[0.08] border-white/20 text-zinc-100"
                      : "bg-zinc-900/50 border-white/[0.07] text-zinc-300 hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="font-mono text-xs break-words">{alg}</span>
                  <Star
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isPreferred
                        ? "fill-amber-400 text-amber-400"
                        : "text-zinc-600"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom algorithm */}
        <form onSubmit={handleSaveCustom} className="space-y-2">
          <label
            htmlFor="custom-alg-input"
            className="block text-xs font-medium text-zinc-300"
          >
            Custom algorithm
          </label>
          <div className="flex gap-2">
            <input
              id="custom-alg-input"
              type="text"
              value={customDraft}
              onChange={(e) => {
                setCustomDraft(e.target.value);
                if (customError) setCustomError(null);
              }}
              placeholder="R U R' U R U2 R'"
              className="flex-1 h-9 rounded-lg bg-zinc-900 border border-white/10 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
            />
            <ActionButton type="submit" size="md" variant="primary">
              {savedNotice ? <Check className="h-3.5 w-3.5" /> : "Save"}
            </ActionButton>
          </div>
          {customError && (
            <p role="alert" className="text-xs text-red-400">
              {customError}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
