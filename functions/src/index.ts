import { initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { randomBytes } from 'node:crypto';
import {
  ADMIN_CONTACT_EMAIL,
  REGION,
  ROOM_TTL_MS,
  countsFromStats,
  emptyStats,
  generateRoomCode,
  hashHostToken,
  isAdminEmail,
  isValidCaseId,
  isValidChoice,
  isValidExpectedCount,
  isValidHostToken,
  isValidRoomCode,
  isValidVoterId,
  normalizeEmail,
  verifyHostToken,
  voteDocId,
  type CaseStats,
  type Counts,
  type RoomPhase,
} from './core';

initializeApp();
const db = getFirestore();

const ENFORCE_APP_CHECK = process.env.FUNCTIONS_EMULATOR !== 'true';
const CALLABLE_OPTIONS = {
  region: REGION,
  maxInstances: 5,
  enforceAppCheck: ENFORCE_APP_CHECK,
};

type FirestoreErrorCode =
  | 'invalid-argument'
  | 'failed-precondition'
  | 'permission-denied'
  | 'unauthenticated'
  | 'not-found'
  | 'resource-exhausted'
  | 'internal';

type RoomDoc = {
  schemaVersion: 1;
  code: string;
  caseId: string;
  phase: RoomPhase;
  expectedCount: number;
  hostTokenSalt?: string;
  hostTokenHash?: string;
  createdAt: Timestamp;
  expiresAt: Timestamp;
  endedAt?: Timestamp;
  stats?: Record<string, CaseStats>;
};

class RoomCodeCollisionError extends Error {}

function fail(token: string, type: FirestoreErrorCode = 'failed-precondition'): never {
  throw new HttpsError(type, token);
}

function roomRef(code: string): DocumentReference {
  return db.collection('rooms').doc(code);
}

function publicRef(code: string): DocumentReference {
  return db.collection('publicRooms').doc(code);
}

/** 호스트 화면만 구독하는 초경량 참여 인원 문서(투표마다 갱신해도 학생 리스너를 깨우지 않는다). */
function publicCountRef(code: string): DocumentReference {
  return db.collection('publicCounts').doc(code);
}

function dataOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function requireCode(value: unknown): string {
  if (!isValidRoomCode(value)) fail('ROOM_NOT_FOUND', 'not-found');
  return value;
}

type SignedInCaller = { uid: string; email: string; name: string };

function tokenEmail(token: Record<string, unknown> | undefined): string {
  return token?.email_verified === true ? normalizeEmail(token.email) : '';
}

function requireSignedIn(request: CallableRequest): SignedInCaller {
  const auth = request.auth;
  if (!auth) fail('AUTH_REQUIRED', 'unauthenticated');
  const token = auth.token as Record<string, unknown>;
  const email = tokenEmail(token);
  if (!email) fail('AUTH_REQUIRED', 'unauthenticated');
  const name = typeof token.name === 'string' ? token.name.trim().slice(0, 80) : '';
  return { uid: auth.uid, email, name };
}

/**
 * 교사·관리자만 QR 방 생성과 호스트 조작을 할 수 있다.
 * 학생 투표 제출(court_submitVote)은 로그인 없이 익명으로 허용한다.
 */
async function requireTeacher(request: CallableRequest): Promise<SignedInCaller> {
  const caller = requireSignedIn(request);
  if (isAdminEmail(caller.email)) return caller;
  const teacher = await db.collection('teachers').doc(caller.email).get();
  if (!teacher.exists) fail('TEACHER_NOT_ALLOWED', 'permission-denied');
  return caller;
}

function isExpired(room: RoomDoc, nowMs = Date.now()): boolean {
  return !room.expiresAt || room.expiresAt.toMillis() <= nowMs;
}

function isCollisionOrContention(error: unknown): boolean {
  if (error instanceof RoomCodeCollisionError) return true;
  const code = (error as { code?: unknown } | null)?.code;
  return (
    code === 'already-exists' ||
    code === 'aborted' ||
    code === 'failed-precondition' ||
    code === 6 ||
    code === 9 ||
    code === 10
  );
}

function cleanCounts(stats: CaseStats | undefined): Counts {
  if (!stats) return { a: 0, b: 0, abstain: 0 };
  return countsFromStats({
    a: Number.isInteger(stats.a) ? stats.a : 0,
    b: Number.isInteger(stats.b) ? stats.b : 0,
    abstain: Number.isInteger(stats.abstain) ? stats.abstain : 0,
    joined: Number.isInteger(stats.joined) ? stats.joined : 0,
  });
}

async function deleteVotesForRoom(code: string): Promise<void> {
  const votes = roomRef(code).collection('votes');
  for (let round = 0; round < 500; round += 1) {
    const snapshot = await votes.limit(400).get();
    if (snapshot.empty) return;
    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    if (snapshot.size < 400) return;
  }
}

async function cleanupExpiredRoom(code: string): Promise<void> {
  await deleteVotesForRoom(code);
  await Promise.all([roomRef(code).delete(), publicRef(code).delete(), publicCountRef(code).delete()]);
}

// ---------------------------------------------------------------------------
// Callable: 미등록 교사 사용 권한 요청 접수
// ---------------------------------------------------------------------------

export const court_requestAccess = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = requireSignedIn(request);
  if (isAdminEmail(caller.email)) {
    return { status: 'already_allowed' as const, adminEmail: ADMIN_CONTACT_EMAIL };
  }
  const teacher = await db.collection('teachers').doc(caller.email).get();
  if (teacher.exists) {
    return { status: 'already_allowed' as const, adminEmail: ADMIN_CONTACT_EMAIL };
  }
  await db.collection('accessRequests').doc(caller.uid).set({
    uid: caller.uid,
    email: caller.email,
    displayName: caller.name,
    status: 'pending',
    requestedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { status: 'pending' as const, adminEmail: ADMIN_CONTACT_EMAIL };
});

// ---------------------------------------------------------------------------
// Callable: 방 생성
// ---------------------------------------------------------------------------

export const court_createRoom = onCall(CALLABLE_OPTIONS, async (request) => {
  await requireTeacher(request);
  const data = dataOf(request.data);
  const caseId = data.caseId;
  const expectedCount = data.expectedCount;
  const hostToken = data.hostToken;

  if (!isValidCaseId(caseId) || !isValidExpectedCount(expectedCount) || !isValidHostToken(hostToken)) {
    fail('INVALID_INPUT', 'invalid-argument');
  }

  const salt = randomBytes(16).toString('hex');
  const hostTokenHash = hashHostToken(hostToken, salt);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateRoomCode();
    try {
      await db.runTransaction(async (tx) => {
        const room = roomRef(code);
        const mirror = publicRef(code);
        const counts = publicCountRef(code);
        const [roomSnap, mirrorSnap] = await Promise.all([tx.get(room), tx.get(mirror)]);
        if (roomSnap.exists || mirrorSnap.exists) throw new RoomCodeCollisionError();

        const now = Timestamp.now();
        const expiresAt = Timestamp.fromMillis(now.toMillis() + ROOM_TTL_MS);
        const stats: Record<string, CaseStats> = { [caseId]: emptyStats() };
        const roomDoc: RoomDoc = {
          schemaVersion: 1,
          code,
          caseId,
          phase: 'open',
          expectedCount,
          hostTokenSalt: salt,
          hostTokenHash,
          createdAt: now,
          expiresAt,
          stats,
        };
        tx.create(room, roomDoc);
        tx.create(mirror, {
          schemaVersion: 1,
          code,
          caseId,
          phase: 'open',
          expectedCount,
          joined: 0,
          expiresAt,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(counts, {
          schemaVersion: 1,
          code,
          joined: 0,
          expiresAt,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      return { code };
    } catch (error) {
      if (isCollisionOrContention(error)) continue;
      throw error;
    }
  }
  fail('ROOM_CODE_EXHAUSTED', 'resource-exhausted');
});

// ---------------------------------------------------------------------------
// Callable: 표 제출 (같은 기기·사건은 idempotent, 반환은 참여 수뿐)
// ---------------------------------------------------------------------------

export const court_submitVote = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = dataOf(request.data);
  const code = data.code;
  const caseId = data.caseId;
  const voterId = data.voterId;
  const choice = data.choice;

  if (!isValidRoomCode(code) || !isValidCaseId(caseId) || !isValidVoterId(voterId) || !isValidChoice(choice)) {
    fail('INVALID_INPUT', 'invalid-argument');
  }

  const voteId = voteDocId(caseId, voterId);
  return db.runTransaction(async (tx) => {
    const room = roomRef(code);
    const vote = room.collection('votes').doc(voteId);
    const counts = publicCountRef(code);
    const [roomSnap, voteSnap] = await Promise.all([tx.get(room), tx.get(vote)]);
    if (!roomSnap.exists) fail('ROOM_NOT_FOUND', 'not-found');

    const roomDoc = roomSnap.data() as RoomDoc;
    if (isExpired(roomDoc)) fail('ROOM_EXPIRED');
    if (roomDoc.phase === 'ended') fail('ROOM_ENDED');
    if (roomDoc.caseId !== caseId) fail('CASE_MISMATCH');

    const stats = roomDoc.stats?.[caseId];
    if (!stats) fail('INVALID_STATE', 'internal');
    if (voteSnap.exists) return { joined: stats.joined };

    if (roomDoc.phase === 'closed') fail('ROOM_CLOSED');
    if (roomDoc.phase === 'revealed') fail('ROOM_REVEALED');

    const nextJoined = stats.joined + 1;
    tx.create(vote, {
      caseId,
      choice,
      expiresAt: roomDoc.expiresAt,
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(room, {
      [`stats.${caseId}.${choice}`]: FieldValue.increment(1),
      [`stats.${caseId}.joined`]: nextJoined,
    });
    // publicRooms 대신 호스트 전용 카운터만 갱신해 학생 화면의 스냅샷 읽기를 줄인다.
    tx.set(
      counts,
      {
        schemaVersion: 1,
        code,
        joined: nextJoined,
        expiresAt: roomDoc.expiresAt,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return { joined: nextJoined };
  });
});

// ---------------------------------------------------------------------------
// Callable: 투표 마감 (open → closed)
// ---------------------------------------------------------------------------

export const court_close = onCall(CALLABLE_OPTIONS, async (request) => {
  await requireTeacher(request);
  const data = dataOf(request.data);
  const code = requireCode(data.code);
  const hostToken = data.hostToken;

  return db.runTransaction(async (tx) => {
    const room = roomRef(code);
    const mirror = publicRef(code);
    const roomSnap = await tx.get(room);
    if (!roomSnap.exists) fail('ROOM_NOT_FOUND', 'not-found');
    const roomDoc = roomSnap.data() as RoomDoc;
    if (isExpired(roomDoc)) fail('ROOM_EXPIRED');
    if (roomDoc.phase === 'ended') fail('ROOM_ENDED');
    if (!verifyHostToken(hostToken, roomDoc)) fail('HOST_AUTH_FAILED', 'permission-denied');

    if (roomDoc.phase === 'revealed') fail('INVALID_STATE');
    if (roomDoc.phase === 'closed') return { phase: 'closed' as const };

    const joined = roomDoc.stats?.[roomDoc.caseId]?.joined ?? 0;
    tx.update(room, { phase: 'closed' });
    tx.update(mirror, { phase: 'closed', joined, updatedAt: FieldValue.serverTimestamp() });
    return { phase: 'closed' as const };
  });
});

// ---------------------------------------------------------------------------
// Callable: 결과 공개 (open/closed → revealed, counts 기록)
// ---------------------------------------------------------------------------

export const court_reveal = onCall(CALLABLE_OPTIONS, async (request) => {
  await requireTeacher(request);
  const data = dataOf(request.data);
  const code = requireCode(data.code);
  const hostToken = data.hostToken;

  return db.runTransaction(async (tx) => {
    const room = roomRef(code);
    const mirror = publicRef(code);
    const roomSnap = await tx.get(room);
    if (!roomSnap.exists) fail('ROOM_NOT_FOUND', 'not-found');
    const roomDoc = roomSnap.data() as RoomDoc;
    if (isExpired(roomDoc)) fail('ROOM_EXPIRED');
    if (roomDoc.phase === 'ended') fail('ROOM_ENDED');
    if (!verifyHostToken(hostToken, roomDoc)) fail('HOST_AUTH_FAILED', 'permission-denied');

    const stats = roomDoc.stats?.[roomDoc.caseId];
    if (!stats) fail('INVALID_STATE', 'internal');
    const counts = cleanCounts(stats);

    if (roomDoc.phase === 'revealed') return { counts };

    if (stats.joined < 1) fail('NO_VOTES');

    tx.update(room, { phase: 'revealed' });
    tx.update(mirror, {
      phase: 'revealed',
      joined: stats.joined,
      counts,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { counts };
  });
});

// ---------------------------------------------------------------------------
// Callable: 같은 방에서 다음 사건 (open/closed/revealed → open, 새 caseId)
// ---------------------------------------------------------------------------

export const court_startCase = onCall(CALLABLE_OPTIONS, async (request) => {
  await requireTeacher(request);
  const data = dataOf(request.data);
  const code = requireCode(data.code);
  const caseId = data.caseId;
  const hostToken = data.hostToken;
  if (!isValidCaseId(caseId)) fail('INVALID_INPUT', 'invalid-argument');

  return db.runTransaction(async (tx) => {
    const room = roomRef(code);
    const mirror = publicRef(code);
    const counts = publicCountRef(code);
    const roomSnap = await tx.get(room);
    if (!roomSnap.exists) fail('ROOM_NOT_FOUND', 'not-found');
    const roomDoc = roomSnap.data() as RoomDoc;
    if (isExpired(roomDoc)) fail('ROOM_EXPIRED');
    if (roomDoc.phase === 'ended') fail('ROOM_ENDED');
    if (!verifyHostToken(hostToken, roomDoc)) fail('HOST_AUTH_FAILED', 'permission-denied');
    if (roomDoc.caseId === caseId || roomDoc.stats?.[caseId]) fail('CASE_ALREADY_USED');

    tx.update(room, {
      caseId,
      phase: 'open',
      [`stats.${caseId}`]: emptyStats(),
    });
    tx.update(mirror, {
      caseId,
      phase: 'open',
      joined: 0,
      counts: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(
      counts,
      {
        schemaVersion: 1,
        code,
        joined: 0,
        expiresAt: roomDoc.expiresAt,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return { caseId, phase: 'open' as const };
  });
});

// ---------------------------------------------------------------------------
// Callable: 방 종료 (→ ended, counts·호스트 해시·통계 삭제, 표 비동기 삭제)
// ---------------------------------------------------------------------------

export const court_endRoom = onCall(CALLABLE_OPTIONS, async (request) => {
  await requireTeacher(request);
  const data = dataOf(request.data);
  const code = requireCode(data.code);
  const hostToken = data.hostToken;

  const ended = await db.runTransaction(async (tx) => {
    const room = roomRef(code);
    const mirror = publicRef(code);
    const [roomSnap, mirrorSnap] = await Promise.all([tx.get(room), tx.get(mirror)]);
    if (!roomSnap.exists) fail('ROOM_NOT_FOUND', 'not-found');
    const roomDoc = roomSnap.data() as RoomDoc;
    if (isExpired(roomDoc)) fail('ROOM_EXPIRED');
    if (roomDoc.phase === 'ended') return false;
    if (!verifyHostToken(hostToken, roomDoc)) fail('HOST_AUTH_FAILED', 'permission-denied');

    tx.update(room, {
      phase: 'ended',
      endedAt: FieldValue.serverTimestamp(),
      hostTokenHash: FieldValue.delete(),
      hostTokenSalt: FieldValue.delete(),
      stats: FieldValue.delete(),
    });
    if (mirrorSnap.exists) {
      tx.update(mirror, {
        phase: 'ended',
        counts: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return true;
  });

  if (ended) {
    try {
      await deleteVotesForRoom(code);
    } catch (error) {
      console.error('court_vote_cleanup_deferred', {
        code: (error as { code?: string }).code ?? 'unknown',
      });
    }
  }
  return { phase: 'ended' as const };
});

// ---------------------------------------------------------------------------
// Scheduled: 만료 방 정리 (매시간)
// ---------------------------------------------------------------------------

export const cleanupExpiredRooms = onSchedule(
  {
    // 접근 차단은 expiresAt으로 즉시 적용되고, 문서 정리는 6시간마다 한 번만 돌린다.
    schedule: '0 */6 * * *',
    timeZone: 'Asia/Seoul',
    region: REGION,
    maxInstances: 1,
    timeoutSeconds: 120,
  },
  async () => {
    let deleted = 0;
    for (let batchIndex = 0; batchIndex < 20; batchIndex += 1) {
      const snapshot = await db
        .collection('rooms')
        .where('expiresAt', '<=', Timestamp.now())
        .limit(50)
        .get();
      if (snapshot.empty) break;
      for (const doc of snapshot.docs) {
        try {
          await cleanupExpiredRoom(doc.id);
          deleted += 1;
        } catch (error) {
          console.error('court_cleanup_failed', {
            code: (error as { code?: string }).code ?? 'unknown',
          });
        }
      }
      if (snapshot.size < 50) break;
    }
    console.log('court_cleanup_done', { deleted });
  },
);
