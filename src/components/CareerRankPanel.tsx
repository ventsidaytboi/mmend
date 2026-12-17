import React, { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Trophy } from 'lucide-react';
import { fetchLeaderboard } from '../firebase/client.ts';
import { getLevelFromXP, getRankFromMMR } from '../game/ranks.ts';
import type { LeaderboardEntry, PlayerProfile } from '../game/types.ts';
import { soundEngine } from '../audio/soundEngine.ts';
import { RankBadge } from './RankBadge.tsx';

interface CareerRankPanelProps {
  profile: PlayerProfile;
  isSignedIn: boolean;
  onSignIn: () => void;
  onUpdateName: (name: string) => void;
  onClose: () => void;
}

export const CareerRankPanel: React.FC<CareerRankPanelProps> = ({
  profile,
  isSignedIn,
  onSignIn,
  onUpdateName,
  onClose,
}) => {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingLb, setLoadingLb] = useState(true);
  const [lbError, setLbError] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState(profile.displayName);

  const loadLeaderboard = async () => {
    setLoadingLb(true);
    setLbError(null);
    try {
      const entries = await fetchLeaderboard();
      setLeaderboard(entries);
    } catch (err) {
      setLbError(err instanceof Error ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLoadingLb(false);
    }
  };

  useEffect(() => {
    void loadLeaderboard();
  }, []);

  const lvl = getLevelFromXP(profile.xp);
  const winRate = profile.matches > 0 ? Math.round((profile.wins / profile.matches) * 100) : 0;

  const rankCards = [
    { label: '1v1 Duel', mmr: profile.mmr1v1 },
    { label: '2v2 Doubles', mmr: profile.mmr2v2 },
    { label: '3v3 Standard', mmr: profile.mmr3v3 },
  ];

  return (
    <div className="fixed inset-0 z-20 bg-[#060a12]/90 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#0b1220] border border-slate-700 rounded-md flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0f172a] border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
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
            <div>
              <h2 className="font-display text-2xl font-bold italic text-white">CAREER & COMPETITIVE RANKS</h2>
              <p className="text-xs text-slate-400">
                Level {lvl.level} · {lvl.currentXp}/{lvl.nextLevelXp} XP
              </p>
            </div>
          </div>

          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold rounded cursor-pointer"
            >
              Sign In to Save Rank
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Driver Name + Rank Tiers */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-400">Driver Callsign</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => onUpdateName(nameInput)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded cursor-pointer"
                >
                  Set
                </button>
              </div>
              <div className="pt-1">
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>XP Progress</span>
                  <span className="font-mono-num">Lvl {lvl.level}</span>
                </div>
                <div className="h-2 bg-slate-950 rounded overflow-hidden">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.round(lvl.progress * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            {rankCards.map((rc) => {
              const info = getRankFromMMR(rc.mmr);
              return (
                <div key={rc.label} className="bg-slate-900/70 border border-slate-800 rounded p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400">{rc.label}</div>
                    <div className="font-display text-lg font-bold mt-0.5" style={{ color: info.accent }}>
                      {info.label}
                    </div>
                    <div className="font-mono-num text-xs text-slate-300 mt-0.5">
                      Division {info.division} · {info.mmr} MMR
                    </div>
                  </div>
                  <RankBadge tier={info.tier} size={52} />
                </div>
              );
            })}
          </div>

          {/* Career Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            {[
              { label: 'Matches', val: profile.matches },
              { label: 'Wins', val: profile.wins },
              { label: 'Win Rate', val: `${winRate}%` },
              { label: 'Goals', val: profile.goals },
              { label: 'Saves', val: profile.saves },
              { label: 'MVPs', val: profile.mvps },
            ].map((s) => (
              <div key={s.label} className="bg-slate-900/60 border border-slate-800 rounded p-3 text-center">
                <div className="font-mono-num text-2xl font-bold text-white">{s.val}</div>
                <div className="text-xs text-slate-400 mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>

          {/* Global Competitive Leaderboard */}
          <div className="bg-slate-900/70 border border-slate-800 rounded overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 font-display text-base font-bold text-white">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span>GLOBAL COMPETITIVE LEADERBOARD</span>
              </div>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
                className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {loadingLb ? (
              <div className="p-6 text-center text-sm text-slate-400">Loading competitive standings...</div>
            ) : lbError ? (
              <div className="p-6 text-center text-sm text-rose-400">{lbError}</div>
            ) : leaderboard.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                No ranked players recorded yet. Sign in and play a Competitive match to claim #1!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-xs text-slate-400 border-b border-slate-800 bg-slate-950/50">
                      <th className="py-2.5 px-4">#</th>
                      <th className="py-2.5 px-4">Driver</th>
                      <th className="py-2.5 px-4">Peak Rank</th>
                      <th className="py-2.5 px-4 text-right">1v1</th>
                      <th className="py-2.5 px-4 text-right">2v2</th>
                      <th className="py-2.5 px-4 text-right">3v3</th>
                      <th className="py-2.5 px-4 text-right">Wins</th>
                      <th className="py-2.5 px-4 text-right">Goals</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {leaderboard.map((entry, idx) => {
                      const r = getRankFromMMR(entry.peakMmr);
                      return (
                        <tr key={entry.ownerId} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 font-mono-num text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-100">{entry.displayName}</td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2">
                              <RankBadge tier={r.tier} size={22} />
                              <span className="text-xs font-semibold" style={{ color: r.accent }}>
                                {r.shortLabel}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">{entry.mmr1v1}</td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">{entry.mmr2v2}</td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">{entry.mmr3v3}</td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">{entry.wins}</td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">{entry.goals}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
