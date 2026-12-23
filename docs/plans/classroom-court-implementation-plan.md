# 교실 재판소 구현 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 (실행 계획) |
| 작성일 | 2026-12-23 |
| 기준 문서 | `docs/design/classroom-court.md` v0.1 |
| 대상 범위 | Phase 1 정적 앱, Phase 2 선택적 QR 실시간 투표, Phase 3 품질·배포 |
| 예상 공수 | 4일 (Phase 1 2일 + Phase 2 1.5일 + Phase 3 0.5일) |
| 현재 상태 | Phase 1 앱 구현·GitHub Pages 배포. Phase 2 백엔드는 Firebase 전환 계획으로 대체 |

> **2026-12-23 방향 변경:** Phase 2(QR 실시간 투표) 백엔드는 Firebase로 전환한다. 새 실행 계획은 [`docs/plans/classroom-court-firebase-backend-plan.md`](classroom-court-firebase-backend-plan.md)이며, 이 문서의 §6과 `src/realtime/supabase-room.ts`·`supabase/` 구현은 초기 Supabase 프로토타입으로 대체한다. Phase 1과 Phase 3의 품질·배포 원칙은 그대로 유효하다.
>
> **2026-12-24 갱신:** Firebase 백엔드 전환과 2차 개선(36개 카드, 수업 코스·순서, 2차 투표, 진행 템플릿, 말틀, 활동지, 발표 모드, 읽어주기 등)을 구현하고 Supabase 프로토타입을 제거했다. 실제 구현 기준은 [`docs/plans/classroom-court-improvements-plan.md`](classroom-court-improvements-plan.md)와 [`docs/plans/classroom-court-firebase-backend-plan.md`](classroom-court-firebase-backend-plan.md)다.

---

## 1. 개요

### 1.1 이 문서의 목적

설계 문서 `docs/design/classroom-court.md`를 실제로 만들 수 있는 작업 단위, 순서, 파일, 테스트, 완료 기준으로 바꾼다.

- 구현자는 이 문서만 보고 Phase 1부터 착수할 수 있어야 한다.
- 각 작업은 산출물과 확인 방법이 있어야 한다.
- Phase 2는 Phase 1을 방해하지 않는 **선택 기능**으로 분리한다.
- 설계 문서에 빠져 있거나 서로 어긋나는 부분은 §2.3에서 구현 기본값을 정하고, §10에 설계 문서에 반영할 항목을 따로 모은다.

### 1.2 전제와 제약

- Phase 1은 서버·계정·외부 요청 없이 동작하는 정적 웹 앱이다.
- Phase 2를 연결하지 않은 빌드에서는 QR 관련 버튼과 코드가 초기 화면에 나타나지 않는다.
- 학생 실명, 자유 텍스트, 개인별 투표 선택, 위치, 이메일을 수집하지 않는다.
- 외부 폰트, CDN, 분석 도구, 외부 QR 생성 서비스를 쓰지 않는다.
- 디자인은 가벼운 단일 테마(밝은 배경)로 시작한다. 다크 모드는 이번 범위에 넣지 않는다.
- Phase 1의 `localStorage`에는 `classroom-court:v1:settings`, `classroom-court:v1:progress` 두 키만 쓴다.

### 1.3 릴리스 게이트

| 구분 | 통과해야 다음 단계로 간다 |
| --- | --- |
| Phase 1 | 단위 테스트·E2E 통과, 오프라인 새로고침 후 전체 흐름 동작, 외부 네트워크 요청 0건, 초기 전송량 gzip 200KB 이하, `localStorage` 키 2개만 사용, 키보드만으로 전체 흐름 완료 |
| Phase 2 | 마이그레이션 적용, RLS·RPC 권한 음성 테스트 통과, 다중 기기에서 생성→참여→공개→다음 사건 확인, 공개 전 선택별 집계 비노출, 실패 시 손들기 폴백 확인 |
| Phase 3 | 접근성 자동 점검 심각·치명 위반 0건, Lighthouse 접근성 90 이상, 교사 콘텐츠 QA 서명, 1080p 프로젝터 가독성 확인, 배포 URL에서 PWA·오프라인·딥링크 확인 |

---

## 2. 구현 전략

### 2.1 작업 패키지

| 작업 패키지 | 내용 | 주요 산출물 | 예상 | 완료 기준 |
| --- | --- | --- | --- | --- |
| P0 기반 | 저장소 초기화, Vite/TS/테스트 도구, 기본 토큰·레이아웃, 스크립트 | `package.json`, 설정 파일, CSS 토큰, 빈 셸 | 0.25일 | `dev`·`typecheck`·`test`·`build` 실행 |
| P1-A 도메인·콘텐츠 | 순수 도메인 로직, 24개 사건 카드, 검증 스크립트, 단위 테스트 | `src/domain/*`, `src/data/cases.json`, `scripts/validate-cases.mjs` | 0.5일 | 도메인 단위 테스트와 `validate:cases` 통과 |
| P1-B 화면·상태 | 홈, 카드, 3개 투표 모드, 결과, 논거, 토론 질문, 설정, 도움말, 단축키 | `src/ui/*`, `src/app/*` | 0.75일 | 손들기·릴레이·혼자 모드 수동 흐름 완료 |
| P1-C 마감 | PWA, CSP, 오프라인, E2E, 접근성 1차 점검, 번들 예산 | 서비스 워커, E2E, 번들 검사 스크립트 | 0.5일 | Phase 1 릴리스 게이트 통과 |
| P2-A 서버 | Supabase 스키마·RPC·권한·정리, 서버 검증 | `supabase/migrations/0001_court_rooms.sql`, 검증 SQL | 0.5일 | RLS·RPC 음성 테스트 통과 |
| P2-B 클라이언트 | 어댑터, QR, 교사 방 화면, 학생 참여 화면, 실시간·폴링, 폴백 | `src/realtime/*`, `room-panel.ts`, `join.ts` | 0.75일 | 모의 어댑터 E2E와 실제 다중 기기 흐름 통과 |
| P2-C 검증 | 다중 기기 점검, 권한 재점검, 오류 문구·폴백 다듬기 | 점검 기록, 수정분 | 0.25일 | Phase 2 릴리스 게이트 통과 |
| P3 품질·배포 | 접근성·가독성·성능·콘텐츠 QA, GitHub Pages 배포 | 배포 워크플로, QA 기록 | 0.5일 | Phase 3 릴리스 게이트 통과 |

### 2.2 의존 관계와 진행 순서

```
P0 → P1-A → P1-B → P1-C → (Phase 1 배포 가능)
                  ↘ P2-A → P2-B → P2-C → P3 → (최종 배포)
콘텐츠 작성·교사 QA는 P1-A의 검증 규칙이 정해진 뒤 P1-B와 병행
```

- **선행 관계**: P0가 끝나야 P1-A를 시작한다. P1-A의 타입·도메인 함수가 있어야 P1-B 화면을 붙일 수 있다.
- **병행 가능**: 24개 카드 작성과 교사 QA는 P1-B 화면 작업과 병행한다. P2-A 서버 작업은 P1-C와 병행할 수 있다.
- **단계 배포**: 일정이 밀리면 Phase 1과 P3를 먼저 끝내 배포하고, Phase 2는 별도 릴리스로 미룬다. QR 버튼은 빌드 플래그로 숨긴다.
- **선행 작업이 막히면**: Supabase 프로젝트·Docker 등 Phase 2 환경이 준비되지 않았으면 모의 어댑터로 P2-B UI를 먼저 만들고, P2-A는 환경이 준비된 뒤 실제 RPC로 검증한다. 단, Phase 2 완료로 보지 않는다.

### 2.3 설계 문서에서 확정한 구현 기본값

설계 문서가 열어 둔 부분은 아래처럼 정한다. 구현 중 바꾸면 이 표와 관련 테스트를 함께 고친다.

| 항목 | 확정값 | 이유·영향 |
| --- | --- | --- |
| 오늘의 사건 해시 | 날짜 문자열을 FNV-1a 32비트로 해시한 뒤 `cases.length`로 나눈 나머지 | 같은 날짜는 어느 기기에서나 같은 사건. 구현·테스트가 결정적이다 |
| 생각 타이머 적용 시점 | 손들기·혼자는 카드가 열릴 때 1회, 릴레이는 각 사람이 `준비됐어요`를 누른 뒤 그 사람 차례마다, QR 학생 화면은 적용하지 않음 | 릴레이에서도 한 사람씩 생각할 시간을 주고, 학생 기기 참여는 한 번에 끝내기 위해서다 |
| 결과 공개 가능 조건 | 손들기: 합계 1표 이상. 릴레이: 1표 이상이면서 전원 완료 또는 `그만 받기`. 혼자: 투표 즉시. QR: 1표 이상, `투표 마감` 전이어도 확인 후 공개 가능 | 0표 결과는 화면에 내보내지 않는다. `tally`의 `empty`는 방어용으로 남긴다 |
| `R` 키 | 공개 가능한 투표 중에는 결과 공개, 결과 화면에서는 결과 숨기기/다시 보기 전환 | 버튼과 같은 동작만 한다. 입력 중이거나 대화상자가 열려 있으면 무시 |
| 결과 숨기기 | 그룹 결과(손들기·릴레이·QR)에서 분포·안내 문구·본인 선택 표시를 가린다. 양쪽 논거와 토론 질문은 그대로 둔다. 다시 보여도 토론 횟수는 늘지 않는다 | 교사가 분포를 잠시 가리고 논거로 대화를 이어 갈 수 있게 한다 |
| 혼자 모드 결과 | 분포 막대·퍼센트·동률/만장일치 안내를 만들지 않는다. `내 선택` 배지와 양쪽 논거·토론 질문만 보여준다 | 가짜 학급 비율을 만들지 않는다는 원칙 |
| 참여 2명 이하 그룹 결과 | 개수만 표시하고 퍼센트와 막대를 만들지 않는다 | 설계 §4.4·§7.4 |
| 안내 문구 우선순위 | `empty` → `tie` → `unanimous` → `many-abstain` → `split` 순서로 판정 | 설계의 `tally` 코드와 동일. 예: A=B>0이면 보류가 더 많아도 `tie` |
| 토론 질문 순서 | `discussionPrompts[0]`은 관점 전환·기준 질문, `[1]`은 조건·규칙 변경 질문으로 쓴다. 만장일치일 때 `[0]`에 `먼저 생각해 볼 질문` 배지를 붙여 강조한다 | 스키마를 바꾸지 않고 "반대 관점 질문을 먼저" 보여주기 위해서다 |
| 오늘 토론한 사건 수 | 결과가 처음 보인 순간 같은 페이지 세션에서 사건당 1회만 센다. 숨기기/다시 보기, 모드 전환은 세지 않는다. 새로고침 뒤 같은 사건을 다시 하면 1회 더 셀 수 있다 | 개인 투표 이력을 저장하지 않으면서 오늘 횟수를 단순하게 센다 |
| 본 사건 기록 | 사건 화면을 열 때 `seenIds`에 추가(최근 순, 최대 100개), `lastCaseId` 갱신. 목록에는 `봤음` 표시 | 설계 §6.2 |
| `doneByDate` 보관 | 날짜별 횟수는 최근 31일치만 남긴다 | 저장 용량을 묶고 오늘 횟수만 쓰면 되기 때문 |
| 기본 투표 모드 | 첫 진입은 `손들기`. 마지막에 고른 모드는 페이지 메모리에만 두고 다음 사건에도 유지한다 | 교사가 카드를 넘기며 같은 모드로 수업할 수 있게 한다. 새로고침하면 `손들기` |
| 미공개 표가 있을 때 이탈 | 모드 변경이나 `←/→` 이동 전에 확인 대화상자를 띄운다 | 실수로 집계를 잃지 않게 한다. 결과 화면에서는 묻지 않는다 |
| 손들기 학급 인원 | 세션 안에서만 정하는 1~40명, 기본 30명. 합계가 인원을 넘으면 `+1` 비활성화, 0표면 `−1` 비활성화 | 설계의 "학급 인원을 넘지 않도록"을 실제로 막기 위해서다 |
| 릴레이 인원 | 2~30명, 기본 6명. `그만 받기`는 1표 이상일 때 확인 후 가능. 퍼센트는 예정 인원이 아니라 실제 참여 인원 기준 | 설계 §3.1·§4.3 |
| QR 예상 인원 `M` | 방을 만들 때 2~30명, 기본 30명. `joined`는 상한으로 막지 않고 실제 제출 수 `N`을 `N / M`으로 보여준다 | 설계의 익명 01~30과 맞춘다. 30명을 넘으면 화면에 실제 수가 그대로 보인다 |
| QR 익명 번호 | `voterId` UUID 앞 8자리로 01~30을 정해 표시만 한다. 중복될 수 있고 서버 식별자와 무관 | 개인 연결 없이 바로 번호를 보여주기 위해서다. 교사 화면에는 명단을 두지 않는다 |
| 방 코드 문자 | 혼동 문자 `I`, `O`, `0`, `1`을 뺀 32문자(`A-HJ-NP-Z2-9`) 6자리 | 설계의 "혼동 문자 제외"를 정규식에도 반영 |
| QR 같은 방 다음 사건 | `case_id`와 `phase`만 새 사건·`open`으로 바꾼다. 이전 사건 표는 남겨 두어 같은 기기가 그 사건에 다시 투표하지 못하게 한다. 이미 표가 있는 사건은 같은 방에서 다시 시작할 수 없다 | "사건별 1회"와 24시간 만료 정리를 지키기 위해서다 |
| c10 카테고리 | `environment`(환경·공공)로 분류 | 소재가 길에서 주운 체육복이라 디지털·AI와 맞지 않는다 |

---

## 3. 기술 기준선

### 3.1 스택과 의존성

| 구분 | 선택 | 비고 |
| --- | --- | --- |
| 빌드 | Vite + TypeScript(`strict`) | DOM UI는 프레임워크 없이 Vanilla TS + CSS |
| 단위 테스트 | Vitest | 도메인은 순수 함수 위주, DOM 없이 실행 |
| E2E | Playwright | Chromium 기본, WebKit·Firefox는 핵심 흐름 스모크 |
| 접근성 자동 점검 | `@axe-core/playwright` | 홈·카드·결과·설정·참여 화면 |
| PWA | `vite-plugin-pwa` | 앱 셸 사전 캐시, `registerType: 'prompt'` |
| 스크립트 실행 | `tsx` | `validate-cases.mjs`가 TS 검증 함수를 재사용 |
| Phase 2 선택 | `@supabase/supabase-js`, `qrcode`(+타입) | QR을 열 때만 동적 import. 초기 번들에 넣지 않음 |

- 브라우저 목표: 최신 Chrome, Edge, Safari, Firefox, iOS/Android 태블릿. ES2022 기준으로 빌드하고 구형 브라우저 폴리필은 넣지 않는다.
- Phase 1 런타임 의존성은 0개다. 개발 의존성만 사용한다.
- `vite.config.ts`의 `base`는 `BASE_PATH` 환경 변수로 정한다(로컬 `/`, GitHub Pages `/저장소이름/`).

### 3.2 npm 스크립트

| 스크립트 | 실제 명령 | 언제 |
| --- | --- | --- |
| `dev` | `vite` (`predev`에서 `validate:cases`) | 개발 서버 |
| `validate:cases` | `tsx scripts/validate-cases.mjs` | 콘텐츠 검증 |
| `typecheck` | `tsc --noEmit` | 타입 검사 |
| `test` | `vitest run` | 단위 테스트 |
| `test:e2e` | `playwright test` | E2E |
| `build` | `tsc --noEmit && vite build` (`prebuild`에서 `validate:cases`) | 배포 빌드 |
| `preview` | `vite preview` | 빌드 결과 확인·E2E 웹 서버 |
| `check:bundle` | `node scripts/check-bundle.mjs` | 초기 전송량 gzip 200KB 확인 |
| `check` | `validate:cases` → `typecheck` → `test` → `build` → `check:bundle` | 커밋 전 필수 검사 |

- 위 표는 Phase 1이 끝난 뒤의 최종 스크립트다. P0에서는 이름과 파일 자리만 만들고, `predev`·`prebuild` 연결은 P1-A에서 검증 스크립트가 동작할 때 붙인다.
- 빌드는 `build.manifest: true`로 매니페스트를 남겨 `check-bundle`이 초기 청크를 정확히 찾게 한다.
- E2E는 `vite preview`로 빌드 결과를 띄워 실행한다. `playwright.config.ts`의 웹 서버가 미리 빌드된 결과를 재사용하거나, 없으면 `npm run build` 뒤 `npm run preview`를 실행한다.

### 3.3 디렉터리 구조

```
classroom-court/
├── .github/workflows/deploy.yml       # Phase 3
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── playwright.config.ts
├── public/
│   ├── icons/                         # 192, 512, maskable, apple-touch
│   └── manifest.webmanifest (또는 플러그인 생성 설정)
├── src/
│   ├── main.ts                        # 부트스트랩, 라우터·키보드·SW 등록
│   ├── app/
│   │   ├── store.ts                   # 앱 상태·구독·액션
│   │   ├── router.ts                  # #/home, #/case/:id, #/host?room=, #/join?room=
│   │   ├── keyboard.ts                # 전역 단축키
│   │   ├── storage.ts                 # localStorage 안전 래퍼
│   │   ├── dialogs.ts                 # 설정·도움말·확인 대화상자
│   │   ├── dom.ts                     # 안전한 DOM 헬퍼
│   │   └── focus.ts                   # 포커스 이동·복원
│   ├── domain/
│   │   ├── types.ts
│   │   ├── tally.ts                   # 집계·최대잔여법·태그
│   │   ├── cases.ts                   # 검증·오늘의 사건·랜덤·이웃 사건
│   │   ├── relay.ts                   # 릴레이 상태 전이
│   │   ├── timer.ts                   # 생각·토론 타이머 계산
│   │   └── copy.ts                    # 결과 문구·오류 문구
│   ├── data/
│   │   ├── cases.json                 # 24개 사건 카드
│   │   └── catalog.ts                 # 검증된 카탈로그·카테고리 라벨
│   ├── ui/
│   │   ├── home.ts
│   │   ├── case-view.ts
│   │   ├── vote-hands.ts
│   │   ├── vote-relay.ts
│   │   ├── vote-solo.ts
│   │   ├── result.ts
│   │   ├── arguments.ts
│   │   ├── settings.ts
│   │   ├── help.ts
│   │   ├── room-panel.ts              # Phase 2 교사 방 화면
│   │   └── join.ts                    # Phase 2 학생 참여 화면
│   ├── realtime/
│   │   ├── room.ts                    # CourtRoomAdapter 인터페이스·오류 타입
│   │   ├── supabase-room.ts           # 실제 어댑터(동적 로드)
│   │   ├── mock-room.ts               # E2E·오프라인 폴백 검증용
│   │   ├── qr.ts                      # qrcode 동적 import
│   │   └── retry.ts                   # 3초 뒤 1회 재시도
│   └── styles/
│       ├── tokens.css                 # 색·글자·간격 토큰
│       ├── base.css                   # 리셋·접근성 유틸
│       ├── components.css             # 버튼·대화상자·배지·막대
│       └── views.css                  # 화면별 레이아웃
├── scripts/
│   ├── validate-cases.mjs
│   └── check-bundle.mjs
├── supabase/
│   ├── migrations/0001_court_rooms.sql
│   └── sql/phase2_checks.sql          # 로컬 검증용
├── tests/
│   ├── unit/
│   ├── e2e/
│   └── fixtures/
└── docs/
    ├── design/classroom-court.md
    ├── plans/classroom-court-implementation-plan.md
    └── UPDATELOG.md
```

### 3.4 상태·렌더링 원칙

- **단일 방향 흐름**: 이벤트 → 액션 → 도메인 함수 → 다음 상태 → 영속 저장(필요 시) → 화면 갱신.
- **순수 도메인**: `domain/*.ts`는 DOM, `localStorage`, `window`를 모른다. 날짜·현재 시각·난수는 인자로 받는다.
- **라우터**: 해시 라우트(`#/home`, `#/case/c01`, `#/host?room=CODE`, `#/join?room=CODE`)를 쓴다. GitHub Pages에서 서버 리라이트 없이 새로고침·뒤로 가기가 동작해야 하므로 히스토리 API를 쓰지 않는다. 모르는 경로는 홈으로 보낸다.
- **세션 상태**: 설계 §6.4의 `SessionState`를 기본으로 하고, 구현에서 필요한 필드를 덧붙인다.
  - 손들기: `classSize`
  - 릴레이: `setup | handoff | active | complete | stoppedEarly`
  - 결과: `hidden`, `counted`(오늘 횟수 반영 여부)
  - QR: 교사 방 상태, 학생 참여 상태는 별도 화면 상태로 둔다.
- **부분 갱신**:
  - 경로·단계·모드가 바뀔 때만 화면을 다시 그린다.
  - 같은 단계의 카운트 변경은 숫자·비활성 상태·합계만 갱신해 포커스를 유지한다.
  - 타이머는 250ms 간격으로 남은 시간을 계산하되 해당 텍스트·진행 막대 노드만 갱신한다. 매 틱 전체를 다시 그리지 않는다.
- **안전한 DOM**: 콘텐츠와 URL 값은 `textContent`로만 넣는다. `innerHTML`에는 신뢰하는 고정 아이콘·템플릿만 쓴다. `style` 속성을 문자열로 넣지 않고, 퍼센트 막대는 `<progress>` 요소와 클래스로 표현해 CSP `style-src 'self'`를 지킨다.
- **정리**: 화면 컨트롤러는 `destroy()`에서 타이머·구독·이벤트 리스너를 해제한다. 라우트 이동 시 이전 화면 정리를 보장한다.
- **테스트 선택자**: 가능한 한 역할·접근성 이름(`getByRole('button', { name: ... })`)으로 찾는다. 시각적으로만 구분되는 요소에만 `data-testid`를 둔다.

### 3.5 디자인 토큰·가독성 기준

| 토큰 | 기본(`md`) | 크게(`lg`) | 아주 크게(`xl`) | 적용 |
| --- | --- | --- | --- | --- |
| `--fs-title` | 34px | 42px | 50px | 사건 제목 |
| `--fs-question` | 26px | 32px | 38px | 핵심 질문 |
| `--fs-situation` | 24px | 30px | 36px | 사건 상황 |
| `--fs-option` | 24px | 30px | 36px | 선택지 라벨, 손들기 개수 |
| `--fs-arg-title` | 22px | 26px | 30px | 논거 제목, 토론 질문 |
| `--fs-body` | 18px | 21px | 24px | 논거 설명, 안내 |
| `--fs-chrome` | 16px | 17px | 18px | 헤더·도우미 버튼 |

- 글자 크기는 `<html data-font-size="md|lg|xl">`로 바꾼다. 화면 확대(200%)와 겹쳐도 가로 스크롤이 생기지 않아야 한다.
- 글꼴은 시스템 글꼴 스택만 쓴다(`-apple-system`, `Apple SD Gothic Neo`, `Malgun Gothic`, `Noto Sans KR` 등 로컬 설치 글꼴). 웹폰트를 내려받지 않는다.
- 색은 의미 토큰(`--bg`, `--surface`, `--ink`, `--muted`, `--line`, `--focus`, `--a`, `--b`, `--abstain`)으로만 쓴다.
  - A: 파랑 계열 + 단색 채움, B: 주황·빨강 계열 + 대각선 무늬, 보류: 회색 + 점 무늬.
  - 결과 행에는 항상 `A · 장난` 같은 텍스트 라벨과 숫자가 함께 있다. 색만으로 A/B/보류를 구분하지 않는다.
  - 본문 텍스트는 배경 대비 4.5:1 이상, 막대 같은 그래픽은 3:1 이상을 확인한다.
- 모든 조작 요소는 최소 48×48px, 투표 선택지 버튼은 높이 64px 이상(모바일 56px 이상)으로 한다. 포커스 링은 3px 이상이고 배경과 구분되게 한다.
- 레이아웃 최대 폭 1120px. 넓은 화면에서는 A/B 논거를 2열, 좁은 화면(960px 미만)에서는 1열로 쌓는다.
- 모션은 160~220ms 전환만 쓴다. `prefers-reduced-motion: reduce` 또는 설정 `reducedMotion`이 켜지면 CSS 전환·애니메이션을 모두 끄고, JS도 `effectiveReducedMotion()`으로 즉시 표시하게 한다.

---

## 4. Phase 0 — 프로젝트 기반

| ID | 작업 | 산출물·규칙 | 완료 기준 |
| --- | --- | --- | --- |
| P0-01 | 저장소·패키지 초기화 | `git init`, `.gitignore`(`node_modules`, `dist`, `dev-dist`, `.env*`, 로컬 Supabase 임시 파일), `package.json` | `npm install` 뒤 `npm run dev` 실행 |
| P0-02 | TypeScript·Vite 설정 | `strict`, `noUncheckedIndexedAccess`, `resolveJsonModule`, DOM/ES2022 라이브러리. `base`는 `BASE_PATH` 환경 변수 | `npm run typecheck` 통과 |
| P0-03 | 테스트 도구 | Vitest(단위), Playwright(웹 서버는 `vite preview`), axe 플러그인 | 샘플 단위·E2E 테스트 각 1개 통과 |
| P0-04 | 기본 문서 셸 | `index.html`(`lang="ko"`, viewport, title), 헤더·메인·푸터 랜드마크, 스킵 링크, `aria-live` 영역 자리 | 키보드 Tab으로 스킵 링크→헤더→메인 이동 |
| P0-05 | 토큰·기본 CSS | §3.5 토큰, 리셋, 버튼·대화상자·배지·`progress` 기본 모양, `visually-hidden`, `data-font-size` | 글자 크기 3단계에서 토큰 값이 바뀜 |
| P0-06 | PWA 자산 준비 | 앱 아이콘 192/512/maskable/apple-touch, manifest 이름·언어·테마색 | 빌드 뒤 manifest·아이콘 경로 200 |
| P0-07 | 검증·번들 스크립트 자리 | `scripts/validate-cases.mjs`, `scripts/check-bundle.mjs` 파일과 `package.json` 스크립트 이름만 등록. 검증 로직과 `predev`·`prebuild` 연결은 P1-A·P1-C에서 붙인다 | `npm run typecheck`, `npm run test` 통과 |

**Phase 0 종료 조건**: 빈 앱 셸이 뜨고, `npm run dev`·`npm run typecheck`·`npm run test`와 샘플 `npm run test:e2e`가 통과한다.

---

## 5. Phase 1 — 정적 앱

### 5.1 도메인 로직 (P1-A)

| 모듈 | 공개 함수·타입 | 구현 규칙 | 단위 테스트 |
| --- | --- | --- | --- |
| `types.ts` | `Choice`, `Counts`, `TallyTag`, `TallyResult`, `CourtCase`, `CaseCategory`, `AgeBand`, `Settings`, `Progress`, `VoteMode`, `SessionState` | 설계 §6.1·§6.2·§6.4 타입을 기준으로 하고, 구현 필드(`classSize`, `stoppedEarly`, `hidden`, `counted`)를 추가 | 타입 검사 |
| `tally.ts` | `tally(counts)`, `largestRemainderPercent(counts, total)` | 입력은 0 이상 정수. 아니면 `RangeError`. 합계 0이면 `{ total: 0, percents: null, tag: 'empty' }`. 합계 1~2면 `percents: null`. 3 이상이면 퍼센트 계산. 태그는 `tie → unanimous → many-abstain → split` 순 | 아래 별도 표 |
| `cases.ts` | `validateCasePack(raw)`, `formatLocalDate(date)`, `pickDailyCase(cases, localDate)`, `pickRandomCase(cases, excludeId, rng?)`, `neighborCase(cases, currentId, step)` | 날짜는 `YYYY-MM-DD` 실제 날짜인지 검사. FNV-1a 32비트 해시 `% cases.length`. 랜덤은 현재 ID를 뺀 후보에서 뽑고 후보가 없으면 첫 카드를 돌려준다. `rng` 결과는 `[0, 1)`로 보고 범위를 넘겨도 안전하게 자른다. 이웃 사건은 처음·끝에서 순환 | 아래 별도 표 |
| `relay.ts` | `startRelay(total)`, `castRelayVote(state, choice)`, `nextRelayVoter(state)`, `stopRelay(state)`, `canRevealRelay(state)` | 상태: `totalVoters(2~30)`, `cast`, `counts`, `betweenVoters`, `stoppedEarly`. 규칙은 아래 상태 전이 표 | 아래 별도 표 |
| `timer.ts` | `createThinkTimer(sec, now)`, `createDiscussionTimer(sec, now)`, `remainingMs(timer, now)`, `remainingSec(timer, now)`, `pauseTimer(timer, now)`, `resumeTimer(timer, now)`, `resetTimer(timer, now)`, `dueAnnouncements(timer, now)` | 모든 남은 시간은 `endsAt - now`로 계산. 표시 초는 `ceil(remainingMs / 1000)`을 0 이상으로 자른다. 일시정지한 토론 타이머는 남은 ms를 보관하고 재개할 때 `now + 남은 ms`로 `endsAt`을 다시 잡는다. 알림 시점은 30·10·0초(남은 시간이 0이 되는 순간)이며 타이머마다 한 번만 | 아래 타이머 규칙 |
| `copy.ts` | `TAG_COPY`, `RESULT_HIDE_COPY`, `RELAY_COPY`, `ERROR_COPY` 등 | 결과 문구는 설계 §4.4 문구를 그대로 쓴다. 화면에 흩어진 같은 문구를 한곳에 모은다 | 문구 스냅샷 테스트 |

#### `tally`·퍼센트 규칙

- 최대잔여법은 부동소수점 나눗셈 대신 정수 연산으로 구현한다.
  - `base = Math.floor(count * 100 / total)`, `remainder = (count * 100) % total`
  - `남은 자리 = 100 - (baseA + baseB + baseAbstain)`
  - `remainder`가 큰 순서대로 1씩 더한다. 같으면 `a → b → abstain` 순서.
- 예: `{a:1,b:1,abstain:1}` → `34/33/33`, `{a:1,b:2,abstain:0}` → `33/67/0`, `{a:2,b:2,abstain:2}` → `34/33/33`.
- 태그별 문구:
  - `empty`: `아직 집계된 표가 없어요.`
  - `tie`: `의견이 팽팽해요. 어느 쪽도 정답이 아니에요.`
  - `unanimous`: `모두 같은 생각이에요. 반대 입장에서도 한 번 생각해 볼까요?`
  - `many-abstain`: `판단을 보류한 친구들이 많아요. 어떤 정보가 더 필요할까요?`
  - `split`: `의견이 갈렸어요. 어느 쪽 논거가 더 설득력 있나요?`

#### 사건 선택 규칙

- FNV-1a 32비트:
  - `h = 0x811c9dc5`에서 시작해 날짜 문자열의 각 코드 유닛에 대해 `h ^= ch; h = Math.imul(h, 0x01000193)`.
  - 인덱스는 `(h >>> 0) % cases.length`.
- `formatLocalDate(date)`는 `getFullYear()`, `getMonth() + 1`, `getDate()`를 써서 로컬 날짜 문자열을 만든다. `toISOString()`을 쓰지 않는다.
- `pickRandomCase`: `candidates = cases.filter(c => c.id !== excludeId)`. 후보가 비면 `cases[0]`, 전체가 비면 `RangeError`.
- `neighborCase`: 인덱스를 `+step` 한 뒤 배열 길이로 순환 보정한다.

#### 릴레이 상태 전이

| 현재 상태 | 함수 | 조건 | 다음 상태 |
| --- | --- | --- | --- |
| 없음 | `startRelay(total)` | `total` 2~30 | `cast=0`, `counts=0`, `betweenVoters=true`, `stoppedEarly=false` |
| `betweenVoters=true` | `nextRelayVoter(state)` | `cast < totalVoters`, `!stoppedEarly` | `betweenVoters=false` (투표 화면) |
| `betweenVoters=false` | `castRelayVote(state, choice)` | `cast < totalVoters` | `cast+1`, 선택지 +1, `betweenVoters=true` (넘김 화면) |
| `betweenVoters=true` | `stopRelay(state)` | `cast >= 1`, `cast < totalVoters` | `stoppedEarly=true`, `betweenVoters=true` |
| 아무 상태 | `canRevealRelay(state)` | `cast >= 1 && (cast === totalVoters \|\| stoppedEarly)` | `true`이면 결과 공개 가능 |

- `cast === totalVoters`이면 `nextRelayVoter`는 예외 또는 무변경으로 막고 화면은 "모두 투표했어요"와 결과 공개 버튼을 보여준다.
- `counts`는 릴레이 상태에 남아 있지만 **투표 단계 UI는 이 값을 읽어 렌더링하지 않는다.** 결과 공개 때만 스냅샷으로 넘긴다.

#### 타이머 규칙

- 생각 타이머: 0이면 비활성(즉시 선택 가능), 10·20초만 지원. 만료 전에는 선택지·손들기 `+1`·단축키 `1/2/3`이 모두 막힌다. `건너뛰기`를 누르면 즉시 만료 처리한다.
- 토론 타이머: 60·120·180초, `시작 → 일시정지 → 계속 → 초기화`를 지원한다. 0이 되면 `토론 시간이 끝났어요`를 한 번 알리고 멈춘다. 소리는 없다.
- 알림 기준: `30`, `10`, `0`초. 타이머 시작 시점에 이미 같거나 작은 기준(예: 10초 생각 타이머의 10초)은 시작 알림으로 치지 않고, 남은 시간이 그 값을 처음 통과할 때만 알린다.
- 타이머 틱은 표시만 갱신한다. 탭이 백그라운드라 간격이 밀려도 다음 틱에서 `Date.now()` 기준으로 따라잡고, `visibilitychange` 때 즉시 다시 계산한다.

### 5.2 콘텐츠팩 24개와 검증 (P1-A)

**작업 범위**

| 카테고리 | 카드 |
| --- | --- |
| 디지털·AI (5) | c01 친구 얼굴 합성 이모티콘(샘플 있음), c04 AI가 써준 독후감 제출(샘플 있음), c15 친구가 찍어준 사진을 허락 없이 올리기, c19 검색으로 찾은 답을 그대로 쓰기, c24 AI에게 숙제 답을 전부 물어보기 |
| 학급생활 (5) | c02 숙제를 베껴 가게 해 준 일, c07 모둠 과제에서 조용한 친구에게 일 몰아주기, c11 청소 시간에 다른 친구 몫까지 대신 하기, c16 급식 줄에서 친구 자리 맡아주기, c20 학급 규칙을 소수 의견 무시하고 정하기 |
| 우정·관계 (5) | c06 짝꿍의 비밀을 친구에게 말하기, c08 생일 파티에 한 친구만 부르지 않기, c13 친구가 다른 친구 욕을 할 때 맞장구치기, c18 친구가 숙제를 도와달라고 할 때, c23 놀리는 말과 칭찬의 경계 |
| 소비·경제 (4) | c03 게임 아이템에 용돈 모두 쓰기, c09 친구에게 빌린 3천 원을 깜빡한 일, c14 중고 거래 약속을 당일에 취소하기, c21 친구 생일 선물 예산이 부족할 때 |
| 환경·공공 (5) | c05 급식실 남은 빵 가방에 담기(샘플 있음), c10 길에서 주운 체육복을 집에 가져가기(설계 표의 디지털·AI에서 이동), c12 분리수거를 안 한 친구를 신고하기, c17 공원 꽃을 꺾어 교실 화분에 심기, c22 교실 불을 마지막에 끄지 않고 나가기 |

- 샘플 c01·c04·c05는 설계 문서의 문안을 시작점으로 쓰되, 아래 검증 규칙을 모두 통과하는지 확인하고 필요한 부분만 다듬는다.
- 나머지 21개는 같은 형식으로 새로 쓴다. 각 카드에 `ageBand`를 정하고 초등 고학년·중등·고등이 고루 섞이게 한다(초등 고학년 8개 이상, 중등 8개 이상, 고등 4개 이상, `all`은 자유).
- 민감 주제 `teacherNote` 필수 후보(콘텐츠 QA에서 최종 확정): c01, c04, c05, c08, c10, c12, c13, c15, c17, c19, c20, c23, c24. 그 밖의 카드도 필요하면 적는다.
- 토론 질문은 `[0]` 관점 전환·기준, `[1]` 조건·규칙 변경 순서로 쓴다.

**`validateCasePack(raw)` 규칙**

| 대상 | 규칙 |
| --- | --- |
| 루트 | `version === 1`, `cases`는 정확히 24개 |
| ID | `^c(0[1-9]\|1[0-9]\|2[0-4])$`, 중복 금지, `c01`~`c24`가 빠짐없이 한 번씩 |
| `category` | `classroom`, `relationship`, `consumer`, `digital`, `environment` 중 하나 |
| `ageBand` | `elementary-upper`, `middle`, `high`, `all` 중 하나 |
| `title` | 공백 제외 1자 이상, 공백 포함 30자 이하 |
| `situation` | 공백 포함 80~220자, 2~4문장, 마지막이 `.`/`?`/`!` |
| `question` | 1~80자, `?`로 끝남 |
| `options` | 정확히 2개, `[0].id === 'a'`, `[1].id === 'b'`, 라벨은 공백 포함 2~12자, 서로 다름 |
| `arguments` | `a`, `b` 각각 2~3개. 각 항목은 `title` 1~30자, `body` 10~160자이면서 1~2문장 |
| `discussionPrompts` | 정확히 2개, 각 5~100자, `?`로 끝남, 서로 다름 |
| `teacherNote` | 있으면 10~200자 |
| 금칙 패턴 | 이메일, URL, 전화번호, `N학년 N반`, `N번`, 구체적 학교명 패턴(`○○초등학교`, `○○중`, `○○고` 형태), 정답·평가를 암시하는 표현(`나쁜`, `당연`, `명백`, `정답`, `오답`, `착한`, `옳은`, `그른` 등)은 제목·질문·선택지 라벨에서 금지. 폭력·성적·자해·차별을 직접 뜻하는 금칙어는 별도 상수로 두고 사람이 문맥을 확인 |

- 글자 수는 `Array.from(text).length`(공백 포함)로 센다.
- 문장 수는 문장 부호(`.`, `?`, `!`) 뒤에 공백 또는 문자열 끝이 오는 경우를 센다. 데이터 작성 시 문장 끝 부호를 생략하지 않는다.
- 금칙 패턴 검사는 `situation`, `arguments`, `teacherNote`에도 적용하되, `욕을 하다` 같은 설계상 필요한 표현은 걸리지 않게 목록을 좁게 유지한다. 자동 검사로 잡지 못하는 실제 이름·실제 사건·집단 비하는 교사 QA 체크리스트로 확인한다.
- 실패 시 `CasePackError` 하나에 모든 오류를 모아 `[c07] situation: 80~220자여야 합니다(현재 34자)` 형식으로 던진다.
- `scripts/validate-cases.mjs`는 `cases.json`을 읽어 `validateCasePack`을 호출하고, 성공하면 `24개 사건 카드 검증 통과`를 출력, 실패하면 오류를 모두 출력하고 종료 코드 1로 끝낸다.
- `src/data/catalog.ts`도 로드 시 `validateCasePack`을 호출한다. 빌드 전 검증과 런타임 검증이 같은 함수를 쓴다.
- 교사 QA는 별도 체크리스트로 한다: 양쪽 논거가 그럴듯한가, 한쪽을 나쁜 사람으로 몰지 않는가, 정답 암시 표현이 없는가, 질문 두 개가 서로 다른 방향인가, 민감 카드에 `teacherNote`가 있는가, 실제 학생·학교·지역·사건이 없는가. 교사 1명 이상이 24개를 모두 검토하고 결과를 작업 기록에 남긴다.

### 5.3 화면·상태·상호작용 (P1-B)

#### 공통

- 헤더: 브랜드(홈 링크), 화면에 따라 `← 홈`, `[랜덤 사건]`, `[전체 화면]`, `[설정]`, `[?]`.
- 푸터: `오늘 N개 사건을 토론했어요`(0이면 `오늘 토론한 사건이 아직 없어요`), 버전 표시는 하지 않거나 작게 둔다.
- 화면의 주 제목은 하나의 `h1`로 두고, 논리적 순서대로 `h2` 이하를 쓴다.
- 모든 조작 요소는 실제 `<button>`·`<a>`·`<summary>`를 쓴다. 클릭 가능한 `<div>`를 만들지 않는다.
- 대화상자는 네이티브 `<dialog>`와 `showModal()`을 쓴다. 설정·도움말·확인(모드 변경, 이탈, 초기화, 그만 받기, 결과 공개)에 쓴다.
- 선택지 색·무늬는 CSS 클래스(`choice-a`, `choice-b`, `choice-abstain`)로만 정한다.

#### 화면별 작업

| ID | 화면 | 필수 동작 | 완료 기준 |
| --- | --- | --- | --- |
| P1-B01 | 홈 `home.ts` | 오늘의 사건 카드(카테고리 배지, 제목, 질문, `이 사건으로 시작`), 카테고리 필터 6개(전체/학급생활/우정·관계/소비·경제/디지털·AI/환경·공공), 24개 사건 목록(제목, 카테고리, `봤음` 배지), `[랜덤 사건]`, 오늘 토론 횟수 | 필터 선택이 즉시 목록에 반영되고 선택 상태를 `aria-pressed`로 알림. 카드 목록은 링크라 키보드·새 탭 이동 가능 |
| P1-B02 | 사건 카드 `case-view.ts` | 카테고리 배지, 제목, 상황(2~4문장), 질문, 선택지 A/B, 고정 `판단 보류`, 생각 타이머·건너뛰기, 모드 선택(손들기/릴레이/혼자, Phase 2면 QR), 이전/다음·랜덤·전체 화면, `교사용 메모` 접기/펼치기 | 타이머가 끝나거나 건너뛰기 전에는 선택지가 비활성. 모드 변경 시 미공개 표가 있으면 확인. 카드 열 때 `seenIds`·`lastCaseId` 갱신 |
| P1-B03 | 손들기 `vote-hands.ts` | 학급 인원 스테퍼(1~40, 기본 30), A/B/보류별 큰 개수와 `−`/`+` 버튼, 합계 표시, `[결과 공개]` | 합계가 인원에 닿으면 `+` 비활성. 0표면 `−` 비활성. 1표 이상일 때만 결과 공개 가능. 버튼을 눌러도 포커스가 유지됨 |
| P1-B04 | 릴레이 `vote-relay.ts` | 인원 스테퍼(2~30, 기본 6)와 `[투표 시작]`, 넘김 화면(진행 `N / M명 완료`, `다음 사람에게 기기를 넘겨주세요`, 안내 문구, `[준비됐어요, 투표하기]`), 활성 투표 화면(상황·질문·선택지·생각 타이머), 전원 완료/그만 받기 화면과 `[결과 공개]` | 넘김 화면 DOM에 이전 선택·개수·색 표시가 전혀 없음. 더블클릭·키 반복으로 표가 두 번 들어가지 않음. `그만 받기`는 확인 후에만 |
| P1-B05 | 혼자 `vote-solo.ts` | 카드와 선택지, 생각 타이머, 선택 즉시 본인 선택 저장(메모리) 후 혼자 결과로 이동 | 결과에 분포·퍼센트·가짜 인원이 없음. `내 선택` 배지가 A/B/보류 라벨과 함께 보임 |
| P1-B06 | 그룹 결과 `result.ts` | `결과 · 참여 N명`, A/B/보류 행(라벨, 개수, 참여 3명 이상이면 퍼센트와 `<progress>`), 태그 문구, 만장일치면 첫 질문 강조, `[결과 숨기기]`/`[결과 다시 보기]`, `[다음 사건 →]`, 토론 타이머 | 참여 2명 이하는 개수만. 참여 3명 이상은 퍼센트 합 100과 막대. 숨기기/다시 보기가 횟수를 늘리지 않음. 결과 공개 시 `aria-live`로 요약을 한 번 알림 |
| P1-B07 | 논거·질문 `arguments.ts` | A측·B측 논거를 양쪽 모두 표시. 각 논거는 제목 버튼 + 접힌 설명, `[모두 펼치기]`/`[모두 접기]`, 토론 질문 2개 | 논거 버튼에 `aria-expanded`·`aria-controls`. 만장일치일 때 `[0]` 질문에 `먼저 생각해 볼 질문` 배지. 논거 펼침 상태는 사건을 벗어나면 초기화 |
| P1-B08 | 설정 `settings.ts` | 글자 크기 3단계, 생각 타이머 0/10/20초, 토론 타이머 60/120/180초, 모션 줄이기, 데이터 초기화 | 바꾸면 즉시 적용·저장. 초기화는 확인 후 두 로컬 키와 Phase 2 세션 기록을 지우고 기본값·홈으로 이동 |
| P1-B09 | 도움말 `help.ts` | 단축키 표, 타이머·릴레이·결과 숨기기 동작 설명 | `?`로 열고 Esc·닫기 버튼으로 닫힘. 닫으면 연 버튼으로 포커스 복귀 |
| P1-B10 | 교사 도구 | `[랜덤 사건]`, 이전/다음, 전체 화면(`F`), 글자 크기, 토론 타이머 | 전체 화면을 지원하지 않는 환경에서는 조용히 실패하지 않고 `전체 화면을 사용할 수 없어요`를 알림 |

#### 투표 모드 비교

| 모드 | 시작 | 진행 중 표시 | 결과 공개 조건 | 결과 화면 |
| --- | --- | --- | --- | --- |
| 손들기 | 모드 선택 즉시 손들기 패널 | 선택지별 개수·합계·인원 | 합계 1표 이상 | 그룹 결과(분포·태그·논거·질문) |
| 릴레이 | 인원 정하고 `[투표 시작]` | 넘김 화면에는 진행 인원만, 활성 화면에는 카드만 | 1표 이상 + 전원 완료 또는 `그만 받기` | 그룹 결과. 참여 인원은 실제 투표자 수 |
| 혼자 | 모드 선택 즉시 선택지 | 생각 타이머만 | 선택 즉시 | 혼자 결과(내 선택 배지 + 논거·질문, 분포 없음) |
| QR(Phase 2) | `[QR 투표 열기]`로 방 생성 | 교사: 코드·QR·참여 `N/M`. 학생: 제출 완료와 `N/M`만 | 1표 이상, 공개 확인 | 교사·학생 모두 그룹 결과. 학생은 본인 선택 없음 |

#### 세부 동작

- **생각 타이머**: 타이머가 도는 동안 선택지·손들기 `+`·단축키는 비활성이다. 활성화되면 상태 문구를 `이제 선택할 수 있어요`로 바꾸고 한 번 알린다. 포커스가 `건너뛰기`에 있었다면 첫 번째 선택지로 옮긴다.
- **손들기**: `+`/`−`는 한 번에 1표씩만 바꾼다. 합계가 학급 인원에 닿으면 `+`를 비활성화하고, 포커스가 그 `+`에 있었다면 같은 행의 `−`로 옮긴 뒤 `학급 인원만큼 모았어요`를 알린다. 학급 인원은 현재 합계 밑으로 줄일 수 없다.
- **릴레이 넘김 화면**: `castRelayVote`가 호출되는 즉시 활성 투표 DOM을 제거하고 넘김 화면으로 바꾼다. 남는 정보는 `N / M명 완료`뿐이다. 포커스는 넘김 화면 제목으로 옮기고 `투표가 기록됐어요. 다음 사람에게 기기를 넘겨주세요`를 알린다. 선택지 라벨·색·개수는 알리지 않는다.
- **릴레이 `그만 받기`**: 넘김 화면에서 1표 이상일 때만 보인다. 확인 문구는 `남은 사람은 건너뛰고 지금까지의 결과를 볼까요?`이며, 확인하면 결과 공개 버튼만 있는 마침 화면으로 바뀐다.
- **이탈 확인**: 미공개 표가 있는 손들기(합계 1표 이상), 릴레이(시작 후 공개 전), 진행 중인 QR 방에서 모드를 바꾸거나 다른 사건으로 이동하거나 홈으로 가면 확인한다. 취소하면 현재 화면과 집계를 유지한다.
- **그룹 결과 숨기기**: 숨김 상태에서는 분포 행·태그 문구를 `결과를 숨겼어요. 다시 보기를 누르면 분포가 나타나요.` 상자로 바꾼다. 논거·질문·토론 타이머는 그대로 둔다. `[결과 다시 보기]` 라벨로 바뀌고, 다시 보여도 `doneByDate`는 늘지 않는다.
- **혼자 결과**: `내 선택: A · 장난`(또는 보류) 배지, 양쪽 논거, 토론 질문만 보여준다. `결과 숨기기`와 태그 문구는 표시하지 않는다.
- **논거**: 처음에는 제목만 보이고 설명은 접혀 있다. `[모두 펼치기]`는 현재 화면의 모든 논거를 펼치고 라벨이 `[모두 접기]`로 바뀐다. 다시 사건 화면으로 돌아오면 접힌 상태로 초기화한다.
- **교사용 메모**: 카드 아래 `<details>`로 `교사용 메모`를 둔다. 내용이 없는 카드는 요소 자체를 만들지 않는다. 기본은 접힘이다.
- **결과 공개**: 공개 동작은 한 번만 처리한다. 버튼을 연달아 눌러도 카운트가 두 번 늘지 않게 공개 가능 상태를 먼저 닫고 결과로 전환한다. 결과 공개 시 `오늘 토론 횟수`를 한 번 기록한다.
- **토론 타이머**: 결과 화면에만 둔다. 설정의 기본 시간으로 초기화되어 있고 `[시작]`을 누르면 큰 숫자와 `<progress>`가 움직인다. 타이머는 사건을 벗어나면 정리한다.
- **다음 사건**: 결과의 `[다음 사건 →]`은 카탈로그 순서의 다음 사건(끝이면 c01)으로 가고, 마지막 투표 모드를 유지한 채 새 카드를 연다.

### 5.4 키보드·포커스·라이브 리전

**전역 단축키**

| 키 | 동작 | 조건 |
| --- | --- | --- |
| `1` / `2` / `3` | A / B / 보류 선택 또는 손들기 +1 | 생각 타이머가 끝났거나 건너뛴 뒤. 손들기는 합계가 인원 미만일 때. 릴레이는 활성 투표 화면일 때만. QR 교사 화면·결과 화면에서는 무시 |
| `←` / `→` | 이전 / 다음 사건(순환) | 사건·결과 화면. 미공개 표가 있으면 확인. 홈에서는 무시 |
| `R` | 결과 공개, 결과 화면에서는 숨기기/다시 보기 전환 | 공개 가능 조건을 버튼과 똑같이 따른다. 네트워크 요청 중에는 무시 |
| `F` | 전체 화면 들어가기/나가기 | 대화상자가 열려 있으면 무시. 실패 시 상태 메시지 |
| `?` | 도움말 열기 | 대화상자가 열려 있으면 무시. Esc로 닫기 |

- `event.repeat`(키를 누르고 있을 때 반복)는 무시한다. `1`을 누르고 있어도 표가 여러 번 들어가지 않는다.
- `Ctrl`, `Alt`, `Meta`가 눌린 조합은 처리하지 않는다.
- `<dialog open>`이 있거나 포커스가 `select` 등 폼 요소 안에 있으면 전역 단축키를 무시한다. Esc는 대화상자 기본 동작에 맡긴다.
- 결과 공개처럼 비동기 작업이 진행 중이면 단축키를 잠근다.

**포커스·알림**

- 경로 이동, 카드→투표, 투표→결과, 활성→넘김 화면처럼 구조가 바뀔 때만 주 제목(`tabindex="-1"`)으로 포커스를 옮긴다.
- 같은 화면의 카운트 변경은 전체를 다시 그리지 않아 포커스를 뺏지 않는다. 버튼이 비활성화되어 포커스를 잃을 상황이면 §5.3의 대체 위치로 옮긴다.
- `aria-live="polite"` 영역 두 곳을 헤더 밖에 둔다.
  - `#status-live`: 화면 전환, 선택 완료, 결과 요약, 숨김/다시 보기, 오류 안내.
  - `#timer-live`: 타이머 30·10·0초 알림과 `이제 선택할 수 있어요`. 남은 시간을 매초 읽지 않는다.
- 릴레이 넘김 알림에는 선택지에 관한 어떤 단어도 넣지 않는다.
- 결과 공개 요약은 한 번만 읽는다: `참여 18명. 장난 44퍼센트 8명, 괴롭힘 56퍼센트 10명, 보류 0퍼센트 0명. 의견이 갈렸어요...`처럼 라벨·숫자·태그 문구를 함께 넣는다. 퍼센트가 없으면 개수만 읽는다.
- 대화상자를 닫을 때 연 버튼으로 포커스를 돌려놓는다. 브라우저 기본 복원이 안 되는 경우를 대비해 `dialogs.ts`에서 명시적으로 처리한다.

### 5.5 저장·진행 기록

| 키 | 저장소 | 스키마·기본값 | 갱신 시점 |
| --- | --- | --- | --- |
| `classroom-court:v1:settings` | `localStorage` | `{ fontSize: 'md', thinkSec: 10, discussSec: 120, reducedMotion: false }` | 설정 변경 즉시 |
| `classroom-court:v1:progress` | `localStorage` | `{ seenIds: [], doneByDate: {}, lastCaseId: null }` | 사건 열기, 결과 첫 공개, 초기화 |

- **불러오기 검증**: JSON 파싱 실패·키 누락·허용되지 않은 값이면 항목별 기본값으로 되돌린다. 앱 시작을 막지 않는다.
  - `fontSize`: `md|lg|xl`
  - `thinkSec`: `0|10|20`
  - `discussSec`: `60|120|180`
  - `reducedMotion`: 불리언
  - `seenIds`: 존재하는 사건 ID만, 중복 제거, 최근 순 최대 100개
  - `doneByDate`: `YYYY-MM-DD` 키와 0 이상 정수 값만, 최근 31일만 유지
  - `lastCaseId`: 존재하는 사건 ID 또는 `null`
- **쓰기 실패**: Safari 비공개 모드·용량 초과·저장소 차단으로 `setItem`이 예외를 던져도 앱은 메모리 상태로 계속 동작한다. 하단 상태 영역에 `이 브라우저에서는 기록을 저장할 수 없어요`를 한 번 알린다.
- **오늘 횟수**: 결과가 처음 보일 때 `recordReveal`이 메모리의 `countedCaseIds`(페이지 세션)에 없으면 `doneByDate[today] += 1` 하고 Set에 넣는다. 결과 숨기기/다시 보기, 같은 사건의 모드 재시도(세션 안)는 늘지 않는다.
- **초기화**: 설정의 `데이터 초기화`는 확인 대화상자 뒤 두 로컬 키와 `classroom-court:v1:`로 시작하는 세션 키(Phase 2 포함)를 지우고, 메모리 상태·설정·진행 기록을 기본값으로 되돌린 뒤 홈으로 간다. 서버에 남은 Phase 2 방은 별도로 닫지 못할 수 있으며 24시간 뒤 만료된다는 안내를 확인 문구에 넣는다.
- 단위 테스트에서 `Object.keys(localStorage)`가 정확히 두 키인지 확인한다. Phase 1 코드 어디에도 선택지 값·이름을 저장하지 않는다.

### 5.6 PWA·오프라인·CSP·성능

- **PWA 설정**
  - `vite-plugin-pwa`의 `registerType: 'prompt'`, `injectRegister: null`. `main.ts`에서 `virtual:pwa-register`로 등록하고, 새 서비스 워커가 준비되면 `새 버전이 준비됐어요 [새로고침]` 버튼을 띄운다. 수업 중 자동 새로고침하지 않는다.
  - 사전 캐시: 빌드 산출물(HTML, JS, CSS, 아이콘, manifest). `navigateFallback: 'index.html'`, 이전 캐시 정리.
  - manifest: `name: 교실 재판소`, `short_name: 교실 재판소`, `lang: ko`, `start_url: './'`, `scope: './'`, `display: standalone`, `theme_color`, `background_color`, 192/512/maskable 아이콘.
  - `BASE_PATH`가 하위 경로여도 서비스 워커 범위·아이콘·`start_url`이 모두 그 경로 안에서 동작해야 한다.
- **CSP**
  - Phase 1 프로덕션 HTML에 `<meta http-equiv="Content-Security-Policy">`를 빌드 시 주입한다.
    `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'self'`
  - Vite 개발 서버(HMR)에는 엄격 CSP를 적용하지 않는다. `vite preview`와 배포 빌드에서 확인한다.
  - 인라인 `<script>`, 인라인 `style` 속성, `eval`을 쓰지 않는다. 빌드 후 HTML에 인라인 스크립트가 생기면 Vite 설정(`modulePreload.polyfill` 등)을 조정한다.
  - Phase 2 빌드에서만 `connect-src`에 Supabase 프로젝트의 HTTPS·WSS 주소를 추가한다.
- **오프라인**
  - 첫 방문에서 서비스 워커가 활성화된 뒤 비행기 모드로 새로고침해도 홈·24개 카드·손들기·릴레이·혼자·결과·설정·도움말이 모두 동작한다.
  - Phase 1 페이지는 런타임에 외부 요청을 하지 않는다. 폰트·이미지도 모두 로컬 산출물이다.
- **번들 예산**
  - `scripts/check-bundle.mjs`는 `dist/.vite/manifest.json`에서 진입 HTML·엔트리 JS·초기 CSS의 gzip 합계를 계산해 200KB를 넘으면 실패한다.
  - QR·Supabase 관련 코드는 Phase 2에서만 동적 청크로 만들고 초기 합계에서 제외되도록 실제 초기 로드에 포함되지 않게 한다.
  - 3G 스로틀에서 첫 화면 1.5초 이내를 목표로 하고, 배포 전 Lighthouse 측정값을 기록한다.

### 5.7 Phase 1 완료 체크리스트

- [ ] 24개 카드가 `npm run validate:cases`를 통과하고 교사 QA를 마쳤다.
- [ ] `tally`, 퍼센트, `cases`, `relay`, `timer`, `storage` 단위 테스트가 모두 통과한다.
- [ ] 홈 → 오늘의 사건 → 세 모드 → 결과 → 논거 → 토론 질문 → 다음 사건 흐름이 동작한다.
- [ ] 참여 2명 이하 그룹 결과는 개수만, 3명 이상은 퍼센트 합 100과 막대를 보여준다.
- [ ] 혼자 결과에 분포·퍼센트가 없고, 릴레이 넘김 화면에 이전 선택 흔적이 없다.
- [ ] 키보드만으로 전체 흐름을 완료할 수 있고 포커스 순서가 시각 순서와 같다.
- [ ] 글자 크기 3단계, 200% 확대, 1080p에서 레이아웃이 깨지지 않는다.
- [ ] 오프라인 새로고침 후 전체 흐름이 동작하고 외부 요청이 0건이다.
- [ ] `localStorage`에는 두 키만 있고 선택지·이름은 저장되지 않는다.
- [ ] `npm run check`와 `npm run test:e2e`가 통과하고 초기 전송량이 gzip 200KB 이하이다.

---

## 6. Phase 2 — QR 실시간 투표

### 6.1 서버 스키마·RPC·권한 (P2-A)

설계 §6.3의 SQL을 바탕으로 아래를 보완한다.

**테이블 보완**

| 항목 | 구현 |
| --- | --- |
| `court_rooms.code` | `check (code ~ '^[A-HJ-NP-Z2-9]{6}$')` |
| `court_rooms.phase` | `open`, `closed`, `revealed` |
| `court_rooms.expected_count` | `smallint not null default 30 check (expected_count between 2 and 30)` — 학생 화면 `N / M`의 `M` |
| `court_rooms.case_id` | `check (case_id ~ '^c(0[1-9]\|1[0-9]\|2[0-4])$')` — 내장 24개 사건 ID만 허용 |
| `court_rooms.expires_at` | 기본 `now() + interval '24 hours'`, `expires_at` 인덱스 |
| `court_votes.voter_id` | `uuid not null` (클라이언트 `crypto.randomUUID()`), `unique (room_code, case_id, voter_id)` |
| `court_votes` 인덱스 | `(room_code, case_id)` — 집계·참여 수 조회용 |
| `court_votes` 삭제 | `room_code`가 `court_rooms(code)`를 참조하고 `on delete cascade` |

**방 코드 생성**

- 알파벳은 혼동 문자를 뺀 32문자 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`(I, O, 0, 1 제외).
- 서버 함수에서 `gen_random_bytes(6)`의 각 바이트를 32로 나눈 나머지로 문자를 고른다(32로 나누어떨어져 편향 없음). 6자리 코드를 만들어 유일 제약에 걸리면 최대 10번 다시 시도한다.

**RPC 계약**

모든 함수는 `security definer`로 만들고 `search_path`를 고정한다. `public` 실행 권한을 회수한 뒤 필요한 역할(`anon`)에만 실행 권한을 준다. 오류는 `ROOM_NOT_FOUND`, `ROOM_EXPIRED`, `ROOM_CLOSED`, `ROOM_REVEALED`, `CASE_MISMATCH`, `CASE_ALREADY_USED`, `INVALID_INPUT`, `HOST_AUTH_FAILED` 같은 토큰을 메시지로 던지고 클라이언트가 매핑한다.

| RPC | 호출자 | 입력 | 반환 | 동작·검증 |
| --- | --- | --- | --- | --- |
| `court_create_room` | 교사(anon) | `p_case_id`, `p_expected_count`, `p_host_token` | `text` 방 코드 | 사건 ID·정원·토큰 길이 검증. `crypt(p_host_token, gen_salt('bf', 8))`를 저장. 24시간 뒤 만료. 유일한 6자리 코드 반환 |
| `court_public_room` | 학생·누구(anon) | `p_code` | `jsonb` | 방이 없으면 `ROOM_NOT_FOUND`, 만료면 `ROOM_EXPIRED`. `{case_id, phase, expected_count, joined, expires_at}` 반환. **`phase = 'revealed'`일 때만** `counts`를 추가. 어느 경우에도 `host_token_hash`는 반환하지 않음 |
| `court_submit_vote` | 학생(anon) | `p_code`, `p_case_id`, `p_voter_id`, `p_choice` | `jsonb {joined}` | 방·만료·현재 사건 일치·선택지(`a`,`b`,`abstain`)·UUID 검증. 같은 `(room, case, voter)` 표가 이미 있으면 상태와 무관하게 idempotent하게 `joined`만 반환. 새 표는 `phase='open'`일 때만 `insert ... on conflict do nothing`. 반환값은 참여 인원 수뿐이며 선택별 개수는 절대 넣지 않음 |
| `court_tally` | 교사(host) | `p_code`, `p_host_token` | `jsonb {joined, counts}` | `host_token_hash = crypt(p_host_token, host_token_hash)` 확인. 현재 사건의 선택별 개수와 합계 반환. 만료면 `ROOM_EXPIRED` |
| `court_close` | 교사(host) | `p_code`, `p_host_token` | `void` | `open` 또는 `revealed` → `closed`. 이미 `closed`면 그대로 성공. 만료·토큰 오류는 실패 |
| `court_reveal` | 교사(host) | `p_code`, `p_host_token` | `jsonb counts` | `open` 또는 `closed` → `revealed`로 바꾸고 선택별 개수 반환. 이미 `revealed`면 집계를 그대로 반환(재시도 안전). 만료·토큰 오류는 실패 |
| `court_start_case` | 교사(host) | `p_code`, `p_host_token`, `p_case_id` | `jsonb {case_id, phase}` | 새 사건 ID 검증. 현재 사건과 같거나 이 방에서 그 사건의 표가 하나라도 있으면 `CASE_ALREADY_USED`. 통과하면 `case_id`를 바꾸고 `phase='open'`으로 되돌림. 이전 사건 표는 지우지 않음 |
| `court_cleanup_expired` | 스케줄러(service 역할)만 | 없음 | 삭제한 방 수 | `expires_at < now()`인 방 삭제(표는 cascade). `anon`, `authenticated`에서 실행 권한 회수 |

**권한·RLS**

- `court_rooms`, `court_votes` 모두 RLS 활성화, 정책 없음. `anon`, `authenticated`에서 테이블·시퀀스 권한을 모두 회수한다. Supabase 기본 권한이 남지 않도록 마이그레이션에서 명시적으로 `revoke`한다.
- `anon`은 위 표의 `anon` 허용 RPC만 실행할 수 있다. `court_cleanup_expired`는 `anon`이 실행하면 권한 오류가 나야 한다.
- 비밀 값은 호스트 토큰뿐이며 해시만 저장한다. 평문 토큰은 응답·로그·URL에 넣지 않는다.

**방 상태 전이**

```
open ──close(host)──▶ closed ──reveal(host)──▶ revealed
 │                        │                       │
 └──────reveal(host)──────┴───────────────────────┘
open / closed / revealed ──start_case(host, 새 사건)──▶ open (새 사건)

expires_at < now() → 모든 RPC가 ROOM_EXPIRED, 정리 함수가 삭제
```

- `closed`는 "투표 마감, 결과 공개 전"이다. `revealed` 뒤의 `[방 종료]`도 `court_close`로 `closed`가 되며, 이때는 결과도 더 이상 공개 조회되지 않는다.
- 교사가 `open` 상태에서 바로 `[결과 공개]`를 누르면 확인 뒤 `court_reveal`이 한 번에 `revealed`로 바꾼다.
- `court_public_room`이 `revealed`일 때만 집계를 내려주므로, 학생은 공개 전 어떤 RPC로도 선택별 집계를 볼 수 없다.

**정리·운영**

- `pg_cron`이 있으면 매시 정각에 `court_cleanup_expired()`를 실행하는 스케줄을 마이그레이션에 포함한다. `pg_cron`을 쓸 수 없는 환경에서는 같은 함수를 Supabase 예약 작업에서 호출하도록 운영 문서에 적는다.
- 방 생성은 로그인 없는 `anon` 호출이므로 악용 가능성이 있다. 24시간 만료·코드 공간(32^6)·입력 길이 제한으로 기본 피해를 묶고, 실제 악용이 보이면 로그인 없이 적용 가능한 속도 제한(예: Supabase Edge Function의 요청 제한)을 추가한다. 개인정보를 로그로 남기지 않는다.

### 6.2 클라이언트 어댑터·화면 (P2-B)

**어댑터**

```ts
export interface CourtRoomAdapter {
  createRoom(caseId: string, expectedCount: number): Promise<{ code: string; hostToken: string; joinUrl: string }>;
  getPublicRoom(code: string): Promise<PublicRoom>;
  submitVote(code: string, caseId: string, voterId: string, choice: Choice): Promise<{ joined: number }>;
  tally(code: string, hostToken: string): Promise<{ joined: number; counts: Counts }>;
  close(code: string, hostToken: string): Promise<void>;
  reveal(code: string, hostToken: string): Promise<Counts>;
  startCase(code: string, hostToken: string, caseId: string): Promise<void>;
}
```

- `createRoom`은 클라이언트에서 `crypto.randomUUID()`로 `hostToken`을 만들어 RPC에 넘기고, 현재 페이지 기준 `#/join?room=CODE` 링크를 만든다.
- `SupabaseRoomAdapter`는 빌드 플래그가 켜져 있고 QR을 처음 열 때만 동적 import한다. `MockRoomAdapter`는 E2E에서 실패·지연·만료를 재현하는 데 쓴다.
- 세션 저장(모두 `sessionStorage`, 탭을 닫으면 사라짐):
  - `classroom-court:v1:host-rooms`: `{ [code]: { hostToken, expectedCount, caseId, usedCaseIds, createdAt } }`
  - `classroom-court:v1:join-rooms`: `{ [code]: { voterId, anonNo, submittedCaseIds } }` — 선택지 값은 저장하지 않는다.
- `room` 쿼리는 `^[A-HJ-NP-Z2-9]{6}$`로 검사한 뒤에만 쓴다. 잘못된 코드는 요청하지 않고 오류 화면을 보여준다.

**교사 흐름 (`#/host?room=CODE`)**

1. 사건 카드에서 `[QR 투표 열기]`를 누르면 예상 인원(2~30, 기본 30)을 확인하는 대화상자를 띄운다. 확인하면 `createRoom` 후 호스트 세션을 저장하고 `#/host?room=CODE`로 이동한다.
2. 대기 화면: 큰 방 코드, 로컬 생성 QR(240px 이상, 여백 포함), 참여 링크 복사, `참여 N / M`, 사건 카드 미리보기, `[QR 접기]`/`[QR 펼치기]`, `[투표 마감]`, `[결과 공개]`, `[방 종료]`(공개 후).
3. 대기 중 2초마다 `tally`를 호출해 `joined`만 화면에 반영한다. **공개 전에는 반환된 `counts`를 DOM·상태 표시에 쓰지 않는다.** 탭이 숨겨지면 폴링을 멈추고 다시 보일 때 즉시 조회한다.
4. `[투표 마감]`은 확인 후 `close`를 호출한다. `[결과 공개]`는 `open`이면 "투표를 마감하고 결과를 공개할까요?"를 확인한 뒤 `reveal`을 호출한다. 성공하면 집계를 결과 화면에 표시하고 `court:<code>` 채널로 `reveal` 이벤트를 보낸다(데이터 없음). 오늘 토론 횟수를 한 번 기록한다.
5. 결과 화면의 `[같은 방에서 다음 사건]`은 아직 이 방에서 하지 않은 다음 사건을 골라 확인 후 `startCase`를 호출한다. 성공하면 `case-changed` 이벤트를 보내고 같은 코드·같은 QR로 새 사건 대기 화면이 된다. 사용한 사건은 `usedCaseIds`에 남기며, 24개를 모두 쓰면 새 방을 만들도록 안내한다.
6. `[방 종료]`는 확인 후 `close`를 호출하고 호스트 세션을 지운 뒤 홈으로 간다. 탭을 닫았다 다시 열면 호스트 토큰이 사라지므로 방을 이어서 관리할 수 없다는 점을 UI 도움말에 적는다(방은 24시간 뒤 자동 만료).
7. `#/host?room=CODE`를 새로고침해 세션에 호스트 토큰이 있으면 방 상태를 다시 불러와 이어 간다. 토큰이 없으면 `교사용 방 정보를 찾을 수 없어요`와 사건 카드 링크를 보여준다.

**학생 흐름 (`#/join?room=CODE`)**

1. 링크를 열면 코드를 검증하고, 세션에 참여 기록이 없으면 `voterId = crypto.randomUUID()`, `anonNo = (UUID 앞 8자리 16진수 % 30) + 1`을 만들어 저장한다. 화면에는 `교실 재판소 · 익명 07`처럼 표시한다.
2. `getPublicRoom`으로 방 상태를 확인한다.
   - `open`: 사건 카드(상황·질문·선택지·보류)를 보여준다. 생각 타이머는 적용하지 않는다. 이미 `submittedCaseIds`에 현재 사건이 있으면 카드 대신 제출 완료 화면을 보여준다.
   - `closed`: `투표가 마감됐어요. 결과를 기다려 주세요.`와 `참여 N / M`.
   - `revealed`: 학생용 결과 화면(그룹 분포·태그·양쪽 논거·토론 질문)을 보여준다. 본인 선택 배지는 없다.
   - `ROOM_EXPIRED`/`ROOM_NOT_FOUND`: `방이 만료됐어요. 선생님께 알려 주세요.`와 `[홈으로]`.
3. 선택지를 누르면 버튼을 즉시 잠그고 `submitVote`를 호출한다. 성공하면 `submittedCaseIds`에 현재 사건 ID를 넣고 `제출 완료! 결과는 선생님이 공개해요.`와 `참여 N / M`을 보여준다. 선택지 값·선택별 집계는 화면에 남기지 않는다.
4. 대기 중에는 3초 폴링과 `court:<code>` 채널 구독을 함께 쓴다. `reveal`, `case-changed`, `closed` 이벤트를 받거나 폴링에서 상태 변화를 보면 `getPublicRoom`을 다시 호출해 화면을 맞춘다. 이벤트 본문의 데이터는 믿지 않고 신호로만 쓴다.
5. 교사가 새 사건으로 바꾸면 `getPublicRoom`의 `case_id`가 바뀐다. `submittedCaseIds`에 새 사건 ID가 없으므로 새 카드에 투표할 수 있다.
6. 탭이 숨겨지면 폴링을 멈추고, 다시 보이거나 `online` 이벤트가 오면 즉시 재조회한다.

**QR·실시간**

- QR은 `qrcode`를 동적 import해 캔버스에 그린다. 외부 서비스 호출은 없다. QR을 읽을 수 없을 때를 대비해 같은 화면에 6자리 코드와 링크 복사 버튼을 크게 둔다.
- 실시간 채널 이름은 `court:<code>`, 이벤트는 `reveal`, `case-changed`, `closed` 세 가지이며 본문은 비운다. 채널은 즉시 공개 상태를 알리는 용도이고, 최종 상태는 항상 RPC 재조회로 확인한다.
- 채널 구독이 끊기면 재구독하고, 재구독에 성공하면 즉시 `getPublicRoom`을 호출한다. 폴링은 채널과 별개로 계속 돌아 broadcast가 실패해도 3초 안에 따라잡는다.

**실패·폴백**

| 상황 | 교사 | 학생 |
| --- | --- | --- |
| 네트워크 오류(생성·마감·공개·다음 사건) | 3초 뒤 1회 재시도. 실패하면 오류 배너와 `[다시 시도]`, `[손들기 모드로 계속하기]` | — |
| 네트워크 오류(참여·제출) | — | 3초 뒤 1회 재시도. 실패하면 배너와 `[다시 시도]`. 버튼은 다시 풀어 준다 |
| 폴링 2회 연속 실패 | 상단 배너 `실시간 연결이 불안정해요` + `[다시 시도]` + `[손들기 모드로 계속하기]` | 배너 `연결이 불안정해요. 다시 시도할게요` |
| 오프라인 | QR 열기 버튼 비활성 + `QR 투표는 인터넷 연결이 필요해요`. 진행 중이면 배너·폴백 | 배너, `online`이 되면 재조회 |
| 방 만료·없음 | `방이 만료됐어요` + `[손들기 모드로 계속하기]` | `방이 만료됐어요. 선생님께 알려 주세요.` + `[홈으로]` |
| 이미 마감·공개됨 | 상태를 다시 조회해 화면 동기화 | 상태를 다시 조회해 마감·결과 화면으로 전환 |

- 교사의 `[손들기 모드로 계속하기]`는 QR 화면을 닫고 같은 사건을 손들기 모드로 연다. 이미 모인 QR 표가 있으면 `QR 투표를 접고 손들기로 계속하면 지금까지 모인 표는 결과에 반영되지 않아요.`를 확인받는다. 서버 방은 닫기를 시도하되 실패해도 24시간 뒤 만료된다는 점을 안내한다.
- 재시도는 `withRetry(fn, { delayMs: 3000, retries: 1 })`로 통일한다. `ROOM_EXPIRED`, `ROOM_CLOSED`, `ROOM_REVEALED`, `CASE_ALREADY_USED` 같은 확정 오류는 재시도하지 않는다.
- Phase 1 경로(손들기·릴레이·혼자)는 Phase 2 오류와 무관하게 항상 동작한다.

### 6.3 Phase 2 완료 체크리스트

- [ ] 마이그레이션이 빈 프로젝트에 적용되고 `expires_at`·유일 제약·인덱스가 만들어진다.
- [ ] `anon`으로 두 테이블을 직접 `select`하면 실패한다.
- [ ] `host_token` 없이 `court_tally`, `court_close`, `court_reveal`, `court_start_case`를 호출하면 `HOST_AUTH_FAILED`이다.
- [ ] 공개 전 `court_public_room` 응답에 `counts` 키가 없고, 학생 화면 DOM에도 선택별 집계가 없다.
- [ ] 같은 `voterId`가 같은 사건에 다시 제출해도 `joined`가 늘지 않고 선택이 바뀌지 않는다.
- [ ] `closed`·`revealed` 뒤 새 투표는 `ROOM_CLOSED`/`ROOM_REVEALED`로 막힌다.
- [ ] 교사 공개 뒤 학생 화면이 broadcast 또는 3초 폴링으로 결과를 보여준다.
- [ ] 같은 방에서 다음 사건을 시작하면 같은 QR로 새 사건이 열리고, 이전 사건 표는 새 사건에 섞이지 않는다. 이미 표가 있는 사건은 다시 시작할 수 없다.
- [ ] 만료된 방은 모든 RPC가 `ROOM_EXPIRED`이고 정리 함수가 표와 함께 삭제한다.
- [ ] 두 대 이상 기기에서 생성→참여→제출→마감→공개→다음 사건을 확인했다.
- [ ] 네트워크를 끊었을 때 배너와 `[손들기 모드로 계속하기]`가 나타나고 손들기 흐름이 동작한다.

---

## 7. Phase 3 — 품질·배포

### 7.1 접근성·가독성

- **자동 점검**: `@axe-core/playwright`로 홈, 사건 카드, 그룹 결과, 혼자 결과, 설정 대화상자, 도움말, (Phase 2) 참여 화면을 검사해 심각·치명 위반 0건.
- **키보드 전용**: 마우스 없이 홈 → 카드 → 생각 타이머 건너뛰기 → 세 모드 각각 → 결과 → 논거 펼치기 → 토론 질문 → 다음 사건 → 설정·초기화까지 완료한다. 포커스 표시가 항상 보이고 순서가 시각 순서와 같다.
- **스크린리더 수동 점검**(VoiceOver+Safari 또는 NVDA+Chrome 중 1개 이상):
  - 화면 전환·결과 공개 요약이 한 번씩 읽힌다.
  - 타이머는 30·10·0초에만 읽히고 매초 읽지 않는다.
  - 릴레이 넘김 안내가 이전 사람의 선택을 절대 읽지 않는다.
  - 논거 펼치기·접기의 `aria-expanded`, 모드·필터의 `aria-pressed`가 상태와 맞다.
- **가독성**: 1920×1080 화면에서 `md`의 상황 24px, `xl`의 상황 36px 이상이 계산된다. 1080p 프로젝터 또는 큰 모니터에서 뒷줄 거리 가독성을 교사가 확인한다. 1280×720에서 `xl`도 가로 스크롤 없이 읽힌다.
- **확대·좁은 화면**: 브라우저 200% 확대와 320px 너비에서 가로 스크롤이 없다.
- **색·무늬**: A/B/보류를 흑백 또는 색각 이상 시뮬레이션으로 봐도 라벨·무늬·숫자로 구분된다. 텍스트 대비 4.5:1, 그래픽 대비 3:1 이상.
- **모션 줄이기**: OS 설정과 앱 설정 각각에서 결과 막대·타이머·카드 전환 애니메이션이 즉시 표시로 바뀐다.
- **터치**: 모든 조작 요소의 실제 경계 상자가 48×48px 이상인지 화면별로 확인한다.

### 7.2 성능·콘텐츠 QA

- `npm run check:bundle`: 초기 gzip 합계 200KB 이하. 초과 시 원인 청크를 기록하고 줄인 뒤 다시 측정한다.
- 배포 미리보기에서 외부 요청 0건, Phase 1 페이지 요청은 모두 같은 출처다.
- 3G 스로틀 첫 화면 1.5초 목표로 Lighthouse 측정값을 기록한다. 접근성 점수 90 이상, 성능은 목표 미달 시 병목(폰트 아님, JS 크기·렌더링)을 기록한다.
- 콘텐츠 QA 서명: 교사 1명 이상이 24개 카드의 논거 균형·비하 표현·실제 이름/사건·질문 방향·`teacherNote`를 확인한다.

### 7.3 배포·롤백

1. GitHub 저장소와 Pages를 준비하고, Actions에서 `npm ci` → `validate:cases` → `typecheck` → `test` → `build` → `check:bundle` → Pages 아티팩트 업로드·배포 순서로 실행한다. E2E는 별도 작업 또는 배포 전 단계로 둔다.
2. `BASE_PATH`를 저장소 하위 경로(예: `/<저장소>/`)로 넘겨 빌드한다. 배포 후 실제 URL은 Pages 설정에서 확인해 기록한다.
3. Phase 1 배포 확인: 홈, `#/case/c01` 새로고침, PWA 설치·오프라인, 서비스 워커 범위, 아이콘·manifest 200, CSP 콘솔 오류 0건.
4. Phase 2 배포는 마이그레이션 적용과 서버 점검을 마친 뒤 빌드 플래그를 켜서 같은 사이트에 올린다. 공개 클라이언트 설정만 빌드에 주입하고 서버 비밀 키는 저장소·클라이언트·문서에 남기지 않는다.
5. 롤백: 직전 배포 커밋을 다시 배포하거나 QR 빌드 플래그를 끈 Phase 1 빌드를 올린다. 서버 방은 24시간 안에 만료되고, Phase 1 기능은 서버 없이 계속 동작한다.

---

## 8. 테스트 계획

### 8.1 단위 테스트 (`tests/unit`)

| 파일 | 주요 케이스 |
| --- | --- |
| `tally.test.ts` | 0표 `empty`, 1~2표 퍼센트 없음, 일반 분포, 동률, 만장일치, 보류 다수, 태그 우선순위(동률+보류 다수, 만장일치+보류 0), 3/3/3 분할, 1표 차이, 0표 항목, 퍼센트 합 100, 음수·소수·비정수 입력은 `RangeError` |
| `cases.test.ts` | 같은 날짜 같은 카드, 날짜별 인덱스 분포, 잘못된 날짜 거부, 24개 범위 유지, 랜덤 직전 사건 제외, 후보 1개·0개 처리, 고정 `rng` 재현성, 이웃 사건 순환 |
| `validateCases.test.ts` | 실제 `cases.json`이 24개·c01~c24·카테고리 분포 통과, ID 중복, 개수 부족, 길이 초과/미달, 문장 수 위반, 논거 1개·4개, 선택지 1개·3개, 라벨 길이, 질문 순서 아님(중복), `teacherNote` 길이, 이메일·학교명·정답 암시 패턴, 여러 오류 동시 보고 |
| `relay.test.ts` | 인원 2 미만·30 초과 거부, 시작 시 `betweenVoters=true`, 넘김 중 투표 거부, 한 표씩 증가, 전원 완료 후 `canRevealRelay`, `그만 받기` 조건, 조기 종료 후 투표 거부, `nextRelayVoter`가 완료 후 거부, `counts` 합계와 `cast` 일치 |
| `timer.test.ts` | 10·20초 생각 타이머 만료, 0초 비활성, `endsAt` 기준으로 5초 지연 후에도 정확한 남은 초, 토론 타이머 일시정지·재개·초기화, 30·10·0초 알림이 한 번씩만, 10초 타이머에서 30초 알림 없음, 종료 상태 |
| `storage.test.ts` | 기본값, 손상 JSON·허용 값 이탈 복구, `seenIds` 중복 제거·100개 제한, `doneByDate` 31일 정리, `reducedMotion` 불리언 검증, 쓰기 예외 시 메모리 유지, 초기화, 정확히 두 키 |
| `retry.test.ts`(Phase 2) | 3초 뒤 1회 재시도, 확정 오류는 재시도 안 함, 최종 실패 오류 전달, 익명 번호 01~30, 방 코드 정규식 |

### 8.2 E2E (`tests/e2e`)

| ID | 시나리오 | 핵심 확인 | Phase |
| --- | --- | --- | --- |
| E2E-01 | 홈 | 오늘의 사건 표시·새로고침 유지, 카테고리 필터, 24개 목록, `봤음` 배지, 랜덤 사건 이동 | 1 |
| E2E-02 | 혼자 모드 | 타이머 건너뛰기 → A 선택 → `내 선택` 배지, 분포·퍼센트·가짜 인원 없음, 양쪽 논거·질문 표시 | 1 |
| E2E-03 | 손들기 모드 | `1/2/3`로 4표 입력, `−` 동작, 인원 상한, `R` 공개, 퍼센트 합 100·막대·태그 문구, 숨기기/다시 보기 | 1 |
| E2E-04 | 릴레이 모드 | 3명 설정 → 각 투표 뒤 넘김 화면, DOM에 이전 선택·개수 없음, 완료 후 공개, 결과는 3명 기준 | 1 |
| E2E-05 | 릴레이 조기 종료 | 2명 투표 후 `그만 받기` 확인 → 공개 가능, 참여 2명 결과는 개수만 | 1 |
| E2E-06 | 결과 태그 | 손들기로 동률(2:2), 만장일치(3:0), 보류 다수(1:0:2)를 각각 만들어 문구와 만장일치 첫 질문 강조 확인 | 1 |
| E2E-07 | 탐색·교사 도구 | `←/→` 순환, 미공개 표가 있을 때 확인 대화상자, `?` 도움말·Esc·포커스 복원, 글자 크기 3단계와 `xl` 상황 36px, 전체 화면 실패 처리 | 1 |
| E2E-08 | 타이머 | 가짜 시계로 생각 타이머 비활성→만료→활성, 건너뛰기, 토론 타이머 60초의 30·10·0초 알림, 일시정지·재개, 백그라운드 지연 보정 | 1 |
| E2E-09 | 저장·초기화 | 설정·진행 기록 새로고침 유지, `localStorage` 키 정확히 2개, 선택지 값 없음, 데이터 초기화 후 기본값·홈 이동 | 1 |
| E2E-10 | 오프라인·CSP | 프로덕션 빌드에서 서비스 워커 활성화 → 오프라인 새로고침 → 카드·투표 동작, 외부 요청 0건, 콘솔 CSP 오류 0건 | 1 |
| E2E-11 | 접근성·모션 | axe 심각·치명 0건, 키보드만으로 전체 흐름, 포커스 순서, 모션 줄이기에서 애니메이션 없음, 320px·200% 확대 가로 스크롤 없음 | 1·3 |
| E2E-12 | Phase 2 모의 실패 | 모의 어댑터로 생성/공개 실패 → 재시도 → `[손들기 모드로 계속하기]` → 손들기 화면 동작 | 2 |
| E2E-13 | Phase 2 실제 흐름(선택) | 로컬 Supabase 환경에서 교사 1 + 학생 2 컨텍스트: 생성 → QR 링크 입장 → 제출 → 중복 무시 → 공개 전 학생 DOM에 집계 없음 → 공개 → 두 학생 결과 표시 → 새로고침 후 결과 유지 → 다음 사건 → 이전 표 미혼입 | 2 |

### 8.3 수동·보안 점검

- **콘텐츠 QA**: §5.2 체크리스트로 24개 카드 전수 검토.
- **교실 환경**: 프로젝터·태블릿·휴대폰에서 실제 거리 가독성, 터치 크기, 한 손 조작 확인.
- **브라우저**: Chromium 외 WebKit(Safari 계열)·Firefox에서 핵심 흐름 스모크. iOS Safari에서 PWA 설치·오프라인 확인.
- **Phase 2 보안**: `supabase/sql/phase2_checks.sql`과 수동 REST 요청으로 §6.3의 권한 음성 테스트 수행. `anon` 키로 테이블 직접 조회, 남의 방 토큰 추측, 공개 전 집계 조회가 모두 실패해야 한다.
- **개인정보**: Phase 1 네트워크 탭 0건, `localStorage` 두 키, Phase 2 `sessionStorage`에 선택지 값이 없는지 확인.

### 8.4 테스트 결정성

- Playwright는 `locale: 'ko-KR'`, `timezoneId: 'Asia/Seoul'`로 실행하고, `page.clock`으로 날짜·시간을 고정한다(예: 2026-12-23 09:00 KST). 타이머 테스트는 `page.clock.install()`과 `fastForward()`를 쓴다.
- 단위 테스트는 `localDate`, `now`, `rng`를 주입해 실행 시각·환경에 의존하지 않는다.
- E2E는 가능한 한 접근성 역할·이름으로 요소를 찾는다. 테스트용 가짜 분포를 제품 코드에 넣지 않고 손들기 클릭으로 원하는 분포를 만든다.
- Phase 1 E2E는 외부 요청을 추적해 0건인지 확인한다. Phase 2 실제 환경 테스트는 환경이 없으면 건너뛰고, 모의 어댑터 테스트(E2E-12)는 항상 실행한다.

---

## 9. 리스크와 대응

| 리스크 | 영향 | 대응 |
| --- | --- | --- |
| 24개 카드의 논거 균형·연령 적합성 | 토론이 한쪽 편으로 흐르거나 부적절한 주제가 들어감 | 자동 검증 + 교사 QA 체크리스트 + 민감 카드 `teacherNote` 필수 목록 + 샘플 3개를 기준선으로 유지 |
| Vanilla DOM 전체 재렌더로 포커스·스크린리더 상태가 끊김 | 키보드 사용자가 카운트를 반복하기 어려움 | 구조 변경 때만 전체 렌더, 카운트는 부분 갱신, 전환 시 제목 포커스, 전용 E2E로 확인 |
| 타이머 백그라운드 지연 | 남은 시간이 실제와 어긋남 | `endsAt` 기준 계산, `visibilitychange` 재계산, 매초 알림 금지 |
| 릴레이 넘김 화면에 이전 선택이 남음 | 익명성·독립 판단 훼손 | `castRelayVote` 직후 활성 DOM 제거, 넘김 화면은 진행 인원만, E2E에서 DOM 전체 검사 |
| PWA 자동 새로고침이 수업 중 화면을 바꿈 | 집계·타이머 유실 | `registerType: 'prompt'`, 새 버전은 사용자가 누를 때만 적용 |
| 서비스 워커 캐시에 옛 콘텐츠가 남음 | 카드 수정이 반영되지 않음 | 빌드 해시 기반 사전 캐시, `cleanupOutdatedCaches`, 업데이트 안내 |
| `localStorage` 차단·손상 | 설정·기록 저장 실패 | 안전 래퍼, 예외 시 메모리 동작, 손상 데이터 항목별 기본값 |
| Phase 2 `anon` 악용·방 생성 스팸 | 요청 한도 소모 | 24시간 만료, 길이·형식 검증, 테이블 직접 접근 차단, 악용 시 속도 제한 추가 |
| 학생이 공개 전 집계를 조회 | 토론 왜곡 | 테이블 권한 회수, `court_public_room`은 `revealed`일 때만 집계 포함, `court_submit_vote`는 참여 수만 반환, 교사 화면도 공개 전 `counts` 미사용 |
| 30명 초과 학급의 QR 참여 | `N / M`이 `30 / 30`을 넘어 보임 | 표 제출은 막지 않고 실제 수를 표시. v1은 설계대로 30 상한이며, 필요하면 DB check·스테퍼·익명 번호 범위만 넓혀 확장 |
| Supabase 환경 미준비(Docker/프로젝트) | Phase 2 일정 지연 | 모의 어댑터로 UI·실패 흐름을 먼저 검증하고, 실제 환경 점검을 P2-C에 몰아서 한다. Phase 1 먼저 배포 |
| 글자 크기 `xl`에서 레이아웃 깨짐 | 프로젝터 가독성 저하 | 토큰 기반 크기, 960px 이하 1열, 1280×720·200% 확대 E2E, 고정 높이 금지 |
| 전체 화면 API 미지원 | 버튼 무반응 | 프로미스 거부를 잡아 상태 메시지로 안내 |
| 일정 초과 | 배포 지연 | Phase 1을 먼저 배포 가능한 상태로 만들고 Phase 2는 플래그로 분리. P1-C의 E2E는 핵심 흐름부터 우선 작성 |

---

## 10. 설계 문서에 역반영할 항목

구현을 시작하기 전에 또는 Phase 1·2 문서 갱신 시 `docs/design/classroom-court.md`에 반영할 내용이다. 이 계획은 설계 문서를 직접 수정하지 않는다.

| 설계 문서 위치 | 현재 내용 | 반영 제안 |
| --- | --- | --- |
| §7.6 URL 검증 | `^[A-Z2-9]{6}$`인데 "O/0/I/1 제외"라고 설명 | `^[A-HJ-NP-Z2-9]{6}$`로 수정해 생성 문자 집합과 맞춘다 |
| §6.3 스키마·RPC | `expected_count`, `court_public_room`, `court_close`, `court_start_case`, 정리 함수 권한, `closed` 전이 설명이 없음 | §6.1의 스키마·RPC 계약과 상태 전이를 반영한다. 학생 결과는 broadcast 데이터가 아니라 공개 후 `court_public_room` 재조회로 가져온다고 명시 |
| §3.2·§5.5 | `[투표 마감]`과 `[결과 공개]`, `closed` 뒤 `revealed`와 공개 뒤 `[방 종료]` 관계가 모호 | `open → closed → revealed`, `open → revealed`, `revealed → closed(종료)`로 정리하고, `closed`는 "공개 전 마감"임을 명시 |
| §4.6 카드 표 | c10이 디지털·AI로 분류 | `environment`(환경·공공)로 수정 |
| §6.4 런타임 상태 | 손들기 학급 인원, 릴레이 시작 전·전원 완료·조기 종료, 결과 `hidden`·`counted`, QR 상태가 없음 | 구현 상태 필드와 상태 이름을 반영하거나 "구현에서 확장" 주석을 단다 |
| §4.7 타이머 | 카드가 열리면 생각 타이머 시작이라고만 씀 | 릴레이는 사람마다 `준비됐어요` 뒤 시작, QR 학생 화면은 미적용임을 명시 |
| §5·§7.2 | 교사 방 화면 경로·세션 저장 키·구성 파일이 없음 | `#/host?room=CODE` 경로, `sessionStorage` 호스트·참여 기록, `room-panel.ts`·`join.ts`·마이그레이션 파일을 추가 |
| §3.1 결과 숨기기·혼자 결과 | 숨김 범위와 혼자 결과 레이아웃 설명이 부족 | 숨김은 그룹 결과의 분포·문구만 가리고 논거·질문은 유지. 혼자는 `내 선택` 배지+논거+질문만 표시 |
| §4.6 토론 질문 | 두 질문의 순서 규칙이 없음 | `[0]` 관점 전환·기준, `[1]` 조건·규칙 변경으로 순서를 정하고 만장일치 강조는 `[0]`에 적용한다고 명시 |
| §3.1·§4.5 오늘 횟수 | 어떤 순간에 세는지 없음 | 결과가 처음 보일 때 페이지 세션에서 사건당 1회로 정의 |

---

## 11. 첫 착수 순서

1. **P0**: `git init`, Vite+TS 스캐폴드, 스크립트·토큰·테스트 설정을 만든다.
2. **P1-A 도메인**: `types.ts` → `tally.ts` → `cases.ts` → `relay.ts` → `timer.ts` → `copy.ts` 순으로 구현하고 각 모듈 테스트를 함께 작성한다.
3. **P1-A 콘텐츠**: 검증 규칙을 먼저 코드로 고정한 뒤 c01~c24를 작성한다. 샘플 c01·c04·c05를 검증하고 나머지 21개를 쓴다. 교사 QA를 병행한다.
4. **P1-B 저장·상태**: `storage.ts`, `store.ts`, `router.ts`, `dialogs.ts`를 붙인다.
5. **P1-B 화면**: 홈 → 사건 카드 → 혼자 → 손들기 → 릴레이 → 결과·논거 → 설정·도움말 순으로 만든다.
6. **P1-B 입력**: `keyboard.ts`, 포커스 이동, 라이브 리전을 연결하고 단축키 E2E를 작성한다.
7. **P1-C 마감**: PWA·CSP·번들 검사·오프라인 E2E·접근성 1차 점검을 통과해 Phase 1을 배포 가능 상태로 만든다.
8. **P2-A**: Supabase 마이그레이션·RPC·권한을 만들고 SQL 음성 테스트를 통과시킨다.
9. **P2-B**: 어댑터 → 교사 방 화면 → 학생 참여 화면 → QR → broadcast·폴링 → 재시도·폴백 순으로 연결한다.
10. **P2-C → P3**: 다중 기기 검증, 접근성·가독성·성능·콘텐츠 QA, GitHub Pages 배포와 배포 URL 점검으로 마무리한다.
