import { describe, expect, it } from "vitest";
import { APP_NAME, NAV_ROUTES } from "@/lib/config";

describe("app config", () => {
  it("centralizes brand name and working Phase 2 routes including /scanner", () => {
    expect(APP_NAME).toBe("CubeLens");
    expect(NAV_ROUTES.map((r) => r.href)).toEqual([
      "/",
      "/scanner",
      "/trainer",
      "/library",
      "/stats",
      "/settings",
    ]);
  });
});
