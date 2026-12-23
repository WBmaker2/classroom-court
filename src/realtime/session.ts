import { joinHash } from '../app/router';

export const HOST_SESSION_KEY = 'classroom-court:v1:host-rooms';
export const JOIN_SESSION_KEY = 'classroom-court:v1:join-rooms';
export const QR_RECORD_TTL_MS = 24 * 60 * 60 * 1000;

export type HostRecord = {
  hostToken: string;
  expectedCount: number;
  caseId: string;
  usedCaseIds: string[];
  createdAt: number;
  expiresAt: number;
};

export type JoinRecord = {
  voterId: string;
  anonNo: number;
  submittedCaseIds: string[];
  expiresAt: number;
};

type StoreKind = 'local' | 'session';

const fallbackMaps: Record<StoreKind, Map<string, string>> = {
  local: new Map(),
  session: new Map(),
};

function browserStorage(kind: StoreKind): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readValue(kind: StoreKind, key: string): string | null {
  const storage = browserStorage(kind);
  if (storage) {
    try {
      return storage.getItem(key);
    } catch {
      return fallbackMaps[kind].get(key) ?? null;
    }
  }
  return fallbackMaps[kind].get(key) ?? null;
}

function writeValue(kind: StoreKind, key: string, value: string): void {
  const storage = browserStorage(kind);
  if (storage) {
    try {
      storage.setItem(key, value);
      return;
    } catch {
      // Storage may be blocked; keep a tab-lifetime fallback.
    }
  }
  fallbackMaps[kind].set(key, value);
}

function removeValue(kind: StoreKind, key: string): void {
  const storage = browserStorage(kind);
  if (storage) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore cleanup failures; fallback is cleared below.
    }
  }
  fallbackMaps[kind].delete(key);
}

function readMap<T>(kind: StoreKind, key: string): Record<string, T> {
  const raw = readValue(kind, key);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
  } catch {
    // Ignore broken records and start clean.
  }
  return {};
}

function writeMap<T>(kind: StoreKind, key: string, map: Record<string, T>): void {
  if (Object.keys(map).length === 0) {
    removeValue(kind, key);
    return;
  }
  writeValue(kind, key, JSON.stringify(map));
}

function normalizeHost(raw: unknown, now: number): HostRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Partial<HostRecord>;
  if (typeof record.hostToken !== 'string' || typeof record.caseId !== 'string') return null;
  const createdAt = typeof record.createdAt === 'number' ? record.createdAt : now;
  const expiresAt = typeof record.expiresAt === 'number' ? record.expiresAt : createdAt + QR_RECORD_TTL_MS;
  if (expiresAt <= now) return null;
  return {
    hostToken: record.hostToken,
    expectedCount: Number.isInteger(record.expectedCount) ? (record.expectedCount as number) : 30,
    caseId: record.caseId,
    usedCaseIds: Array.isArray(record.usedCaseIds)
      ? record.usedCaseIds.filter((id): id is string => typeof id === 'string')
      : [],
    createdAt,
    expiresAt,
  };
}

export function getHostRecord(code: string): HostRecord | null {
  const now = Date.now();
  const fromSession = normalizeHost(readMap<HostRecord>('session', HOST_SESSION_KEY)[code], now);
  if (fromSession) return fromSession;
  const fromLocal = normalizeHost(readMap<HostRecord>('local', HOST_SESSION_KEY)[code], now);
  if (fromLocal) return fromLocal;
  return null;
}

export function saveHostRecord(code: string, record: HostRecord, persistent = false): void {
  removeHostRecord(code);
  const normalized: HostRecord = {
    ...record,
    expiresAt: record.expiresAt || record.createdAt + QR_RECORD_TTL_MS,
  };
  const kind: StoreKind = persistent ? 'local' : 'session';
  const map = readMap<HostRecord>(kind, HOST_SESSION_KEY);
  map[code] = normalized;
  writeMap(kind, HOST_SESSION_KEY, map);
}

export function removeHostRecord(code: string): void {
  for (const kind of ['local', 'session'] as const) {
    const map = readMap<HostRecord>(kind, HOST_SESSION_KEY);
    if (code in map) {
      delete map[code];
      writeMap(kind, HOST_SESSION_KEY, map);
    }
  }
}

export function getHostRecords(): Record<string, HostRecord> {
  const now = Date.now();
  const merged: Record<string, HostRecord> = {};
  for (const kind of ['local', 'session'] as const) {
    for (const [code, raw] of Object.entries(readMap<HostRecord>(kind, HOST_SESSION_KEY))) {
      const record = normalizeHost(raw, now);
      if (record) merged[code] = record;
    }
  }
  return merged;
}

export function findHostRoomForCase(caseId: string): { code: string; record: HostRecord } | null {
  for (const [code, record] of Object.entries(getHostRecords())) {
    if (record.caseId === caseId) return { code, record };
  }
  return null;
}

export function anonNoFromVoterId(voterId: string): number {
  const hex = voterId.replace(/-/g, '').slice(0, 8);
  const value = Number.parseInt(hex, 16);
  if (!Number.isFinite(value)) return 1;
  return (value % 30) + 1;
}

export function formatAnonNo(value: number): string {
  return String(value).padStart(2, '0');
}

function normalizeJoin(raw: unknown, now: number): JoinRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Partial<JoinRecord>;
  if (typeof record.voterId !== 'string') return null;
  const expiresAt = typeof record.expiresAt === 'number' ? record.expiresAt : now + QR_RECORD_TTL_MS;
  if (expiresAt <= now) return null;
  return {
    voterId: record.voterId,
    anonNo:
      Number.isInteger(record.anonNo) && (record.anonNo as number) >= 1 && (record.anonNo as number) <= 30
        ? (record.anonNo as number)
        : anonNoFromVoterId(record.voterId),
    submittedCaseIds: Array.isArray(record.submittedCaseIds)
      ? record.submittedCaseIds.filter((id): id is string => typeof id === 'string')
      : [],
    expiresAt,
  };
}

export function getJoinRecord(code: string): JoinRecord | null {
  const now = Date.now();
  const rawLocal = readMap<JoinRecord>('local', JOIN_SESSION_KEY)[code];
  const normalized = normalizeJoin(rawLocal, now);
  if (normalized) return normalized;
  return null;
}

export function ensureJoinRecord(code: string): JoinRecord {
  const existing = getJoinRecord(code);
  if (existing) return existing;
  const voterId = randomUuid();
  const record: JoinRecord = {
    voterId,
    anonNo: anonNoFromVoterId(voterId),
    submittedCaseIds: [],
    expiresAt: Date.now() + QR_RECORD_TTL_MS,
  };
  saveJoinRecord(code, record);
  return record;
}

export function saveJoinRecord(code: string, record: JoinRecord): void {
  const map = readMap<JoinRecord>('local', JOIN_SESSION_KEY);
  map[code] = {
    ...record,
    expiresAt: record.expiresAt || Date.now() + QR_RECORD_TTL_MS,
  };
  writeMap('local', JOIN_SESSION_KEY, map);
}

export function removeJoinRecord(code: string): void {
  for (const kind of ['local', 'session'] as const) {
    const map = readMap<JoinRecord>(kind, JOIN_SESSION_KEY);
    if (code in map) {
      delete map[code];
      writeMap(kind, JOIN_SESSION_KEY, map);
    }
  }
}

export function buildJoinUrl(code: string): string {
  const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return `${base}${joinHash(code)}`;
}

export function randomUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
