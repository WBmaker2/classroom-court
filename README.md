# 교실 재판소 (Classroom Court)

생활 속 딜레마 사건을 읽고 30초 동안 판정한 뒤, 학급 분포와 양쪽 논거를 보며 5분 토론을 시작하는 교실 토론 웹 앱입니다.

- 설계 문서: [`docs/design/classroom-court.md`](docs/design/classroom-court.md)
- 구현 계획(1차): [`docs/plans/classroom-court-implementation-plan.md`](docs/plans/classroom-court-implementation-plan.md)
- 2차 개선 구현 계획: [`docs/plans/classroom-court-improvements-plan.md`](docs/plans/classroom-court-improvements-plan.md)
- Firebase 백엔드 전환 계획: [`docs/plans/classroom-court-firebase-backend-plan.md`](docs/plans/classroom-court-firebase-backend-plan.md)
- 업데이트 내역: [`docs/UPDATELOG.md`](docs/UPDATELOG.md) (앱 홈의 **업데이트 내역** 버튼에서도 볼 수 있습니다.)
- 배포 주소: <https://wbmaker2.github.io/classroom-court/> (교사 Google 로그인·관리자 페이지·QR 실시간 투표가 켜진 Firebase 빌드가 배포됩니다. 학생 QR 참여는 로그인 없이 가능합니다.)
- 관리자 페이지: <https://wbmaker2.github.io/classroom-court/#/admin>
- 의견 보내기: <https://github.com/WBmaker2/classroom-court/issues/new/choose> (학생 이름·개인정보는 적지 마세요.)

## 지금 할 수 있는 것

- **교사 Google 로그인·관리자**: Firebase Auth Google 로그인 후 관리자가 등록한 교사 Google 계정만 사용할 수 있습니다. 관리자는 `#/admin`에서 교사 계정을 직접 등록·삭제하고, 교사의 사용 권한 요청을 승인·거절합니다. 등록되지 않은 계정이 로그인하면 “관리자에게 사용 권한을 요청하겠습니까?” 알림을 보여주고, `요청`을 누르면 요청이 관리자 페이지에 접수되며 관리자에게 보내는 메일 작성 창(Gmail 새 탭)과 `메일 앱 열기`(mailto) 링크가 제공됩니다.
- **홈**: 오늘의 사건, 카테고리 필터, 36개 사건 목록, 봤음 표시, 오늘 토론한 사건 수, 랜덤 사건, 주제별 수업 코스 6개, 내 수업 순서(플레이리스트) 편집
- **사건 카드**: 상황·질문·선택지, 교과·주제·수업 목표 메타, 선택적 생각 타이머, 교사용 메모, 이전/다음 사건, 읽어주기(TTS)
- **손들기 모드**: 학급 인원 설정, A/B/보류 `+1`·`−1`, 키보드 `1/2/3` 집계, 결과 공개
- **릴레이 모드**: 2~30명 인원 설정, 한 사람씩 익명 투표, 넘김 화면에 이전 선택 비노출, `그만 받기`
- **혼자 모드**: 바로 판정하고 내 선택 배지 + 양쪽 논거·토론 질문 보기 (가짜 학급 비율 없음)
- **결과와 토론**: 참여 3명 이상 퍼센트(최대잔여법, 합 100), 동률·만장일치·보류 다수 안내, 결과 숨기기/다시 보기, 양쪽 논거 접기/펼치기, 토론 질문, 토론 타이머
- **깊이 있는 토론 도구**: 논거 읽고 다시 투표·1·2차 분포 비교(손들기·릴레이·혼자), 토론 진행 템플릿 타이머(기본·모둠 배심·찬반 입론), 토론 말틀, 생각 정리 질문, A4 활동지 인쇄
- **교실 안전·발표**: 발표 모드(`P`, `Esc` 종료), 미공개 표가 있을 때 새로고침·탭 닫기 경고, 설정·기록 초기화
- **접근성**: 글자 크기 3단계, 모션 줄이기, 48px 이상 조작 영역, 색+무늬+라벨 구분, 스크린리더 라이브 안내, 키보드 단축키
- **오프라인(PWA)**: 첫 방문 뒤 인터넷 없이 기본 토론 전체 동작 (교사 로그인이 켜진 배포 빌드는 시작 시 권한 확인을 위해 온라인 연결이 필요합니다.)
- **QR 실시간 투표(선택, Phase 2)**: Firebase를 연결해 빌드하면 교사 방 만들기·QR·학생 익명 참여·실시간 공개·같은 방 다음 사건·방 종료·손들기 폴백을 사용할 수 있습니다. 학생은 `#/join?room=코드`로 로그인 없이 참여합니다. Firebase 설정이 없는 기본 빌드에서는 로그인·QR 관련 화면과 네트워크 연결이 꺼지고(`connect-src 'none'`), Firebase 코드는 번들·서비스 워커 선캐시에서 빠집니다.

## 실행

```bash
npm install
npm --prefix functions install   # Firebase Functions 작업·에뮬레이터를 쓸 때
npm run dev          # 개발 서버 (http://127.0.0.1:5173)
npm run build        # 타입 검사 + 사건 카드 검증 + 프로덕션 빌드
npm run preview      # 빌드 결과 미리보기
npm run check        # 카드 검증 + 타입 검사 + 단위 테스트 + 빌드 + 번들 예산
```

### 테스트

```bash
npm test                         # Vitest 단위 테스트 (9개 파일 82개)
npm run typecheck:functions      # Firebase Functions 타입 검사
npm run test:functions           # Firebase Functions 순수 로직 테스트 (6개)
npx playwright install chromium
npm run test:e2e                 # Playwright E2E (기본 빌드 + preview 서버, 20개)
```

### Firebase 에뮬레이터 통합 테스트

```bash
# Java 21이 필요합니다. Homebrew 환경 예시:
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH
npm --prefix functions run build
TEST_ADMIN_EMAIL_SHA256=$(printf 'admin@example.com' | shasum -a 256 | cut -d' ' -f1) \
  firebase emulators:exec --only firestore,functions,auth --project demo-classroom-court "node scripts/test-firebase-emulator.mjs"
```

- 규칙(공개 문서 단건 읽기·목록/쓰기/비공개·교사/권한 요청 경로 차단), 방 생성, 투표 idempotent·동시 제출, 호스트 토큰 검증, 마감·공개·다음 사건·종료, 만료 차단을 검사합니다.
- 교사 인증: 비로그인·미등록 계정의 방 생성/호스트 조작 거부, 등록 교사·관리자 허용, Google(에뮬레이터) 계정의 사용 권한 요청 생성·재요청·승인·거절·권한 삭제 후 차단, 관리자만 교사 목록·요청 읽기/쓰기 규칙을 검사합니다. 호스트 전용 참여 인원 카운터(`publicCounts`) 분리·만료 차단도 검사합니다(179개 검증).
- 사건 카드만 따로 검사하려면 `npm run validate:cases`를 실행합니다.
- 배포 환경에 따라 `BASE_PATH=/저장소이름/`을 주면 하위 경로에서도 자산·PWA 범위가 맞춰집니다.

## 교사 Google 로그인·관리자 페이지

- 운영 Firebase 프로젝트: `classroom-court-wbmaker2` (`asia-northeast3`, Blaze 요금제, Google 로그인, App Check reCAPTCHA Enterprise, Firestore, Cloud Functions v2). 설계·구현 기록은 [`docs/plans/classroom-court-teacher-access-plan.md`](docs/plans/classroom-court-teacher-access-plan.md)에 있습니다.
- **역할**
  - 관리자: Google 로그인 이메일의 SHA-256 값이 규칙에 적힌 값과 같고 이메일이 인증된 계정. 모든 교사 기능 + `#/admin`.
  - 교사: `teachers/{이메일}` 문서가 있는 이메일 인증 Google 계정. 홈·사건 카드·QR 방 기능.
  - 미등록 Google 사용자: 로그인은 되지만 사용 권한 요청 화면만 볼 수 있음. 승인 전에는 홈·사건·QR 방 기능을 볼 수 없음.
  - 학생: Google 로그인 없이 `#/join?room=코드` 참여 화면만 사용.
- **사용 권한 요청**: 미등록 계정으로 로그인하면 “관리자에게 사용 권한을 요청하겠습니까?” 알림이 뜹니다. `요청`을 누르면 요청이 `accessRequests`에 접수되고, `<관리자 이메일>` 앞으로 “교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.” 문구와 요청 계정 정보가 담긴 메일 작성 창이 새 탭(Gmail)으로 열립니다. 요청 화면에는 `Gmail로 열기`, `메일 앱 열기`(mailto), `승인 확인` 버튼이 함께 있어 메일 앱이 없거나 팝업이 막혀도 다시 시도할 수 있습니다. 작성된 메일은 교사가 전송 버튼을 눌러 보내며, 관리자 페이지의 요청 목록에서도 승인·거절할 수 있습니다.
- **관리자 페이지(`#/admin`)**: 실시간 권한 요청 목록(승인·거절), 등록된 교사 목록, 이메일 직접 등록, 교사 권한 삭제. 관리자 계정만 접근할 수 있고, 등록·삭제·승인·거절은 Firestore 보안 규칙으로 서버에서도 강제됩니다.
- **서버 보호**: `court_createRoom`·`court_close`·`court_reveal`·`court_startCase`·`court_endRoom`은 교사·관리자만 호출할 수 있고, 학생 투표 제출(`court_submitVote`)만 로그인 없이 허용합니다. `court_requestAccess`는 로그인한 Google 사용자만 요청할 수 있습니다.
- **알림 메일 자동 발송에 대해**: 현재 별도 메일 발송 서비스의 자격 증명이 없어 `요청` 버튼은 요청 접수 + Gmail 작성 창 열기 + mailto 링크로 동작합니다. 실제 자동 발송이 필요하면 SMTP/Resend 등 발송 계정과 키를 Functions에 연결해 같은 문구를 보내도록 확장하면 됩니다.

## QR 실시간 투표(Phase 2) — Firebase

백엔드는 **Cloud Firestore + Cloud Functions v2 + App Check + Cloud Scheduler**를 사용합니다. 자세한 설계는 [`docs/plans/classroom-court-firebase-backend-plan.md`](docs/plans/classroom-court-firebase-backend-plan.md)에 있습니다.

- 클라이언트는 비공개 `rooms`·`votes`에 접근하지 못하고, 공개 상태 문서 `publicRooms/{code}`(단계·결과)와 호스트 전용 `publicCounts/{code}`(참여 인원)만 실시간 구독합니다. 학생 화면은 `publicRooms`만 구독해 투표 중 추가 읽기가 없습니다.
- 방 상태는 `open → closed → revealed → ended`이며, 공개 전에는 선택별 집계가 문서에도 화면에도 없습니다. `joined`는 단계 전환 때 `publicRooms`에, 투표 중에는 호스트 전용 `publicCounts`에만 기록합니다.
- 교사 토큰은 `sessionStorage` 또는 선택적 “이 기기에 방 관리 권한 저장(24시간)” 시 `localStorage`에만 둡니다. 서버에는 salt+SHA-256 해시만 저장합니다.
- 학생 익명 기록은 방 코드별로 24시간만 `localStorage`에 두어 탭을 닫았다 열어도 같은 기기로 다시 투표하지 못하게 합니다. 선택지 값은 저장하지 않습니다.
- 24시간이 지나면 공개 문서 접근과 모든 Callable이 즉시 차단되고, 예약 함수가 6시간마다 만료 문서와 표를 정리합니다.
- 운영 프로젝트의 App Check는 웹 앱에 reCAPTCHA Enterprise 사이트 키가 등록되어 있고, Functions는 Callable에서 App Check를 강제합니다. Firestore도 App Check를 강제(`ENFORCED`)합니다. 토큰 TTL은 24시간(86400초)이며, 로컬 에뮬레이터에서는 App Check를 초기화하지 않습니다.
- **비용 최적화**: 투표마다 학생 전체 리스너를 깨우던 구조를 호스트 전용 카운터로 분리해 투표 구간 읽기를 크게 줄였습니다. TTL 유료 삭제는 쓰지 않고 무료 범위의 배치 삭제로 정리하며, 정리 함수는 6시간마다 실행됩니다. Functions는 `maxInstances` 5·scale-to-zero를 유지합니다. 자세한 분석은 [`docs/plans/classroom-court-cost-optimization-plan.md`](docs/plans/classroom-court-cost-optimization-plan.md)에 있습니다.

### 실제 Firebase 프로젝트에 연결하기

1. Firebase 프로젝트(Blaze 요금제)를 만들고 Firestore를 `asia-northeast3`에 생성합니다. (현재 `.firebaserc` 기본 프로젝트는 `classroom-court-wbmaker2`입니다.)
2. 웹 앱을 등록하고 `.env.local`에 공개 설정을 채웁니다(예시는 `.env.example`). App Check reCAPTCHA Enterprise 사이트 키도 함께 넣습니다.
3. Firebase 콘솔의 Authentication에서 Google 로그인을 켭니다. 지원 이메일이 저장소에 남지 않도록 `firebase.json`에는 로그인 설정을 두지 않습니다. 관리자를 바꾸려면 `firestore.rules`, `functions/src/core.ts`, `src/domain/access.ts`의 SHA-256 값을 함께 바꾸고, 승인 요청 메일을 받을 주소는 `functions/.env`의 `ADMIN_CONTACT_EMAIL`에 적습니다.
4. `npm --prefix functions install && npm --prefix functions run build` 후 `firebase deploy --only functions,firestore:rules,firestore:indexes`로 배포합니다. 처음 Functions 배포 뒤 `firebase functions:artifacts:setpolicy --location asia-northeast3 --days 7 --force`로 컨테이너 이미지 정리 정책을 설정합니다.
5. `npm run build`로 정적 앱을 빌드해 배포합니다. GitHub Actions 배포 빌드는 저장소 변수(공개 Firebase 웹 설정·App Check 사이트 키·`VITE_ENABLE_QR=true`)를 환경 변수로 받아 Firebase 로그인·QR이 켜진 빌드를 만듭니다. 값이 없으면 로그인·QR이 꺼진 기본 빌드가 됩니다.

- App Check는 Callable에 자동 적용되고, Functions 에뮬레이터에서만 해제됩니다. Firestore App Check는 먼저 모니터링 모드로 확인한 뒤 시행 모드로 전환하세요. 운영 프로젝트(`classroom-court-wbmaker2`)는 `firestore.googleapis.com` 서비스가 `ENFORCED`로 설정되어 있습니다.
- Functions·Scheduler는 Blaze 요금제가 필요합니다. `maxInstances` 제한이 코드에 들어 있고, 운영 프로젝트에는 이 프로젝트만 집계하는 월 10,000원 Cloud Billing 예산 알림(실제 지출 50%·90%·100%, 예상 지출 100%)이 설정되어 있습니다.
- 24시간 만료 정리(`cleanupExpiredRooms`)는 6시간마다(`0 */6 * * *`) 실행되며, `pg_cron` 같은 별도 DB 확장은 필요 없습니다. TTL 삭제는 무료 삭제 할당량이 없어 사용하지 않습니다.
- Google 로그인 승인 도메인에는 `wbmaker2.github.io`, `localhost`, Firebase 기본 도메인이 포함되어 있습니다. 다른 도메인에서 운영하려면 Firebase Auth 승인 도메인에 추가하세요.

## 구조

```
src/
├── app/        # 라우터(관리자 경로 포함), 상태, 저장소, 발표 모드, 대화상자, DOM 헬퍼
├── auth/       # 교사 로그인 서비스(동적 청크), 타입, 기본 빌드용 로더
├── domain/     # 집계·사건 카드·릴레이·타이머·진행 템플릿·교사 권한·문구 (순수 함수)
├── data/       # 36개 사건 카드, 카탈로그, 교과 메타, 수업 코스, 말틀, 업데이트 내역
├── ui/         # 홈, 사건 카드, 모드별 화면, 결과, 논거, 타이머, 활동지, 방·참여, 로그인·권한·관리자 화면
├── realtime/   # Firebase 공통 초기화·App Check, Firebase 어댑터(공개 상태·호스트 카운터 분리), QR, 재시도, 익명 기기·교사 세션 저장, 방 오류 매핑
└── styles/     # Swiss editorial 스타일, 인쇄용 활동지 스타일, 로그인·관리자 스타일
functions/      # Firebase Functions v2 (Callable 7 + 예약 정리 1), 순수 로직·테스트
firestore.rules # Firestore 보안 규칙 (publicRooms 단건 읽기, 교사/요청 경로, 관리자 규칙)
firebase.json   # Functions·Firestore·Auth(Google 로그인)·에뮬레이터 설정
scripts/        # 사건 카드 검증, 초기 전송량 검사, 에뮬레이터 통합 테스트
tests/          # Vitest 단위 테스트, Playwright E2E
```

## 콘텐츠와 안전 원칙

- 모든 사건은 가상의 인물·상황입니다. 실제 학급 학생 이름, 학교명, 지역, 실제 사건을 쓰지 않습니다.
- 자동 검증(`validateCasePack`)이 36개 카드의 길이·문장 수·논거 수·선택지 라벨·PII/학교명 패턴·정답 암시 표현·유해 표현을 검사합니다. 문맥 판단은 교사 검토가 필요합니다.
- 정답·점수·랭킹·보상은 없습니다. 보류는 회색과 점 무늬, A는 파랑과 단색, B는 주황과 대각선 무늬로 구분해 색만으로 구별하지 않습니다.
- 외부 폰트·CDN·분석 도구·외부 QR 서비스를 쓰지 않습니다. Google 로그인과 App Check(reCAPTCHA Enterprise), Firebase 백엔드만 운영 빌드에서 사용합니다.
- 교사용 Google 계정 정보는 로그인 확인과 관리자 명단(이메일·표시 이름)에만 쓰고, 학생의 Google 계정이나 개인정보는 수집하지 않습니다. 학생은 익명으로 참여합니다.
- 교사 검토: 36개 카드의 `검토 상태`는 모두 `교사 검토 전`입니다. 자동 검증을 통과했더라도 수업에 쓰기 전에 교사가 문맥·연령 적합성을 확인해 주세요.

## 라이선스

- 코드·소프트웨어: [MIT License](LICENSE)
- 사건 카드·문서 콘텐츠: [CC BY-NC-SA 4.0](LICENSE-CONTENT) (출처 표시, 비영리, 동일 조건 변경 허용)

## 의견 보내기

- [GitHub 이슈로 의견 보내기](https://github.com/WBmaker2/classroom-court/issues/new/choose)
- 학생 이름, 학교명, 실제 사례 등 개인정보는 이슈에 적지 마세요. 개선 의견·오류 제보·수업 활용 사례만 남겨 주세요.
