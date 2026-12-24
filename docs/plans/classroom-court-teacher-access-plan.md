# 교실 재판소 교사 Google 로그인·관리자·사용 권한 요청 구현 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-24 |
| 상태 | 코드 구현·에뮬레이터 검증·실제 Firebase 배포·GitHub Pages 배포 완료 (실제 Google 계정 로그인만 수동 확인 필요) |
| 대상 | Firebase 실운영 연결, 교사 Google 로그인, 관리자 페이지, 등록 교사 전용 이용, 미등록 교사 사용 권한 요청·이메일 안내 |
| 원칙 | 학생 개인정보 없음, 정답·점수 없음. 학생 QR 참여(`#/join`)는 로그인 없이 가능. 교사·관리자 기능과 QR 방 생성·호스트 조작은 서버에서도 권한 확인 |

---

## 1. 목표

1. 실제 Firebase 프로젝트를 만들고 Blaze 요금제(Cloud Billing 연결), Google 로그인, App Check(reCAPTCHA Enterprise), Firestore, Cloud Functions v2, 보안 규칙·색인을 배포한다.
2. 관리자 계정 `ketarou85@gmail.com`을 기준으로 관리자 페이지(`#/admin`)에서 교사 Google 계정을 등록·삭제하고, 등록된 교사만 앱을 사용할 수 있게 한다.
3. 등록되지 않은 교사가 Google 계정으로 로그인하면 “관리자에게 사용 권한을 요청하겠습니까?” 알림을 보여주고, `요청` 버튼으로 관리자(`ketarou85@gmail.com`)에게 “교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.” 내용의 이메일을 보낼 수 있게 한다. 요청은 관리자 페이지에도 접수된다.
4. 학생은 QR 참여 화면(`#/join?room=...`)을 로그인 없이 계속 사용할 수 있다.

---

## 2. 접근 제어 설계

### 2.1 역할

| 역할 | 조건 | 접근 범위 |
| --- | --- | --- |
| 관리자 | Google 로그인 이메일이 `ketarou85@gmail.com`이고 `email_verified=true` | 모든 교사 기능 + `#/admin` |
| 교사 | Google 로그인 이메일이 `teachers/{소문자 이메일}` 문서에 존재하고 `email_verified=true` | 홈·사건·QR 방(호스트) 등 교사 기능 |
| 미등록 Google 사용자 | 로그인했지만 교사 문서 없음 | 사용 권한 요청 화면만. 앱 본문 접근 불가 |
| 학생(비로그인) | 없음 | `#/join` 참여 화면만 |

### 2.2 Firestore 데이터 모델

- `teachers/{emailLower}`: `{ email, addedBy, addedAt }` — 관리자가 등록한 교사 명단. 관리자 본인은 규칙의 상수로 처리하므로 문서가 없어도 된다.
- `accessRequests/{uid}`: `{ uid, email, displayName, status: 'pending' | 'approved' | 'rejected', requestedAt, decidedAt?, decidedBy? }` — Cloud Function만 생성하고 관리자만 갱신한다.
- `admins` 컬렉션은 만들지 않고 관리자 이메일을 규칙·함수·클라이언트 상수로 고정한다(관리자 계정 탈취·오등록 방지).

### 2.3 Firestore 보안 규칙 (`firestore.rules`)

- `isSignedIn()`: `request.auth != null && request.auth.token.email_verified == true`
- `isAdmin()`: `isSignedIn() && request.auth.token.email.lower() == 'ketarou85@gmail.com'`
- `teachers/{email}`:
  - `get`: 관리자 또는 본인 이메일 소유의 로그인 사용자(본인 등록 여부 확인용)
  - `list`: 관리자만
  - `create, update, delete`: 관리자만
- `accessRequests/{uid}`:
  - `read, list`: 관리자만
  - `update`: 관리자만(승인·거절)
  - `create, delete`: 모두 불가(함수가 Admin SDK로 생성)
- `publicRooms/{code}`: 기존과 같이 만료 전 단건 `get`만 허용(학생 참여·실시간 구독용). 목록·쓰기·다른 경로는 전면 금지.
- `rooms`, `votes` 등 나머지 경로: 전면 금지.

### 2.4 Callable Functions (`functions/src/index.ts`)

- 기존 `court_submitVote`는 학생용이므로 인증 없이 App Check·방 코드·voterId로만 보호한다.
- `court_createRoom`, `court_close`, `court_reveal`, `court_startCase`, `court_endRoom`은 `requireTeacher(request)`를 먼저 통과해야 한다.
  - 로그인 없음·이메일 없음·`email_verified != true` → `AUTH_REQUIRED` (`unauthenticated`)
  - 관리자 이메일 → 통과
  - `teachers/{emailLower}` 문서 없음 → `TEACHER_NOT_ALLOWED` (`permission-denied`)
- 신규 `court_requestAccess`:
  - 로그인한 Google 사용자를 확인하고 `accessRequests/{uid}`에 `pending` 요청을 기록한다.
  - 이미 관리자이거나 교사로 등록되어 있으면 `{ status: 'already_allowed' }` 반환.
  - 아니면 `{ status: 'pending', adminEmail: 'ketarou85@gmail.com' }` 반환.
  - 요청 문서에는 이메일·표시 이름·요청 시각만 저장한다.
- 클라이언트 오류 코드에 `AUTH_REQUIRED`, `TEACHER_NOT_ALLOWED`를 추가해 안내 문구를 표시한다.

---

## 3. 클라이언트 설계

### 3.1 Firebase 초기화 공통화

- `src/realtime/firebase-app.ts`: 기본 Firebase 앱, Firestore, Functions, App Check(reCAPTCHA Enterprise) 초기화를 한곳에서 담당한다.
- 에뮬레이터 모드(`VITE_FIREBASE_USE_EMULATORS=true`)에서는 App Check를 초기화하지 않고 Firestore(8080)·Functions(5001)·Auth(9099) 에뮬레이터에 연결한다.
- `src/realtime/firebase-room.ts`는 공통 초기화를 사용하도록 정리한다.
- `src/auth/auth-service.ts`(동적 청크): Auth, Firestore, Functions 호출을 담당한다. 기본 빌드(VITE_ENABLE_QR 미설정)에서는 `src/auth/loader.ts`의 정적 가드로 Firebase Auth 청크가 번들에서 빠진다.

### 3.2 Google 로그인

- `signInWithPopup(GoogleAuthProvider)` + `prompt: 'select_account'`로 계정 선택을 허용한다.
- 팝업 차단·취소·허용 도메인 아님·네트워크 오류를 한국어 안내로 매핑한다.
- 로그인 상태 구독(`onAuthStateChanged`)으로 로그인/로그아웃 시 화면을 즉시 갱신한다.
- 로그인한 사용자는 관리자 여부 → `teachers/{email}` 문서 존재 여부 순으로 권한을 확인한다.
- 교사 본인 문서를 `onSnapshot`으로 구독해 관리자가 승인하면 즉시 앱이 열리고, 권한이 삭제되면 즉시 요청 화면으로 전환한다.

### 3.3 접근 게이트 (`src/main.ts`)

- `isAuthRequired()`: Firebase 설정이 있고 `VITE_ENABLE_QR=true`인 빌드에서만 활성화한다. 설정이 없는 개발·E2E 기본 빌드는 기존과 같이 로그인 없이 동작한다.
- 라우트별 처리:
  - `#/join?room=...`: 로그인 없이 참여 화면. 헤더는 브랜드만 표시.
  - 그 외 경로: 로그인 전에는 교사 Google 로그인 화면, 확인 중에는 확인 화면, 권한 확인 실패 시 재시도 화면.
  - 미등록 사용자: 권한 요청 화면 + 자동 알림(로그인 세션당 1회) “관리자에게 사용 권한을 요청하겠습니까?”
  - 등록 교사: 기존 홈·사건·방 화면.
  - `#/admin`: 관리자만 관리자 페이지. 관리자가 아니면 전용 안내 화면.
- 헤더(인증 활성 시):
  - 승인된 사용자에게만 발표 모드·전체 화면·설정·도움말·계정 메뉴 표시.
  - 계정 메뉴에 로그인한 이메일, 관리자 페이지(관리자만), 로그아웃.
  - 좁은 화면에서는 텍스트를 아이콘으로 축약하고 브랜드 텍스트를 줄여 가로 넘침을 막는다.
- 승인 전에는 전역 단축키(`P`, `F`, `?`)를 동작하지 않게 한다. 로그아웃 시 발표 모드도 종료한다.
- `#/admin`은 인증이 비활성인 기본 빌드에서 “관리자 페이지를 사용할 수 없어요” 안내를 보여준다.

### 3.4 사용 권한 요청과 이메일

- 미등록 교사에게 `confirmDialog` 모달로 본문 “관리자에게 사용 권한을 요청하겠습니까?”, 확인 버튼 “요청”을 표시한다.
- `요청` 동작:
  1. `await` 전에 빈 새 탭을 먼저 열어 팝업 차단을 피한다.
  2. `court_requestAccess` Callable로 요청을 접수한다.
  3. 요청이 접수되면 새 탭을 Gmail 작성 주소로 이동한다. 받는 사람은 `ketarou85@gmail.com`, 제목은 `[교실 재판소] 교사 사용 권한 승인 요청`, 본문 첫 줄은 `교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.`이며 이어서 요청 계정 이메일, 요청 이름(있는 경우), 요청 시각을 적는다.
  4. 요청 화면에 접수 완료 안내와 함께 `Gmail로 열기`(새 탭), `메일 앱 열기`(mailto), `승인 확인` 버튼을 보여준다.
- 새 탭이 차단되거나 Gmail을 쓰지 않는 환경을 위해 요청 화면의 링크로 언제든 다시 열 수 있다.
- 실제 백그라운드 자동 발송(SMTP/Resend 등)은 별도 메일 발송 자격 증명이 필요하므로 이번 범위에서는 Gmail 작성 창 열기 + `mailto:` 링크 + 관리자 페이지 요청 접수로 처리한다. 자격 증명이 준비되면 Callable에서 같은 내용을 발송하도록 확장할 수 있게 요청 기록을 남긴다.

### 3.5 관리자 페이지 (`#/admin`)

- 구성:
  - 관리자 계정 표시, 교실 재판소로 돌아가기
  - **권한 요청**: 실시간 목록(이메일·이름·요청 시각), `승인`·`거절` 버튼. 승인 시 `teachers/{email}` 생성 + 요청 상태 `approved`를 배치 쓰기로 반영. 거절 시 `rejected`.
  - **등록된 교사**: 실시간 목록(관리자 계정 표시·삭제 불가), 이메일 직접 입력 등록 폼(`교사 등록`), 교사별 `삭제` 버튼(확인 대화상자).
  - 빈 상태 안내, 오류 배너, 작업 결과 라이브 안내.
- 이메일 검증: 소문자 정규화, 형식 검사, 최대 254자, 관리자 계정·중복 안내.
- 모든 쓰기는 Firestore 보안 규칙이 관리자만 허용한다.

---

## 4. Firebase 실제 환경 구성

| 항목 | 내용 |
| --- | --- |
| 프로젝트 | `classroom-court-wbmaker2` (Firebase 웹 앱 1개, Hosting 기본 사이트 사용) |
| 요금제 | Cloud Billing 연결(Blaze) |
| Firestore | `asia-northeast3`, Native 모드, TTL은 `firestore.indexes.json`의 `publicRooms.expiresAt` |
| Google 로그인 | `firebase.json`의 `auth.providers.googleSignIn` + `firebase deploy --only auth`, 승인 도메인에 `wbmaker2.github.io`·`localhost` 포함 |
| App Check | 웹 앱에 reCAPTCHA Enterprise 사이트 키 등록. Functions는 `enforceAppCheck`, Firestore는 클라이언트 배포 후 `ENFORCED`로 전환 |
| 함수·규칙 | `firebase deploy --only functions,firestore:rules,firestore:indexes` |
| CSP | 인증·App Check 빌드에서 `identitytoolkit`, `securetoken`, `accounts.google.com`, `authDomain`, reCAPTCHA, Firestore, Functions 출처만 허용. 기본 빌드는 `connect-src 'none'` 유지 |
| GitHub Pages 빌드 | GitHub Actions 저장소 변수로 공개 Firebase 웹 설정·App Check 사이트 키·`VITE_ENABLE_QR=true`를 빌드에 전달 |

---

## 5. 테스트·검증

- 단위 테스트: 이메일 정규화, 관리자 판별, 역할 판정, 요청 메일 본문·mailto 인코딩(문구 정확성 포함).
- Functions 단위 테스트: 관리자 이메일 상수, 교사 문서 ID 정규화.
- Firebase 에뮬레이터 통합 테스트(Auth+Firestore+Functions):
  - 비로그인·미등록 사용자의 방 생성/호스트 조작 거부
  - 등록 교사·관리자 허용
  - `court_requestAccess` 요청 생성·중복 요청 갱신·이미 허용된 계정 처리
  - 규칙: 관리자만 교사 목록·요청 읽기/쓰기, 교사 본인 문서 단건 읽기, 비관리자 목록 차단
  - 기존 방 생성·투표·공개·다음 사건·종료·만료 시나리오는 등록 교사로 계속 검증
- E2E 기본 빌드(인증 비활성) 기존 흐름 유지 + 업데이트 항목 수 갱신.
- ego-browser QA:
  - 에뮬레이터 빌드에서 미등록 Google 로그인 → 요청 알림·`요청` 버튼 → 요청 기록·mailto 링크 확인 → 관리자 계정으로 `#/admin` 로그인 → 요청 승인 → 교사 화면 즉시 열림 → 교사 삭제 시 차단
  - 관리자 페이지에서 직접 교사 등록·삭제
  - 기본 빌드(비인증) 회귀 확인
  - 실배포 URL에서 로그인 전 게이트, Google 로그인 팝업·CSP, App Check가 적용된 Firestore/Function 동작 확인(가능한 범위)
- CI: Functions·에뮬레이터 작업에 Auth 에뮬레이터 추가, GitHub Actions 빌드 변수 적용.

---

## 6. 남는 수동·외부 항목

- 관리자 Google 계정(`ketarou85@gmail.com`)으로 실배포 URL에서 실제 Google 로그인 후 관리자 페이지 동작 확인은 계정 비밀번호·2단계 인증이 필요해 자동화하지 않는다. 코드·에뮬레이터·CSP 검증으로 대체하고, 실패 시 확인 절차를 문서화한다.
- 메일 자동 발송 서비스 자격 증명(SMTP/Resend 등)이 없으므로 `요청` 버튼은 요청 접수 + Gmail 작성 창 열기 + `mailto:` 링크로 동작한다. 자동 발송이 필요하면 별도 발송 계정·API 키 등록이 필요하다.
- App Check 디버그 토큰은 운영에 두지 않는다. 로컬 개발은 에뮬레이터로 검증한다.

---

## 7. 구현·배포 결과 (2026-12-24)

- **Firebase 실제 환경**
  - 프로젝트 `classroom-court-wbmaker2` 생성, Cloud Billing(Blaze) 연결, Firestore(`asia-northeast3`, Native) 생성.
  - 웹 앱 `Classroom Court Web` 등록, `firebase deploy --only auth`로 Google 로그인 활성화(OAuth 브랜드·클라이언트 자동 생성). 승인 도메인: `wbmaker2.github.io`, `localhost`, Firebase 기본 도메인.
  - reCAPTCHA Enterprise 웹 키 생성 후 App Check `recaptchaEnterpriseConfig`에 사이트 키 등록. Functions Callable은 `enforceAppCheck` 활성, Firestore 서비스는 `ENFORCED`로 설정.
  - `firebase deploy --only functions,firestore:rules,firestore:indexes`로 Callable 7개(`court_requestAccess` 포함) + 예약 정리 1개, 규칙, 색인 배포. Artifact Registry 컨테이너 정리 정책 7일 설정.
- **클라이언트·함수 코드**
  - `src/realtime/firebase-app.ts`, `src/auth/auth-service.ts`, `src/auth/loader.ts`, `src/ui/auth-views.ts`, `src/ui/admin-view.ts`, `src/domain/access.ts` 추가. `src/main.ts`·`src/app/router.ts`에 인증 게이트·관리자 경로·계정 메뉴 반영.
  - `functions/src/index.ts`에 `requireSignedIn`·`requireTeacher`·`court_requestAccess` 추가, `functions/src/core.ts`에 관리자 이메일·이메일 정규화 추가.
  - `firestore.rules`에 `teachers`·`accessRequests` 규칙 추가. `firebase.json`에 Auth·Auth 에뮬레이터 설정 추가.
  - CSP에 Auth·App Check 출처 추가(에뮬레이터 모드에서는 Auth 에뮬레이터 출처 포함). 기본 빌드는 `connect-src 'none'`과 Firebase 청크 제외 유지.
  - GitHub Actions 배포 빌드는 저장소 변수의 공개 Firebase 웹 설정·App Check 사이트 키로 인증·QR 빌드를 생성.
- **검증**
  - 단위 테스트 9개 파일 82개 통과(권한 규칙·요청 메일 본문·mailto·Gmail 주소 포함).
  - Functions 단위 테스트 6개 통과.
  - Firebase 에뮬레이터 통합 테스트 151개 검증 통과(비용 최적화 후속 변경 포함 최종 179개): 비로그인·미등록 거부, 권한 요청·재요청·승인·거절·삭제, 방 생성·투표·공개·다음 사건·종료·만료.
  - ego-browser(에뮬레이터 빌드): 로그인 전 게이트, 신규 Google(에뮬레이터) 로그인 → 권한 요청 알림 문구·`요청` 버튼 → 요청 접수·Gmail 작성 탭 열림·메일 내용 확인, 관리자 로그인 → 요청 승인 → 교사 화면 자동 열림, 교사 삭제 → 즉시 차단, 직접 등록·삭제·거절, 계정 메뉴·로그아웃, QR 방 생성·학생 비로그인 참여·공개·종료, 320/390px 가로 넘침 없음.
  - 실운영 설정 로컬 빌드(localhost): Google 계정 선택 팝업이 실제 `accounts.google.com` 계정 선택 화면으로 열리고, App Check(reCAPTCHA Enterprise) 토큰이 발급되는 것을 확인했습니다. CSP 위반이 없도록 reCAPTCHA 연결 출처를 보완했습니다. 실제 계정 선택·로그인은 계정 비밀번호가 필요해 수동 확인으로 남깁니다.
  - GitHub Actions 빌드는 저장소 변수의 공개 Firebase 웹 설정·App Check 사이트 키로 인증·QR 빌드를 만들어 GitHub Pages에 배포했고, 배포 URL에서 교사 로그인 게이트·Google 계정 선택 팝업·App Check 토큰 발급·CSP 위반 없음을 확인했습니다.
  - 배포 후 Firestore App Check를 `ENFORCED`로 전환했습니다. Functions Callable은 `court_createRoom`을 App Check 토큰 없이 호출하면 HTTP 401로 차단됨을 확인했습니다.
- **배포 후 남은 확인**
  - 실배포 URL에서 실제 Google 계정(`ketarou85@gmail.com` 또는 등록 교사)으로 로그인해 Firestore 읽기·관리자 페이지·교사 승인 흐름을 한 번 확인해 주세요. (Google 계정 비밀번호·2단계 인증이 필요해 자동화하지 않았습니다.)
  - 실제 교실 다중 기기에서 QR 참여·공개·다음 사건·종료를 점검해 주세요. Cloud Billing 예산 알림은 이 프로젝트만 집계하는 월 10,000원(실제 지출 50%·90%·100%, 예상 지출 100%)으로 설정되어 있습니다.
- **2026-12-24 비용 최적화 후속**: 참여 인원을 호스트 전용 `publicCounts` 문서로 분리하고, TTL 정책을 해제하며 정리 주기를 6시간으로 줄이고, App Check 토큰 TTL을 24시간으로 늘렸습니다. 상세는 [`classroom-court-cost-optimization-plan.md`](classroom-court-cost-optimization-plan.md)에 있습니다.
