import * as THREE from 'three';
import {
  CORNER_RADIUS,
  FIELD_HALF_L,
  FIELD_HALF_W,
  FIELD_HEIGHT,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
} from '../game/physics.ts';
import { ARENAS, type ArenaId } from '../game/types.ts';

function createPitchTexture(arenaId: ArenaId, maxAniso: number): THREE.CanvasTexture {
  const meta = ARENAS[arenaId];
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1536;
  const ctx = canvas.getContext('2d')!;

  // Alternating turf / tile stripes
  const stripeCount = 14;
  const stripeH = canvas.height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? meta.turfPrimary : meta.turfSecondary;
    ctx.fillRect(0, i * stripeH, canvas.width, stripeH + 1);
  }

  // Subtle surface grain / cyber grid
  if (arenaId === 'neo_tokyo') {
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= canvas.width; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    for (let i = 0; i < 4500; i++) {
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 3, 3);
    }
  }

  // Field pitch markings
  const pad = 42;
  const w = canvas.width - pad * 2;
  const h = canvas.height - pad * 2;
  ctx.strokeStyle = arenaId === 'neo_tokyo' ? 'rgba(56, 189, 248, 0.78)' : 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 7;

  // Outer perimeter line
  ctx.strokeRect(pad, pad, w, h);

  // Midfield line
  ctx.beginPath();
  ctx.moveTo(pad, canvas.height / 2);
  ctx.lineTo(canvas.width - pad, canvas.height / 2);
  ctx.stroke();

  // Center circle
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2, 130, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dot
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2, 12, 0, Math.PI * 2);
  ctx.fill();

  // Goal penalty boxes (Blue top / Orange bottom)
  const boxW = 360;
  const boxH = 190;
  ctx.strokeRect(canvas.width / 2 - boxW / 2, pad, boxW, boxH);
  ctx.strokeRect(canvas.width / 2 - boxW / 2, canvas.height - pad - boxH, boxW, boxH);

  // Team half subtle tint
  const blueGrad = ctx.createLinearGradient(0, 0, 0, canvas.height * 0.28);
  blueGrad.addColorStop(0, 'rgba(37, 99, 235, 0.16)');
  blueGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = blueGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height * 0.28);

  const orangeGrad = ctx.createLinearGradient(0, canvas.height * 0.72, 0, canvas.height);
  orangeGrad.addColorStop(0, 'rgba(249, 115, 22, 0)');
  orangeGrad.addColorStop(1, 'rgba(249, 115, 22, 0.16)');
  ctx.fillStyle = orangeGrad;
  ctx.fillRect(0, canvas.height * 0.72, canvas.width, canvas.height * 0.28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createWallHexTexture(accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;

  const r = 24;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 18; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = cx + Math.cos(a) * r * 0.92;
        const py = cy + Math.sin(a) * r * 0.92;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
  return tex;
}

function createBallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 5;
  ctx.fillStyle = '#1e293b';

  const cols = 8;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
      const cy = (r + 0.5) * ch;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k;
        const px = cx + Math.cos(ang) * 24;
        const py = cy + Math.sin(ang) * 24;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if ((r + c) % 2 === 0) {
        ctx.fill();
      }
      ctx.stroke();
    }
  }

  // Glowing tech ring
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(512, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ArenaVisuals {
  group: THREE.Group;
  ballMesh: THREE.Mesh;
  ballDropRing: THREE.Mesh;
  ballLight: THREE.PointLight;
  padVisuals: Map<number, { orb: THREE.Mesh; beam: THREE.Mesh | null; base: THREE.Mesh }>;
  dispose: () => void;
}

export function buildArenaVisuals(arenaId: ArenaId, maxAniso: number): ArenaVisuals {
  const meta = ARENAS[arenaId];
  const group = new THREE.Group();

  // 1. Extended outer stadium ground so arena never floats in an empty void
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.MeshStandardMaterial({
      color: arenaId === 'wasteland' ? 0x452716 : 0x090f1c,
      roughness: 0.92,
      metalness: 0.08,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.12;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // 2. Playable Stadium Pitch Floor
  const pitchTex = createPitchTexture(arenaId, maxAniso);
  const pitchGeo = new THREE.PlaneGeometry(FIELD_HALF_W * 2, FIELD_HALF_L * 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: arenaId === 'neo_tokyo' ? 0.35 : 0.72,
    metalness: arenaId === 'neo_tokyo' ? 0.25 : 0.05,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  group.add(pitch);

  // 3. Translucent Hex-Grid Perimeter Walls (side walls + rounded corners + end walls around goal mouths)
  const wallTex = createWallHexTexture(meta.accentColor);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    color: new THREE.Color(meta.accentColor),
    transparent: true,
    opacity: 0.32,
    roughness: 0.2,
    metalness: 0.6,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const wallH = FIELD_HEIGHT;
  const sideLen = (FIELD_HALF_L - CORNER_RADIUS) * 2;
  const sideWallGeo = new THREE.PlaneGeometry(sideLen, wallH);

  const wallLeft = new THREE.Mesh(sideWallGeo, wallMat);
  wallLeft.position.set(-FIELD_HALF_W, wallH / 2, 0);
  wallLeft.rotation.y = Math.PI / 2;
  group.add(wallLeft);

  const wallRight = new THREE.Mesh(sideWallGeo, wallMat);
  wallRight.position.set(FIELD_HALF_W, wallH / 2, 0);
  wallRight.rotation.y = -Math.PI / 2;
  group.add(wallRight);

  // Corner arcs
  const cornerArcGeo = new THREE.CylinderGeometry(
    CORNER_RADIUS,
    CORNER_RADIUS,
    wallH,
    12,
    1,
    true,
    0,
    Math.PI / 2
  );
  const corners: [number, number, number][] = [
    [-FIELD_HALF_W + CORNER_RADIUS, -FIELD_HALF_L + CORNER_RADIUS, Math.PI],
    [FIELD_HALF_W - CORNER_RADIUS, -FIELD_HALF_L + CORNER_RADIUS, Math.PI / 2],
    [FIELD_HALF_W - CORNER_RADIUS, FIELD_HALF_L - CORNER_RADIUS, 0],
    [-FIELD_HALF_W + CORNER_RADIUS, FIELD_HALF_L - CORNER_RADIUS, -Math.PI / 2],
  ];
  corners.forEach(([cx, cz, rotY]) => {
    const corner = new THREE.Mesh(cornerArcGeo, wallMat);
    corner.position.set(cx, wallH / 2, cz);
    corner.rotation.y = rotY;
    group.add(corner);
  });

  // End walls left/right/above goal mouths
  const endSideW = FIELD_HALF_W - CORNER_RADIUS - GOAL_HALF_W;
  if (endSideW > 0) {
    const endSideGeo = new THREE.PlaneGeometry(endSideW, wallH);
    [-1, 1].forEach((zSign) => {
      [-1, 1].forEach((xSign) => {
        const panel = new THREE.Mesh(endSideGeo, wallMat);
        panel.position.set(xSign * (GOAL_HALF_W + endSideW / 2), wallH / 2, zSign * FIELD_HALF_L);
        if (zSign > 0) panel.rotation.y = Math.PI;
        group.add(panel);
      });
      // Header wall above goal
      const topW = GOAL_HALF_W * 2;
      const topH = wallH - GOAL_HEIGHT;
      const topPanel = new THREE.Mesh(new THREE.PlaneGeometry(topW, topH), wallMat);
      topPanel.position.set(0, GOAL_HEIGHT + topH / 2, zSign * FIELD_HALF_L);
      if (zSign > 0) topPanel.rotation.y = Math.PI;
      group.add(topPanel);
    });
  }

  // Glowing lower perimeter trim rails (Blue half vs Orange half)
  const railMatBlue = new THREE.MeshStandardMaterial({
    color: new THREE.Color(meta.trimBlue),
    emissive: new THREE.Color(meta.trimBlue),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const railMatOrange = new THREE.MeshStandardMaterial({
    color: new THREE.Color(meta.trimOrange),
    emissive: new THREE.Color(meta.trimOrange),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  [-1, 1].forEach((xSign) => {
    const halfLen = FIELD_HALF_L - CORNER_RADIUS;
    const blueRail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, halfLen), railMatBlue);
    blueRail.position.set(xSign * (FIELD_HALF_W - 0.2), 0.3, -halfLen / 2);
    const orangeRail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, halfLen), railMatOrange);
    orangeRail.position.set(xSign * (FIELD_HALF_W - 0.2), 0.3, halfLen / 2);
    group.add(blueRail, orangeRail);
  });

  // 4. Goal Boxes & Glowing Goal Frames (Blue at -Z, Orange at +Z)
  const buildGoal = (team: 0 | 1) => {
    const zSign = team === 0 ? -1 : 1;
    const goalGroup = new THREE.Group();
    const mat = team === 0 ? railMatBlue : railMatOrange;
    const netMat = new THREE.MeshStandardMaterial({
      color: team === 0 ? 0x1e40af : 0x9a3412,
      emissive: team === 0 ? 0x1d4ed8 : 0xea580c,
      emissiveIntensity: 0.35,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });

    // Posts & crossbar
    const postGeo = new THREE.BoxGeometry(0.65, GOAL_HEIGHT, 0.65);
    const leftPost = new THREE.Mesh(postGeo, mat);
    leftPost.position.set(-GOAL_HALF_W, GOAL_HEIGHT / 2, zSign * FIELD_HALF_L);
    const rightPost = new THREE.Mesh(postGeo, mat);
    rightPost.position.set(GOAL_HALF_W, GOAL_HEIGHT / 2, zSign * FIELD_HALF_L);
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(GOAL_HALF_W * 2 + 0.65, 0.65, 0.65), mat);
    crossbar.position.set(0, GOAL_HEIGHT, zSign * FIELD_HALF_L);
    goalGroup.add(leftPost, rightPost, crossbar);

    // Goal box floor & net enclosure
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_DEPTH),
      new THREE.MeshStandardMaterial({
        color: team === 0 ? 0x172554 : 0x431407,
        roughness: 0.6,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.02, zSign * (FIELD_HALF_L + GOAL_DEPTH / 2));
    goalGroup.add(floor);

    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_HEIGHT, 12, 5), netMat);
    backNet.position.set(0, GOAL_HEIGHT / 2, zSign * (FIELD_HALF_L + GOAL_DEPTH));
    if (zSign < 0) backNet.rotation.y = Math.PI;

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_DEPTH, 12, 4), netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(0, GOAL_HEIGHT, zSign * (FIELD_HALF_L + GOAL_DEPTH / 2));

    const sideL = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT, 4, 5), netMat);
    sideL.rotation.y = Math.PI / 2;
    sideL.position.set(-GOAL_HALF_W, GOAL_HEIGHT / 2, zSign * (FIELD_HALF_L + GOAL_DEPTH / 2));

    const sideR = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT, 4, 5), netMat);
    sideR.rotation.y = -Math.PI / 2;
    sideR.position.set(GOAL_HALF_W, GOAL_HEIGHT / 2, zSign * (FIELD_HALF_L + GOAL_DEPTH / 2));

    goalGroup.add(backNet, topNet, sideL, sideR);
    group.add(goalGroup);
  };
  buildGoal(0);
  buildGoal(1);

  // 5. Outer Stadium Architecture (Grandstands, Floodlight Towers & Theme Landmarks)
  const standMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.3 });
  [-1, 1].forEach((xSign) => {
    for (let tier = 0; tier < 3; tier++) {
      const tierMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 4, FIELD_HALF_L * 2.1), standMat);
      tierMesh.position.set(xSign * (FIELD_HALF_W + 10 + tier * 9), 2 + tier * 4, 0);
      group.add(tierMesh);
    }
  });

  // Floodlight towers at 4 corners
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
  const lampMat = new THREE.MeshBasicMaterial({ color: arenaId === 'wasteland' ? 0xfef08a : 0xe0f2fe });
  [
    [-FIELD_HALF_W - 12, -FIELD_HALF_L - 12],
    [FIELD_HALF_W + 12, -FIELD_HALF_L - 12],
    [-FIELD_HALF_W - 12, FIELD_HALF_L + 12],
    [FIELD_HALF_W + 12, FIELD_HALF_L + 12],
  ].forEach(([tx, tz]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 48, 8), towerMat);
    pole.position.set(tx, 24, tz);
    const head = new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 2.5), lampMat);
    head.position.set(tx, 47, tz);
    head.lookAt(0, 0, 0);
    group.add(pole, head);
  });

  // Arena-specific outer scenery via InstancedMesh
  if (arenaId === 'neo_tokyo') {
    const count = 24;
    const skyGeo = new THREE.BoxGeometry(1, 1, 1);
    const skyMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x0891b2,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.7,
    });
    const inst = new THREE.InstancedMesh(skyGeo, skyMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 115 + (i % 3) * 22;
      const h = 28 + ((i * 17) % 45);
      dummy.position.set(Math.cos(ang) * dist, h / 2, Math.sin(ang) * dist);
      dummy.scale.set(10 + (i % 4) * 3, h, 10 + (i % 3) * 3);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);
  } else if (arenaId === 'wasteland') {
    const count = 20;
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.92, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(rockGeo, rockMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 105 + (i % 4) * 20;
      const sc = 8 + (i % 5) * 4;
      dummy.position.set(Math.cos(ang) * dist, sc * 0.6, Math.sin(ang) * dist);
      dummy.scale.set(sc * 1.4, sc, sc * 1.1);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // 6. Rocket League Soccer Ball + Drop Ring
  const ballTex = createBallTexture();
  const ballMat = new THREE.MeshPhysicalMaterial({
    map: ballTex,
    roughness: 0.28,
    metalness: 0.35,
    clearcoat: 0.65,
    emissive: 0x0f172a,
    emissiveIntensity: 0.2,
  });
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(2.45, 28, 28), ballMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  group.add(ballMesh);

  const ballDropRing = new THREE.Mesh(
    new THREE.RingGeometry(1.8, 2.35, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ballDropRing.rotation.x = -Math.PI / 2;
  ballDropRing.position.y = 0.05;
  group.add(ballDropRing);

  const ballLight = new THREE.PointLight(0x38bdf8, 1.2, 22, 1.5);
  group.add(ballLight);

  // 7. Boost Pads Visual Container (populated dynamically from snapshot)
  const padVisuals = new Map<number, { orb: THREE.Mesh; beam: THREE.Mesh | null; base: THREE.Mesh }>();

  const dispose = () => {
    pitchTex.dispose();
    wallTex.dispose();
    ballTex.dispose();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material.dispose();
        }
      }
    });
  };

  return { group, ballMesh, ballDropRing, ballLight, padVisuals, dispose };
}
