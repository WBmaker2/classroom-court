# 교실 재판소 (Classroom Court)

생활 속 딜레마 사건을 읽고 30초 동안 판정한 뒤, 학급 분포와 양쪽 논거를 보며 5분 토론을 시작하는 교실 토론 웹 앱입니다.

- 설계 문서: [`docs/design/classroom-court.md`](docs/design/classroom-court.md)
- 구현 계획: [`docs/plans/classroom-court-implementation-plan.md`](docs/plans/classroom-court-implementation-plan.md)
- Firebase 백엔드 전환 계획: [`docs/plans/classroom-court-firebase-backend-plan.md`](docs/plans/classroom-court-firebase-backend-plan.md)
- 업데이트 내역: [`docs/UPDATELOG.md`](docs/UPDATELOG.md) (앱 홈의 **업데이트 내역** 버튼에서도 볼 수 있습니다.)
- 배포 주소: <https://wbmaker2.github.io/classroom-court/> (GitHub Pages에는 QR 기능이 꺼진 Phase 1 빌드가 배포됩니다.)

## 지금 할 수 있는 것

- **홈**: 오늘의 사건, 카테고리 필터, 24개 사건 목록, 봤음 표시, 오늘 토론한 사건 수, 랜덤 사건
- **사건 카드**: 상황·질문·선택지, 선택적 생각 타이머, 교사용 메모, 이전/다음 사건
- **손들기 모드**: 학급 인원 설정, A/B/보류 `+1`·`−1`, 키보드 `1/2/3` 집계, 결과 공개
- **릴레이 모드**: 2~30명 인원 설정, 한 사람씩 익명 투표, 넘김 화면에 이전 선택 비노출, `그만 받기`
- **혼자 모드**: 바로 판정하고 내 선택 배지 + 양쪽 논거·토론 질문 보기 (가짜 학급 비율 없음)
- **결과와 토론**: 참여 3명 이상 퍼센트(최대잔여법, 합 100), 동률·만장일치·보류 다수 안내, 결과 숨기기/다시 보기, 양쪽 논거 접기/펼치기, 토론 질문, 토론 타이머
- **설정·접근성**: 글자 크기 3단계, 타이머 길이, 모션 줄이기, 데이터 초기화, 키보드 단축키, 스크린리더 라이브 안내
- **오프라인(PWA)**: 첫 방문 뒤 인터넷 없이 기본 토론 전체 동작
- **QR 실시간 투표(선택, Phase 2)**: 백엔드는 Firebase로 전환할 계획입니다. 현재 저장소에는 초기 검토용 Supabase 프로토타입 코드가 있으며, 기본 빌드·배포에서는 QR 기능이 통째로 빠지고 `localStorage` 외 네트워크 요청이 0건입니다.

## 실행

```bash
npm install
npm run dev        # 개발 서버 (http://127.0.0.1:5173)
npm run build      # 타입 검사 + 사건 카드 검증 + 프로덕션 빌드
npm run preview    # 빌드 결과 미리보기
npm run check      # 카드 검증 + 타입 검사 + 단위 테스트 + 빌드 + 번들 예산
```

### 테스트

```bash
npm test                       # Vitest 단위 테스트 (집계·사건 카드·릴레이·타이머·저장·실시간 유틸)
npx playwright install chromium
npm run test:e2e               # Playwright E2E (프로덕션 빌드 + preview 서버 대상)
```

- 사건 카드만 따로 검사하려면 `npm run validate:cases`를 실행합니다.
- 배포 환경에 따라 `BASE_PATH=/저장소이름/`을 주면 하위 경로에서도 자산·PWA 범위가 맞춰집니다.

## QR 실시간 투표(Phase 2) — Firebase 전환 계획

기본 빌드와 GitHub Pages 배포에서는 QR 기능이 꺼져 있습니다. Phase 2 백엔드는 **Firebase**(Cloud Firestore, Cloud Functions v2 Callable, App Check, Cloud Scheduler)로 전환하는 계획을 [`docs/plans/classroom-court-firebase-backend-plan.md`](docs/plans/classroom-court-firebase-backend-plan.md)에 정리했습니다.

- 계획 요약: 방·표는 비공개 Firestore 문서와 Callable Functions 트랜잭션으로만 다루고, 공개 상태 문서(`publicRooms/{code}`) 하나만 클라이언트가 실시간 구독합니다. 결과 공개 전에는 선택별 집계가 문서에 존재하지 않습니다.
- 방 상태는 `open → closed → revealed → ended` 4단계이며, 24시간 만료와 `ended` 방의 표 정리까지 포함합니다.
- **현재 저장소의 Supabase 코드는 초기 프로토타입입니다.** `src/realtime/supabase-room.ts`와 `supabase/migrations/0001_court_rooms.sql`이 여기에 해당하며, 기본 빌드에서는 사용되지 않습니다. Firebase 구현이 검증되면 교체하고 Supabase 의존성·마이그레이션·문서를 제거합니다.
- 프로토타입을 로컬에서 시험할 때만 `.env.example`의 Supabase 항목을 참고합니다. GitHub Pages 배포에는 사용하지 않습니다.

## 구조

```
src/
├── app/        # 라우터, 상태, 저장소, 대화상자, DOM 헬퍼
├── domain/     # 집계·사건 카드 검증/선택·릴레이·타이머·문구 (순수 함수)
├── data/       # 24개 사건 카드(cases.json), 카탈로그, 업데이트 내역
├── ui/         # 홈, 사건 카드, 모드별 화면, 결과/논거, 교사 방, 학생 참여, 타이머 UI
├── realtime/   # Phase 2 어댑터, QR, 재시도, 세션 저장, 방 오류 매핑
└── styles/     # Swiss editorial 풍 디자인 토큰과 화면 스타일
supabase/       # (레거시 프로토타입) Supabase 마이그레이션 SQL
functions/      # (Firebase 전환 시 추가 예정)
firestore.rules # (Firebase 전환 시 추가 예정)
scripts/        # 사건 카드 검증, 초기 전송량 검사
tests/          # Vitest 단위 테스트, Playwright E2E
```

## 콘텐츠와 안전 원칙

- 모든 사건은 가상의 인물·상황입니다. 실제 학급 학생 이름, 학교명, 지역, 실제 사건을 쓰지 않습니다.
- 자동 검증(`validateCasePack`)이 24개 카드의 길이·문장 수·논거 수·선택지 라벨·PII/학교명 패턴·정답 암시 표현·유해 표현을 검사합니다. 문맥 판단은 교사 검토가 필요합니다.
- 정답·점수·랭킹·보상은 없습니다. 보류는 회색과 점 무늬, A는 파랑과 단색, B는 주황과 대각선 무늬로 구분해 색만으로 구별하지 않습니다.
- 외부 폰트·CDN·분석 도구·외부 QR 서비스를 쓰지 않습니다.
