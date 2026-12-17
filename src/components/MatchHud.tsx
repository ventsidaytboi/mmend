import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, RotateCcw, LogOut, Pause, Video, Play, MessageSquare, Film } from 'lucide-react';
import type { MatchSnapshot, QuickChatMessage } from '../game/types.ts';
import { ARENAS, QUICK_CHAT_GROUPS } from '../game/types.ts';
import { soundEngine } from '../audio/soundEngine.ts';

interface MatchHudProps {
  boost: number;
  speedKph: number;
  ballCam: boolean;
  supersonic: boolean;
  snapshot: MatchSnapshot | null;
  localPlayerId: string;
  isFreePlay: boolean;
  mmrChangeInfo: { delta: number; xp: number } | null;
  quickChats: QuickChatMessage[];
  matchHighlightCount?: number;
  onWatchHighlights?: () => void;
  onSendQuickChat: (text: string) => void;
  onResetBall: () => void;
  onLeaveMatch: () => void;
  onPlayAgain: () => void;
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const MatchHud: React.FC<MatchHudProps> = ({
  boost,
  speedKph,
  ballCam,
  supersonic,
  snapshot,
  localPlayerId,
  isFreePlay,
  mmrChangeInfo,
  quickChats,
  matchHighlightCount = 0,
  onWatchHighlights,
  onSendQuickChat,
  onResetBall,
  onLeaveMatch,
  onPlayAgain,
}) => {
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [activeGroupKey, setActiveGroupKey] = useState<1 | 2 | 3 | 4 | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoCloseRef = useRef<number | undefined>(undefined);
  const lastSendRef = useRef<number>(0);

  const activeGroupRef = useRef<1 | 2 | 3 | 4 | null>(null);
  activeGroupRef.current = activeGroupKey;
  const chatOpenRef = useRef<boolean>(false);
  chatOpenRef.current = chatMenuOpen;
  const pausedRef = useRef<boolean>(false);
  pausedRef.current = paused;

  const scheduleAutoClose = () => {
    window.clearTimeout(autoCloseRef.current);
    autoCloseRef.current = window.setTimeout(() => {
      setActiveGroupKey(null);
      setChatMenuOpen(false);
    }, 4500);
  };

  const triggerPhrase = (phrase: string) => {
    const now = Date.now();
    if (now - lastSendRef.current < 400) return;
    lastSendRef.current = now;
    onSendQuickChat(phrase);
    soundEngine.playQuickChat();
    setActiveGroupKey(null);
    setChatMenuOpen(false);
    window.clearTimeout(autoCloseRef.current);
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Escape') {
        if (chatOpenRef.current || activeGroupRef.current !== null) {
          setActiveGroupKey(null);
          setChatMenuOpen(false);
          window.clearTimeout(autoCloseRef.current);
          return;
        }
        setPaused((p) => !p);
        return;
      }

      if (pausedRef.current) return;

      if (e.code === 'KeyT') {
        if (chatOpenRef.current || activeGroupRef.current !== null) {
          setActiveGroupKey(null);
          setChatMenuOpen(false);
          window.clearTimeout(autoCloseRef.current);
        } else {
          setChatMenuOpen(true);
          setActiveGroupKey(null);
          scheduleAutoClose();
        }
        return;
      }

      let num: 1 | 2 | 3 | 4 | null = null;
      if (e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1') num = 1;
      else if (e.key === '2' || e.code === 'Digit2' || e.code === 'Numpad2') num = 2;
      else if (e.key === '3' || e.code === 'Digit3' || e.code === 'Numpad3') num = 3;
      else if (e.key === '4' || e.code === 'Digit4' || e.code === 'Numpad4') num = 4;

      if (num !== null) {
        const curGroup = activeGroupRef.current;
        if (curGroup === null) {
          setChatMenuOpen(true);
          setActiveGroupKey(num);
          soundEngine.playUiClick();
          scheduleAutoClose();
        } else {
          const grp = QUICK_CHAT_GROUPS.find((g) => g.key === curGroup);
          if (grp) {
            triggerPhrase(grp.phrases[num - 1]);
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(autoCloseRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const visibleChats = quickChats.filter((m) => nowMs - m.timestamp < 7500).slice(-5);
  const selectedGroup = activeGroupKey
    ? QUICK_CHAT_GROUPS.find((g) => g.key === activeGroupKey) ?? null
    : null;

  const blueScore = snapshot?.scores[0] ?? 0;
  const orangeScore = snapshot?.scores[1] ?? 0;
  const isOvertime = (snapshot?.overtimeElapsed ?? 0) > 0;
  const clockText = isFreePlay
    ? 'FREE PLAY'
    : isOvertime
      ? `+${formatClock(snapshot?.overtimeElapsed ?? 0)}`
      : snapshot?.settings.durationSeconds === 0
        ? 'UNLIMITED'
        : formatClock(snapshot?.timeRemaining ?? 0);

  // Boost SVG arc calculations (radius 54, 240-degree sweep)
  const r = 52;
  const circ = 2 * Math.PI * r;
  const arcFraction = 0.72;
  const maxDash = circ * arcFraction;
  const fillDash = maxDash * (Math.max(0, Math.min(100, boost)) / 100);

  const arenaName = snapshot ? ARENAS[snapshot.settings.arena].name : 'DFH Stadium';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Top-Center Rocket League Scoreboard */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-0">
        {/* Blue Score */}
        <div className="rl-slant bg-[#1e3a8a]/90 border-b-4 border-blue-400 px-6 py-1.5 min-w-[74px] text-center shadow-lg">
          <div className="rl-unslant font-mono-num text-3xl font-bold text-white leading-none">
            {blueScore}
          </div>
        </div>

        {/* Center Clock */}
        <div className="rl-slant bg-[#0b1120]/95 border-b-4 border-slate-500 px-6 py-1.5 min-w-[132px] text-center shadow-lg mx-1">
          <div className="rl-unslant">
            <div className={`font-mono-num text-2xl font-bold leading-none ${isOvertime ? 'text-amber-400' : 'text-slate-100'}`}>
              {clockText}
            </div>
            <div className="text-[10px] text-slate-400 tracking-wider mt-0.5 truncate">
              {isOvertime ? 'OVERTIME' : arenaName}
            </div>
          </div>
        </div>

        {/* Orange Score */}
        <div className="rl-slant bg-[#9a3412]/90 border-b-4 border-orange-400 px-6 py-1.5 min-w-[74px] text-center shadow-lg">
          <div className="rl-unslant font-mono-num text-3xl font-bold text-white leading-none">
            {orangeScore}
          </div>
        </div>
      </div>

      {/* Top-Left Compact Pause, Quick Chat & Reset Buttons */}
      <div className="absolute top-3 left-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="px-3 py-1.5 bg-[#0b1120]/85 hover:bg-[#1e293b] border border-slate-700 text-slate-200 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <Pause className="w-3.5 h-3.5" />
          <span>Menu [ESC]</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (chatMenuOpen || activeGroupKey !== null) {
              setChatMenuOpen(false);
              setActiveGroupKey(null);
              window.clearTimeout(autoCloseRef.current);
            } else {
              setChatMenuOpen(true);
              setActiveGroupKey(null);
              scheduleAutoClose();
            }
          }}
          className={`px-3 py-1.5 border text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            chatMenuOpen || activeGroupKey !== null
              ? 'bg-sky-700/90 border-sky-400 text-white'
              : 'bg-[#0b1120]/85 hover:bg-[#1e293b] border-slate-700 text-slate-200'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat [1–4]</span>
        </button>
        {isFreePlay && (
          <button
            type="button"
            onClick={onResetBall}
            className="px-3 py-1.5 bg-[#0b1120]/85 hover:bg-[#1e293b] border border-slate-700 text-amber-300 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset [R]</span>
          </button>
        )}
      </div>

      {/* Top-Left Rocket League Quick Chat Feed & Hotkey Picker */}
      <div className="absolute top-14 left-4 w-72 space-y-2 z-20">
        {visibleChats.length > 0 && (
          <div className="bg-[#080d18]/80 border border-slate-800/80 rounded px-3 py-2 space-y-1 shadow-lg">
            {visibleChats.map((msg) => (
              <div key={msg.id} className="text-xs leading-snug break-words">
                <span className={`font-bold ${msg.team === 0 ? 'text-blue-400' : 'text-orange-400'}`}>
                  {msg.senderName}
                </span>
                <span className="text-slate-400">: </span>
                <span className="text-slate-100 font-medium">{msg.text}</span>
              </div>
            ))}
          </div>
        )}

        {(chatMenuOpen || selectedGroup) && (
          <div className="bg-[#0b1220]/95 border border-sky-500/60 rounded p-2.5 shadow-2xl pointer-events-auto">
            <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1.5 mb-1.5 border-b border-slate-800">
              <span className="font-display font-bold text-sky-300 tracking-wide">
                {selectedGroup ? `${selectedGroup.key}. ${selectedGroup.label.toUpperCase()}` : 'QUICK CHAT'}
              </span>
              {selectedGroup ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroupKey(null);
                    scheduleAutoClose();
                  }}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Back
                </button>
              ) : (
                <span>Press 1–4</span>
              )}
            </div>

            {!selectedGroup ? (
              <div className="grid grid-cols-1 gap-1">
                {QUICK_CHAT_GROUPS.map((grp) => (
                  <button
                    key={grp.key}
                    type="button"
                    onClick={() => {
                      setActiveGroupKey(grp.key);
                      soundEngine.playUiClick();
                      scheduleAutoClose();
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-900/90 hover:bg-slate-800 border border-slate-800 rounded text-left text-xs text-slate-100 flex items-center justify-between cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] font-bold text-amber-400">[{grp.key}]</span>
                      <span className="font-semibold">{grp.label}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 truncate max-w-[110px]">
                      {grp.phrases[0]}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1">
                {selectedGroup.phrases.map((phrase, idx) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => triggerPhrase(phrase)}
                    className="w-full px-2.5 py-1.5 bg-slate-900/90 hover:bg-sky-700/80 border border-slate-800 rounded text-left text-xs text-white flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <span className="font-mono-num text-[11px] font-bold text-amber-400">[{idx + 1}]</span>
                    <span className="font-semibold">{phrase}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Compact Event Feed */}
      {snapshot && snapshot.events.length > 0 && (
        <div className="absolute top-3 right-4 flex flex-col items-end gap-1.5 max-w-xs">
          {snapshot.events.slice(0, 4).map((ev) => (
            <div
              key={ev.id}
              className="px-3 py-1 bg-[#0b1120]/85 border border-slate-700/80 text-xs font-semibold text-slate-100 rounded shadow"
            >
              <span className={ev.team === 0 ? 'text-blue-400' : ev.team === 1 ? 'text-orange-400' : 'text-amber-300'}>
                {ev.text}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Center Kickoff Countdown */}
      {snapshot && snapshot.phase === 'countdown' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="font-display text-8xl font-bold italic text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
              {snapshot.countdownTimer > 0.4 ? Math.ceil(snapshot.countdownTimer) : 'GO!'}
            </div>
          </div>
        </div>
      )}

      {/* Center Goal Celebration Banner */}
      {snapshot && snapshot.phase === 'goal_scored' && snapshot.lastGoal && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 w-full max-w-xl px-4">
          <div
            className={`rl-slant py-4 px-8 border-b-4 shadow-2xl text-center ${
              snapshot.lastGoal.scoringTeam === 0
                ? 'bg-blue-900/90 border-blue-400'
                : 'bg-orange-900/90 border-orange-400'
            }`}
          >
            <div className="rl-unslant">
              <div className="font-display text-4xl font-bold italic text-white tracking-wide">
                {snapshot.lastGoal.isOwnGoal && !snapshot.lastGoal.scorerId
                  ? 'OWN GOAL!'
                  : `${snapshot.lastGoal.scorerName} SCORED!`}
              </div>
              <div className="text-sm text-slate-200 mt-1 flex items-center justify-center gap-3 font-mono-num">
                <span>{snapshot.lastGoal.speedKph} KPH</span>
                {snapshot.lastGoal.isOwnGoal && snapshot.lastGoal.ownGoalBy && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Own Goal: {snapshot.lastGoal.ownGoalBy} ({snapshot.lastGoal.scoringTeam === 0 ? 'Blue +1' : 'Orange +1'})
                    </span>
                  </>
                )}
                {snapshot.lastGoal.assisterName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Assist: {snapshot.lastGoal.assisterName}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left Ball Cam & Quick Controls */}
      <div className="absolute bottom-4 left-4 space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#0b1120]/85 border border-slate-700/80 rounded">
          <Video className={`w-4 h-4 ${ballCam ? 'text-sky-400' : 'text-slate-400'}`} />
          <span className="font-display text-xs font-bold tracking-wider text-slate-100">
            {ballCam ? 'BALL CAM [C]' : 'CAR CAM [C]'}
          </span>
        </div>
        <div className="text-[11px] text-slate-300 bg-[#0b1120]/75 px-3 py-1.5 rounded border border-slate-800/80 hidden md:block">
          WASD Drive · Space / Right-Click Jump & Dodge · Shift / Left-Click Boost · F Drift · Q/E Air Roll · 1–4 Quick Chat
        </div>
      </div>

      {/* Bottom-Right Iconic Rocket League Radial Boost Gauge */}
      <div className="absolute bottom-4 right-5 flex items-end gap-3">
        <div className="text-right mb-3 hidden sm:block">
          <div className="font-mono-num text-xl font-bold text-slate-100 leading-none">
            {speedKph} <span className="text-xs text-slate-400">KPH</span>
          </div>
          {supersonic && (
            <div className="font-display text-xs font-bold italic text-sky-400 tracking-wider mt-1">
              SUPERSONIC
            </div>
          )}
        </div>

        <div className="relative w-32 h-32 flex items-center justify-center">
          <svg className="w-full h-full -rotate-[220deg]" viewBox="0 0 128 128">
            <circle
              cx="64"
              cy="64"
              r={r}
              fill="rgba(8, 12, 20, 0.84)"
              stroke="rgba(51, 65, 85, 0.65)"
              strokeWidth="10"
              strokeDasharray={`${maxDash} ${circ}`}
              strokeLinecap="round"
            />
            <circle
              cx="64"
              cy="64"
              r={r}
              fill="none"
              stroke={boost > 75 ? '#fbbf24' : boost > 30 ? '#f97316' : '#ef4444'}
              strokeWidth="10"
              strokeDasharray={`${fillDash} ${circ}`}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono-num text-3xl font-bold text-white leading-none">
              {boost}
            </span>
            <span className="font-display text-[10px] font-semibold tracking-widest text-amber-400 mt-0.5">
              BOOST
            </span>
          </div>
        </div>
      </div>

      {/* Post-Match Winner Podium & Scoreboard */}
      {snapshot && snapshot.phase === 'finished' && (
        <div className="fixed inset-0 bg-[#05080f]/85 flex items-center justify-center p-4 pointer-events-auto z-30">
          <div className="w-full max-w-3xl bg-[#0f172a] border border-slate-700 rounded-md overflow-hidden shadow-2xl">
            <div
              className={`px-6 py-5 border-b border-slate-700 flex items-center justify-between ${
                snapshot.winnerTeam === 0 ? 'bg-blue-950/70' : 'bg-orange-950/70'
              }`}
            >
              <div>
                <h2 className="font-display text-3xl font-bold italic text-white">
                  {snapshot.winnerTeam === 0 ? 'BLUE TEAM WINS' : 'ORANGE TEAM WINS'}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {ARENAS[snapshot.settings.arena].name} · {snapshot.playlist.toUpperCase()} {snapshot.mode.toUpperCase()}
                </p>
              </div>
              <div className="font-mono-num text-4xl font-bold text-white">
                <span className="text-blue-400">{snapshot.scores[0]}</span>
                <span className="text-slate-500 mx-2">-</span>
                <span className="text-orange-400">{snapshot.scores[1]}</span>
              </div>
            </div>

            {mmrChangeInfo && (
              <div className="px-6 py-3 bg-[#1e293b]/80 border-b border-slate-700 flex items-center justify-between text-sm">
                <div className="flex items-center gap-4">
                  <span className="text-slate-300 font-medium">Match Rewards</span>
                  <span className="font-mono-num font-bold text-amber-400">+{mmrChangeInfo.xp} XP</span>
                </div>
                {mmrChangeInfo.delta !== 0 && (
                  <div className={`font-mono-num font-bold ${mmrChangeInfo.delta > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {mmrChangeInfo.delta > 0 ? `+${mmrChangeInfo.delta}` : mmrChangeInfo.delta} MMR
                  </div>
                )}
              </div>
            )}

            <div className="p-6 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-slate-400 border-b border-slate-800">
                    <th className="pb-2">Player</th>
                    <th className="pb-2 text-right">Score</th>
                    <th className="pb-2 text-right">Goals</th>
                    <th className="pb-2 text-right">Assists</th>
                    <th className="pb-2 text-right">Saves</th>
                    <th className="pb-2 text-right">Shots</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {snapshot.cars
                    .slice()
                    .sort((a, b) => b.score - a.score)
                    .map((c) => (
                      <tr
                        key={c.id}
                        className={c.id === localPlayerId ? 'bg-slate-800/50 font-semibold' : ''}
                      >
                        <td className="py-2.5 flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-xs ${
                              c.team === 0 ? 'bg-blue-500' : 'bg-orange-500'
                            }`}
                          />
                          <span className="text-slate-100">{c.name}</span>
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-slate-200">{c.score}</td>
                        <td className="py-2.5 text-right font-mono-num text-slate-200">{c.goals}</td>
                        <td className="py-2.5 text-right font-mono-num text-slate-200">{c.assists}</td>
                        <td className="py-2.5 text-right font-mono-num text-slate-200">{c.saves}</td>
                        <td className="py-2.5 text-right font-mono-num text-slate-200">{c.shots}</td>
                      </tr>
                    ))}
                </tbody>
              </table>

              <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
                {onWatchHighlights && matchHighlightCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onWatchHighlights();
                    }}
                    className="px-4 py-2 bg-sky-700 hover:bg-sky-600 text-white text-sm font-semibold rounded flex items-center gap-2 transition-colors cursor-pointer mr-auto whitespace-nowrap"
                  >
                    <Film className="w-4 h-4" />
                    <span>Watch Highlights ({matchHighlightCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveMatch}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  Main Menu
                </button>
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="px-5 py-2 bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  Find Next Match
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ESC Pause Menu */}
      {paused && (!snapshot || snapshot.phase !== 'finished') && (
        <div className="fixed inset-0 bg-[#05080f]/75 flex items-center justify-center p-4 pointer-events-auto z-30">
          <div className="w-full max-w-sm bg-[#0f172a] border border-slate-700 rounded-md p-6 space-y-3 shadow-2xl">
            <h2 className="font-display text-2xl font-bold italic text-white mb-4">MATCH PAUSED</h2>
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white font-semibold text-sm rounded flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Resume Match</span>
            </button>
            {isFreePlay && (
              <button
                type="button"
                onClick={() => {
                  onResetBall();
                  setPaused(false);
                }}
                className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm rounded flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Ball & Position</span>
              </button>
            )}
            {onWatchHighlights && matchHighlightCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setPaused(false);
                  onWatchHighlights();
                }}
                className="w-full py-2.5 px-4 bg-sky-700/90 hover:bg-sky-600 text-white font-semibold text-sm rounded flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Film className="w-4 h-4" />
                <span>Watch Highlights ({matchHighlightCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm rounded flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{muted ? 'Unmute Audio' : 'Mute Audio'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPaused(false);
                onLeaveMatch();
              }}
              className="w-full py-2.5 px-4 bg-rose-900/70 hover:bg-rose-800 text-rose-100 font-semibold text-sm rounded flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Leave Match</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
