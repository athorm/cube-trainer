export type CubeColorName =
  | "yellow"
  | "white"
  | "green"
  | "orange"
  | "blue"
  | "red";

export const ALL_CUBE_COLORS: readonly CubeColorName[] = [
  "yellow",
  "white",
  "green",
  "orange",
  "blue",
  "red",
] as const;

export const CUBE_COLOR_HEX: Record<CubeColorName, string> = {
  yellow: "#facc15",
  white: "#f4f4f5",
  green: "#22c55e",
  orange: "#f97316",
  blue: "#3b82f6",
  red: "#ef4444",
};
