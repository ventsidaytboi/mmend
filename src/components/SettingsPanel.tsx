import React, { useState } from 'react';
import { ArrowLeft, Check, LogOut, Settings, Volume2, VolumeX } from 'lucide-react';
import type { ArenaId, PlayerProfile } from '../game/types.ts';
import { ARENAS } from '../game/types.ts';
import { soundEngine } from '../audio/soundEngine.ts';

interface SettingsPanelProps {
  profile: PlayerProfile;
  isSignedIn: boolean;
  authProviderName: string | null;
  authError: string | null;
  authBusy: boolean;
  muted: boolean;
  defaultBallCam: boolean;
  selectedArena: ArenaId;
  onUpdateUsername: (name: string) => Promise<void>;
  onSignInGoogle: () => Promise<void>;
  onSignInFacebook: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onToggleMute: () => void;
  onChangeDefaultBallCam: (val: boolean) => void;
  onChangeArena: (arena: ArenaId) => void;
  onClose: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  profile,
  isSignedIn,
  authProviderName,
  authError,
  authBusy,
  muted,
  defaultBallCam,
  selectedArena,
  onUpdateUsername,
  onSignInGoogle,
  onSignInFacebook,
  onSignOut,
  onToggleMute,
  onChangeDefaultBallCam,
  onChangeArena,
  onClose,
}) => {
  const [username, setUsername] = useState(profile.displayName);
  const [savingName, setSavingName] = useState(false);
  const [nameFeedback, setNameFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = username.replace(/[^a-zA-Z0-9 _\-]/g, '').trim();
    if (cleaned.length < 2 || cleaned.length > 24) {
      setNameFeedback({
        ok: false,
        text: 'Username must be 2–24 characters (letters, numbers, spaces, _ or -).',
      });
      return;
    }
    setSavingName(true);
    setNameFeedback(null);
    try {
      await onUpdateUsername(cleaned);
      setUsername(cleaned);
      soundEngine.playUiClick();
      setNameFeedback({ ok: true, text: 'Username saved and synced.' });
    } catch (err) {
      setNameFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save username.',
      });
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="fixed inset-0 z-20 bg-[#060a12]/90 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#0b1220] border border-slate-700 rounded-md flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0f172a] border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onClose();
              }}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
              aria-label="Back to Menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-orange-400" />
              <h2 className="font-display text-2xl font-bold italic text-white">SETTINGS</h2>
            </div>
          </div>
          <span className="text-xs text-slate-400">Profile · Auth · Preferences</span>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Section 1: Username */}
          <form onSubmit={handleSaveName} className="bg-slate-900/70 border border-slate-800 rounded p-5 space-y-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">DRIVER USERNAME</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Displayed above your car, on the scoreboard, Quick Chat, and Competitive Leaderboard.
              </p>
            </div>
            <div className="flex gap-2.5">
              <input
                type="text"
                minLength={2}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username (2–24 chars)"
                className="flex-1 bg-slate-950 border border-slate-700 rounded px-3.5 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                disabled={savingName}
                className="px-5 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-xs font-display font-bold tracking-wider rounded cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingName ? 'SAVING...' : 'SAVE NAME'}</span>
              </button>
            </div>
            {nameFeedback && (
              <p className={`text-xs ${nameFeedback.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                {nameFeedback.text}
              </p>
            )}
          </form>

          {/* Section 2: Authentication Providers (Google & Facebook) */}
          <div className="bg-slate-900/70 border border-slate-800 rounded p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-white">ACCOUNT & SIGN-IN</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sign in with Google or Facebook to sync your MMR rank, stats, and car presets across devices.
                </p>
              </div>
              {isSignedIn && authProviderName && (
                <span className="text-xs font-semibold text-emerald-400">
                  Connected via {authProviderName}
                </span>
              )}
            </div>

            {isSignedIn ? (
              <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800 rounded p-3.5">
                <div>
                  <div className="text-sm font-semibold text-white">{profile.displayName}</div>
                  <div className="text-xs text-slate-400">Signed in with {authProviderName}</div>
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void onSignOut()}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void onSignInGoogle()}
                  className="py-2.5 px-4 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 text-sm font-semibold rounded flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void onSignInFacebook()}
                  className="py-2.5 px-4 bg-[#1877F2] hover:bg-[#166fe5] disabled:opacity-60 text-white text-sm font-semibold rounded flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
                >
                  <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M22 12.07C22 6.51 17.52 2 12 2S2 6.51 2 12.07c0 5.02 3.66 9.18 8.44 9.93v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.44 2.9h-2.34V22c4.78-.75 8.43-4.91 8.43-9.93Z" />
                  </svg>
                  <span>Continue with Facebook</span>
                </button>
              </div>
            )}

            {authError && (
              <div className="p-3 bg-rose-950/70 border border-rose-700/70 rounded text-xs text-rose-200 leading-relaxed">
                {authError}
              </div>
            )}
          </div>

          {/* Section 3: Audio & Gameplay Preferences */}
          <div className="bg-slate-900/70 border border-slate-800 rounded p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">GAMEPLAY & AUDIO</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800 rounded p-3">
                <div>
                  <div className="font-semibold text-slate-200">Master Sound</div>
                  <div className="text-slate-400 mt-0.5">Engine, boost & goal audio</div>
                </div>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`px-3 py-1.5 rounded font-semibold flex items-center gap-1.5 cursor-pointer ${
                    muted ? 'bg-slate-800 text-slate-300' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{muted ? 'Muted' : 'On'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800 rounded p-3">
                <div>
                  <div className="font-semibold text-slate-200">Default Camera</div>
                  <div className="text-slate-400 mt-0.5">Starting camera on kickoff</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onChangeDefaultBallCam(!defaultBallCam);
                  }}
                  className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded font-semibold cursor-pointer"
                >
                  {defaultBallCam ? 'Ball Cam' : 'Car Cam'}
                </button>
              </div>
            </div>

            <label className="block space-y-1.5 text-xs">
              <span className="text-slate-400 font-semibold">Default Stadium Arena</span>
              <select
                value={selectedArena}
                onChange={(e) => {
                  soundEngine.playUiClick();
                  onChangeArena(e.target.value as ArenaId);
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100"
              >
                {Object.values(ARENAS).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.subtitle}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
