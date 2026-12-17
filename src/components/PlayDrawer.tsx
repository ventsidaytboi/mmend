import React, { useState } from 'react';
import { ArrowLeft, Copy, RefreshCw, Shield, Swords, Users } from 'lucide-react';
import { getRankFromMMR } from '../game/ranks.ts';
import type {
  ArenaId,
  BotDifficulty,
  CustomMatchSettings,
  LobbySnapshot,
  PlayerProfile,
  PlaylistId,
  PublicRoomSummary,
} from '../game/types.ts';
import { ARENAS } from '../game/types.ts';
import { soundEngine } from '../audio/soundEngine.ts';
import { RankBadge } from './RankBadge.tsx';

interface PlayDrawerProps {
  initialSection: 'playlists' | 'custom';
  profile: PlayerProfile;
  selectedArena: ArenaId;
  customSettings: CustomMatchSettings;
  lobby: LobbySnapshot | null;
  localPlayerId: string;
  publicRooms: PublicRoomSummary[];
  searchingState: { searching: boolean; mode: 'casual' | 'ranked'; playlist: PlaylistId; playersInQueue: number } | null;
  onSelectArena: (arena: ArenaId) => void;
  onFindMatch: (mode: 'casual' | 'ranked', playlist: PlaylistId) => void;
  onStartFreePlay: () => void;
  onCreateCustom: (settings: CustomMatchSettings) => void;
  onJoinCustom: (roomCode: string) => void;
  onRefreshRooms: () => void;
  onUpdateLobbySettings: (patch: Partial<CustomMatchSettings>) => void;
  onSwitchTeam: () => void;
  onStartCustomMatch: () => void;
  onLeaveLobby: () => void;
  onClose: () => void;
}

export const PlayDrawer: React.FC<PlayDrawerProps> = ({
  initialSection,
  profile,
  selectedArena,
  customSettings,
  lobby,
  localPlayerId,
  publicRooms,
  searchingState,
  onSelectArena,
  onFindMatch,
  onStartFreePlay,
  onCreateCustom,
  onJoinCustom,
  onRefreshRooms,
  onUpdateLobbySettings,
  onSwitchTeam,
  onStartCustomMatch,
  onLeaveLobby,
  onClose,
}) => {
  const [section, setSection] = useState<'playlists' | 'custom'>(initialSection);
  const [queueMode, setQueueMode] = useState<'casual' | 'ranked'>('ranked');
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistId>('2v2');
  const [joinCode, setJoinCode] = useState('');
  const [draftSettings, setDraftSettings] = useState<CustomMatchSettings>(customSettings);
  const [copied, setCopied] = useState(false);

  const playlists: { id: PlaylistId; title: string; subtitle: string; mmr: number }[] = [
    { id: '1v1', title: '1v1 Duel', subtitle: 'Solo tactical showdown', mmr: profile.mmr1v1 },
    { id: '2v2', title: '2v2 Doubles', subtitle: 'Classic team chemistry', mmr: profile.mmr2v2 },
    { id: '3v3', title: '3v3 Standard', subtitle: 'Full-pitch championship pace', mmr: profile.mmr3v3 },
  ];

  // If currently inside a Custom Match Lobby Waiting Room
  if (lobby) {
    const isHost = lobby.hostId === localPlayerId;
    const bluePlayers = lobby.players.filter((p) => p.team === 0);
    const orangePlayers = lobby.players.filter((p) => p.team === 1);

    const handleCopy = () => {
      void navigator.clipboard?.writeText(lobby.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    };

    return (
      <div className="fixed inset-0 z-20 bg-[#060a12]/90 flex items-center justify-center p-4">
        <div className="w-full max-w-4xl bg-[#0b1220] border border-slate-700 rounded-md overflow-hidden shadow-2xl">
          <div className="px-6 py-4 bg-[#0f172a] border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onLeaveLobby}
                className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="font-display text-2xl font-bold italic text-white">CUSTOM MATCH LOBBY</h2>
                <p className="text-xs text-slate-400">
                  {ARENAS[lobby.settings.arena].name} · {lobby.settings.teamSize}v{lobby.settings.teamSize} ·{' '}
                  {lobby.settings.durationSeconds === 0 ? 'Unlimited' : `${lobby.settings.durationSeconds / 60} min`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Room Code</span>
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded font-mono-num text-sm font-bold text-amber-400 flex items-center gap-2 cursor-pointer"
              >
                <span>{lobby.roomCode}</span>
                <Copy className="w-3.5 h-3.5 text-slate-300" />
              </button>
              {copied && <span className="text-xs text-emerald-400 font-semibold">Copied</span>}
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Teams Roster */}
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-blue-950/30 border border-blue-800/50 rounded p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-sm font-bold text-blue-400">BLUE TEAM</h3>
                  <span className="font-mono-num text-xs text-slate-400">
                    {bluePlayers.length}/{lobby.settings.teamSize}
                  </span>
                </div>
                <div className="space-y-2">
                  {bluePlayers.map((p) => (
                    <div key={p.id} className="px-3 py-2 bg-slate-900/80 rounded flex items-center justify-between text-sm">
                      <span className="text-slate-100 font-medium truncate">
                        {p.name} {p.isHost ? '(Host)' : ''}
                      </span>
                      <span className="font-mono-num text-xs text-blue-300">{p.mmr}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-orange-950/30 border border-orange-800/50 rounded p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-sm font-bold text-orange-400">ORANGE TEAM</h3>
                  <span className="font-mono-num text-xs text-slate-400">
                    {orangePlayers.length}/{lobby.settings.teamSize}
                  </span>
                </div>
                <div className="space-y-2">
                  {orangePlayers.map((p) => (
                    <div key={p.id} className="px-3 py-2 bg-slate-900/80 rounded flex items-center justify-between text-sm">
                      <span className="text-slate-100 font-medium truncate">
                        {p.name} {p.isHost ? '(Host)' : ''}
                      </span>
                      <span className="font-mono-num text-xs text-orange-300">{p.mmr}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2 flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={onSwitchTeam}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded cursor-pointer"
                >
                  Switch Team
                </button>
                <span className="text-xs text-slate-400">
                  Empty slots fill with {lobby.settings.botDifficulty.toUpperCase()} AI bots
                </span>
              </div>
            </div>

            {/* Host Mutators Summary / Quick Edit */}
            <div className="bg-slate-900/70 border border-slate-800 rounded p-4 space-y-3 text-xs">
              <div className="font-display text-sm font-bold text-white">MATCH MUTATORS</div>
              <label className="block space-y-1">
                <span className="text-slate-400">Arena</span>
                <select
                  disabled={!isHost}
                  value={lobby.settings.arena}
                  onChange={(e) => onUpdateLobbySettings({ arena: e.target.value as ArenaId })}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {Object.values(ARENAS).map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-slate-400">Bot Difficulty</span>
                <select
                  disabled={!isHost}
                  value={lobby.settings.botDifficulty}
                  onChange={(e) => onUpdateLobbySettings({ botDifficulty: e.target.value as BotDifficulty })}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  <option value="none">No Bots (Players Only)</option>
                  <option value="rookie">Rookie</option>
                  <option value="pro">Pro</option>
                  <option value="allstar">All-Star</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-slate-400">Boost Mode</span>
                <select
                  disabled={!isHost}
                  value={lobby.settings.boostMode}
                  onChange={(e) =>
                    onUpdateLobbySettings({
                      boostMode: e.target.value as CustomMatchSettings['boostMode'],
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  <option value="standard">Standard</option>
                  <option value="unlimited">Unlimited Boost</option>
                  <option value="recharge">Auto-Recharge</option>
                </select>
              </label>

              <div className="pt-3">
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartCustomMatch}
                    className="w-full py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-display font-bold text-sm rounded cursor-pointer transition-colors"
                  >
                    START MATCH
                  </button>
                ) : (
                  <div className="text-center py-2 text-amber-400 font-semibold">
                    Waiting for host to start...
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-y-0 left-0 z-20 w-full max-w-[580px] bg-[#090e1a]/95 border-r border-slate-800 flex flex-col shadow-2xl">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h2 className="font-display text-2xl font-bold italic text-white">PLAY ARENA</h2>
        </div>

        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded border border-slate-800">
          <button
            type="button"
            onClick={() => setSection('playlists')}
            className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
              section === 'playlists' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Playlists
          </button>
          <button
            type="button"
            onClick={() => {
              setSection('custom');
              onRefreshRooms();
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
              section === 'custom' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Custom Match
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {section === 'playlists' ? (
          <>
            {/* Casual vs Competitive Toggle */}
            <div className="grid grid-cols-2 gap-2 bg-slate-900/90 p-1.5 rounded border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setQueueMode('casual');
                }}
                className={`py-2.5 px-4 rounded font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  queueMode === 'casual' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>CASUAL</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setQueueMode('ranked');
                }}
                className={`py-2.5 px-4 rounded font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  queueMode === 'ranked' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Swords className="w-4 h-4" />
                <span>COMPETITIVE</span>
              </button>
            </div>

            {/* Playlist Cards */}
            <div className="space-y-3">
              {playlists.map((pl) => {
                const rank = getRankFromMMR(pl.mmr);
                const active = selectedPlaylist === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setSelectedPlaylist(pl.id);
                    }}
                    className={`w-full p-4 rounded border flex items-center justify-between text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-800/90 border-orange-500'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="font-display text-lg font-bold text-white">{pl.title}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{pl.subtitle}</div>
                    </div>
                    {queueMode === 'ranked' ? (
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-xs font-bold" style={{ color: rank.accent }}>
                            {rank.label}
                          </div>
                          <div className="font-mono-num text-[11px] text-slate-400">
                            Div {rank.division} · {rank.mmr} MMR
                          </div>
                        </div>
                        <RankBadge tier={rank.tier} size={38} />
                      </div>
                    ) : (
                      <span className="text-xs text-blue-300 font-semibold">Drop-In / Bots</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Arena Selector */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Preferred Arena</div>
              <div className="grid grid-cols-2 gap-2.5">
                {Object.values(ARENAS).map((arena) => (
                  <button
                    key={arena.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onSelectArena(arena.id);
                    }}
                    className={`p-3 rounded border text-left transition-colors cursor-pointer ${
                      selectedArena === arena.id
                        ? 'bg-slate-800 border-sky-400'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-display text-sm font-bold text-white">{arena.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{arena.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Action CTAs */}
            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                disabled={Boolean(searchingState?.searching)}
                onClick={() => {
                  soundEngine.playUiClick();
                  onFindMatch(queueMode, selectedPlaylist);
                }}
                className="w-full py-3.5 px-6 bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-display font-bold text-base tracking-wider rounded transition-colors cursor-pointer"
              >
                {searchingState?.searching
                  ? `SEARCHING ${searchingState.mode.toUpperCase()} ${searchingState.playlist}...`
                  : `FIND ${queueMode.toUpperCase()} ${selectedPlaylist} MATCH`}
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onStartFreePlay();
                }}
                className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 font-display font-semibold text-sm rounded transition-colors cursor-pointer"
              >
                ENTER FREE PLAY TRAINING ({ARENAS[selectedArena].name})
              </button>
            </div>
          </>
        ) : (
          /* Custom Match & Mutators Section */
          <div className="space-y-6">
            {/* Join by Code */}
            <div className="p-4 bg-slate-900/70 border border-slate-800 rounded space-y-2.5">
              <div className="font-display text-sm font-bold text-white">JOIN WITH ROOM CODE</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={10}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter 6-char code (e.g. OCT482)"
                  className="flex-1 bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm font-mono-num text-white focus:outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  disabled={joinCode.trim().length < 3}
                  onClick={() => onJoinCustom(joinCode)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded cursor-pointer"
                >
                  Join
                </button>
              </div>
            </div>

            {/* Active Public Custom Rooms */}
            <div className="p-4 bg-slate-900/70 border border-slate-800 rounded space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-display text-sm font-bold text-white">PUBLIC CUSTOM LOBBIES</div>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
              {publicRooms.length === 0 ? (
                <p className="text-xs text-slate-400">No active public rooms right now. Create one below!</p>
              ) : (
                <div className="space-y-2">
                  {publicRooms.map((r) => (
                    <div
                      key={r.roomId}
                      className="p-2.5 bg-slate-950/80 border border-slate-800 rounded flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold text-white">
                          {r.hostName}&apos;s Room · <span className="font-mono-num text-amber-400">{r.roomCode}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ARENAS[r.arena].name} · {r.teamSize}v{r.teamSize} · {r.playerCount}/{r.maxPlayers} Players
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinCustom(r.roomCode)}
                        className="px-3 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold rounded cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Create Custom Match with Mutators */}
            <div className="p-4 bg-slate-900/70 border border-slate-800 rounded space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-white">
                <Shield className="w-4 h-4 text-orange-400" />
                <span>CREATE CUSTOM MATCH</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Arena</span>
                  <select
                    value={draftSettings.arena}
                    onChange={(e) => setDraftSettings({ ...draftSettings, arena: e.target.value as ArenaId })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    {Object.values(ARENAS).map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Team Size</span>
                  <select
                    value={draftSettings.teamSize}
                    onChange={(e) => setDraftSettings({ ...draftSettings, teamSize: Number(e.target.value) as 1 | 2 | 3 })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value={1}>1v1</option>
                    <option value={2}>2v2</option>
                    <option value={3}>3v3</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Match Length</span>
                  <select
                    value={draftSettings.durationSeconds}
                    onChange={(e) => setDraftSettings({ ...draftSettings, durationSeconds: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value={180}>3 Minutes</option>
                    <option value={300}>5 Minutes</option>
                    <option value={600}>10 Minutes</option>
                    <option value={0}>Unlimited</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Game Speed</span>
                  <select
                    value={draftSettings.gameSpeed}
                    onChange={(e) => setDraftSettings({ ...draftSettings, gameSpeed: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value={0.7}>Slo-Mo (0.7x)</option>
                    <option value={1.0}>Normal (1.0x)</option>
                    <option value={1.35}>Hyper (1.35x)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Gravity</span>
                  <select
                    value={draftSettings.gravityMult}
                    onChange={(e) => setDraftSettings({ ...draftSettings, gravityMult: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value={0.6}>Low (Moon)</option>
                    <option value={1.0}>Standard</option>
                    <option value={1.4}>Heavy</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Ball Bounciness</span>
                  <select
                    value={draftSettings.bounceMult}
                    onChange={(e) => setDraftSettings({ ...draftSettings, bounceMult: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value={0.7}>Low Bounce</option>
                    <option value={1.0}>Standard</option>
                    <option value={1.45}>Super Bounce</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Ball Size</span>
                  <select
                    value={draftSettings.ballScale}
                    onChange={(e) => setDraftSettings({ ...draftSettings, ballScale: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value={0.75}>Small</option>
                    <option value={1.0}>Standard</option>
                    <option value={1.5}>Giant</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Boost Amount</span>
                  <select
                    value={draftSettings.boostMode}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        boostMode: e.target.value as CustomMatchSettings['boostMode'],
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value="standard">Standard</option>
                    <option value="unlimited">Unlimited</option>
                    <option value="recharge">Auto-Recharge</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">AI Bots</span>
                  <select
                    value={draftSettings.botDifficulty}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, botDifficulty: e.target.value as BotDifficulty })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-2 text-slate-100"
                  >
                    <option value="none">None (Players Only)</option>
                    <option value="rookie">Rookie</option>
                    <option value="pro">Pro</option>
                    <option value="allstar">All-Star</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSettings.isPublicLobby}
                    onChange={(e) => setDraftSettings({ ...draftSettings, isPublicLobby: e.target.checked })}
                    className="accent-orange-500"
                  />
                  <span className="text-slate-300">List in Public Lobbies</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onCreateCustom(draftSettings);
                }}
                className="w-full py-3 bg-orange-600 hover:bg-orange-500 text-white font-display font-bold text-sm tracking-wider rounded cursor-pointer transition-colors"
              >
                CREATE MATCH LOBBY
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
