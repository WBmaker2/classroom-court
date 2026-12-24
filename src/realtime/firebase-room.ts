import {
  doc,
  getDoc,
  onSnapshot,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import type { Choice, Counts } from '../domain/types';
import { getFirebaseBundle } from './firebase-app';
import {
  RoomError,
  parseRoomError,
  type CourtRoomAdapter,
  type PublicRoom,
  type RoomPhase,
} from './room';

function getBundle() {
  return getFirebaseBundle();
}

function normalizeCounts(value: unknown): Counts {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const a = Number(record.a ?? 0);
    const b = Number(record.b ?? 0);
    const abstain = Number(record.abstain ?? 0);
    if ([a, b, abstain].every((n) => Number.isInteger(n) && n >= 0)) {
      return { a, b, abstain };
    }
  }
  return { a: 0, b: 0, abstain: 0 };
}

function toIsoString(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date(0).toISOString();
    }
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return new Date(value).toISOString();
  return new Date(0).toISOString();
}

function normalizePhase(value: unknown): RoomPhase | null {
  return value === 'open' || value === 'closed' || value === 'revealed' || value === 'ended'
    ? value
    : null;
}

function normalizePublicRoom(code: string, data: Record<string, unknown>): PublicRoom | null {
  const phase = normalizePhase(data.phase);
  const caseId = data.caseId;
  if (!phase || typeof caseId !== 'string') return null;

  const room: PublicRoom = {
    case_id: caseId,
    phase,
    expected_count: Number(data.expectedCount ?? 30),
    joined: Number(data.joined ?? 0),
    expires_at: toIsoString(data.expiresAt),
  };
  if (phase === 'revealed' && data.counts !== undefined && data.counts !== null) {
    room.counts = normalizeCounts(data.counts);
  }
  void code;
  return room;
}

async function callFunction<T>(name: string, payload: Record<string, unknown>): Promise<T> {
  try {
    const callable = httpsCallable<Record<string, unknown>, unknown>(getBundle().functions, name);
    const result = await callable(payload);
    return result.data as T;
  } catch (error) {
    throw parseRoomError(error);
  }
}

function watchPublicRoom(
  code: string,
  onRoom: (room: PublicRoom) => void,
  onError: (error: RoomError) => void,
): () => void {
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  try {
    const ref = doc(getBundle().db, 'publicRooms', code);
    unsubscribe = onSnapshot(
      ref,
      (snapshot) => {
        if (closed) return;
        if (!snapshot.exists()) {
          onError(new RoomError('ROOM_NOT_FOUND'));
          return;
        }
        const room = normalizePublicRoom(code, snapshot.data() as Record<string, unknown>);
        if (!room) {
          onError(new RoomError('UNKNOWN'));
          return;
        }
        if (Date.parse(room.expires_at) <= Date.now()) {
          onError(new RoomError('ROOM_EXPIRED'));
          return;
        }
        onRoom(room);
      },
      (error) => {
        if (closed) return;
        const rawCode = (error as { code?: string }).code;
        if (rawCode === 'permission-denied') {
          onError(new RoomError('ROOM_EXPIRED'));
          return;
        }
        onError(parseRoomError(error));
      },
    );
  } catch (error) {
    onError(parseRoomError(error));
    return () => undefined;
  }
  return () => {
    closed = true;
    unsubscribe?.();
  };
}

function watchPublicCount(
  code: string,
  onJoined: (joined: number) => void,
  onError: (error: RoomError) => void,
): () => void {
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  try {
    const ref = doc(getBundle().db, 'publicCounts', code);
    unsubscribe = onSnapshot(
      ref,
      (snapshot) => {
        if (closed) return;
        if (!snapshot.exists()) {
          onJoined(0);
          return;
        }
        const data = snapshot.data() as Record<string, unknown>;
        const expiresAt = Date.parse(toIsoString(data.expiresAt));
        if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
          onError(new RoomError('ROOM_EXPIRED'));
          return;
        }
        const joined = Number(data.joined ?? 0);
        onJoined(Number.isFinite(joined) && joined >= 0 ? Math.floor(joined) : 0);
      },
      (error) => {
        if (closed) return;
        const rawCode = (error as { code?: string }).code;
        if (rawCode === 'permission-denied') {
          onError(new RoomError('ROOM_EXPIRED'));
          return;
        }
        onError(parseRoomError(error));
      },
    );
  } catch (error) {
    onError(parseRoomError(error));
    return () => undefined;
  }
  return () => {
    closed = true;
    unsubscribe?.();
  };
}

async function getPublicCount(code: string): Promise<number> {
  try {
    const snapshot = await getDoc(doc(getBundle().db, 'publicCounts', code));
    if (!snapshot.exists()) return 0;
    const data = snapshot.data() as Record<string, unknown>;
    const expiresAt = Date.parse(toIsoString(data.expiresAt));
    if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) return 0;
    const joined = Number(data.joined ?? 0);
    return Number.isFinite(joined) && joined >= 0 ? Math.floor(joined) : 0;
  } catch (error) {
    const rawCode = (error as { code?: string }).code;
    if (rawCode === 'permission-denied') return 0;
    throw parseRoomError(error);
  }
}

async function getPublicRoom(code: string): Promise<PublicRoom> {
  try {
    const snapshot = await getDoc(doc(getBundle().db, 'publicRooms', code));
    if (!snapshot.exists()) throw new RoomError('ROOM_NOT_FOUND');
    const room = normalizePublicRoom(code, snapshot.data() as Record<string, unknown>);
    if (!room) throw new RoomError('UNKNOWN');
    if (Date.parse(room.expires_at) <= Date.now()) throw new RoomError('ROOM_EXPIRED');
    return room;
  } catch (error) {
    if (error instanceof RoomError) throw error;
    const rawCode = (error as { code?: string }).code;
    if (rawCode === 'permission-denied') throw new RoomError('ROOM_EXPIRED');
    if (rawCode === 'not-found') throw new RoomError('ROOM_NOT_FOUND');
    throw parseRoomError(error);
  }
}

export const firebaseRoomAdapter: CourtRoomAdapter = {
  async createRoom({ caseId, expectedCount, hostToken }) {
    const result = await callFunction<{ code?: unknown }>('court_createRoom', {
      caseId,
      expectedCount,
      hostToken,
    });
    const code = typeof result?.code === 'string' ? result.code.trim().toUpperCase() : '';
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new RoomError('UNKNOWN', '방 코드를 받지 못했습니다.');
    return { code };
  },

  watchPublicRoom,

  watchPublicCount,

  getPublicRoom,

  getPublicCount,

  async submitVote({ code, caseId, voterId, choice }: { code: string; caseId: string; voterId: string; choice: Choice }) {
    const result = await callFunction<{ joined?: unknown }>('court_submitVote', {
      code,
      caseId,
      voterId,
      choice,
    });
    const joined = Number(result?.joined ?? 0);
    return { joined: Number.isFinite(joined) ? joined : 0 };
  },

  async close({ code, hostToken }) {
    await callFunction('court_close', { code, hostToken });
  },

  async reveal({ code, hostToken }) {
    const result = await callFunction<{ counts?: unknown }>('court_reveal', { code, hostToken });
    return normalizeCounts(result?.counts);
  },

  async startCase({ code, hostToken, caseId }) {
    await callFunction('court_startCase', { code, hostToken, caseId });
  },

  async endRoom({ code, hostToken }) {
    await callFunction('court_endRoom', { code, hostToken });
  },
};

export const roomAdapter: CourtRoomAdapter = firebaseRoomAdapter;
