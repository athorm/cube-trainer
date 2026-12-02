export type FaceColor = "U" | "R" | "F" | "D" | "L" | "B";

/**
 * 54 stickers in standard URFDLB face order:
 * U: 0..8, R: 9..17, F: 18..26, D: 27..35, L: 36..44, B: 45..53
 */
export type CubeState54 = readonly FaceColor[];

export type Penalty = "none" | "+2" | "DNF";

export interface Session {
  id: string;
  name: string;
  createdAt: string;
}

export interface Solve {
  id: string;
  sessionId: string;
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  createdAt: string;
  verified?: boolean;
}

export type AlgSet = "OLL" | "PLL" | "F2L";
export type LearnedStatus = "new" | "learning" | "learned";

export interface AlgCase {
  id: string;
  set: AlgSet;
  name: string;
  group: string;
  twoLook?: boolean;
  algs: string[];
}

export interface UserAlgPref {
  caseId: string;
  preferredAlgIndex: number;
  customAlg?: string;
  learned: LearnedStatus;
  updatedAt: string;
}

export type ScramblePreviewMode = "2d" | "3d" | "hidden";

export interface AppSettings {
  lookMode: "full" | "2look";
  inspectionEnabled: boolean;
  timerHoldMs: number;
  scramblePreviewMode: ScramblePreviewMode;
  activeSessionId: string;
}
