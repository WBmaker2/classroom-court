import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  terminate,
  updateDoc,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import {
  connectAuthEmulator,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

const PROJECT_ID = 'demo-classroom-court';
const HOST_TOKEN = 'test-host-token-1234567890';
// 실제 관리자 주소 대신 시험용 주소를 쓴다. 규칙은 아래 loadTestRules()가, 함수는 TEST_ADMIN_EMAIL_SHA256이 바꿔 준다.
const ADMIN_EMAIL = 'admin@example.com';
const ADMIN_HASH = createHash('sha256').update(ADMIN_EMAIL).digest('hex');
const ADMIN_CONTACT_EMAIL = process.env.ADMIN_CONTACT_EMAIL ?? '';
const TEACHER_EMAIL = 'teacher@example.com';
const TEACHER_PASSWORD = 'Teacher-pass-1234';
const NEWBIE_EMAIL = 'new.teacher@example.com';
const NEWBIE_PASSWORD = 'Newbie-pass-1234';

const app = initializeApp(
  { apiKey: 'demo-api-key', projectId: PROJECT_ID, appId: 'demo-app-id' },
  'emulator-test',
);
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
const functions = getFunctions(app, 'asia-northeast3');
connectFunctionsEmulator(functions, '127.0.0.1', 5001);
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

const FIRESTORE_ADMIN = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const AUTH_ADMIN = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts`;
const adminHeaders = {
  authorization: 'Bearer owner',
  'content-type': 'application/json',
};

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

async function getPublicCounts(code) {
  const snap = await getDoc(doc(db, 'publicCounts', code));
  check(snap.exists(), `publicCounts/${code} 문서가 있어야 함`);
  return snap.data();
}

const uuid = () => crypto.randomUUID();

/** 저장소의 규칙에서 관리자 해시만 시험용으로 바꿔 에뮬레이터에 올린다. */
async function loadTestRules() {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const content = rules.replace(/'[0-9a-f]{64}'/, `'${ADMIN_HASH}'`);
  check(content.includes(ADMIN_HASH), '규칙의 관리자 해시 교체');
  const response = await fetch(
    `http://127.0.0.1:8080/emulator/v1/projects/${PROJECT_ID}:securityRules`,
    {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }),
    },
  );
  check(response.ok, `시험용 규칙 적용 (${response.status})`);
}

async function adminCreateAuthUser({ email, password, displayName }) {
  const response = await fetch(AUTH_ADMIN, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ email, password, displayName, emailVerified: true }),
  });
  const text = await response.text();
  check(response.ok, `Auth 에뮬레이터 사용자 생성 ${email} (${response.status} ${text.slice(0, 120)})`);
  const data = JSON.parse(text);
  check(typeof data.localId === 'string' && data.localId.length > 0, `Auth localId ${email}`);
  return data.localId;
}

async function adminSetTeacher(email) {
  const response = await fetch(`${FIRESTORE_ADMIN}/teachers/${email}`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      fields: {
        email: { stringValue: email },
        addedBy: { stringValue: ADMIN_EMAIL },
      },
    }),
  });
  check(response.ok, `관리자 REST 교사 등록 ${email} (${response.status})`);
}

async function adminGetDoc(path) {
  const response = await fetch(`${FIRESTORE_ADMIN}/${path}`, { headers: adminHeaders });
  if (!response.ok) return null;
  return response.json();
}

async function signInAs(email, password) {
  await signOut(auth).catch(() => undefined);
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user.uid;
}

async function signOutUser() {
  await signOut(auth);
}

async function run() {
  // -----------------------------------------------------------------------
  // 규칙(비로그인): 없는 공개 문서 exists=false, 목록·쓰기·비공개·권한 경로 차단
  // -----------------------------------------------------------------------
  const missingPublic = await getDoc(doc(db, 'publicRooms', 'ABC234'));
  check(!missingPublic.exists(), '없는 공개 문서는 exists=false로 반환');
  const missingCounts = await getDoc(doc(db, 'publicCounts', 'ABC234'));
  check(!missingCounts.exists(), '없는 카운터 문서는 exists=false로 반환');
  await expectFailure(() => getDocs(collection(db, 'publicRooms')), 'PERMISSION', '공개 문서 목록 조회 금지');
  await expectFailure(() => getDocs(collection(db, 'publicCounts')), 'PERMISSION', '카운터 문서 목록 조회 금지');
  await expectFailure(() => setDoc(doc(db, 'publicRooms', 'ABC234'), { phase: 'revealed' }), 'PERMISSION', '공개 문서 클라이언트 쓰기 금지');
  await expectFailure(() => setDoc(doc(db, 'publicCounts', 'ABC234'), { joined: 99 }), 'PERMISSION', '카운터 문서 클라이언트 쓰기 금지');
  await expectFailure(() => getDoc(doc(db, 'rooms', 'ABC234')), 'PERMISSION', '비공개 방 문서 읽기 금지');
  await expectFailure(() => getDoc(doc(db, 'teachers', TEACHER_EMAIL)), 'PERMISSION', '비로그인 교사 문서 읽기 금지');
  await expectFailure(() => getDocs(collection(db, 'teachers')), 'PERMISSION', '비로그인 교사 목록 조회 금지');
  await expectFailure(() => setDoc(doc(db, 'teachers', 'x@example.com'), { email: 'x@example.com' }), 'PERMISSION', '비로그인 교사 등록 금지');
  await expectFailure(() => getDocs(collection(db, 'accessRequests')), 'PERMISSION', '비로그인 권한 요청 목록 조회 금지');

  // -----------------------------------------------------------------------
  // 비로그인 Callable: 방 생성·호스트 조작·권한 요청 거부
  // -----------------------------------------------------------------------
  await expectFailure(
    () => call('court_createRoom', { caseId: 'c25', expectedCount: 3, hostToken: HOST_TOKEN }),
    'AUTH_REQUIRED',
    '비로그인 방 생성 거부',
  );
  await expectFailure(
    () => call('court_close', { code: 'ABC234', hostToken: HOST_TOKEN }),
    'AUTH_REQUIRED',
    '비로그인 방 마감 거부',
  );
  await expectFailure(
    () => call('court_requestAccess', {}),
    'AUTH_REQUIRED',
    '비로그인 권한 요청 거부',
  );

  // -----------------------------------------------------------------------
  // Auth 에뮬레이터 사용자 준비 (관리자·등록 교사·미등록 교사)
  // -----------------------------------------------------------------------
  await loadTestRules();
  await adminCreateAuthUser({ email: ADMIN_EMAIL, password: 'Admin-pass-1234', displayName: '관리자' });
  const teacherUid = await adminCreateAuthUser({
    email: TEACHER_EMAIL,
    password: TEACHER_PASSWORD,
    displayName: '테스트 교사',
  });
  const newbieUid = await adminCreateAuthUser({
    email: NEWBIE_EMAIL,
    password: NEWBIE_PASSWORD,
    displayName: '신규 교사',
  });
  check(typeof teacherUid === 'string' && typeof newbieUid === 'string', '테스트 사용자 UID 생성');
  await adminSetTeacher(TEACHER_EMAIL);

  // -----------------------------------------------------------------------
  // 미등록 교사: 본인 문서만 확인, 목록·타인 문서·요청 읽기 불가, 방 생성 불가, 권한 요청 가능
  // -----------------------------------------------------------------------
  await signInAs(NEWBIE_EMAIL, NEWBIE_PASSWORD);
  const ownTeacherSnap = await getDoc(doc(db, 'teachers', NEWBIE_EMAIL));
  check(!ownTeacherSnap.exists(), '미등록 교사는 본인 교사 문서 없음 확인 가능');
  await expectFailure(() => getDoc(doc(db, 'teachers', TEACHER_EMAIL)), 'PERMISSION', '미등록 교사 타인 문서 읽기 금지');
  await expectFailure(() => getDocs(collection(db, 'teachers')), 'PERMISSION', '미등록 교사 교사 목록 조회 금지');
  await expectFailure(() => setDoc(doc(db, 'teachers', NEWBIE_EMAIL), { email: NEWBIE_EMAIL }), 'PERMISSION', '미등록 교사 본인을 교사로 등록 금지');
  await expectFailure(() => getDoc(doc(db, 'accessRequests', newbieUid)), 'PERMISSION', '미등록 교사 권한 요청 문서 읽기 금지');
  await expectFailure(
    () => call('court_createRoom', { caseId: 'c25', expectedCount: 3, hostToken: HOST_TOKEN }),
    'TEACHER_NOT_ALLOWED',
    '미등록 교사 방 생성 거부',
  );
  await expectFailure(
    () => call('court_endRoom', { code: 'ABC234', hostToken: HOST_TOKEN }),
    'TEACHER_NOT_ALLOWED',
    '미등록 교사 방 종료 거부',
  );

  const firstRequest = await call('court_requestAccess', {});
  same(firstRequest, { status: 'pending', adminEmail: ADMIN_CONTACT_EMAIL }, '미등록 교사 권한 요청 접수');
  const requestedDoc = await adminGetDoc(`accessRequests/${newbieUid}`);
  check(requestedDoc !== null, '권한 요청 문서가 생성되어야 함');
  same(requestedDoc.fields?.status?.stringValue, 'pending', '권한 요청 상태 pending');
  same(requestedDoc.fields?.email?.stringValue, NEWBIE_EMAIL, '권한 요청에 로그인 이메일 저장');
  same(requestedDoc.fields?.displayName?.stringValue, '신규 교사', '권한 요청에 표시 이름 저장');
  const firstRequestedAt = requestedDoc.fields?.requestedAt?.timestampValue;
  await new Promise((resolve) => setTimeout(resolve, 30));
  const againRequest = await call('court_requestAccess', {});
  same(againRequest, { status: 'pending', adminEmail: ADMIN_CONTACT_EMAIL }, '권한 요청 재시도 접수');
  const reRequestedDoc = await adminGetDoc(`accessRequests/${newbieUid}`);
  check(reRequestedDoc.fields?.requestedAt?.timestampValue !== firstRequestedAt, '권한 재요청 시 요청 시각 갱신');
  await expectFailure(() => updateDoc(doc(db, 'accessRequests', newbieUid), { status: 'approved' }), 'PERMISSION', '미등록 교사 요청 상태 변경 금지');

  // -----------------------------------------------------------------------
  // 관리자: 교사 목록·요청 읽기/쓰기, 승인 후 즉시 허용, 삭제 후 차단
  // -----------------------------------------------------------------------
  const adminUid = await signInAs(ADMIN_EMAIL, 'Admin-pass-1234');
  check(adminUid !== newbieUid && adminUid !== teacherUid, '관리자 계정으로 로그인');
  const adminTeachers = await getDocs(collection(db, 'teachers'));
  check(
    adminTeachers.docs.some((item) => item.id === TEACHER_EMAIL),
    '관리자는 교사 목록을 읽을 수 있음',
  );
  const adminRequests = await getDocs(collection(db, 'accessRequests'));
  check(
    adminRequests.docs.some((item) => item.id === newbieUid && item.data().status === 'pending'),
    '관리자는 권한 요청 목록을 읽을 수 있음',
  );
  const approvalBatchTeachers = [
    setDoc(doc(db, 'teachers', NEWBIE_EMAIL), { email: NEWBIE_EMAIL, addedBy: ADMIN_EMAIL }),
    updateDoc(doc(db, 'accessRequests', newbieUid), { status: 'approved', decidedBy: ADMIN_EMAIL }),
  ];
  await Promise.all(approvalBatchTeachers);
  const approvedRequest = await adminGetDoc(`accessRequests/${newbieUid}`);
  same(approvedRequest.fields?.status?.stringValue, 'approved', '관리자 승인 상태 기록');

  await signInAs(NEWBIE_EMAIL, NEWBIE_PASSWORD);
  const allowedSnap = await getDoc(doc(db, 'teachers', NEWBIE_EMAIL));
  check(allowedSnap.exists(), '승인된 교사는 본인 문서 확인 가능');
  const alreadyAllowed = await call('court_requestAccess', {});
  same(alreadyAllowed, { status: 'already_allowed', adminEmail: ADMIN_CONTACT_EMAIL }, '이미 승인된 교사 권한 요청 처리');
  const newbieHostToken = uuid();
  const newbieRoom = await call('court_createRoom', { caseId: 'c29', expectedCount: 2, hostToken: newbieHostToken });
  check(/^[A-HJ-NP-Z2-9]{6}$/.test(newbieRoom.code), '승인된 교사는 방 생성 가능');
  same(await call('court_endRoom', { code: newbieRoom.code, hostToken: newbieHostToken }), { phase: 'ended' }, '승인된 교사는 방 종료 가능');

  await signInAs(ADMIN_EMAIL, 'Admin-pass-1234');
  await deleteDoc(doc(db, 'teachers', NEWBIE_EMAIL));
  await signInAs(NEWBIE_EMAIL, NEWBIE_PASSWORD);
  await expectFailure(
    () => call('court_createRoom', { caseId: 'c25', expectedCount: 3, hostToken: HOST_TOKEN }),
    'TEACHER_NOT_ALLOWED',
    '교사 권한 삭제 뒤 방 생성 거부',
  );
  await signInAs(ADMIN_EMAIL, 'Admin-pass-1234');
  await updateDoc(doc(db, 'accessRequests', newbieUid), { status: 'rejected', decidedBy: ADMIN_EMAIL });
  const rejectedDoc = await adminGetDoc(`accessRequests/${newbieUid}`);
  same(rejectedDoc.fields?.status?.stringValue, 'rejected', '관리자 거절 상태 기록');

  // -----------------------------------------------------------------------
  // 등록 교사: 입력 검증·방 생성
  // -----------------------------------------------------------------------
  await signInAs(TEACHER_EMAIL, TEACHER_PASSWORD);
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
  same((await getPublicCounts(code)).joined, 0, '초기 카운터 0');

  await expectFailure(() => getDoc(doc(db, 'rooms', code)), 'PERMISSION', '비공개 방 문서 읽기 금지');
  await expectFailure(
    () => getDocs(collection(db, 'rooms', code, 'votes')),
    'PERMISSION',
    '표 하위 컬렉션 읽기 금지',
  );

  // -----------------------------------------------------------------------
  // 투표: 학생은 비로그인으로 제출 가능, 재시도 idempotent, 동시 제출
  // -----------------------------------------------------------------------
  const voters = [uuid(), uuid(), uuid()];
  await signOutUser();
  const r1 = await call('court_submitVote', { code, caseId: 'c25', voterId: voters[0], choice: 'a' });
  same(r1.joined, 1, '비로그인 학생 첫 표 joined=1');
  same((await getPublicCounts(code)).joined, 1, '호스트 카운터 joined=1');
  same((await getPublic(code)).joined, 0, 'open 중 공개 상태 문서는 투표마다 갱신하지 않음');
  await signInAs(TEACHER_EMAIL, TEACHER_PASSWORD);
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
  same(pub.joined, 0, '투표 중 공개 상태 문서 joined는 그대로');
  same((await getPublicCounts(code)).joined, 4, '동시 제출 뒤 카운터 총 4명(중복 1건 무시)');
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
  same(pub.joined, 4, '마감 스냅샷에 최종 참여 4명 기록');
  same((await getPublicCounts(code)).joined, 4, '마감 뒤 카운터 4');
  check(!('counts' in pub), 'closed 공개 문서 counts 없음');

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
  same(pub.joined, 4, '공개 문서 참여 4명');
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
  same((await getPublicCounts(code)).joined, 0, '새 사건 카운터 0으로 초기화');
  check(!('counts' in pub), '새 사건 counts 삭제');

  same(
    (await call('court_submitVote', { code, caseId: 'c26', voterId: voters[0], choice: 'abstain' })).joined,
    1,
    '이전 투표자도 새 사건에는 투표 가능',
  );
  same((await getPublicCounts(code)).joined, 1, 'c26 카운터 1');
  await expectFailure(
    () => call('court_startCase', { code, hostToken: HOST_TOKEN, caseId: 'c25' }),
    'CASE_ALREADY_USED',
    '이전에 표가 있던 사건 재사용 금지',
  );
  await call('court_startCase', { code, hostToken: HOST_TOKEN, caseId: 'c27' });
  pub = await getPublic(code);
  same(pub.caseId, 'c27', 'c27 사건 열림');
  same(pub.joined, 0, 'c27 참여 0');
  same((await getPublicCounts(code)).joined, 0, 'c27 카운터 0');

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
  same((await getPublicCounts(secondCode)).joined, 1, '만료 전 카운터 1');
  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  for (const collectionName of ['rooms', 'publicRooms', 'publicCounts']) {
    const docUrl = `${FIRESTORE_ADMIN}/${collectionName}/${secondCode}?updateMask.fieldPaths=expiresAt`;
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
    () => getDoc(doc(db, 'publicCounts', secondCode)),
    'PERMISSION',
    '만료된 카운터 문서 규칙 차단',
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
  await signOut(auth).catch(() => undefined);
  await terminate(db).catch(() => undefined);
}
