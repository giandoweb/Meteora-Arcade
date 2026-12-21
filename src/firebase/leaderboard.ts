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
export const PLAYER_AUTH_COLLECTION = 'player_auth';

export const PLAYER_KEY_REGEX = /^[a-z0-9][a-z0-9_-]*$/;
export const DISPLAY_NAME_REGEX = /^[a-zA-Z0-9À-ÿ _-]+$/;

export type LeaderboardScope = 'top10' | 'top100' | 'all';

export interface PlayerIdentity {
  playerKey: string;
  displayName: string;
  hasPassword?: boolean;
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

// ---------------- Multi-layer device storage (localStorage + Cookie + IndexedDB) ----------------

const COOKIE_PLAYERS_NAME = 'meteora_saved_players_v1';
const COOKIE_ACTIVE_NAME = 'meteora_player_v1';
const IDB_NAME = 'meteora_device_store';
const IDB_STORE = 'profiles';

function isValidPlayer(item: unknown): item is PlayerIdentity {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Partial<PlayerIdentity>;
  return (
    typeof obj.playerKey === 'string' &&
    obj.playerKey.length >= 2 &&
    PLAYER_KEY_REGEX.test(obj.playerKey) &&
    typeof obj.displayName === 'string' &&
    obj.displayName.length >= 2
  );
}

function readCookie(name: string): string | null {
  try {
    const prefix = `${name}=`;
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeCookie(name: string, value: string): void {
  try {
    const maxAge = 60 * 60 * 24 * 365 * 2; // 2 years
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in restricted contexts
  }
}

function mergePlayerLists(primary: PlayerIdentity[], secondary: PlayerIdentity[]): PlayerIdentity[] {
  const map = new Map<string, PlayerIdentity>();
  for (const p of [...primary, ...secondary]) {
    if (!isValidPlayer(p)) continue;
    const prev = map.get(p.playerKey);
    if (!prev) {
      map.set(p.playerKey, p);
    } else if (p.hasPassword && !prev.hasPassword) {
      map.set(p.playerKey, { ...prev, hasPassword: true });
    }
  }
  return Array.from(map.values()).slice(0, 8);
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains(IDB_STORE)) {
          dbInst.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbProfiles(): Promise<{ active: PlayerIdentity | null; list: PlayerIdentity[] }> {
  const dbInst = await openIdb();
  if (!dbInst) return { active: null, list: [] };
  return new Promise((resolve) => {
    try {
      const tx = dbInst.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const listReq = store.get('savedPlayers');
      const activeReq = store.get('activePlayer');
      tx.oncomplete = () => {
        const list = Array.isArray(listReq.result) ? listReq.result.filter(isValidPlayer) : [];
        const active = isValidPlayer(activeReq.result) ? activeReq.result : null;
        dbInst.close();
        resolve({ active, list });
      };
      tx.onerror = () => {
        dbInst.close();
        resolve({ active: null, list: [] });
      };
    } catch {
      dbInst.close();
      resolve({ active: null, list: [] });
    }
  });
}

function writeIdbProfiles(active: PlayerIdentity | null, list: PlayerIdentity[]): void {
  void openIdb().then((dbInst) => {
    if (!dbInst) return;
    try {
      const tx = dbInst.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(list, 'savedPlayers');
      if (active) {
        store.put(active, 'activePlayer');
      }
      tx.oncomplete = () => dbInst.close();
      tx.onerror = () => dbInst.close();
    } catch {
      dbInst.close();
    }
  });
}

export function getSavedDevicePlayers(): PlayerIdentity[] {
  let lsList: PlayerIdentity[] = [];
  let cookieList: PlayerIdentity[] = [];
  let lsActive: PlayerIdentity | null = null;
  let cookieActive: PlayerIdentity | null = null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.savedPlayers);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) lsList = parsed.filter(isValidPlayer);
    }
    const rawActive = window.localStorage.getItem(STORAGE_KEYS.player);
    if (rawActive) {
      const parsed = JSON.parse(rawActive);
      if (isValidPlayer(parsed)) lsActive = parsed;
    }
  } catch {
    // Ignore storage read errors
  }

  try {
    const rawC = readCookie(COOKIE_PLAYERS_NAME);
    if (rawC) {
      const parsed = JSON.parse(rawC);
      if (Array.isArray(parsed)) cookieList = parsed.filter(isValidPlayer);
    }
    const rawCA = readCookie(COOKIE_ACTIVE_NAME);
    if (rawCA) {
      const parsed = JSON.parse(rawCA);
      if (isValidPlayer(parsed)) cookieActive = parsed;
    }
  } catch {
    // Ignore cookie parse errors
  }

  const extras: PlayerIdentity[] = [];
  if (lsActive) extras.push(lsActive);
  if (cookieActive) extras.push(cookieActive);
  return mergePlayerLists(lsList, [...cookieList, ...extras]);
}

export function readActiveDevicePlayer(): PlayerIdentity | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.player);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidPlayer(parsed)) return parsed;
    }
  } catch {
    // Fall through to cookie
  }
  try {
    const rawC = readCookie(COOKIE_ACTIVE_NAME);
    if (rawC) {
      const parsed = JSON.parse(rawC);
      if (isValidPlayer(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return getSavedDevicePlayers()[0] ?? null;
}

export function rememberDevicePlayer(player: PlayerIdentity): PlayerIdentity[] {
  const merged = mergePlayerLists([player], getSavedDevicePlayers());
  const listJson = JSON.stringify(merged);
  const activeJson = JSON.stringify(player);
  try {
    window.localStorage.setItem(STORAGE_KEYS.savedPlayers, listJson);
    window.localStorage.setItem(STORAGE_KEYS.player, activeJson);
  } catch {
    // Ignore quota errors
  }
  writeCookie(COOKIE_PLAYERS_NAME, listJson);
  writeCookie(COOKIE_ACTIVE_NAME, activeJson);
  writeIdbProfiles(player, merged);
  return merged;
}

/**
 * Restores saved profiles from IndexedDB backup if localStorage/cookies were cleared.
 */
export async function hydrateDevicePlayers(): Promise<{
  active: PlayerIdentity | null;
  list: PlayerIdentity[];
}> {
  const currentList = getSavedDevicePlayers();
  const currentActive = readActiveDevicePlayer();
  const idb = await readIdbProfiles();

  const merged = mergePlayerLists(currentList, idb.list);
  const active = currentActive ?? idb.active ?? merged[0] ?? null;

  if (active && merged.length > 0) {
    const listJson = JSON.stringify(merged);
    const activeJson = JSON.stringify(active);
    try {
      window.localStorage.setItem(STORAGE_KEYS.savedPlayers, listJson);
      window.localStorage.setItem(STORAGE_KEYS.player, activeJson);
    } catch {
      // Ignore
    }
    writeCookie(COOKIE_PLAYERS_NAME, listJson);
    writeCookie(COOKIE_ACTIVE_NAME, activeJson);
    writeIdbProfiles(active, merged);
  }

  return { active, list: merged };
}

// ---------------- Salted SHA-256 Password Helpers ----------------

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

async function hashPassword(salt: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`meteora:${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function protectPlayerWithPassword(
  player: PlayerIdentity,
  rawPassword: string
): Promise<{ ok: true; player: PlayerIdentity } | { ok: false; error: string }> {
  const password = rawPassword.trim();
  if (password.length < 4) {
    return { ok: false, error: 'Inserisci almeno 4 caratteri per la password.' };
  }
  if (password.length > 40) {
    return { ok: false, error: 'Massimo 40 caratteri.' };
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return { ok: false, error: 'Browser non compatibile con la protezione password.' };
  }

  const ref = doc(db, PLAYER_AUTH_COLLECTION, player.playerKey);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updated = { ...player, hasPassword: true };
      rememberDevicePlayer(updated);
      return { ok: true, player: updated };
    }
    const salt = generateSalt();
    const hash = await hashPassword(salt, password);
    await setDoc(ref, {
      playerKey: player.playerKey,
      salt,
      hash,
      createdAt: serverTimestamp(),
    });
    const updated = { ...player, hasPassword: true };
    rememberDevicePlayer(updated);
    return { ok: true, player: updated };
  } catch {
    return { ok: false, error: 'Impossibile salvare la password ora. Riprova.' };
  }
}

export async function checkPlayerHasPassword(playerKey: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, PLAYER_AUTH_COLLECTION, playerKey));
    return snap.exists();
  } catch {
    return false;
  }
}

// ---------------- Name Validation & Registration ----------------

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
  | { status: 'needs_password'; error: string }
  | { status: 'wrong_password'; error: string }
  | { status: 'taken'; error: string }
  | { status: 'invalid'; error: string }
  | { status: 'error'; error: string };

export async function registerPlayerName(
  rawName: string,
  rawPassword = ''
): Promise<RegisterResult> {
  const check = validatePlayerName(rawName);
  if (!check.valid) {
    return { status: 'invalid', error: check.error ?? 'Nome non valido.' };
  }

  const password = rawPassword.trim();
  if (password.length > 0 && password.length < 4) {
    return {
      status: 'invalid',
      error: 'La password deve avere almeno 4 caratteri (oppure lasciala vuota).',
    };
  }

  // 1) Fast path: already recognized on THIS device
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
  const authRef = doc(db, PLAYER_AUTH_COLLECTION, check.playerKey);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      const existingDisplayName = String(existingData.displayName ?? check.displayName);

      // Check whether this account has a recovery password set
      const authSnap = await getDoc(authRef);
      if (authSnap.exists()) {
        if (!password) {
          return {
            status: 'needs_password',
            error: 'Questo nome è protetto da password. Inseriscila per rientrare.',
          };
        }
        const authData = authSnap.data();
        const salt = typeof authData.salt === 'string' ? authData.salt : '';
        const expectedHash = typeof authData.hash === 'string' ? authData.hash : '';
        if (salt && expectedHash && typeof crypto !== 'undefined' && crypto.subtle) {
          const actualHash = await hashPassword(salt, password);
          if (actualHash === expectedHash) {
            const unlocked: PlayerIdentity = {
              playerKey: check.playerKey,
              displayName: existingDisplayName,
              hasPassword: true,
            };
            rememberDevicePlayer(unlocked);
            return {
              status: 'ok',
              player: unlocked,
              returning: true,
            };
          }
        }
        return {
          status: 'wrong_password',
          error: 'Password errata per questo nome.',
        };
      }

      return {
        status: 'taken',
        error:
          'Questo nome è già usato e non ha password di recupero. Impostala dal dispositivo originale oppure scegli un nuovo nome.',
      };
    }

    // 2) Brand-new player name
    await setDoc(ref, {
      playerKey: check.playerKey,
      displayName: check.displayName,
      bestScore: 0,
      bestLevel: 1,
      gamesPlayed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    let hasPassword = false;
    if (password.length >= 4 && typeof crypto !== 'undefined' && crypto.subtle) {
      const salt = generateSalt();
      const hash = await hashPassword(salt, password);
      try {
        await setDoc(authRef, {
          playerKey: check.playerKey,
          salt,
          hash,
          createdAt: serverTimestamp(),
        });
        hasPassword = true;
      } catch {
        // Non-fatal: player profile is still created and remembered on this device
      }
    }

    const player: PlayerIdentity = {
      playerKey: check.playerKey,
      displayName: check.displayName,
      hasPassword,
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
