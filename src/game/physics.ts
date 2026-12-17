import type {
  BoostPadState,
  BallState,
  BotDifficulty,
  CarInput,
  CarState,
  CustomMatchSettings,
  GoalInfo,
  MatchEvent,
  MatchSnapshot,
  TeamId,
  Vec3,
  Quat,
  VehicleLoadout,
} from './types.ts';
import { DEFAULT_LOADOUT } from './types.ts';

export const FIELD_HALF_W = 50;
export const FIELD_HALF_L = 74;
export const FIELD_HEIGHT = 32;
export const CORNER_RADIUS = 14;
export const RAMP_RADIUS = 6.5;
export const GOAL_HALF_W = 11.2;
export const GOAL_HEIGHT = 8.4;
export const GOAL_DEPTH = 8.5;
export const BASE_BALL_RADIUS = 2.45;
export const CAR_HALF_W = 1.18;
export const CAR_HALF_H = 0.62;
export const CAR_HALF_L = 2.05;

const GRAVITY = 24;
const MAX_DRIVE_SPEED = 36;
const MAX_BOOST_SPEED = 54;
const SUPERSONIC_SPEED = 48.5;

// Small and large boost pad layout (classic Rocket League mirrored 34-pad grid)
export function createBoostPads(): BoostPadState[] {
  const pads: BoostPadState[] = [];
  let id = 1;

  // 6 Large 100% pads
  const largeCoords: [number, number][] = [
    [-38, -56],
    [38, -56],
    [-42, 0],
    [42, 0],
    [-38, 56],
    [38, 56],
  ];
  for (const [x, z] of largeCoords) {
    pads.push({ id: id++, x, y: 0.4, z, isLarge: true, active: true, respawnTimer: 0 });
  }

  // Small 12% pads along lanes and defensive arcs
  const smallCoords: [number, number][] = [
    [0, -56], [-18, -56], [18, -56],
    [-26, -38], [0, -36], [26, -38],
    [-14, -20], [14, -20],
    [-24, 0], [0, -14], [0, 14], [24, 0],
    [-14, 20], [14, 20],
    [-26, 38], [0, 36], [26, 38],
    [-18, 56], [0, 56], [18, 56],
  ];
  for (const [x, z] of smallCoords) {
    pads.push({ id: id++, x, y: 0.25, z, isLarge: false, active: true, respawnTimer: 0 });
  }
  return pads;
}

// Lightweight quaternion math (no Three.js dependency so server.ts runs cleanly)
function quatFromAxisAngle(ax: number, ay: number, az: number, angle: number): Quat {
  const half = angle * 0.5;
  const s = Math.sin(half);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(half) };
}

function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const ix = qw * v.x + qy * v.z - qz * v.y;
  const iy = qw * v.y + qz * v.x - qx * v.z;
  const iz = qw * v.z + qx * v.y - qy * v.x;
  const iw = -qx * v.x - qy * v.y - qz * v.z;
  return {
    x: ix * qw + iw * -qx + iy * -qz - iz * -qy,
    y: iy * qw + iw * -qy + iz * -qx - ix * -qz,
    z: iz * qw + iw * -qz + ix * -qy - iy * -qx,
  };
}

function rotateVecByQuatInv(v: Vec3, q: Quat): Vec3 {
  return rotateVecByQuat(v, { x: -q.x, y: -q.y, z: -q.z, w: q.w });
}

function quatFromUnitVectors(from: Vec3, to: Vec3): Quat {
  const dot = from.x * to.x + from.y * to.y + from.z * to.z;
  if (dot < -0.9999) {
    return { x: 0, y: 0, z: 1, w: 0 };
  }
  const cx = from.y * to.z - from.z * to.y;
  const cy = from.z * to.x - from.x * to.z;
  const cz = from.x * to.y - from.y * to.x;
  return quatNormalize({ x: cx, y: cy, z: cz, w: 1 + dot });
}

function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x, by = b.y, bz = b.z, bw = b.w;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (dot > 0.9995) {
    return quatNormalize({
      x: a.x + t * (bx - a.x),
      y: a.y + t * (by - a.y),
      z: a.z + t * (bz - a.z),
      w: a.w + t * (bw - a.w),
    });
  }
  const theta0 = Math.acos(dot);
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;
  return {
    x: s0 * a.x + s1 * bx,
    y: s0 * a.y + s1 * by,
    z: s0 * a.z + s1 * bz,
    w: s0 * a.w + s1 * bw,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

// Collide a sphere against a 3D line segment (used for goal posts & crossbar)
function collideSphereWithSegment(
  pos: Vec3,
  vel: Vec3,
  radius: number,
  bounce: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  segRadius: number
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz || 1;
  const t = clamp(
    ((pos.x - ax) * abx + (pos.y - ay) * aby + (pos.z - az) * abz) / abLenSq,
    0,
    1
  );
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;

  const dx = pos.x - cx;
  const dy = pos.y - cy;
  const dz = pos.z - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  const minDist = radius + segRadius;
  if (distSq >= minDist * minDist || distSq < 1e-8) return false;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const nz = dz / dist;
  const pen = minDist - dist;

  pos.x += nx * pen;
  pos.y += ny * pen;
  pos.z += nz * pen;

  const vDotN = vel.x * nx + vel.y * ny + vel.z * nz;
  if (vDotN < 0) {
    vel.x -= (1 + bounce) * vDotN * nx;
    vel.y -= (1 + bounce) * vDotN * ny;
    vel.z -= (1 + bounce) * vDotN * nz;
  }
  return true;
}

function collideGoalFrame(
  pos: Vec3,
  vel: Vec3,
  radius: number,
  bounce: number,
  zSign: -1 | 1
): void {
  const postRadius = 0.35;
  const gz = zSign * FIELD_HALF_L;
  // Left & Right Goal Posts
  collideSphereWithSegment(pos, vel, radius, bounce, -GOAL_HALF_W, 0, gz, -GOAL_HALF_W, GOAL_HEIGHT, gz, postRadius);
  collideSphereWithSegment(pos, vel, radius, bounce, GOAL_HALF_W, 0, gz, GOAL_HALF_W, GOAL_HEIGHT, gz, postRadius);
  // Crossbar
  collideSphereWithSegment(pos, vel, radius, bounce, -GOAL_HALF_W, GOAL_HEIGHT, gz, GOAL_HALF_W, GOAL_HEIGHT, gz, postRadius);
}

// Computes inward wall normal & penetration for rounded stadium arena (excluding goal mouths)
function solveSphereArenaBoundary(
  pos: Vec3,
  vel: Vec3,
  radius: number,
  bounce: number,
  friction: number,
  isBall: boolean
): { hitWall: boolean; normal: Vec3; impactSpeed: number } {
  let hitWall = false;
  let lastNormal: Vec3 = { x: 0, y: 1, z: 0 };
  let maxImpact = 0;

  // Floor constraint
  if (pos.y < radius) {
    const impact = -vel.y;
    if (impact > maxImpact) maxImpact = impact;
    pos.y = radius;
    if (vel.y < 0) {
      vel.y = Math.abs(vel.y) > 2.2 ? -vel.y * bounce : 0;
      vel.x *= friction;
      vel.z *= friction;
    }
    hitWall = true;
    lastNormal = { x: 0, y: 1, z: 0 };
  }

  // Ceiling constraint
  if (pos.y > FIELD_HEIGHT - radius) {
    const impact = vel.y;
    if (impact > maxImpact) maxImpact = impact;
    pos.y = FIELD_HEIGHT - radius;
    if (vel.y > 0) {
      vel.y = -vel.y * bounce;
    }
    hitWall = true;
    lastNormal = { x: 0, y: -1, z: 0 };
  }

  const absZ = Math.abs(pos.z);
  const zSign: -1 | 1 = pos.z >= 0 ? 1 : -1;

  // Inside goal box (past the goal line): keep ball & cars inside the net walls
  if (absZ >= FIELD_HALF_L && Math.abs(pos.x) < GOAL_HALF_W + 1.2 && pos.y < GOAL_HEIGHT + 1.2) {
    const maxGX = GOAL_HALF_W - radius;
    if (pos.x < -maxGX) {
      pos.x = -maxGX;
      if (vel.x < 0) vel.x = -vel.x * bounce;
    } else if (pos.x > maxGX) {
      pos.x = maxGX;
      if (vel.x > 0) vel.x = -vel.x * bounce;
    }
    if (pos.y > GOAL_HEIGHT - radius) {
      pos.y = GOAL_HEIGHT - radius;
      if (vel.y > 0) vel.y = -vel.y * bounce;
    }
    const maxGZ = FIELD_HALF_L + GOAL_DEPTH - radius;
    const netBounce = isBall ? 0.45 : 0.35;
    if (pos.z < -maxGZ) {
      pos.z = -maxGZ;
      if (vel.z < 0) vel.z = -vel.z * netBounce;
    } else if (pos.z > maxGZ) {
      pos.z = maxGZ;
      if (vel.z > 0) vel.z = -vel.z * netBounce;
    }
    if (absZ < FIELD_HALF_L + radius + 0.5) {
      collideGoalFrame(pos, vel, radius, bounce, zSign);
    }
    return { hitWall, normal: lastNormal, impactSpeed: maxImpact };
  }

  // Open goal-mouth corridor: skip the end-wall & ramp SDF so cars and balls roll cleanly into either goal
  const nearGoalLine = absZ > FIELD_HALF_L - RAMP_RADIUS - radius;
  const alignedWithGoalMouth = Math.abs(pos.x) < GOAL_HALF_W && pos.y < GOAL_HEIGHT;
  if (nearGoalLine && alignedWithGoalMouth) {
    collideGoalFrame(pos, vel, radius, bounce, zSign);
    return { hitWall, normal: lastNormal, impactSpeed: maxImpact };
  }

  // Rounded stadium XZ wall SDF
  const innerW = FIELD_HALF_W - CORNER_RADIUS;
  const innerL = FIELD_HALF_L - CORNER_RADIUS;
  const cx = clamp(pos.x, -innerW, innerW);
  const cz = clamp(pos.z, -innerL, innerL);
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const distXZ = Math.hypot(dx, dz);

  // If near floor-to-wall curved ramp, blend radial wall limit inward smoothly
  let effectiveCornerLimit = CORNER_RADIUS;
  if (pos.y < RAMP_RADIUS) {
    const dy = RAMP_RADIUS - pos.y;
    const rampInset = RAMP_RADIUS - Math.sqrt(Math.max(0, RAMP_RADIUS * RAMP_RADIUS - dy * dy));
    effectiveCornerLimit = CORNER_RADIUS - rampInset * 0.45;
  }

  const maxDist = effectiveCornerLimit - radius;
  if (distXZ > maxDist && distXZ > 0.0001) {
    const nx = -dx / distXZ;
    const nz = -dz / distXZ;
    // Slight upward ramp normal near bottom seam so ball/cars curve up walls
    const rampLift = pos.y < RAMP_RADIUS ? (1 - pos.y / RAMP_RADIUS) * 0.52 : 0;
    const nLen = Math.hypot(nx, rampLift, nz) || 1;
    const normal = { x: nx / nLen, y: rampLift / nLen, z: nz / nLen };

    const pen = distXZ - maxDist;
    pos.x += nx * pen;
    pos.z += nz * pen;
    if (rampLift > 0) {
      pos.y += rampLift * pen * 0.35;
    }

    const vDotN = vel.x * normal.x + vel.y * normal.y + vel.z * normal.z;
    if (vDotN < 0) {
      const impact = -vDotN;
      if (impact > maxImpact) maxImpact = impact;
      vel.x -= (1 + bounce) * vDotN * normal.x;
      vel.y -= (1 + bounce) * vDotN * normal.y;
      vel.z -= (1 + bounce) * vDotN * normal.z;
    }
    hitWall = true;
    lastNormal = normal;
  }

  if (nearGoalLine) {
    collideGoalFrame(pos, vel, radius, bounce, zSign);
  }

  return { hitWall, normal: lastNormal, impactSpeed: maxImpact };
}

export function getKickoffSpawn(team: TeamId, slotIndex: number): { pos: Vec3; yaw: number } {
  // Classic Rocket League 5 kickoff slots mirrored for Blue (z < 0, facing +Z) and Orange (z > 0, facing -Z)
  const dir = team === 0 ? 1 : -1;
  const yaw = team === 0 ? 0 : Math.PI;
  const slots: [number, number, number][] = [
    [-22, -32, team === 0 ? 0.55 : Math.PI + 0.55], // Left diagonal
    [22, -32, team === 0 ? -0.55 : Math.PI - 0.55], // Right diagonal
    [-6, -48, yaw], // Left back offset
    [6, -48, yaw], // Right back offset
    [0, -58, yaw], // Center goalie
  ];
  const [sx, sz, sYaw] = slots[slotIndex % slots.length];
  return {
    pos: { x: team === 0 ? sx : -sx, y: CAR_HALF_H + 0.05, z: sz * dir },
    yaw: sYaw,
  };
}

export function createCarState(
  id: string,
  name: string,
  team: TeamId,
  slotIndex: number,
  isBot: boolean,
  loadout: VehicleLoadout = DEFAULT_LOADOUT,
  mmr = 600
): CarState {
  const spawn = getKickoffSpawn(team, slotIndex);
  return {
    id,
    name,
    team,
    isBot,
    loadout,
    pos: { ...spawn.pos },
    vel: { x: 0, y: 0, z: 0 },
    quat: quatFromAxisAngle(0, 1, 0, spawn.yaw),
    angVel: { x: 0, y: 0, z: 0 },
    boost: 33,
    grounded: true,
    supersonic: false,
    hasSecondJump: true,
    flipWindow: 0,
    flipTimer: 0,
    flipAxis: { x: 0, y: 0, z: 0 },
    demolishedTimer: 0,
    steerAngle: 0,
    wheelSpin: 0,
    boosting: false,
    drifting: false,
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demos: 0,
    mmr,
  };
}

export function createInitialBall(ballScale = 1): BallState {
  return {
    pos: { x: 0, y: BASE_BALL_RADIUS * ballScale + 0.05, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    angVel: { x: 0, y: 0, z: 0 },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    radius: BASE_BALL_RADIUS * ballScale,
    lastTouchTeam: null,
    lastTouchPlayerId: null,
    lastTouchPlayerName: null,
    prevTouchPlayerId: null,
    prevTouchTeam: null,
    hitSpeedKph: 0,
  };
}

export function resetKickoffPositions(snapshot: MatchSnapshot): void {
  const blueCars = snapshot.cars.filter((c) => c.team === 0);
  const orangeCars = snapshot.cars.filter((c) => c.team === 1);

  blueCars.forEach((car, idx) => {
    const sp = getKickoffSpawn(0, idx);
    car.pos = { ...sp.pos };
    car.vel = { x: 0, y: 0, z: 0 };
    car.quat = quatFromAxisAngle(0, 1, 0, sp.yaw);
    car.angVel = { x: 0, y: 0, z: 0 };
    car.boost = snapshot.settings.boostMode === 'unlimited' ? 100 : 33;
    car.grounded = true;
    car.supersonic = false;
    car.hasSecondJump = true;
    car.flipWindow = 0;
    car.flipTimer = 0;
    car.demolishedTimer = 0;
    car.boosting = false;
    car.drifting = false;
  });

  orangeCars.forEach((car, idx) => {
    const sp = getKickoffSpawn(1, idx);
    car.pos = { ...sp.pos };
    car.vel = { x: 0, y: 0, z: 0 };
    car.quat = quatFromAxisAngle(0, 1, 0, sp.yaw);
    car.angVel = { x: 0, y: 0, z: 0 };
    car.boost = snapshot.settings.boostMode === 'unlimited' ? 100 : 33;
    car.grounded = true;
    car.supersonic = false;
    car.hasSecondJump = true;
    car.flipWindow = 0;
    car.flipTimer = 0;
    car.demolishedTimer = 0;
    car.boosting = false;
    car.drifting = false;
  });

  snapshot.ball = createInitialBall(snapshot.settings.ballScale);
  snapshot.boostPads = createBoostPads();
}

// Bot AI input generator
export function computeBotInput(
  car: CarState,
  ball: BallState,
  difficulty: BotDifficulty,
  allCars: CarState[],
  time: number
): CarInput {
  if (difficulty === 'none' || car.demolishedTimer > 0) {
    return { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, boost: false, jump: false, drift: false };
  }

  const enemyGoalZ = car.team === 0 ? FIELD_HALF_L : -FIELD_HALF_L;
  const ownGoalZ = car.team === 0 ? -FIELD_HALF_L : FIELD_HALF_L;

  // Target point behind the ball along ball->enemyGoal vector
  const toGoalX = 0 - ball.pos.x;
  const toGoalZ = enemyGoalZ - ball.pos.z;
  const toGoalLen = Math.hypot(toGoalX, toGoalZ) || 1;
  const dirGoalX = toGoalX / toGoalLen;
  const dirGoalZ = toGoalZ / toGoalLen;

  // Check if car is ahead of ball (wrong side)
  const carToBallZ = ball.pos.z - car.pos.z;
  const wrongSide = car.team === 0 ? carToBallZ < -3 : carToBallZ > 3;

  let targetX = ball.pos.x - dirGoalX * 4.2;
  let targetZ = ball.pos.z - dirGoalZ * 4.2;

  // If wrong side, rotate back toward own goal post first
  if (wrongSide) {
    const sideOffset = car.pos.x >= 0 ? 11 : -11;
    targetX = clamp(ball.pos.x + sideOffset, -42, 42);
    targetZ = ball.pos.z + (car.team === 0 ? -16 : 16);
  }

  // Spread bots slightly if a teammate is closer to the ball
  const teammates = allCars.filter((c) => c.team === car.team && c.id !== car.id && c.demolishedTimer <= 0);
  const myDist = Math.hypot(ball.pos.x - car.pos.x, ball.pos.z - car.pos.z);
  const closerTeammate = teammates.some((t) => Math.hypot(ball.pos.x - t.pos.x, ball.pos.z - t.pos.z) + 5 < myDist);
  if (closerTeammate && !wrongSide) {
    // Support / midfield defense position
    targetX = clamp(ball.pos.x * 0.4, -22, 22);
    targetZ = (ball.pos.z + ownGoalZ) * 0.45;
  }

  // Skill scaling
  const reactionBoost = difficulty === 'allstar' ? 1 : difficulty === 'pro' ? 0.72 : 0.45;
  const forward = rotateVecByQuat({ x: 0, y: 0, z: 1 }, car.quat);
  const right = rotateVecByQuat({ x: 1, y: 0, z: 0 }, car.quat);

  const dx = targetX - car.pos.x;
  const dz = targetZ - car.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;

  const forwardDot = forward.x * nx + forward.z * nz;
  const rightDot = right.x * nx + right.z * nz;

  // Positive steer turns left (+Y yaw), negative turns right
  const steer = clamp(-rightDot * 2.4, -1, 1);
  const throttle = forwardDot > -0.25 ? 1 : -0.7;
  const drift = Math.abs(rightDot) > 0.65 && Math.hypot(car.vel.x, car.vel.z) > 14;

  const aligned = forwardDot > 0.84;
  const useBoost = aligned && car.boost > 8 && (dist > 14 || Math.abs(ball.pos.z - ownGoalZ) < 35) && Math.sin(time * 2 + car.pos.x) > -reactionBoost;

  // Jump/dodge strike when close to ball at low height
  const ballDist3D = Math.hypot(ball.pos.x - car.pos.x, ball.pos.y - car.pos.y, ball.pos.z - car.pos.z);
  const shouldJump =
    difficulty !== 'rookie' &&
    car.grounded &&
    aligned &&
    ballDist3D < 7.5 &&
    ball.pos.y > 2.2 &&
    ball.pos.y < 6.8 &&
    !wrongSide;

  const shouldFlip =
    difficulty === 'allstar' &&
    !car.grounded &&
    car.hasSecondJump &&
    car.flipWindow > 0.4 &&
    car.flipWindow < 1.05 &&
    ballDist3D < 5.5 &&
    aligned;

  return {
    throttle,
    steer,
    pitch: shouldFlip ? 1 : 0,
    yaw: steer,
    roll: 0,
    boost: useBoost,
    jump: shouldJump || shouldFlip,
    drift,
  };
}

export interface PhysicsStepOutput {
  ballHitEvents: { pos: Vec3; speed: number; playerId: string }[];
  boostPickups: { playerId: string; isLarge: boolean }[];
  goalScored: GoalInfo | null;
  demoEvents: { attackerName: string; victimName: string; team: TeamId; pos: Vec3 }[];
}

export function stepMatchPhysics(
  snapshot: MatchSnapshot,
  inputs: Map<string, CarInput>,
  prevJumpPressed: Map<string, boolean>,
  dtRaw: number,
  elapsedTime: number
): PhysicsStepOutput {
  const out: PhysicsStepOutput = {
    ballHitEvents: [],
    boostPickups: [],
    goalScored: null,
    demoEvents: [],
  };

  const settings: CustomMatchSettings = snapshot.settings;
  const dt = Math.min(dtRaw, 0.05) * settings.gameSpeed;

  // Handle countdown phase
  if (snapshot.phase === 'countdown') {
    snapshot.countdownTimer -= dtRaw;
    if (snapshot.countdownTimer <= 0) {
      snapshot.countdownTimer = 0;
      snapshot.phase = snapshot.overtimeElapsed > 0 ? 'overtime' : 'playing';
    }
    return out;
  }

  // Handle goal celebration pause
  if (snapshot.phase === 'goal_scored') {
    snapshot.goalPauseTimer -= dtRaw;
    // Keep ball & cars coasting in slow motion during celebration
    const slowDt = dt * 0.45;
    snapshot.ball.pos.x += snapshot.ball.vel.x * slowDt;
    snapshot.ball.pos.y += snapshot.ball.vel.y * slowDt;
    snapshot.ball.pos.z += snapshot.ball.vel.z * slowDt;
    snapshot.ball.vel.y -= GRAVITY * settings.gravityMult * slowDt;
    solveSphereArenaBoundary(
      snapshot.ball.pos,
      snapshot.ball.vel,
      snapshot.ball.radius,
      0.5 * settings.bounceMult,
      0.985,
      true
    );
    if (snapshot.goalPauseTimer <= 0) {
      snapshot.goalPauseTimer = 0;
      snapshot.lastGoal = null;
      if (snapshot.overtimeElapsed > 0) {
        // Golden goal in overtime ends the match!
        snapshot.phase = 'finished';
        snapshot.winnerTeam = snapshot.scores[0] > snapshot.scores[1] ? 0 : 1;
      } else {
        resetKickoffPositions(snapshot);
        snapshot.phase = 'countdown';
        snapshot.countdownTimer = 2.6;
      }
    }
    return out;
  }

  if (snapshot.phase === 'finished' || snapshot.phase === 'lobby') {
    return out;
  }

  // Advance match clock
  if (snapshot.phase === 'playing' && settings.durationSeconds > 0) {
    snapshot.timeRemaining = Math.max(0, snapshot.timeRemaining - dtRaw);
    if (snapshot.timeRemaining <= 0) {
      if (snapshot.scores[0] === snapshot.scores[1]) {
        snapshot.phase = 'overtime';
        resetKickoffPositions(snapshot);
        snapshot.phase = 'countdown';
        snapshot.countdownTimer = 2.6;
        snapshot.events.unshift({
          id: `ot-${Date.now()}`,
          type: 'kickoff',
          text: 'OVERTIME! NEXT GOAL WINS',
          timestamp: Date.now(),
        });
        snapshot.events = snapshot.events.slice(0, 6);
        return out;
      } else {
        snapshot.phase = 'finished';
        snapshot.winnerTeam = snapshot.scores[0] > snapshot.scores[1] ? 0 : 1;
        return out;
      }
    }
  } else if (snapshot.phase === 'overtime') {
    snapshot.overtimeElapsed += dtRaw;
  }

  // Update boost pads respawn
  for (const pad of snapshot.boostPads) {
    if (!pad.active) {
      pad.respawnTimer -= dtRaw;
      if (pad.respawnTimer <= 0) {
        pad.active = true;
        pad.respawnTimer = 0;
      }
    }
  }

  // Step each car
  for (let i = 0; i < snapshot.cars.length; i++) {
    const car = snapshot.cars[i];

    // Respawn demolished car
    if (car.demolishedTimer > 0) {
      car.demolishedTimer -= dtRaw;
      if (car.demolishedTimer <= 0) {
        car.demolishedTimer = 0;
        const side = car.pos.x >= 0 ? 1 : -1;
        const z = car.team === 0 ? -56 : 56;
        car.pos = { x: side * 34, y: CAR_HALF_H + 0.1, z };
        car.vel = { x: 0, y: 0, z: 0 };
        car.quat = quatFromAxisAngle(0, 1, 0, car.team === 0 ? 0 : Math.PI);
        car.boost = settings.boostMode === 'unlimited' ? 100 : 33;
        car.grounded = true;
      }
      continue;
    }

    const input = car.isBot
      ? computeBotInput(car, snapshot.ball, settings.botDifficulty, snapshot.cars, elapsedTime)
      : inputs.get(car.id) ?? {
          throttle: 0,
          steer: 0,
          pitch: 0,
          yaw: 0,
          roll: 0,
          boost: false,
          jump: false,
          drift: false,
        };

    const wasJump = prevJumpPressed.get(car.id) ?? false;
    const jumpPressedNow = input.jump && !wasJump;
    prevJumpPressed.set(car.id, input.jump);

    if (settings.boostMode === 'unlimited') {
      car.boost = 100;
    } else if (settings.boostMode === 'recharge') {
      car.boost = Math.min(100, car.boost + 14 * dt);
    }

    const forward = rotateVecByQuat({ x: 0, y: 0, z: 1 }, car.quat);
    const up = rotateVecByQuat({ x: 0, y: 1, z: 0 }, car.quat);
    const right = rotateVecByQuat({ x: 1, y: 0, z: 0 }, car.quat);

    const speed = Math.hypot(car.vel.x, car.vel.y, car.vel.z);
    const forwardSpeed = car.vel.x * forward.x + car.vel.y * forward.y + car.vel.z * forward.z;
    const rightSpeed = car.vel.x * right.x + car.vel.y * right.y + car.vel.z * right.z;

    car.steerAngle = input.steer * 0.45;
    car.wheelSpin += forwardSpeed * dt * 1.4;
    car.drifting = car.grounded && input.drift;

    // Jump & Dodge Flip mechanics
    if (car.flipWindow > 0) car.flipWindow = Math.max(0, car.flipWindow - dt);
    if (car.flipTimer > 0) car.flipTimer = Math.max(0, car.flipTimer - dt);

    if (jumpPressedNow) {
      if (car.grounded) {
        car.vel.x += up.x * 13.2;
        car.vel.y += up.y * 13.2;
        car.vel.z += up.z * 13.2;
        car.grounded = false;
        car.hasSecondJump = true;
        car.flipWindow = 1.25;
      } else if (car.hasSecondJump && car.flipWindow > 0) {
        car.hasSecondJump = false;
        const pInput = Math.abs(input.pitch) > 0.15 ? input.pitch : input.throttle;
        const sInput = Math.abs(input.yaw) > 0.15 ? input.yaw : input.steer;

        if (Math.abs(pInput) > 0.2 || Math.abs(sInput) > 0.2) {
          // Directional Dodge Flip!
          const dodgeDirX = forward.x * pInput - right.x * sInput;
          const dodgeDirZ = forward.z * pInput - right.z * sInput;
          const dLen = Math.hypot(dodgeDirX, dodgeDirZ) || 1;
          const nx = dodgeDirX / dLen;
          const nz = dodgeDirZ / dLen;

          car.vel.x += nx * 19.5;
          car.vel.z += nz * 19.5;
          car.vel.y = Math.max(car.vel.y * 0.35, 3.2);
          car.flipTimer = 0.42;
          car.flipAxis = { x: pInput, y: 0, z: sInput };
        } else {
          // Vertical double jump
          car.vel.y += 11.8;
        }
      }
    }

    // Boost thrust (works on ground and in air!)
    car.boosting = input.boost && car.boost > 0.5;
    if (car.boosting) {
      const boostPower = 44;
      car.vel.x += forward.x * boostPower * dt;
      car.vel.y += forward.y * boostPower * dt;
      car.vel.z += forward.z * boostPower * dt;
      if (settings.boostMode !== 'unlimited') {
        car.boost = Math.max(0, car.boost - 32 * dt);
      }
    }

    if (car.grounded) {
      // Ground throttle / braking
      const targetMax = car.boosting ? MAX_BOOST_SPEED : MAX_DRIVE_SPEED;
      if (Math.abs(input.throttle) > 0.05) {
        const accel = (forwardSpeed * input.throttle < 0) ? 75 : 44; // strong braking
        if (Math.abs(forwardSpeed) < targetMax || forwardSpeed * input.throttle < 0) {
          car.vel.x += forward.x * input.throttle * accel * dt;
          car.vel.y += forward.y * input.throttle * accel * dt;
          car.vel.z += forward.z * input.throttle * accel * dt;
        }
      } else {
        // Rolling drag
        car.vel.x *= Math.pow(0.45, dt);
        car.vel.z *= Math.pow(0.45, dt);
      }

      // Lateral tire grip (lower during powerslide!)
      const grip = input.drift ? 0.14 : 0.88;
      const lateralKill = rightSpeed * Math.min(1, grip * 10 * dt);
      car.vel.x -= right.x * lateralKill;
      car.vel.y -= right.y * lateralKill;
      car.vel.z -= right.z * lateralKill;

      // Ground steering around local up vector
      const speedFactor = clamp(Math.abs(forwardSpeed) / 14, 0, 1);
      const reverseFlip = forwardSpeed >= -0.5 ? 1 : -1;
      const turnRate = (input.drift ? 4.3 : 2.75) * speedFactor * reverseFlip;
      const yawDelta = quatFromAxisAngle(up.x, up.y, up.z, input.steer * turnRate * dt);
      car.quat = quatNormalize(quatMultiply(yawDelta, car.quat));
    } else {
      // Aerial pitch, yaw, roll
      if (car.flipTimer > 0) {
        const flipSpinSpeed = (Math.PI * 2) / 0.42;
        const localAxis = { x: car.flipAxis.x, y: 0, z: -car.flipAxis.z };
        const aLen = Math.hypot(localAxis.x, localAxis.z) || 1;
        const worldAxis = rotateVecByQuat(
          { x: localAxis.x / aLen, y: 0, z: localAxis.z / aLen },
          car.quat
        );
        const qFlip = quatFromAxisAngle(worldAxis.x, worldAxis.y, worldAxis.z, flipSpinSpeed * dt);
        car.quat = quatNormalize(quatMultiply(qFlip, car.quat));
      } else {
        const pitchRate = (Math.abs(input.pitch) > 0.05 ? input.pitch : input.throttle * 0.85) * 3.1;
        const yawRate = (Math.abs(input.yaw) > 0.05 ? input.yaw : input.steer * 0.9) * 2.7;
        const rollRate = input.roll * 3.6;
        const qPitch = quatFromAxisAngle(right.x, right.y, right.z, pitchRate * dt);
        const qYaw = quatFromAxisAngle(up.x, up.y, up.z, yawRate * dt);
        const qRoll = quatFromAxisAngle(forward.x, forward.y, forward.z, rollRate * dt);
        car.quat = quatNormalize(quatMultiply(qYaw, quatMultiply(qPitch, quatMultiply(qRoll, car.quat))));
      }
    }

    // Gravity
    car.vel.y -= GRAVITY * settings.gravityMult * dt;

    // Speed cap
    const maxCap = car.boosting ? MAX_BOOST_SPEED : MAX_BOOST_SPEED * 0.96;
    const newSpeed = Math.hypot(car.vel.x, car.vel.y, car.vel.z);
    if (newSpeed > maxCap) {
      const s = maxCap / newSpeed;
      car.vel.x *= s;
      car.vel.y *= s;
      car.vel.z *= s;
    }
    car.supersonic = newSpeed >= SUPERSONIC_SPEED;

    // Integrate position
    car.pos.x += car.vel.x * dt;
    car.pos.y += car.vel.y * dt;
    car.pos.z += car.vel.z * dt;

    // Arena collision & wall-driving orientation alignment
    const wallRes = solveSphereArenaBoundary(car.pos, car.vel, CAR_HALF_H + 0.1, 0.25, 0.995, false);
    if (wallRes.hitWall) {
      const n = wallRes.normal;
      // Floor or angled wall surface (< 75 deg from up, or fast wall ride)
      const canStick = n.y > 0.35 || newSpeed > 18;
      if (canStick && car.vel.y <= 3.5) {
        car.grounded = true;
        car.hasSecondJump = true;
        car.flipWindow = 0;
        // Smoothly align car up vector with surface normal
        const currentUp = rotateVecByQuat({ x: 0, y: 1, z: 0 }, car.quat);
        const alignQ = quatFromUnitVectors(currentUp, n);
        const targetQ = quatNormalize(quatMultiply(alignQ, car.quat));
        car.quat = quatSlerp(car.quat, targetQ, Math.min(1, 14 * dt));
      }
    } else {
      // Check if slightly above floor
      if (car.pos.y > CAR_HALF_H + 0.35 && car.grounded) {
        car.grounded = false;
      }
    }

    // Check boost pad pickups
    for (const pad of snapshot.boostPads) {
      if (!pad.active) continue;
      if (car.boost >= 99.5) continue;
      const distSq = (car.pos.x - pad.x) ** 2 + (car.pos.y - pad.y) ** 2 + (car.pos.z - pad.z) ** 2;
      const pickupRad = pad.isLarge ? 3.2 : 2.3;
      if (distSq < pickupRad * pickupRad) {
        pad.active = false;
        pad.respawnTimer = pad.isLarge ? 10 : 4;
        car.boost = Math.min(100, car.boost + (pad.isLarge ? 100 : 12));
        out.boostPickups.push({ playerId: car.id, isLarge: pad.isLarge });
      }
    }

    // Car-vs-Car collision & Supersonic Demolition
    for (let j = i + 1; j < snapshot.cars.length; j++) {
      const other = snapshot.cars[j];
      if (other.demolishedTimer > 0) continue;
      const dx = other.pos.x - car.pos.x;
      const dy = other.pos.y - car.pos.y;
      const dz = other.pos.z - car.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      const minDist = 2.6;
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;

        // Check demolition (different teams, attacker supersonic, strong impact)
        if (car.team !== other.team) {
          const carToward = (car.vel.x * nx + car.vel.y * ny + car.vel.z * nz);
          const otherToward = -(other.vel.x * nx + other.vel.y * ny + other.vel.z * nz);
          if (car.supersonic && carToward > 36) {
            other.demolishedTimer = 3.0;
            car.demos += 1;
            car.score += 25;
            out.demoEvents.push({ attackerName: car.name, victimName: other.name, team: car.team, pos: { ...other.pos } });
            snapshot.events.unshift({
              id: `demo-${Date.now()}-${other.id}`,
              type: 'demo',
              text: `${car.name} DEMOLISHED ${other.name}!`,
              team: car.team,
              timestamp: Date.now(),
            });
            snapshot.events = snapshot.events.slice(0, 6);
            continue;
          } else if (other.supersonic && otherToward > 36) {
            car.demolishedTimer = 3.0;
            other.demos += 1;
            other.score += 25;
            out.demoEvents.push({ attackerName: other.name, victimName: car.name, team: other.team, pos: { ...car.pos } });
            snapshot.events.unshift({
              id: `demo-${Date.now()}-${car.id}`,
              type: 'demo',
              text: `${other.name} DEMOLISHED ${car.name}!`,
              team: other.team,
              timestamp: Date.now(),
            });
            snapshot.events = snapshot.events.slice(0, 6);
            continue;
          }
        }

        // Standard elastic car-to-car bump
        const overlap = minDist - dist;
        car.pos.x -= nx * overlap * 0.5;
        car.pos.y -= ny * overlap * 0.5;
        car.pos.z -= nz * overlap * 0.5;
        other.pos.x += nx * overlap * 0.5;
        other.pos.y += ny * overlap * 0.5;
        other.pos.z += nz * overlap * 0.5;

        const rvx = other.vel.x - car.vel.x;
        const rvy = other.vel.y - car.vel.y;
        const rvz = other.vel.z - car.vel.z;
        const velAlong = rvx * nx + rvy * ny + rvz * nz;
        if (velAlong < 0) {
          const jImpulse = -0.8 * velAlong;
          car.vel.x -= jImpulse * nx;
          car.vel.y -= jImpulse * ny;
          car.vel.z -= jImpulse * nz;
          other.vel.x += jImpulse * nx;
          other.vel.y += jImpulse * ny;
          other.vel.z += jImpulse * nz;
        }
      }
    }
  }

  // Ball physics step
  const ball = snapshot.ball;
  ball.vel.y -= GRAVITY * 0.72 * settings.gravityMult * dt;
  // Subtle air drag
  ball.vel.x *= Math.pow(0.96, dt);
  ball.vel.y *= Math.pow(0.985, dt);
  ball.vel.z *= Math.pow(0.96, dt);

  // Cap ball max speed
  const ballSpeed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
  if (ballSpeed > 82) {
    const s = 82 / ballSpeed;
    ball.vel.x *= s;
    ball.vel.y *= s;
    ball.vel.z *= s;
  }

  ball.pos.x += ball.vel.x * dt;
  ball.pos.y += ball.vel.y * dt;
  ball.pos.z += ball.vel.z * dt;

  // Ball visual spin quaternion
  const rollAxis = { x: ball.vel.z, y: 0, z: -ball.vel.x };
  const rollSpeed = Math.hypot(ball.vel.x, ball.vel.z) / ball.radius;
  if (rollSpeed > 0.05) {
    const axLen = Math.hypot(rollAxis.x, rollAxis.z) || 1;
    const qSpin = quatFromAxisAngle(rollAxis.x / axLen, 0, rollAxis.z / axLen, rollSpeed * dt);
    ball.quat = quatNormalize(quatMultiply(qSpin, ball.quat));
  }

  // Ball vs Arena Walls
  solveSphereArenaBoundary(ball.pos, ball.vel, ball.radius, 0.65 * settings.bounceMult, 0.992, true);

  // Car OBB vs Ball Sphere collisions
  for (const car of snapshot.cars) {
    if (car.demolishedTimer > 0) continue;

    // Transform ball center into car's local space
    const relWorld = {
      x: ball.pos.x - car.pos.x,
      y: ball.pos.y - car.pos.y,
      z: ball.pos.z - car.pos.z,
    };
    const relLocal = rotateVecByQuatInv(relWorld, car.quat);

    // Closest point on car OBB
    const cx = clamp(relLocal.x, -CAR_HALF_W, CAR_HALF_W);
    const cy = clamp(relLocal.y, -CAR_HALF_H, CAR_HALF_H);
    const cz = clamp(relLocal.z, -CAR_HALF_L, CAR_HALF_L);

    const dx = relLocal.x - cx;
    const dy = relLocal.y - cy;
    const dz = relLocal.z - cz;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq < ball.radius * ball.radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const localNormal =
        distSq > 0.0001
          ? { x: dx / dist, y: dy / dist, z: dz / dist }
          : { x: 0, y: 1, z: 0 };

      const worldNormal = rotateVecByQuat(localNormal, car.quat);
      const penetration = ball.radius - dist;

      // Push ball out cleanly
      ball.pos.x += worldNormal.x * penetration;
      ball.pos.y += worldNormal.y * penetration;
      ball.pos.z += worldNormal.z * penetration;

      // Rocket League style directional power hit
      const prevBallVelZ = ball.vel.z;
      const relVx = ball.vel.x - car.vel.x;
      const relVy = ball.vel.y - car.vel.y;
      const relVz = ball.vel.z - car.vel.z;
      const relAlongNormal = relVx * worldNormal.x + relVy * worldNormal.y + relVz * worldNormal.z;

      if (relAlongNormal < 0) {
        // On ground hits against a low ball, dampen vertical normal so shots drive toward goal height instead of skying over the crossbar
        const isGroundShot = car.grounded && ball.pos.y < ball.radius * 1.6 && worldNormal.y < 0.78;
        const hitNx = worldNormal.x;
        const hitNy = isGroundShot ? worldNormal.y * 0.28 : worldNormal.y;
        const hitNz = worldNormal.z;
        const hitNLen = Math.hypot(hitNx, hitNy, hitNz) || 1;
        const impNx = hitNx / hitNLen;
        const impNy = hitNy / hitNLen;
        const impNz = hitNz / hitNLen;

        const restitution = 0.68 * settings.bounceMult;
        const j = -(1 + restitution) * relAlongNormal;
        ball.vel.x += j * impNx;
        ball.vel.y += j * impNy;
        ball.vel.z += j * impNz;
      }

      // Add car momentum + controlled upward pop for aerials & ground shots
      const carForward = rotateVecByQuat({ x: 0, y: 0, z: 1 }, car.quat);
      const carSpd = Math.hypot(car.vel.x, car.vel.y, car.vel.z);
      const impactScale = clamp(-relAlongNormal / 14, 0.2, 1.0);
      const hitPower = ((car.flipTimer > 0 ? 16 : 7.5) + carSpd * 0.42) * impactScale;
      ball.vel.x += worldNormal.x * hitPower * 0.48 + carForward.x * (carSpd * 0.24 * impactScale);
      const rawPopY = worldNormal.y * hitPower * 0.22 + (car.flipTimer > 0 ? 2.4 : 1.2) * impactScale;
      ball.vel.y += car.grounded ? Math.min(3.5, rawPopY) : rawPopY;
      ball.vel.z += worldNormal.z * hitPower * 0.48 + carForward.z * (carSpd * 0.24 * impactScale);

      // Track touches for Goal / Assist / Save / Shot
      if (ball.lastTouchPlayerId !== car.id) {
        ball.prevTouchPlayerId = ball.lastTouchPlayerId;
        ball.prevTouchTeam = ball.lastTouchTeam;
      }
      ball.lastTouchPlayerId = car.id;
      ball.lastTouchPlayerName = car.name;
      ball.lastTouchTeam = car.team;

      const hitKph = Math.round(Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z) * 2.1);
      ball.hitSpeedKph = hitKph;

      // Detect Save (only when clearing ball away from own goal, never on an own-goal touch)
      const ownGoalZ = car.team === 0 ? -FIELD_HALF_L : FIELD_HALF_L;
      const wasHeadingIntoOwnGoal = car.team === 0 ? prevBallVelZ < -6 : prevBallVelZ > 6;
      const clearingOwnGoal = car.team === 0 ? ball.vel.z > 2 : ball.vel.z < -2;
      if (
        wasHeadingIntoOwnGoal &&
        clearingOwnGoal &&
        Math.abs(ball.pos.z - ownGoalZ) < 16 &&
        Math.abs(ball.pos.x) < 14
      ) {
        car.saves += 1;
        car.score += 50;
        snapshot.events.unshift({
          id: `save-${Date.now()}-${car.id}`,
          type: 'save',
          text: `${car.name} SAVE!`,
          team: car.team,
          playerId: car.id,
          playerName: car.name,
          speedKph: hitKph,
          timestamp: Date.now(),
        });
        snapshot.events = snapshot.events.slice(0, 6);
      } else if (hitKph > 55) {
        const enemyGoalZ = car.team === 0 ? FIELD_HALF_L : -FIELD_HALF_L;
        const towardEnemy = car.team === 0 ? ball.vel.z > 12 : ball.vel.z < -12;
        if (towardEnemy && Math.abs(ball.pos.z - enemyGoalZ) < 55) {
          car.shots += 1;
          car.score += 10;
        }
      }

      car.score += 2;
      out.ballHitEvents.push({ pos: { ...ball.pos }, speed: hitKph, playerId: car.id });
    }
  }

  // Goal Detection (ball crosses goal line inside either goal mouth, including own goals)
  const inGoalX = Math.abs(ball.pos.x) < GOAL_HALF_W;
  const inGoalY = ball.pos.y < GOAL_HEIGHT;
  if (inGoalX && inGoalY) {
    let scoringTeam: TeamId | null = null;
    if (ball.pos.z > FIELD_HALF_L + ball.radius * 0.4) {
      scoringTeam = 0; // Ball entered Orange goal (+Z) -> Blue scores!
    } else if (ball.pos.z < -FIELD_HALF_L - ball.radius * 0.4) {
      scoringTeam = 1; // Ball entered Blue goal (-Z) -> Orange scores!
    }

    if (scoringTeam !== null) {
      snapshot.scores[scoringTeam] += 1;
      snapshot.phase = 'goal_scored';
      snapshot.goalPauseTimer = 3.2;

      const lastTouchCar = ball.lastTouchPlayerId
        ? snapshot.cars.find((c) => c.id === ball.lastTouchPlayerId)
        : undefined;
      const isOwnGoal = Boolean(lastTouchCar && lastTouchCar.team !== scoringTeam);

      // Credit scoring team's last touch (or prev touch if own-goal deflection)
      let scorer =
        lastTouchCar && lastTouchCar.team === scoringTeam
          ? lastTouchCar
          : ball.prevTouchPlayerId && ball.prevTouchTeam === scoringTeam
            ? snapshot.cars.find((c) => c.id === ball.prevTouchPlayerId && c.team === scoringTeam)
            : undefined;

      if (scorer) {
        scorer.goals += 1;
        scorer.score += 100;
      }

      let assisterName: string | null = null;
      if (
        !isOwnGoal &&
        ball.prevTouchPlayerId &&
        ball.prevTouchPlayerId !== scorer?.id &&
        ball.prevTouchTeam === scoringTeam
      ) {
        const assister = snapshot.cars.find((c) => c.id === ball.prevTouchPlayerId);
        if (assister) {
          assister.assists += 1;
          assister.score += 50;
          assisterName = assister.name;
        }
      }

      const speedKph = Math.max(24, Math.round(Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z) * 2.15));
      const fallbackTeamName = scoringTeam === 0 ? 'BLUE TEAM' : 'ORANGE TEAM';
      const ownGoalBy = isOwnGoal ? lastTouchCar?.name ?? ball.lastTouchPlayerName : null;
      const explosionSource = scorer ?? lastTouchCar;
      const goalInfo: GoalInfo = {
        scoringTeam,
        scorerName: scorer?.name ?? fallbackTeamName,
        scorerId: scorer?.id ?? '',
        assisterName,
        isOwnGoal,
        ownGoalBy,
        speedKph,
        explosion: explosionSource?.loadout.goalExplosion ?? 'shockwave',
        pos: { ...ball.pos },
      };
      snapshot.lastGoal = goalInfo;
      out.goalScored = goalInfo;

      const eventText =
        isOwnGoal && ownGoalBy && !scorer
          ? `${ownGoalBy} OWN GOAL! (${scoringTeam === 0 ? 'Blue' : 'Orange'} +1)`
          : isOwnGoal && ownGoalBy && scorer
            ? `${scorer.name} SCORED! (OG: ${ownGoalBy})`
            : `${goalInfo.scorerName} SCORED! (${speedKph} KPH)`;

      snapshot.events.unshift({
        id: `goal-${Date.now()}`,
        type: 'goal',
        text: eventText,
        team: scoringTeam,
        timestamp: Date.now(),
      });
      snapshot.events = snapshot.events.slice(0, 6);
    }
  }

  return out;
}
