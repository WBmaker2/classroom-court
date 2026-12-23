import { joinHash } from '../app/router';

export const HOST_SESSION_KEY = 'classroom-court:v1:host-rooms';
export const JOIN_SESSION_KEY = 'classroom-court:v1:join-rooms';

export type HostRecord = {
  hostToken: string;
  expectedCount: number;
  caseId: string;
  usedCaseIds: string[];
  createdAt: number;
};

export type JoinRecord = {
  voterId: string;
  anonNo: number;
  submittedCaseIds: string[];
};

const fallbackMemory = new Map<string, string>();

function readSessionValue(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return fallbackMemory.get(key) ?? null;
  }
}

function writeSessionValue(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    fallbackMemory.set(key, value);
  }
}

function removeSessionValue(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    fallbackMemory.delete(key);
  }
}

function readMap<T>(key: string): Record<string, T> {
  const raw = readSessionValue(key);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
  } catch {
    // Ignore broken session data and start clean.
  }
  return {};
}

function writeMap<T>(key: string, map: Record<string, T>): void {
  if (Object.keys(map).length === 0) {
    removeSessionValue(key);
    return;
  }
  writeSessionValue(key, JSON.stringify(map));
}

export function getHostRecord(code: string): HostRecord | null {
  const record = readMap<HostRecord>(HOST_SESSION_KEY)[code];
  if (!record || typeof record.hostToken !== 'string' || typeof record.caseId !== 'string') {
    return null;
  }
  return {
    hostToken: record.hostToken,
    expectedCount: Number.isInteger(record.expectedCount) ? record.expectedCount : 30,
    caseId: record.caseId,
    usedCaseIds: Array.isArray(record.usedCaseIds) ? record.usedCaseIds.filter((id) => typeof id === 'string') : [],
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : Date.now(),
  };
}

export function saveHostRecord(code: string, record: HostRecord): void {
  const map = readMap<HostRecord>(HOST_SESSION_KEY);
  map[code] = record;
  writeMap(HOST_SESSION_KEY, map);
}

export function removeHostRecord(code: string): void {
  const map = readMap<HostRecord>(HOST_SESSION_KEY);
  delete map[code];
  writeMap(HOST_SESSION_KEY, map);
}

export function getHostRecords(): Record<string, HostRecord> {
  return readMap<HostRecord>(HOST_SESSION_KEY);
}

export function findHostRoomForCase(caseId: string): { code: string; record: HostRecord } | null {
  for (const [code, raw] of Object.entries(getHostRecords())) {
    const record = getHostRecord(code);
    if (record && raw && record.caseId === caseId) {
      return { code, record };
    }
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

export function getJoinRecord(code: string): JoinRecord | null {
  const record = readMap<JoinRecord>(JOIN_SESSION_KEY)[code];
  if (!record || typeof record.voterId !== 'string') return null;
  return {
    voterId: record.voterId,
    anonNo: Number.isInteger(record.anonNo) && record.anonNo >= 1 && record.anonNo <= 30 ? record.anonNo : anonNoFromVoterId(record.voterId),
    submittedCaseIds: Array.isArray(record.submittedCaseIds)
      ? record.submittedCaseIds.filter((id) => typeof id === 'string')
      : [],
  };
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

export function ensureJoinRecord(code: string): JoinRecord {
  const existing = getJoinRecord(code);
  if (existing) return existing;
  const voterId = randomUuid();
  const record: JoinRecord = {
    voterId,
    anonNo: anonNoFromVoterId(voterId),
    submittedCaseIds: [],
  };
  saveJoinRecord(code, record);
  return record;
}

export function saveJoinRecord(code: string, record: JoinRecord): void {
  const map = readMap<JoinRecord>(JOIN_SESSION_KEY);
  map[code] = record;
  writeMap(JOIN_SESSION_KEY, map);
}

export function removeJoinRecord(code: string): void {
  const map = readMap<JoinRecord>(JOIN_SESSION_KEY);
  delete map[code];
  writeMap(JOIN_SESSION_KEY, map);
}

export function buildJoinUrl(code: string): string {
  const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return `${base}${joinHash(code)}`;
}
