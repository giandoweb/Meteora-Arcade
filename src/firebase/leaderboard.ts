import {
  collection,
  doc,
  documentId,
  DocumentData,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import { STORAGE_KEYS } from '../game/types';

export const LEADERBOARD_COLLECTION = 'leaderboard';

export const PLAYER_KEY_REGEX = /^[a-z0-9][a-z0-9_-]*$/;
export const DISPLAY_NAME_REGEX = /^[a-zA-Z0-9À-ÿ _-]+$/;

export type LeaderboardScope = 'top10' | 'top100' | 'all';

export interface PlayerIdentity {
  playerKey: string;
  displayName: string;
}

export interface LeaderboardEntry {
  playerKey: string;
  displayName: string;
  bestScore: number;
  bestLevel: number;
  gamesPlayed: number;
  updatedAtMs: number;
}

export interface LeaderboardPage {
  entries: LeaderboardEntry[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export function sanitizeDisplayName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function normalizePlayerKey(raw: string): string {
  return sanitizeDisplayName(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}

export function validatePlayerName(raw: string): {
  valid: boolean;
  error: string | null;
  displayName: string;
  playerKey: string;
} {
  const displayName = sanitizeDisplayName(raw);
  if (displayName.length < 2) {
    return {
      valid: false,
      error: 'Inserisci almeno 2 caratteri.',
      displayName,
      playerKey: '',
    };
  }
  if (displayName.length > 20) {
    return {
      valid: false,
      error: 'Massimo 20 caratteri.',
      displayName,
      playerKey: '',
    };
  }
  if (!DISPLAY_NAME_REGEX.test(displayName)) {
    return {
      valid: false,
      error: 'Usa solo lettere, numeri, spazi, - o _.',
      displayName,
      playerKey: '',
    };
  }

  const playerKey = normalizePlayerKey(displayName);
  if (playerKey.length < 2 || !PLAYER_KEY_REGEX.test(playerKey)) {
    return {
      valid: false,
      error: 'Scegli un nome con almeno 2 lettere o numeri.',
      displayName,
      playerKey: '',
    };
  }

  return { valid: true, error: null, displayName, playerKey };
}

export type RegisterResult =
  | { status: 'ok'; player: PlayerIdentity; returning: boolean }
  | { status: 'taken'; error: string }
  | { status: 'invalid'; error: string }
  | { status: 'error'; error: string };

export function getSavedDevicePlayers(): PlayerIdentity[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.savedPlayers);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PlayerIdentity =>
        item &&
        typeof item.playerKey === 'string' &&
        item.playerKey.length >= 2 &&
        typeof item.displayName === 'string' &&
        item.displayName.length >= 2
    );
  } catch {
    return [];
  }
}

export function rememberDevicePlayer(player: PlayerIdentity): PlayerIdentity[] {
  const existing = getSavedDevicePlayers().filter(
    (p) => p.playerKey !== player.playerKey
  );
  const updated = [player, ...existing].slice(0, 8);
  try {
    window.localStorage.setItem(STORAGE_KEYS.savedPlayers, JSON.stringify(updated));
    window.localStorage.setItem(STORAGE_KEYS.player, JSON.stringify(player));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export async function registerPlayerName(rawName: string): Promise<RegisterResult> {
  const check = validatePlayerName(rawName);
  if (!check.valid) {
    return { status: 'invalid', error: check.error ?? 'Nome non valido.' };
  }

  // First check if this exact name was already registered on THIS device!
  const localMatch = getSavedDevicePlayers().find(
    (p) => p.playerKey === check.playerKey
  );
  if (localMatch) {
    rememberDevicePlayer(localMatch);
    return {
      status: 'ok',
      player: localMatch,
      returning: true,
    };
  }

  const path = `${LEADERBOARD_COLLECTION}/${check.playerKey}`;
  const ref = doc(db, LEADERBOARD_COLLECTION, check.playerKey);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return {
        status: 'taken',
        error:
          'Questo nome è già usato da un altro giocatore. Scegline uno diverso.',
      };
    }

    await setDoc(ref, {
      playerKey: check.playerKey,
      displayName: check.displayName,
      bestScore: 0,
      bestLevel: 1,
      gamesPlayed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const player: PlayerIdentity = {
      playerKey: check.playerKey,
      displayName: check.displayName,
    };
    rememberDevicePlayer(player);

    return {
      status: 'ok',
      player,
      returning: false,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('already exists') || msg.includes('permission')) {
      try {
        const verifySnap = await getDoc(ref);
        if (verifySnap.exists()) {
          return {
            status: 'taken',
            error:
              'Questo nome è già usato da un altro giocatore. Scegline uno diverso.',
          };
        }
      } catch {
        // Fall through to structured error
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return {
      status: 'error',
      error: 'Impossibile salvare il nome ora. Riprova tra poco.',
    };
  }
}

export async function recordRunScore(
  player: PlayerIdentity,
  score: number,
  level: number
): Promise<{ bestScore: number; bestLevel: number; improved: boolean } | null> {
  const safeScore = Math.max(0, Math.min(10000000, Math.floor(score)));
  const safeLevel = Math.max(1, Math.min(999, Math.floor(level)));
  const path = `${LEADERBOARD_COLLECTION}/${player.playerKey}`;
  const ref = doc(db, LEADERBOARD_COLLECTION, player.playerKey);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          playerKey: player.playerKey,
          displayName: player.displayName,
          bestScore: 0,
          bestLevel: 1,
          gamesPlayed: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { bestScore: safeScore, bestLevel: safeLevel, improved: safeScore > 0 };
      }

      const data = snap.data();
      const prevScore = typeof data.bestScore === 'number' ? data.bestScore : 0;
      const prevLevel = typeof data.bestLevel === 'number' ? data.bestLevel : 1;
      const prevGames = typeof data.gamesPlayed === 'number' ? data.gamesPlayed : 0;

      const clampedScore = Math.min(prevScore + 500000, Math.max(prevScore, safeScore));
      const clampedLevel = Math.min(prevLevel + 200, Math.max(prevLevel, safeLevel));

      tx.update(ref, {
        bestScore: clampedScore,
        bestLevel: clampedLevel,
        gamesPlayed: prevGames + 1,
        updatedAt: serverTimestamp(),
      });

      return {
        bestScore: clampedScore,
        bestLevel: clampedLevel,
        improved: clampedScore > prevScore,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchLeaderboardPage(
  pageSize: number,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null
): Promise<LeaderboardPage> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(pageSize)));
  const path = LEADERBOARD_COLLECTION;
  try {
    const colRef = collection(db, path);
    const q = cursor
      ? query(
          colRef,
          where('bestScore', '>=', 0),
          orderBy('bestScore', 'desc'),
          orderBy(documentId()),
          startAfter(cursor),
          limit(safeLimit)
        )
      : query(
          colRef,
          where('bestScore', '>=', 0),
          orderBy('bestScore', 'desc'),
          orderBy(documentId()),
          limit(safeLimit)
        );
    const snap = await getDocs(q);
    const entries: LeaderboardEntry[] = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.updatedAt as Timestamp | undefined;
      return {
        playerKey: String(data.playerKey ?? d.id),
        displayName: String(data.displayName ?? d.id),
        bestScore: typeof data.bestScore === 'number' ? data.bestScore : 0,
        bestLevel: typeof data.bestLevel === 'number' ? data.bestLevel : 1,
        gamesPlayed: typeof data.gamesPlayed === 'number' ? data.gamesPlayed : 0,
        updatedAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0,
      };
    });

    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      entries,
      lastDoc,
      hasMore: snap.docs.length === safeLimit,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLeaderboardCount(): Promise<number> {
  const path = LEADERBOARD_COLLECTION;
  try {
    const q = query(collection(db, path), where('bestScore', '>=', 0));
    const snap = await getCountFromServer(q);
    return snap.data().count;
  } catch {
    return 0;
  }
}
