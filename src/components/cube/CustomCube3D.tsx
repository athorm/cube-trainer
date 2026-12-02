"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ScrambleNet2DSvg } from "@/components/cube/ScrambleNet2DSvg";
import {
  buildCubieGrid,
  buildPlaybackTimeline,
  type Axis3,
  type CubieCoord,
} from "@/lib/cube/moveAnim";
import type { CubeStyle } from "@/store/settings";
import type { CubeState54, FaceColor } from "@/types/cube";

const FACE_COLORS: Record<FaceColor, number> = {
  U: 0xf1f2f5, // crisp speedcube white
  D: 0xffd21f, // rich speedcube yellow
  F: 0x12c458, // bright emerald green
  B: 0x1c6df2, // cobalt blue
  R: 0xe52534, // vibrant crimson red
  L: 0xff7214, // bright tangerine orange
};

const HOME_THETA = 0.56; // ~32 deg right of Front
const HOME_PHI = 1.08; // ~28 deg elevation above horizon
const CAMERA_DIST = 6.15;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createRoundedTileGeometry(
  size: number,
  radius: number,
  depth: number,
  bevel: number
): THREE.ExtrudeGeometry {
  const half = size / 2;
  const r = Math.min(radius, half * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 6,
  });
  geo.center();
  return geo;
}

function orientTileForNormal(
  mesh: THREE.Mesh,
  normal: readonly [number, number, number],
  offset: number
): void {
  const [nx, ny, nz] = normal;
  mesh.position.set(nx * offset, ny * offset, nz * offset);
  if (nx === 1) mesh.rotation.set(0, Math.PI / 2, 0);
  else if (nx === -1) mesh.rotation.set(0, -Math.PI / 2, 0);
  else if (ny === 1) mesh.rotation.set(-Math.PI / 2, 0, 0);
  else if (ny === -1) mesh.rotation.set(Math.PI / 2, 0, 0);
  else if (nz === -1) mesh.rotation.set(0, Math.PI, 0);
}

interface ActiveTurn {
  axis: Axis3;
  angleRad: number;
  includesCubie: (x: number, y: number, z: number) => boolean;
  startMs: number;
  durationMs: number;
  targetStep: number;
  continuePlaying: boolean;
}

interface CustomCube3DProps {
  setupState: CubeState54;
  alg?: string;
  controlPanel?: "bottom-row" | "none";
  tempoScale?: number;
  cubeStyle?: CubeStyle;
  className?: string;
}

interface CubieEntry {
  coord: CubieCoord;
  group: THREE.Group;
  tileByStateIdx: Map<number, THREE.Mesh>;
}

export function CustomCube3D({
  setupState,
  alg = "",
  controlPanel = "none",
  tempoScale = 1,
  cubeStyle = "stickerless",
  className = "",
}: CustomCube3DProps) {
  const timeline = useMemo(
    () => buildPlaybackTimeline(setupState, alg),
    [setupState, alg]
  );

  const [step, setStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeMoveLabel, setActiveMoveLabel] = useState<string | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const cubiesRef = useRef<CubieEntry[]>([]);
  const cubeRootRef = useRef<THREE.Group | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const faceMaterialsRef = useRef<Record<FaceColor, THREE.MeshPhysicalMaterial> | null>(
    null
  );
  const activeTurnRef = useRef<ActiveTurn | null>(null);
  const stepRef = useRef(0);
  const isPlayingRef = useRef(false);
  const tempoRef = useRef(tempoScale);
  const timelineRef = useRef(timeline);

  useEffect(() => {
    tempoRef.current = Math.max(0.25, tempoScale);
  }, [tempoScale]);

  useEffect(() => {
    timelineRef.current = timeline;
  }, [timeline]);

  const applyStickerState = useCallback((state: CubeState54) => {
    const mats = faceMaterialsRef.current;
    if (!mats) return;
    for (const entry of cubiesRef.current) {
      for (const [idx, mesh] of entry.tileByStateIdx.entries()) {
        mesh.material = mats[state[idx]];
      }
    }
  }, []);

  const detachPivotToRoot = useCallback(() => {
    const root = cubeRootRef.current;
    const pivot = pivotRef.current;
    if (!root || !pivot) return;
    while (pivot.children.length > 0) {
      const child = pivot.children[0];
      pivot.remove(child);
      root.add(child);
    }
    pivot.rotation.set(0, 0, 0);
    for (const entry of cubiesRef.current) {
      entry.group.position.set(entry.coord.x, entry.coord.y, entry.coord.z);
      entry.group.rotation.set(0, 0, 0);
    }
  }, []);

  const beginMoveTurn = useCallback(
    (
      moveIndex: number,
      direction: 1 | -1,
      continuePlaying: boolean
    ) => {
      const tl = timelineRef.current;
      const spec = tl.moves[moveIndex];
      const root = cubeRootRef.current;
      const pivot = pivotRef.current;
      if (!spec || !root || !pivot) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setActiveMoveLabel(null);
        return;
      }

      detachPivotToRoot();
      const baseStep = direction === 1 ? moveIndex : moveIndex + 1;
      applyStickerState(tl.states[baseStep]);

      for (const entry of cubiesRef.current) {
        if (spec.includesCubie(entry.coord.x, entry.coord.y, entry.coord.z)) {
          root.remove(entry.group);
          pivot.add(entry.group);
        }
      }

      const isDouble = Math.abs(spec.angleRad) > Math.PI * 0.75;
      const baseMs = isDouble ? 420 : 310;
      const durationMs = Math.max(90, baseMs / tempoRef.current);

      setActiveMoveLabel(spec.label);
      activeTurnRef.current = {
        axis: spec.axis,
        angleRad: spec.angleRad * direction,
        includesCubie: spec.includesCubie,
        startMs: performance.now(),
        durationMs,
        targetStep: direction === 1 ? moveIndex + 1 : moveIndex,
        continuePlaying,
      };
    },
    [applyStickerState, detachPivotToRoot]
  );

  // Reset to step 0 whenever setupState or alg changes
  useEffect(() => {
    activeTurnRef.current = null;
    isPlayingRef.current = false;
    stepRef.current = 0;
    setStep(0);
    setIsPlaying(false);
    setActiveMoveLabel(null);
    detachPivotToRoot();
    applyStickerState(timeline.states[0]);
  }, [applyStickerState, detachPivotToRoot, timeline]);

  // Build & run Three.js scene (rebuilds cleanly when cubeStyle switches)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    setWebglFailed(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.62;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);

    // Subtle studio 3-point lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.34);
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
    keyLight.position.set(5, 8, 6);
    const rimLight = new THREE.DirectionalLight(0xc7d7ff, 0.45);
    rimLight.position.set(-6, 3, -5);
    const fillLight = new THREE.DirectionalLight(0xfff1dc, 0.25);
    fillLight.position.set(-4, -5, 4);
    scene.add(ambient, keyLight, rimLight, fillLight);

    const cubeRoot = new THREE.Group();
    const pivot = new THREE.Group();
    cubeRoot.add(pivot);
    scene.add(cubeRoot);
    cubeRootRef.current = cubeRoot;
    pivotRef.current = pivot;

    // Dark internal speedcube core sphere (visible in seams while turning)
    const coreGeo = new THREE.SphereGeometry(1.24, 24, 24);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x0b0b0f,
      roughness: 0.85,
      metalness: 0.05,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    cubeRoot.add(coreMesh);

    const isStickerless = cubeStyle === "stickerless";
    const bodyGeo = new RoundedBoxGeometry(
      isStickerless ? 0.92 : 0.955,
      isStickerless ? 0.92 : 0.955,
      isStickerless ? 0.92 : 0.955,
      4,
      isStickerless ? 0.13 : 0.105
    );
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: isStickerless ? 0x17171d : 0x101014,
      roughness: isStickerless ? 0.48 : 0.56,
      metalness: isStickerless ? 0.04 : 0.08,
      clearcoat: isStickerless ? 0.15 : 0.12,
    });

    const tileGeo = isStickerless
      ? createRoundedTileGeometry(0.84, 0.17, 0.028, 0.022)
      : createRoundedTileGeometry(0.75, 0.14, 0.012, 0.008);
    const tileOffset = isStickerless ? 0.458 : 0.48;

    const faceMaterials = {} as Record<FaceColor, THREE.MeshPhysicalMaterial>;
    for (const face of ["U", "R", "F", "D", "L", "B"] as const) {
      faceMaterials[face] = new THREE.MeshPhysicalMaterial({
        color: FACE_COLORS[face],
        roughness: isStickerless ? 0.24 : 0.15,
        metalness: 0.0,
        clearcoat: isStickerless ? 0.65 : 0.88,
        clearcoatRoughness: isStickerless ? 0.16 : 0.12,
      });
    }
    faceMaterialsRef.current = faceMaterials;

    const cubieCoords = buildCubieGrid();
    const entries: CubieEntry[] = cubieCoords.map((coord) => {
      const group = new THREE.Group();
      group.position.set(coord.x, coord.y, coord.z);
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      group.add(bodyMesh);

      const tileByStateIdx = new Map<number, THREE.Mesh>();
      for (const st of coord.stickers) {
        const tileMesh = new THREE.Mesh(tileGeo, faceMaterials[st.face]);
        orientTileForNormal(tileMesh, st.normal, tileOffset);
        group.add(tileMesh);
        tileByStateIdx.set(st.stateIndex, tileMesh);
      }
      cubeRoot.add(group);
      return { coord, group, tileByStateIdx };
    });
    cubiesRef.current = entries;

    // Apply current timeline state immediately
    applyStickerState(
      timelineRef.current.states[stepRef.current] ?? timelineRef.current.states[0]
    );

    // Smooth damped orbit controls
    let theta = HOME_THETA;
    let phi = HOME_PHI;
    let targetTheta = HOME_THETA;
    let targetPhi = HOME_PHI;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetTheta -= dx * 0.01;
      targetPhi = Math.max(0.18, Math.min(Math.PI - 0.18, targetPhi - dy * 0.01));
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };
    const onDblClick = () => {
      targetTheta = HOME_THETA;
      targetPhi = HOME_PHI;
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);
    renderer.domElement.addEventListener("dblclick", onDblClick);

    const resize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    const renderLoop = (now: number) => {
      rafId = requestAnimationFrame(renderLoop);

      // Smooth orbit damping
      theta += (targetTheta - theta) * 0.16;
      phi += (targetPhi - phi) * 0.16;
      camera.position.set(
        CAMERA_DIST * Math.sin(phi) * Math.sin(theta),
        CAMERA_DIST * Math.cos(phi),
        CAMERA_DIST * Math.sin(phi) * Math.cos(theta)
      );
      camera.lookAt(0, 0, 0);

      // Advance active layer turn animation
      const turn = activeTurnRef.current;
      if (turn) {
        const rawT = Math.min(1, (now - turn.startMs) / turn.durationMs);
        const eased = easeInOutCubic(rawT);
        const curAngle = turn.angleRad * eased;
        pivot.rotation.set(
          turn.axis === "x" ? curAngle : 0,
          turn.axis === "y" ? curAngle : 0,
          turn.axis === "z" ? curAngle : 0
        );

        if (rawT >= 1) {
          const nextStep = turn.targetStep;
          const keepPlaying = turn.continuePlaying && isPlayingRef.current;
          activeTurnRef.current = null;
          detachPivotToRoot();
          stepRef.current = nextStep;
          setStep(nextStep);
          applyStickerState(
            timelineRef.current.states[nextStep] ?? timelineRef.current.states[0]
          );

          if (keepPlaying && nextStep < timelineRef.current.moves.length) {
            beginMoveTurn(nextStep, 1, true);
          } else {
            if (keepPlaying) {
              isPlayingRef.current = false;
              setIsPlaying(false);
            }
            setActiveMoveLabel(null);
          }
        }
      }

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);
      renderer.domElement.removeEventListener("dblclick", onDblClick);
      activeTurnRef.current = null;
      cubiesRef.current = [];
      cubeRootRef.current = null;
      pivotRef.current = null;
      faceMaterialsRef.current = null;
      coreGeo.dispose();
      coreMat.dispose();
      bodyGeo.dispose();
      bodyMat.dispose();
      tileGeo.dispose();
      for (const mat of Object.values(faceMaterials)) mat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [applyStickerState, beginMoveTurn, cubeStyle, detachPivotToRoot]);

  const totalMoves = timeline.moves.length;

  function handleReset() {
    activeTurnRef.current = null;
    isPlayingRef.current = false;
    setIsPlaying(false);
    setActiveMoveLabel(null);
    detachPivotToRoot();
    stepRef.current = 0;
    setStep(0);
    applyStickerState(timeline.states[0]);
  }

  function handlePlayToggle() {
    if (totalMoves === 0) return;
    if (isPlayingRef.current) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      return;
    }
    if (stepRef.current >= totalMoves) {
      stepRef.current = 0;
      setStep(0);
      applyStickerState(timeline.states[0]);
    }
    isPlayingRef.current = true;
    setIsPlaying(true);
    if (!activeTurnRef.current) {
      beginMoveTurn(stepRef.current, 1, true);
    }
  }

  function handleStepForward() {
    if (activeTurnRef.current || stepRef.current >= totalMoves) return;
    isPlayingRef.current = false;
    setIsPlaying(false);
    beginMoveTurn(stepRef.current, 1, false);
  }

  function handleStepBack() {
    if (activeTurnRef.current || stepRef.current <= 0) return;
    isPlayingRef.current = false;
    setIsPlaying(false);
    beginMoveTurn(stepRef.current - 1, -1, false);
  }

  const showControls = controlPanel === "bottom-row" && totalMoves > 0;

  return (
    <div className={`relative flex flex-col w-full h-full select-none ${className}`}>
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
        {webglFailed ? (
          <ScrambleNet2DSvg state={timeline.states[step] ?? timeline.states[0]} />
        ) : (
          <div
            ref={mountRef}
            className="w-full h-full cursor-grab active:cursor-grabbing"
            aria-label="Interactive 3D speedcube"
            title="Drag to orbit · Double-click to reset view"
          />
        )}

        {activeMoveLabel && (
          <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-zinc-900/90 border border-white/15 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-100 shadow-md">
            {activeMoveLabel}
          </div>
        )}
      </div>

      {showControls && (
        <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-lg bg-zinc-950/80 border border-white/[0.08] px-2 py-1">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Reset playback"
              onClick={(e) => {
                handleReset();
                e.currentTarget.blur();
              }}
              className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] active:scale-95 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Step back"
              disabled={step <= 0}
              onClick={(e) => {
                handleStepBack();
                e.currentTarget.blur();
              }}
              className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] active:scale-95 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? "Pause playback" : "Play algorithm"}
              onClick={(e) => {
                handlePlayToggle();
                e.currentTarget.blur();
              }}
              className="flex h-6 w-7 items-center justify-center rounded-md bg-zinc-100 text-zinc-950 hover:bg-white active:scale-95 transition-all cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
              )}
            </button>
            <button
              type="button"
              aria-label="Step forward"
              disabled={step >= totalMoves}
              onClick={(e) => {
                handleStepForward();
                e.currentTarget.blur();
              }}
              className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] active:scale-95 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="font-mono text-[11px] tabular-nums text-zinc-400 pr-0.5">
            {step}/{totalMoves}
          </span>
        </div>
      )}
    </div>
  );
}
