import type { AlgCase } from "@/types/cube";

/**
 * 57 Full OLL cases (standard numbering OLL 1..57) + 3 2-Look EOLL cases.
 * OCLL cases (OLL 21..27) have twoLook: true so 2-Look OLL = 3 EOLL + 7 OCLL = 10 cases.
 */
export const OLL_CASES: AlgCase[] = [
  // 2-Look EOLL (Edge Orientation — orient U edges regardless of corners)
  {
    id: "oll-eoll-dot",
    set: "OLL",
    name: "2-Look EOLL (Dot)",
    group: "2-Look EOLL",
    twoLook: true,
    algs: ["F R U R' U' F' f R U R' U' f'"],
  },
  {
    id: "oll-eoll-line",
    set: "OLL",
    name: "2-Look EOLL (Line)",
    group: "2-Look EOLL",
    twoLook: true,
    algs: ["F R U R' U' F'"],
  },
  {
    id: "oll-eoll-l",
    set: "OLL",
    name: "2-Look EOLL (L-Shape)",
    group: "2-Look EOLL",
    twoLook: true,
    algs: ["f R U R' U' f'"],
  },

  // Dot Shapes (1-4, 17-20)
  {
    id: "oll-01",
    set: "OLL",
    name: "OLL 1 (Runway)",
    group: "Dot",
    algs: ["R U2 R2 F R F' U2 R' F R F'"],
  },
  {
    id: "oll-02",
    set: "OLL",
    name: "OLL 2 (Zamboni)",
    group: "Dot",
    algs: ["F R U R' U' F' f R U R' U' f'", "U r U r' U2 r U2 R' U2 R U' r'"],
  },
  {
    id: "oll-03",
    set: "OLL",
    name: "OLL 3 (Anti-Mouse)",
    group: "Dot",
    algs: ["f R U R' U' f' U' F R U R' U' F'"],
  },
  {
    id: "oll-04",
    set: "OLL",
    name: "OLL 4 (Mouse)",
    group: "Dot",
    algs: ["f R U R' U' f' U F R U R' U' F'"],
  },

  // Square Shapes (5-6)
  {
    id: "oll-05",
    set: "OLL",
    name: "OLL 5 (Righty Square)",
    group: "Square",
    algs: ["r' U2 R U R' U r"],
  },
  {
    id: "oll-06",
    set: "OLL",
    name: "OLL 6 (Lefty Square)",
    group: "Square",
    algs: ["r U2 R' U' R U' r'"],
  },

  // Small Lightning Bolts (7-8, 11-12)
  {
    id: "oll-07",
    set: "OLL",
    name: "OLL 7 (Wide Sune)",
    group: "Small Lightning",
    algs: ["r U R' U R U2 r'"],
  },
  {
    id: "oll-08",
    set: "OLL",
    name: "OLL 8 (Left Wide Sune)",
    group: "Small Lightning",
    algs: ["l' U' L U' L' U2 l"],
  },

  // Fish Shapes (9-10, 35, 37)
  {
    id: "oll-09",
    set: "OLL",
    name: "OLL 9 (Kite)",
    group: "Fish",
    algs: ["R U R' U' R' F R2 U R' U' F'"],
  },
  {
    id: "oll-10",
    set: "OLL",
    name: "OLL 10 (Anti-Kite)",
    group: "Fish",
    algs: ["R U R' U R' F R F' R U2 R'"],
  },
  {
    id: "oll-11",
    set: "OLL",
    name: "OLL 11 (Downstairs)",
    group: "Small Lightning",
    algs: ["r U R' U R' F R F' R U2 r'"],
  },
  {
    id: "oll-12",
    set: "OLL",
    name: "OLL 12 (Upstairs)",
    group: "Small Lightning",
    algs: ["M' R' U' R U' R' U2 R U' R r'"],
  },

  // Knight Move Shapes (13-16)
  {
    id: "oll-13",
    set: "OLL",
    name: "OLL 13 (Gun)",
    group: "Knight Move",
    algs: ["F U R U' R2 F' R U R U' R'"],
  },
  {
    id: "oll-14",
    set: "OLL",
    name: "OLL 14 (Anti-Gun)",
    group: "Knight Move",
    algs: ["R' F R U R' F' R F U' F'"],
  },
  {
    id: "oll-15",
    set: "OLL",
    name: "OLL 15 (Squeegee)",
    group: "Knight Move",
    algs: ["l' U' l L' U' L U l' U l"],
  },
  {
    id: "oll-16",
    set: "OLL",
    name: "OLL 16 (Anti-Squeegee)",
    group: "Knight Move",
    algs: ["r U r' R U R' U' r U' r'"],
  },

  // Remaining Dot Shapes (17-20)
  {
    id: "oll-17",
    set: "OLL",
    name: "OLL 17 (Slash)",
    group: "Dot",
    algs: ["R U R' U R' F R F' U2 R' F R F'"],
  },
  {
    id: "oll-18",
    set: "OLL",
    name: "OLL 18 (Crown)",
    group: "Dot",
    algs: ["r U R' U R U2 r2 U' R U' R' U2 r"],
  },
  {
    id: "oll-19",
    set: "OLL",
    name: "OLL 19 (Bunny)",
    group: "Dot",
    algs: ["r' R U R U R' U' M' R' F R F'"],
  },
  {
    id: "oll-20",
    set: "OLL",
    name: "OLL 20 (X)",
    group: "Dot",
    algs: ["r U R' U' M2 U R U' R' U' M'"],
  },

  // All Edges Oriented / OCLL (21-27) — shared with 2-Look OLL
  {
    id: "oll-21",
    set: "OLL",
    name: "OLL 21 (H)",
    group: "OCLL",
    twoLook: true,
    algs: ["R U2 R' U' R U R' U' R U' R'", "F R U R' U' R U R' U' R U R' U' F'"],
  },
  {
    id: "oll-22",
    set: "OLL",
    name: "OLL 22 (Pi)",
    group: "OCLL",
    twoLook: true,
    algs: ["R U2 R2 U' R2 U' R2 U2 R"],
  },
  {
    id: "oll-23",
    set: "OLL",
    name: "OLL 23 (Headlights)",
    group: "OCLL",
    twoLook: true,
    algs: ["R2 D' R U2 R' D R U2 R"],
  },
  {
    id: "oll-24",
    set: "OLL",
    name: "OLL 24 (Chameleon)",
    group: "OCLL",
    twoLook: true,
    algs: ["r U R' U' r' F R F'"],
  },
  {
    id: "oll-25",
    set: "OLL",
    name: "OLL 25 (Bowtie)",
    group: "OCLL",
    twoLook: true,
    algs: ["F' r U R' U' r' F R"],
  },
  {
    id: "oll-26",
    set: "OLL",
    name: "OLL 26 (Antisune)",
    group: "OCLL",
    twoLook: true,
    algs: ["R U2 R' U' R U' R'"],
  },
  {
    id: "oll-27",
    set: "OLL",
    name: "OLL 27 (Sune)",
    group: "OCLL",
    twoLook: true,
    algs: ["R U R' U R U2 R'"],
  },

  // Corners Oriented (28, 57)
  {
    id: "oll-28",
    set: "OLL",
    name: "OLL 28 (Stealth)",
    group: "Corners Oriented",
    algs: ["r U R' U' M U R U' R'"],
  },

  // Awkward Shapes (29-30, 41-42)
  {
    id: "oll-29",
    set: "OLL",
    name: "OLL 29 (Spotted Chameleon)",
    group: "Awkward",
    algs: ["R U R' U' R U' R' F' U' F R U R'"],
  },
  {
    id: "oll-30",
    set: "OLL",
    name: "OLL 30 (Anti-Spotted Chameleon)",
    group: "Awkward",
    algs: ["F R' F R2 U' R' U' R U R' F2"],
  },

  // P Shapes (31-32, 43-44)
  {
    id: "oll-31",
    set: "OLL",
    name: "OLL 31 (Couch)",
    group: "P-Shape",
    algs: ["R' U' F U R U' R' F' R"],
  },
  {
    id: "oll-32",
    set: "OLL",
    name: "OLL 32 (Anti-Couch)",
    group: "P-Shape",
    algs: ["L U F' U' L' U L F L'"],
  },

  // T Shapes (33, 45)
  {
    id: "oll-33",
    set: "OLL",
    name: "OLL 33 (Key)",
    group: "T-Shape",
    algs: ["R U R' U' R' F R F'"],
  },

  // C Shapes (34, 46)
  {
    id: "oll-34",
    set: "OLL",
    name: "OLL 34 (City)",
    group: "C-Shape",
    algs: ["R U R2 U' R' F R U R U' F'"],
  },
  {
    id: "oll-35",
    set: "OLL",
    name: "OLL 35 (Fish Salad)",
    group: "Fish",
    algs: ["R U2 R2 F R F' R U2 R'"],
  },

  // W Shapes (36, 38)
  {
    id: "oll-36",
    set: "OLL",
    name: "OLL 36 (Sea Mew)",
    group: "W-Shape",
    algs: ["L' U' L U' L' U L U L F' L' F"],
  },
  {
    id: "oll-37",
    set: "OLL",
    name: "OLL 37 (Mounted Fish)",
    group: "Fish",
    algs: ["F R' F' R U R U' R'"],
  },
  {
    id: "oll-38",
    set: "OLL",
    name: "OLL 38 (Mario)",
    group: "W-Shape",
    algs: ["R U R' U R U' R' U' R' F R F'"],
  },

  // Big Lightning Bolts (39-40)
  {
    id: "oll-39",
    set: "OLL",
    name: "OLL 39 (Fung)",
    group: "Big Lightning",
    algs: ["L F' L' U' L U F U' L'"],
  },
  {
    id: "oll-40",
    set: "OLL",
    name: "OLL 40 (Anti-Fung)",
    group: "Big Lightning",
    algs: ["R' F R U R' U' F' U R"],
  },
  {
    id: "oll-41",
    set: "OLL",
    name: "OLL 41 (Awkward Fish)",
    group: "Awkward",
    algs: ["R U R' U R U2 R' F R U R' U' F'"],
  },
  {
    id: "oll-42",
    set: "OLL",
    name: "OLL 42 (Left Awkward Fish)",
    group: "Awkward",
    algs: ["R' U' R U' R' U2 R F R U R' U' F'"],
  },
  {
    id: "oll-43",
    set: "OLL",
    name: "OLL 43 (Anti-P)",
    group: "P-Shape",
    algs: ["f' L' U' L U f"],
  },
  {
    id: "oll-44",
    set: "OLL",
    name: "OLL 44 (P)",
    group: "P-Shape",
    algs: ["f R U R' U' f'"],
  },
  {
    id: "oll-45",
    set: "OLL",
    name: "OLL 45 (Suit Up)",
    group: "T-Shape",
    algs: ["F R U R' U' F'"],
  },
  {
    id: "oll-46",
    set: "OLL",
    name: "OLL 46 (Seein' Headlights)",
    group: "C-Shape",
    algs: ["R' U' R' F R F' U R"],
  },

  // Small L Shapes (47-50, 53-54)
  {
    id: "oll-47",
    set: "OLL",
    name: "OLL 47 (Anti-Breakneck)",
    group: "Small L",
    algs: ["F' L' U' L U L' U' L U F"],
  },
  {
    id: "oll-48",
    set: "OLL",
    name: "OLL 48 (Breakneck)",
    group: "Small L",
    algs: ["F R U R' U' R U R' U' F'"],
  },
  {
    id: "oll-49",
    set: "OLL",
    name: "OLL 49 (Right Back Squeezy)",
    group: "Small L",
    algs: ["r U' r2 U r2 U r2 U' r"],
  },
  {
    id: "oll-50",
    set: "OLL",
    name: "OLL 50 (Right Front Squeezy)",
    group: "Small L",
    algs: ["r' U r2 U' r2 U' r2 U r'"],
  },

  // I Shapes (51-52, 55-56)
  {
    id: "oll-51",
    set: "OLL",
    name: "OLL 51 (Bottlecap)",
    group: "I-Shape",
    algs: ["f R U R' U' R U R' U' f'"],
  },
  {
    id: "oll-52",
    set: "OLL",
    name: "OLL 52 (Rice Cooker)",
    group: "I-Shape",
    algs: ["R U R' U R d' R U' R' F'"],
  },
  {
    id: "oll-53",
    set: "OLL",
    name: "OLL 53 (Frying Pan)",
    group: "Small L",
    algs: ["l' U' L U' L' U L U' L' U2 l"],
  },
  {
    id: "oll-54",
    set: "OLL",
    name: "OLL 54 (Anti-Frying Pan)",
    group: "Small L",
    algs: ["r U R' U R U' R' U R U2 r'"],
  },
  {
    id: "oll-55",
    set: "OLL",
    name: "OLL 55 (Highway)",
    group: "I-Shape",
    algs: ["R' F R U R U' R2 F' R2 U' R' U R U R'"],
  },
  {
    id: "oll-56",
    set: "OLL",
    name: "OLL 56 (Streetlights)",
    group: "I-Shape",
    algs: ["r U r' U R U' R' U R U' R' r U' r'"],
  },
  {
    id: "oll-57",
    set: "OLL",
    name: "OLL 57 (Mummy)",
    group: "Corners Oriented",
    algs: ["R U R' U' M' U R U' r'"],
  },
];
