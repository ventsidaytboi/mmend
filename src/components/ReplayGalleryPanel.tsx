import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Target,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine.ts';
import type { HighlightClip, ReplayCameraMode } from '../game/types.ts';
import { ARENAS } from '../game/types.ts';

type FilterTab = 'all' | 'goals' | 'saves' | 'match';

interface ReplayGalleryPanelProps {
  clips: HighlightClip[];
  activeClip: HighlightClip | null;
  lastMatchId: string | null;
  initialFilter?: FilterTab;
  loading?: boolean;
  error?: string | null;
  replayPlaying: boolean;
  replaySpeed: number;
  replayCamera: ReplayCameraMode;
  replayTime: number;
  onSelectClip: (clip: HighlightClip | null) => void;
  onDeleteClip: (clipId: string) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onChangeSpeed: (speed: number) => void;
  onChangeCamera: (cam: ReplayCameraMode) => void;
  onCloseGallery: () => void;
  onOpenFreePlay: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5] as const;

const CAMERA_OPTIONS: { id: ReplayCameraMode; label: string }[] = [
  { id: 'director', label: 'Director' },
  { id: 'ball', label: 'Ball Cam' },
  { id: 'goal', label: 'Goal Cam' },
  { id: 'orbit', label: 'Orbit' },
];

function formatRelativeDate(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getKindMeta(kind: HighlightClip['kind']): {
  label: string;
  accentText: string;
  accentBar: string;
} {
  if (kind === 'save') {
    return {
      label: 'CLUTCH SAVE',
      accentText: 'text-emerald-400',
      accentBar: 'bg-emerald-500',
    };
  }
  if (kind === 'own_goal') {
    return {
      label: 'OWN GOAL',
      accentText: 'text-rose-400',
      accentBar: 'bg-rose-500',
    };
  }
  return {
    label: 'GOAL',
    accentText: 'text-amber-400',
    accentBar: 'bg-amber-500',
  };
}

const PitchTrajectoryPreview: React.FC<{ clip: HighlightClip }> = ({ clip }) => {
  const frames = clip.frames;
  const strokeColor =
    clip.kind === 'save'
      ? '#34d399'
      : clip.team === 0
        ? '#38bdf8'
        : '#f97316';

  const points = useMemo(() => {
    if (frames.length === 0) return '';
    return frames
      .filter((_, idx) => idx % 2 === 0 || idx === frames.length - 1)
      .map((f) => `${f.bz.toFixed(1)},${f.bx.toFixed(1)}`)
      .join(' ');
  }, [frames]);

  const peakFrame = useMemo(() => {
    if (frames.length === 0) return null;
    return frames.find((f) => f.t >= clip.peakTime) ?? frames[frames.length - 1];
  }, [frames, clip.peakTime]);

  const startFrame = frames[0] ?? null;

  return (
    <svg
      viewBox="-84 -54 168 108"
      className="w-full h-36 bg-[#070c16] block border-b border-slate-800/90"
      aria-hidden="true"
    >
      {/* Turf Stripes */}
      <rect x="-74" y="-50" width="148" height="100" rx="6" fill="#0d1726" stroke="#1e293b" strokeWidth="1.5" />
      <line x1="-37" y1="-50" x2="-37" y2="50" stroke="#132033" strokeWidth="1" />
      <line x1="0" y1="-50" x2="0" y2="50" stroke="#1e3148" strokeWidth="1.2" />
      <line x1="37" y1="-50" x2="37" y2="50" stroke="#132033" strokeWidth="1" />
      <circle cx="0" cy="0" r="15" fill="none" stroke="#1e3148" strokeWidth="1.2" />

      {/* Penalty Boxes */}
      <rect x="-74" y="-22" width="18" height="44" fill="none" stroke="#1e3a5f" strokeWidth="1" />
      <rect x="56" y="-22" width="18" height="44" fill="none" stroke="#4c2817" strokeWidth="1" />

      {/* Blue Goal (Left, z = -74) & Orange Goal (Right, z = +74) */}
      <rect x="-81" y="-13" width="7" height="26" fill="rgba(37, 99, 235, 0.25)" stroke="#3b82f6" strokeWidth="1.4" />
      <rect x="74" y="-13" width="7" height="26" fill="rgba(249, 115, 22, 0.25)" stroke="#f97316" strokeWidth="1.4" />

      {/* Ball Trajectory */}
      {points && (
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.9"
          points={points}
        />
      )}

      {/* Start Dot */}
      {startFrame && (
        <circle cx={startFrame.bz} cy={startFrame.bx} r="2.2" fill="#94a3b8" />
      )}

      {/* Peak Highlight Moment Marker */}
      {peakFrame && (
        <g>
          <circle
            cx={peakFrame.bz}
            cy={peakFrame.bx}
            r="6.2"
            fill={strokeColor}
            fillOpacity="0.22"
            stroke={strokeColor}
            strokeWidth="1.4"
          />
          <circle cx={peakFrame.bz} cy={peakFrame.bx} r="2.6" fill="#ffffff" />
        </g>
      )}
    </svg>
  );
};

export const ReplayGalleryPanel: React.FC<ReplayGalleryPanelProps> = ({
  clips,
  activeClip,
  lastMatchId,
  initialFilter = 'all',
  loading = false,
  error = null,
  replayPlaying,
  replaySpeed,
  replayCamera,
  replayTime,
  onSelectClip,
  onDeleteClip,
  onTogglePlay,
  onSeek,
  onChangeSpeed,
  onChangeCamera,
  onCloseGallery,
  onOpenFreePlay,
}) => {
  const [filter, setFilter] = useState<FilterTab>(initialFilter);
  const [muted, setMuted] = useState(soundEngine.isMuted());

  const hasMatchClips = useMemo(
    () => Boolean(lastMatchId && clips.some((c) => c.matchId === lastMatchId)),
    [clips, lastMatchId]
  );

  useEffect(() => {
    if (initialFilter === 'match' && hasMatchClips) {
      setFilter('match');
    } else if (initialFilter === 'match' && !hasMatchClips) {
      setFilter('all');
    } else {
      setFilter(initialFilter);
    }
  }, [initialFilter, hasMatchClips]);

  const filteredClips = useMemo(() => {
    return clips.filter((c) => {
      if (filter === 'goals') return c.kind === 'goal' || c.kind === 'own_goal';
      if (filter === 'saves') return c.kind === 'save';
      if (filter === 'match' && lastMatchId) return c.matchId === lastMatchId;
      return true;
    });
  }, [clips, filter, lastMatchId]);

  // Keyboard shortcuts inside theater mode
  useEffect(() => {
    if (!activeClip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Escape') {
        e.preventDefault();
        soundEngine.playUiClick();
        onSelectClip(null);
      } else if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        onSeek(0);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        onSeek(Math.max(0, replayTime - 0.5));
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        onSeek(Math.min(activeClip.duration, replayTime + 0.5));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeClip, onSeek, onSelectClip, onTogglePlay, replayTime]);

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  // Theater Mode Overlay (over live 3D GameViewport)
  if (activeClip) {
    const kindMeta = getKindMeta(activeClip.kind);
    const clipList = filteredClips.length > 0 ? filteredClips : clips;
    const curIndex = clipList.findIndex((c) => c.id === activeClip.id);
    const hasPrev = clipList.length > 1;
    const showPeakBanner =
      replayTime >= activeClip.peakTime - 0.1 && replayTime <= activeClip.peakTime + 1.55;
    const peakPct = Math.max(
      0,
      Math.min(100, (activeClip.peakTime / Math.max(0.1, activeClip.duration)) * 100)
    );

    const stepClip = (dir: -1 | 1) => {
      if (clipList.length <= 1) return;
      soundEngine.playUiClick();
      const idx = curIndex >= 0 ? curIndex : 0;
      const nextIdx = (idx + dir + clipList.length) % clipList.length;
      onSelectClip(clipList[nextIdx]);
    };

    return (
      <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-4 md:p-6">
        {/* Top Broadcast Bar */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onSelectClip(null);
              }}
              className="px-3.5 py-2 bg-[#080d18]/90 hover:bg-slate-800 border border-slate-700 text-slate-100 text-xs font-semibold rounded flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Gallery [ESC]</span>
            </button>

            {hasPrev && (
              <div className="flex items-center bg-[#080d18]/90 border border-slate-700 rounded overflow-hidden">
                <button
                  type="button"
                  onClick={() => stepClip(-1)}
                  className="p-2 hover:bg-slate-800 text-slate-200 cursor-pointer"
                  aria-label="Previous Highlight"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 font-mono-num text-xs text-slate-300">
                  {(curIndex >= 0 ? curIndex : 0) + 1} / {clipList.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepClip(1)}
                  className="p-2 hover:bg-slate-800 text-slate-200 cursor-pointer"
                  aria-label="Next Highlight"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Center Replay Broadcast Scoreboard */}
          <div className="flex items-center gap-0">
            <div className="rl-slant bg-[#1e3a8a]/90 border-b-4 border-blue-400 px-5 py-1.5 min-w-[64px] text-center shadow-lg">
              <div className="rl-unslant font-mono-num text-2xl font-bold text-white leading-none">
                {activeClip.scoreBlue}
              </div>
            </div>

            <div className="rl-slant bg-[#0b1120]/95 border-b-4 border-slate-500 px-5 py-1.5 min-w-[164px] text-center shadow-lg mx-1">
              <div className="rl-unslant">
                <div className={`font-display text-sm font-bold tracking-wider leading-none ${kindMeta.accentText}`}>
                  REPLAY · {kindMeta.label}
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                  {ARENAS[activeClip.arena].name}
                </div>
              </div>
            </div>

            <div className="rl-slant bg-[#9a3412]/90 border-b-4 border-orange-400 px-5 py-1.5 min-w-[64px] text-center shadow-lg">
              <div className="rl-unslant font-mono-num text-2xl font-bold text-white leading-none">
                {activeClip.scoreOrange}
              </div>
            </div>
          </div>

          {/* Right Info & Mute */}
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="hidden sm:block bg-[#080d18]/90 border border-slate-700 rounded px-3.5 py-1.5 text-right">
              <div className="font-display text-xs font-bold text-white truncate max-w-[200px]">
                {activeClip.title}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {activeClip.speedKph} KPH · {activeClip.playlist.toUpperCase()}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleMute}
              className="p-2.5 bg-[#080d18]/90 hover:bg-slate-800 border border-slate-700 rounded text-slate-200 cursor-pointer"
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Center Peak Moment Callout */}
        {showPeakBanner && (
          <div className="mx-auto w-full max-w-lg px-4">
            <div
              className={`rl-slant py-3 px-6 border-b-4 shadow-2xl text-center ${
                activeClip.kind === 'save'
                  ? 'bg-emerald-950/90 border-emerald-400'
                  : activeClip.team === 0
                    ? 'bg-blue-950/90 border-blue-400'
                    : 'bg-orange-950/90 border-orange-400'
              }`}
            >
              <div className="rl-unslant">
                <div className="font-display text-3xl font-bold italic text-white tracking-wide">
                  {activeClip.kind === 'save'
                    ? 'WHAT A SAVE!'
                    : activeClip.kind === 'own_goal'
                      ? 'OWN GOAL!'
                      : 'GOAL!'}
                </div>
                <div className="text-xs text-slate-200 mt-1 flex items-center justify-center gap-2 font-mono-num">
                  <span>{activeClip.playerName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeClip.speedKph} KPH</span>
                  {activeClip.assisterName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Assist: {activeClip.assisterName}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Scrubber, Playback Speed & Camera Selector */}
        <div className="pointer-events-auto w-full max-w-4xl mx-auto bg-[#080d18]/92 border border-slate-700/80 rounded-md px-4 py-3 space-y-2.5 shadow-2xl">
          {/* Scrubber Row */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onTogglePlay}
              className="p-2 bg-orange-600 hover:bg-orange-500 text-white rounded cursor-pointer transition-colors shrink-0"
              aria-label={replayPlaying ? 'Pause Replay' : 'Play Replay'}
            >
              {replayPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onSeek(0)}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer transition-colors shrink-0"
              aria-label="Restart Clip"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <div className="relative flex-1 flex items-center">
              <div
                className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-amber-400 pointer-events-none z-10"
                style={{ left: `${peakPct}%` }}
                title="Peak Highlight Moment"
              />
              <input
                type="range"
                min={0}
                max={activeClip.duration}
                step={0.02}
                value={Math.min(activeClip.duration, replayTime)}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="w-full accent-orange-500 cursor-pointer"
                aria-label="Replay Timeline"
              />
            </div>

            <div className="font-mono-num text-xs text-slate-200 whitespace-nowrap shrink-0">
              {replayTime.toFixed(1)}s / {activeClip.duration.toFixed(1)}s
            </div>
          </div>

          {/* Speed & Camera Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/80">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400 mr-1">SPEED</span>
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onChangeSpeed(spd);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-mono-num font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    replaySpeed === spd
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-sky-400 mr-0.5" />
              {CAMERA_OPTIONS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onChangeCamera(cam.id);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    replayCamera === cam.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
              {replayCamera === 'orbit' && (
                <span className="text-[11px] text-sky-300 ml-1 hidden md:inline">
                  Drag viewport to orbit
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Gallery Browser View
  return (
    <div className="fixed inset-0 z-20 bg-[#070b13]/92 backdrop-blur-sm flex flex-col">
      {/* Header */}
      <header className="px-6 py-4 border-b border-slate-800 bg-[#0b1120]/90 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onCloseGallery();
            }}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <Film className="w-5 h-5 text-orange-400" />
              <h2 className="font-display text-2xl font-bold italic text-white tracking-wide">
                REPLAY HIGHLIGHTS
              </h2>
              <span className="font-mono-num text-xs text-slate-400">
                {filteredClips.length} {filteredClips.length === 1 ? 'clip' : 'clips'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Goals, own goals, and clutch saves are recorded automatically during matches.
            </p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 bg-slate-900/90 border border-slate-800 p-1 rounded">
          {hasMatchClips && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setFilter('match');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors whitespace-nowrap ${
                filter === 'match'
                  ? 'bg-orange-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              This Match
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setFilter('all');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors whitespace-nowrap ${
              filter === 'all' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setFilter('goals');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              filter === 'goals' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>Goals</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setFilter('saves');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              filter === 'saves' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Saves</span>
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 overflow-y-auto p-6">
        <div className="max-w-7xl mx-auto space-y-4">
          {error && (
            <div className="p-3 bg-rose-950/70 border border-rose-700/70 rounded text-xs text-rose-200">
              {error}
            </div>
          )}

          {loading && clips.length === 0 ? (
            <div className="py-20 text-center text-sm text-slate-400">
              Loading saved highlight clips...
            </div>
          ) : filteredClips.length === 0 ? (
            <div className="max-w-md mx-auto mt-12 p-8 bg-[#0b1220] border border-slate-800 rounded-md text-center space-y-4">
              <Film className="w-10 h-10 text-slate-500 mx-auto" />
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  {clips.length === 0 ? 'No Highlights Recorded Yet' : 'No Clips Match This Filter'}
                </h3>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  {clips.length === 0
                    ? 'Score a goal or make a goal-line save in Online Ranked, Casual, Custom Match, or Free Play to capture a 3D cinematic replay.'
                    : 'Try switching filters above to view all recorded goals and saves.'}
                </p>
              </div>
              {clips.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onOpenFreePlay();
                  }}
                  className="px-5 py-2.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold rounded cursor-pointer transition-colors"
                >
                  Jump into Free Play
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded cursor-pointer"
                >
                  Show All Highlights
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredClips.map((clip) => {
                const kindMeta = getKindMeta(clip.kind);
                return (
                  <article
                    key={clip.id}
                    className="bg-[#0c1322] border border-slate-800 hover:border-slate-600 rounded-md overflow-hidden flex flex-col transition-colors shadow-lg"
                  >
                    <div className="relative">
                      <PitchTrajectoryPreview clip={clip} />
                      <div className="absolute top-2.5 left-3 flex items-center gap-2">
                        <span className={`w-1.5 h-3.5 ${kindMeta.accentBar}`} />
                        <span className={`font-display text-[11px] font-bold tracking-wider ${kindMeta.accentText}`}>
                          {kindMeta.label}
                        </span>
                      </div>
                      <div className="absolute top-2.5 right-3 font-mono-num text-xs font-bold text-slate-100 bg-[#070b13]/80 px-2 py-0.5 rounded">
                        {clip.speedKph} KPH
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <h3 className="font-display text-lg font-bold text-white truncate">
                          {clip.title}
                        </h3>
                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{ARENAS[clip.arena]?.name ?? 'Arena'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{clip.playlist.toUpperCase()}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-slate-200">
                            {clip.scoreBlue}-{clip.scoreOrange}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{clip.duration.toFixed(1)}s</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeDate(clip.recordedAt)}</span>
                        </div>
                        <div className="text-xs text-slate-300 pt-0.5 truncate">
                          <span>Featured: </span>
                          <span className={clip.team === 0 ? 'text-sky-400 font-semibold' : 'text-orange-400 font-semibold'}>
                            {clip.playerName}
                          </span>
                          {clip.assisterName && (
                            <span className="text-slate-400"> · Assist: {clip.assisterName}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            onSelectClip(clip);
                          }}
                          className="flex-1 py-2 px-3 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold rounded flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Watch Replay</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            onDeleteClip(clip.id);
                          }}
                          className="p-2 bg-slate-800/90 hover:bg-rose-900/80 text-slate-400 hover:text-rose-200 rounded cursor-pointer transition-colors shrink-0"
                          aria-label={`Delete ${clip.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
