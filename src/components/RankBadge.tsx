import React from 'react';
import type { RankTierId } from '../game/ranks.ts';

interface RankBadgeProps {
  tier: RankTierId;
  size?: number;
}

const TIER_COLORS: Record<RankTierId, { main: string; rim: string; core: string }> = {
  bronze: { main: '#b45309', rim: '#f59e0b', core: '#78350f' },
  silver: { main: '#94a3b8', rim: '#f1f5f9', core: '#475569' },
  gold: { main: '#eab308', rim: '#fef08a', core: '#854d0e' },
  platinum: { main: '#06b6d4', rim: '#cffafe', core: '#164e63' },
  diamond: { main: '#3b82f6', rim: '#dbeafe', core: '#1e3a8a' },
  champion: { main: '#a855f7', rim: '#f3e8ff', core: '#581c87' },
  grand_champion: { main: '#ef4444', rim: '#fee2e2', core: '#7f1d1d' },
  supersonic_legend: { main: '#f8fafc', rim: '#38bdf8', core: '#0f172a' },
};

export const RankBadge: React.FC<RankBadgeProps> = ({ tier, size = 36 }) => {
  const c = TIER_COLORS[tier];
  const hasWings = tier === 'diamond' || tier === 'champion' || tier === 'grand_champion' || tier === 'supersonic_legend';
  const hasCrown = tier === 'grand_champion' || tier === 'supersonic_legend';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {hasWings && (
        <>
          <path d="M16 24L4 16L10 30L16 34Z" fill={c.rim} opacity="0.85" />
          <path d="M48 24L60 16L54 30L48 34Z" fill={c.rim} opacity="0.85" />
        </>
      )}
      <polygon
        points="32,8 52,20 46,48 32,56 18,48 12,20"
        fill={c.core}
        stroke={c.rim}
        strokeWidth="3"
      />
      <polygon
        points="32,14 45,23 41,44 32,50 23,44 19,23"
        fill={c.main}
      />
      {hasCrown ? (
        <polygon points="22,34 26,22 32,29 38,22 42,34" fill={c.rim} />
      ) : (
        <polygon points="32,22 40,32 32,42 24,32" fill={c.rim} />
      )}
    </svg>
  );
};
