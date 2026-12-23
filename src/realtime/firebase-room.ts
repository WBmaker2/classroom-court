import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  type Firestore,
} from 'firebase/firestore';
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
  type Functions,
} from 'firebase/functions';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import type { Choice, Counts } from '../domain/types';
import {
  getAppCheckSiteKey,
  getFirebaseConfig,
  getFunctionsRegion,
  isFirebaseEmulator,
} from './config';
import {
  RoomError,
  parseRoomError,
  type CourtRoomAdapter,
  type PublicRoom,
  type RoomPhase,
} from './room';

type FirebaseBundle = {
  app: FirebaseApp;
  db: Firestore;
  functions: Functions;
};

let bundle: FirebaseBundle | null = null;
let appCheckReady = false;

function getBundle(): FirebaseBundle {
  if (bundle) return bundle;
  const config = getFirebaseConfig();
  if (!config) throw new RoomError('INVALID_INPUT', 'Firebase 설정이 없습니다.');

  const app = getApps().length > 0 ? getApp() : initializeApp(config);
  const db = getFirestore(app);
  const functions = getFunctions(app, getFunctionsRegion());

  const emulator = isFirebaseEmulator();
  if (emulator) {
    const firestoreHost = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST || '127.0.0.1';
    const firestorePort = Number(import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT || 8080);
    const functionsHost = import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST || '127.0.0.1';
    const functionsPort = Number(import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT || 5001);
    const globals = globalThis as unknown as {
      __CC_FIRESTORE_EMULATOR__?: boolean;
      __CC_FUNCTIONS_EMULATOR__?: boolean;
    };
    if (!globals.__CC_FIRESTORE_EMULATOR__) {
      connectFirestoreEmulator(db, firestoreHost, firestorePort);
      globals.__CC_FIRESTORE_EMULATOR__ = true;
    }
    if (!globals.__CC_FUNCTIONS_EMULATOR__) {
      connectFunctionsEmulator(functions, functionsHost, functionsPort);
      globals.__CC_FUNCTIONS_EMULATOR__ = true;
    }
  } else if (!appCheckReady) {
    const siteKey = getAppCheckSiteKey();
    if (siteKey) {
      try {
        initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(siteKey),
          isTokenAutoRefreshEnabled: true,
        });
      } catch {
        // App Check is initialized once per page; a hot reload may hit this branch.
      }
    }
    appCheckReady = true;
  }

  bundle = { app, db, functions };
  return bundle;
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

  getPublicRoom,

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
