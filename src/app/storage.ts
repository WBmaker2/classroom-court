import type { FontSize, Progress, Settings } from '../domain/types';

export const STORAGE_PREFIX = 'classroom-court:v1:';
export const STORAGE_KEYS = {
  settings: `${STORAGE_PREFIX}settings`,
  progress: `${STORAGE_PREFIX}progress`,
  playlist: `${STORAGE_PREFIX}playlist`,
} as const;

export type Playlist = { ids: string[] };
export const PLAYLIST_MAX = 12;
export const EMPTY_PLAYLIST: Playlist = Object.freeze({ ids: [] });

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  fontSize: 'md',
  thinkSec: 10,
  discussSec: 120,
  reducedMotion: false,
});

export const DEFAULT_PROGRESS: Progress = Object.freeze({
  seenIds: [],
  doneByDate: {},
  lastCaseId: null,
});

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const FONT_SIZES: readonly FontSize[] = ['md', 'lg', 'xl'];
const THINK_SECONDS = [0, 10, 20] as const;
const DISCUSS_SECONDS = [60, 120, 180] as const;
const CASE_ID_PATTERN = /^c(0[1-9]|[12][0-9]|3[0-6])$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DONE_DAYS = 31;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCaseId(value: unknown): value is string {
  return typeof value === 'string' && CASE_ID_PATTERN.test(value);
}

export function getLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function readJson(storage: StorageLike | null, key: string): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function normalizeSettings(raw: unknown): Settings {
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (!isRecord(raw)) return settings;

  if (typeof raw.fontSize === 'string' && FONT_SIZES.includes(raw.fontSize as FontSize)) {
    settings.fontSize = raw.fontSize as FontSize;
  }
  if (
    typeof raw.thinkSec === 'number' &&
    (THINK_SECONDS as readonly number[]).includes(raw.thinkSec)
  ) {
    settings.thinkSec = raw.thinkSec as Settings['thinkSec'];
  }
  if (
    typeof raw.discussSec === 'number' &&
    (DISCUSS_SECONDS as readonly number[]).includes(raw.discussSec)
  ) {
    settings.discussSec = raw.discussSec as Settings['discussSec'];
  }
  if (typeof raw.reducedMotion === 'boolean') {
    settings.reducedMotion = raw.reducedMotion;
  }
  return settings;
}

export function pruneDoneByDate(input: Record<string, number>, today?: string): Record<string, number> {
  const validEntries = Object.entries(input).filter(
    ([date, count]) =>
      DATE_PATTERN.test(date) && Number.isInteger(count) && count >= 0 && (!today || date <= today),
  );
  validEntries.sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
  const result: Record<string, number> = {};
  for (const [date, count] of validEntries.slice(0, MAX_DONE_DAYS)) {
    result[date] = count;
  }
  return result;
}

export function normalizeProgress(raw: unknown): Progress {
  if (!isRecord(raw)) {
    return { seenIds: [], doneByDate: {}, lastCaseId: null };
  }

  const seen: string[] = [];
  if (Array.isArray(raw.seenIds)) {
    for (const value of raw.seenIds) {
      if (isCaseId(value) && !seen.includes(value)) seen.push(value);
    }
  }

  const done: Record<string, number> = {};
  if (isRecord(raw.doneByDate)) {
    for (const [date, count] of Object.entries(raw.doneByDate)) {
      if (DATE_PATTERN.test(date) && typeof count === 'number' && Number.isInteger(count) && count >= 0) {
        done[date] = count;
      }
    }
  }

  return {
    seenIds: seen.slice(-100),
    doneByDate: pruneDoneByDate(done),
    lastCaseId: isCaseId(raw.lastCaseId) ? raw.lastCaseId : null,
  };
}

export function loadSettings(storage: StorageLike | null = getLocalStorage()): Settings {
  return normalizeSettings(readJson(storage, STORAGE_KEYS.settings));
}

export function saveSettings(
  settings: Settings,
  storage: StorageLike | null = getLocalStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function normalizePlaylist(raw: unknown): Playlist {
  const ids: string[] = [];
  if (isRecord(raw) && Array.isArray(raw.ids)) {
    for (const value of raw.ids) {
      if (isCaseId(value) && !ids.includes(value)) ids.push(value);
    }
  }
  return { ids: ids.slice(0, PLAYLIST_MAX) };
}

export function loadPlaylist(storage: StorageLike | null = getLocalStorage()): Playlist {
  return normalizePlaylist(readJson(storage, STORAGE_KEYS.playlist));
}

export function savePlaylist(
  playlist: Playlist,
  storage: StorageLike | null = getLocalStorage(),
): boolean {
  if (!storage) return false;
  try {
    if (playlist.ids.length === 0) {
      storage.removeItem(STORAGE_KEYS.playlist);
    } else {
      storage.setItem(STORAGE_KEYS.playlist, JSON.stringify({ ids: playlist.ids.slice(0, PLAYLIST_MAX) }));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadProgress(storage: StorageLike | null = getLocalStorage()): Progress {
  return normalizeProgress(readJson(storage, STORAGE_KEYS.progress));
}

export function saveProgress(
  progress: Progress,
  storage: StorageLike | null = getLocalStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEYS.progress, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function clearAppStorage(
  localStorage: StorageLike | null = getLocalStorage(),
  sessionStorage: StorageLike | null = getSessionStorage(),
): void {
  for (const store of [localStorage, sessionStorage]) {
    if (!store) continue;
    try {
      const keys: string[] = [];
      for (let i = 0; i < (store as Storage).length; i += 1) {
        const key = (store as Storage).key(i);
        if (key && key.startsWith(STORAGE_PREFIX)) keys.push(key);
      }
      for (const key of keys) store.removeItem(key);
      store.removeItem(STORAGE_KEYS.settings);
      store.removeItem(STORAGE_KEYS.progress);
      store.removeItem(STORAGE_KEYS.playlist);
    } catch {
      // Storage can be unavailable or frozen; resetting in memory still works.
    }
  }
}

export function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  length: number;
  key(index: number): string | null;
  dump(): Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}
