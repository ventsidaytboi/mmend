import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  HelpCircle,
  LogIn,
  LogOut,
  Settings,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine.ts';
import { CareerRankPanel } from './components/CareerRankPanel.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { GaragePanel } from './components/GaragePanel.tsx';
import { MatchHud } from './components/MatchHud.tsx';
import { PlayDrawer } from './components/PlayDrawer.tsx';
import { RankBadge } from './components/RankBadge.tsx';
import { ReplayGalleryPanel } from './components/ReplayGalleryPanel.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import {
  auth,
  deleteHighlightClip,
  fetchHighlightClips,
  getAuthProviderName,
  loadOrCreatePlayerProfile,
  recordMatchResult,
  saveHighlightClip,
  savePlayerLoadout,
  signInWithFacebook,
  signInWithGoogle,
  signOutPlayer,
} from './firebase/client.ts';
import { getLevelFromXP, getRankFromMMR } from './game/ranks.ts';
import type {
  ArenaId,
  CarInput,
  CustomMatchSettings,
  HighlightClip,
  LobbySnapshot,
  MatchSnapshot,
  PlayerProfile,
  PlaylistId,
  PublicRoomSummary,
  QuickChatMessage,
  ReplayCameraMode,
  VehicleLoadout,
} from './game/types.ts';
import {
  ARENAS,
  DEFAULT_CUSTOM_SETTINGS,
  DEFAULT_LOADOUT,
} from './game/types.ts';
import { GameViewport } from './three/GameViewport.tsx';

type ActiveScreen =
  | 'menu'
  | 'playlists'
  | 'custom'
  | 'garage'
  | 'replays'
  | 'replay_theater'
  | 'career'
  | 'settings'
  | 'controls'
  | 'freeplay'
  | 'online';

const LOCAL_PROFILE_KEY = 'octane_league_local_profile_v1';
const LOCAL_BALL_CAM_KEY = 'octane_league_ball_cam_v1';
const LOCAL_HIGHLIGHTS_KEY = 'octane_league_highlights_v1';
const MAX_LOCAL_HIGHLIGHTS = 14;

function getInitialLocalHighlights(): HighlightClip[] {
  try {
    const raw = localStorage.getItem(LOCAL_HIGHLIGHTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is HighlightClip => Boolean(c && typeof c.id === 'string' && Array.isArray(c.frames)))
      .sort((a, b) => b.recordedAt - a.recordedAt)
      .slice(0, MAX_LOCAL_HIGHLIGHTS);
  } catch {
    return [];
  }
}

function persistLocalHighlights(clips: HighlightClip[]): void {
  let candidate = clips.slice(0, MAX_LOCAL_HIGHLIGHTS);
  while (candidate.length >= 0) {
    try {
      localStorage.setItem(LOCAL_HIGHLIGHTS_KEY, JSON.stringify(candidate));
      return;
    } catch {
      if (candidate.length === 0) return;
      candidate = candidate.slice(0, candidate.length - 1);
    }
  }
}

function getInitialDefaultBallCam(): boolean {
  try {
    const raw = localStorage.getItem(LOCAL_BALL_CAM_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

function getInitialGuestProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      return {
        ownerId: 'guest',
        displayName: parsed.displayName || 'OctaneDriver',
        mmr1v1: parsed.mmr1v1 ?? 600,
        mmr2v2: parsed.mmr2v2 ?? 600,
        mmr3v3: parsed.mmr3v3 ?? 600,
        wins: parsed.wins ?? 0,
        matches: parsed.matches ?? 0,
        goals: parsed.goals ?? 0,
        saves: parsed.saves ?? 0,
        shots: parsed.shots ?? 0,
        mvps: parsed.mvps ?? 0,
        xp: parsed.xp ?? 0,
        loadout: { ...DEFAULT_LOADOUT, ...(parsed.loadout || {}) },
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    ownerId: 'guest',
    displayName: 'OctaneDriver',
    mmr1v1: 600,
    mmr2v2: 600,
    mmr3v3: 600,
    wins: 0,
    matches: 0,
    goals: 0,
    saves: 0,
    shots: 0,
    mvps: 0,
    xp: 0,
    loadout: { ...DEFAULT_LOADOUT },
  };
}

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PlayerProfile>(getInitialGuestProfile);
  const [screen, setScreen] = useState<ActiveScreen>('menu');
  const [selectedArena, setSelectedArena] = useState<ArenaId>('dfh_stadium');
  const [customSettings, setCustomSettings] = useState<CustomMatchSettings>(DEFAULT_CUSTOM_SETTINGS);
  const [garageTeam, setGarageTeam] = useState<0 | 1>(0);
  const [savingLoadout, setSavingLoadout] = useState(false);
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [defaultBallCam, setDefaultBallCam] = useState<boolean>(getInitialDefaultBallCam);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Multiplayer WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const [clientId, setClientId] = useState<string>('');
  const clientIdRef = useRef<string>('');
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [wsError, setWsError] = useState<string | null>(null);
  const [searchingState, setSearchingState] = useState<{
    searching: boolean;
    mode: 'casual' | 'ranked';
    playlist: PlaylistId;
    playersInQueue: number;
  } | null>(null);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const onlineSnapshotRef = useRef<MatchSnapshot | null>(null);

  // HUD state
  const [hudState, setHudState] = useState<{
    boost: number;
    speedKph: number;
    ballCam: boolean;
    supersonic: boolean;
    snapshot: MatchSnapshot | null;
  }>({
    boost: 33,
    speedKph: 0,
    ballCam: true,
    supersonic: false,
    snapshot: null,
  });
  const [resetBallSignal, setResetBallSignal] = useState(0);
  const [mmrChangeInfo, setMmrChangeInfo] = useState<{ delta: number; xp: number } | null>(null);
  const [quickChats, setQuickChats] = useState<QuickChatMessage[]>([]);

  // Post-match replay highlight gallery & 3D theater state
  const [highlights, setHighlights] = useState<HighlightClip[]>(getInitialLocalHighlights);
  const [highlightsLoading, setHighlightsLoading] = useState(false);
  const [highlightsError, setHighlightsError] = useState<string | null>(null);
  const [lastMatchId, setLastMatchId] = useState<string | null>(null);
  const [replayFilterInitial, setReplayFilterInitial] = useState<'all' | 'match'>('all');
  const [activeReplayClip, setActiveReplayClip] = useState<HighlightClip | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(true);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayCamera, setReplayCamera] = useState<ReplayCameraMode>('director');
  const [replayTime, setReplayTime] = useState(0);

  const replayPlayingRef = useRef<boolean>(true);
  const replaySpeedRef = useRef<number>(1);
  const replayCameraRef = useRef<ReplayCameraMode>('director');
  const replayTimeRef = useRef<number>(0);

  // Save guest profile to localStorage
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
      } catch {
        // ignore
      }
    }
  }, [profile, user]);

  // Track most recent matchId from active snapshot
  useEffect(() => {
    if (hudState.snapshot?.roomId && (screen === 'online' || screen === 'freeplay')) {
      setLastMatchId(hudState.snapshot.roomId);
    }
  }, [hudState.snapshot?.roomId, screen]);

  // Firebase Auth listener + cloud highlight sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (fbUser) {
        try {
          const loaded = await loadOrCreatePlayerProfile(fbUser);
          setProfile(loaded);
        } catch (err) {
          console.error('Failed loading Firebase profile:', err);
        }
        setHighlightsLoading(true);
        setHighlightsError(null);
        try {
          const cloudClips = await fetchHighlightClips(fbUser);
          setHighlights((prev) => {
            const byId = new Map<string, HighlightClip>();
            for (const c of prev) byId.set(c.id, c);
            for (const c of cloudClips) byId.set(c.id, c);
            const merged = Array.from(byId.values())
              .sort((a, b) => b.recordedAt - a.recordedAt)
              .slice(0, 20);
            persistLocalHighlights(merged);
            return merged;
          });
        } catch (err) {
          console.error('Failed loading cloud highlights:', err);
          setHighlightsError('Could not sync cloud highlights; showing locally saved clips.');
        } finally {
          setHighlightsLoading(false);
        }
      }
    });
    return unsub;
  }, []);

  // Sync profile to WebSocket server whenever connected or updated
  const syncProfileToServer = useCallback((ws: WebSocket | null, prof: PlayerProfile) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'profile:sync',
        name: prof.displayName,
        mmr: prof.mmr2v2,
        loadout: prof.loadout,
      })
    );
  }, []);

  useEffect(() => {
    syncProfileToServer(wsRef.current, profile);
  }, [profile, syncProfileToServer]);

  // WebSocket Connection with Auto-Reconnect
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsError(null);
        syncProfileToServer(ws, profile);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          const type = String(msg.type || '');

          if (type === 'welcome') {
            const cid = String(msg.clientId || '');
            setClientId(cid);
            clientIdRef.current = cid;
            setOnlineCount(Number(msg.onlinePlayers || 1));
            syncProfileToServer(ws, profile);
          } else if (type === 'queue:status') {
            if (msg.searching) {
              setSearchingState({
                searching: true,
                mode: msg.mode === 'ranked' ? 'ranked' : 'casual',
                playlist: (msg.playlist as PlaylistId) || '2v2',
                playersInQueue: Number(msg.playersInQueue || 1),
              });
            } else {
              setSearchingState(null);
            }
          } else if (type === 'lobby:state') {
            setLobby(msg.lobby as LobbySnapshot);
            setScreen('custom');
          } else if (type === 'custom:rooms') {
            setPublicRooms((msg.rooms as PublicRoomSummary[]) || []);
          } else if (type === 'match:joined') {
            const snap = msg.snapshot as MatchSnapshot;
            onlineSnapshotRef.current = snap;
            setSearchingState(null);
            setLobby(null);
            setMmrChangeInfo(null);
            setQuickChats([]);
            setScreen('online');
          } else if (type === 'match:snapshot') {
            onlineSnapshotRef.current = msg.snapshot as MatchSnapshot;
          } else if (type === 'match:fx') {
            const fx = msg.fx as {
              ballHitEvents?: { speed: number }[];
              boostPickups?: { playerId: string; isLarge: boolean }[];
            };
            if (fx.ballHitEvents?.length) {
              soundEngine.playBallHit(fx.ballHitEvents[0].speed);
            }
            if (fx.boostPickups?.length) {
              const mine = fx.boostPickups.find((bp) => bp.playerId === clientIdRef.current);
              if (mine) {
                soundEngine.playBoostPickup(mine.isLarge);
              }
            }
          } else if (type === 'chat:quick') {
            const chatMsg = msg.message as QuickChatMessage;
            if (chatMsg && chatMsg.text) {
              setQuickChats((prev) => [...prev.slice(-14), chatMsg]);
              if (chatMsg.senderId !== clientIdRef.current) {
                soundEngine.playQuickChat();
              }
            }
          } else if (type === 'room:left') {
            onlineSnapshotRef.current = null;
            setLobby(null);
            setQuickChats([]);
          } else if (type === 'error') {
            setWsError(String(msg.message || 'Server error'));
          }
        } catch {
          // ignore invalid frames
        }
      };

      ws.onclose = () => {
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const handleSendInput = useCallback(
    (input: CarInput) => {
      sendWs({ type: 'player:input', input });
    },
    [sendWs]
  );

  const handleSendQuickChat = useCallback(
    (text: string) => {
      if (screen === 'online') {
        sendWs({ type: 'chat:quick', text });
      } else {
        setQuickChats((prev) => [
          ...prev.slice(-14),
          {
            id: `qc-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            senderId: 'local-fp',
            senderName: profile.displayName,
            team: 0,
            text,
            timestamp: Date.now(),
          },
        ]);
      }
    },
    [profile.displayName, screen, sendWs]
  );

  const handleMatchFinished = useCallback(
    async (snap: MatchSnapshot) => {
      if (snap.mode === 'freeplay') return;
      const myCar = snap.cars.find((c) => c.id === clientIdRef.current);
      if (!myCar) return;
      const won = snap.winnerTeam === myCar.team;
      const goalMargin = Math.abs(snap.scores[0] - snap.scores[1]);
      const opps = snap.cars.filter((c) => c.team !== myCar.team);
      const opponentAvgMmr =
        opps.length > 0 ? opps.reduce((acc, c) => acc + c.mmr, 0) / opps.length : 600;
      const teamCars = snap.cars.filter((c) => c.team === myCar.team);
      const topScore = Math.max(...teamCars.map((c) => c.score));
      const isMvp = won && myCar.score >= topScore;

      try {
        const res = await recordMatchResult(user, profile, {
          playlist: snap.playlist,
          isRanked: snap.mode === 'ranked',
          won,
          goalMargin,
          opponentAvgMmr,
          goals: myCar.goals,
          saves: myCar.saves,
          shots: myCar.shots,
          isMvp,
          score: myCar.score,
        });
        setProfile(res.updated);
        setMmrChangeInfo({ delta: res.mmrDelta, xp: res.xpEarned });
      } catch (err) {
        console.error('Failed saving match result:', err);
      }
    },
    [profile, user]
  );

  const handleSaveLoadout = async (nextLoadout?: VehicleLoadout, nextName?: string) => {
    const targetLoadout = nextLoadout ?? profile.loadout;
    const targetName = nextName ?? profile.displayName;
    if (!user) {
      setProfile((prev) => ({ ...prev, loadout: targetLoadout, displayName: targetName }));
      return;
    }
    setSavingLoadout(true);
    try {
      const updated = await savePlayerLoadout(user, profile, targetLoadout, targetName);
      setProfile(updated);
    } catch (err) {
      console.error('Failed saving loadout:', err);
    } finally {
      setSavingLoadout(false);
    }
  };

  const formatAuthError = (err: unknown, provider: 'Google' | 'Facebook'): string => {
    const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Sign-in popup was closed before completing.';
    }
    if (code === 'auth/operation-not-allowed') {
      return `${provider} sign-in is not enabled yet in your Firebase project (industrious-gasket-smn89). Enable ${provider} under Authentication → Sign-in method.`;
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized in Firebase Authentication settings (project industrious-gasket-smn89).';
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'An account already exists with this email using a different sign-in method. Please use that provider.';
    }
    return err instanceof Error ? err.message : `${provider} sign-in failed.`;
  };

  const handleUpdateUsername = async (rawName: string) => {
    const cleanName = rawName.replace(/[^a-zA-Z0-9 _\-]/g, '').trim().slice(0, 24);
    if (cleanName.length < 2) {
      throw new Error('Username must be at least 2 valid characters.');
    }
    if (!user) {
      setProfile((prev) => ({ ...prev, displayName: cleanName }));
      return;
    }
    setSavingLoadout(true);
    try {
      const updated = await savePlayerLoadout(user, profile, profile.loadout, cleanName);
      setProfile(updated);
    } finally {
      setSavingLoadout(false);
    }
  };

  const handleSignInGoogle = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      soundEngine.playUiClick();
      await signInWithGoogle();
      setShowAuthModal(false);
    } catch (err) {
      console.error('Google sign in error:', err);
      setAuthError(formatAuthError(err, 'Google'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignInFacebook = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      soundEngine.playUiClick();
      await signInWithFacebook();
      setShowAuthModal(false);
    } catch (err) {
      console.error('Facebook sign in error:', err);
      setAuthError(formatAuthError(err, 'Facebook'));
    } finally {
      setAuthBusy(false);
    }
  };

  const openSignInModal = () => {
    soundEngine.playUiClick();
    setAuthError(null);
    setShowAuthModal(true);
  };

  const handleSignOut = async () => {
    soundEngine.playUiClick();
    setAuthError(null);
    await signOutPlayer();
    setProfile(getInitialGuestProfile());
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const handleChangeDefaultBallCam = (val: boolean) => {
    setDefaultBallCam(val);
    try {
      localStorage.setItem(LOCAL_BALL_CAM_KEY, String(val));
    } catch {
      // ignore storage errors
    }
  };

  const handleHighlightRecorded = useCallback(
    (clip: HighlightClip) => {
      const normalized: HighlightClip = {
        ...clip,
        ownerId: user?.uid ?? 'guest',
      };
      setLastMatchId(normalized.matchId);
      setHighlights((prev) => {
        const next = [normalized, ...prev.filter((c) => c.id !== normalized.id)]
          .sort((a, b) => b.recordedAt - a.recordedAt)
          .slice(0, 20);
        persistLocalHighlights(next);
        return next;
      });
      if (user) {
        void saveHighlightClip(user, normalized).catch((err) => {
          console.error('Failed saving highlight to cloud:', err);
        });
      }
    },
    [user]
  );

  const handleDeleteHighlight = useCallback(
    (clipId: string) => {
      setHighlights((prev) => {
        const next = prev.filter((c) => c.id !== clipId);
        persistLocalHighlights(next);
        return next;
      });
      if (activeReplayClip?.id === clipId) {
        setActiveReplayClip(null);
        setScreen('replays');
      }
      if (user) {
        void deleteHighlightClip(user, clipId).catch((err) => {
          console.error('Failed deleting highlight from cloud:', err);
        });
      }
    },
    [activeReplayClip?.id, user]
  );

  const handleSelectReplayClip = useCallback((clip: HighlightClip | null) => {
    setActiveReplayClip(clip);
    if (clip) {
      replayTimeRef.current = 0;
      setReplayTime(0);
      replayPlayingRef.current = true;
      setReplayPlaying(true);
      setScreen('replay_theater');
    } else {
      setScreen('replays');
    }
  }, []);

  const handleToggleReplayPlay = useCallback(() => {
    const next = !replayPlayingRef.current;
    replayPlayingRef.current = next;
    setReplayPlaying(next);
  }, []);

  const handleSeekReplay = useCallback((time: number) => {
    replayTimeRef.current = time;
    setReplayTime(time);
  }, []);

  const handleChangeReplaySpeed = useCallback((speed: number) => {
    replaySpeedRef.current = speed;
    setReplaySpeed(speed);
  }, []);

  const handleChangeReplayCamera = useCallback((cam: ReplayCameraMode) => {
    replayCameraRef.current = cam;
    setReplayCamera(cam);
  }, []);

  const handleWatchHighlightsFromMatch = useCallback(() => {
    const matchRoomId = hudState.snapshot?.roomId ?? lastMatchId;
    if (screen === 'online') {
      sendWs({ type: 'room:leave' });
      onlineSnapshotRef.current = null;
    }
    if (matchRoomId) setLastMatchId(matchRoomId);
    setMmrChangeInfo(null);
    setQuickChats([]);
    setReplayFilterInitial('match');
    setActiveReplayClip(null);
    setScreen('replays');
  }, [hudState.snapshot?.roomId, lastMatchId, screen, sendWs]);

  const viewportMode =
    screen === 'replay_theater'
      ? 'replay'
      : screen === 'garage'
        ? 'garage'
        : screen === 'freeplay'
          ? 'freeplay'
          : screen === 'online'
            ? 'online'
            : 'menu';

  const activeArenaId =
    screen === 'replay_theater' && activeReplayClip ? activeReplayClip.arena : selectedArena;

  const activeMatchId = hudState.snapshot?.roomId ?? lastMatchId;
  const currentMatchHighlightCount = activeMatchId
    ? highlights.filter((c) => c.matchId === activeMatchId).length
    : 0;

  const primaryRank = getRankFromMMR(profile.mmr2v2);
  const lvl = getLevelFromXP(profile.xp);

  const menuButtons: { id: string; label: string; primary?: boolean; action: () => void }[] = [
    {
      id: 'play',
      label: 'PLAY',
      primary: true,
      action: () => setScreen('playlists'),
    },
    {
      id: 'custom',
      label: 'CUSTOM MATCH',
      action: () => {
        sendWs({ type: 'custom:list' });
        setScreen('custom');
      },
    },
    {
      id: 'training',
      label: 'FREE PLAY',
      action: () => setScreen('freeplay'),
    },
    {
      id: 'replays',
      label: highlights.length > 0 ? `HIGHLIGHTS (${highlights.length})` : 'HIGHLIGHTS',
      action: () => {
        setReplayFilterInitial('all');
        setActiveReplayClip(null);
        setScreen('replays');
      },
    },
    {
      id: 'garage',
      label: 'GARAGE',
      action: () => setScreen('garage'),
    },
    {
      id: 'career',
      label: 'PROFILE & RANKS',
      action: () => setScreen('career'),
    },
    {
      id: 'settings',
      label: 'SETTINGS',
      action: () => {
        setAuthError(null);
        setScreen('settings');
      },
    },
    {
      id: 'controls',
      label: 'HOW TO PLAY',
      action: () => setScreen('controls'),
    },
  ];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#080c14]">
      {/* Persistent 3D WebGL Stadium & Car Viewport */}
      <GameViewport
        mode={viewportMode}
        arenaId={activeArenaId}
        loadout={profile.loadout}
        garageTeam={garageTeam}
        playerName={profile.displayName}
        customSettings={customSettings}
        onlineSnapshotRef={onlineSnapshotRef}
        localPlayerId={clientId}
        onSendInput={handleSendInput}
        onHudUpdate={setHudState}
        onMatchFinished={handleMatchFinished}
        onHighlightRecorded={handleHighlightRecorded}
        replayClip={activeReplayClip}
        replayPlayingRef={replayPlayingRef}
        replaySpeedRef={replaySpeedRef}
        replayCameraRef={replayCameraRef}
        replayTimeRef={replayTimeRef}
        onReplayTimeUpdate={setReplayTime}
        resetBallSignal={resetBallSignal}
        defaultBallCam={defaultBallCam}
      />

      {/* Top-Center Live Matchmaking Searching Banner */}
      {searchingState?.searching && screen !== 'online' && screen !== 'freeplay' && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30">
          <div className="rl-slant bg-[#0b1220]/95 border-b-4 border-emerald-400 px-6 py-2.5 shadow-2xl flex items-center gap-4">
            <div className="rl-unslant flex items-center gap-4">
              <div>
                <div className="font-display text-sm font-bold text-white tracking-wider">
                  SEARCHING {searchingState.mode.toUpperCase()} {searchingState.playlist}
                </div>
                <div className="text-[11px] text-emerald-300">
                  {searchingState.playersInQueue} player(s) in queue · {ARENAS[selectedArena].name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  sendWs({ type: 'queue:start_with_bots' });
                }}
                className="px-3 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold rounded cursor-pointer whitespace-nowrap"
              >
                Start Now with Bots
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  sendWs({ type: 'queue:leave' });
                }}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                aria-label="Cancel Search"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Error Toast */}
      {wsError && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-rose-950/95 border border-rose-500 px-4 py-2 rounded text-xs text-rose-100 flex items-center gap-3 shadow-xl">
          <span>{wsError}</span>
          <button type="button" onClick={() => setWsError(null)} className="text-rose-300 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Menu Overlay (Rocket League Left Slanted Stack + Top-Right Player Banner) */}
      {screen === 'menu' && (
        <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-6 md:p-10">
          {/* Top Row: Brand Mark (Left) & Player Rank Banner (Right) */}
          <div className="flex items-start justify-between gap-6">
            <div className="pointer-events-auto">
              <div className="flex items-center gap-3">
                <div className="rl-slant bg-orange-600 px-3 py-1">
                  <span className="rl-unslant block font-display text-xs font-bold tracking-widest text-white">
                    SEASON 1
                  </span>
                </div>
                <span className="text-xs text-slate-300 font-medium">
                  {onlineCount} Online · {ARENAS[selectedArena].name}
                </span>
              </div>
              <h1 className="font-display text-4xl md:text-5xl font-bold italic text-white tracking-tight mt-2 drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
                OCTANE LEAGUE
              </h1>
            </div>

            {/* Top-Right Rocket League Player Banner */}
            <div className="pointer-events-auto flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleMute}
                className="p-2.5 bg-[#0b1220]/90 hover:bg-slate-800 border border-slate-700 rounded text-slate-200 cursor-pointer"
                aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setAuthError(null);
                  setScreen('settings');
                }}
                className="p-2.5 bg-[#0b1220]/90 hover:bg-slate-800 border border-slate-700 rounded text-slate-200 cursor-pointer"
                aria-label="Open Settings"
              >
                <Settings className="w-4 h-4" />
              </button>

              <div className="rl-slant bg-[#0b1220]/92 border-b-4 border-sky-500 px-5 py-2 shadow-xl">
                <div className="rl-unslant flex items-center gap-3">
                  <RankBadge tier={primaryRank.tier} size={34} />
                  <div>
                    <div className="font-display text-sm font-bold text-white leading-tight">
                      {profile.displayName}
                    </div>
                    <div className="text-[11px] text-slate-300 flex items-center gap-2">
                      <span style={{ color: primaryRank.accent }} className="font-semibold">
                        {primaryRank.shortLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">Lvl {lvl.level}</span>
                    </div>
                  </div>
                </div>
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-3 py-2.5 bg-[#0b1220]/90 hover:bg-slate-800 border border-slate-700 rounded text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openSignInModal}
                  className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-500 rounded text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </div>

          {/* Center-Left Rocket League Slanted Menu Stack */}
          <nav className="pointer-events-auto my-auto flex flex-col items-start gap-1.5 max-w-xs">
            {menuButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  btn.action();
                }}
                className={`group rl-slant w-72 px-6 py-2.5 text-left transition-transform duration-150 hover:translate-x-2 cursor-pointer border-l-4 shadow-xl ${
                  btn.primary
                    ? 'bg-orange-600 hover:bg-orange-500 border-amber-300 text-white'
                    : 'bg-[#0b1220]/90 hover:bg-[#162238] border-sky-500 text-slate-100'
                }`}
              >
                <span className="rl-unslant block font-display text-lg font-bold italic tracking-wider whitespace-nowrap">
                  {btn.label}
                </span>
              </button>
            ))}
          </nav>

          {/* Bottom-Left Subtle Arena Switcher Strip */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 bg-[#0b1220]/88 border border-slate-800 p-1 rounded">
              {Object.values(ARENAS).map((arena) => (
                <button
                  key={arena.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setSelectedArena(arena.id);
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    selectedArena === arena.id
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {arena.name}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-300 bg-[#0b1220]/85 px-3 py-1.5 rounded border border-slate-800 hidden md:block">
              Click PLAY for Online Ranked/Casual or FREE PLAY to drive immediately
            </div>
          </div>
        </div>
      )}

      {/* Playlists & Custom Match Drawer */}
      {(screen === 'playlists' || screen === 'custom') && (
        <PlayDrawer
          initialSection={screen === 'custom' ? 'custom' : 'playlists'}
          profile={profile}
          selectedArena={selectedArena}
          customSettings={customSettings}
          lobby={lobby}
          localPlayerId={clientId}
          publicRooms={publicRooms}
          searchingState={searchingState}
          onSelectArena={(a) => {
            setSelectedArena(a);
            setCustomSettings((prev) => ({ ...prev, arena: a }));
          }}
          onFindMatch={(mode, playlist) => {
            sendWs({
              type: 'queue:join',
              mode,
              playlist,
              arena: selectedArena,
            });
          }}
          onStartFreePlay={() => setScreen('freeplay')}
          onCreateCustom={(settings) => {
            setCustomSettings(settings);
            setSelectedArena(settings.arena);
            sendWs({ type: 'custom:create', settings });
          }}
          onJoinCustom={(roomCode) => sendWs({ type: 'custom:join', roomCode })}
          onRefreshRooms={() => sendWs({ type: 'custom:list' })}
          onUpdateLobbySettings={(patch) => sendWs({ type: 'custom:update_settings', settings: patch })}
          onSwitchTeam={() => sendWs({ type: 'custom:switch_team' })}
          onStartCustomMatch={() => sendWs({ type: 'custom:start' })}
          onLeaveLobby={() => {
            sendWs({ type: 'room:leave' });
            setLobby(null);
            setScreen('menu');
          }}
          onClose={() => setScreen('menu')}
        />
      )}

      {/* Garage Vehicle Customizer */}
      {screen === 'garage' && (
        <GaragePanel
          loadout={profile.loadout}
          garageTeam={garageTeam}
          saving={savingLoadout}
          onChangeTeam={setGarageTeam}
          onChangeLoadout={(next) => setProfile((prev) => ({ ...prev, loadout: next }))}
          onSaveAndClose={async () => {
            await handleSaveLoadout(profile.loadout);
            setScreen('menu');
          }}
        />
      )}

      {/* Post-Match Replay Highlight Gallery & 3D Theater */}
      {(screen === 'replays' || screen === 'replay_theater') && (
        <ReplayGalleryPanel
          clips={highlights}
          activeClip={screen === 'replay_theater' ? activeReplayClip : null}
          lastMatchId={lastMatchId}
          initialFilter={replayFilterInitial}
          loading={highlightsLoading}
          error={highlightsError}
          replayPlaying={replayPlaying}
          replaySpeed={replaySpeed}
          replayCamera={replayCamera}
          replayTime={replayTime}
          onSelectClip={handleSelectReplayClip}
          onDeleteClip={handleDeleteHighlight}
          onTogglePlay={handleToggleReplayPlay}
          onSeek={handleSeekReplay}
          onChangeSpeed={handleChangeReplaySpeed}
          onChangeCamera={handleChangeReplayCamera}
          onCloseGallery={() => {
            setActiveReplayClip(null);
            setScreen('menu');
          }}
          onOpenFreePlay={() => {
            setActiveReplayClip(null);
            setScreen('freeplay');
          }}
        />
      )}

      {/* Career & Competitive Rankings */}
      {screen === 'career' && (
        <CareerRankPanel
          profile={profile}
          isSignedIn={Boolean(user)}
          onSignIn={openSignInModal}
          onUpdateName={(name) => void handleUpdateUsername(name)}
          onClose={() => setScreen('menu')}
        />
      )}

      {/* Settings (Username, Auth Providers & Preferences) */}
      {screen === 'settings' && (
        <SettingsPanel
          profile={profile}
          isSignedIn={Boolean(user)}
          authProviderName={getAuthProviderName(user)}
          authError={authError}
          authBusy={authBusy}
          muted={muted}
          defaultBallCam={defaultBallCam}
          selectedArena={selectedArena}
          onUpdateUsername={handleUpdateUsername}
          onSignInGoogle={handleSignInGoogle}
          onSignInFacebook={handleSignInFacebook}
          onSignOut={handleSignOut}
          onToggleMute={toggleMute}
          onChangeDefaultBallCam={handleChangeDefaultBallCam}
          onChangeArena={setSelectedArena}
          onClose={() => setScreen('menu')}
        />
      )}

      {/* Quick Sign-In Provider Modal (Google & Facebook) */}
      {showAuthModal && !user && (
        <div className="fixed inset-0 z-30 bg-[#05080f]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0b1220] border border-slate-700 rounded-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="font-display text-xl font-bold italic text-white">SIGN IN TO OCTANE LEAGUE</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Save your username, MMR ranks, and garage presets to the cloud.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                aria-label="Close Sign In"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignInGoogle()}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 text-sm font-semibold rounded flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
                </svg>
                <span>Continue with Google</span>
              </button>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignInFacebook()}
                className="w-full py-2.5 px-4 bg-[#1877F2] hover:bg-[#166fe5] disabled:opacity-60 text-white text-sm font-semibold rounded flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
              >
                <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M22 12.07C22 6.51 17.52 2 12 2S2 6.51 2 12.07c0 5.02 3.66 9.18 8.44 9.93v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.44 2.9h-2.34V22c4.78-.75 8.43-4.91 8.43-9.93Z" />
                </svg>
                <span>Continue with Facebook</span>
              </button>
            </div>

            {authError && (
              <div className="p-3 bg-rose-950/70 border border-rose-700/70 rounded text-xs text-rose-200 leading-relaxed">
                {authError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* How To Play / Controls Modal */}
      {screen === 'controls' && (
        <div className="fixed inset-0 z-30 bg-[#05080f]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0b1220] border border-slate-700 rounded-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-orange-400" />
                <h2 className="font-display text-2xl font-bold italic text-white">CONTROLS & MECHANICS</h2>
              </div>
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {[
                { key: 'W / S or ↑ / ↓', desc: 'Drive Forward / Reverse (Air Pitch)' },
                { key: 'A / D or ← / →', desc: 'Steer Left / Right (Air Yaw)' },
                { key: 'Shift, Left Click or J', desc: 'Rocket Boost (Ground & Aerials)' },
                { key: 'Space or Right Click', desc: 'Jump / Double-Jump / Dodge Flip' },
                { key: 'F or K', desc: 'Powerslide Drift for Sharp Turns' },
                { key: 'Q / E', desc: 'Air Roll Left / Right' },
                { key: 'C or Y', desc: 'Toggle Ball Cam / Car Cam' },
                { key: '1–4 (or T)', desc: 'In-Game Quick Chat Overlay' },
                { key: 'R (Free Play)', desc: 'Reset Ball & Car to Kickoff' },
              ].map((item) => (
                <div key={item.key} className="p-3 bg-slate-900/70 border border-slate-800 rounded">
                  <div className="font-mono-num text-xs font-bold text-amber-400">{item.key}</div>
                  <div className="text-xs text-slate-300 mt-1">{item.desc}</div>
                </div>
              ))}
            </div>

            <div className="text-xs text-slate-400 leading-relaxed">
              Tip: Hold <span className="text-slate-200 font-semibold">W</span> and press{' '}
              <span className="text-slate-200 font-semibold">Space</span> twice quickly to perform a forward Dodge Flip for rapid kickoff speed and power shots. Drive fast up the curved arena corners to center passes or clear off the wall!
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className="px-5 py-2 bg-orange-600 hover:bg-orange-500 text-white font-display font-bold text-sm rounded cursor-pointer"
              >
                GOT IT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Match HUD (Online & Free Play) */}
      {(screen === 'freeplay' || screen === 'online') && (
        <MatchHud
          boost={hudState.boost}
          speedKph={hudState.speedKph}
          ballCam={hudState.ballCam}
          supersonic={hudState.supersonic}
          snapshot={hudState.snapshot}
          localPlayerId={screen === 'freeplay' ? 'local-fp' : clientId}
          isFreePlay={screen === 'freeplay'}
          mmrChangeInfo={mmrChangeInfo}
          quickChats={quickChats}
          matchHighlightCount={currentMatchHighlightCount}
          onWatchHighlights={handleWatchHighlightsFromMatch}
          onSendQuickChat={handleSendQuickChat}
          onResetBall={() => setResetBallSignal((n) => n + 1)}
          onLeaveMatch={() => {
            if (screen === 'online') {
              sendWs({ type: 'room:leave' });
              onlineSnapshotRef.current = null;
            }
            setMmrChangeInfo(null);
            setQuickChats([]);
            setScreen('menu');
          }}
          onPlayAgain={() => {
            if (screen === 'online') {
              const lastSnap = onlineSnapshotRef.current;
              sendWs({ type: 'room:leave' });
              onlineSnapshotRef.current = null;
              setMmrChangeInfo(null);
              if (lastSnap && (lastSnap.mode === 'casual' || lastSnap.mode === 'ranked')) {
                sendWs({
                  type: 'queue:join',
                  mode: lastSnap.mode,
                  playlist: lastSnap.playlist,
                  arena: selectedArena,
                });
                setScreen('playlists');
              } else {
                setScreen('custom');
              }
            } else {
              setResetBallSignal((n) => n + 1);
            }
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
