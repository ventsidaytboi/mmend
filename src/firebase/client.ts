import { initializeApp } from 'firebase/app';
import {
  FacebookAuthProvider,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { calculateMmrDelta } from '../game/ranks.ts';
import type {
  HighlightClip,
  LeaderboardEntry,
  PlayerProfile,
  PlaylistId,
  VehicleLoadout,
} from '../game/types.ts';
import { DEFAULT_LOADOUT } from '../game/types.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('public_profile');

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;
export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

function sanitizeName(raw: string | null | undefined): string {
  const clean = (raw || 'Racer').replace(/[^a-zA-Z0-9 _\-]/g, '').trim();
  if (clean.length < 2) return 'OctaneDriver';
  return clean.slice(0, 24);
}

function sanitizeLoadout(l: Partial<VehicleLoadout> | undefined): VehicleLoadout {
  const merged: VehicleLoadout = {
    ...DEFAULT_LOADOUT,
    ...(l || {}),
  };
  return {
    ...merged,
    blueDecal: merged.blueDecal ?? merged.decal,
    orangeDecal: merged.orangeDecal ?? merged.decal,
    liveryFinish: merged.liveryFinish ?? 'vinyl',
    liveryScale: Math.max(0.5, Math.min(2.0, Number(merged.liveryScale ?? 1.0) || 1.0)),
    liveryAngle: Math.max(-45, Math.min(45, Number(merged.liveryAngle ?? 0) || 0)),
    liveryMetallic: Math.max(0, Math.min(1, Number(merged.liveryMetallic ?? 0.35) || 0)),
  };
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithFacebook(): Promise<User> {
  const result = await signInWithPopup(auth, facebookProvider);
  return result.user;
}

export function getAuthProviderName(user: User | null): string | null {
  if (!user) return null;
  const pid = user.providerData?.[0]?.providerId;
  if (pid === 'facebook.com') return 'Facebook';
  if (pid === 'google.com') return 'Google';
  return pid || 'Account';
}

export async function signOutPlayer(): Promise<void> {
  await signOut(auth);
}

export async function loadOrCreatePlayerProfile(user: User): Promise<PlayerProfile> {
  const path = `players/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'players', user.uid));
    if (snap.exists()) {
      const data = snap.data() as PlayerProfile;
      return {
        ...data,
        loadout: sanitizeLoadout(data.loadout),
      };
    }

    const displayName = sanitizeName(user.displayName || user.email?.split('@')[0]);
    const newProfile: PlayerProfile = {
      ownerId: user.uid,
      displayName,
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'players', user.uid), newProfile);

    const lbEntry: LeaderboardEntry = {
      ownerId: user.uid,
      displayName,
      mmr1v1: 600,
      mmr2v2: 600,
      mmr3v3: 600,
      peakMmr: 600,
      wins: 0,
      goals: 0,
      carBody: newProfile.loadout.body,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'leaderboard', user.uid), lbEntry);

    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePlayerLoadout(
  user: User,
  profile: PlayerProfile,
  loadout: VehicleLoadout,
  displayName?: string
): Promise<PlayerProfile> {
  const path = `players/${user.uid}`;
  const cleanName = sanitizeName(displayName ?? profile.displayName);
  const cleanLoadout = sanitizeLoadout(loadout);
  try {
    await updateDoc(doc(db, 'players', user.uid), {
      displayName: cleanName,
      loadout: cleanLoadout,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', user.uid), {
      displayName: cleanName,
      carBody: cleanLoadout.body,
      updatedAt: serverTimestamp(),
    });
    return {
      ...profile,
      displayName: cleanName,
      loadout: cleanLoadout,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordMatchResult(
  user: User | null,
  profile: PlayerProfile,
  params: {
    playlist: PlaylistId;
    isRanked: boolean;
    won: boolean;
    goalMargin: number;
    opponentAvgMmr: number;
    goals: number;
    saves: number;
    shots: number;
    isMvp: boolean;
    score: number;
  }
): Promise<{ updated: PlayerProfile; mmrDelta: number; xpEarned: number }> {
  const mmrKey =
    params.playlist === '1v1' ? 'mmr1v1' : params.playlist === '3v3' ? 'mmr3v3' : 'mmr2v2';
  const prevMmr = profile[mmrKey];
  const mmrDelta = params.isRanked
    ? calculateMmrDelta(prevMmr, params.opponentAvgMmr, params.won, params.goalMargin, params.isMvp)
    : 0;
  const nextMmr = Math.max(0, Math.min(3000, prevMmr + mmrDelta));
  const xpEarned = 120 + (params.won ? 100 : 30) + Math.min(300, Math.round(params.score * 0.5));

  const updated: PlayerProfile = {
    ...profile,
    [mmrKey]: nextMmr,
    wins: profile.wins + (params.won ? 1 : 0),
    matches: profile.matches + 1,
    goals: profile.goals + params.goals,
    saves: profile.saves + params.saves,
    shots: profile.shots + params.shots,
    mvps: profile.mvps + (params.isMvp ? 1 : 0),
    xp: profile.xp + xpEarned,
  };

  if (user) {
    const path = `players/${user.uid}`;
    try {
      await updateDoc(doc(db, 'players', user.uid), {
        [mmrKey]: nextMmr,
        wins: updated.wins,
        matches: updated.matches,
        goals: updated.goals,
        saves: updated.saves,
        shots: updated.shots,
        mvps: updated.mvps,
        xp: updated.xp,
        updatedAt: serverTimestamp(),
      });

      const peakMmr = Math.max(updated.mmr1v1, updated.mmr2v2, updated.mmr3v3);
      await updateDoc(doc(db, 'leaderboard', user.uid), {
        mmr1v1: updated.mmr1v1,
        mmr2v2: updated.mmr2v2,
        mmr3v3: updated.mmr3v3,
        peakMmr,
        wins: updated.wins,
        goals: updated.goals,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return { updated, mmrDelta, xpEarned };
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('isPublic', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    const entries: LeaderboardEntry[] = [];
    snap.forEach((docSnap) => {
      entries.push(docSnap.data() as LeaderboardEntry);
    });
    entries.sort((a, b) => b.peakMmr - a.peakMmr);
    return entries.slice(0, 25);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveHighlightClip(user: User, clip: HighlightClip): Promise<void> {
  const safeId = clip.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `clip-${Date.now()}`;
  const path = `players/${user.uid}/highlights/${safeId}`;
  const trimmedFrames = clip.frames.slice(-150);
  const trimmedCars = clip.carsMeta.slice(0, 8);
  if (trimmedFrames.length < 2 || trimmedCars.length < 1) return;

  try {
    await setDoc(doc(db, 'players', user.uid, 'highlights', safeId), {
      id: safeId,
      ownerId: user.uid,
      matchId: String(clip.matchId || 'match').slice(0, 128),
      kind: clip.kind,
      title: String(clip.title || 'Match Highlight').slice(0, 80),
      playerName: String(clip.playerName || 'Driver').slice(0, 32),
      playerId: String(clip.playerId || '').slice(0, 128),
      team: clip.team === 1 ? 1 : 0,
      assisterName: clip.assisterName ? String(clip.assisterName).slice(0, 32) : null,
      arena: clip.arena,
      mode: clip.mode,
      playlist: clip.playlist,
      ballScale: Math.max(0.5, Math.min(2.5, Number(clip.ballScale) || 1)),
      speedKph: Math.max(0, Math.min(500, Math.round(clip.speedKph) || 0)),
      scoreBlue: Math.max(0, Math.min(200, Math.round(clip.scoreBlue) || 0)),
      scoreOrange: Math.max(0, Math.min(200, Math.round(clip.scoreOrange) || 0)),
      explosion: String(clip.explosion || 'shockwave').slice(0, 24),
      peakTime: Math.max(0, Math.min(30, Number(clip.peakTime) || 0)),
      duration: Math.max(0.1, Math.min(30, Number(clip.duration) || 1)),
      carsMeta: trimmedCars,
      frames: trimmedFrames,
      recordedAt: Math.max(1, Number(clip.recordedAt) || Date.now()),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchHighlightClips(user: User): Promise<HighlightClip[]> {
  const path = `players/${user.uid}/highlights`;
  try {
    const q = query(
      collection(db, 'players', user.uid, 'highlights'),
      where('ownerId', '==', user.uid),
      limit(24)
    );
    const snap = await getDocs(q);
    const list: HighlightClip[] = [];
    snap.forEach((d) => {
      list.push(d.data() as HighlightClip);
    });
    list.sort((a, b) => b.recordedAt - a.recordedAt);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteHighlightClip(user: User, clipId: string): Promise<void> {
  const safeId = clipId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const path = `players/${user.uid}/highlights/${safeId}`;
  try {
    await deleteDoc(doc(db, 'players', user.uid, 'highlights', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

