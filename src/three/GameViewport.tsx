import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createBoostPads,
  createCarState,
  createInitialBall,
  resetKickoffPositions,
  stepMatchPhysics,
} from '../game/physics.ts';
import type {
  ArenaId,
  CarInput,
  CarState,
  CustomMatchSettings,
  GoalInfo,
  HighlightClip,
  MatchSnapshot,
  ReplayCameraMode,
  ReplayCarMeta,
  ReplayFrame,
  TeamId,
  VehicleLoadout,
} from '../game/types.ts';
import { ARENAS, BOOSTS, GOAL_EXPLOSIONS } from '../game/types.ts';
import { FIELD_HALF_L } from '../game/physics.ts';
import { soundEngine } from '../audio/soundEngine.ts';
import { buildArenaVisuals, type ArenaVisuals } from './arenaBuilder.ts';
import { createCarRig, updateCarRigLivery, type CarRig } from './carBuilder.ts';

function getCarGeometrySignature(loadout: VehicleLoadout, team: TeamId): string {
  return `${team}:${loadout.body}:${loadout.paintFinish}:${loadout.wheels}:${loadout.boost}:${loadout.topper}`;
}

// Pre-allocated scratch math objects (zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 320;

const _quatB = new THREE.Quaternion();
const _quatSlerp = new THREE.Quaternion();

interface BufferedFrame {
  wallTime: number;
  frame: ReplayFrame;
}

interface PendingCapture {
  id: string;
  kind: 'goal' | 'own_goal' | 'save';
  title: string;
  playerName: string;
  playerId: string;
  team: TeamId;
  assisterName: string | null;
  speedKph: number;
  explosion: HighlightClip['explosion'];
  peakWallTime: number;
  finishAt: number;
  scoreBlue: number;
  scoreOrange: number;
  arena: ArenaId;
  mode: HighlightClip['mode'];
  playlist: HighlightClip['playlist'];
  ballScale: number;
  matchId: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

interface GameViewportProps {
  mode: 'menu' | 'garage' | 'freeplay' | 'online' | 'replay';
  arenaId: ArenaId;
  loadout: VehicleLoadout;
  garageTeam: 0 | 1;
  playerName: string;
  customSettings: CustomMatchSettings;
  onlineSnapshotRef: React.MutableRefObject<MatchSnapshot | null>;
  localPlayerId: string;
  onSendInput?: (input: CarInput) => void;
  onHudUpdate: (hud: {
    boost: number;
    speedKph: number;
    ballCam: boolean;
    supersonic: boolean;
    snapshot: MatchSnapshot | null;
  }) => void;
  onMatchFinished?: (snapshot: MatchSnapshot) => void;
  onHighlightRecorded?: (clip: HighlightClip) => void;
  replayClip?: HighlightClip | null;
  replayPlayingRef?: React.MutableRefObject<boolean>;
  replaySpeedRef?: React.MutableRefObject<number>;
  replayCameraRef?: React.MutableRefObject<ReplayCameraMode>;
  replayTimeRef?: React.MutableRefObject<number>;
  onReplayTimeUpdate?: (time: number) => void;
  resetBallSignal?: number;
  switchTeamSignal?: number;
  defaultBallCam?: boolean;
}

export const GameViewport: React.FC<GameViewportProps> = ({
  mode,
  arenaId,
  loadout,
  garageTeam,
  playerName,
  customSettings,
  onlineSnapshotRef,
  localPlayerId,
  onSendInput,
  onHudUpdate,
  onMatchFinished,
  onHighlightRecorded,
  replayClip = null,
  replayPlayingRef,
  replaySpeedRef,
  replayCameraRef,
  replayTimeRef,
  onReplayTimeUpdate,
  resetBallSignal = 0,
  defaultBallCam = true,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs so WebGL renderer is NEVER recreated on React UI updates
  const propsRef = useRef({
    mode,
    arenaId,
    loadout,
    garageTeam,
    playerName,
    customSettings,
    localPlayerId,
    onSendInput,
    onHudUpdate,
    onMatchFinished,
    onHighlightRecorded,
    replayClip,
    replayPlayingRef,
    replaySpeedRef,
    replayCameraRef,
    replayTimeRef,
    onReplayTimeUpdate,
  });
  propsRef.current = {
    mode,
    arenaId,
    loadout,
    garageTeam,
    playerName,
    customSettings,
    localPlayerId,
    onSendInput,
    onHudUpdate,
    onMatchFinished,
    onHighlightRecorded,
    replayClip,
    replayPlayingRef,
    replaySpeedRef,
    replayCameraRef,
    replayTimeRef,
    onReplayTimeUpdate,
  };

  const ballCamRef = useRef(defaultBallCam);
  const prevModeRef = useRef(mode);
  const freePlayRef = useRef<MatchSnapshot | null>(null);
  const finishedReportedRef = useRef(false);
  const garageOrbitRef = useRef({ yaw: 0.68, pitch: 0.22, dragging: false, lastX: 0, lastY: 0 });
  const fxTriggerRef = useRef<{ goalKey: string | null; prevCountdown: number }>({
    goalKey: null,
    prevCountdown: 0,
  });

  useEffect(() => {
    if ((mode === 'freeplay' || mode === 'online') && prevModeRef.current !== mode) {
      ballCamRef.current = defaultBallCam;
    }
    prevModeRef.current = mode;
  }, [mode, defaultBallCam]);

  // Reset Free Play ball when requested
  useEffect(() => {
    if (resetBallSignal > 0 && freePlayRef.current) {
      resetKickoffPositions(freePlayRef.current);
      freePlayRef.current.phase = 'playing';
      freePlayRef.current.countdownTimer = 0;
    }
  }, [resetBallSignal]);

  // Initialize Free Play local simulation whenever entering freeplay
  useEffect(() => {
    if (mode !== 'freeplay') {
      freePlayRef.current = null;
      return;
    }
    const fpSettings: CustomMatchSettings = {
      ...customSettings,
      arena: arenaId,
      boostMode: 'unlimited',
      durationSeconds: 0,
      botDifficulty: 'none',
    };
    const fpSnap: MatchSnapshot = {
      roomId: 'freeplay',
      roomCode: 'FREEPLAY',
      mode: 'freeplay',
      playlist: '1v1',
      settings: fpSettings,
      phase: 'playing',
      timeRemaining: 0,
      overtimeElapsed: 0,
      countdownTimer: 0,
      goalPauseTimer: 0,
      scores: [0, 0],
      ball: createInitialBall(fpSettings.ballScale),
      cars: [createCarState('local-fp', playerName, 0, 4, false, loadout, 600)],
      boostPads: createBoostPads(),
      lastGoal: null,
      events: [],
      winnerTeam: null,
    };
    fpSnap.cars[0].boost = 100;
    freePlayRef.current = fpSnap;
  }, [mode, arenaId, customSettings, loadout, playerName]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL detection per Three.js skill
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      68,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.2,
      550
    );

    // Procedural Studio Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 3-Point Stadium Lighting Rig
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    keyLight.position.set(28, 65, 32);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -65;
    keyLight.shadow.camera.right = 65;
    keyLight.shadow.camera.top = 85;
    keyLight.shadow.camera.bottom = -85;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 160;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-40, 35, -50);
    scene.add(rimLight);

    // Instanced Particle System
    const particleGeo = new THREE.OctahedronGeometry(0.32, 0);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
    particleMesh.frustumCulled = false;
    scene.add(particleMesh);

    const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
      size: 1,
      color: new THREE.Color(0xffffff),
    }));
    let nextParticleIdx = 0;

    const spawnParticle = (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      colorHex: string | number,
      size: number,
      maxLife: number
    ) => {
      const p = particles[nextParticleIdx];
      nextParticleIdx = (nextParticleIdx + 1) % MAX_PARTICLES;
      p.active = true;
      p.pos.set(x, y, z);
      p.vel.set(vx, vy, vz);
      p.life = maxLife;
      p.maxLife = maxLife;
      p.size = size;
      p.color.set(colorHex);
    };

    const spawnGoalExplosion = (goal: GoalInfo) => {
      const spec = GOAL_EXPLOSIONS.find((g) => g.id === goal.explosion) ?? GOAL_EXPLOSIONS[0];
      const count = 85;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 16 + Math.random() * 28;
        spawnParticle(
          goal.pos.x,
          Math.max(1.5, goal.pos.y),
          goal.pos.z,
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.abs(Math.cos(phi)) * speed * 0.8 + 4,
          Math.sin(phi) * Math.sin(theta) * speed,
          i % 3 === 0 ? '#ffffff' : spec.color,
          1.2 + Math.random() * 1.4,
          0.9 + Math.random() * 0.9
        );
      }
    };

    // Active Arena & Car Rigs tracking
    let currentArenaId: ArenaId | null = null;
    let arenaVisuals: ArenaVisuals | null = null;
    const carRigs = new Map<string, { rig: CarRig; signature: string }>();
    let showroomRig: { rig: CarRig; signature: string } | null = null;

    const ensureArena = (targetArena: ArenaId) => {
      if (currentArenaId === targetArena && arenaVisuals) return;
      if (arenaVisuals) {
        scene.remove(arenaVisuals.group);
        arenaVisuals.dispose();
        arenaVisuals = null;
      }
      currentArenaId = targetArena;
      const meta = ARENAS[targetArena];
      scene.background = new THREE.Color(meta.skyColor);
      scene.fog = new THREE.FogExp2(meta.fogColor, 0.0038);
      arenaVisuals = buildArenaVisuals(targetArena, renderer.capabilities.getMaxAnisotropy());
      scene.add(arenaVisuals.group);
    };

    ensureArena(propsRef.current.arenaId);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Input Tracking
    const keys = new Set<string>();
    const mouseButtons = new Set<number>();

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const code = e.code;
      keys.add(code);
      if (code === 'KeyC' || code === 'KeyY') {
        ballCamRef.current = !ballCamRef.current;
      }
      if (code === 'KeyR' && propsRef.current.mode === 'freeplay' && freePlayRef.current) {
        resetKickoffPositions(freePlayRef.current);
        freePlayRef.current.phase = 'playing';
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.mode === 'garage' || propsRef.current.mode === 'replay') {
        garageOrbitRef.current.dragging = true;
        garageOrbitRef.current.lastX = e.clientX;
        garageOrbitRef.current.lastY = e.clientY;
      } else if (propsRef.current.mode === 'freeplay' || propsRef.current.mode === 'online') {
        mouseButtons.add(e.button);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if ((propsRef.current.mode === 'garage' || propsRef.current.mode === 'replay') && garageOrbitRef.current.dragging) {
        const dx = e.clientX - garageOrbitRef.current.lastX;
        const dy = e.clientY - garageOrbitRef.current.lastY;
        garageOrbitRef.current.lastX = e.clientX;
        garageOrbitRef.current.lastY = e.clientY;
        garageOrbitRef.current.yaw -= dx * 0.008;
        garageOrbitRef.current.pitch = THREE.MathUtils.clamp(
          garageOrbitRef.current.pitch + dy * 0.005,
          0.08,
          0.65
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      garageOrbitRef.current.dragging = false;
      mouseButtons.delete(e.button);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (propsRef.current.mode === 'freeplay' || propsRef.current.mode === 'online') {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const canvasEl = renderer.domElement;
    canvasEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvasEl.addEventListener('contextmenu', onContextMenu);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // WebGL context loss guard
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    canvasEl.addEventListener('webglcontextlost', onContextLost);

    const buildInput = (): CarInput => {
      const up = keys.has('KeyW') || keys.has('ArrowUp');
      const down = keys.has('KeyS') || keys.has('ArrowDown');
      const left = keys.has('KeyA') || keys.has('ArrowLeft');
      const right = keys.has('KeyD') || keys.has('ArrowRight');
      const rollLeft = keys.has('KeyQ');
      const rollRight = keys.has('KeyE');
      const boost =
        keys.has('ShiftLeft') ||
        keys.has('ShiftRight') ||
        keys.has('KeyJ') ||
        mouseButtons.has(0);
      const jump = keys.has('Space') || mouseButtons.has(2);
      const drift = keys.has('KeyF') || keys.has('KeyK');

      return {
        throttle: (up ? 1 : 0) - (down ? 1 : 0),
        steer: (left ? 1 : 0) - (right ? 1 : 0),
        pitch: (up ? 1 : 0) - (down ? 1 : 0),
        yaw: (left ? 1 : 0) - (right ? 1 : 0),
        roll: (rollRight ? 1 : 0) - (rollLeft ? 1 : 0),
        boost,
        jump,
        drift,
      };
    };

    // Camera smooth state
    const camPos = new THREE.Vector3(0, 6, -15);
    const camLook = new THREE.Vector3(0, 2, 0);
    const prevJumpMap = new Map<string, boolean>();
    const fpInputMap = new Map<string, CarInput>();

    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let hudTimer = 0;
    let inputSendTimer = 0;

    // Highlight recording state
    let rollingBuffer: BufferedFrame[] = [];
    let sampleTimer = 0;
    let recordedRoomId = '';
    let prevSamplePhase = '';
    const seenSaveIds = new Set<string>();
    const recordedGoalKeys = new Set<string>();
    let pendingCaptures: PendingCapture[] = [];

    // Replay playback state
    let prevReplayClipId = '';
    let prevReplayTime = -1;
    let replayPeakTriggered = false;
    let replayUiTimer = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const syncBoostPadVisuals = (snap: MatchSnapshot) => {
      if (!arenaVisuals) return;
      for (const pad of snap.boostPads) {
        let vis = arenaVisuals.padVisuals.get(pad.id);
        if (!vis) {
          const baseGeo = new THREE.CylinderGeometry(pad.isLarge ? 1.5 : 0.95, pad.isLarge ? 1.7 : 1.05, 0.14, 8);
          const baseMat = new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            metalness: 0.7,
            roughness: 0.3,
          });
          const base = new THREE.Mesh(baseGeo, baseMat);
          base.position.set(pad.x, 0.08, pad.z);

          const orbGeo = new THREE.OctahedronGeometry(pad.isLarge ? 0.62 : 0.34, 0);
          const orbMat = new THREE.MeshStandardMaterial({
            color: 0xfbbf24,
            emissive: 0xf59e0b,
            emissiveIntensity: 1.8,
            roughness: 0.15,
          });
          const orb = new THREE.Mesh(orbGeo, orbMat);
          orb.position.set(pad.x, pad.isLarge ? 0.95 : 0.45, pad.z);

          let beam: THREE.Mesh | null = null;
          if (pad.isLarge) {
            const beamGeo = new THREE.CylinderGeometry(0.45, 0.9, 3.2, 8, 1, true);
            const beamMat = new THREE.MeshBasicMaterial({
              color: 0xfbbf24,
              transparent: true,
              opacity: 0.22,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            beam = new THREE.Mesh(beamGeo, beamMat);
            beam.position.set(pad.x, 1.6, pad.z);
            arenaVisuals.group.add(beam);
          }

          arenaVisuals.group.add(base, orb);
          vis = { orb, beam, base };
          arenaVisuals.padVisuals.set(pad.id, vis);
        }

        vis.orb.visible = pad.active;
        vis.orb.rotation.y += 0.04;
        if (vis.beam) vis.beam.visible = pad.active;
      }
    };

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const {
        mode: curMode,
        arenaId: curArena,
        loadout: curLoadout,
        garageTeam: curGarageTeam,
        customSettings: curSettings,
        localPlayerId: myId,
        onSendInput: sendInputFn,
        onHudUpdate: hudFn,
        onMatchFinished: finishedFn,
        onHighlightRecorded: recordHighlightFn,
        replayClip: activeReplayClip,
        replayPlayingRef: rPlayRef,
        replaySpeedRef: rSpeedRef,
        replayCameraRef: rCamRef,
        replayTimeRef: rTimeRef,
        onReplayTimeUpdate: rUiTimeFn,
      } = propsRef.current;

      const activeSnapshot =
        curMode === 'online'
          ? onlineSnapshotRef.current
          : curMode === 'freeplay'
            ? freePlayRef.current
            : null;

      const targetArena =
        curMode === 'replay' && activeReplayClip
          ? activeReplayClip.arena
          : activeSnapshot
            ? activeSnapshot.settings.arena
            : curArena;
      ensureArena(targetArena);

      // Update particles
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p.active) {
          _dummy.position.set(0, -200, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          particleMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        p.pos.addScaledVector(p.vel, dt);
        p.vel.y -= 9 * dt;
        const alpha = p.life / p.maxLife;
        _dummy.position.copy(p.pos);
        _dummy.scale.setScalar(p.size * alpha);
        _dummy.rotation.set(elapsed * 3, elapsed * 2, 0);
        _dummy.updateMatrix();
        particleMesh.setMatrixAt(i, _dummy.matrix);
        particleMesh.setColorAt(i, p.color);
      }
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

      if (curMode === 'replay' && activeReplayClip) {
        soundEngine.stopContinuous();
        if (showroomRig) showroomRig.rig.root.visible = false;

        if (prevReplayClipId !== activeReplayClip.id) {
          prevReplayClipId = activeReplayClip.id;
          prevReplayTime = -1;
          replayPeakTriggered = false;
          if (rTimeRef) rTimeRef.current = 0;
        }

        const isPlaying = rPlayRef ? rPlayRef.current : true;
        const speedMult = rSpeedRef ? rSpeedRef.current : 1;
        const camMode: ReplayCameraMode = rCamRef ? rCamRef.current : 'director';
        let rTime = rTimeRef ? rTimeRef.current : 0;

        if (isPlaying) {
          rTime += dt * speedMult;
          if (rTime > activeReplayClip.duration) {
            rTime = 0;
            prevReplayTime = -1;
            replayPeakTriggered = false;
          }
          if (rTimeRef) rTimeRef.current = rTime;
        }

        if (rTime < prevReplayTime - 0.1) {
          replayPeakTriggered = false;
        }
        prevReplayTime = rTime;

        replayUiTimer += dt;
        if (rUiTimeFn && replayUiTimer >= 0.06) {
          replayUiTimer = 0;
          rUiTimeFn(rTime);
        }

        const frames = activeReplayClip.frames;
        if (frames.length >= 2) {
          let idx = 0;
          while (idx < frames.length - 2 && frames[idx + 1].t < rTime) {
            idx++;
          }
          const fA = frames[idx];
          const fB = frames[Math.min(frames.length - 1, idx + 1)];
          const span = Math.max(0.0001, fB.t - fA.t);
          const alpha = THREE.MathUtils.clamp((rTime - fA.t) / span, 0, 1);

          const bx = THREE.MathUtils.lerp(fA.bx, fB.bx, alpha);
          const by = THREE.MathUtils.lerp(fA.by, fB.by, alpha);
          const bz = THREE.MathUtils.lerp(fA.bz, fB.bz, alpha);
          _quatA.set(fA.bqx, fA.bqy, fA.bqz, fA.bqw);
          _quatB.set(fB.bqx, fB.bqy, fB.bqz, fB.bqw);
          _quatSlerp.slerpQuaternions(_quatA, _quatB, alpha);

          if (arenaVisuals) {
            arenaVisuals.ballMesh.position.set(bx, by, bz);
            arenaVisuals.ballMesh.quaternion.copy(_quatSlerp);
            arenaVisuals.ballMesh.scale.setScalar(activeReplayClip.ballScale || 1);

            const bTeam = alpha < 0.5 ? fA.bTeam : fB.bTeam;
            arenaVisuals.ballDropRing.position.set(bx, 0.06, bz);
            const altScale = Math.max(0.45, 1.15 - by * 0.025) * (activeReplayClip.ballScale || 1);
            arenaVisuals.ballDropRing.scale.setScalar(altScale);
            (arenaVisuals.ballDropRing.material as THREE.MeshBasicMaterial).color.setHex(
              bTeam === 0 ? 0x38bdf8 : bTeam === 1 ? 0xf97316 : 0xffffff
            );
            arenaVisuals.ballLight.position.set(bx, by + 1.5, bz);
            arenaVisuals.ballLight.color.setHex(
              bTeam === 0 ? 0x38bdf8 : bTeam === 1 ? 0xf97316 : 0xe2e8f0
            );
          }

          // Trigger peak highlight moment FX once per loop
          if (!replayPeakTriggered && rTime >= activeReplayClip.peakTime) {
            replayPeakTriggered = true;
            if (activeReplayClip.kind === 'save') {
              soundEngine.playBallHit(activeReplayClip.speedKph);
              for (let k = 0; k < 36; k++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 10 + Math.random() * 18;
                spawnParticle(
                  bx,
                  Math.max(1.2, by),
                  bz,
                  Math.cos(ang) * spd,
                  4 + Math.random() * 12,
                  Math.sin(ang) * spd,
                  activeReplayClip.team === 0 ? '#38bdf8' : '#f97316',
                  0.95,
                  0.75
                );
              }
            } else {
              soundEngine.playGoalHorn();
              spawnGoalExplosion({
                scoringTeam: activeReplayClip.team,
                scorerName: activeReplayClip.playerName,
                scorerId: activeReplayClip.playerId,
                assisterName: activeReplayClip.assisterName,
                speedKph: activeReplayClip.speedKph,
                explosion: activeReplayClip.explosion,
                pos: { x: bx, y: by, z: bz },
              });
            }
          }

          // Sync replay cars
          const metaMap = new Map<string, ReplayCarMeta>();
          for (const m of activeReplayClip.carsMeta) metaMap.set(m.id, m);

          const seenIds = new Set<string>();
          let focusCarPos: THREE.Vector3 | null = null;
          let focusCarQuat: THREE.Quaternion | null = null;

          for (const cA of fA.cars) {
            const meta = metaMap.get(cA.id);
            if (!meta) continue;
            seenIds.add(cA.id);
            const cB = fB.cars.find((c) => c.id === cA.id) ?? cA;

            const sig = getCarGeometrySignature(meta.loadout, meta.team);
            let entry = carRigs.get(cA.id);
            if (!entry || entry.signature !== sig) {
              if (entry) scene.remove(entry.rig.root);
              const rig = createCarRig(meta.loadout, meta.team);
              scene.add(rig.root);
              entry = { rig, signature: sig };
              carRigs.set(cA.id, entry);
            }

            const rig = entry.rig;
            updateCarRigLivery(rig, meta.loadout, meta.team, elapsed);
            rig.root.visible = !cA.demo;
            rig.root.position.set(
              THREE.MathUtils.lerp(cA.x, cB.x, alpha),
              THREE.MathUtils.lerp(cA.y, cB.y, alpha),
              THREE.MathUtils.lerp(cA.z, cB.z, alpha)
            );
            _quatA.set(cA.qx, cA.qy, cA.qz, cA.qw);
            _quatB.set(cB.qx, cB.qy, cB.qz, cB.qw);
            rig.root.quaternion.slerpQuaternions(_quatA, _quatB, alpha);

            const spin = THREE.MathUtils.lerp(cA.spin, cB.spin, alpha);
            const steer = THREE.MathUtils.lerp(cA.steer, cB.steer, alpha);
            rig.wheels.forEach((w) => {
              w.rotation.x = spin;
            });
            rig.frontPivots.forEach((fp) => {
              fp.rotation.y = steer;
            });
            if (rig.propellerBlades) {
              rig.propellerBlades.rotation.y += dt * 14;
            }

            const flameScale = cA.boost ? 0.85 + Math.random() * 0.5 : 0;
            rig.boostFlames.forEach((fl) => {
              fl.visible = cA.boost && !cA.demo;
              fl.scale.set(1, 1, flameScale);
            });

            if (isPlaying && (cA.boost || cA.supersonic) && !cA.demo && Math.random() < 0.55) {
              const boostSpec = BOOSTS.find((b) => b.id === meta.loadout.boost) ?? BOOSTS[0];
              _vecB.set(0, -0.1, -2.3).applyQuaternion(rig.root.quaternion).add(rig.root.position);
              _vecC.set(0, 0, -14).applyQuaternion(rig.root.quaternion);
              spawnParticle(
                _vecB.x + (Math.random() - 0.5) * 0.5,
                _vecB.y + (Math.random() - 0.5) * 0.25,
                _vecB.z + (Math.random() - 0.5) * 0.5,
                _vecC.x,
                _vecC.y + 1.2,
                _vecC.z,
                cA.boost ? boostSpec.primary : '#ffffff',
                cA.boost ? 0.78 : 0.42,
                0.3
              );
            }

            if (cA.id === activeReplayClip.playerId || !focusCarPos) {
              focusCarPos = rig.root.position.clone();
              focusCarQuat = rig.root.quaternion.clone();
            }
          }

          for (const [cid, entry] of carRigs.entries()) {
            if (!seenIds.has(cid)) {
              scene.remove(entry.rig.root);
              carRigs.delete(cid);
            }
          }

          // Cinematic Replay Camera Choreography
          _vecB.set(bx, by, bz); // Ball center
          const peakFrame =
            frames.find((fr) => fr.t >= activeReplayClip.peakTime) ?? frames[frames.length - 1];
          const targetGoalZ = peakFrame.bz >= 0 ? FIELD_HALF_L : -FIELD_HALF_L;

          if (camMode === 'ball' && focusCarPos) {
            _vecC.subVectors(focusCarPos, _vecB);
            _vecC.y = 0;
            if (_vecC.lengthSq() < 1 && focusCarQuat) {
              _vecC.set(0, 0, -1).applyQuaternion(focusCarQuat);
            }
            _vecC.normalize();
            const desiredPos = focusCarPos.clone().addScaledVector(_vecC, 11.5);
            desiredPos.y = Math.max(2.6, focusCarPos.y + 4.4);
            camPos.lerp(desiredPos, 1 - Math.exp(-9 * dt));
            const desiredLook = _vecB.clone().lerp(focusCarPos, 0.22);
            desiredLook.y = Math.max(1.5, desiredLook.y + 0.8);
            camLook.lerp(desiredLook, 1 - Math.exp(-11 * dt));
            camera.fov = THREE.MathUtils.lerp(camera.fov, 68, 1 - Math.exp(-5 * dt));
          } else if (camMode === 'goal') {
            const camSideX = peakFrame.bx >= 0 ? -9.8 : 9.8;
            const goalCamPos = new THREE.Vector3(
              camSideX,
              7.2,
              targetGoalZ > 0 ? FIELD_HALF_L + 5.8 : -FIELD_HALF_L - 5.8
            );
            camPos.lerp(goalCamPos, 1 - Math.exp(-6 * dt));
            camLook.lerp(_vecB, 1 - Math.exp(-10 * dt));
            camera.fov = THREE.MathUtils.lerp(camera.fov, 62, 1 - Math.exp(-5 * dt));
          } else if (camMode === 'orbit') {
            const orb = garageOrbitRef.current;
            const autoYaw = orb.dragging ? orb.yaw : orb.yaw + rTime * 0.45;
            const dist = 17.5;
            const desiredPos = new THREE.Vector3(
              bx + Math.sin(autoYaw) * Math.cos(orb.pitch) * dist,
              Math.max(2.5, by + Math.sin(orb.pitch) * dist + 2.5),
              bz + Math.cos(autoYaw) * Math.cos(orb.pitch) * dist
            );
            camPos.lerp(desiredPos, 1 - Math.exp(-7 * dt));
            camLook.lerp(_vecB, 1 - Math.exp(-10 * dt));
            camera.fov = THREE.MathUtils.lerp(camera.fov, 60, 1 - Math.exp(-5 * dt));
          } else {
            // Director Cam: dramatic multi-beat broadcast sweep -> tight strike cam -> climax orbit
            const timeToPeak = activeReplayClip.peakTime - rTime;
            if (timeToPeak > 1.35) {
              // Beat 1: Wide elevated broadcast sweep
              const sideSign = peakFrame.bx >= 0 ? -1 : 1;
              const sweepPos = new THREE.Vector3(
                THREE.MathUtils.clamp(bx + sideSign * 26, -44, 44),
                Math.max(10, by + 9.5),
                bz + (targetGoalZ > 0 ? -14 : 14)
              );
              camPos.lerp(sweepPos, 1 - Math.exp(-4.5 * dt));
              camLook.lerp(_vecB, 1 - Math.exp(-8 * dt));
              camera.fov = THREE.MathUtils.lerp(camera.fov, 60, 1 - Math.exp(-4 * dt));
            } else if (timeToPeak >= -0.15) {
              // Beat 2: Tight dynamic action follow behind striker/ball
              const anchor = focusCarPos ?? _vecB;
              _vecC.subVectors(anchor, _vecB);
              _vecC.y = 0;
              if (_vecC.lengthSq() < 1) _vecC.set(0, 0, targetGoalZ > 0 ? -1 : 1);
              _vecC.normalize();
              const actionPos = anchor.clone().addScaledVector(_vecC, 9.8);
              actionPos.y = Math.max(2.5, anchor.y + 3.4);
              camPos.lerp(actionPos, 1 - Math.exp(-8 * dt));
              const lookTarget = _vecB.clone().lerp(anchor, 0.2);
              lookTarget.y = Math.max(1.4, lookTarget.y + 0.6);
              camLook.lerp(lookTarget, 1 - Math.exp(-12 * dt));
              camera.fov = THREE.MathUtils.lerp(camera.fov, 72, 1 - Math.exp(-6 * dt));
            } else {
              // Beat 3: Post-impact slow-angle climax orbit around net/explosion
              const postT = -timeToPeak;
              const ang = (targetGoalZ > 0 ? 0.55 : Math.PI + 0.55) + postT * 0.55;
              const heroPos = new THREE.Vector3(
                THREE.MathUtils.clamp(bx + Math.sin(ang) * 18, -42, 42),
                Math.max(4.5, by + 5.5),
                THREE.MathUtils.clamp(bz + Math.cos(ang) * 18, -68, 68)
              );
              camPos.lerp(heroPos, 1 - Math.exp(-5 * dt));
              camLook.lerp(_vecB, 1 - Math.exp(-9 * dt));
              camera.fov = THREE.MathUtils.lerp(camera.fov, 58, 1 - Math.exp(-4 * dt));
            }
          }

          camera.position.copy(camPos);
          camera.lookAt(camLook);
          camera.updateProjectionMatrix();
        }
      } else if (curMode === 'menu' || curMode === 'garage') {
        soundEngine.stopContinuous();
        // Hide match cars
        for (const entry of carRigs.values()) {
          entry.rig.root.visible = false;
        }
        if (arenaVisuals) {
          arenaVisuals.ballMesh.position.set(0, 2.45, 14);
          arenaVisuals.ballDropRing.position.set(0, 0.05, 14);
        }

        // Render player's customized showroom car at center pitch
        const sig = getCarGeometrySignature(curLoadout, curGarageTeam);
        if (!showroomRig || showroomRig.signature !== sig) {
          if (showroomRig) scene.remove(showroomRig.rig.root);
          const rig = createCarRig(curLoadout, curGarageTeam);
          scene.add(rig.root);
          showroomRig = { rig, signature: sig };
        }
        updateCarRigLivery(showroomRig.rig, curLoadout, curGarageTeam, elapsed);
        showroomRig.rig.root.visible = true;
        showroomRig.rig.root.position.set(0, 0.65, 0);
        showroomRig.rig.root.rotation.set(0, curMode === 'menu' ? elapsed * 0.28 + 0.5 : 0.4, 0);
        if (showroomRig.rig.propellerBlades) {
          showroomRig.rig.propellerBlades.rotation.y += dt * 10;
        }

        if (curMode === 'garage') {
          const orb = garageOrbitRef.current;
          const dist = 7.8;
          _vecA.set(
            Math.sin(orb.yaw) * Math.cos(orb.pitch) * dist,
            Math.sin(orb.pitch) * dist + 1.1,
            Math.cos(orb.yaw) * Math.cos(orb.pitch) * dist
          );
          camPos.lerp(_vecA, 1 - Math.exp(-8 * dt));
          _vecB.set(-0.5, 0.9, 0);
          camLook.lerp(_vecB, 1 - Math.exp(-8 * dt));
        } else {
          // Menu dramatic low-angle hero showcase (car positioned slightly right so left Rocket League menu never covers it!)
          _vecA.set(4.8, 2.6, 7.6);
          camPos.lerp(_vecA, 1 - Math.exp(-5 * dt));
          _vecB.set(-1.6, 1.1, 0);
          camLook.lerp(_vecB, 1 - Math.exp(-5 * dt));
        }
        camera.position.copy(camPos);
        camera.lookAt(camLook);
        camera.fov = THREE.MathUtils.lerp(camera.fov, 54, 1 - Math.exp(-6 * dt));
        camera.updateProjectionMatrix();
      } else if (activeSnapshot) {
        // Hide showroom car
        if (showroomRig) showroomRig.rig.root.visible = false;

        // Free Play local physics step
        if (curMode === 'freeplay' && freePlayRef.current) {
          const input = buildInput();
          fpInputMap.set('local-fp', input);
          const fx = stepMatchPhysics(freePlayRef.current, fpInputMap, prevJumpMap, dt, elapsed);
          for (const hit of fx.ballHitEvents) {
            soundEngine.playBallHit(hit.speed);
          }
          if (fx.goalScored) {
            soundEngine.playGoalHorn();
            spawnGoalExplosion(fx.goalScored);
          }
        } else if (curMode === 'online' && sendInputFn) {
          inputSendTimer += dt;
          if (inputSendTimer >= 0.016) {
            inputSendTimer = 0;
            sendInputFn(buildInput());
          }
        }

        // Countdown audio & goal explosion FX triggers
        if (activeSnapshot.phase === 'countdown') {
          const sec = Math.ceil(activeSnapshot.countdownTimer);
          if (sec !== fxTriggerRef.current.prevCountdown && sec >= 1 && sec <= 3) {
            fxTriggerRef.current.prevCountdown = sec;
            soundEngine.playCountdownBeep(false);
          }
        } else if (fxTriggerRef.current.prevCountdown !== 0) {
          fxTriggerRef.current.prevCountdown = 0;
          soundEngine.playCountdownBeep(true);
        }

        if (activeSnapshot.phase === 'goal_scored' && activeSnapshot.lastGoal) {
          const gk = `${activeSnapshot.scores[0]}-${activeSnapshot.scores[1]}-${activeSnapshot.lastGoal.scorerName}`;
          if (fxTriggerRef.current.goalKey !== gk) {
            fxTriggerRef.current.goalKey = gk;
            soundEngine.playGoalHorn();
            spawnGoalExplosion(activeSnapshot.lastGoal);
          }
        } else {
          fxTriggerRef.current.goalKey = null;
        }

        // Highlight keyframe ring buffer & Goal/Save capture pipeline
        if (recordedRoomId !== activeSnapshot.roomId) {
          recordedRoomId = activeSnapshot.roomId;
          rollingBuffer = [];
          pendingCaptures = [];
          seenSaveIds.clear();
          recordedGoalKeys.clear();
          prevSamplePhase = '';
        }

        if (activeSnapshot.phase === 'countdown' && prevSamplePhase !== 'countdown') {
          rollingBuffer = [];
        }
        prevSamplePhase = activeSnapshot.phase;

        if (
          activeSnapshot.phase === 'playing' ||
          activeSnapshot.phase === 'overtime' ||
          activeSnapshot.phase === 'goal_scored'
        ) {
          sampleTimer += dt;
          if (sampleTimer >= 0.05) {
            sampleTimer = 0;
            const b = activeSnapshot.ball;
            const frame: ReplayFrame = {
              t: r2(elapsed),
              bx: r2(b.pos.x),
              by: r2(b.pos.y),
              bz: r2(b.pos.z),
              bqx: r3(b.quat.x),
              bqy: r3(b.quat.y),
              bqz: r3(b.quat.z),
              bqw: r3(b.quat.w),
              bTeam: b.lastTouchTeam ?? -1,
              cars: activeSnapshot.cars.map((c) => ({
                id: c.id,
                x: r2(c.pos.x),
                y: r2(c.pos.y),
                z: r2(c.pos.z),
                qx: r3(c.quat.x),
                qy: r3(c.quat.y),
                qz: r3(c.quat.z),
                qw: r3(c.quat.w),
                steer: r2(c.steerAngle),
                spin: r2(c.wheelSpin),
                boost: c.boosting,
                supersonic: c.supersonic,
                demo: c.demolishedTimer > 0,
              })),
            };
            rollingBuffer.push({ wallTime: elapsed, frame });
            if (rollingBuffer.length > 145) {
              rollingBuffer.shift();
            }
          }

          // Detect new Save events
          for (const ev of activeSnapshot.events) {
            if (ev.type === 'save' && !seenSaveIds.has(ev.id)) {
              seenSaveIds.add(ev.id);
              const saverCar =
                activeSnapshot.cars.find((c) => c.id === ev.playerId) ??
                activeSnapshot.cars.find((c) => c.team === ev.team);
              if (saverCar && rollingBuffer.length >= 4) {
                const spd = ev.speedKph ?? activeSnapshot.ball.hitSpeedKph ?? 60;
                pendingCaptures.push({
                  id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  kind: 'save',
                  title: `${saverCar.name} — Clutch Save`,
                  playerName: saverCar.name,
                  playerId: saverCar.id,
                  team: saverCar.team,
                  assisterName: null,
                  speedKph: spd,
                  explosion: saverCar.loadout.goalExplosion,
                  peakWallTime: elapsed,
                  finishAt: elapsed + 0.85,
                  scoreBlue: activeSnapshot.scores[0],
                  scoreOrange: activeSnapshot.scores[1],
                  arena: activeSnapshot.settings.arena,
                  mode: activeSnapshot.mode,
                  playlist: activeSnapshot.playlist,
                  ballScale: activeSnapshot.settings.ballScale,
                  matchId: activeSnapshot.roomId,
                });
              }
            }
          }

          // Detect Goal / Own Goal events
          if (activeSnapshot.phase === 'goal_scored' && activeSnapshot.lastGoal) {
            const lg = activeSnapshot.lastGoal;
            const gKey = `${activeSnapshot.roomId}-${activeSnapshot.scores[0]}-${activeSnapshot.scores[1]}`;
            if (!recordedGoalKeys.has(gKey)) {
              recordedGoalKeys.add(gKey);
              const isOg = Boolean(lg.isOwnGoal && !lg.scorerId);
              const heroName = isOg ? lg.ownGoalBy || lg.scorerName : lg.scorerName;
              const title = isOg
                ? `${heroName} — Own Goal`
                : `${heroName} — ${lg.speedKph} KPH Goal`;
              pendingCaptures.push({
                id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                kind: lg.isOwnGoal ? 'own_goal' : 'goal',
                title,
                playerName: heroName,
                playerId: lg.scorerId || activeSnapshot.cars[0]?.id || '',
                team: lg.scoringTeam,
                assisterName: lg.assisterName,
                speedKph: lg.speedKph,
                explosion: lg.explosion,
                peakWallTime: elapsed,
                finishAt: elapsed + 1.05,
                scoreBlue: activeSnapshot.scores[0],
                scoreOrange: activeSnapshot.scores[1],
                arena: activeSnapshot.settings.arena,
                mode: activeSnapshot.mode,
                playlist: activeSnapshot.playlist,
                ballScale: activeSnapshot.settings.ballScale,
                matchId: activeSnapshot.roomId,
              });
            }
          }
        }

        // Finalize completed captures (also flush immediately if match finished right after a save/goal)
        if (pendingCaptures.length > 0 && recordHighlightFn) {
          const remaining: PendingCapture[] = [];
          for (const cap of pendingCaptures) {
            if (elapsed >= cap.finishAt || activeSnapshot.phase === 'finished') {
              const startWall = cap.peakWallTime - 4.8;
              const sliced = rollingBuffer.filter((b) => b.wallTime >= startWall).slice(-140);
              if (sliced.length >= 6) {
                const t0 = sliced[0].wallTime;
                const frames: ReplayFrame[] = sliced.map((entry) => ({
                  ...entry.frame,
                  t: r2(entry.wallTime - t0),
                }));
                const duration = Math.max(0.5, frames[frames.length - 1].t);
                const peakTime = THREE.MathUtils.clamp(r2(cap.peakWallTime - t0), 0.1, duration);
                const carsMeta: ReplayCarMeta[] = activeSnapshot.cars.slice(0, 8).map((c) => ({
                  id: c.id,
                  name: c.name,
                  team: c.team,
                  loadout: { ...c.loadout },
                }));
                recordHighlightFn({
                  id: cap.id,
                  ownerId: 'local',
                  matchId: cap.matchId,
                  kind: cap.kind,
                  title: cap.title,
                  playerName: cap.playerName,
                  playerId: cap.playerId,
                  team: cap.team,
                  assisterName: cap.assisterName,
                  arena: cap.arena,
                  mode: cap.mode,
                  playlist: cap.playlist,
                  ballScale: cap.ballScale,
                  speedKph: cap.speedKph,
                  scoreBlue: cap.scoreBlue,
                  scoreOrange: cap.scoreOrange,
                  explosion: cap.explosion,
                  peakTime,
                  duration,
                  carsMeta,
                  frames,
                  recordedAt: Date.now(),
                });
              }
            } else {
              remaining.push(cap);
            }
          }
          pendingCaptures = remaining;
        }

        if (activeSnapshot.phase === 'finished' && !finishedReportedRef.current && finishedFn) {
          finishedReportedRef.current = true;
          finishedFn(activeSnapshot);
        } else if (activeSnapshot.phase !== 'finished') {
          finishedReportedRef.current = false;
        }

        // Sync arena ball & drop ring
        if (arenaVisuals) {
          const b = activeSnapshot.ball;
          arenaVisuals.ballMesh.position.set(b.pos.x, b.pos.y, b.pos.z);
          arenaVisuals.ballMesh.quaternion.set(b.quat.x, b.quat.y, b.quat.z, b.quat.w);
          const s = curMode === 'freeplay' ? curSettings.ballScale : activeSnapshot.settings.ballScale;
          arenaVisuals.ballMesh.scale.setScalar(s);

          arenaVisuals.ballDropRing.position.set(b.pos.x, 0.06, b.pos.z);
          const altScale = Math.max(0.45, 1.15 - b.pos.y * 0.025) * s;
          arenaVisuals.ballDropRing.scale.setScalar(altScale);
          (arenaVisuals.ballDropRing.material as THREE.MeshBasicMaterial).color.setHex(
            b.lastTouchTeam === 0 ? 0x38bdf8 : b.lastTouchTeam === 1 ? 0xf97316 : 0xffffff
          );
          arenaVisuals.ballLight.position.set(b.pos.x, b.pos.y + 1.5, b.pos.z);
          arenaVisuals.ballLight.color.setHex(
            b.lastTouchTeam === 0 ? 0x38bdf8 : b.lastTouchTeam === 1 ? 0xf97316 : 0xe2e8f0
          );

          syncBoostPadVisuals(activeSnapshot);
        }

        // Sync car rigs & smooth interpolation
        const seenIds = new Set<string>();
        let myCar: CarState | undefined;

        for (const car of activeSnapshot.cars) {
          seenIds.add(car.id);
          if (car.id === myId || (curMode === 'freeplay' && car.id === 'local-fp')) {
            myCar = car;
          }

          const sig = getCarGeometrySignature(car.loadout, car.team);
          let entry = carRigs.get(car.id);
          if (!entry || entry.signature !== sig) {
            if (entry) scene.remove(entry.rig.root);
            const rig = createCarRig(car.loadout, car.team);
            scene.add(rig.root);
            entry = { rig, signature: sig };
            carRigs.set(car.id, entry);
          }

          const rig = entry.rig;
          updateCarRigLivery(rig, car.loadout, car.team, elapsed);
          rig.root.visible = car.demolishedTimer <= 0;

          _vecA.set(car.pos.x, car.pos.y, car.pos.z);
          _quatA.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);

          if (curMode === 'online') {
            rig.root.position.lerp(_vecA, 1 - Math.exp(-26 * dt));
            rig.root.quaternion.slerp(_quatA, 1 - Math.exp(-26 * dt));
          } else {
            rig.root.position.copy(_vecA);
            rig.root.quaternion.copy(_quatA);
          }

          rig.wheels.forEach((w) => {
            w.rotation.x = car.wheelSpin;
          });
          rig.frontPivots.forEach((fp) => {
            fp.rotation.y = car.steerAngle;
          });
          if (rig.propellerBlades) {
            rig.propellerBlades.rotation.y += dt * (8 + Math.hypot(car.vel.x, car.vel.z) * 0.4);
          }

          const flameScale = car.boosting ? 0.85 + Math.random() * 0.5 : 0;
          rig.boostFlames.forEach((fl) => {
            fl.visible = car.boosting && car.demolishedTimer <= 0;
            fl.scale.set(1, 1, flameScale);
          });

          // Spawn boost / supersonic particles
          if ((car.boosting || car.supersonic) && car.demolishedTimer <= 0 && Math.random() < 0.65) {
            const boostSpec = BOOSTS.find((b) => b.id === car.loadout.boost) ?? BOOSTS[0];
            _vecB.set(0, -0.1, -2.3).applyQuaternion(rig.root.quaternion).add(rig.root.position);
            _vecC.set(0, 0, -14).applyQuaternion(rig.root.quaternion);
            spawnParticle(
              _vecB.x + (Math.random() - 0.5) * 0.6,
              _vecB.y + (Math.random() - 0.5) * 0.3,
              _vecB.z + (Math.random() - 0.5) * 0.6,
              _vecC.x + (Math.random() - 0.5) * 4,
              _vecC.y + 1.5,
              _vecC.z + (Math.random() - 0.5) * 4,
              car.boosting ? boostSpec.primary : '#ffffff',
              car.boosting ? 0.8 : 0.45,
              0.32
            );
          }
        }

        for (const [cid, entry] of carRigs.entries()) {
          if (!seenIds.has(cid)) {
            scene.remove(entry.rig.root);
            carRigs.delete(cid);
          }
        }

        if (!myCar && activeSnapshot.cars.length > 0) {
          myCar = activeSnapshot.cars[0];
        }

        // Camera Choreography (Ball Cam vs Car Cam + Goal Celebration Focus)
        if (activeSnapshot.phase === 'goal_scored' && activeSnapshot.lastGoal) {
          const gp = activeSnapshot.lastGoal.pos;
          _vecA.set(gp.x * 0.45, 11, gp.z > 0 ? gp.z - 22 : gp.z + 22);
          camPos.lerp(_vecA, 1 - Math.exp(-5 * dt));
          _vecB.set(gp.x, gp.y + 1, gp.z);
          camLook.lerp(_vecB, 1 - Math.exp(-8 * dt));
          camera.position.copy(camPos);
          camera.lookAt(camLook);
        } else if (myCar) {
          const speed = Math.hypot(myCar.vel.x, myCar.vel.y, myCar.vel.z);
          soundEngine.updateCarAudio(
            speed,
            myCar.boosting,
            activeSnapshot.phase === 'playing' || activeSnapshot.phase === 'overtime'
          );

          _vecA.set(myCar.pos.x, myCar.pos.y, myCar.pos.z); // Car Pos
          _vecB.set(activeSnapshot.ball.pos.x, activeSnapshot.ball.pos.y, activeSnapshot.ball.pos.z); // Ball Pos

          if (ballCamRef.current) {
            // Rocket League Ball Cam: behind car along ball->car vector
            _vecC.subVectors(_vecA, _vecB);
            _vecC.y = 0;
            if (_vecC.lengthSq() < 1) {
              _vecC.set(0, 0, -1).applyQuaternion(_quatA.set(myCar.quat.x, myCar.quat.y, myCar.quat.z, myCar.quat.w));
            }
            _vecC.normalize();
            const desiredPos = _vecA.clone().addScaledVector(_vecC, 11.5);
            desiredPos.y = Math.max(2.4, myCar.pos.y + 4.3);
            camPos.lerp(desiredPos, 1 - Math.exp(-12 * dt));

            const desiredLook = _vecB.clone().lerp(_vecA, 0.25);
            desiredLook.y = Math.max(1.5, desiredLook.y + 0.8);
            camLook.lerp(desiredLook, 1 - Math.exp(-14 * dt));
          } else {
            // Car Cam: behind car forward heading
            _vecC.set(0, 0, -1).applyQuaternion(_quatA.set(myCar.quat.x, myCar.quat.y, myCar.quat.z, myCar.quat.w));
            _vecC.y = 0;
            _vecC.normalize();
            const desiredPos = _vecA.clone().addScaledVector(_vecC, 10.8);
            desiredPos.y = Math.max(2.2, myCar.pos.y + 4.0);
            camPos.lerp(desiredPos, 1 - Math.exp(-13 * dt));

            const desiredLook = _vecA.clone().addScaledVector(_vecC, -14);
            desiredLook.y += 1.6;
            camLook.lerp(desiredLook, 1 - Math.exp(-14 * dt));
          }

          camera.position.copy(camPos);
          camera.lookAt(camLook);

          // Speed FOV widening
          const targetFov = myCar.supersonic ? 82 : 68 + Math.min(10, speed * 0.22);
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-6 * dt));
          camera.updateProjectionMatrix();

          hudTimer += dt;
          if (hudTimer >= 0.05) {
            hudTimer = 0;
            hudFn({
              boost: Math.round(myCar.boost),
              speedKph: Math.round(speed * 2.15),
              ballCam: ballCamRef.current,
              supersonic: myCar.supersonic,
              snapshot: activeSnapshot,
            });
          }
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      soundEngine.stopContinuous();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('contextmenu', onContextMenu);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('resize', onResize);
      if (arenaVisuals) arenaVisuals.dispose();
      renderer.dispose();
    };
  }, [onlineSnapshotRef]);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 w-full h-full z-0 bg-[#080c14]"
      aria-label="3D Arena Viewport"
    />
  );
};
