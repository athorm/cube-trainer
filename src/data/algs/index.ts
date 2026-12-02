import type { AlgCase, AlgSet } from "@/types/cube";
import { F2L_CASES } from "./f2l";
import { OLL_CASES } from "./oll";
import { PLL_CASES } from "./pll";

export { OLL_CASES, PLL_CASES, F2L_CASES };

export const ALL_ALG_CASES: AlgCase[] = [...OLL_CASES, ...PLL_CASES, ...F2L_CASES];

const CASE_BY_ID = new Map<string, AlgCase>(ALL_ALG_CASES.map((c) => [c.id, c]));

export function getAlgCaseById(id: string): AlgCase | undefined {
  return CASE_BY_ID.get(id);
}

export function getAlgCasesBySet(
  set: AlgSet,
  lookMode: "full" | "2look" = "full"
): AlgCase[] {
  if (set === "OLL") {
    if (lookMode === "2look") {
      return OLL_CASES.filter((c) => c.twoLook);
    }
    return OLL_CASES.filter((c) => c.group !== "2-Look EOLL");
  }
  if (set === "PLL") {
    return lookMode === "2look" ? PLL_CASES.filter((c) => c.twoLook) : PLL_CASES;
  }
  return F2L_CASES;
}
