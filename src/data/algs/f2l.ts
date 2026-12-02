import type { AlgCase } from "@/types/cube";

/**
 * All 41 standard F2L cases (front-right FR slot, cross on D).
 */
export const F2L_CASES: AlgCase[] = [
  // Basic Inserts (1-4)
  { id: "f2l-01", set: "F2L", name: "F2L 1", group: "Basic Inserts", algs: ["U R U' R'"] },
  { id: "f2l-02", set: "F2L", name: "F2L 2", group: "Basic Inserts", algs: ["F R' F' R", "U' F' U F"] },
  { id: "f2l-03", set: "F2L", name: "F2L 3", group: "Basic Inserts", algs: ["F' U' F"] },
  { id: "f2l-04", set: "F2L", name: "F2L 4", group: "Basic Inserts", algs: ["R U R'"] },

  // Split Pairs — White/D Sticker Facing Side (5-10)
  { id: "f2l-05", set: "F2L", name: "F2L 5", group: "Split Pairs", algs: ["U' R U R' U2 R U' R'"] },
  { id: "f2l-06", set: "F2L", name: "F2L 6", group: "Split Pairs", algs: ["d R' U' R U2 R' U R"] },
  { id: "f2l-07", set: "F2L", name: "F2L 7", group: "Split Pairs", algs: ["U' R U2 R' U2 R U' R'"] },
  { id: "f2l-08", set: "F2L", name: "F2L 8", group: "Split Pairs", algs: ["d R' U2 R U2 R' U R"] },
  { id: "f2l-09", set: "F2L", name: "F2L 9", group: "Split Pairs", algs: ["U' R U' R' U F' U' F"] },
  { id: "f2l-10", set: "F2L", name: "F2L 10", group: "Split Pairs", algs: ["U' R U R' U R U R'"] },

  // Connected Pairs in U (11-16)
  { id: "f2l-11", set: "F2L", name: "F2L 11", group: "Connected Pairs", algs: ["U' R U2 R' U F' U' F"] },
  { id: "f2l-12", set: "F2L", name: "F2L 12", group: "Connected Pairs", algs: ["R U' R' U R U' R' U2 R U' R'"] },
  { id: "f2l-13", set: "F2L", name: "F2L 13", group: "Connected Pairs", algs: ["d R' U R U' R' U' R"] },
  { id: "f2l-14", set: "F2L", name: "F2L 14", group: "Connected Pairs", algs: ["U' R U' R' U R U R'"] },
  { id: "f2l-15", set: "F2L", name: "F2L 15", group: "Connected Pairs", algs: ["R' D' R U' R' D R U R U' R'"] },
  { id: "f2l-16", set: "F2L", name: "F2L 16", group: "Connected Pairs", algs: ["R U' R' U2 F' U' F"] },

  // Corner Pointing Up (17-24)
  { id: "f2l-17", set: "F2L", name: "F2L 17", group: "Corner Up", algs: ["R U2 R' U' R U R'"] },
  { id: "f2l-18", set: "F2L", name: "F2L 18", group: "Corner Up", algs: ["y' R' U2 R U R' U' R"] },
  { id: "f2l-19", set: "F2L", name: "F2L 19", group: "Corner Up", algs: ["U R U2 R' U R U' R'"] },
  { id: "f2l-20", set: "F2L", name: "F2L 20", group: "Corner Up", algs: ["y' U' R' U2 R U' R' U R"] },
  { id: "f2l-21", set: "F2L", name: "F2L 21", group: "Corner Up", algs: ["U2 R U R' U R U' R'"] },
  { id: "f2l-22", set: "F2L", name: "F2L 22", group: "Corner Up", algs: ["F' L' U2 L F"] },
  { id: "f2l-23", set: "F2L", name: "F2L 23", group: "Corner Up", algs: ["U R U' R' U' R U' R' U R U' R'"] },
  { id: "f2l-24", set: "F2L", name: "F2L 24", group: "Corner Up", algs: ["F U R U' R' F' R U' R'"] },

  // Corner in Slot, Edge in U (25-30)
  { id: "f2l-25", set: "F2L", name: "F2L 25", group: "Corner in Slot", algs: ["U' F' R U R' U' R' F R"] },
  { id: "f2l-26", set: "F2L", name: "F2L 26", group: "Corner in Slot", algs: ["U R U' R' F R' F' R"] },
  { id: "f2l-27", set: "F2L", name: "F2L 27", group: "Corner in Slot", algs: ["R U' R' U R U' R'"] },
  { id: "f2l-28", set: "F2L", name: "F2L 28", group: "Corner in Slot", algs: ["R U R' U' F R' F' R"] },
  { id: "f2l-29", set: "F2L", name: "F2L 29", group: "Corner in Slot", algs: ["R' F R F' U R U' R'"] },
  { id: "f2l-30", set: "F2L", name: "F2L 30", group: "Corner in Slot", algs: ["R U R' U' R U R'"] },

  // Edge in Slot, Corner in U (31-36)
  { id: "f2l-31", set: "F2L", name: "F2L 31", group: "Edge in Slot", algs: ["U' R' F R F' R U' R'"] },
  { id: "f2l-32", set: "F2L", name: "F2L 32", group: "Edge in Slot", algs: ["R U R' U' R U R' U' R U R'"] },
  { id: "f2l-33", set: "F2L", name: "F2L 33", group: "Edge in Slot", algs: ["U' R U' R' U2 R U' R'"] },
  { id: "f2l-34", set: "F2L", name: "F2L 34", group: "Edge in Slot", algs: ["U R U R' U2 R U R'"] },
  { id: "f2l-35", set: "F2L", name: "F2L 35", group: "Edge in Slot", algs: ["U' R U R' d R' U' R"] },
  { id: "f2l-36", set: "F2L", name: "F2L 36", group: "Edge in Slot", algs: ["U F' U' F U' R U R'"] },

  // Both Pieces in Slot (37-41)
  { id: "f2l-37", set: "F2L", name: "F2L 37", group: "Both in Slot", algs: ["R2 U2 F R2 F' U2 R' U R'"] },
  { id: "f2l-38", set: "F2L", name: "F2L 38", group: "Both in Slot", algs: ["R U' R' U' R U R' U2 R U' R'"] },
  { id: "f2l-39", set: "F2L", name: "F2L 39", group: "Both in Slot", algs: ["R U' R' U R U2 R' U R U' R'"] },
  { id: "f2l-40", set: "F2L", name: "F2L 40", group: "Both in Slot", algs: ["R U' R' F' L' U2 L F"] },
  { id: "f2l-41", set: "F2L", name: "F2L 41", group: "Both in Slot", algs: ["R U' R' U' R U' R' U y' R' U' R"] },
];
