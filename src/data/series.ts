export type LessonSeries = {
  id: string;
  title: string;
  description: string;
  caseIds: [string, string, string, string];
};

export const LESSON_SERIES: LessonSeries[] = [
  {
    id: 'digital-etiquette',
    title: '디지털 예절 4종',
    description: '사진 동의, 게임 계정, 공용 기기까지 온라인에서 서로를 존중하는 기준을 이어서 토론합니다.',
    caseIds: ['c01', 'c15', 'c33', 'c34'],
  },
  {
    id: 'ai-media',
    title: 'AI·미디어 리터러시 4종',
    description: 'AI를 도구로 쓰는 범위와 출처·검색·번역의 책임을 차례로 살펴봅니다.',
    caseIds: ['c04', 'c19', 'c24', 'c32'],
  },
  {
    id: 'classroom-rules',
    title: '학급 규칙 4종',
    description: '숙제, 모둠 역할, 다수결, 교실 안전까지 스스로 규칙을 만들며 토론합니다.',
    caseIds: ['c02', 'c07', 'c20', 'c26'],
  },
  {
    id: 'consumer',
    title: '현명한 소비 4종',
    description: '용돈, 빌린 돈, 자동 결제, 중고 거래의 선택을 기준 있게 살펴봅니다.',
    caseIds: ['c03', 'c09', 'c29', 'c31'],
  },
  {
    id: 'environment-public',
    title: '환경·공공 4종',
    description: '급식실, 분리수거, 공원, 축제 부스에서 공공의 규칙과 책임을 이야기합니다.',
    caseIds: ['c05', 'c12', 'c17', 'c36'],
  },
  {
    id: 'relationships',
    title: '관계와 말 4종',
    description: '비밀, 초대, 험담, 농담의 경계를 살피며 서로를 존중하는 말을 연습합니다.',
    caseIds: ['c06', 'c08', 'c13', 'c28'],
  },
];

export function getSeries(id: string): LessonSeries | undefined {
  return LESSON_SERIES.find((series) => series.id === id);
}
