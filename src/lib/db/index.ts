import Dexie, { type EntityTable } from "dexie";
import { isValidAlg } from "@/lib/cube/engine";
import type {
  LearnedStatus,
  Penalty,
  Session,
  Solve,
  UserAlgPref,
} from "@/types/cube";

class CubeLensDB extends Dexie {
  sessions!: EntityTable<Session, "id">;
  solves!: EntityTable<Solve, "id">;
  algPrefs!: EntityTable<UserAlgPref, "caseId">;

  constructor() {
    super("CubeLensDB");
    this.version(1).stores({
      sessions: "id, createdAt",
      solves: "id, sessionId, createdAt",
      algPrefs: "caseId, learned, updatedAt",
    });
  }
}

export const db = new CubeLensDB();

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function ensureDefaultSession(): Promise<Session> {
  const existing = await db.sessions.orderBy("createdAt").first();
  if (existing) return existing;
  return createSession("Main");
}

export async function createSession(name: string): Promise<Session> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Session name cannot be empty");
  }
  const session: Session = {
    id: makeUuid(),
    name: trimmed,
    createdAt: new Date().toISOString(),
  };
  await db.sessions.add(session);
  return session;
}

export async function renameSession(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Session name cannot be empty");
  }
  await db.sessions.update(id, { name: trimmed });
}

export async function deleteSession(id: string): Promise<void> {
  const count = await db.sessions.count();
  if (count <= 1) {
    throw new Error("Cannot delete the last session");
  }
  await db.transaction("rw", db.sessions, db.solves, async () => {
    await db.solves.where("sessionId").equals(id).delete();
    await db.sessions.delete(id);
  });
}

export async function addSolve(
  input: Omit<Solve, "id" | "createdAt">
): Promise<Solve> {
  const solve: Solve = {
    ...input,
    id: makeUuid(),
    createdAt: new Date().toISOString(),
  };
  await db.solves.add(solve);
  return solve;
}

export async function updateSolvePenalty(
  id: string,
  penalty: Penalty
): Promise<void> {
  await db.solves.update(id, { penalty });
}

export async function deleteSolve(id: string): Promise<void> {
  await db.solves.delete(id);
}

export async function upsertAlgPref(
  pref: Omit<UserAlgPref, "updatedAt">
): Promise<UserAlgPref> {
  const customAlg = pref.customAlg?.trim();
  if (customAlg && !isValidAlg(customAlg)) {
    throw new Error(`Invalid custom algorithm notation: "${customAlg}"`);
  }
  const record: UserAlgPref = {
    caseId: pref.caseId,
    preferredAlgIndex: Math.max(0, Math.floor(pref.preferredAlgIndex)),
    customAlg: customAlg || undefined,
    learned: pref.learned,
    updatedAt: new Date().toISOString(),
  };
  await db.algPrefs.put(record);
  return record;
}

interface BackupPayload {
  version: 1;
  exportedAt: string;
  sessions: Session[];
  solves: Solve[];
  algPrefs: UserAlgPref[];
}

const VALID_PENALTIES = new Set<Penalty>(["none", "+2", "DNF"]);
const VALID_LEARNED = new Set<LearnedStatus>(["new", "learning", "learned"]);

function validateBackupPayload(data: unknown): BackupPayload {
  if (!data || typeof data !== "object") {
    throw new Error("Backup must be a JSON object");
  }
  const obj = data as Record<string, unknown>;
  if (
    !Array.isArray(obj.sessions) ||
    !Array.isArray(obj.solves) ||
    !Array.isArray(obj.algPrefs)
  ) {
    throw new Error("Backup is missing sessions, solves, or algPrefs arrays");
  }

  const sessions: Session[] = obj.sessions.map((s, idx) => {
    if (!s || typeof s !== "object") throw new Error(`Invalid session at ${idx}`);
    const rec = s as Record<string, unknown>;
    if (typeof rec.id !== "string" || typeof rec.name !== "string" || typeof rec.createdAt !== "string") {
      throw new Error(`Malformed session at ${idx}`);
    }
    return { id: rec.id, name: rec.name, createdAt: rec.createdAt };
  });

  const solves: Solve[] = obj.solves.map((s, idx) => {
    if (!s || typeof s !== "object") throw new Error(`Invalid solve at ${idx}`);
    const rec = s as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      typeof rec.sessionId !== "string" ||
      typeof rec.timeMs !== "number" ||
      !Number.isFinite(rec.timeMs) ||
      !VALID_PENALTIES.has(rec.penalty as Penalty) ||
      typeof rec.scramble !== "string" ||
      typeof rec.createdAt !== "string"
    ) {
      throw new Error(`Malformed solve at ${idx}`);
    }
    return {
      id: rec.id,
      sessionId: rec.sessionId,
      timeMs: rec.timeMs,
      penalty: rec.penalty as Penalty,
      scramble: rec.scramble,
      createdAt: rec.createdAt,
      verified: typeof rec.verified === "boolean" ? rec.verified : undefined,
    };
  });

  const algPrefs: UserAlgPref[] = obj.algPrefs.map((p, idx) => {
    if (!p || typeof p !== "object") throw new Error(`Invalid algPref at ${idx}`);
    const rec = p as Record<string, unknown>;
    if (
      typeof rec.caseId !== "string" ||
      typeof rec.preferredAlgIndex !== "number" ||
      !VALID_LEARNED.has(rec.learned as LearnedStatus)
    ) {
      throw new Error(`Malformed algPref at ${idx}`);
    }
    if (typeof rec.customAlg === "string" && rec.customAlg.trim() && !isValidAlg(rec.customAlg)) {
      throw new Error(`Invalid customAlg in backup at ${idx}`);
    }
    return {
      caseId: rec.caseId,
      preferredAlgIndex: rec.preferredAlgIndex,
      customAlg: typeof rec.customAlg === "string" ? rec.customAlg.trim() || undefined : undefined,
      learned: rec.learned as LearnedStatus,
      updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : new Date().toISOString(),
    };
  });

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : new Date().toISOString(),
    sessions,
    solves,
    algPrefs,
  };
}

export async function exportBackupJson(): Promise<string> {
  const [sessions, solves, algPrefs] = await Promise.all([
    db.sessions.toArray(),
    db.solves.toArray(),
    db.algPrefs.toArray(),
  ]);
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions,
    solves,
    algPrefs,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(
  raw: string
): Promise<{ sessions: number; solves: number; algPrefs: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid JSON file");
  }
  const validated = validateBackupPayload(parsed);

  await db.transaction("rw", db.sessions, db.solves, db.algPrefs, async () => {
    await db.sessions.clear();
    await db.solves.clear();
    await db.algPrefs.clear();
    if (validated.sessions.length > 0) {
      await db.sessions.bulkPut(validated.sessions);
    }
    if (validated.solves.length > 0) {
      await db.solves.bulkPut(validated.solves);
    }
    if (validated.algPrefs.length > 0) {
      await db.algPrefs.bulkPut(validated.algPrefs);
    }
  });

  return {
    sessions: validated.sessions.length,
    solves: validated.solves.length,
    algPrefs: validated.algPrefs.length,
  };
}

export async function clearAllData(): Promise<void> {
  await db.transaction("rw", db.sessions, db.solves, db.algPrefs, async () => {
    await db.solves.clear();
    await db.sessions.clear();
    await db.algPrefs.clear();
  });
}
