import { DEFAULT_GOOGLE_CLIENT_ID } from '../config';
import {
  createEmptyDatabase,
  type SyncConfig,
  type UnsyncedTracker,
  type WorkoutDatabase,
} from '../types/models';

const DB_NAME = 'ironlog-workout-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const KEY_DATABASE = 'database';
const KEY_UNSYNCED = 'unsynced';
const KEY_SYNC_CONFIG = 'sync_config';

const LS_PREFIX = 'ironlog_fallback_';

export function createDefaultUnsynced(): UnsyncedTracker {
  return {
    exerciseIds: [],
    routineIds: [],
    sessionIds: [],
    setIds: [],
    dirty: false,
    lastSyncedAt: null,
  };
}

export function createDefaultSyncConfig(): SyncConfig {
  return {
    googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
    spreadsheetId: '',
    spreadsheetUrl: '',
    spreadsheetTitle: '',
    userEmail: '',
    autoSync: true,
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem(LS_PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => resolve(null);
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) {
    try {
      localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    } catch {
      // ignore storage quota errors
    }
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalDatabase(): Promise<WorkoutDatabase> {
  const stored = await idbGet<WorkoutDatabase>(KEY_DATABASE);
  if (!stored) return createEmptyDatabase();
  return {
    exercises: Array.isArray(stored.exercises) ? stored.exercises : [],
    routines: Array.isArray(stored.routines) ? stored.routines : [],
    routineExercises: Array.isArray(stored.routineExercises) ? stored.routineExercises : [],
    sessions: Array.isArray(stored.sessions) ? stored.sessions : [],
    sessionExercises: Array.isArray(stored.sessionExercises) ? stored.sessionExercises : [],
    sets: Array.isArray(stored.sets)
      ? stored.sets.map((s) => ({ ...s, injury: Boolean(s.injury) }))
      : [],
  };
}

export async function saveLocalDatabase(db: WorkoutDatabase): Promise<void> {
  await idbSet(KEY_DATABASE, db);
}

export async function loadUnsyncedTracker(): Promise<UnsyncedTracker> {
  const stored = await idbGet<UnsyncedTracker>(KEY_UNSYNCED);
  return stored ? { ...createDefaultUnsynced(), ...stored } : createDefaultUnsynced();
}

export async function saveUnsyncedTracker(tracker: UnsyncedTracker): Promise<void> {
  await idbSet(KEY_UNSYNCED, tracker);
}

export async function loadSyncConfig(): Promise<SyncConfig> {
  const stored = await idbGet<SyncConfig>(KEY_SYNC_CONFIG);
  const defaults = createDefaultSyncConfig();
  if (!stored) return defaults;
  return {
    ...defaults,
    ...stored,
    googleClientId: stored.googleClientId?.trim() || defaults.googleClientId,
  };
}

export async function saveSyncConfig(config: SyncConfig): Promise<void> {
  await idbSet(KEY_SYNC_CONFIG, config);
}

const GOOGLE_AUTH_STORAGE_KEY = 'workout_google_auth_v1';

export interface CachedGoogleAuth {
  accessToken: string;
  expiresAt: number;
}

export function loadCachedGoogleAuth(nowMs = Date.now()): CachedGoogleAuth | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GOOGLE_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedGoogleAuth>;
    if (
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken ||
      typeof parsed.expiresAt !== 'number' ||
      !Number.isFinite(parsed.expiresAt)
    ) {
      localStorage.removeItem(GOOGLE_AUTH_STORAGE_KEY);
      return null;
    }
    if (parsed.expiresAt <= nowMs) {
      localStorage.removeItem(GOOGLE_AUTH_STORAGE_KEY);
      return null;
    }
    return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

export function saveCachedGoogleAuth(auth: CachedGoogleAuth): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GOOGLE_AUTH_STORAGE_KEY, JSON.stringify(auth));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedGoogleAuth(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(GOOGLE_AUTH_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

