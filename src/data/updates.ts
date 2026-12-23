export type UpdateEntry = {
  date: string;
  entries: string[];
};

/**
 * Kept in sync with docs/UPDATELOG.md. The home page shows this list in the
 * "업데이트 내역" dialog, in chronological order from the first day.
 */
export const UPDATES: UpdateEntry[] = [
  {
    date: '2026-12-23',
    entries: [
      "교실 재판소 설계 문서를 작성했습니다. 손들기·릴레이·혼자 모드, 결과 집계 규칙, 24개 사건 카드, QR 실시간 투표 구성을 정리했습니다.",
      '구현 계획 문서를 작성했습니다. Phase 1 정적 앱, Phase 2 QR 실시간 투표, Phase 3 품질·배포의 작업 순서와 완료 기준을 정리했습니다.',
      '웹 앱을 구현했습니다. 홈의 오늘의 사건과 24개 사건 목록, 사건 카드, 손들기·릴레이·혼자 투표, 결과 분포와 양쪽 논거, 토론 질문, 타이머, 설정, 키보드 단축키, 오늘의 진행 기록을 사용할 수 있습니다.',
      '첫 방문 뒤 인터넷 없이도 쓸 수 있도록 오프라인(PWA)을 지원하고, 24개 사건 카드 검증과 단위·E2E 테스트를 추가했습니다.',
      '선택 기능인 QR 실시간 교실 투표를 추가했습니다. Supabase를 연결해 빌드하면 교사가 방을 만들고 학생이 QR로 익명 투표하며, 교사가 결과를 공개할 때 학생 화면에도 함께 나타납니다.',
      'Phase 2 백엔드를 Firebase로 전환하는 계획을 정리했습니다. Firestore, Cloud Functions, App Check, Cloud Scheduler로 실시간 방·익명 투표·결과 공개·24시간 정리를 구성하고, 기존 Supabase 구현은 초기 프로토타입으로 표시했습니다.',
      'GitHub Pages 배포를 연결했습니다. https://wbmaker2.github.io/classroom-court/ 에서 QR 기능이 꺼진 기본 모드를 바로 사용할 수 있습니다.',
    ],
  },
  {
    date: '2026-12-24',
    entries: [
      '사건 카드를 36개로 늘렸습니다. 카테고리와 연령대를 고르게 채우고, 36개 카드에 교과·주제·수업 목표 메타데이터를 붙였습니다.',
      '수업 도구를 추가했습니다. 주제별 수업 코스 6개, 내 수업 순서 편집, 논거를 읽은 뒤 다시 투표하고 1·2차 분포를 비교하는 기능, 토론 진행 템플릿 타이머(기본·모둠 배심·찬반 입론), 토론 말틀, 생각 정리 질문, 활동지 인쇄, 읽어주기(TTS)를 사용할 수 있습니다.',
      '교실 안전과 발표를 보강했습니다. 발표 모드(P, Esc 종료), 미공개 표가 있을 때 새로고침·탭 닫기 경고, QR 방 관리 권한의 선택적 기기 저장, 익명 기기 기록 24시간 유지를 추가했습니다.',
      'QR 실시간 투표 백엔드를 Firebase로 전환했습니다. Cloud Firestore, Cloud Functions v2, App Check, Cloud Scheduler 구성과 실시간 공개 상태 구독, 네 단계 방 상태를 적용했고 Firebase 에뮬레이터 통합 테스트를 통과했습니다. 기본 빌드에서는 QR 관련 화면과 Firebase 코드를 번들·선캐시에서 제외합니다.',
      '운영 문서와 품질 도구를 정리했습니다. 코드 MIT·콘텐츠 CC BY-NC-SA 4.0 라이선스, 피드백 이슈 템플릿, Firebase 설정 안내, 함수 타입 검사와 에뮬레이터 검증을 추가했습니다. GitHub Pages에 배포해 36개 사건 카드와 수업 코스 6개가 배포 주소에서 동작하는 것을 확인했습니다.',
    ],
  },
];
