/**
 * Security Rule Adversarial Verification Suite ("Dirty Dozen")
 * Verifies identity, schema, boundary, and query invariants for /players and /leaderboard.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated player write', path: '/players/u1', expect: 'PERMISSION_DENIED' },
  { name: 'Unverified email player write', path: '/players/u1', expect: 'PERMISSION_DENIED' },
  { name: 'Owner ID spoofing on create', path: '/players/u1', payload: { ownerId: 'u2' }, expect: 'PERMISSION_DENIED' },
  { name: 'Path ID poisoning (>128 chars)', path: '/players/' + 'a'.repeat(130), expect: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection (isAdmin)', path: '/players/u1', payload: { isAdmin: true }, expect: 'PERMISSION_DENIED' },
  { name: 'Immutable createdAt mutation', path: '/players/u1', payload: { createdAt: 'modified' }, expect: 'PERMISSION_DENIED' },
  { name: 'Client-forged updatedAt timestamp', path: '/players/u1', payload: { updatedAt: '2020-01-01T00:00:00Z' }, expect: 'PERMISSION_DENIED' },
  { name: 'MMR overflow poisoning', path: '/players/u1', payload: { mmr2v2: 99999 }, expect: 'PERMISSION_DENIED' },
  { name: 'Oversized displayName (>24 chars)', path: '/players/u1', payload: { displayName: 'x'.repeat(40) }, expect: 'PERMISSION_DENIED' },
  { name: 'Invalid loadout hex color', path: '/players/u1', payload: { loadout: { bluePrimary: 'red' } }, expect: 'PERMISSION_DENIED' },
  { name: 'Cross-user profile read', path: '/players/otherUser', expect: 'PERMISSION_DENIED' },
  { name: 'Private leaderboard flag spoofing', path: '/leaderboard/u1', payload: { isPublic: false }, expect: 'PERMISSION_DENIED' },
  { name: 'Cross-user highlight clip creation', path: '/players/u2/highlights/clip1', payload: { ownerId: 'u1' }, expect: 'PERMISSION_DENIED' },
  { name: 'Oversized highlight frames array (>160)', path: '/players/u1/highlights/clip1', payload: { framesCount: 500 }, expect: 'PERMISSION_DENIED' },
];

