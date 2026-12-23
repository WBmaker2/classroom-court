import { initializeApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  terminate,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const PROJECT_ID = 'demo-classroom-court';
const HOST_TOKEN = 'test-host-token-1234567890';
const app = initializeApp(
  { apiKey: 'demo-api-key', projectId: PROJECT_ID, appId: 'demo-app-id' },
  'emulator-test',
);
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
const functions = getFunctions(app, 'asia-northeast3');
connectFunctionsEmulator(functions, '127.0.0.1', 5001);

let assertions = 0;
function check(condition, message) {
  assertions += 1;
  if (!condition) throw new Error(`검증 실패: ${message}`);
}

function same(actual, expected, message) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  check(a === b, `${message} (기대 ${b}, 실제 ${a})`);
}

async function call(name, data) {
  const result = await httpsCallable(functions, name)(data);
  return result.data;
}

function errorText(error) {
  if (!error) return '';
  const parts = [error.message, error.code, error.details && JSON.stringify(error.details)];
  return parts.filter(Boolean).join(' ');
}

async function expectFailure(operation, token, message) {
  let failed = false;
  try {
    await operation();
  } catch (error) {
    failed = true;
    const text = errorText(error);
    check(text.toUpperCase().includes(token), `${message}: '${token}' 오류가 아님 (${text})`);
  }
  check(failed, `${message}: 실패해야 하는데 성공함`);
}

async function getPublic(code) {
  const snap = await getDoc(doc(db, 'publicRooms', code));
  check(snap.exists(), `publicRooms/${code} 문서가 있어야 함`);
  return snap.data();
}

const uuid = () => crypto.randomUUID();

async function run() {
  // -----------------------------------------------------------------------
  // 규칙: 없는 공개 문서는 exists=false, 목록·쓰기·비공개 경로는 거부
  // -----------------------------------------------------------------------
  const missingPublic = await getDoc(doc(db, 'publicRooms', 'ABC234'));
  check(!missingPublic.exists(), '없는 공개 문서는 exists=false로 반환');
  await expectFailure(() => getDocs(collection(db, 'publicRooms')), 'PERMISSION', '공개 문서 목록 조회 금지');
  await expectFailure(() => setDoc(doc(db, 'publicRooms', 'ABC234'), { phase: 'revealed' }), 'PERMISSION', '공개 문서 클라이언트 쓰기 금지');
  await expectFailure(() => getDoc(doc(db, 'rooms', 'ABC234')), 'PERMISSION', '비공개 방 문서 읽기 금지');

  // -----------------------------------------------------------------------
  // 입력 검증
  // -----------------------------------------------------------------------
  await expectFailure(
    () => call('court_createRoom', { caseId: 'c37', expectedCount: 30, hostToken: HOST_TOKEN }),
    'INVALID_INPUT',
    '없는 사건 ID 거부',
  );
  await expectFailure(
    () => call('court_createRoom', { caseId: 'c25', expectedCount: 31, hostToken: HOST_TOKEN }),
    'INVALID_INPUT',
    '정원 범위 거부',
  );
  await expectFailure(
    () => call('court_createRoom', { caseId: 'c25', expectedCount: 24, hostToken: 'short' }),
    'INVALID_INPUT',
    '짧은 호스트 토큰 거부',
  );

  // -----------------------------------------------------------------------
  // 방 생성
  // -----------------------------------------------------------------------
  const created = await call('court_createRoom', { caseId: 'c25', expectedCount: 3, hostToken: HOST_TOKEN });
  const code = created.code;
  check(/^[A-HJ-NP-Z2-9]{6}$/.test(code), `6자리 방 코드 형식 (${code})`);

  let pub = await getPublic(code);
  same(pub.phase, 'open', '생성 직후 open');
  same(pub.caseId, 'c25', '사건 ID 저장');
  same(pub.joined, 0, '초기 참여 0');
  same(pub.expectedCount, 3, '예상 인원 저장');
  check(!('counts' in pub), '공개 전 counts 필드 없음');
  check(!('hostTokenHash' in pub) && !('hostTokenSalt' in pub), '공개 문서에 호스트 비밀 없음');

  await expectFailure(() => getDoc(doc(db, 'rooms', code)), 'PERMISSION', '비공개 방 문서 읽기 금지');
  await expectFailure(
    () => getDocs(collection(db, 'rooms', code, 'votes')),
    'PERMISSION',
    '표 하위 컬렉션 읽기 금지',
  );

  // -----------------------------------------------------------------------
  // 투표: 정상·잘못된 입력·재시도 idempotent·동시 제출
  // -----------------------------------------------------------------------
  const voters = [uuid(), uuid(), uuid()];
  const r1 = await call('court_submitVote', { code, caseId: 'c25', voterId: voters[0], choice: 'a' });
  same(r1.joined, 1, '첫 표 joined=1');
  const dup = await call('court_submitVote', { code, caseId: 'c25', voterId: voters[0], choice: 'b' });
  same(dup.joined, 1, '같은 voterId 재시도는 joined 불변');

  await expectFailure(
    () => call('court_submitVote', { code, caseId: 'c26', voterId: voters[1], choice: 'a' }),
    'CASE_MISMATCH',
    '현재 사건 불일치',
  );
  await expectFailure(
    () => call('court_submitVote', { code, caseId: 'c25', voterId: 'not-a-uuid', choice: 'a' }),
    'INVALID_INPUT',
    '잘못된 voterId',
  );
  await expectFailure(
    () => call('court_submitVote', { code, caseId: 'c25', voterId: voters[1], choice: 'maybe' }),
    'INVALID_INPUT',
    '잘못된 선택지',
  );

  // 동시 제출 2건: 정확히 1표만 추가
  const concurrentVoter = uuid();
  const concurrent = await Promise.allSettled([
    call('court_submitVote', { code, caseId: 'c25', voterId: concurrentVoter, choice: 'b' }),
    call('court_submitVote', { code, caseId: 'c25', voterId: concurrentVoter, choice: 'b' }),
  ]);
  check(concurrent.some((item) => item.status === 'fulfilled'), '동시 제출 중 하나는 성공');
  await call('court_submitVote', { code, caseId: 'c25', voterId: voters[1], choice: 'a' });
  await call('court_submitVote', { code, caseId: 'c25', voterId: voters[2], choice: 'b' });
  pub = await getPublic(code);
  same(pub.joined, 4, '동시 제출 뒤 총 4명(중복 1건 무시)');
  check(!('counts' in pub), 'open 상태 공개 문서에 counts 없음');

  // -----------------------------------------------------------------------
  // 호스트 토큰·마감·공개
  // -----------------------------------------------------------------------
  const badHost = 'wrong-host-token-1234567890';
  await expectFailure(() => call('court_close', { code, hostToken: badHost }), 'HOST_AUTH_FAILED', '마감 잘못된 토큰');
  await expectFailure(() => call('court_reveal', { code, hostToken: badHost }), 'HOST_AUTH_FAILED', '공개 잘못된 토큰');
  await expectFailure(
    () => call('court_startCase', { code, hostToken: badHost, caseId: 'c26' }),
    'HOST_AUTH_FAILED',
    '다음 사건 잘못된 토큰',
  );
  await expectFailure(() => call('court_endRoom', { code, hostToken: badHost }), 'HOST_AUTH_FAILED', '종료 잘못된 토큰');

  same(await call('court_close', { code, hostToken: HOST_TOKEN }), { phase: 'closed' }, 'open → closed');
  same(await call('court_close', { code, hostToken: HOST_TOKEN }), { phase: 'closed' }, 'close idempotent');
  pub = await getPublic(code);
  same(pub.phase, 'closed', '공개 문서 closed');
  check(!('counts' in pub), 'closed 공개 문서에 counts 없음');

  await expectFailure(
    () => call('court_submitVote', { code, caseId: 'c25', voterId: uuid(), choice: 'a' }),
    'ROOM_CLOSED',
    '마감된 방 새 투표 거부',
  );
  same(
    (await call('court_submitVote', { code, caseId: 'c25', voterId: voters[0], choice: 'a' })).joined,
    4,
    '마감 뒤에도 기존 voterId 재시도는 idempotent',
  );

  const revealed = await call('court_reveal', { code, hostToken: HOST_TOKEN });
  same(revealed.counts, { a: 2, b: 2, abstain: 0 }, '공개 집계 A2 B2 보류0');
  pub = await getPublic(code);
  same(pub.phase, 'revealed', '공개 문서 revealed');
  same(pub.counts, { a: 2, b: 2, abstain: 0 }, '공개 문서 counts 일치');

  same(await call('court_reveal', { code, hostToken: HOST_TOKEN }), { counts: { a: 2, b: 2, abstain: 0 } }, 'reveal idempotent');
  await expectFailure(() => call('court_close', { code, hostToken: HOST_TOKEN }), 'INVALID_STATE', '공개 뒤 close 불가');
  await expectFailure(
    () => call('court_submitVote', { code, caseId: 'c25', voterId: uuid(), choice: 'a' }),
    'ROOM_REVEALED',
    '공개 뒤 새 투표 거부',
  );
  same(
    (await call('court_submitVote', { code, caseId: 'c25', voterId: voters[1], choice: 'a' })).joined,
    4,
    '공개 뒤에도 기존 voterId 재시도는 idempotent',
  );

  // -----------------------------------------------------------------------
  // 같은 방 다음 사건
  // -----------------------------------------------------------------------
  await expectFailure(
    () => call('court_startCase', { code, hostToken: HOST_TOKEN, caseId: 'c25' }),
    'CASE_ALREADY_USED',
    '현재 사건 재시작 금지',
  );
  const started = await call('court_startCase', { code, hostToken: HOST_TOKEN, caseId: 'c26' });
  same(started, { caseId: 'c26', phase: 'open' }, '다음 사건 open');
  pub = await getPublic(code);
  same(pub.caseId, 'c26', '공개 문서 새 사건');
  same(pub.phase, 'open', '새 사건 open');
  same(pub.joined, 0, '새 사건 참여 0');
  check(!('counts' in pub), '새 사건 counts 삭제');

  same(
    (await call('court_submitVote', { code, caseId: 'c26', voterId: voters[0], choice: 'abstain' })).joined,
    1,
    '이전 투표자도 새 사건에는 투표 가능',
  );
  await expectFailure(
    () => call('court_startCase', { code, hostToken: HOST_TOKEN, caseId: 'c25' }),
    'CASE_ALREADY_USED',
    '이전에 표가 있던 사건 재사용 금지',
  );
  await call('court_startCase', { code, hostToken: HOST_TOKEN, caseId: 'c27' });
  pub = await getPublic(code);
  same(pub.caseId, 'c27', 'c27 사건 열림');
  same(pub.joined, 0, 'c27 참여 0');

  // 0표 공개 금지
  await expectFailure(() => call('court_reveal', { code, hostToken: HOST_TOKEN }), 'NO_VOTES', '0표 공개 금지');

  // -----------------------------------------------------------------------
  // 방 종료
  // -----------------------------------------------------------------------
  const ended = await call('court_endRoom', { code, hostToken: HOST_TOKEN });
  same(ended, { phase: 'ended' }, 'ended 반환');
  pub = await getPublic(code);
  same(pub.phase, 'ended', '공개 문서 ended');
  check(!('counts' in pub), 'ended 공개 문서 counts 없음');
  same(await call('court_endRoom', { code, hostToken: HOST_TOKEN }), { phase: 'ended' }, 'endRoom idempotent');
  await expectFailure(
    () => call('court_submitVote', { code, caseId: 'c27', voterId: uuid(), choice: 'a' }),
    'ROOM_ENDED',
    '종료된 방 투표 거부',
  );
  await expectFailure(
    () => call('court_close', { code, hostToken: HOST_TOKEN }),
    'ROOM_ENDED',
    '종료된 방 마감 거부',
  );

  // -----------------------------------------------------------------------
  // 만료: 관리자 REST로 expiresAt을 과거로 만든 뒤 즉시 차단 확인
  // -----------------------------------------------------------------------
  const secondHostToken = uuid();
  const second = await call('court_createRoom', { caseId: 'c28', expectedCount: 24, hostToken: secondHostToken });
  const secondCode = second.code;
  await call('court_submitVote', { code: secondCode, caseId: 'c28', voterId: uuid(), choice: 'a' });
  const adminHeaders = {
    authorization: 'Bearer owner',
    'content-type': 'application/json',
  };
  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  for (const collectionName of ['rooms', 'publicRooms']) {
    const docUrl = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}/${secondCode}?updateMask.fieldPaths=expiresAt`;
    const patch = await fetch(docUrl, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ fields: { expiresAt: { timestampValue: expiredAt } } }),
    });
    check(patch.ok, `에뮬레이터 관리자 ${collectionName} expiresAt 수정 (${patch.status})`);
  }
  await expectFailure(
    () => getPublic(secondCode),
    'PERMISSION',
    '만료된 공개 문서 규칙 차단',
  );
  await expectFailure(
    () => call('court_close', { code: secondCode, hostToken: secondHostToken }),
    'ROOM_EXPIRED',
    '만료된 방 마감 거부',
  );
  await expectFailure(
    () => call('court_reveal', { code: secondCode, hostToken: secondHostToken }),
    'ROOM_EXPIRED',
    '만료된 방 공개 거부',
  );

  console.log(`Firebase 에뮬레이터 통합 테스트 통과 (${assertions}개 검증)`);
}

try {
  await run();
} finally {
  await terminate(db);
}
