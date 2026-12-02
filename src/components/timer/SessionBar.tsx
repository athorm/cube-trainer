"use client";

import { useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { ActionButton, CustomSelect } from "@/components/ui/primitives";
import { createSession, deleteSession, renameSession } from "@/lib/db";
import type { Session } from "@/types/cube";

interface SessionBarProps {
  sessions: Session[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  disabled?: boolean;
}

export function SessionBar({
  sessions,
  activeSessionId,
  onSelectSession,
  disabled = false,
}: SessionBarProps) {
  const [mode, setMode] = useState<"idle" | "create" | "rename">("idle");
  const [draftName, setDraftName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = draftName.trim();
    if (!trimmed) {
      setError("Enter a session name.");
      return;
    }
    try {
      if (mode === "create") {
        const created = await createSession(trimmed);
        onSelectSession(created.id);
      } else if (mode === "rename" && activeSession) {
        await renameSession(activeSession.id, trimmed);
      }
      setMode("idle");
      setDraftName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save session.");
    }
  }

  async function handleDelete() {
    if (!activeSession || sessions.length <= 1) return;
    setError(null);
    try {
      const fallback = sessions.find((s) => s.id !== activeSession.id);
      await deleteSession(activeSession.id);
      if (fallback) onSelectSession(fallback.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete session.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode === "idle" ? (
        <>
          <CustomSelect
            id="session-select"
            ariaLabel="Active session"
            value={activeSessionId}
            disabled={disabled}
            onChange={onSelectSession}
            options={sessions.map((s) => ({ value: s.id, label: s.name }))}
            className="min-w-[110px]"
          />

          <ActionButton
            size="sm"
            variant="ghost"
            disabled={disabled}
            aria-label="New session"
            onClick={(e) => {
              setDraftName("");
              setMode("create");
              e.currentTarget.blur();
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </ActionButton>

          <ActionButton
            size="sm"
            variant="ghost"
            disabled={disabled || !activeSession}
            aria-label="Rename session"
            onClick={(e) => {
              setDraftName(activeSession?.name ?? "");
              setMode("rename");
              e.currentTarget.blur();
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </ActionButton>

          <ActionButton
            size="sm"
            variant="ghost"
            disabled={disabled || sessions.length <= 1}
            aria-label="Delete session"
            onClick={(e) => {
              void handleDelete();
              e.currentTarget.blur();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </ActionButton>
        </>
      ) : (
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <label htmlFor="session-name-input" className="sr-only">
            Session name
          </label>
          <input
            id="session-name-input"
            type="text"
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder={mode === "create" ? "Session name" : "Rename session"}
            className="h-8 w-44 rounded-lg bg-zinc-900 border border-white/15 px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
          />
          <ActionButton type="submit" size="sm" variant="primary" aria-label="Save session">
            <Check className="h-3.5 w-3.5" />
          </ActionButton>
          <ActionButton
            size="sm"
            variant="ghost"
            aria-label="Cancel session edit"
            onClick={() => {
              setMode("idle");
              setError(null);
            }}
          >
            <X className="h-3.5 w-3.5" />
          </ActionButton>
        </form>
      )}

      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
