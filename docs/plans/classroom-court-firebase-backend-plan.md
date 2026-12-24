# 교실 재판소 Firebase 백엔드 전환 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 (구현 반영) |
| 작성일 | 2026-12-23 |
| 최종 갱신 | 2026-12-24 |
| 상태 | **구현·운영 배포 완료(2026-12-24)**. 실제 프로젝트 `classroom-court-wbmaker2`에 Functions·규칙·색인·Google 로그인·App Check를 배포. 교사 로그인·관리자·사용 권한 요청은 `docs/plans/classroom-court-teacher-access-plan.md` 참고 |
| 대상 | Phase 2 선택 기능 — QR 실시간 교실 투표 |
| 대체 범위 | 설계 문서 §6.3·§7.1·§7.5·§7.6, 구현 계획 §6의 Supabase 구성 |
| 프런트엔드 | GitHub Pages 정적 배포 유지 (`https://wbmaker2.github.io/classroom-court/`) |
| 백엔드 | Firebase — Cloud Firestore, Cloud Functions for Firebase(v2), App Check, Cloud Scheduler |
| 예상 공수 | 1.5~2일 (에뮬레이터 테스트·실제 프로젝트 검증 포함) |

---

## 0. 구현 현황 (2026-12-24)

> 2026-12-24 후속: 교사 Google 로그인·관리자 페이지·사용 권한 요청을 추가하고 실제 프로젝트(`classroom-court-wbmaker2`)에 배포했다. 교사 계정에만 Firebase Authentication을 사용하고 학생은 계정을 만들지 않는다. 상세는 `docs/plans/classroom-court-teacher-access-plan.md`.
>
> 2026-12-24 비용 최적화: 호스트 전용 참여 인원 문서 `publicCounts/{code}`를 분리해 투표마다 학생 리스너가 읽지 않게 했고, TTL 유료 삭제를 없애고 정리 함수를 6시간마다 실행하며, App Check 토큰 TTL을 24시간으로 늘렸다. 상세는 `docs/plans/classroom-court-cost-optimization-plan.md`.

- `functions/src/index.ts`·`functions/src/core.ts`: Callable 7개(`court_requestAccess` 포함)와 `cleanupExpiredRooms` 구현. `enforceAppCheck`는 프로덕션에서 켜고 Functions 에뮬레이터에서 자동 해제한다. 방 생성·호스트 조작 Callable은 교사·관리자만 허용하고, `court_submitVote`는 학생 익명 제출을 위해 로그인 없이 허용한다.
- `firestore.rules`: `publicRooms/{code}`·`publicCounts/{code}` 단건 `get`(없는 문서 포함, 만료 전), 본인/관리자 `teachers/{email}` 규칙, 관리자 전용 `accessRequests/{uid}` 읽기·승인/거절 외 모든 클라이언트 접근 차단.
- `firebase.json`(Functions·Firestore·Auth Google 로그인·에뮬레이터), `firestore.indexes.json`(복합 인덱스·TTL override 없음), `.firebaserc`(운영 기본 프로젝트 `classroom-court-wbmaker2`, 에뮬레이터 테스트는 `--project demo-classroom-court` 명시).
- 클라이언트: `src/realtime/firebase-app.ts`(앱·Firestore·Functions·App Check 공통 초기화), `src/realtime/firebase-room.ts`와 `firebase-room` 동적 청크, `src/auth/auth-service.ts`(교사 로그인·권한·관리자, 동적 청크), `room-panel.ts`는 `publicRooms`+`publicCounts` 구독, `join.ts`는 `publicRooms` 구독+제출 후 1회 카운터 조회. Supabase 코드·마이그레이션·의존성 제거.
- 익명 기기 기록은 방 코드별 24시간 보관, 교사 방 기록은 기본 `sessionStorage` + 생성 시 체크한 경우에만 `localStorage` 24시간 보관.
- Firebase 에뮬레이터 통합 테스트 `scripts/test-firebase-emulator.mjs` 179개 검증 통과: 규칙(공개·카운터·교사·권한 요청), 비로그인/미등록 거부, 관리자 승인·거절·삭제, 투표·중복·동시 제출·카운터 분리, 호스트 토큰, 마감, 공개, 다음 사건, 종료, 만료 차단.
- 운영 배포: `classroom-court-wbmaker2`에 Cloud Billing(Blaze)·Firestore(`asia-northeast3`)·Google 로그인·reCAPTCHA Enterprise App Check 사이트 키·Functions 8개·규칙·색인을 배포하고 컨테이너 정리 정책(7일)을 설정했다. Firestore App Check는 `ENFORCED`로 전환했고 App Check 토큰 TTL은 `86400s`, 정리 스케줄은 `0 */6 * * *`다. TTL 정책은 해제했다.
- Cloud Billing 예산 알림: `classroom-court-wbmaker2` 프로젝트만 집계하는 월 10,000원(KRW) 예산. 실제 지출 50%·90%·100%, 예상 지출 100% 기준이며 기본 수신자는 결제 계정 관리자·사용자다.
- 남은 운영 확인: 실제 교실 다중 기기 점검, 실제 Google 계정 로그인 후 관리자 흐름 최종 확인.

---

## 1. 결정 요약

- Phase 2 실시간 투표의 백엔드는 **Firebase**를 사용한다.
- **Firebase Authentication·Hosting·Storage·Analytics는 쓰지 않는다.** (2026-12-24 후속: 교사 Google 로그인을 위해 Firebase Auth를 교사 계정에만 사용하고, 학생은 계정을 만들지 않고 익명 UUID·익명 번호만 쓴다. Hosting·Storage·Analytics는 계속 쓰지 않는다.)
- **Cloud Firestore**(Native 모드, `asia-northeast3` 서울 리전)에 방·표·공개 상태를 저장한다.
- **Cloud Functions for Firebase v2 Callable**(Node 22, `asia-northeast3`)이 방 생성·투표·마감·공개·다음 사건·종료를 처리한다. 클라이언트는 Firestore에 직접 쓰지 않는다.
- 학생과 교사 화면은 **`publicRooms/{code}` 문서를 실시간 구독**해 참여 인원·마감·결과 공개·다음 사건을 즉시 받는다. 기존 2초/3초 폴링과 broadcast는 제거한다.
- **Firebase App Check**(웹: reCAPTCHA Enterprise)로 Callable 호출과 Firestore 읽기를 보호한다. 앱은 GitHub Pages에서 계속 정적 호스팅한다.
- Cloud Functions v2와 Scheduler를 쓰려면 **Firebase 프로젝트가 Blaze(종량제) 요금제**여야 한다. 사용량은 소규모 교실 기준 무료 한도 안에 들도록 설계하고 예산 알림을 건다.
- 현재 저장소의 `src/realtime/supabase-room.ts`, `supabase/migrations/0001_court_rooms.sql`은 **초기 프로토타입**이다. Firebase 구현이 검증되면 교체하고 Supabase 의존성·마이그레이션·문서를 제거한다. GitHub Pages 기본 배포는 QR 기능이 꺼진 Phase 1 빌드이므로 전환 중에도 수업용 기본 기능은 영향받지 않는다.

### 이 계획에서 해결하는 기존 한계

| 기존(설계·Supabase 초안) | Firebase 전환 후 |
| --- | --- |
| 학생이 결과를 보려면 broadcast 또는 2~3초 폴링에 의존 | `publicRooms/{code}` Firestore 실시간 구독으로 즉시 반영, 폴링 제거 |
| `closed`가 "공개 전 마감"과 "공개 후 종료"를 겸해 학생 화면이 모호함 | `open → closed → revealed → ended` 4단계로 분리 |
| Supabase RLS·RPC 권한을 SQL로 직접 관리 | Callable 함수만 쓰기 가능, Firestore 규칙으로 공개 문서 1개만 `get` 허용 |
| 호스트 토큰 해시를 bcrypt로 비교 | 무작위 128비트 토큰을 salt+SHA-256으로 해시해 저장, 상수 시간 비교 |
| `expected_count` 2~30, 방 코드 32문자 6자리 | 동일하게 유지 |
| 24시간 뒤 정리 함수 | 만료 시각 즉시 차단 + 6시간마다 Cloud Scheduler 정리 + `endRoom` 즉시 표 정리 |

---

## 2. 범위와 비목표

### 2.1 범위

- Firestore 데이터 모델·보안 규칙·인덱스 (TTL 보조 정책은 무료 삭제 할당량 미적용으로 사용하지 않음)
- Callable Functions 6개와 예약 정리 함수 1개
- Firebase JS SDK 기반 `FirebaseRoomAdapter`와 실시간 구독 어댑터
- 교사 방 화면·학생 참여 화면의 실시간 상태 연동, 오류·폴백 처리
- 에뮬레이터 기반 단위·통합·E2E 테스트, 실제 프로젝트 스테이징 점검
- GitHub Pages 배포 파이프라인에 Firebase 공개 설정 주입(구현 시)

### 2.2 비목표

- 교사·학생 로그인, 계정, 실명, 학급 명단
- 채팅, 자유 텍스트, 이미지 업로드
- 결과 영구 보관·통계 분석·관리자 대시보드
- Firebase Hosting으로 프런트엔드 이전(정적 앱은 GitHub Pages 유지)
- Firebase Analytics·Crashlytics·Remote Config·A/B Testing
- Cloud Functions에서 개인 식별 정보나 선택 값을 로그로 남기는 것

---

## 3. 전체 아키텍처

```
[학생/교사 브라우저 — GitHub Pages 정적 앱]
   │  Firebase JS SDK (lazy import: QR 기능을 열 때만 로드)
   ├─ Callable Functions (asia-northeast3) ──▶ Cloud Functions v2
   │     createRoom / submitVote / close / reveal / startCase / endRoom
   │                                  │
   │                                  ▼
   │                         Cloud Firestore (asia-northeast3)
   │                         ├─ rooms/{code}               (비공개)
   │                         ├─ rooms/{code}/votes/{voteId} (비공개)
   │                         └─ publicRooms/{code}         (공개 읽기 전용)
   │                                  ▲
   └─ Firestore onSnapshot(doc(publicRooms/{code})) ─┘
                                      │
                         [Cloud Scheduler — 6시간마다]
                         cleanupExpiredRooms()
```

### 3.1 Firebase 서비스 선택

| 서비스 | 사용 | 이유 |
| --- | --- | --- |
| Cloud Firestore (Native) | 예 | 트랜잭션으로 "한 사람 1표"와 집계·공개 상태를 원자적으로 처리. 단일 문서 실시간 구독이 단순하고 폴링이 필요 없다 |
| Cloud Functions v2 (Callable) | 예 | 권한·집계·호스트 토큰 검증은 클라이언트에 맡길 수 없다. Firestore Admin SDK는 규칙을 우회하므로 비공개 문서를 안전하게 다룬다 |
| Cloud Scheduler (`onSchedule`) | 예 | 만료 방과 하위 표를 6시간마다 정리 |
| App Check (reCAPTCHA Enterprise) | 예 | 로그인 없는 Callable·공개 문서 읽기의 자동화 악용을 줄인다 |
| Firebase JS SDK (App, Firestore, Functions, App Check) | 예 | QR 화면에서만 동적 import해 초기 번들에서 분리 |
| Firebase Authentication | 아니오 | 계정을 만들지 않는다. 기기당 익명 UUID는 기존처럼 `sessionStorage`에만 둔다 |
| Firebase Hosting | 아니오 | 프런트엔드는 GitHub Pages 유지 |
| Realtime Database | 아니오 | 집계 트랜잭션·규칙·쿼리 정리를 Firestore 하나로 통일 |
| Cloud Storage / Analytics / Crashlytics | 아니오 | 파일·분석·개인정보 최소화 원칙 |

### 3.2 리전과 요금제

- **Firestore 위치**: `asia-northeast3`(서울). Firestore 위치는 생성 후 변경할 수 없으므로 프로젝트를 새로 만들 때 먼저 확인한다.
- **Functions 리전**: `asia-northeast3`. Callable과 스케줄러 모두 같은 리전.
- **요금제**: Blaze. Functions v2·Scheduler·Artifact Registry·Cloud Build 사용에 필요하다.
- **비용 가드**:
  - 결제 예산 알림(예: 월 5,000원·10,000원) 설정.
  - Functions `maxInstances`를 작게 제한(예: Callable 5, 스케줄러 1).
  - 한 교실(30명)이 한 사건에 쓰는 읽기·쓰기는 수백 건 수준이므로 Firestore 무료 일일 한도 안에 충분히 들어온다.
  - 방 생성은 App Check로 보호하고, 악용 징후가 보이면 App Check 토큰 소비(`consumeAppCheckToken`) 또는 호출 빈도 제한을 추가한다.

### 3.3 요청 흐름

```
[교사] QR 투표 열기
  → createRoom(caseId, expectedCount, hostToken)
  → publicRooms/{code} 구독 시작, #/host?room=CODE 이동
  → 학생 참여 N / M 실시간 표시 (선택별 집계는 revealed 전까지 문서에 없음)

[학생] #/join?room=CODE
  → publicRooms/{code} 구독 → 열린 사건 카드 표시
  → 선택 → submitVote(code, caseId, voterId, choice) → { joined }
  → "제출 완료!" + 참여 N / M

[교사] 투표 마감 → close(code, hostToken) → public phase 'closed'
[교사] 결과 공개 → reveal(code, hostToken) → public phase 'revealed' + counts 기록
  → 교사·학생 화면 구독 콜백이 동시에 결과·양쪽 논거 표시 (별도 broadcast 불필요)

[교사] 같은 방에서 다음 사건 → startCase(code, hostToken, nextCaseId)
  → public phase 'open', 새 caseId, joined 0, counts 없음 → 학생 화면이 새 카드로 전환

[교사] 방 종료 → endRoom(code, hostToken) → public phase 'ended' → 학생 화면 "방이 종료됐어요."
```

---

## 4. Firestore 데이터 모델

### 4.1 컬렉션 구조

```
rooms/{code}                         # 비공개. 클라이언트 읽기·쓰기 모두 금지
rooms/{code}/votes/{voteId}          # 비공개. 한 사람이 한 사건에 낸 표 1개
publicRooms/{code}                   # 공개 읽기 전용. 비밀 정보·개별 표 없음
```

### 4.2 `rooms/{code}` — 비공개 방 문서

```ts
type RoomPhase = 'open' | 'closed' | 'revealed' | 'ended';
type Choice = 'a' | 'b' | 'abstain';
type CaseStats = { a: number; b: number; abstain: number; joined: number };

type PrivateRoom = {
  schemaVersion: 1;
  code: string;                       // 32문자 중 6자리, 문서 ID와 동일
  caseId: string;                     // 현재 사건 "c01"~"c24"
  phase: RoomPhase;
  expectedCount: number;              // 2~30
  hostTokenSalt: string;              // 16바이트 hex
  hostTokenHash: string;              // sha256(salt + ':' + hostToken) hex
  createdAt: Timestamp;
  expiresAt: Timestamp;               // createdAt + 24시간
  endedAt?: Timestamp;
  // 이 방에서 시작한 사건만 키로 존재한다. 키 존재 자체가 "사용한 사건" 표시.
  stats: Record<string, CaseStats>;
};
```

- 문서 하나에 24개 사건 통계가 들어가도 1MB 한도에 여유가 크다.
- `stats`에 키가 있으면 이미 시작한 사건이다. 표가 0표여도 같은 방에서 다시 시작할 수 없다(기존 "사건별 1회" 규칙 유지).
- `hostTokenSalt`·`hostTokenHash`·`stats`는 `publicRooms`에 절대 복사하지 않는다.

### 4.3 `rooms/{code}/votes/{voteId}` — 비공개 표 문서

```ts
type Vote = {
  caseId: string;
  choice: Choice;
  createdAt: Timestamp;
};
```

- `voteId = "{caseId}_{sha256(voterId).slice(0, 32)}"`.
  - 같은 기기(`voterId`)가 같은 사건에 다시 제출하면 같은 문서 ID가 되어 중복 투표가 불가능하다.
  - 원본 `voterId` UUID는 저장하지 않는다. 해시만 문서 ID에 쓰므로 개인 연결 정보가 남지 않는다.
- `createdAt`은 Firestore 서버 시각(`FieldValue.serverTimestamp()`).

### 4.4 `publicRooms/{code}` — 공개 상태 문서

```ts
type PublicRoom = {
  schemaVersion: 1;
  code: string;
  caseId: string;
  phase: RoomPhase;
  expectedCount: number;
  joined: number;                     // 현재 사건의 제출 수. revealed 전에는 선택별 값이 없다
  expiresAt: Timestamp;
  updatedAt: Timestamp;
  counts?: { a: number; b: number; abstain: number }; // phase === 'revealed'일 때만 존재
};
```

- `open`: `counts` 없음. 학생·교사 모두 `joined`와 `expectedCount`만 본다.
- `closed`: `counts` 없음. "투표가 마감됐어요. 결과를 기다려 주세요."
- `revealed`: `reveal` 트랜잭션에서만 `counts`를 기록. 공개 직후 학생 화면에 자동 표시.
- `ended`: `counts` 삭제. "방이 종료됐어요." 이전의 모호한 `closed` 재사용 문제를 없앤다.
- `nextCase`: `startCase` 트랜잭션에서 `caseId`를 바꾸고 `phase:'open'`, `joined:0`, `counts` 삭제.
- 공개 문서에는 `hostToken`·해시·개별 표·기기 ID가 전혀 없다. 문서 ID를 아는 사람은 누구나 읽을 수 있지만, 읽어도 공개 전에는 선택별 집계가 없다.

### 4.5 인덱스·TTL

- 복합 인덱스는 기본적으로 필요 없다. `cleanupExpiredRooms`가 `rooms.where('expiresAt', '<=', now).limit(50)`을 쓰므로 `expiresAt` 단일 필드 인덱스(자동)만 있으면 된다.
- TTL 정책은 사용하지 않는다. Firestore TTL 삭제는 무료 삭제 할당량(20,000회/일)이 적용되지 않고 별도 요금이 발생한다. 만료 차단은 Callable·규칙의 `expiresAt` 검사로 즉시 적용하고, 실제 삭제는 `cleanupExpiredRooms` 배치 삭제(무료 삭제 범위)와 `endRoom` 즉시 삭제로 처리한다.
- 하위 컬렉션(`votes`)은 상위 문서 삭제로 자동 삭제되지 않으므로 정리 함수가 반드시 일괄 삭제한다.

---

## 5. Callable Functions 계약

공통 규칙:

- 모두 `onCall({ region: 'asia-northeast3', enforceAppCheck: true, maxInstances: 5 })` 형태의 v2 Callable.
- 입력은 함수마다 허용 필드만 구조 검증한다(문자열 길이·정규식·enum·정수 범위).
- 오류는 `HttpsError`의 `message`에 아래 토큰을 넣고, 클라이언트 `parseRoomError()`가 기존 코드로 매핑한다. 내부 스택·토큰·문서 내용은 응답·로그에 남기지 않는다.
- 모든 함수는 방 문서를 읽을 때 `expiresAt <= now`이면 즉시 `ROOM_EXPIRED`를 던진다.
- **호스트 토큰 검증**: `hostToken`이 문자열이고 길이 16~120인지 확인한 뒤 `sha256(salt + ':' + token)`을 계산해 저장 해시와 `crypto.timingSafeEqual`로 비교한다. 불일치·누락은 `HOST_AUTH_FAILED`.
- 상태 전이는 Firestore 트랜잭션 안에서 `rooms/{code}`와 `publicRooms/{code}`를 함께 갱신한다.

| Callable | 호출자 | 입력 | 반환 | 검증·동작·오류 |
| --- | --- | --- | --- | --- |
| `court_createRoom` | 교사 | `caseId`, `expectedCount`, `hostToken` | `{ code }` | `caseId`는 c01~c24, `expectedCount`는 2~30 정수, `hostToken` 16~120자. salt 생성·해시 저장. 트랜잭션으로 `rooms/{code}`와 `publicRooms/{code}`를 함께 생성. 코드 충돌 시 새 코드로 최대 10회 재시도. 실패 `INVALID_INPUT`, `ROOM_CODE_EXHAUSTED` |
| `court_submitVote` | 학생 | `code`, `caseId`, `voterId`, `choice` | `{ joined }` | `voterId` UUID 형식, `choice`는 a/b/abstain. 트랜잭션: 방 존재·만료 확인 → `caseId` 현재 사건 일치(`CASE_MISMATCH`) → `votes/{voteId}` 존재 시 상태와 무관하게 idempotent하게 `joined` 반환 → 새 표는 `phase==='open'`일 때만 생성(아니면 `ROOM_CLOSED`/`ROOM_REVEALED`/`ROOM_ENDED`) → `stats[caseId]`와 `joined` +1, `publicRooms.joined` +1. **반환값은 참여 수뿐** |
| `court_close` | 교사 | `code`, `hostToken` | `{ phase: 'closed' }` | 호스트 검증. `open` 또는 `closed` → `closed`(이미 closed면 idempotent). `revealed`·`ended`는 `INVALID_STATE`. 공개 문서 phase 갱신, `counts` 없음 |
| `court_reveal` | 교사 | `code`, `hostToken` | `{ counts }` | 호스트 검증. `open`/`closed` → `revealed`, `stats[caseId]`의 a/b/abstain을 공개 문서 `counts`에 기록. 이미 `revealed`면 같은 counts 반환(idempotent). `joined < 1`이면 `NO_VOTES`. `ended`는 `ROOM_ENDED` |
| `court_startCase` | 교사 | `code`, `hostToken`, `caseId` | `{ caseId, phase: 'open' }` | 호스트 검증. `ended`는 `ROOM_ENDED`. 현재 사건과 같거나 `stats`에 키가 이미 있으면 `CASE_ALREADY_USED`. 통과하면 `caseId` 교체, 새 stats `{a:0,b:0,abstain:0,joined:0}` 생성, `phase:'open'`, 공개 문서에서 `counts` 삭제·`joined:0`. 이전 표는 남겨 같은 기기의 재투표를 막는다 |
| `court_endRoom` | 교사 | `code`, `hostToken` | `{ phase: 'ended' }` | 호스트 검증. `ended`면 idempotent. 트랜잭션으로 `phase:'ended'`, `endedAt`, `stats`·호스트 해시 삭제, 공개 문서 `phase:'ended'`·`counts` 삭제. 이후 비동기로 `votes` 하위 문서를 400개씩 삭제. 호스트 토큰은 더 이상 어떤 동작에도 통하지 않는다 |
| `cleanupExpiredRooms` (Callable 아님) | Cloud Scheduler | 없음 | 로그 요약 | `onSchedule('0 */6 * * *', { timeZone: 'Asia/Seoul', region: 'asia-northeast3' })`. `expiresAt <= now` 방을 50개씩 조회해 각 방의 `votes`를 400개씩 일괄 삭제 후 `rooms/{code}`·`publicRooms/{code}`·`publicCounts/{code}` 삭제. 남은 방이 없을 때까지 반복 |

### 5.1 호스트 토큰 흐름

1. 교사 브라우저가 `crypto.randomUUID()`로 `hostToken`을 만들고 `court_createRoom`에 보낸다.
2. 서버는 salt+해시만 저장하고, 클라이언트는 `sessionStorage`의 `classroom-court:v1:host-rooms`에 `{hostToken, expectedCount, caseId, usedCaseIds, createdAt}`를 저장한다(기존과 동일).
3. 이후 모든 교사 동작은 `hostToken`을 Callable 입력으로 보낸다. URL·QR·Firestore·로그에는 절대 넣지 않는다.
4. 탭을 닫으면 토큰이 사라져 방을 이어서 관리할 수 없다(방은 만료 시 자동 정리). 교사가 같은 탭에서 사건 화면으로 돌아가면 세션 기록으로 `#/host?room=CODE`를 다시 열 수 있다.

### 5.2 `court_submitVote` 트랜잭션 의사코드

```ts
await db.runTransaction(async (tx) => {
  const roomRef = db.doc(`rooms/${code}`);
  const voteRef = roomRef.collection('votes').doc(voteId);
  const publicRef = db.doc(`publicRooms/${code}`);

  const [roomSnap, voteSnap] = await Promise.all([tx.get(roomRef), tx.get(voteRef)]);
  if (!roomSnap.exists) throw new HttpsError('not-found', 'ROOM_NOT_FOUND');
  const room = roomSnap.data() as PrivateRoom;
  if (room.expiresAt.toMillis() <= Date.now()) throw new HttpsError('failed-precondition', 'ROOM_EXPIRED');
  if (room.caseId !== caseId) throw new HttpsError('failed-precondition', 'CASE_MISMATCH');

  const stats = room.stats[caseId]!;
  if (voteSnap.exists) return { joined: stats.joined };      // 재시도 idempotent
  if (room.phase === 'closed') throw new HttpsError('failed-precondition', 'ROOM_CLOSED');
  if (room.phase === 'revealed') throw new HttpsError('failed-precondition', 'ROOM_REVEALED');
  if (room.phase === 'ended') throw new HttpsError('failed-precondition', 'ROOM_ENDED');

  const nextJoined = stats.joined + 1;
  tx.create(voteRef, { caseId, choice, createdAt: FieldValue.serverTimestamp() });
  tx.update(roomRef, {
    [`stats.${caseId}.${choice}`]: FieldValue.increment(1),
    [`stats.${caseId}.joined`]: nextJoined,
  });
  tx.update(publicRef, { joined: nextJoined, updatedAt: FieldValue.serverTimestamp() });
  return { joined: nextJoined };
});
```

- 트랜잭션 충돌(동시에 같은 `voteId` 생성 등) 시 Admin SDK가 재시도하고, 재시도에서는 `voteSnap.exists`가 참이므로 표가 두 번 들어가지 않는다.
- 공개 문서에는 `choice`별 값을 쓰지 않는다.

---

## 6. 보안 규칙과 App Check

### 6.1 Firestore 보안 규칙 (`firestore.rules`)

```rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // 공개 상태 문서만 코드를 아는 클라이언트가 단건 조회할 수 있다.
    // 목록 조회(list)는 막아 방 코드를 훑을 수 없게 한다.
    match /publicRooms/{code} {
      allow get: if resource.data.expiresAt > request.time;
      allow list, create, update, delete: if false;
    }

    // 방·표·기타 모든 경로는 클라이언트 접근을 전면 금지한다.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

- Functions는 Admin SDK를 쓰므로 규칙을 우회해 `rooms`, `votes`, `publicRooms`를 쓰고, 규칙은 클라이언트 SDK에만 적용된다.
- 만료된 공개 문서는 규칙 단계에서 읽기가 거부된다. 클라이언트는 이를 `ROOM_EXPIRED`로 매핑한다.
- `publicRooms`는 문서 단건 `onSnapshot`만 사용한다. 컬렉션 쿼리는 `list` 금지로 차단된다.

### 6.2 App Check

- 웹 앱에 **reCAPTCHA Enterprise** 기반 App Check를 등록한다.
  - 허용 도메인: `wbmaker2.github.io`, 로컬 개발용 `localhost`/`127.0.0.1`.
  - 운영 토큰 TTL은 24시간(`86400s`)으로 두어 토큰 갱신·평가 비용을 줄인다(2026-12-24 비용 최적화).
- Callable Functions는 `enforceAppCheck: true`로 배포한다.
- Firestore는 먼저 App Check **모니터링 모드**로 며칠 관찰한 뒤, 교실 네트워크에서 차단이 없음을 확인하고 시행 모드로 전환한다.
- 로컬 개발·에뮬레이터는 App Check 디버그 토큰을 사용하되, 디버그 토큰은 빌드·저장소·배포에 넣지 않는다.
- App Check는 "앱에서 온 요청"임을 증명하는 장치이지 사용자 인증이 아니다. 권한은 여전히 호스트 토큰과 방 코드·문서 규칙으로 통제한다.
- 학교 네트워크·오래된 브라우저에서 App Check가 실패하면 QR 기능을 사용할 수 없다는 배너와 `[손들기 모드로 계속하기]`를 항상 제공한다.

### 6.3 남용·개인정보 보호

- 방 코드: 혼동 문자 I/O/0/1을 뺀 32문자 6자리(32^6 ≈ 10.7억). `list` 금지와 App Check로 대입 탐색을 어렵게 한다.
- 표 문서 ID에는 `voterId` 원문이 아니라 SHA-256 앞 32자만 쓴다.
- Functions 로그에는 오류 코드·방 코드·소요 시간만 남기고 토큰·`voterId`·`choice`·요청 본문 전체를 남기지 않는다.
- `endRoom`과 만료 정리는 표 하위 컬렉션을 실제로 삭제한다.
- GitHub Pages는 `https://wbmaker2.github.io` 오리진을 공유하므로 CORS 허용만으로 보안을 판단하지 않는다. App Check·호스트 토큰·규칙이 경계다.

### 6.4 CSP 변경(구현 시)

현재 Phase 1 CSP의 `connect-src 'none'`과 `script-src 'self'`를 QR 빌드에서만 아래 범위로 확장한다. 정확한 주소는 실제 네트워크 기록으로 확인해 최소 목록만 남긴다.

```
connect-src 'self'
  https://asia-northeast3-<project-id>.cloudfunctions.net
  https://firestore.googleapis.com
  https://firebaseinstallations.googleapis.com
  https://firebaseappcheck.googleapis.com
  https://content-firebaseappcheck.googleapis.com
  https://recaptchaenterprise.googleapis.com

script-src 'self'
  https://www.google.com/recaptcha/
  https://www.gstatic.com/recaptcha/

frame-src
  https://www.google.com/recaptcha/
  https://recaptcha.google.com/recaptcha/
```

- App Check reCAPTCHA Enterprise는 스크립트·프레임을 동적으로 불러오므로 `connect-src`만으로는 부족하다. `script-src`·`frame-src`에 필요한 출처만 추가하고, 그 외 인라인 스크립트·`eval`·`unsafe-inline`은 계속 금지한다.
- 에뮬레이터 빌드는 `http://127.0.0.1:8080`(Firestore), `http://127.0.0.1:5001`(Functions), App Check 디버그 설정을 로컬 빌드에만 추가한다.
- App Check 도입 전 CSP 영향을 먼저 측정하기 위해, 구현 순서상 App Check 모니터링 모드와 CSP 네트워크 기록 확인을 함께 진행한다.

---

## 7. 클라이언트 전환 설계

### 7.1 어댑터 교체

기존 `CourtRoomAdapter`에서 Supabase 전용 `subscribeRoom`(broadcast/polling)을 제거하고 Firebase 어댑터로 대체한다.

```ts
export type Unwatch = () => void;

export interface FirebaseCourtRoomAdapter {
  createRoom(input: { caseId: string; expectedCount: number; hostToken: string }): Promise<{ code: string }>;
  watchPublicRoom(
    code: string,
    onRoom: (room: PublicRoom) => void,
    onError: (error: RoomError) => void,
  ): Unwatch;
  submitVote(input: { code: string; caseId: string; voterId: string; choice: Choice }): Promise<{ joined: number }>;
  close(input: { code: string; hostToken: string }): Promise<void>;
  reveal(input: { code: string; hostToken: string }): Promise<Counts>;
  startCase(input: { code: string; hostToken: string; caseId: string }): Promise<void>;
  endRoom(input: { code: string; hostToken: string }): Promise<void>;
}
```

- `watchPublicRoom`는 `onSnapshot(doc(db, 'publicRooms', code))`를 감싼다. 스냅샷이 없으면 `ROOM_NOT_FOUND`, 만료 시각이 지났으면 `ROOM_EXPIRED`로 `onError`를 호출하고 구독을 닫는다. 권한 거부도 `ROOM_EXPIRED`/`ROOM_NOT_FOUND`로 매핑한다.
- `hostToken`은 `room-panel.ts`가 `sessionStorage`에서 읽어 각 교사 Callable에 전달한다. 현재처럼 어댑터가 토큰을 대신 보관하지 않는다.
- Callable은 `httpsCallable(functions, 'court_...')`로 호출하고, Firebase 오류의 `code`·`message`에서 기존 토큰(`ROOM_EXPIRED`, `ROOM_CLOSED`, `ROOM_REVEALED`, `ROOM_ENDED`, `CASE_MISMATCH`, `CASE_ALREADY_USED`, `HOST_AUTH_FAILED`, `INVALID_INPUT`, `NO_VOTES`)을 읽어 `RoomError`로 바꾼다.
- 네트워크 오류는 기존 `withRetry`(3초 뒤 1회)를 유지한다. 확정 오류는 재시도하지 않는다.
- QR 기능을 열 때만 `firebase/app`, `firebase/firestore`, `firebase/functions`, `firebase/app-check`를 동적 import한다. 초기 진입 번들에는 포함하지 않는다.

### 7.2 교사 방 화면(`room-panel.ts`)

- 방 생성: `[QR 투표 열기]` → `createRoom` → 호스트 세션 저장 → `#/host?room=CODE` 이동.
- `#/host?room=CODE` 진입 시 `watchPublicRoom(code)` 구독 하나로 대기·마감·결과·종료 상태를 모두 반영한다. 폴링 타이머·`subscribeRoom.send`·`refresh`는 삭제한다.
- 대기(`open`): QR·코드·`joined/expectedCount` 표시, `[투표 마감]`·`[결과 공개]` 버튼. `counts`는 문서에 없으므로 화면에도 당연히 없다.
- `closed`: "투표를 마감했어요. 결과를 공개해 주세요." `[결과 공개]`만 활성화.
- `revealed`: `counts`로 기존 결과 컴포넌트(`buildDistributionSection`, `buildTagMessage`, `createArgumentsSection`, `buildPromptsSection`)를 그대로 렌더링. `[결과 숨기기]`, `[같은 방에서 다음 사건]`, `[방 종료]`, 토론 타이머 유지.
- `ended`: "방을 종료했어요."와 홈 이동. 다른 탭에서 이미 종료된 경우에도 구독으로 즉시 반영.
- 액션 실패 시 `actionError` 배너 + `[다시 시도]`(실패한 액션 재실행) + `[손들기 모드로 계속하기]`(기존 확인·폴백 유지). `watchPublicRoom` 오류가 `ROOM_EXPIRED`/`ROOM_NOT_FOUND`이면 종료 안내와 손들기 폴백을 보여준다.
- 교사 화면 이탈 가드(미공개 방)는 기존과 동일하게 유지한다. `ended`·터미널 오류·미로드 상태에서는 가드를 걸지 않는다.

### 7.3 학생 참여 화면(`join.ts`)

- `#/join?room=CODE`에서 `watchPublicRoom(code)` 구독. 폴링·broadcast 구독은 삭제한다.
- `open`: 현재 `submittedCaseIds`에 없으면 투표 카드, 있으면 제출 완료 화면(`joined/expectedCount`). 다른 사건으로 바뀌면 새 카드가 바로 나타난다.
- `closed`: 투표 마감 안내. (이미 결과를 본 세션이 아니라면 "결과를 기다려 주세요" 문구)
- `revealed`: `counts`로 결과·양쪽 논거·토론 질문 표시. 선택별 값은 공개된 공개 문서에서만 처음 들어온다.
- `ended`: "방이 종료됐어요." + 홈 링크. 기존 `revealedCaseIds` 추론 로직은 제거하고 서버 `phase`만 사용한다.
- 제출 실패: 확정 오류는 구독 스냅샷으로 상태를 재동기화하고, 네트워크 오류는 버튼을 다시 활성화해 재시도할 수 있게 한다.
- `Firestore` 오프라인 캐시는 사용하지 않는다(`getFirestore(app)` 기본 메모리 캐시, 영속 캐시 비활성). 실시간 결과는 온라인일 때만 의미가 있고, 오프라인에서는 Phase 1 폴백을 안내한다.

### 7.4 설정·빌드 변수(공개 값만)

구현 시 `.env.example`과 GitHub Actions에 아래 **공개 웹 설정**을 추가한다. Firebase 웹 API 키는 비밀 값이 아니며, 보안은 규칙·App Check·호스트 토큰으로 보장한다. 서비스 계정 키·Functions Admin 자격 증명은 절대 프런트엔드 빌드에 넣지 않는다.

```
VITE_ENABLE_QR=true
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_FUNCTIONS_REGION=asia-northeast3
VITE_FIREBASE_APP_CHECK_SITE_KEY=...
```

- Firebase 설정이 없으면 기존처럼 `isQrEnabled()`가 false가 되어 QR 탭·라우트·청크가 빌드에서 제거된다.
- Functions·규칙 배포는 Firebase CLI(`firebase deploy --only functions,firestore:rules,firestore:indexes`)로 별도 수행한다. GitHub Pages 워크플로는 정적 빌드만 담당한다.

---

## 8. 만료와 정리

| 시점 | 동작 |
| --- | --- |
| 방 생성 | `expiresAt = createdAt + 24h`. `publicRooms`에도 같은 `expiresAt` 기록 |
| 만료 시각 이후 | 모든 Callable이 `ROOM_EXPIRED` 반환, `publicRooms` 규칙의 `get` 거부, 클라이언트 구독은 만료 오류로 종료 |
| `court_endRoom` | 즉시 `ended`로 전환하고 공개 문서 `counts`·비공개 `stats`·호스트 해시 삭제. `votes` 하위 문서는 400개씩 비동기 삭제. `rooms/{code}`와 `publicRooms/{code}`는 `expiresAt`까지 남았다가 정리 |
| 매시 정각 `cleanupExpiredRooms` | `expiresAt <= now`인 방을 50개씩 조회 → 각 방 `votes` 일괄 삭제 → `rooms/{code}`·`publicRooms/{code}` 삭제. 남은 방이 없을 때까지 반복 |
| 보조 TTL | `publicRooms.expiresAt` TTL 정책(선택). 정리 함수가 실패해도 공개 문서가 결국 삭제되게 하는 안전망 |

- Functions 타임아웃(기본 60초) 안에 정리할 수 있도록 한 번에 처리하는 방 수를 제한하고, 남은 방은 다음 실행에서 이어서 처리한다.
- 정리 실패는 오류 코드와 방 개수만 로그로 남기고 재시도한다. 표 선택 값은 로그에 남기지 않는다.

---

## 9. 현재 Supabase 프로토타입에서 전환

### 9.1 전환 원칙

- Firebase 구현은 **기본 배포(Phase 1)에 영향 없이** 별도 브랜치·기능 플래그로 진행한다.
- Firebase 경로가 에뮬레이터와 실제 Firebase 스테이징에서 합의된 테스트를 모두 통과하기 전까지 기존 Supabase 어댑터를 지우지 않는다.
- 검증 완료 후 한 번에 정리한다: `src/realtime/supabase-room.ts`, `supabase/` 디렉터리, `@supabase/supabase-js` 의존성, Supabase 관련 `.env.example` 항목·README 절차·CSP 분기.

### 9.2 작업 순서

1. **Firebase 프로젝트 준비**
   - Blaze 요금제로 전환, Firestore `asia-northeast3` 생성, 웹 앱 등록, Functions 리전 `asia-northeast3`.
   - Firebase CLI 로그인·프로젝트 별칭(`.firebaserc`) 설정, 예산 알림 설정.
   - App Check reCAPTCHA Enterprise 키 등록(허용 도메인: GitHub Pages·localhost).
2. **서버 구현(`functions/`)**
   - `firebase-functions` v2, `firebase-admin`, TypeScript strict, Node 22.
   - `firestore.rules`, `firebase.json`(firestore·functions·emulators), Functions 7개(호출 6 + 스케줄 1) 구현.
   - 에뮬레이터에서 동작·실패·동시성·만료 테스트 통과.
3. **클라이언트 어댑터**
   - `src/realtime/firebase-room.ts`, `init-firebase.ts` 추가, `CourtRoomAdapter`를 Firebase 계약으로 정리.
   - `room-panel.ts`·`join.ts`를 `watchPublicRoom` 구독 기반으로 단순화(폴링·broadcast·수동 refresh 제거).
   - CSP 빌드 분기와 `.env.example`를 Firebase 공개 설정으로 교체.
4. **검증**
   - 에뮬레이터 E2E(교사 1 + 학생 2 컨텍스트)와 실제 Firebase 스테이징 프로젝트에서 같은 흐름 확인.
   - GitHub Pages 미리보기에서 CSP 위반 0건, 오프라인 Phase 1 회귀 없음, axe 위반 0건.
5. **정리·배포**
   - Supabase 프로토타입 코드·패키지·마이그레이션·문서 삭제.
   - `updates.ts`·`README.md`·`docs/UPDATELOG.md` 갱신.
   - QR 켠 빌드를 GitHub Pages에 배포할지 여부를 확인한 뒤 배포(기본 배포는 QR 꺼진 상태 유지 가능).

### 9.3 전환 중에도 유지할 계약

- `publicRooms/{code}`의 필드 이름(`caseId`, `phase`, `expectedCount`, `joined`, `expiresAt`, `counts`)은 클라이언트·테스트가 공유하는 계약으로 고정한다.
- 오류 토큰 이름과 사용자 문구는 기존 `room.ts` 매핑을 최대한 재사용하고 `ROOM_ENDED`, `NO_VOTES`, `INVALID_STATE`, `ROOM_CODE_EXHAUSTED`만 추가한다.
- `sessionStorage` 키(`classroom-court:v1:host-rooms`, `classroom-court:v1:join-rooms`)와 `localStorage` 키 2개는 바꾸지 않는다.
- Phase 1의 오프라인·외부 요청 0건·번들 200KB 예산은 그대로 유지한다.

---

## 10. 테스트 계획

### 10.1 에뮬레이터 기반 규칙·함수 테스트

| 구분 | 확인 내용 |
| --- | --- |
| Firestore 규칙 (`@firebase/rules-unit-testing`) | `publicRooms/{code}` 단건 읽기 허용(만료 전), 만료 후 거부, 컬렉션 `list` 거부, 클라이언트의 `publicRooms` 쓰기 거부, `rooms`·`votes` 읽기·쓰기 전부 거부 |
| `createRoom` | 유효 입력 생성, 잘못된 사건·정원·토큰 거부, 6자리 코드 형식, `publicRooms`에 counts·해시 없음, 코드 충돌 시 재시도 |
| `submitVote` | 정상 제출 후 `joined` 증가, 같은 `voterId` 재제출 시 `joined` 불변·`choice` 불변, 동시 제출 2건 중 1건만 반영, 잘못된 선택·사건 불일치·마감·공개·종료·만료 오류 |
| `close` | `open→closed`, 중복 호출 idempotent, 호스트 토큰 누락·불일치 거부, `revealed`·`ended`에서 `INVALID_STATE` |
| `reveal` | `open`/`closed→revealed`, `publicRooms.counts` 공개, 0표는 `NO_VOTES`, 토큰 불일치 거부, 중복 호출 idempotent |
| `startCase` | 같은 방에서 새 사건 열기, 공개 문서 `joined:0`·counts 삭제, 이전 사건·이미 사용한 사건 거부, 이전 표 유지, 종료 방 거부 |
| `endRoom` | `ended` 전환·counts 삭제·stats/호스트 해시 삭제·표 삭제, 토큰 무효화, 공개 문서는 `ended`로 읽힘 |
| 정리 함수 | 만료 방과 하위 표·공개 문서 삭제, 만료 전 방은 유지, 50개 초과 배치 처리 |
| App Check | 에뮬레이터에서 미검증 요청 거부(또는 디버그 토큰 허용) 확인 |

### 10.2 클라이언트 단위·E2E

- 단위: `parseRoomError` 새 토큰, Callable 오류→`RoomError` 변환, Firebase 설정 없음/있음에 따른 `isQrEnabled`, `watchPublicRoom` 스냅샷 정규화.
- E2E(에뮬레이터 + Playwright, Firebase 환경 변수가 있을 때만 실행):
  - 교사: 사건 선택 → QR 방 생성 → `#/host?room=CODE` → 학생 2명 참여 전 `joined 0` → 참여 후 `joined 2` → 결과 공개 전 DOM·Firestore 공개 문서에 counts 없음 → `투표 마감` → `결과 공개` → 학생 2명 화면에 동률/분포 표시 → 같은 방 다음 사건 → 이전 사건 재사용 거부 → `방 종료` → 학생 화면 "방이 종료됐어요."
  - 학생 새로고침: 공개 후 refetch가 아니라 구독 스냅샷으로 결과 표시, 이미 제출한 사건은 완료 화면 유지.
  - 실패: Functions 호출 실패 배너·`다시 시도`·`손들기 모드로 계속하기`, 만료 방, App Check 실패 시 폴백.
  - 보안: 브라우저 SDK로 `rooms`·`votes`·`publicRooms` 목록 조회가 모두 거부되는지 확인.
- 실제 프로젝트 스테이징(수동): 휴대폰 2대 + 프로젝터에서 QR 스캔, 24시간 만료 대신 테스트용 짧은 `expiresAt`으로 만료·정리 확인.
- 회귀: Phase 1 오프라인 E2E, 번들 예산, axe 접근성 검사가 그대로 통과해야 한다.

### 10.3 완료 기준(릴리스 게이트)

- [ ] 에뮬레이터 규칙·함수 테스트 전부 통과
- [ ] 공개 전 어떤 클라이언트 경로로도 선택별 집계를 읽을 수 없음
- [ ] 호스트 토큰 없이 교사 Callable 4종(close·reveal·startCase·endRoom) 호출 불가
- [ ] 같은 `voterId` 재시도·동시 제출에도 표가 두 번 들어가지 않음
- [ ] 공개 즉시 교사·학생 화면이 별도 새로고침 없이 결과로 바뀜
- [ ] 같은 방 다음 사건 후 학생 화면이 새 카드로 바뀌고 이전 표가 섞이지 않음
- [ ] `ended` 방 학생 화면이 "방이 종료됐어요."로 바뀌고 counts가 사라짐
- [ ] 만료 방은 호출·구독 모두 차단되고 정리 함수가 표·문서를 삭제
- [ ] 실제 Firebase 스테이징에서 다중 기기 교실 흐름 확인
- [ ] CSP 위반 0건, Phase 1 오프라인·접근성·번들 예산 회귀 없음
- [ ] Supabase 프로토타입 코드·의존성·마이그레이션 제거 완료

---

## 11. 작업 분해와 일정

| 작업 | 내용 | 산출물 | 예상 |
| --- | --- | --- | --- |
| F0 기반 | Firebase 프로젝트·CLI·에뮬레이터·Blaze·예산 알림·App Check 키, `firebase.json`·규칙 초안 | `functions/`, `firestore.rules`, `.firebaserc` | 0.25일 |
| F1 서버 | Callable 6개, 스케줄 정리 함수, 호스트 토큰·트랜잭션·오류 토큰 | Functions 소스·단위/에뮬레이터 테스트 | 0.5일 |
| F2 클라이언트 | `firebase-room.ts`, `watchPublicRoom`, `room-panel`·`join` 구독 전환, CSP·빌드 설정 | `src/realtime/firebase*`, 수정된 UI | 0.5일 |
| F3 검증 | 에뮬레이터 E2E, 실제 프로젝트 스테이징, 만료·실패·보안 점검, 접근성·오프라인 회귀 | 테스트·점검 기록 | 0.25~0.5일 |
| F4 정리 | Supabase 프로토타입 제거, 문서·업데이트 내역 갱신, QR 빌드 배포 여부 결정 | 정리 커밋 | 0.25일 |

- 합계 1.75~2일. F1과 F2는 인터페이스(`PublicRoom` 필드·오류 토큰)를 먼저 고정하면 일부 병행할 수 있다.
- F0에서 Blaze 결제 설정이나 App Check 도메인 검증이 막히면 F1·F2를 에뮬레이터로 먼저 끝내고, 실제 프로젝트 스테이징은 F3에서 진행한다. 이 경우 F4(프로덕션 QR 배포)는 보류한다.

---

## 12. 리스크와 대응

| 리스크 | 영향 | 대응 |
| --- | --- | --- |
| Blaze 요금제·예산 초과 | Functions·Scheduler 비용 발생 | 예산 알림, `maxInstances` 제한, 방 생성 App Check, 24시간 만료·정리, Firestore 읽기 최소화(단일 공개 문서 구독) |
| App Check가 학교 네트워크·구형 기기에서 실패 | 학생 참여 차단 | Firestore는 모니터링 모드 후 시행, Callable은 실패 시 명확한 안내와 손들기 폴백. 필요하면 App Check 토큰 소비 옵션과 함께 허용 정책 재검토 |
| Functions 콜드 스타트 | 방 생성·공개가 1~3초 지연 | 버튼 busy 상태·3초 재시도 유지, 필요 시 `minInstances`는 비용 확인 후 제한적 적용. 실시간 구독으로 폴링 지연 제거 |
| 동시 제출·재시도로 이중 집계 | 결과 왜곡 | 결정적 `voteId` + Firestore 트랜잭션 + `tx.create` + idempotent 재시도 테스트 |
| 방 코드 대입·스팸 생성 | 요금·방 오염 | 32^6 코드, `list` 금지, App Check, `createRoom` 최소 입력 검증·호출 제한, 의심 시 토큰 소비·rate limit |
| 리전 지연·Firestore 위치 실수 | 교실 체감 속도 저하 | 프로젝트 생성 시 `asia-northeast3` 고정, Functions·Scheduler도 동일 리전 |
| 24시간 정리 누락·하위 컬렉션 잔존 | 개인정보·비용 | 만료 시각 즉시 차단, 매시간 `cleanupExpiredRooms`, `endRoom` 즉시 표 삭제, 400개 배치·반복 처리, 보조 TTL |
| GitHub Pages·Firebase 도메인 CSP 누락 | QR 기능 네트워크 차단 | QR 빌드는 Firebase 빌드 전용 CSP로 분리, 배포 미리보기에서 네트워크·콘솔 위반 0건 확인 |
| Supabase 프로토타입과 혼동 | 잘못된 백엔드 설정 | 기본 배포 QR 비활성 유지, README에 Firebase 계획 우선 명시, Firebase 검증 후 Supabase 코드 삭제 |

---

## 13. 설계·구현 문서에 반영할 변경

| 현재 문서 위치 | 변경 |
| --- | --- |
| 설계 문서 §3.2·§5.5·§6.3 | Supabase 테이블·RPC·broadcast 설명을 Firestore `rooms`/`votes`/`publicRooms`, Callable Functions, `onSnapshot` 구독으로 교체 |
| 설계 문서 §4.3·§7.5 | 폴링 3초·retry 문구는 Callable 3초 1회 재시도와 실시간 문서 구독으로 대체. 방 상태에 `ended` 추가 |
| 설계 문서 §7.1·§7.6 | Supabase JS·RLS → Firebase JS SDK(Firestore·Functions·App Check), Firebase 공개 설정·CSP 주소·Blaze 요금제 명시 |
| 구현 계획 §6·§10 | Supabase 작업 패키지 P2-A/P2-B를 이 문서의 F0~F4로 대체. 기존 Supabase 구현은 레거시 프로토타입으로 표시 |
| 구현 계획 §3.3 | `supabase/` 대신 `functions/`, `firestore.rules`, `firebase.json` 추가 |
| README | QR 절차를 Firebase 계획·구현 상태에 맞게 갱신(전환 완료 전까지 Supabase 프로토타입임을 명시) |
