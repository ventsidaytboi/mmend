import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createBoostPads,
  createCarState,
  createInitialBall,
  resetKickoffPositions,
  stepMatchPhysics,
} from './src/game/physics.ts';
import type {
  ArenaId,
  CarInput,
  CarState,
  CustomMatchSettings,
  LobbyPlayerInfo,
  LobbySnapshot,
  MatchMode,
  MatchSnapshot,
  PlaylistId,
  PublicRoomSummary,
  QuickChatMessage,
  TeamId,
  VehicleLoadout,
} from './src/game/types.ts';
import {
  ALL_QUICK_CHAT_PHRASES,
  DEFAULT_CUSTOM_SETTINGS,
  DEFAULT_LOADOUT,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_NAMES = [
  'Rex', 'Maverick', 'Viper', 'Jester', 'Iceman', 'Sundown', 'Wolfman',
  'Merlin', 'Cobra', 'Goose', 'Slider', 'Hollywood', 'Stinger', 'Chipper',
];

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

interface ClientConn {
  id: string;
  ws: WebSocket;
  name: string;
  mmr: number;
  loadout: VehicleLoadout;
  roomId: string | null;
  queueKey: string | null;
}

interface ServerRoom {
  id: string;
  code: string;
  mode: MatchMode;
  playlist: PlaylistId;
  hostId: string;
  settings: CustomMatchSettings;
  lobbyPlayers: LobbyPlayerInfo[];
  snapshot: MatchSnapshot;
  inputs: Map<string, CarInput>;
  prevJumps: Map<string, boolean>;
  clients: Set<string>;
  lastTickAt: number;
  lastBroadcastAt: number;
  createdAt: number;
}

interface QueueTicket {
  clientId: string;
  playlist: PlaylistId;
  mode: 'casual' | 'ranked';
  preferredArena: ArenaId;
  joinedAt: number;
}

const clients = new Map<string, ClientConn>();
const rooms = new Map<string, ServerRoom>();
const queueTickets = new Map<string, QueueTicket>();

function sendToClient(clientId: string, payload: unknown): void {
  const client = clients.get(clientId);
  if (!client || client.ws.readyState !== WebSocket.OPEN) return;
  client.ws.send(JSON.stringify(payload));
}

function broadcastRoom(room: ServerRoom, payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const cid of room.clients) {
    const c = clients.get(cid);
    if (c && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
    }
  }
}

function getLobbySnapshot(room: ServerRoom): LobbySnapshot {
  return {
    roomId: room.id,
    roomCode: room.code,
    mode: room.mode,
    playlist: room.playlist,
    settings: room.settings,
    players: room.lobbyPlayers,
    hostId: room.hostId,
  };
}

function getPublicRoomSummaries(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (room.mode !== 'custom' || !room.settings.isPublicLobby) continue;
    if (room.snapshot.phase === 'finished') continue;
    const host = room.lobbyPlayers.find((p) => p.id === room.hostId);
    const humanCount = room.clients.size;
    if (humanCount === 0) continue;
    list.push({
      roomId: room.id,
      roomCode: room.code,
      hostName: host?.name ?? 'Host',
      arena: room.settings.arena,
      teamSize: room.settings.teamSize,
      playerCount: humanCount,
      maxPlayers: room.settings.teamSize * 2,
      phase: room.snapshot.phase,
    });
  }
  return list;
}

function populateBotsForMatch(room: ServerRoom): void {
  const teamSize = room.settings.teamSize;
  const cars: CarState[] = [];

  const blueHumans = room.lobbyPlayers.filter((p) => p.team === 0);
  const orangeHumans = room.lobbyPlayers.filter((p) => p.team === 1);

  blueHumans.forEach((p, idx) => {
    cars.push(createCarState(p.id, p.name, 0, idx, false, p.loadout, p.mmr));
  });
  orangeHumans.forEach((p, idx) => {
    cars.push(createCarState(p.id, p.name, 1, idx, false, p.loadout, p.mmr));
  });

  if (room.settings.botDifficulty !== 'none') {
    let botCounter = 0;
    for (let i = blueHumans.length; i < teamSize; i++) {
      const botName = BOT_NAMES[botCounter++ % BOT_NAMES.length];
      cars.push(
        createCarState(
          `bot-0-${i}`,
          `${botName} [AI]`,
          0,
          i,
          true,
          { ...DEFAULT_LOADOUT, body: (['octane', 'dominus', 'fennec', 'breakout'] as const)[i % 4] },
          600
        )
      );
    }
    for (let i = orangeHumans.length; i < teamSize; i++) {
      const botName = BOT_NAMES[botCounter++ % BOT_NAMES.length];
      cars.push(
        createCarState(
          `bot-1-${i}`,
          `${botName} [AI]`,
          1,
          i,
          true,
          { ...DEFAULT_LOADOUT, body: (['dominus', 'octane', 'breakout', 'fennec'] as const)[i % 4] },
          600
        )
      );
    }
  }

  room.snapshot.cars = cars;
  room.snapshot.scores = [0, 0];
  room.snapshot.timeRemaining = room.settings.durationSeconds;
  room.snapshot.overtimeElapsed = 0;
  room.snapshot.winnerTeam = null;
  room.snapshot.lastGoal = null;
  room.snapshot.events = [];
  resetKickoffPositions(room.snapshot);
  room.snapshot.phase = 'countdown';
  room.snapshot.countdownTimer = 2.8;
}

function createRoom(
  hostClient: ClientConn,
  mode: MatchMode,
  playlist: PlaylistId,
  settings: CustomMatchSettings,
  startImmediately: boolean
): ServerRoom {
  const id = `room-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const code = makeRoomCode();
  const snapshot: MatchSnapshot = {
    roomId: id,
    roomCode: code,
    mode,
    playlist,
    settings: { ...settings },
    phase: 'lobby',
    timeRemaining: settings.durationSeconds,
    overtimeElapsed: 0,
    countdownTimer: 2.8,
    goalPauseTimer: 0,
    scores: [0, 0],
    ball: createInitialBall(settings.ballScale),
    cars: [],
    boostPads: createBoostPads(),
    lastGoal: null,
    events: [],
    winnerTeam: null,
  };

  const room: ServerRoom = {
    id,
    code,
    mode,
    playlist,
    hostId: hostClient.id,
    settings: { ...settings },
    lobbyPlayers: [
      {
        id: hostClient.id,
        name: hostClient.name,
        team: 0,
        isBot: false,
        isHost: true,
        mmr: hostClient.mmr,
        loadout: hostClient.loadout,
      },
    ],
    snapshot,
    inputs: new Map(),
    prevJumps: new Map(),
    clients: new Set([hostClient.id]),
    lastTickAt: Date.now(),
    lastBroadcastAt: 0,
    createdAt: Date.now(),
  };

  hostClient.roomId = id;
  rooms.set(id, room);

  if (startImmediately) {
    populateBotsForMatch(room);
  }
  return room;
}

function removeClientFromRoom(client: ClientConn): void {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  if (!room) return;

  room.clients.delete(client.id);
  room.lobbyPlayers = room.lobbyPlayers.filter((p) => p.id !== client.id);
  room.inputs.delete(client.id);
  room.prevJumps.delete(client.id);

  // Replace leaving human car with an AI bot during active match so match remains balanced
  const carIdx = room.snapshot.cars.findIndex((c) => c.id === client.id);
  if (carIdx !== -1 && room.snapshot.phase !== 'lobby' && room.snapshot.phase !== 'finished') {
    const oldCar = room.snapshot.cars[carIdx];
    oldCar.id = `bot-sub-${Date.now()}-${carIdx}`;
    oldCar.name = `${BOT_NAMES[carIdx % BOT_NAMES.length]} [AI]`;
    oldCar.isBot = true;
  }

  if (room.clients.size === 0) {
    rooms.delete(room.id);
    return;
  }

  if (room.hostId === client.id && room.lobbyPlayers.length > 0) {
    room.hostId = room.lobbyPlayers[0].id;
    room.lobbyPlayers[0].isHost = true;
  }

  if (room.snapshot.phase === 'lobby') {
    broadcastRoom(room, { type: 'lobby:state', lobby: getLobbySnapshot(room) });
  }
}

function tryMatchmaking(forceClientId?: string): void {
  const byKey = new Map<string, QueueTicket[]>();
  for (const t of queueTickets.values()) {
    const key = `${t.mode}:${t.playlist}`;
    const arr = byKey.get(key) ?? [];
    arr.push(t);
    byKey.set(key, arr);
  }

  for (const [, tickets] of byKey) {
    if (tickets.length === 0) continue;
    const sample = tickets[0];
    const teamSize = sample.playlist === '1v1' ? 1 : sample.playlist === '2v2' ? 2 : 3;
    const neededHumans = teamSize * 2;

    const forceHit = forceClientId && tickets.some((t) => t.clientId === forceClientId);
    if (tickets.length < neededHumans && !forceHit) {
      continue;
    }

    const batch = tickets.slice(0, neededHumans);
    const hostClient = clients.get(batch[0].clientId);
    if (!hostClient) continue;

    batch.forEach((t) => {
      queueTickets.delete(t.clientId);
      const c = clients.get(t.clientId);
      if (c) c.queueKey = null;
    });

    const settings: CustomMatchSettings = {
      ...DEFAULT_CUSTOM_SETTINGS,
      arena: sample.preferredArena,
      teamSize,
      durationSeconds: 300,
      botDifficulty: sample.mode === 'ranked' ? 'allstar' : 'pro',
      isPublicLobby: false,
    };

    const room = createRoom(hostClient, sample.mode, sample.playlist, settings, false);
    for (let i = 1; i < batch.length; i++) {
      const c = clients.get(batch[i].clientId);
      if (!c) continue;
      const blueCount = room.lobbyPlayers.filter((p) => p.team === 0).length;
      const orangeCount = room.lobbyPlayers.filter((p) => p.team === 1).length;
      const team: TeamId = blueCount <= orangeCount ? 0 : 1;
      c.roomId = room.id;
      room.clients.add(c.id);
      room.lobbyPlayers.push({
        id: c.id,
        name: c.name,
        team,
        isBot: false,
        isHost: false,
        mmr: c.mmr,
        loadout: c.loadout,
      });
    }

    populateBotsForMatch(room);
    broadcastRoom(room, { type: 'match:joined', snapshot: room.snapshot });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size, onlinePlayers: clients.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicRoomSummaries() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const client: ClientConn = {
      id: clientId,
      ws,
      name: `Driver_${clientId.slice(-4).toUpperCase()}`,
      mmr: 600,
      loadout: { ...DEFAULT_LOADOUT },
      roomId: null,
      queueKey: null,
    };
    clients.set(clientId, client);

    sendToClient(clientId, {
      type: 'welcome',
      clientId,
      onlinePlayers: clients.size,
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'profile:sync') {
          if (typeof msg.name === 'string' && msg.name.trim().length >= 2) {
            client.name = msg.name.trim().slice(0, 24);
          }
          if (typeof msg.mmr === 'number' && Number.isFinite(msg.mmr)) {
            client.mmr = Math.max(0, Math.min(3000, Math.round(msg.mmr)));
          }
          if (msg.loadout && typeof msg.loadout === 'object') {
            client.loadout = { ...DEFAULT_LOADOUT, ...(msg.loadout as Partial<VehicleLoadout>) };
          }
          return;
        }

        if (type === 'queue:join') {
          removeClientFromRoom(client);
          const playlist = (msg.playlist as PlaylistId) || '2v2';
          const mode = msg.mode === 'ranked' ? 'ranked' : 'casual';
          const preferredArena = (msg.arena as ArenaId) || 'dfh_stadium';
          const key = `${mode}:${playlist}`;
          client.queueKey = key;
          queueTickets.set(clientId, {
            clientId,
            playlist,
            mode,
            preferredArena,
            joinedAt: Date.now(),
          });
          sendToClient(clientId, {
            type: 'queue:status',
            searching: true,
            playlist,
            mode,
            playersInQueue: Array.from(queueTickets.values()).filter((t) => `${t.mode}:${t.playlist}` === key).length,
          });
          tryMatchmaking();
          return;
        }

        if (type === 'queue:start_with_bots') {
          if (queueTickets.has(clientId)) {
            tryMatchmaking(clientId);
          }
          return;
        }

        if (type === 'queue:leave') {
          queueTickets.delete(clientId);
          client.queueKey = null;
          sendToClient(clientId, { type: 'queue:status', searching: false });
          return;
        }

        if (type === 'custom:create') {
          queueTickets.delete(clientId);
          removeClientFromRoom(client);
          const incomingSettings = (msg.settings as Partial<CustomMatchSettings>) || {};
          const settings: CustomMatchSettings = { ...DEFAULT_CUSTOM_SETTINGS, ...incomingSettings };
          const playlist: PlaylistId = settings.teamSize === 1 ? '1v1' : settings.teamSize === 3 ? '3v3' : '2v2';
          const room = createRoom(client, 'custom', playlist, settings, false);
          sendToClient(clientId, { type: 'lobby:state', lobby: getLobbySnapshot(room) });
          return;
        }

        if (type === 'custom:join') {
          queueTickets.delete(clientId);
          removeClientFromRoom(client);
          const codeOrId = String(msg.roomCode || '').trim().toUpperCase();
          const target = Array.from(rooms.values()).find(
            (r) => r.code === codeOrId || r.id === msg.roomCode
          );
          if (!target) {
            sendToClient(clientId, { type: 'error', message: `Match room "${codeOrId}" not found.` });
            return;
          }
          if (target.clients.size >= target.settings.teamSize * 2) {
            sendToClient(clientId, { type: 'error', message: 'Room is already full.' });
            return;
          }

          const blueCount = target.lobbyPlayers.filter((p) => p.team === 0).length;
          const orangeCount = target.lobbyPlayers.filter((p) => p.team === 1).length;
          const team: TeamId = blueCount <= orangeCount ? 0 : 1;

          client.roomId = target.id;
          target.clients.add(clientId);
          target.lobbyPlayers.push({
            id: clientId,
            name: client.name,
            team,
            isBot: false,
            isHost: false,
            mmr: client.mmr,
            loadout: client.loadout,
          });

          if (target.snapshot.phase === 'lobby') {
            broadcastRoom(target, { type: 'lobby:state', lobby: getLobbySnapshot(target) });
          } else {
            // Join live match (replace a bot if present on that team, or append)
            const botIdx = target.snapshot.cars.findIndex((c) => c.team === team && c.isBot);
            const newCar = createCarState(clientId, client.name, team, team === 0 ? blueCount : orangeCount, false, client.loadout, client.mmr);
            if (botIdx !== -1) {
              newCar.pos = { ...target.snapshot.cars[botIdx].pos };
              newCar.vel = { ...target.snapshot.cars[botIdx].vel };
              target.snapshot.cars[botIdx] = newCar;
            } else {
              target.snapshot.cars.push(newCar);
            }
            sendToClient(clientId, { type: 'match:joined', snapshot: target.snapshot });
          }
          return;
        }

        if (type === 'custom:list') {
          sendToClient(clientId, { type: 'custom:rooms', rooms: getPublicRoomSummaries() });
          return;
        }

        if (type === 'custom:update_settings') {
          if (!client.roomId) return;
          const room = rooms.get(client.roomId);
          if (!room || room.hostId !== clientId) return;
          const patch = (msg.settings as Partial<CustomMatchSettings>) || {};
          room.settings = { ...room.settings, ...patch };
          room.playlist = room.settings.teamSize === 1 ? '1v1' : room.settings.teamSize === 3 ? '3v3' : '2v2';
          room.snapshot.settings = { ...room.settings };
          room.snapshot.playlist = room.playlist;
          broadcastRoom(room, { type: 'lobby:state', lobby: getLobbySnapshot(room) });
          return;
        }

        if (type === 'custom:switch_team') {
          if (!client.roomId) return;
          const room = rooms.get(client.roomId);
          if (!room) return;
          const lp = room.lobbyPlayers.find((p) => p.id === clientId);
          if (!lp) return;
          const targetTeam: TeamId = lp.team === 0 ? 1 : 0;
          const countOnTarget = room.lobbyPlayers.filter((p) => p.team === targetTeam).length;
          if (countOnTarget >= room.settings.teamSize) return;
          lp.team = targetTeam;
          broadcastRoom(room, { type: 'lobby:state', lobby: getLobbySnapshot(room) });
          return;
        }

        if (type === 'custom:start') {
          if (!client.roomId) return;
          const room = rooms.get(client.roomId);
          if (!room || room.hostId !== clientId) return;
          populateBotsForMatch(room);
          broadcastRoom(room, { type: 'match:joined', snapshot: room.snapshot });
          return;
        }

        if (type === 'room:leave') {
          removeClientFromRoom(client);
          sendToClient(clientId, { type: 'room:left' });
          return;
        }

        if (type === 'player:input') {
          if (!client.roomId) return;
          const room = rooms.get(client.roomId);
          if (!room) return;
          const input = msg.input as CarInput;
          if (input && typeof input === 'object') {
            room.inputs.set(clientId, input);
          }
          return;
        }

        if (type === 'chat:quick') {
          if (!client.roomId) return;
          const room = rooms.get(client.roomId);
          if (!room) return;
          const rawText = typeof msg.text === 'string' ? msg.text.trim() : '';
          if (!ALL_QUICK_CHAT_PHRASES.includes(rawText)) return;

          const car = room.snapshot.cars.find((c) => c.id === clientId);
          const lp = room.lobbyPlayers.find((p) => p.id === clientId);
          const team: TeamId = car?.team ?? lp?.team ?? 0;

          const message: QuickChatMessage = {
            id: `qc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            senderId: clientId,
            senderName: client.name,
            team,
            text: rawText,
            timestamp: Date.now(),
          };
          broadcastRoom(room, { type: 'chat:quick', message });
          return;
        }
      } catch {
        // Ignore malformed websocket message
      }
    });

    ws.on('close', () => {
      queueTickets.delete(clientId);
      removeClientFromRoom(client);
      clients.delete(clientId);
    });
  });

  // 60Hz Authoritative Physics Simulation Loop
  let simElapsed = 0;
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.snapshot.phase === 'lobby' || room.snapshot.phase === 'finished') continue;

      const dt = Math.min(0.033, Math.max(0.008, (now - room.lastTickAt) / 1000));
      room.lastTickAt = now;
      simElapsed += dt;

      const fx = stepMatchPhysics(room.snapshot, room.inputs, room.prevJumps, dt, simElapsed);

      if (fx.ballHitEvents.length > 0 || fx.boostPickups.length > 0 || fx.goalScored || fx.demoEvents.length > 0) {
        broadcastRoom(room, { type: 'match:fx', fx });
      }

      if (now - room.lastBroadcastAt >= 32) {
        room.lastBroadcastAt = now;
        broadcastRoom(room, { type: 'match:snapshot', snapshot: room.snapshot });
      }
    }
  }, 16);

  // Vite dev middleware vs production static dist
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(3000, '0.0.0.0', () => {
    console.log('Octane League server listening on http://0.0.0.0:3000');
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
