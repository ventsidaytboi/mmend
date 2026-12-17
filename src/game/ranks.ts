export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'champion'
  | 'grand_champion'
  | 'supersonic_legend';

export interface RankInfo {
  tier: RankTierId;
  tierName: string;
  tierRoman: '' | 'I' | 'II' | 'III';
  division: 'I' | 'II' | 'III' | 'IV';
  label: string;
  shortLabel: string;
  mmr: number;
  color: string;
  accent: string;
  nextTierMmr: number;
}

interface RankBand {
  min: number;
  max: number;
  tier: RankTierId;
  tierName: string;
  tierRoman: '' | 'I' | 'II' | 'III';
  color: string;
  accent: string;
}

const RANK_BANDS: RankBand[] = [
  { min: 0, max: 179, tier: 'bronze', tierName: 'Bronze', tierRoman: 'I', color: '#b45309', accent: '#f59e0b' },
  { min: 180, max: 259, tier: 'bronze', tierName: 'Bronze', tierRoman: 'II', color: '#b45309', accent: '#f59e0b' },
  { min: 260, max: 339, tier: 'bronze', tierName: 'Bronze', tierRoman: 'III', color: '#b45309', accent: '#f59e0b' },
  { min: 340, max: 419, tier: 'silver', tierName: 'Silver', tierRoman: 'I', color: '#94a3b8', accent: '#e2e8f0' },
  { min: 420, max: 499, tier: 'silver', tierName: 'Silver', tierRoman: 'II', color: '#94a3b8', accent: '#e2e8f0' },
  { min: 500, max: 579, tier: 'silver', tierName: 'Silver', tierRoman: 'III', color: '#94a3b8', accent: '#e2e8f0' },
  { min: 580, max: 659, tier: 'gold', tierName: 'Gold', tierRoman: 'I', color: '#eab308', accent: '#fef08a' },
  { min: 660, max: 739, tier: 'gold', tierName: 'Gold', tierRoman: 'II', color: '#eab308', accent: '#fef08a' },
  { min: 740, max: 819, tier: 'gold', tierName: 'Gold', tierRoman: 'III', color: '#eab308', accent: '#fef08a' },
  { min: 820, max: 899, tier: 'platinum', tierName: 'Platinum', tierRoman: 'I', color: '#06b6d4', accent: '#a5f3fc' },
  { min: 900, max: 979, tier: 'platinum', tierName: 'Platinum', tierRoman: 'II', color: '#06b6d4', accent: '#a5f3fc' },
  { min: 980, max: 1059, tier: 'platinum', tierName: 'Platinum', tierRoman: 'III', color: '#06b6d4', accent: '#a5f3fc' },
  { min: 1060, max: 1139, tier: 'diamond', tierName: 'Diamond', tierRoman: 'I', color: '#3b82f6', accent: '#93c5fd' },
  { min: 1140, max: 1219, tier: 'diamond', tierName: 'Diamond', tierRoman: 'II', color: '#3b82f6', accent: '#93c5fd' },
  { min: 1220, max: 1319, tier: 'diamond', tierName: 'Diamond', tierRoman: 'III', color: '#3b82f6', accent: '#93c5fd' },
  { min: 1320, max: 1419, tier: 'champion', tierName: 'Champion', tierRoman: 'I', color: '#a855f7', accent: '#e9d5ff' },
  { min: 1420, max: 1519, tier: 'champion', tierName: 'Champion', tierRoman: 'II', color: '#a855f7', accent: '#e9d5ff' },
  { min: 1520, max: 1639, tier: 'champion', tierName: 'Champion', tierRoman: 'III', color: '#a855f7', accent: '#e9d5ff' },
  { min: 1640, max: 1739, tier: 'grand_champion', tierName: 'Grand Champion', tierRoman: 'I', color: '#ef4444', accent: '#fecaca' },
  { min: 1740, max: 1839, tier: 'grand_champion', tierName: 'Grand Champion', tierRoman: 'II', color: '#ef4444', accent: '#fecaca' },
  { min: 1840, max: 1949, tier: 'grand_champion', tierName: 'Grand Champion', tierRoman: 'III', color: '#ef4444', accent: '#fecaca' },
  { min: 1950, max: 3000, tier: 'supersonic_legend', tierName: 'Supersonic Legend', tierRoman: '', color: '#f8fafc', accent: '#38bdf8' },
];

export function getRankFromMMR(rawMmr: number): RankInfo {
  const mmr = Math.max(0, Math.min(3000, Math.round(rawMmr)));
  const band = RANK_BANDS.find((b) => mmr >= b.min && mmr <= b.max) ?? RANK_BANDS[0];
  const span = Math.max(1, band.max - band.min + 1);
  const ratio = Math.min(0.999, Math.max(0, (mmr - band.min) / span));
  const divIdx = Math.min(3, Math.floor(ratio * 4));
  const divisions: ('I' | 'II' | 'III' | 'IV')[] = ['I', 'II', 'III', 'IV'];
  const division = divisions[divIdx];
  const label = band.tierRoman ? `${band.tierName} ${band.tierRoman}` : band.tierName;
  const shortLabel = band.tierRoman
    ? `${band.tierName === 'Grand Champion' ? 'GC' : band.tierName.slice(0, 4)} ${band.tierRoman}`
    : 'SSL';

  return {
    tier: band.tier,
    tierName: band.tierName,
    tierRoman: band.tierRoman,
    division,
    label,
    shortLabel,
    mmr,
    color: band.color,
    accent: band.accent,
    nextTierMmr: band.max + 1,
  };
}

export function calculateMmrDelta(
  playerMmr: number,
  opponentAvgMmr: number,
  won: boolean,
  goalMargin: number,
  isMvp: boolean
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentAvgMmr - playerMmr) / 400));
  const actual = won ? 1 : 0;
  const baseK = 28;
  const marginBonus = Math.min(6, Math.max(0, Math.abs(goalMargin) - 1) * 1.5);
  const mvpBonus = won && isMvp ? 3 : 0;
  const rawDelta = Math.round(baseK * (actual - expected) + (won ? marginBonus + mvpBonus : 0));
  if (won) return Math.max(7, rawDelta);
  return Math.min(-6, rawDelta);
}

export function getLevelFromXP(xp: number): { level: number; progress: number; currentXp: number; nextLevelXp: number } {
  const safeXp = Math.max(0, xp);
  const xpPerLevel = 1000;
  const level = Math.floor(safeXp / xpPerLevel) + 1;
  const currentXp = safeXp % xpPerLevel;
  return {
    level,
    progress: currentXp / xpPerLevel,
    currentXp,
    nextLevelXp: xpPerLevel,
  };
}
