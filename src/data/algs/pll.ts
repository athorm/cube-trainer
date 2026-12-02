import type { AlgCase } from "@/types/cube";

/**
 * All 21 PLL cases. Six cases have twoLook: true (T, Y, Ua, Ub, H, Z).
 */
export const PLL_CASES: AlgCase[] = [
  // Edge Only (EPLL)
  {
    id: "pll-ua",
    set: "PLL",
    name: "Ua Perm",
    group: "Edges Only",
    twoLook: true,
    algs: ["R U' R U R U R U' R' U' R2", "M2 U M U2 M' U M2"],
  },
  {
    id: "pll-ub",
    set: "PLL",
    name: "Ub Perm",
    group: "Edges Only",
    twoLook: true,
    algs: ["R2 U R U R' U' R' U' R' U R'", "M2 U' M U2 M' U' M2"],
  },
  {
    id: "pll-h",
    set: "PLL",
    name: "H Perm",
    group: "Edges Only",
    twoLook: true,
    algs: ["M2 U M2 U2 M2 U M2"],
  },
  {
    id: "pll-z",
    set: "PLL",
    name: "Z Perm",
    group: "Edges Only",
    twoLook: true,
    algs: ["M' U M2 U M2 U M' U2 M2"],
  },

  // Corner Only (CPLL)
  {
    id: "pll-aa",
    set: "PLL",
    name: "Aa Perm",
    group: "Corners Only",
    algs: ["x R' U R' D2 R U' R' D2 R2 x'"],
  },
  {
    id: "pll-ab",
    set: "PLL",
    name: "Ab Perm",
    group: "Corners Only",
    algs: ["x R2 D2 R U R' D2 R U' R x'"],
  },
  {
    id: "pll-e",
    set: "PLL",
    name: "E Perm",
    group: "Corners Only",
    algs: ["x' R U' R' D R U R' D' R U R' D R U' R' D' x"],
  },

  // Adjacent Corner Swap
  {
    id: "pll-t",
    set: "PLL",
    name: "T Perm",
    group: "Adjacent Corner Swap",
    twoLook: true,
    algs: ["R U R' U' R' F R2 U' R' U' R U R' F'"],
  },
  {
    id: "pll-f",
    set: "PLL",
    name: "F Perm",
    group: "Adjacent Corner Swap",
    algs: ["R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"],
  },
  {
    id: "pll-ja",
    set: "PLL",
    name: "Ja Perm",
    group: "Adjacent Corner Swap",
    algs: ["L' U' L F L' U' L U L F' L2 U L"],
  },
  {
    id: "pll-jb",
    set: "PLL",
    name: "Jb Perm",
    group: "Adjacent Corner Swap",
    algs: ["R U R' F' R U R' U' R' F R2 U' R'"],
  },
  {
    id: "pll-ra",
    set: "PLL",
    name: "Ra Perm",
    group: "Adjacent Corner Swap",
    algs: ["R U' R' U' R U R D R' U' R D' R' U2 R'"],
  },
  {
    id: "pll-rb",
    set: "PLL",
    name: "Rb Perm",
    group: "Adjacent Corner Swap",
    algs: ["R' U2 R U2 R' F R U R' U' R' F' R2"],
  },

  // Diagonal Corner Swap
  {
    id: "pll-y",
    set: "PLL",
    name: "Y Perm",
    group: "Diagonal Corner Swap",
    twoLook: true,
    algs: ["F R U' R' U' R U R' F' R U R' U' R' F R F'"],
  },
  {
    id: "pll-v",
    set: "PLL",
    name: "V Perm",
    group: "Diagonal Corner Swap",
    algs: ["R' U R' d' R' F' R2 U' R' U R' F R F"],
  },
  {
    id: "pll-na",
    set: "PLL",
    name: "Na Perm",
    group: "Diagonal Corner Swap",
    algs: ["R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"],
  },
  {
    id: "pll-nb",
    set: "PLL",
    name: "Nb Perm",
    group: "Diagonal Corner Swap",
    algs: ["R' U R U' R' F' U' F R U R' F R' F' R U' R"],
  },

  // G Perms
  {
    id: "pll-ga",
    set: "PLL",
    name: "Ga Perm",
    group: "G Perms",
    algs: ["R2 U R' U R' U' R U' R2 D U' R' U R D'"],
  },
  {
    id: "pll-gb",
    set: "PLL",
    name: "Gb Perm",
    group: "G Perms",
    algs: ["R' U' R U D' R2 U R' U R U' R U' R2 D"],
  },
  {
    id: "pll-gc",
    set: "PLL",
    name: "Gc Perm",
    group: "G Perms",
    algs: ["R2 U' R U' R U R' U R2 D' U R U' R' D"],
  },
  {
    id: "pll-gd",
    set: "PLL",
    name: "Gd Perm",
    group: "G Perms",
    algs: ["R U R' U' D R2 U' R U' R' U R' U R2 D'"],
  },
];
