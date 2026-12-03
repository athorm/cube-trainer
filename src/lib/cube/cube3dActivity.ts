let activeInteractions = 0;
let busyUntilMs = 0;

export function beginCube3DInteraction(): void {
  activeInteractions += 1;
}

export function endCube3DInteraction(tailMs = 350): void {
  activeInteractions = Math.max(0, activeInteractions - 1);
  busyUntilMs = Math.max(busyUntilMs, Date.now() + tailMs);
}

/**
 * Returns true while any 3D speedcube is being dragged, animating a move, or
 * finishing orbit damping — lets single-threaded mobile WASM inference yield
 * so 3D touch/playback stays locked at 60 FPS.
 */
export function isCube3DInteracting(): boolean {
  return activeInteractions > 0 || Date.now() < busyUntilMs;
}
