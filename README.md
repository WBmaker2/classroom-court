# 교실 재판소 (Classroom Court)

생활 속 딜레마 사건을 읽고 30초 동안 판정한 뒤, 학급 분포와 양쪽 논거를 보며 5분 토론을 시작하는 교실 토론 웹 앱입니다.

- 설계 문서: [`docs/design/classroom-court.md`](docs/design/classroom-court.md)
- 구현 계획(1차): [`docs/plans/classroom-court-implementation-plan.md`](docs/plans/classroom-court-implementation-plan.md)
- 2차 개선 구현 계획: [`docs/plans/classroom-court-improvements-plan.md`](docs/plans/classroom-court-improvements-plan.md)
- Firebase 백엔드 전환 계획: [`docs/plans/classroom-court-firebase-backend-plan.md`](docs/plans/classroom-court-firebase-backend-plan.md)
- 업데이트 내역: [`docs/UPDATELOG.md`](docs/UPDATELOG.md) (앱 홈의 **업데이트 내역** 버튼에서도 볼 수 있습니다.)
- 배포 주소: <https://wbmaker2.github.io/classroom-court/> (GitHub Pages에는 QR 기능이 꺼진 기본 빌드가 배포됩니다.)
- 의견 보내기: <https://github.com/WBmaker2/classroom-court/issues/new/choose> (학생 이름·개인정보는 적지 마세요.)

## 지금 할 수 있는 것

- **홈**: 오늘의 사건, 카테고리 필터, 36개 사건 목록, 봤음 표시, 오늘 토론한 사건 수, 랜덤 사건, 주제별 수업 코스 6개, 내 수업 순서(플레이리스트) 편집
- **사건 카드**: 상황·질문·선택지, 교과·주제·수업 목표 메타, 선택적 생각 타이머, 교사용 메모, 이전/다음 사건, 읽어주기(TTS)
- **손들기 모드**: 학급 인원 설정, A/B/보류 `+1`·`−1`, 키보드 `1/2/3` 집계, 결과 공개
- **릴레이 모드**: 2~30명 인원 설정, 한 사람씩 익명 투표, 넘김 화면에 이전 선택 비노출, `그만 받기`
- **혼자 모드**: 바로 판정하고 내 선택 배지 + 양쪽 논거·토론 질문 보기 (가짜 학급 비율 없음)
- **결과와 토론**: 참여 3명 이상 퍼센트(최대잔여법, 합 100), 동률·만장일치·보류 다수 안내, 결과 숨기기/다시 보기, 양쪽 논거 접기/펼치기, 토론 질문, 토론 타이머
- **깊이 있는 토론 도구**: 논거 읽고 다시 투표·1·2차 분포 비교(손들기·릴레이·혼자), 토론 진행 템플릿 타이머(기본·모둠 배심·찬반 입론), 토론 말틀, 생각 정리 질문, A4 활동지 인쇄
- **교실 안전·발표**: 발표 모드(`P`, `Esc` 종료), 미공개 표가 있을 때 새로고침·탭 닫기 경고, 설정·기록 초기화
- **접근성**: 글자 크기 3단계, 모션 줄이기, 48px 이상 조작 영역, 색+무늬+라벨 구분, 스크린리더 라이브 안내, 키보드 단축키
- **오프라인(PWA)**: 첫 방문 뒤 인터넷 없이 기본 토론 전체 동작
- **QR 실시간 투표(선택, Phase 2)**: Firebase를 연결해 빌드하면 교사 방 만들기·QR·학생 익명 참여·실시간 공개·같은 방 다음 사건·방 종료·손들기 폴백을 사용할 수 있습니다. Firebase 설정이 없는 기본 빌드에서는 QR 관련 화면과 네트워크 연결이 꺼지고(`connect-src 'none'`), Firebase 코드는 번들·서비스 워커 선캐시에서 빠집니다.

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
npm test                         # Vitest 단위 테스트
npm run typecheck:functions      # Firebase Functions 타입 검사
npm run test:functions           # Firebase Functions 순수 로직 테스트
npx playwright install chromium
npm run test:e2e                 # Playwright E2E (프로덕션 빌드 + preview 서버)
```

### Firebase 에뮬레이터 통합 테스트

```bash
# Java 21이 필요합니다. Homebrew 환경 예시:
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH
npm --prefix functions run build
firebase emulators:exec --only firestore,functions --project demo-classroom-court "node scripts/test-firebase-emulator.mjs"
```

- 규칙(공개 문서 단건 읽기·목록/쓰기/비공개 차단), 방 생성, 투표 idempotent·동시 제출, 호스트 토큰 검증, 마감·공개·다음 사건·종료, 만료 차단을 검사합니다.
- 사건 카드만 따로 검사하려면 `npm run validate:cases`를 실행합니다.
- 배포 환경에 따라 `BASE_PATH=/저장소이름/`을 주면 하위 경로에서도 자산·PWA 범위가 맞춰집니다.

## QR 실시간 투표(Phase 2) — Firebase

백엔드는 **Cloud Firestore + Cloud Functions v2 + App Check + Cloud Scheduler**를 사용합니다. 자세한 설계는 [`docs/plans/classroom-court-firebase-backend-plan.md`](docs/plans/classroom-court-firebase-backend-plan.md)에 있습니다.

- 클라이언트는 비공개 `rooms`·`votes`에 접근하지 못하고, 공개 상태 문서 `publicRooms/{code}`만 실시간 구독합니다.
- 방 상태는 `open → closed → revealed → ended`이며, 공개 전에는 선택별 집계가 문서에도 화면에도 없습니다.
- 교사 토큰은 `sessionStorage` 또는 선택적 “이 기기에 방 관리 권한 저장(24시간)” 시 `localStorage`에만 둡니다. 서버에는 salt+SHA-256 해시만 저장합니다.
- 학생 익명 기록은 방 코드별로 24시간만 `localStorage`에 두어 탭을 닫았다 열어도 같은 기기로 다시 투표하지 못하게 합니다. 선택지 값은 저장하지 않습니다.
- 24시간이 지나면 공개 문서 접근과 모든 Callable이 차단되고, 예약 함수가 문서·표를 정리합니다.

### 실제 Firebase 프로젝트에 연결하기

1. Firebase 프로젝트(Blaze 요금제)를 만들고 Firestore를 `asia-northeast3`에 생성합니다.
2. 웹 앱을 등록하고 `.env.local`에 공개 설정을 채웁니다(예시는 `.env.example`). App Check reCAPTCHA Enterprise 사이트 키도 함께 넣습니다.
3. `.firebaserc`의 기본 프로젝트(`demo-classroom-court`)를 실제 프로젝트로 바꾸거나 `firebase use <project-id>`를 실행합니다.
4. `npm --prefix functions install && npm --prefix functions run build` 후 `firebase deploy --only functions,firestore:rules,firestore:indexes`로 배포합니다.
5. `npm run build`로 정적 앱을 빌드해 배포합니다. Firebase 설정이 없으면 QR 기능이 꺼진 기본 빌드가 됩니다.

- App Check는 Callable에 자동 적용되고, Functions 에뮬레이터에서만 해제됩니다. Firestore App Check는 먼저 모니터링 모드로 확인한 뒤 시행 모드로 전환하세요.
- Functions·Scheduler는 Blaze 요금제가 필요합니다. 예산 알림과 `maxInstances` 제한이 코드에 들어 있습니다.
- 24시간 만료 정리(`cleanupExpiredRooms`)는 매시간 실행되며, `pg_cron` 같은 별도 DB 확장은 필요 없습니다.

## 구조

```
src/
├── app/        # 라우터, 상태, 저장소, 발표 모드, 대화상자, DOM 헬퍼
├── domain/     # 집계·사건 카드·릴레이·타이머·진행 템플릿·문구 (순수 함수)
├── data/       # 36개 사건 카드, 카탈로그, 교과 메타, 수업 코스, 말틀, 업데이트 내역
├── ui/         # 홈, 사건 카드, 모드별 화면, 결과, 논거, 타이머, 활동지, 방·참여 화면
├── realtime/   # Firebase 어댑터, QR, 재시도, 익명 기기·교사 세션 저장, 방 오류 매핑
└── styles/     # Swiss editorial 스타일, 인쇄용 활동지 스타일
functions/      # Firebase Functions v2 (Callable 6 + 예약 정리 1), 순수 로직·테스트
firestore.rules # Firestore 보안 규칙 (publicRooms 단건 읽기 외 전면 금지)
firebase.json   # Functions·Firestore·에뮬레이터 설정
scripts/        # 사건 카드 검증, 초기 전송량 검사, 에뮬레이터 통합 테스트
tests/          # Vitest 단위 테스트, Playwright E2E
```

## 콘텐츠와 안전 원칙

- 모든 사건은 가상의 인물·상황입니다. 실제 학급 학생 이름, 학교명, 지역, 실제 사건을 쓰지 않습니다.
- 자동 검증(`validateCasePack`)이 36개 카드의 길이·문장 수·논거 수·선택지 라벨·PII/학교명 패턴·정답 암시 표현·유해 표현을 검사합니다. 문맥 판단은 교사 검토가 필요합니다.
- 정답·점수·랭킹·보상은 없습니다. 보류는 회색과 점 무늬, A는 파랑과 단색, B는 주황과 대각선 무늬로 구분해 색만으로 구별하지 않습니다.
- 외부 폰트·CDN·분석 도구·외부 QR 서비스를 쓰지 않습니다.
- 교사 검토: 36개 카드의 `검토 상태`는 모두 `교사 검토 전`입니다. 자동 검증을 통과했더라도 수업에 쓰기 전에 교사가 문맥·연령 적합성을 확인해 주세요.

## 라이선스

- 코드·소프트웨어: [MIT License](LICENSE)
- 사건 카드·문서 콘텐츠: [CC BY-NC-SA 4.0](LICENSE-CONTENT) (출처 표시, 비영리, 동일 조건 변경 허용)

## 의견 보내기

- [GitHub 이슈로 의견 보내기](https://github.com/WBmaker2/classroom-court/issues/new/choose)
- 학생 이름, 학교명, 실제 사례 등 개인정보는 이슈에 적지 마세요. 개선 의견·오류 제보·수업 활용 사례만 남겨 주세요.
