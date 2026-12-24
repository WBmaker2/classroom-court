# 교실 재판소 2차 개선 구현 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-24 |
| 기준 | 1차 개선 방향 제안(2026-12-23), `docs/plans/classroom-court-firebase-backend-plan.md` |
| 대상 | Phase 1 교실 UX·교수학습 도구·콘텐츠 확장 + Phase 2 Firebase 백엔드 구현 + 품질·운영 |
| 원칙 | 정답·점수·랭킹·실명·자유 입력·학생 분석 도구 없음. 기본 빌드는 서버 없이 오프라인 동작 |

---

## 1. 이번 구현 범위

### 1.1 구현하는 것

| 영역 | 항목 |
| --- | --- |
| A. 교실 안전·발표 | 미공개 표가 있을 때 새로고침·탭 닫기 경고, **발표 모드**(`P`, 발표용 글자 크기·크롬 숨김, `Esc` 종료), QR 방 관리 권한 선택적 기기 저장(24시간) |
| B. 수업 흐름 | **수업 코스(시리즈)**, **내 수업 순서(플레이리스트)** 편집·시작, 결과의 **논거 읽고 다시 투표(2차 투표)** 와 1·2차 분포 비교, **토론 진행 템플릿 타이머**(기본 흐름·모둠 배심·찬반 입론) |
| C. 토론·표현 | **토론 말틀**, **생각 정리(성찰) 질문**, **활동지 인쇄**(A4 1장, 인쇄 전용 스타일), **읽어주기(TTS, Web Speech API, 기본 꺼짐)** |
| D. 콘텐츠 | 사건 카드 24개 → **36개**(c25~c36, 카테고리·연령대 균형), 교과·주제·수업 목표 메타데이터, 주제별 수업 코스 6개(각 4사건), 검증 규칙 36개 대응 |
| E. Firebase 백엔드 | `functions/`(Callable 6 + 예약 정리 1), `firestore.rules`, `firebase.json`, `firebase-room.ts` 어댑터, 실시간 `publicRooms` 구독, 4단계 상태, App Check 코드·CSP, 교사 기기 저장 옵션, 익명 기기 ID를 방 단위 24시간 저장해 탭 재진입 재투표 방지, Supabase 프로토타입 제거 |
| F. 품질·운영 | Firebase 에뮬레이터 통합 테스트 스크립트, E2E·CI 보강, 라이선스(코드 MIT / 콘텐츠 CC BY-NC-SA 4.0), 피드백 이슈 템플릿, README·업데이트 내역·설계/계획 문서 정합성 |

### 1.2 이번에 코드로 할 수 없어 별도로 남기는 것

| 항목 | 이유 | 준비된 것 |
| --- | --- | --- |
| 교사 파일럿·실제 학급 관찰 | 사람이 실제 수업에서 사용해야 함 | 테스트 체크리스트, 피드백 이슈 템플릿 |
| 콘텐츠 교사 검토 서명 | 신규 12개 카드의 문맥·연령 적합성 검토는 사람 몫 | 자동 검증, 검토 상태 `pending` 메타데이터 |
| Firebase Blaze 요금제·실제 프로젝트·App Check 키 등록·실제 기기 스테이징 | 계정·결제·도메인 설정 권한 필요 | 함수·규칙·에뮬레이터 테스트, 배포 명령, 환경 변수 예시 (2026-12-24 후속: 실제 프로젝트 배포·교사 Google 로그인·관리자 페이지 완료, `classroom-court-teacher-access-plan.md`) |
| QR 2차 투표 | 실시간 백엔드 계약을 1차 범위(익명 분포)로 유지 | 2차 투표는 손들기·릴레이·혼자 모드에서 제공 |
| 교사 커뮤니티 카드 공유·다국어 UI 전체 번역 | 별도 검수·번역·운영 정책 필요 | 읽어주기(TTS), 로컬 수업 순서·코스로 대체 |

---

## 2. 구현 순서

1. **계획 문서·데이터 기반**: 이 문서, 36개 카드·검증기, 교과 메타, 시리즈·말틀·진행 템플릿·성찰 질문 데이터.
2. **Firebase 서버**: `functions/` 패키지, 함수 7개, 규칙, 에뮬레이터 설정 → 에뮬레이터 통합 테스트.
3. **Firebase 클라이언트**: `firebase-room.ts`, QR 방/참여 화면 실시간 구독 전환, 세션(익명 기기·교사 저장) 정책, CSP·env, Supabase 코드 제거.
4. **교실 UX**: 발표 모드, 이탈 경고, 수업 코스·플레이리스트, 2차 투표·비교, 진행 템플릿 타이머, 말틀·성찰·활동지·읽어주기.
5. **홈·문서·운영**: 홈 코스/순서 UI, 라이선스·이슈 템플릿·README·업데이트 내역, CI 보강.
6. **검증**: `npm run check`, Firebase 에뮬레이터 테스트, 빌드(기본·Firebase)·CSP·번들, ego 브라우저 수동 QA(데스크톱·모바일·발표 모드·오프라인), axe, 커밋·푸시·Pages 배포.

---

## 3. 상세 설계

### 3.1 안전·발표 모드

- **이탈 경고**: `case-view.ts`의 미공개 표(손들기 합계 > 0, 릴레이 시작 후 공개 전)와 `room-panel.ts`의 진행 중 방(`open`/`closed`)에 `beforeunload`를 건다. 내부 라우팅은 기존 확인 대화상자 유지.
- **발표 모드**: `html[data-presenting="true"]` + `#presentation-exit` 버튼. 앱 바·푸터·보조 UI를 숨기고 본문 최대 폭을 넓히며 토큰을 `xl` 값으로 올린다. `P`로 토글, `Esc`로 종료(대화상자가 열려 있지 않을 때). 전역 단축키 도움말에 추가.
- **QR 교사 방 저장**: `[QR 투표 열기]` 영역에 “이 기기에 방 관리 권한 저장(24시간)” 체크(기본 해제). 켜면 호스트 기록을 `localStorage`에, 아니면 기존처럼 `sessionStorage`에 둔다. 종료·만료·인증 실패 시 두 저장소에서 모두 삭제.

### 3.2 수업 코스·플레이리스트

- `src/data/series.ts`: 6개 코스(디지털 예절, AI·미디어 리터러시, 학급 규칙, 현명한 소비, 환경·공공, 관계와 말), 각 4개 사건 ID.
- 저장: `classroom-court:v1:playlist` = `{ ids: string[] }` (최대 12개, 중복 금지). 데이터 초기화 대상.
- 홈: “주제별 수업 코스” 카드(코스 설명 + 사건 목록 + `이 코스로 수업 시작`)와 “내 수업 순서” 영역(`순서 편집`, `수업 시작`, `비우기`).
- 순서 편집 대화상자: 전체 사건 추가/빼기, 위로/아래로 이동, 최대 12개.
- 사건 화면: 현재 사건이 플레이리스트에 있으면 결과의 `[다음 사건]`이 다음 순서 사건으로 이동한다. 마지막이면 일반 다음 사건.
- 시리즈로 시작하면 플레이리스트를 해당 코스로 교체하고 첫 사건으로 이동한다.

### 3.3 2차 투표와 비교

- 대상: 손들기·릴레이·혼자 모드. QR 실시간은 제외.
- 1차 결과 화면에 `[논거 읽고 다시 투표]` 버튼. 누르면 같은 사건·같은 모드로 투표 단계를 다시 시작한다(집계 초기화, 생각 타이머 재시작, 오늘 토론 횟수는 늘지 않음).
- 2차 결과에는 **1차 vs 2차 비교** 블록을 먼저 보여준다.
  - 그룹: 참여 수·선택별 개수·(3명 이상) 퍼센트와 증감(`+N명`, `-N명`, `변화 없음`). “생각이 달라졌나요? 달라지지 않아도 괜찮아요.”
  - 혼자: `1차 A · 장난 → 2차 B · 괴롭힘` 또는 “같은 판정을 유지했어요.”
- 2차 결과의 `[논거 읽고 다시 투표]`는 노출하지 않는다(최대 2회).
- 개인별 변화는 저장하지 않는다. 그룹 비교는 현재 화면 메모리의 1차 집계 스냅샷만 사용한다.

### 3.4 토론 진행 템플릿 타이머

- `src/domain/flow.ts` 순수 데이터·계산, `src/ui/flow-timer.ts` 컴포넌트.
- 프리셋:
  - **기본 흐름**: 생각 정리 1분 → 짝·모둠 나눔 2분 → 전체 나눔 1분
  - **모둠 배심**: 배심 논거 고르기 1분 → 배심 토론 2분 → 배심 발표 1분 → 전체 정리 30초
  - **찬반 입론**: 찬성 입론 1분 → 반대 반론 1분 → 찬성 최종 30초 → 반대 최종 30초 → 정리 30초
- 현재 단계·남은 시간·다음 단계 안내, 시작/일시정지/계속/다음 단계/처음부터. 단계 전환 시 30·10·0초 알림 규칙 재사용. 결과 화면의 기존 단일 토론 타이머는 유지하고, 진행 템플릿은 `[토론 진행]` 접이식 영역에 둔다.

### 3.5 말틀·성찰·활동지·읽어주기

- **말틀**(`src/data/talkFrames.ts`): 의견·근거·반대·변화 4묶음 × 3문장. 결과 화면(그룹·혼자·QR·교사)에 `[토론 말틀]` 접이식으로 표시.
- **성찰 질문**(`src/data/talkFrames.ts`의 `REFLECTION_PROMPTS`): “가장 설득력 있었던 반대 논거는?”, “내 생각이 바뀌었다면 무엇 때문인가?”, “아직 궁금한 점은?” 결과와 활동지에 표시.
- **활동지 인쇄**(`src/ui/worksheet.ts`): 사건 제목·질문·선택지, 1차/2차 판정 체크칸, 반대 논거, 바뀐 생각, 성찰 질문, 말틀 2개를 담은 A4 1장. `window.print()` + `@media print`에서 `#print-root`만 표시. 결과·교사 화면에서 인쇄 가능.
- **읽어주기**(`src/ui/tts.ts`): Web Speech API 지원 브라우저에서만 `[읽어주기]` 버튼 표시. 사건 상황+질문을 `ko-KR`로 읽고, 다시 누르면 정지. 화면 전환 시 정지. 외부 요청 없음.

### 3.6 콘텐츠 36개·메타데이터

- c25~c36 추가. 목표 분포:
  - 카테고리: 학급생활 7, 우정·관계 7, 소비·경제 7, 디지털·AI 8, 환경·공공 7
  - 연령대: 초등 고학년 14, 중등 14, 고등 8
- 신규 카드도 기존 검증(80~220자 상황, 2~4문장, 선택지 2~12자, 논거 2~3개, 질문 2개, 금칙 패턴)을 통과해야 한다. 모두 `teacherNote` 포함.
- `src/data/curriculum.ts`: 36개 카드의 교과 태그, 주제 태그, 수업 목표, 검토 상태(`pending`). UI에는 교과·주제 칩과 수업 목표만 노출하고, 교사 검토 전 상태를 완료로 표시하지 않는다.
- 검증기·테스트 기대값을 36개(c01~c36)로 갱신.

### 3.7 Firebase 백엔드 구현

- `functions/` 독립 npm 패키지(TypeScript, CommonJS 빌드, Node 22):
  - `court_createRoom`, `court_submitVote`, `court_close`, `court_reveal`, `court_startCase`, `court_endRoom`, `cleanupExpiredRooms`.
  - `asia-northeast3`, `maxInstances` 제한, 호스트 토큰 salt+SHA-256 + 상수 시간 비교, 트랜잭션, 만료 차단.
  - `enforceAppCheck`는 프로덕션에서 켜고 Functions 에뮬레이터에서만 자동 해제(`FUNCTIONS_EMULATOR`).
- `firestore.rules`: `publicRooms/{code}` 단건 `get`만 만료 전 허용, `list`·쓰기·다른 경로 전면 거부.
- `firebase.json`·`firestore.indexes.json`·`.firebaserc`(기본 `demo-classroom-court`, 실제 프로젝트는 `firebase use <id>`).
- 클라이언트:
  - `src/realtime/firebase-room.ts`: `watchPublicRoom`(`onSnapshot`), Callable 6개, 에뮬레이터 연결 옵션, App Check 초기화(사이트 키가 있을 때).
  - `room-panel.ts`·`join.ts`: 폴링·broadcast·수동 refresh 제거, 구독 스냅샷 중심. `ended` 상태 별도 화면. 실패 시 재시도·손들기 폴백 유지.
  - 익명 기기 ID: `classroom-court:v1:join-rooms`를 `localStorage`에 방 코드별로 두고 `expiresAt` 24시간으로 정리해 탭을 닫았다 열어도 같은 `voterId`를 쓴다. 선택 값은 저장하지 않는다.
  - 제거: `src/realtime/supabase-room.ts`, `supabase/`, `@supabase/supabase-js`.
  - CSP(QR 빌드): Firebase Functions·Firestore·App Check·reCAPTCHA에 필요한 출처만 추가. 기본 빌드는 `connect-src 'none'` 유지.
- 에뮬레이터 통합 테스트 `scripts/test-firebase-emulator.mjs`: Functions+Firestore(+Auth) 에뮬레이터에서 함수 계약·권한·규칙·재시도·만료 차단 확인(교사 인증 확장 후 151개 검증). 만료 문서 삭제 스케줄 함수는 Blaze·Cloud Scheduler 배포 영역입니다.

### 3.8 품질·운영

- CI: 기존 검증에 `functions` 타입 검사·단위 테스트(별도 스크립트)와 Playwright 핵심 스모크를 추가할 수 있도록 스크립트 정비. GitHub Pages 배포는 기본 빌드(QR 꺼짐) 유지.
- 라이선스: 코드 `MIT`(`LICENSE`), 콘텐츠 카드·문서 `CC BY-NC-SA 4.0`(`LICENSE-CONTENT`).
- 피드백: `.github/ISSUE_TEMPLATE/feedback.yml`(학생 개인정보 작성 금지 안내), README에 의견 링크.
- 문서 갱신: README, 설계 문서의 Phase 2 Firebase 반영, 구현 계획 레거시 표시, Firebase 계획 진행 상태, `docs/UPDATELOG.md`, 앱 홈 업데이트 내역.

---

## 4. 완료 기준

- [x] `npm run check` 통과(36개 카드 검증, 타입 검사, 단위 테스트, 빌드, 번들 예산)
- [x] `npm --prefix functions run build` 및 함수 단위 테스트 통과
- [x] Firebase 에뮬레이터 통합 테스트 통과(생성·제출·중복 방지·권한·마감·공개·다음 사건·종료·만료 차단·규칙, 96개 검증)
- [x] 기본 빌드: `connect-src 'none'`, Firebase 청크 제외, 선캐시에서 QR 청크 제외, 초기 번들 200KB 이하 (오프라인 E2E 시나리오는 테스트에 유지)
- [x] Firebase 빌드: CSP에 필요한 Firebase 출처만 포함, 빌드 성공
- [x] 발표 모드·플레이리스트·2차 투표·진행 템플릿 타이머·말틀·활동지·읽어주기·이탈 경고 동작 확인
- [x] 홈 업데이트 내역에 2026-12-24 변경 사항 표시
- [x] 배포 후: 커밋·푸시 후 GitHub Pages 배포 성공 및 배포 URL에서 핵심 흐름 확인 (2026-12-24, 실행 [51452225691](https://github.com/WBmaker2/classroom-court/actions/runs/51452225691), <https://wbmaker2.github.io/classroom-court/>에서 36개 카드·수업 코스 6개·업데이트 내역 12개 항목·사건 36 카드 표시 확인)

> 2026-12-24 검증 기록: `npm run check`(36개 카드 검증, 타입 검사, 단위 테스트 77개, 빌드, 번들 예산 68.4KB/200KB) 통과. Functions 타입 검사·단위 테스트 5개·빌드 통과. Firebase 에뮬레이터 통합 테스트 96개 통과. 기본 빌드 `connect-src 'none'`, Firebase 청크 미포함, 선캐시 17개. Firebase 빌드 CSP에 Firestore·Functions·App Check 출처 포함. ego-browser로 홈·수업 코스·플레이리스트·사건 카드·2차 투표/비교·진행 템플릿·활동지·발표 모드·읽어주기·QR 방 생성/참여/공개/다음 사건/종료를 확인했습니다(에뮬레이터 포함).
>
> 2026-12-24 후속: 교사 Google 로그인·관리자 페이지·사용 권한 요청을 추가하고 실제 Firebase 프로젝트(`classroom-court-wbmaker2`, Blaze·App Check·Functions·규칙)와 GitHub Pages에 배포했습니다. 이후 단위 테스트 82개, Functions 단위 테스트 6개, 에뮬레이터 통합 테스트 151개(비용 최적화 후 179개) 검증으로 늘었습니다. 상세는 [`classroom-court-teacher-access-plan.md`](classroom-court-teacher-access-plan.md), [`classroom-court-cost-optimization-plan.md`](classroom-court-cost-optimization-plan.md)에 있습니다. 교사 파일럿·콘텐츠 교사 검토는 여전히 수동 항목입니다.
