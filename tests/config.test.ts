import { describe, expect, it } from "vitest";
import { APP_NAME, NAV_ROUTES } from "@/lib/config";

describe("app config", () => {
  it("centralizes brand name and working Phase 1 routes without scanner", () => {
    expect(APP_NAME).toBe("CubeLens");
    expect(NAV_ROUTES.map((r) => r.href)).toEqual([
      "/",
      "/trainer",
      "/library",
      "/stats",
      "/settings",
    ]);
  });
});
