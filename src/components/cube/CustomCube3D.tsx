"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Focus, Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ScrambleNet2DSvg } from "@/components/cube/ScrambleNet2DSvg";
import {
  beginCube3DInteraction,
  endCube3DInteraction,
} from "@/lib/cube/cube3dActivity";
import {
  buildCubieGrid,
  buildPlaybackTimeline,
  type Axis3,
  type CubieCoord,
} from "@/lib/cube/moveAnim";
import type { CubeStyle } from "@/store/settings";
import type { CubeState54, FaceColor } from "@/types/cube";

const FACE_COLORS: Record<FaceColor, number> = {
  U: 0xe8ecf2, // crisp speedcube white (no highlight blowout)
  D: 0xf5be00, // deep golden speedcube yellow
  F: 0x00a843, // rich emerald speedcube green
  B: 0x0d52d6, // saturated cobalt blue
  R: 0xd61a2a, // deep crimson red
  L: 0xf25600, // vivid tangerine orange
};

const HOME_THETA = 0.56; // ~32 deg right of Front
const HOME_PHI = 1.08; // ~28 deg elevation above horizon
const CAMERA_FOV = 32;
// 3x3 cube half-diagonal is sqrt(1.5^2 * 3) ~= 2.60; multiply by margin so corners never clip even mid-turn
const CUBE_FIT_RADIUS = 2.62 * 1.16;
const SPEED_OPTIONS = [0.5, 1, 1.5] as const;

function computeCameraDist(aspect: number): number {
  const vFovRad = (CAMERA_FOV * Math.PI) / 180;
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * Math.max(0.4, aspect));
  const limitingFov = Math.min(vFovRad, hFovRad);
  return CUBE_FIT_RADIUS / Math.sin(limitingFov / 2);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches)
  );
}

function createRoundedTileGeometry(
  size: number,
  radius: number,
  depth: number,
  bevel: number,
  lowPoly = false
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
    bevelSegments: lowPoly ? 2 : 4,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: lowPoly ? 4 : 8,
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
  moveIndex: number;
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
  const [activeMoveIdx, setActiveMoveIdx] = useState<number | null>(null);
  const [localSpeed, setLocalSpeed] = useState<number>(1);
  const [webglFailed, setWebglFailed] = useState(false);
  const [isOrbited, setIsOrbited] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const cubiesRef = useRef<CubieEntry[]>([]);
  const cubeRootRef = useRef<THREE.Group | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const faceMaterialsRef = useRef<Record<FaceColor, THREE.Material> | null>(
    null
  );
  const activeTurnRef = useRef<ActiveTurn | null>(null);
  const stepRef = useRef(0);
  const isPlayingRef = useRef(false);
  const tempoRef = useRef(tempoScale);
  const timelineRef = useRef(timeline);

  useEffect(() => {
    setLocalSpeed(tempoScale);
  }, [tempoScale]);

  useEffect(() => {
    tempoRef.current = Math.max(0.25, localSpeed);
  }, [localSpeed]);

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
    requestRenderRef.current?.();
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
    (moveIndex: number, direction: 1 | -1, continuePlaying: boolean) => {
      const tl = timelineRef.current;
      const spec = tl.moves[moveIndex];
      const root = cubeRootRef.current;
      const pivot = pivotRef.current;
      if (!spec || !root || !pivot) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setActiveMoveIdx(null);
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

      setActiveMoveIdx(moveIndex);
      activeTurnRef.current = {
        axis: spec.axis,
        angleRad: spec.angleRad * direction,
        includesCubie: spec.includesCubie,
        startMs: performance.now(),
        durationMs,
        moveIndex,
        targetStep: direction === 1 ? moveIndex + 1 : moveIndex,
        continuePlaying,
      };
      requestRenderRef.current?.();
    },
    [applyStickerState, detachPivotToRoot]
  );

  // Reset to step 0 and home view whenever setupState or alg changes
  useEffect(() => {
    activeTurnRef.current = null;
    isPlayingRef.current = false;
    stepRef.current = 0;
    setStep(0);
    setIsPlaying(false);
    setActiveMoveIdx(null);
    detachPivotToRoot();
    applyStickerState(timeline.states[0]);
    resetViewRef.current?.();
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

    const mobile = isMobileViewport();
    setWebglFailed(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!mobile) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.24;
      roomEnv.dispose();
      pmrem.dispose();
    }

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 60);

    // High-contrast studio 3-point lighting (mobile skips heavy PMREM IBL shader)
    const ambient = new THREE.AmbientLight(0xffffff, mobile ? 0.28 : 0.15);
    const keyLight = new THREE.DirectionalLight(0xffffff, mobile ? 1.3 : 1.18);
    keyLight.position.set(5, 9, 6);
    const rimLight = new THREE.DirectionalLight(0xc7d7ff, mobile ? 0.42 : 0.32);
    rimLight.position.set(-6, 3, -5);
    const fillLight = new THREE.DirectionalLight(0xfff1dc, mobile ? 0.24 : 0.14);
    fillLight.position.set(-4, -5, 4);
    scene.add(ambient, keyLight, rimLight, fillLight);

    const cubeRoot = new THREE.Group();
    const pivot = new THREE.Group();
    cubeRoot.add(pivot);
    scene.add(cubeRoot);
    cubeRootRef.current = cubeRoot;
    pivotRef.current = pivot;

    // Dark internal speedcube core sphere (visible in seams while turning)
    const coreGeo = new THREE.SphereGeometry(1.22, mobile ? 14 : 24, mobile ? 14 : 24);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x060609,
      roughness: 0.85,
      metalness: 0.05,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    cubeRoot.add(coreMesh);

    const isStickerless = cubeStyle === "stickerless";
    const bodySize = isStickerless ? 0.89 : 0.955;
    const bodyGeo = new RoundedBoxGeometry(
      bodySize,
      bodySize,
      bodySize,
      mobile ? 2 : 4,
      isStickerless ? 0.14 : 0.105
    );
    const bodyMat = mobile
      ? new THREE.MeshStandardMaterial({
          color: isStickerless ? 0x0b0b0f : 0x08080c,
          roughness: isStickerless ? 0.55 : 0.58,
          metalness: isStickerless ? 0.04 : 0.08,
        })
      : new THREE.MeshPhysicalMaterial({
          color: isStickerless ? 0x0b0b0f : 0x08080c,
          roughness: isStickerless ? 0.55 : 0.58,
          metalness: isStickerless ? 0.04 : 0.08,
          clearcoat: 0.1,
        });

    // Stickerless: wide flush beveled satin tiles; Stickered: crisp black-bordered glossy tiles
    const tileGeo = isStickerless
      ? createRoundedTileGeometry(0.87, 0.16, 0.026, 0.026, mobile)
      : createRoundedTileGeometry(0.74, 0.14, 0.012, 0.008, mobile);
    const tileOffset = isStickerless ? 0.448 : 0.48;

    const faceMaterials = {} as Record<FaceColor, THREE.Material>;
    for (const face of ["U", "R", "F", "D", "L", "B"] as const) {
      faceMaterials[face] = mobile
        ? new THREE.MeshStandardMaterial({
            color: FACE_COLORS[face],
            roughness: isStickerless ? 0.34 : 0.18,
            metalness: 0.0,
          })
        : new THREE.MeshPhysicalMaterial({
            color: FACE_COLORS[face],
            roughness: isStickerless ? 0.34 : 0.16,
            metalness: 0.0,
            clearcoat: isStickerless ? 0.32 : 0.72,
            clearcoatRoughness: isStickerless ? 0.14 : 0.08,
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

    applyStickerState(
      timelineRef.current.states[stepRef.current] ?? timelineRef.current.states[0]
    );

    // Smooth damped orbit controls + aspect-aware framing distance
    let theta = HOME_THETA;
    let phi = HOME_PHI;
    let targetTheta = HOME_THETA;
    let targetPhi = HOME_PHI;
    let cameraDist = computeCameraDist(1);
    let dragging = false;
    let orbited = false;
    let interactionHeld = false;
    let lastX = 0;
    let lastY = 0;
    let rafId = 0;
    let disposed = false;

    const setInteractionHeld = (active: boolean) => {
      if (active === interactionHeld) return;
      interactionHeld = active;
      if (active) beginCube3DInteraction();
      else endCube3DInteraction(350);
    };

    const scheduleRender = () => {
      if (disposed || rafId !== 0) return;
      rafId = requestAnimationFrame(renderLoop);
    };
    requestRenderRef.current = scheduleRender;

    const resetView = () => {
      targetTheta = HOME_THETA;
      targetPhi = HOME_PHI;
      if (orbited) {
        orbited = false;
        setIsOrbited(false);
      }
      scheduleRender();
    };
    resetViewRef.current = resetView;
    setIsOrbited(false);

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      setInteractionHeld(true);
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
      scheduleRender();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetTheta -= dx * 0.01;
      targetPhi = Math.max(0.18, Math.min(Math.PI - 0.18, targetPhi - dy * 0.01));
      const movedAway =
        Math.abs(targetTheta - HOME_THETA) > 0.06 ||
        Math.abs(targetPhi - HOME_PHI) > 0.06;
      if (movedAway !== orbited) {
        orbited = movedAway;
        setIsOrbited(movedAway);
      }
      scheduleRender();
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      scheduleRender();
    };
    const onDblClick = () => {
      resetView();
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);
    renderer.domElement.addEventListener("dblclick", onDblClick);

    const resize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;
      renderer.setSize(w, h, false);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      cameraDist = computeCameraDist(aspect);
      scheduleRender();
    };

    const renderLoop = (now: number) => {
      rafId = 0;
      if (disposed) return;

      const dTheta = targetTheta - theta;
      const dPhi = targetPhi - phi;
      const orbitMoving = Math.abs(dTheta) > 0.0005 || Math.abs(dPhi) > 0.0005;
      if (orbitMoving) {
        const damp = dragging ? 0.5 : 0.2;
        theta += dTheta * damp;
        phi += dPhi * damp;
      } else {
        theta = targetTheta;
        phi = targetPhi;
      }

      camera.position.set(
        cameraDist * Math.sin(phi) * Math.sin(theta),
        cameraDist * Math.cos(phi),
        cameraDist * Math.sin(phi) * Math.cos(theta)
      );
      camera.lookAt(0, 0, 0);

      const turn = activeTurnRef.current;
      if (turn) {
        setInteractionHeld(true);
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
            setActiveMoveIdx(null);
          }
        }
      }

      renderer.render(scene, camera);

      // Only continue RAF while dragging, damping orbit, or animating a move (0% idle GPU)
      const busy = dragging || orbitMoving || activeTurnRef.current !== null;
      setInteractionHeld(busy);
      if (busy) {
        scheduleRender();
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    scheduleRender();

    return () => {
      disposed = true;
      setInteractionHeld(false);
      if (rafId !== 0) cancelAnimationFrame(rafId);
      requestRenderRef.current = null;
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);
      renderer.domElement.removeEventListener("dblclick", onDblClick);
      activeTurnRef.current = null;
      resetViewRef.current = null;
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
      envTarget?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [applyStickerState, beginMoveTurn, cubeStyle, detachPivotToRoot]);

  const totalMoves = timeline.moves.length;

  function jumpToStep(target: number) {
    activeTurnRef.current = null;
    isPlayingRef.current = false;
    setIsPlaying(false);
    setActiveMoveIdx(null);
    detachPivotToRoot();
    const clamped = Math.max(0, Math.min(totalMoves, target));
    stepRef.current = clamped;
    setStep(clamped);
    applyStickerState(timeline.states[clamped] ?? timeline.states[0]);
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

  function cycleSpeed() {
    const idx = SPEED_OPTIONS.findIndex((s) => Math.abs(s - localSpeed) < 0.1);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setLocalSpeed(next);
  }

  const showControls = controlPanel === "bottom-row" && totalMoves > 0;
  const progressPct = totalMoves > 0 ? (step / totalMoves) * 100 : 0;

  return (
    <div className={`relative flex flex-col w-full h-full select-none ${className}`}>
      {/* 3D Canvas Viewport */}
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

        {isOrbited && !webglFailed && (
          <button
            type="button"
            aria-label="Reset cube orientation"
            title="Return cube to original front orientation"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              resetViewRef.current?.();
              e.currentTarget.blur();
            }}
            className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-zinc-900/90 border border-white/15 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white active:scale-95 shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-[background-color,color,transform] duration-150 cursor-pointer"
          >
            <Focus className="h-3 w-3" />
            <span>Reset view</span>
          </button>
        )}

        {activeMoveIdx !== null && timeline.moves[activeMoveIdx] && (
          <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300 shadow-[0_4px_12px_rgba(0,0,0,0.4)]">
            {timeline.moves[activeMoveIdx].label}
          </div>
        )}
      </div>

      {/* Cohesive Custom CubeLens Playback Dock */}
      {showControls && (
        <div className="mt-2 rounded-xl bg-[#0e0e12]/95 border border-white/[0.08] p-2 space-y-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          {/* Interactive move pills */}
          <div className="flex flex-wrap items-center gap-1 max-h-[46px] overflow-y-auto">
            {timeline.moves.map((m, idx) => {
              const isCurrent = activeMoveIdx === idx;
              const isDone = idx < step && !isCurrent;
              return (
                <button
                  key={`${m.label}-${idx}`}
                  type="button"
                  onClick={(e) => {
                    jumpToStep(idx + 1);
                    e.currentTarget.blur();
                  }}
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] leading-none transition-colors duration-150 cursor-pointer ${
                    isCurrent
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 font-semibold"
                      : isDone
                        ? "bg-white/[0.07] text-zinc-200 border border-white/10"
                        : "text-zinc-500 border border-transparent hover:text-zinc-300 hover:bg-white/[0.04]"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Smooth progress bar */}
          <div className="h-1 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400/80 transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Transport controls + speed pill */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Reset playback"
                onClick={(e) => {
                  jumpToStep(0);
                  e.currentTarget.blur();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] active:scale-95 transition-[background-color,color,transform] duration-150 cursor-pointer"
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
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] active:scale-95 transition-[background-color,color,transform] duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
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
                className="flex h-7 px-2.5 items-center justify-center gap-1 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white active:scale-95 text-xs font-medium transition-[background-color,transform] duration-150 cursor-pointer"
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
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] active:scale-95 transition-[background-color,color,transform] duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Change playback speed"
                onClick={(e) => {
                  cycleSpeed();
                  e.currentTarget.blur();
                }}
                className="h-6 px-2 rounded-md bg-white/[0.06] border border-white/10 font-mono text-[11px] text-zinc-300 hover:bg-white/[0.1] hover:text-zinc-100 transition-colors cursor-pointer"
              >
                {localSpeed}×
              </button>
              <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                {step}/{totalMoves}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
