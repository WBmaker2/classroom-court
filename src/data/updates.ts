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
];
