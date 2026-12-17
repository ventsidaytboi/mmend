export type CarBodyId = 'octane' | 'dominus' | 'fennec' | 'breakout';
export type DecalId =
  | 'clean'
  | 'stripes'
  | 'flames'
  | 'hex'
  | 'carbon'
  | 'chevron'
  | 'lightning'
  | 'camo'
  | 'cyber_grid'
  | 'tiger'
  | 'sunburst'
  | 'halftone';
export type PaintFinishId = 'gloss' | 'matte' | 'anodized' | 'pearlescent' | 'brushed';
export type LiveryFinishId = 'vinyl' | 'chrome' | 'iridescent' | 'emissive' | 'satin';
export type WheelId = 'tunica' | 'reactor' | 'cristiano' | 'turbine';
export type BoostId = 'ion' | 'flame' | 'plasma' | 'emerald' | 'void';
export type TopperId = 'none' | 'crown' | 'halo' | 'propeller' | 'shark';
export type TrailId = 'classic' | 'supersonic' | 'lightning';
export type GoalExplosionId = 'shockwave' | 'supernova' | 'vortex' | 'shatter';

export type ArenaId = 'dfh_stadium' | 'neo_tokyo' | 'wasteland' | 'champions_field';
export type PlaylistId = '1v1' | '2v2' | '3v3';
export type MatchMode = 'casual' | 'ranked' | 'custom' | 'freeplay';
export type BotDifficulty = 'none' | 'rookie' | 'pro' | 'allstar';
export type TeamId = 0 | 1; // 0 = Blue, 1 = Orange

export interface VehicleLoadout {
  body: CarBodyId;
  decal: DecalId;
  blueDecal?: DecalId;
  orangeDecal?: DecalId;
  paintFinish: PaintFinishId;
  liveryFinish?: LiveryFinishId;
  liveryScale?: number;
  liveryAngle?: number;
  liveryMetallic?: number;
  bluePrimary: string;
  blueAccent: string;
  orangePrimary: string;
  orangeAccent: string;
  wheels: WheelId;
  boost: BoostId;
  topper: TopperId;
  trail: TrailId;
  goalExplosion: GoalExplosionId;
}

export const DEFAULT_LOADOUT: VehicleLoadout = {
  body: 'octane',
  decal: 'stripes',
  blueDecal: 'stripes',
  orangeDecal: 'flames',
  paintFinish: 'gloss',
  liveryFinish: 'vinyl',
  liveryScale: 1.0,
  liveryAngle: 0,
  liveryMetallic: 0.35,
  bluePrimary: '#1d4ed8',
  blueAccent: '#38bdf8',
  orangePrimary: '#ea580c',
  orangeAccent: '#fbbf24',
  wheels: 'reactor',
  boost: 'ion',
  topper: 'none',
  trail: 'supersonic',
  goalExplosion: 'shockwave',
};

export interface PlayerProfile {
  ownerId: string;
  displayName: string;
  mmr1v1: number;
  mmr2v2: number;
  mmr3v3: number;
  wins: number;
  matches: number;
  goals: number;
  saves: number;
  shots: number;
  mvps: number;
  xp: number;
  loadout: VehicleLoadout;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  ownerId: string;
  displayName: string;
  mmr1v1: number;
  mmr2v2: number;
  mmr3v3: number;
  peakMmr: number;
  wins: number;
  goals: number;
  carBody: CarBodyId;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomMatchSettings {
  arena: ArenaId;
  teamSize: 1 | 2 | 3;
  durationSeconds: number; // 180, 300, 600, 0 (unlimited)
  gameSpeed: number; // 0.7, 1.0, 1.35
  gravityMult: number; // 0.6, 1.0, 1.4
  bounceMult: number; // 0.7, 1.0, 1.45
  ballScale: number; // 0.75, 1.0, 1.5
  boostMode: 'standard' | 'unlimited' | 'recharge';
  botDifficulty: BotDifficulty;
  isPublicLobby: boolean;
}

export const DEFAULT_CUSTOM_SETTINGS: CustomMatchSettings = {
  arena: 'dfh_stadium',
  teamSize: 2,
  durationSeconds: 300,
  gameSpeed: 1.0,
  gravityMult: 1.0,
  bounceMult: 1.0,
  ballScale: 1.0,
  boostMode: 'standard',
  botDifficulty: 'pro',
  isPublicLobby: true,
};

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface CarInput {
  throttle: number; // -1 to 1
  steer: number; // -1 to 1
  pitch: number; // -1 to 1
  yaw: number; // -1 to 1
  roll: number; // -1 to 1
  boost: boolean;
  jump: boolean;
  drift: boolean;
  seq?: number;
}

export interface CarState {
  id: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  loadout: VehicleLoadout;
  pos: Vec3;
  vel: Vec3;
  quat: Quat;
  angVel: Vec3;
  boost: number; // 0-100
  grounded: boolean;
  supersonic: boolean;
  hasSecondJump: boolean;
  flipWindow: number;
  flipTimer: number;
  flipAxis: Vec3;
  demolishedTimer: number;
  steerAngle: number;
  wheelSpin: number;
  boosting: boolean;
  drifting: boolean;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demos: number;
  mmr: number;
}

export interface BallState {
  pos: Vec3;
  vel: Vec3;
  angVel: Vec3;
  quat: Quat;
  radius: number;
  lastTouchTeam: TeamId | null;
  lastTouchPlayerId: string | null;
  lastTouchPlayerName: string | null;
  prevTouchPlayerId: string | null;
  prevTouchTeam: TeamId | null;
  hitSpeedKph: number;
}

export interface BoostPadState {
  id: number;
  x: number;
  y: number;
  z: number;
  isLarge: boolean;
  active: boolean;
  respawnTimer: number;
}

export type MatchPhase = 'lobby' | 'countdown' | 'playing' | 'goal_scored' | 'overtime' | 'finished';

export interface MatchEvent {
  id: string;
  type: 'goal' | 'save' | 'shot' | 'demo' | 'assist' | 'kickoff';
  text: string;
  team?: TeamId;
  playerId?: string;
  playerName?: string;
  speedKph?: number;
  timestamp: number;
}

export interface GoalInfo {
  scoringTeam: TeamId;
  scorerName: string;
  scorerId: string;
  assisterName: string | null;
  isOwnGoal?: boolean;
  ownGoalBy?: string | null;
  speedKph: number;
  explosion: GoalExplosionId;
  pos: Vec3;
}

export interface MatchSnapshot {
  roomId: string;
  roomCode: string;
  mode: MatchMode;
  playlist: PlaylistId;
  settings: CustomMatchSettings;
  phase: MatchPhase;
  timeRemaining: number;
  overtimeElapsed: number;
  countdownTimer: number;
  goalPauseTimer: number;
  scores: [number, number];
  ball: BallState;
  cars: CarState[];
  boostPads: BoostPadState[];
  lastGoal: GoalInfo | null;
  events: MatchEvent[];
  winnerTeam: TeamId | null;
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  isHost: boolean;
  mmr: number;
  loadout: VehicleLoadout;
}

export interface LobbySnapshot {
  roomId: string;
  roomCode: string;
  mode: MatchMode;
  playlist: PlaylistId;
  settings: CustomMatchSettings;
  players: LobbyPlayerInfo[];
  hostId: string;
}

export interface PublicRoomSummary {
  roomId: string;
  roomCode: string;
  hostName: string;
  arena: ArenaId;
  teamSize: 1 | 2 | 3;
  playerCount: number;
  maxPlayers: number;
  phase: MatchPhase;
}

export interface ArenaMetadata {
  id: ArenaId;
  name: string;
  subtitle: string;
  skyColor: string;
  fogColor: string;
  turfPrimary: string;
  turfSecondary: string;
  trimBlue: string;
  trimOrange: string;
  accentColor: string;
}

export const ARENAS: Record<ArenaId, ArenaMetadata> = {
  dfh_stadium: {
    id: 'dfh_stadium',
    name: 'DFH Stadium',
    subtitle: 'Championship Floodlit Turf',
    skyColor: '#0c162b',
    fogColor: '#0e1a33',
    turfPrimary: '#1a4d2e',
    turfSecondary: '#154026',
    trimBlue: '#2563eb',
    trimOrange: '#f97316',
    accentColor: '#38bdf8',
  },
  neo_tokyo: {
    id: 'neo_tokyo',
    name: 'Neo Tokyo',
    subtitle: 'Midnight Cyber Circuit',
    skyColor: '#070919',
    fogColor: '#0b1026',
    turfPrimary: '#111827',
    turfSecondary: '#0f172a',
    trimBlue: '#06b6d4',
    trimOrange: '#fb7185',
    accentColor: '#22d3ee',
  },
  wasteland: {
    id: 'wasteland',
    name: 'Badlands',
    subtitle: 'Sun-Baked Canyon Arena',
    skyColor: '#2a1810',
    fogColor: '#3b2114',
    turfPrimary: '#6e472b',
    turfSecondary: '#5e3c24',
    trimBlue: '#0284c7',
    trimOrange: '#ea580c',
    accentColor: '#f59e0b',
  },
  champions_field: {
    id: 'champions_field',
    name: 'Champions Field',
    subtitle: 'Grand Finals Golden Dome',
    skyColor: '#090d16',
    fogColor: '#111827',
    turfPrimary: '#163b32',
    turfSecondary: '#123129',
    trimBlue: '#3b82f6',
    trimOrange: '#f59e0b',
    accentColor: '#fbbf24',
  },
};

export const CAR_BODIES: { id: CarBodyId; name: string; hitbox: string; tagline: string }[] = [
  { id: 'octane', name: 'Octane', hitbox: 'Balanced', tagline: 'Agile rally chassis with iconic rear wing' },
  { id: 'dominus', name: 'Dominus', hitbox: 'Flat Power', tagline: 'Wide muscle supercar built for flicks' },
  { id: 'fennec', name: 'Fennec', hitbox: 'Balanced', tagline: 'Compact box-frame street racer' },
  { id: 'breakout', name: 'Breakout', hitbox: 'Low Wedge', tagline: 'Sleek aerodynamic interceptor' },
];

export const DECALS: { id: DecalId; name: string; category: string }[] = [
  { id: 'clean', name: 'Clean Coat', category: 'Minimal' },
  { id: 'stripes', name: 'Twin Stripes', category: 'Classic' },
  { id: 'flames', name: 'Turbo Flames', category: 'Hot Rod' },
  { id: 'chevron', name: 'Aero Chevron', category: 'Esports' },
  { id: 'hex', name: 'Hex Matrix', category: 'Tech' },
  { id: 'carbon', name: 'Carbon Spec', category: 'Track' },
  { id: 'lightning', name: 'Volt Surge', category: 'Energy' },
  { id: 'camo', name: 'Stealth Camo', category: 'Tactical' },
  { id: 'cyber_grid', name: 'Neon Circuit', category: 'Animated' },
  { id: 'tiger', name: 'Apex Tiger', category: 'Predator' },
  { id: 'sunburst', name: 'Solar Flare', category: 'Radial' },
  { id: 'halftone', name: 'Vector Fade', category: 'Gradient' },
];

export const PAINT_FINISHES: { id: PaintFinishId; name: string }[] = [
  { id: 'gloss', name: 'Metallic Gloss' },
  { id: 'matte', name: 'Stealth Matte' },
  { id: 'anodized', name: 'Anodized Pearl' },
  { id: 'pearlescent', name: 'Chroma Pearl' },
  { id: 'brushed', name: 'Brushed Alloy' },
];

export const LIVERY_FINISHES: { id: LiveryFinishId; name: string; desc: string }[] = [
  { id: 'vinyl', name: 'Satin Vinyl', desc: 'Crisp factory racing wrap' },
  { id: 'chrome', name: 'Chrome Foil', desc: 'Mirror metallic decal inlay' },
  { id: 'iridescent', name: 'Iridescent', desc: 'Angle-shifting prism sheen' },
  { id: 'emissive', name: 'Neon Glow', desc: 'Self-lit pulsing synth vinyl' },
  { id: 'satin', name: 'Stealth Matte', desc: 'Low-sheen tactical vinyl' },
];

export const WHEELS: { id: WheelId; name: string; color: string }[] = [
  { id: 'tunica', name: 'Tunica Alloy', color: '#cbd5e1' },
  { id: 'reactor', name: 'Reactor Core', color: '#38bdf8' },
  { id: 'cristiano', name: 'Cristiano', color: '#334155' },
  { id: 'turbine', name: 'Apex Turbine', color: '#f59e0b' },
];

export const BOOSTS: { id: BoostId; name: string; primary: string; secondary: string }[] = [
  { id: 'ion', name: 'Ion Pulse', primary: '#38bdf8', secondary: '#e0f2fe' },
  { id: 'flame', name: 'Nitro Flame', primary: '#f97316', secondary: '#fef08a' },
  { id: 'plasma', name: 'Solar Plasma', primary: '#fbbf24', secondary: '#ffffff' },
  { id: 'emerald', name: 'Emerald Surge', primary: '#10b981', secondary: '#a7f3d0' },
  { id: 'void', name: 'Void Matter', primary: '#8b5cf6', secondary: '#ddd6fe' },
];

export const TOPPERS: { id: TopperId; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'crown', name: 'Royal Crown' },
  { id: 'halo', name: 'Solar Halo' },
  { id: 'propeller', name: 'Aero Rotor' },
  { id: 'shark', name: 'Apex Fin' },
];

export const GOAL_EXPLOSIONS: { id: GoalExplosionId; name: string; color: string }[] = [
  { id: 'shockwave', name: 'Shockwave', color: '#38bdf8' },
  { id: 'supernova', name: 'Supernova', color: '#f97316' },
  { id: 'vortex', name: 'Gravity Vortex', color: '#a855f7' },
  { id: 'shatter', name: 'Gold Shatter', color: '#fbbf24' },
];

export const COLOR_SWATCHES_BLUE = [
  '#1d4ed8', '#0284c7', '#0d9488', '#4338ca', '#2563eb', '#06b6d4', '#10b981', '#3b82f6',
];

export const COLOR_SWATCHES_ORANGE = [
  '#ea580c', '#dc2626', '#d97706', '#db2777', '#f97316', '#e11d48', '#eab308', '#c2410c',
];

export const COLOR_SWATCHES_ACCENT = [
  '#ffffff', '#38bdf8', '#fbbf24', '#f97316', '#10b981', '#f43f5e', '#a855f7', '#0f172a',
];

export interface QuickChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  team: TeamId;
  text: string;
  timestamp: number;
}

export interface QuickChatGroup {
  key: 1 | 2 | 3 | 4;
  label: string;
  phrases: readonly [string, string, string, string];
}

export const QUICK_CHAT_GROUPS: readonly QuickChatGroup[] = [
  {
    key: 1,
    label: 'Information',
    phrases: ['I got it!', 'Need boost!', 'Take the shot!', 'Defending...'],
  },
  {
    key: 2,
    label: 'Compliments',
    phrases: ['Nice shot!', 'Great pass!', 'What a save!', 'Thanks!'],
  },
  {
    key: 3,
    label: 'Reactions',
    phrases: ['Calculated.', 'Close one!', 'OMG!', 'No problem.'],
  },
  {
    key: 4,
    label: 'Apologies & GG',
    phrases: ['My bad...', 'Sorry!', 'gg', 'Well played.'],
  },
];

export const ALL_QUICK_CHAT_PHRASES: readonly string[] = QUICK_CHAT_GROUPS.flatMap((g) => [...g.phrases]);

export type HighlightKind = 'goal' | 'own_goal' | 'save';
export type ReplayCameraMode = 'director' | 'ball' | 'goal' | 'orbit';

export interface ReplayCarMeta {
  id: string;
  name: string;
  team: TeamId;
  loadout: VehicleLoadout;
}

export interface ReplayCarFrame {
  id: string;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  steer: number;
  spin: number;
  boost: boolean;
  supersonic: boolean;
  demo: boolean;
}

export interface ReplayFrame {
  t: number;
  bx: number;
  by: number;
  bz: number;
  bqx: number;
  bqy: number;
  bqz: number;
  bqw: number;
  bTeam: number;
  cars: ReplayCarFrame[];
}

export interface HighlightClip {
  id: string;
  ownerId: string;
  matchId: string;
  kind: HighlightKind;
  title: string;
  playerName: string;
  playerId: string;
  team: TeamId;
  assisterName: string | null;
  arena: ArenaId;
  mode: MatchMode;
  playlist: PlaylistId;
  ballScale: number;
  speedKph: number;
  scoreBlue: number;
  scoreOrange: number;
  explosion: GoalExplosionId;
  peakTime: number;
  duration: number;
  carsMeta: ReplayCarMeta[];
  frames: ReplayFrame[];
  recordedAt: number;
  createdAt?: unknown;
}

