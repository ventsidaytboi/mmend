import React, { useState } from 'react';
import { ArrowLeft, Check, Link2, RotateCcw, RotateCw, Sliders, Sparkles } from 'lucide-react';
import type { DecalId, VehicleLoadout } from '../game/types.ts';
import {
  BOOSTS,
  CAR_BODIES,
  COLOR_SWATCHES_ACCENT,
  COLOR_SWATCHES_BLUE,
  COLOR_SWATCHES_ORANGE,
  DECALS,
  GOAL_EXPLOSIONS,
  LIVERY_FINISHES,
  PAINT_FINISHES,
  TOPPERS,
  WHEELS,
} from '../game/types.ts';
import { soundEngine } from '../audio/soundEngine.ts';

interface GaragePanelProps {
  loadout: VehicleLoadout;
  garageTeam: 0 | 1;
  saving: boolean;
  onChangeTeam: (team: 0 | 1) => void;
  onChangeLoadout: (next: VehicleLoadout) => void;
  onSaveAndClose: () => void;
}

type GarageTab = 'body' | 'decal' | 'livery' | 'paint' | 'wheels' | 'boost' | 'topper' | 'goal';

const DecalMiniPreview: React.FC<{
  decalId: DecalId;
  primary: string;
  accent: string;
}> = ({ decalId, primary, accent }) => {
  return (
    <svg
      viewBox="0 0 120 40"
      className="w-full h-9 rounded-xs border border-slate-700/70 block mb-2"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="120" height="40" fill={primary} />
      {decalId === 'stripes' && (
        <>
          <rect x="0" y="10" width="120" height="6" fill={accent} />
          <rect x="0" y="18.5" width="120" height="3" fill="#ffffff" fillOpacity="0.45" />
          <rect x="0" y="24" width="120" height="6" fill={accent} />
        </>
      )}
      {decalId === 'flames' && (
        <path
          d="M120,0 L70,0 Q95,9 52,12 Q88,19 42,22 Q92,28 58,34 Q90,38 74,40 L120,40 Z"
          fill={accent}
        />
      )}
      {decalId === 'chevron' && (
        <g fill="none" stroke={accent} strokeWidth="5">
          <polyline points="20,4 38,20 20,36" />
          <polyline points="48,4 66,20 48,36" />
          <polyline points="76,4 94,20 76,36" />
        </g>
      )}
      {decalId === 'hex' && (
        <g fill="none" stroke={accent} strokeWidth="2" strokeOpacity="0.88">
          <polygon points="18,8 28,8 33,16 28,24 18,24 13,16" />
          <polygon points="38,20 48,20 53,28 48,36 38,36 33,28" />
          <polygon points="58,8 68,8 73,16 68,24 58,24 53,16" />
          <polygon points="78,20 88,20 93,28 88,36 78,36 73,28" />
          <polygon points="98,8 108,8 113,16 108,24 98,24 93,16" />
        </g>
      )}
      {decalId === 'carbon' && (
        <>
          <rect x="0" y="0" width="120" height="40" fill="#090d16" fillOpacity="0.35" />
          <polygon points="48,0 70,0 44,40 22,40" fill={accent} />
          <polygon points="75,0 81,0 55,40 49,40" fill={accent} fillOpacity="0.5" />
        </>
      )}
      {decalId === 'lightning' && (
        <polyline
          points="8,24 34,11 46,23 74,8 86,21 112,13"
          fill="none"
          stroke={accent}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
      )}
      {decalId === 'camo' && (
        <>
          <polygon points="0,0 42,0 26,22 0,15" fill={accent} fillOpacity="0.85" />
          <polygon points="52,18 96,6 106,30 62,36" fill={accent} fillOpacity="0.8" />
          <polygon points="28,24 58,22 44,40 16,40" fill="#090e1a" fillOpacity="0.55" />
          <polygon points="88,0 120,0 120,24 100,14" fill="#090e1a" fillOpacity="0.55" />
        </>
      )}
      {decalId === 'cyber_grid' && (
        <g stroke={accent} strokeWidth="1.6" strokeOpacity="0.9">
          <line x1="0" y1="12" x2="120" y2="12" />
          <line x1="0" y1="28" x2="120" y2="28" />
          <line x1="25" y1="0" x2="25" y2="40" />
          <line x1="60" y1="0" x2="60" y2="40" />
          <line x1="95" y1="0" x2="95" y2="40" />
          <circle cx="60" cy="12" r="3" fill={accent} />
          <circle cx="95" cy="28" r="3" fill={accent} />
        </g>
      )}
      {decalId === 'tiger' && (
        <g fill={accent}>
          <polygon points="15,0 26,0 18,22 10,22" />
          <polygon points="40,40 50,40 42,16 34,16" />
          <polygon points="64,0 76,0 66,24 58,24" />
          <polygon points="88,40 99,40 90,15 82,15" />
        </g>
      )}
      {decalId === 'sunburst' && (
        <g fill={accent} fillOpacity="0.85">
          <polygon points="116,20 0,0 0,8" />
          <polygon points="116,20 0,15 0,25" />
          <polygon points="116,20 0,32 0,40" />
        </g>
      )}
      {decalId === 'halftone' && (
        <g fill={accent}>
          {[14, 28, 42, 56, 70, 84, 98].map((cx, i) => (
            <React.Fragment key={cx}>
              <circle cx={cx} cy={12} r={Math.max(1.2, 4.6 - i * 0.5)} />
              <circle cx={cx + 5} cy={28} r={Math.max(1.2, 4.6 - i * 0.5)} />
            </React.Fragment>
          ))}
        </g>
      )}
    </svg>
  );
};

export const GaragePanel: React.FC<GaragePanelProps> = ({
  loadout,
  garageTeam,
  saving,
  onChangeTeam,
  onChangeLoadout,
  onSaveAndClose,
}) => {
  const [tab, setTab] = useState<GarageTab>('body');
  const [linkTeamDecals, setLinkTeamDecals] = useState<boolean>(
    () => (loadout.blueDecal ?? loadout.decal) === (loadout.orangeDecal ?? loadout.decal)
  );

  const update = (patch: Partial<VehicleLoadout>) => {
    soundEngine.playUiClick();
    onChangeLoadout({ ...loadout, ...patch });
  };

  const updateSilent = (patch: Partial<VehicleLoadout>) => {
    onChangeLoadout({ ...loadout, ...patch });
  };

  const activePrimary = garageTeam === 0 ? loadout.bluePrimary : loadout.orangePrimary;
  const activeAccent = garageTeam === 0 ? loadout.blueAccent : loadout.orangeAccent;
  const activeDecal: DecalId =
    garageTeam === 0
      ? (loadout.blueDecal ?? loadout.decal)
      : (loadout.orangeDecal ?? loadout.decal);

  const liveryFinish = loadout.liveryFinish ?? 'vinyl';
  const liveryScale = loadout.liveryScale ?? 1.0;
  const liveryAngle = loadout.liveryAngle ?? 0;
  const liveryMetallic = loadout.liveryMetallic ?? 0.35;

  const handleSelectDecal = (decalId: DecalId) => {
    if (linkTeamDecals) {
      update({
        decal: decalId,
        blueDecal: decalId,
        orangeDecal: decalId,
      });
    } else if (garageTeam === 0) {
      update({ decal: decalId, blueDecal: decalId });
    } else {
      update({ decal: decalId, orangeDecal: decalId });
    }
  };

  const tabs: { id: GarageTab; label: string }[] = [
    { id: 'body', label: 'Body' },
    { id: 'decal', label: 'Decals' },
    { id: 'livery', label: 'Livery FX' },
    { id: 'paint', label: 'Paint' },
    { id: 'wheels', label: 'Wheels' },
    { id: 'boost', label: 'Boost' },
    { id: 'topper', label: 'Topper' },
    { id: 'goal', label: 'Goal FX' },
  ];

  return (
    <div className="fixed inset-y-0 left-0 z-20 w-full max-w-[440px] bg-[#090e1a]/95 border-r border-slate-800 flex flex-col shadow-2xl">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onSaveAndClose();
            }}
            className="p-2 bg-slate-800/80 hover:bg-slate-700 text-slate-200 rounded transition-colors cursor-pointer"
            aria-label="Back to Menu"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="font-display text-xl font-bold italic text-white tracking-wide">
              CUSTOMIZE CAR
            </h2>
            <p className="text-xs text-slate-400">Drag 3D viewport to orbit camera</p>
          </div>
        </div>

        {/* Team Preview Toggle */}
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded border border-slate-800">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onChangeTeam(0);
            }}
            className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
              garageTeam === 0 ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Blue
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onChangeTeam(1);
            }}
            className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
              garageTeam === 1 ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Orange
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="px-4 py-2.5 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab(t.id);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-orange-600 text-white'
                : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {tab === 'body' && (
          <div className="space-y-2.5">
            {CAR_BODIES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => update({ body: b.id })}
                className={`w-full text-left p-3.5 rounded border transition-colors cursor-pointer ${
                  loadout.body === b.id
                    ? 'bg-slate-800/90 border-orange-500'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-bold text-white">{b.name}</span>
                  <span className="text-xs text-amber-400 font-medium">{b.hitbox} Hitbox</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{b.tagline}</p>
              </button>
            ))}
          </div>
        )}

        {tab === 'decal' && (
          <div className="space-y-4">
            {/* Per-Team vs Linked Decal Header */}
            <div className="p-3 bg-slate-900/80 border border-slate-800 rounded space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="text-slate-400">Editing </span>
                  <span className={garageTeam === 0 ? 'text-sky-400 font-bold' : 'text-orange-400 font-bold'}>
                    {linkTeamDecals ? 'Both Teams' : garageTeam === 0 ? 'Blue Team Decal' : 'Orange Team Decal'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextLinked = !linkTeamDecals;
                    setLinkTeamDecals(nextLinked);
                    if (nextLinked) {
                      update({
                        decal: activeDecal,
                        blueDecal: activeDecal,
                        orangeDecal: activeDecal,
                      });
                    } else {
                      soundEngine.playUiClick();
                    }
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    linkTeamDecals
                      ? 'bg-sky-700/80 border-sky-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  <Link2 className="w-3 h-3" />
                  <span>{linkTeamDecals ? 'Linked' : 'Per-Team'}</span>
                </button>
              </div>
              {!linkTeamDecals && (
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    Blue: <strong className="text-sky-300">{DECALS.find((d) => d.id === (loadout.blueDecal ?? loadout.decal))?.name}</strong>
                    {' · '}
                    Orange: <strong className="text-orange-300">{DECALS.find((d) => d.id === (loadout.orangeDecal ?? loadout.decal))?.name}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      update({
                        decal: activeDecal,
                        blueDecal: activeDecal,
                        orangeDecal: activeDecal,
                      })
                    }
                    className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Copy to Both
                  </button>
                </div>
              )}
            </div>

            {/* 12 Decal Pattern Grid with Live SVG Thumbnails */}
            <div className="grid grid-cols-2 gap-2.5">
              {DECALS.map((d) => {
                const selected = activeDecal === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleSelectDecal(d.id)}
                    className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-800/95 border-orange-500 text-white'
                        : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <DecalMiniPreview
                      decalId={d.id}
                      primary={activePrimary}
                      accent={activeAccent}
                    />
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-sm font-bold truncate">{d.name}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-orange-400 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{d.category}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setTab('livery');
              }}
              className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-xs font-semibold text-sky-300 flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Customize Vinyl Finish & Shader Transform</span>
            </button>
          </div>
        )}

        {tab === 'livery' && (
          <div className="space-y-5">
            {/* Vinyl Livery Material Finish */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Vinyl Livery Shader Finish</span>
              </div>
              <div className="space-y-2">
                {LIVERY_FINISHES.map((lf) => {
                  const selected = liveryFinish === lf.id;
                  return (
                    <button
                      key={lf.id}
                      type="button"
                      onClick={() => update({ liveryFinish: lf.id })}
                      className={`w-full p-3 rounded border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-800 border-orange-500 text-white'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="font-display text-sm font-bold">{lf.name}</div>
                        <div className="text-[11px] text-slate-400">{lf.desc}</div>
                      </div>
                      {selected && <Check className="w-4 h-4 text-orange-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shader UV Scale, Tilt Angle & Metallic Flake Sliders */}
            <div className="p-4 bg-slate-900/75 border border-slate-800 rounded space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Shader Transform & Flake</span>
                <button
                  type="button"
                  onClick={() =>
                    update({
                      liveryFinish: 'vinyl',
                      liveryScale: 1.0,
                      liveryAngle: 0,
                      liveryMetallic: 0.35,
                    })
                  }
                  className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Pattern Scale</span>
                  <span className="font-mono-num text-amber-400 font-semibold">
                    {liveryScale.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.55}
                  max={1.85}
                  step={0.05}
                  value={liveryScale}
                  onChange={(e) => updateSilent({ liveryScale: Number(e.target.value) })}
                  className="w-full accent-orange-500 cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Vinyl Sweep Angle</span>
                  <span className="font-mono-num text-amber-400 font-semibold">
                    {liveryAngle > 0 ? `+${liveryAngle}` : liveryAngle}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={liveryAngle}
                  onChange={(e) => updateSilent({ liveryAngle: Number(e.target.value) })}
                  className="w-full accent-orange-500 cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Metallic Paint Flake</span>
                  <span className="font-mono-num text-amber-400 font-semibold">
                    {Math.round(liveryMetallic * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={liveryMetallic}
                  onChange={(e) => updateSilent({ liveryMetallic: Number(e.target.value) })}
                  className="w-full accent-orange-500 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {tab === 'paint' && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Base Coat Paint Finish</div>
              <div className="grid grid-cols-2 gap-2">
                {PAINT_FINISHES.map((pf) => (
                  <button
                    key={pf.id}
                    type="button"
                    onClick={() => update({ paintFinish: pf.id })}
                    className={`py-2.5 px-3 text-xs font-semibold rounded border transition-colors cursor-pointer ${
                      loadout.paintFinish === pf.id
                        ? 'bg-slate-800 border-orange-500 text-white'
                        : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {pf.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">
                {garageTeam === 0 ? 'Blue Team Primary' : 'Orange Team Primary'}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(garageTeam === 0 ? COLOR_SWATCHES_BLUE : COLOR_SWATCHES_ORANGE).map((hex) => {
                  const selected = (garageTeam === 0 ? loadout.bluePrimary : loadout.orangePrimary) === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        update(garageTeam === 0 ? { bluePrimary: hex } : { orangePrimary: hex })
                      }
                      style={{ backgroundColor: hex }}
                      className={`h-10 rounded border-2 flex items-center justify-center cursor-pointer ${
                        selected ? 'border-white scale-105' : 'border-slate-800'
                      }`}
                      aria-label={`Primary color ${hex}`}
                    >
                      {selected && <Check className="w-4 h-4 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">
                {garageTeam === 0 ? 'Blue Team Accent' : 'Orange Team Accent'}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {COLOR_SWATCHES_ACCENT.map((hex) => {
                  const selected = (garageTeam === 0 ? loadout.blueAccent : loadout.orangeAccent) === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        update(garageTeam === 0 ? { blueAccent: hex } : { orangeAccent: hex })
                      }
                      style={{ backgroundColor: hex }}
                      className={`h-10 rounded border-2 flex items-center justify-center cursor-pointer ${
                        selected ? 'border-orange-400 scale-105' : 'border-slate-800'
                      }`}
                      aria-label={`Accent color ${hex}`}
                    >
                      {selected && <Check className="w-4 h-4 text-slate-950 bg-white/80 rounded-full p-0.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'wheels' && (
          <div className="space-y-2.5">
            {WHEELS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => update({ wheels: w.id })}
                className={`w-full p-3.5 rounded border flex items-center justify-between transition-colors cursor-pointer ${
                  loadout.wheels === w.id
                    ? 'bg-slate-800 border-orange-500 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="font-display text-sm font-bold">{w.name}</span>
                <span
                  className="w-5 h-5 rounded-full border border-slate-600"
                  style={{ backgroundColor: w.color }}
                />
              </button>
            ))}
          </div>
        )}

        {tab === 'boost' && (
          <div className="space-y-2.5">
            {BOOSTS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => update({ boost: b.id })}
                className={`w-full p-3.5 rounded border flex items-center justify-between transition-colors cursor-pointer ${
                  loadout.boost === b.id
                    ? 'bg-slate-800 border-orange-500 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="font-display text-sm font-bold">{b.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-sm" style={{ backgroundColor: b.primary }} />
                  <span className="w-4 h-4 rounded-sm" style={{ backgroundColor: b.secondary }} />
                </div>
              </button>
            ))}
          </div>
        )}

        {tab === 'topper' && (
          <div className="grid grid-cols-2 gap-2.5">
            {TOPPERS.map((tp) => (
              <button
                key={tp.id}
                type="button"
                onClick={() => update({ topper: tp.id })}
                className={`p-3 rounded border text-left transition-colors cursor-pointer ${
                  loadout.topper === tp.id
                    ? 'bg-slate-800 border-orange-500 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="font-display text-sm font-bold">{tp.name}</span>
              </button>
            ))}
          </div>
        )}

        {tab === 'goal' && (
          <div className="space-y-2.5">
            {GOAL_EXPLOSIONS.map((ge) => (
              <button
                key={ge.id}
                type="button"
                onClick={() => update({ goalExplosion: ge.id })}
                className={`w-full p-3.5 rounded border flex items-center justify-between transition-colors cursor-pointer ${
                  loadout.goalExplosion === ge.id
                    ? 'bg-slate-800 border-orange-500 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="font-display text-sm font-bold">{ge.name}</span>
                <span
                  className="w-5 h-5 rounded-sm border border-slate-600"
                  style={{ backgroundColor: ge.color }}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer Save */}
      <div className="p-4 border-t border-slate-800 bg-[#070b14] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            onChangeTeam(garageTeam === 0 ? 1 : 0);
          }}
          className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Flip Team</span>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            soundEngine.playUiClick();
            onSaveAndClose();
          }}
          className="flex-1 py-2.5 px-4 bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-display font-bold text-sm tracking-wide rounded transition-colors cursor-pointer whitespace-nowrap"
        >
          {saving ? 'SAVING...' : 'SAVE & EQUIP'}
        </button>
      </div>
    </div>
  );
};
