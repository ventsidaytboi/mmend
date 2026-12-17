import * as THREE from 'three';
import type {
  CarBodyId,
  DecalId,
  LiveryFinishId,
  PaintFinishId,
  TeamId,
  TopperId,
  VehicleLoadout,
  WheelId,
} from '../game/types.ts';
import { BOOSTS, WHEELS } from '../game/types.ts';

const DECAL_INDEX_MAP: Record<DecalId, number> = {
  clean: 0,
  stripes: 1,
  flames: 2,
  hex: 3,
  carbon: 4,
  chevron: 5,
  lightning: 6,
  camo: 7,
  cyber_grid: 8,
  tiger: 9,
  sunburst: 10,
  halftone: 11,
};

const LIVERY_FINISH_INDEX_MAP: Record<LiveryFinishId, number> = {
  vinyl: 0,
  chrome: 1,
  iridescent: 2,
  emissive: 3,
  satin: 4,
};

export interface CarLiveryUniforms {
  uOlPrimary: { value: THREE.Color };
  uOlAccent: { value: THREE.Color };
  uOlDecalIndex: { value: number };
  uOlLiveryFinish: { value: number };
  uOlLiveryScale: { value: number };
  uOlLiveryAngle: { value: number };
  uOlMetallicFlake: { value: number };
  uOlTime: { value: number };
}

export function resolveTeamDecal(loadout: VehicleLoadout, team: TeamId): DecalId {
  if (team === 0) return loadout.blueDecal ?? loadout.decal ?? 'stripes';
  return loadout.orangeDecal ?? loadout.decal ?? 'stripes';
}

function createLiveryUniforms(loadout: VehicleLoadout, team: TeamId): CarLiveryUniforms {
  const primaryHex = team === 0 ? loadout.bluePrimary : loadout.orangePrimary;
  const accentHex = team === 0 ? loadout.blueAccent : loadout.orangeAccent;
  const decal = resolveTeamDecal(loadout, team);
  const liveryFinish = loadout.liveryFinish ?? 'vinyl';

  return {
    uOlPrimary: { value: new THREE.Color(primaryHex) },
    uOlAccent: { value: new THREE.Color(accentHex) },
    uOlDecalIndex: { value: DECAL_INDEX_MAP[decal] ?? 0 },
    uOlLiveryFinish: { value: LIVERY_FINISH_INDEX_MAP[liveryFinish] ?? 0 },
    uOlLiveryScale: { value: Math.max(0.5, Math.min(2.0, loadout.liveryScale ?? 1.0)) },
    uOlLiveryAngle: { value: ((loadout.liveryAngle ?? 0) * Math.PI) / 180 },
    uOlMetallicFlake: { value: Math.max(0, Math.min(1, loadout.liveryMetallic ?? 0.35)) },
    uOlTime: { value: 0 },
  };
}

const LIVERY_SHADER_PARS_FRAGMENT = /* glsl */ `
uniform vec3 uOlPrimary;
uniform vec3 uOlAccent;
uniform float uOlDecalIndex;
uniform float uOlLiveryFinish;
uniform float uOlLiveryScale;
uniform float uOlLiveryAngle;
uniform float uOlMetallicFlake;
uniform float uOlTime;

varying vec3 vCarPos;
varying vec3 vCarNormal;

float olHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float olNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = olHash21(i);
  float b = olHash21(i + vec2(1.0, 0.0));
  float c = olHash21(i + vec2(0.0, 1.0));
  float d = olHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float olHexDist(vec2 p) {
  p = abs(p);
  float c = dot(p, normalize(vec2(1.0, 1.7320508)));
  return max(c, p.x);
}

vec4 olComputeLivery(vec3 pos, vec3 nrm) {
  // Returns vec4(vinylMask, secondaryDarkMask, extraEmissive, microPattern)
  float carZ = pos.z / 2.12;
  float sideBlend = smoothstep(0.32, 0.72, abs(nrm.x));
  float topU = pos.x / 0.94;
  float sideU = sign(pos.x + 0.0001) * (1.0 + clamp(0.76 - pos.y, -0.45, 0.85) * 1.35);
  float carU = mix(topU, sideU, sideBlend);

  // Transform livery coordinates with scale & tilt angle
  vec2 p = vec2(carU, carZ);
  float cA = cos(uOlLiveryAngle);
  float sA = sin(uOlLiveryAngle);
  p = mat2(cA, -sA, sA, cA) * p;
  p *= uOlLiveryScale;

  float ax = abs(p.x);
  float vinyl = 0.0;
  float darkMask = 0.0;
  float glow = 0.0;

  if (uOlDecalIndex < 0.5) {
    // 0: Clean Coat
    vinyl = 0.0;
  } else if (uOlDecalIndex < 1.5) {
    // 1: Twin Stripes + center pinstripe
    float outer = smoothstep(0.36, 0.33, ax) * smoothstep(0.11, 0.14, ax);
    float centerPin = smoothstep(0.05, 0.03, ax) * 0.45;
    float sidePin = smoothstep(1.38, 1.35, ax) * smoothstep(1.22, 1.25, ax) * 0.75;
    vinyl = clamp(outer + centerPin + sidePin, 0.0, 1.0);
  } else if (uOlDecalIndex < 2.5) {
    // 2: Turbo Flames sweeping back from front nose & fenders
    float noseProg = clamp(0.85 - p.y, 0.0, 2.0);
    float wave1 = sin(p.y * 9.0 + ax * 4.0) * 0.12;
    float tongueA = smoothstep(0.45 - noseProg * 0.22, 0.39 - noseProg * 0.22, abs(ax - 0.28 + wave1));
    float tongueB = smoothstep(0.28 - noseProg * 0.14, 0.23 - noseProg * 0.14, abs(ax - 0.92 - wave1 * 0.8));
    float frontBase = smoothstep(0.55, 0.95, p.y);
    vinyl = clamp(max(frontBase, max(tongueA, tongueB)) * step(-0.75, p.y), 0.0, 1.0);
  } else if (uOlDecalIndex < 3.5) {
    // 3: Hex Matrix lattice
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 hp = p * 5.2;
    vec2 a = mod(hp, r) - h;
    vec2 b = mod(hp - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float d = 0.5 - olHexDist(gv);
    float edge = smoothstep(0.09, 0.035, d);
    float fade = smoothstep(-0.95, 0.85, p.y) * 0.85 + 0.15;
    vinyl = edge * fade;
  } else if (uOlDecalIndex < 4.5) {
    // 4: Carbon Spec (diagonal weave + bold racing sash)
    vec2 wv = vec2(p.x + p.y, p.x - p.y) * 14.0;
    float weave = step(0.5, fract(wv.x)) * step(0.5, fract(wv.y));
    float weave2 = step(0.5, fract(wv.x + 0.5)) * step(0.5, fract(wv.y + 0.5));
    darkMask = clamp(weave + weave2, 0.0, 1.0) * 0.55;
    float sash = smoothstep(0.22, 0.18, abs(p.y + p.x * 0.45 - 0.12));
    float sashEdge = smoothstep(0.28, 0.25, abs(p.y + p.x * 0.45 - 0.12)) - sash;
    vinyl = clamp(sash + sashEdge * 0.5, 0.0, 1.0);
  } else if (uOlDecalIndex < 5.5) {
    // 5: Aero Chevron (esports V-chevrons)
    float vCoord = fract((p.y + ax * 0.85) * 2.2);
    float band1 = smoothstep(0.32, 0.27, abs(vCoord - 0.5));
    float trim = smoothstep(0.42, 0.39, abs(vCoord - 0.5)) - band1;
    vinyl = clamp(band1 + trim * 0.4, 0.0, 1.0) * smoothstep(1.35, 0.95, ax);
  } else if (uOlDecalIndex < 6.5) {
    // 6: Volt Surge (lightning bolts)
    float zig = abs(fract(p.y * 3.4) - 0.5) * 0.44;
    float boltCenter = smoothstep(0.11, 0.045, abs(ax - 0.34 - zig));
    float boltBranch = smoothstep(0.07, 0.025, abs(ax - 0.88 + zig * 0.7));
    vinyl = clamp(boltCenter + boltBranch, 0.0, 1.0);
    glow = vinyl * 0.35;
  } else if (uOlDecalIndex < 7.5) {
    // 7: Stealth Camo (angular splinter patches)
    vec2 cp = p * 3.1;
    float n1 = olNoise(floor(cp * 2.0 + vec2(p.y * 0.8, 0.0)));
    float n2 = olNoise(cp * 1.4 + vec2(4.2, 1.7));
    vinyl = smoothstep(0.54, 0.58, n1);
    darkMask = smoothstep(0.52, 0.56, n2) * (1.0 - vinyl) * 0.65;
  } else if (uOlDecalIndex < 8.5) {
    // 8: Neon Circuit (animated glowing tech traces)
    vec2 gp = p * 4.4;
    vec2 f = abs(fract(gp) - 0.5);
    float lines = smoothstep(0.07, 0.02, min(f.x, f.y));
    float nodes = smoothstep(0.14, 0.08, length(fract(gp + 0.5) - 0.5));
    float pulse = 0.55 + 0.45 * sin(p.y * 5.0 - uOlTime * 3.6);
    vinyl = clamp(lines + nodes, 0.0, 1.0);
    glow = vinyl * pulse * 0.75;
  } else if (uOlDecalIndex < 9.5) {
    // 9: Apex Tiger (predator stripes wrapping flanks)
    float curve = sin(p.y * 6.5 + ax * 2.2) * 0.14;
    float stripeWave = sin((p.y + curve + ax * 0.55) * 18.0);
    float taper = smoothstep(0.12, 0.62, ax);
    vinyl = smoothstep(0.25, 0.48, stripeWave * taper);
    darkMask = smoothstep(0.65, 0.85, -stripeWave) * 0.35;
  } else if (uOlDecalIndex < 10.5) {
    // 10: Solar Flare (radial speed rays from nose emblem)
    vec2 origin = vec2(p.x, p.y - 0.88);
    float ang = atan(origin.x, -origin.y);
    float rays = sin(ang * 14.0);
    float distFade = smoothstep(0.08, 0.22, length(origin));
    vinyl = smoothstep(0.18, 0.32, rays) * distFade;
  } else {
    // 11: Vector Fade (halftone motorsport dot matrix)
    vec2 dp = p * 7.5;
    vec2 cell = fract(dp) - 0.5;
    float radius = clamp((0.68 - p.y) * 0.34, 0.02, 0.46);
    vinyl = smoothstep(radius, radius - 0.08, length(cell));
  }

  // Micro metallic flake sparkle pattern
  float flake = step(0.84, olHash21(floor(pos.xz * 75.0 + pos.y * 40.0)));
  return vec4(clamp(vinyl, 0.0, 1.0), clamp(darkMask, 0.0, 1.0), glow, flake);
}
`;

function createBodyProfileShape(body: CarBodyId): THREE.Shape {
  const s = new THREE.Shape();
  if (body === 'dominus') {
    s.moveTo(-2.1, 0.25);
    s.lineTo(2.1, 0.25);
    s.lineTo(2.15, 0.56);
    s.lineTo(1.2, 0.68);
    s.lineTo(0.45, 1.05);
    s.lineTo(-1.05, 1.05);
    s.lineTo(-1.85, 0.72);
    s.lineTo(-2.15, 0.62);
    s.closePath();
  } else if (body === 'fennec') {
    s.moveTo(-1.95, 0.25);
    s.lineTo(1.95, 0.25);
    s.lineTo(2.0, 0.65);
    s.lineTo(1.1, 0.8);
    s.lineTo(0.55, 1.24);
    s.lineTo(-1.15, 1.24);
    s.lineTo(-1.85, 0.9);
    s.lineTo(-2.0, 0.55);
    s.closePath();
  } else if (body === 'breakout') {
    s.moveTo(-2.15, 0.22);
    s.lineTo(2.2, 0.22);
    s.lineTo(2.22, 0.44);
    s.lineTo(0.7, 0.72);
    s.lineTo(0.05, 0.96);
    s.lineTo(-1.2, 0.94);
    s.lineTo(-2.1, 0.62);
    s.closePath();
  } else {
    s.moveTo(-1.98, 0.26);
    s.lineTo(2.02, 0.26);
    s.lineTo(2.05, 0.58);
    s.lineTo(1.1, 0.74);
    s.lineTo(0.42, 1.22);
    s.lineTo(-0.85, 1.22);
    s.lineTo(-1.65, 0.82);
    s.lineTo(-2.05, 0.7);
    s.closePath();
  }
  return s;
}

function getFinishParams(finish: PaintFinishId): {
  roughness: number;
  metalness: number;
  clearcoat: number;
  iridescence: number;
  anisotropy: number;
} {
  if (finish === 'matte') {
    return { roughness: 0.78, metalness: 0.14, clearcoat: 0.05, iridescence: 0, anisotropy: 0 };
  }
  if (finish === 'anodized') {
    return { roughness: 0.18, metalness: 0.92, clearcoat: 1.0, iridescence: 0.22, anisotropy: 0 };
  }
  if (finish === 'pearlescent') {
    return { roughness: 0.16, metalness: 0.68, clearcoat: 1.0, iridescence: 0.92, anisotropy: 0 };
  }
  if (finish === 'brushed') {
    return { roughness: 0.25, metalness: 0.94, clearcoat: 0.32, iridescence: 0, anisotropy: 0.82 };
  }
  return { roughness: 0.26, metalness: 0.52, clearcoat: 0.95, iridescence: 0, anisotropy: 0 };
}

function buildWheelMesh(wheelId: WheelId, radius: number): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161a22,
    roughness: 0.88,
    metalness: 0.05,
  });
  const tireGeo = new THREE.CylinderGeometry(radius, radius, 0.42, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheelGroup.add(tire);

  const wheelSpec = WHEELS.find((w) => w.id === wheelId) ?? WHEELS[0];
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(wheelSpec.color),
    roughness: 0.22,
    metalness: 0.88,
    emissive:
      wheelId === 'reactor' || wheelId === 'turbine'
        ? new THREE.Color(wheelSpec.color)
        : new THREE.Color(0x000000),
    emissiveIntensity: wheelId === 'reactor' ? 0.85 : wheelId === 'turbine' ? 0.45 : 0,
  });

  const rimGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.44, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheelGroup.add(rim);

  const spokeGeo = new THREE.BoxGeometry(0.46, radius * 1.05, 0.08);
  const spoke1 = new THREE.Mesh(spokeGeo, rimMat);
  const spoke2 = new THREE.Mesh(spokeGeo, rimMat);
  spoke2.rotation.x = Math.PI / 2;
  wheelGroup.add(spoke1, spoke2);

  return wheelGroup;
}

function buildTopperMesh(topper: TopperId): THREE.Object3D | null {
  if (topper === 'none') return null;
  const group = new THREE.Group();

  if (topper === 'crown') {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.92,
      roughness: 0.16,
      emissive: 0x78350f,
      emissiveIntensity: 0.25,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.16, 8), goldMat);
    group.add(base);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), goldMat);
      spike.position.set(Math.cos(ang) * 0.3, 0.18, Math.sin(ang) * 0.3);
      group.add(spike);
    }
  } else if (topper === 'halo') {
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
      roughness: 0.1,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.055, 10, 28), haloMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.22;
    group.add(ring);
  } else if (topper === 'propeller') {
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 8), hubMat);
    const blades = new THREE.Group();
    blades.name = 'propeller_blades';
    blades.position.y = 0.14;
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 0.12), bladeMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.95), bladeMat);
    blades.add(b1, b2);
    group.add(mast, blades);
  } else if (topper === 'shark') {
    const finShape = new THREE.Shape();
    finShape.moveTo(-0.35, 0);
    finShape.lineTo(0.25, 0);
    finShape.quadraticCurveTo(-0.05, 0.45, -0.35, 0.52);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
    });
    finGeo.rotateY(Math.PI / 2);
    finGeo.translate(-0.04, 0, 0);
    const finMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.65 });
    group.add(new THREE.Mesh(finGeo, finMat));
  }

  return group;
}

export interface CarRig {
  root: THREE.Group;
  wheels: THREE.Group[];
  frontPivots: THREE.Group[];
  boostFlames: THREE.Mesh[];
  propellerBlades: THREE.Object3D | null;
  underglow: THREE.Mesh;
  liveryUniforms: CarLiveryUniforms;
  wingMat: THREE.MeshStandardMaterial | null;
}

export function updateCarRigLivery(
  rig: CarRig,
  loadout: VehicleLoadout,
  team: TeamId,
  elapsedTime: number
): void {
  const primaryHex = team === 0 ? loadout.bluePrimary : loadout.orangePrimary;
  const accentHex = team === 0 ? loadout.blueAccent : loadout.orangeAccent;
  const decal = resolveTeamDecal(loadout, team);
  const liveryFinish = loadout.liveryFinish ?? 'vinyl';

  rig.liveryUniforms.uOlPrimary.value.set(primaryHex);
  rig.liveryUniforms.uOlAccent.value.set(accentHex);
  rig.liveryUniforms.uOlDecalIndex.value = DECAL_INDEX_MAP[decal] ?? 0;
  rig.liveryUniforms.uOlLiveryFinish.value = LIVERY_FINISH_INDEX_MAP[liveryFinish] ?? 0;
  rig.liveryUniforms.uOlLiveryScale.value = Math.max(0.5, Math.min(2.0, loadout.liveryScale ?? 1.0));
  rig.liveryUniforms.uOlLiveryAngle.value = ((loadout.liveryAngle ?? 0) * Math.PI) / 180;
  rig.liveryUniforms.uOlMetallicFlake.value = Math.max(0, Math.min(1, loadout.liveryMetallic ?? 0.35));
  rig.liveryUniforms.uOlTime.value = elapsedTime;

  if (rig.wingMat) {
    rig.wingMat.color.set(accentHex);
  }
}

export function createCarRig(loadout: VehicleLoadout, team: TeamId): CarRig {
  const root = new THREE.Group();

  const accentColor = team === 0 ? loadout.blueAccent : loadout.orangeAccent;
  const finish = getFinishParams(loadout.paintFinish);
  const liveryUniforms = createLiveryUniforms(loadout, team);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: finish.roughness,
    metalness: finish.metalness,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: 0.12,
    iridescence: finish.iridescence,
    iridescenceIOR: 1.35,
    anisotropy: finish.anisotropy,
  });

  bodyMat.customProgramCacheKey = () => 'octane-vehicle-livery-v1';
  bodyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uOlPrimary = liveryUniforms.uOlPrimary;
    shader.uniforms.uOlAccent = liveryUniforms.uOlAccent;
    shader.uniforms.uOlDecalIndex = liveryUniforms.uOlDecalIndex;
    shader.uniforms.uOlLiveryFinish = liveryUniforms.uOlLiveryFinish;
    shader.uniforms.uOlLiveryScale = liveryUniforms.uOlLiveryScale;
    shader.uniforms.uOlLiveryAngle = liveryUniforms.uOlLiveryAngle;
    shader.uniforms.uOlMetallicFlake = liveryUniforms.uOlMetallicFlake;
    shader.uniforms.uOlTime = liveryUniforms.uOlTime;

    shader.vertexShader =
      'varying vec3 vCarPos;\nvarying vec3 vCarNormal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCarPos = position;
        vCarNormal = normal;`
      );

    shader.fragmentShader =
      LIVERY_SHADER_PARS_FRAGMENT +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec4 olLivery = olComputeLivery(vCarPos, vCarNormal);
          float olVinylMask = olLivery.r;
          float olDarkMask = olLivery.g;
          float olGlowBoost = olLivery.b;
          float olFlake = olLivery.a;

          vec3 olBaseCol = mix(uOlPrimary, uOlPrimary * 0.24, olDarkMask);
          olBaseCol += vec3(0.22) * olFlake * uOlMetallicFlake * (1.0 - olVinylMask);

          vec3 olVinylCol = uOlAccent;
          if (uOlLiveryFinish > 1.5 && uOlLiveryFinish < 2.5) {
            // Iridescent view-angle prism shift
            vec3 olViewDir = normalize(vViewPosition);
            float olFres = pow(1.0 - clamp(abs(dot(normalize(vCarNormal), olViewDir)), 0.0, 1.0), 1.6);
            vec3 olPrism = 0.5 + 0.5 * cos(6.28318 * (olFres * 0.85 + vec3(0.0, 0.33, 0.67)));
            olVinylCol = mix(uOlAccent, olPrism, 0.52);
          }

          diffuseColor.rgb = mix(olBaseCol, olVinylCol, olVinylMask);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float olTargetRough = roughnessFactor;
          if (uOlLiveryFinish < 0.5) olTargetRough = 0.24;
          else if (uOlLiveryFinish < 1.5) olTargetRough = 0.06;
          else if (uOlLiveryFinish < 2.5) olTargetRough = 0.14;
          else if (uOlLiveryFinish < 3.5) olTargetRough = 0.18;
          else olTargetRough = 0.66;
          roughnessFactor = mix(clamp(roughnessFactor - olFlake * uOlMetallicFlake * 0.12, 0.04, 1.0), olTargetRough, olVinylMask);`
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          float olTargetMetal = metalnessFactor;
          if (uOlLiveryFinish < 0.5) olTargetMetal = 0.16;
          else if (uOlLiveryFinish < 1.5) olTargetMetal = 0.98;
          else if (uOlLiveryFinish < 2.5) olTargetMetal = 0.82;
          else if (uOlLiveryFinish < 3.5) olTargetMetal = 0.25;
          else olTargetMetal = 0.18;
          metalnessFactor = mix(clamp(metalnessFactor + olFlake * uOlMetallicFlake * 0.22, 0.0, 1.0), olTargetMetal, olVinylMask);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float olNeonEmit = (uOlLiveryFinish > 2.5 && uOlLiveryFinish < 3.5)
            ? olVinylMask * (0.9 + 0.35 * sin(uOlTime * 3.2))
            : 0.0;
          totalEmissiveRadiance += uOlAccent * max(olNeonEmit, olGlowBoost);`
        );
  };

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.68,
    metalness: 0.25,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    reflectivity: 0.95,
  });

  // 1. Primary sculpted chassis (ExtrudeGeometry rotated so +Z is forward nose!)
  const profile = createBodyProfileShape(loadout.body);
  const bodyWidth = loadout.body === 'dominus' ? 1.88 : loadout.body === 'breakout' ? 1.82 : 1.72;
  const extrudeGeo = new THREE.ExtrudeGeometry(profile, {
    depth: bodyWidth,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  extrudeGeo.translate(0, 0, -bodyWidth / 2);
  extrudeGeo.rotateY(-Math.PI / 2);
  if (extrudeGeo.attributes.uv) {
    extrudeGeo.computeTangents();
  }
  const chassis = new THREE.Mesh(extrudeGeo, bodyMat);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  // 2. Cockpit canopy glass
  const canopyGeo = new THREE.BoxGeometry(bodyWidth * 0.76, 0.34, 1.35);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.set(0, loadout.body === 'breakout' ? 0.78 : 0.96, -0.2);
  canopy.rotation.x = 0.08;
  root.add(canopy);

  // 3. Front bumper / splitter & glowing headlights
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.16, 0.14, 0.32), trimMat);
  splitter.position.set(0, 0.28, 2.02);
  root.add(splitter);

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.6,
  });
  const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), headlightMat);
  hlLeft.position.set(-0.56, 0.46, 2.08);
  const hlRight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), headlightMat);
  hlRight.position.set(0.56, 0.46, 2.08);
  root.add(hlLeft, hlRight);

  // 4. Rear spoiler wing (bigger on Octane/Breakout)
  let wingMat: THREE.MeshStandardMaterial | null = null;
  if (loadout.body !== 'fennec') {
    const wingY = loadout.body === 'octane' ? 1.24 : 0.94;
    wingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentColor),
      roughness: 0.3,
      metalness: 0.7,
    });
    const wingDeck = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.12, 0.07, 0.38), wingMat);
    wingDeck.position.set(0, wingY, -1.88);
    wingDeck.rotation.x = -0.14;
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.18), trimMat);
    strutL.position.set(-0.55, wingY - 0.18, -1.84);
    const strutR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.18), trimMat);
    strutR.position.set(0.55, wingY - 0.18, -1.84);
    root.add(wingDeck, strutL, strutR);
  }

  // 5. Twin rear rocket exhaust nozzles + animated boost cones
  const boostSpec = BOOSTS.find((b) => b.id === loadout.boost) ?? BOOSTS[0];
  const flameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(boostSpec.primary),
    transparent: true,
    opacity: 0.9,
  });
  const boostFlames: THREE.Mesh[] = [];
  [-0.4, 0.4].forEach((ex) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.36, 12), trimMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(ex, 0.48, -2.08);
    root.add(nozzle);

    const flameGeo = new THREE.ConeGeometry(0.18, 1.5, 10);
    flameGeo.rotateX(-Math.PI / 2);
    flameGeo.translate(0, 0, -0.75);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.48, -2.22);
    flame.visible = false;
    root.add(flame);
    boostFlames.push(flame);
  });

  // 6. 4 Wheels (front 2 with steering pivots)
  const wheels: THREE.Group[] = [];
  const frontPivots: THREE.Group[] = [];
  const wheelCoords: { x: number; y: number; z: number; r: number; front: boolean }[] = [
    { x: -1.02, y: 0.36, z: 1.32, r: 0.36, front: true },
    { x: 1.02, y: 0.36, z: 1.32, r: 0.36, front: true },
    { x: -1.06, y: 0.41, z: -1.3, r: 0.41, front: false },
    { x: 1.06, y: 0.41, z: -1.3, r: 0.41, front: false },
  ];

  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, wc.y, wc.z);
    const wheelMesh = buildWheelMesh(loadout.wheels, wc.r);
    pivot.add(wheelMesh);
    root.add(pivot);
    wheels.push(wheelMesh);
    if (wc.front) frontPivots.push(pivot);
  }

  // 7. Topper
  let propellerBlades: THREE.Object3D | null = null;
  const topperMesh = buildTopperMesh(loadout.topper);
  if (topperMesh) {
    topperMesh.position.set(
      0,
      loadout.body === 'dominus' || loadout.body === 'breakout' ? 1.08 : 1.26,
      -0.25
    );
    root.add(topperMesh);
    propellerBlades = topperMesh.getObjectByName('propeller_blades') ?? null;
  }

  // 8. Grounded team underglow & contact shadow
  const glowColor = team === 0 ? 0x2563eb : 0xf97316;
  const underglow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 4.3),
    new THREE.MeshBasicMaterial({
      color: glowColor,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.04;
  root.add(underglow);

  // Offset entire visual rig slightly down so local origin sits near car center
  root.children.forEach((child) => {
    child.position.y -= 0.56;
  });

  return {
    root,
    wheels,
    frontPivots,
    boostFlames,
    propellerBlades,
    underglow,
    liveryUniforms,
    wingMat,
  };
}
