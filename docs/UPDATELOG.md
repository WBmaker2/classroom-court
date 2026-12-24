# 업데이트 내역

## 2026-12-24

- 교실 재판소 2차 개선을 구현했습니다. 구현 계획은 `docs/plans/classroom-court-improvements-plan.md`에 정리했습니다.
  - 사건 카드를 24개에서 36개로 늘리고, 36개 카드에 교과·주제·수업 목표 메타데이터와 교사 검토 전 상태를 붙였습니다.
  - 주제별 수업 코스 6개, 내 수업 순서(플레이리스트) 편집·저장, 논거 읽고 다시 투표하기와 1·2차 분포 비교, 토론 진행 템플릿 타이머, 토론 말틀, 생각 정리 질문, 활동지 인쇄, 읽어주기를 추가했습니다.
  - 발표 모드(P, Esc 종료), 새로고침·탭 닫기 경고, QR 방 관리 권한 선택 저장, 익명 기기 기록 24시간 유지를 추가했습니다.
  - QR 실시간 투표 백엔드를 Supabase 초안에서 Firebase(Firestore, Cloud Functions v2, App Check, Cloud Scheduler)로 전환하고 Supabase 코드·마이그레이션을 제거했습니다. 기본 빌드에서는 QR 관련 화면과 네트워크 연결을 끄고 Firebase 코드를 번들·선캐시에서 제외합니다.
  - Firebase 에뮬레이터 통합 테스트(96개 검증), 함수 단위 테스트, 확장된 사건 카드·도메인 단위 테스트를 추가했습니다.
  - 코드는 MIT, 사건 카드와 문서 콘텐츠는 CC BY-NC-SA 4.0 라이선스로 정하고, 피드백 이슈 템플릿과 Firebase 설정 안내를 추가했습니다.
  - GitHub Pages(<https://wbmaker2.github.io/classroom-court/>)에 배포하고, 배포 URL에서 36개 사건 카드·주제별 수업 코스 6개·업데이트 내역 표시를 확인했습니다. GitHub Actions에서 함수 타입 검사·단위 테스트와 Firebase 에뮬레이터 통합 테스트도 통과했습니다.
- 교사 Google 로그인·관리자 페이지·사용 권한 요청을 추가하고 실제 Firebase 환경에 연결했습니다.
  - 실제 Firebase 프로젝트(`classroom-court-wbmaker2`)에 Blaze 요금제를 연결하고 Google 로그인, App Check(reCAPTCHA Enterprise, Firestore 강제 적용 포함), Firestore, Cloud Functions v2(Callable 7개 + 예약 정리 1개), 보안 규칙·색인을 배포했습니다.
  - 관리자 페이지(`#/admin`)에서 관리자(`ketarou85@gmail.com`)가 등록 교사를 직접 등록·삭제하고, 교사의 사용 권한 요청을 승인·거절할 수 있습니다.
  - 등록되지 않은 교사가 Google 로그인을 하면 “관리자에게 사용 권한을 요청하겠습니까?” 알림을 보여주고, 요청을 누르면 요청이 접수되며 `ketarou85@gmail.com` 앞으로 “교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.” 내용이 담긴 메일 작성 창이 열립니다. 요청 화면에서 Gmail 또는 메일 앱으로 다시 열 수 있습니다.
  - 등록된 교사만 홈·사건 카드·QR 방 기능을 사용할 수 있고, 학생 QR 참여 화면은 로그인 없이 유지됩니다. 방 생성·호스트 조작은 서버(Functions)에서도 교사·관리자만 허용합니다.
  - Cloud Billing 예산 알림을 설정했습니다. `classroom-court-wbmaker2` 프로젝트만 집계하는 월 10,000원(KRW) 예산으로, 실제 지출 50%·90%·100%와 예상 지출 100%에 도달하면 결제 계정 관리자·사용자에게 알림이 발송됩니다.
  - Firebase 에뮬레이터 통합 테스트를 151개 검증으로 늘려 인증·권한 요청·승인·거절·권한 삭제·QR 방 흐름을 확인했고, 브라우저에서 교사 로그인·권한 요청·관리자 승인·삭제·QR 방 흐름을 점검했습니다.

## 2026-12-23

- 교실 재판소 — 30초 판정 토론 설계 문서 초안을 `docs/design/classroom-court.md`에 작성했습니다.
  - 손들기·릴레이·혼자 모드, 결과 집계 규칙, 24개 사건 카드 초안, 선택적 QR 실시간 투표 구성을 정리했습니다.
- 교실 재판소 구현 계획을 `docs/plans/classroom-court-implementation-plan.md`에 작성했습니다.
  - Phase 1 정적 앱, Phase 2 QR 실시간 투표, Phase 3 품질·배포의 작업 순서, 파일 구조, 테스트, 완료 기준을 정리했습니다.
  - 구현 기본값과 설계 문서에 다시 반영할 항목도 함께 적었습니다.
- 교실 재판소 웹 앱을 구현했습니다.
  - 홈의 오늘의 사건·카테고리 필터·24개 사건 목록·랜덤 사건·오늘 토론 횟수, 사건 카드, 손들기·릴레이·혼자 투표, 결과 분포·양쪽 논거·토론 질문, 타이머, 설정, 키보드 단축키, 진행 기록을 사용할 수 있습니다.
  - 24개 사건 카드를 새로 작성하고 길이·문장 수·논거 수·선택지·금칙 표현을 검사하는 `validate:cases`를 추가했습니다.
  - 첫 방문 뒤 인터넷 없이 동작하는 오프라인(PWA) 기능과 엄격한 콘텐츠 보안 정책(CSP), 초기 전송량 검사 스크립트를 넣었습니다.
  - 선택 기능인 QR 실시간 교실 투표를 추가했습니다. Supabase를 연결해 빌드하면 교사가 방을 만들고 학생이 QR로 익명 투표하며, 결과 공개·같은 방 다음 사건·손들기 폴백을 사용할 수 있습니다. 기본 빌드에서는 QR 기능이 빠지고 서버 없이 동작합니다.
  - Vitest 단위 테스트 69개와 Playwright E2E 테스트 16개를 추가했고, 브라우저에서 홈·세 가지 투표 모드·결과·설정·오프라인·접근성(axe)을 확인했습니다.
  - 실행 방법과 QR 기능 설정은 `README.md`에 정리했습니다.
- Phase 2 백엔드를 Supabase에서 Firebase로 전환하는 계획을 `docs/plans/classroom-court-firebase-backend-plan.md`에 작성했습니다.
  - Cloud Firestore, Cloud Functions v2 Callable, App Check, Cloud Scheduler 구성과 `open → closed → revealed → ended` 방 상태, 실시간 `publicRooms` 구독, 보안 규칙, 만료 정리, 테스트·전환 절차를 정리했습니다.
  - 기존 Supabase 구현은 초기 프로토타입(레거시)으로 표시하고, 기본 빌드에서는 QR 기능을 끈 상태를 유지합니다.
- GitHub Pages 배포 워크플로를 추가하고 `https://wbmaker2.github.io/classroom-court/`에 배포했습니다.
  - 저장소: `https://github.com/WBmaker2/classroom-court` (공개)
  - `main` 브랜치 푸시 시 사건 카드 검증·타입 검사·단위 테스트·번들 예산 검사를 통과한 빌드를 `/classroom-court/` 경로로 배포합니다.
