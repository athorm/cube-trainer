import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addSolve,
  clearAllData,
  createSession,
  db,
  deleteSession,
  deleteSolve,
  ensureDefaultSession,
  exportBackupJson,
  importBackupJson,
  renameSession,
  updateSolvePenalty,
  upsertAlgPref,
} from "@/lib/db";

describe("Dexie local persistence", () => {
  beforeEach(async () => {
    await clearAllData();
  });

  it("creates a default session, saves solves with UUID/ISO timestamps, and refuses deleting the last session", async () => {
    const def = await ensureDefaultSession();
    expect(def.id).toMatch(/^[0-9a-f-]{36}$/i);
    await expect(deleteSession(def.id)).rejects.toThrow(/last session/i);

    await renameSession(def.id, "Main 3x3");
    expect((await db.sessions.get(def.id))?.name).toBe("Main 3x3");

    const s2 = await createSession("OH");
    const solve = await addSolve({
      sessionId: s2.id,
      timeMs: 11234,
      penalty: "none",
      scramble: "R U R' U'",
    });
    expect(solve.id).toMatch(/^[0-9a-f-]{36}$/i);
    await updateSolvePenalty(solve.id, "+2");
    const updated = await db.solves.get(solve.id);
    expect(updated?.penalty).toBe("+2");
    expect(updated?.timeMs).toBe(11234);

    const solve2 = await addSolve({
      sessionId: s2.id,
      timeMs: 12000,
      penalty: "none",
      scramble: "U2 F2",
    });
    await deleteSolve(solve2.id);
    expect(await db.solves.get(solve2.id)).toBeUndefined();

    await deleteSession(s2.id);
    expect(await db.solves.where("sessionId").equals(s2.id).count()).toBe(0);
  });

  it("rejects invalid customAlg notation on upsertAlgPref and saves valid prefs", async () => {
    await expect(
      upsertAlgPref({
        caseId: "pll-t",
        preferredAlgIndex: 0,
        customAlg: "R Q Z9",
        learned: "learning",
      })
    ).rejects.toThrow(/invalid/i);

    const saved = await upsertAlgPref({
      caseId: "pll-t",
      preferredAlgIndex: 0,
      customAlg: "R U R' U' R' F R2 U' R' U' R U R' F'",
      learned: "learned",
    });
    expect(saved.learned).toBe("learned");
    expect((await db.algPrefs.get("pll-t"))?.learned).toBe("learned");
  });

  it("roundtrips JSON backup export/import and aborts safely on corrupt JSON", async () => {
    const def = await ensureDefaultSession();
    await addSolve({
      sessionId: def.id,
      timeMs: 9500,
      penalty: "none",
      scramble: "U2 R2",
    });
    await upsertAlgPref({
      caseId: "oll-27",
      preferredAlgIndex: 0,
      learned: "learned",
    });

    const json = await exportBackupJson();

    await expect(importBackupJson("{not valid json")).rejects.toThrow();
    await expect(importBackupJson('{"version":1,"sessions":"bad"}')).rejects.toThrow();
    expect(await db.solves.count()).toBe(1);

    await clearAllData();
    const summary = await importBackupJson(json);
    expect(summary).toEqual({ sessions: 1, solves: 1, algPrefs: 1 });
    expect(await db.solves.count()).toBe(1);
    expect((await db.algPrefs.get("oll-27"))?.learned).toBe("learned");
  });
});
