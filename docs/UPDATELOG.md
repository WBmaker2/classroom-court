# 업데이트 내역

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
