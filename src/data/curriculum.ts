export type CurriculumSubject = 'moral' | 'korean' | 'social' | 'science' | 'creative';

export const SUBJECT_LABELS: Record<CurriculumSubject, string> = {
  moral: '도덕',
  korean: '국어',
  social: '사회',
  science: '과학',
  creative: '창체',
};

export type CaseReviewStatus = 'pending' | 'reviewed';

export type CaseMeta = {
  subjects: CurriculumSubject[];
  topics: string[];
  lessonGoal: string;
  reviewStatus: CaseReviewStatus;
};

const M = (subjects: CurriculumSubject[], topics: string[], lessonGoal: string): CaseMeta => ({
  subjects,
  topics,
  lessonGoal,
  reviewStatus: 'pending',
});

export const CASE_META: Record<string, CaseMeta> = {
  c01: M(['moral', 'korean', 'creative'], ['디지털 예절', '초상권', '놀림'], '의도와 상관없이 상대가 느끼는 불편함을 살펴보고, 장난과 괴롭힘의 기준을 말해 본다.'),
  c02: M(['moral', 'creative'], ['숙제', '우정', '정직'], '친구를 돕는 일과 규칙을 어기는 일의 경계를 기준을 세워 구분해 본다.'),
  c03: M(['social', 'creative'], ['용돈', '소비', '계획'], '내 선택과 충동구매를 나누는 기준을 세우고 계획적인 소비 방법을 찾아본다.'),
  c04: M(['korean', 'moral', 'creative'], ['AI', '독후감', '도구 활용'], 'AI를 도구로 쓰는 범위와 자기 생각을 표현하는 책임을 함께 이야기한다.'),
  c05: M(['moral', 'social', 'creative'], ['음식물', '공공 규칙', '형평성'], '아까운 음식을 살리는 마음과 공공 물건을 관리하는 규칙을 함께 살펴본다.'),
  c06: M(['moral', 'korean'], ['우정', '비밀', '약속'], '걱정에서 한 말과 약속을 지키는 일이 충돌할 때 어떻게 해야 할지 생각해 본다.'),
  c07: M(['korean', 'creative'], ['모둠 활동', '역할', '경청'], '조용한 친구의 의견도 드러낼 수 있는 역할 나눔과 말할 기회를 설계해 본다.'),
  c08: M(['moral', 'creative'], ['우정', '초대', '상처'], '초대할 자유와 상처를 주지 않을 책임을 함께 생각하고 표현 방법을 찾아본다.'),
  c09: M(['moral', 'social'], ['돈', '약속', '말하기'], '작은 금액의 빚에서도 약속과 말하기의 부담을 살펴보고 해결 방법을 찾아본다.'),
  c10: M(['moral', 'social'], ['분실물', '보관', '절차'], '선의로 시작한 행동도 지켜야 할 절차가 있는 이유를 분실물 규칙과 연결해 본다.'),
  c11: M(['moral', 'creative'], ['도움', '형평성', '절차'], '도움의 마음과 공평한 절차가 함께 가려면 무엇이 필요한지 찾아본다.'),
  c12: M(['moral', 'social'], ['분리수거', '신고', '공동체'], '반복되는 규칙 위반을 알리는 기준과 친구를 힘들게 하지 않는 방법을 생각해 본다.'),
  c13: M(['korean', 'moral'], ['험담', '또래 압력', '용기'], '또래 압력 속에서 침묵하거나 거드는 일의 영향을 살펴보고 멈추는 말을 연습한다.'),
  c14: M(['social', 'creative'], ['중고 거래', '약속', '책임'], '약속을 바꿀 때 필요한 책임과 취소 비용을 생각하고 더 나은 대안을 찾아본다.'),
  c15: M(['moral', 'social'], ['초상권', '사진', '동의'], '함께 찍은 사진을 올리기 전에 확인해야 할 동의와 절차를 말해 본다.'),
  c16: M(['moral', 'creative'], ['급식실', '차례', '배려'], '친구를 챙기는 마음과 공공장소의 차례 규칙을 함께 지킬 방법을 찾아본다.'),
  c17: M(['moral', 'science'], ['공공 재산', '공원', '환경'], '작은 행동이 공공장소와 여러 사람에게 미치는 영향을 살펴본다.'),
  c18: M(['korean', 'creative'], ['숙제', '도움', '설명'], '설명해 주기와 숙제를 대신 해 주기를 구분하고 진짜 도움의 방식을 찾아본다.'),
  c19: M(['korean', 'social', 'creative'], ['검색', '출처', '인용'], '자료 조사와 베끼기의 차이를 알고 출처를 밝히는 방법을 익힌다.'),
  c20: M(['moral', 'social'], ['다수결', '소수 의견', '규칙'], '다수결의 장점과 소수 의견을 존중하는 절차를 함께 설계해 본다.'),
  c21: M(['moral', 'social'], ['선물', '예산', '솔직함'], '선물의 마음과 솔직함, 예산을 이야기하는 방식을 생각해 본다.'),
  c22: M(['science', 'creative'], ['에너지', '절전', '책임'], '마지막에 나가는 사람의 확인 절차 등 학급 에너지 절약 규칙을 만들어 본다.'),
  c23: M(['korean', 'moral'], ['농담', '칭찬', '경계'], '의도만으로 판단하지 않고 상대가 어떻게 받아들이는지를 기준으로 말의 경계를 살펴본다.'),
  c24: M(['korean', 'creative'], ['AI', '숙제', '배움'], 'AI에게 묻기 전에 스스로 시도하는 과정과 도구 활용의 균형을 찾아본다.'),
  c25: M(['moral', 'creative'], ['모둠 과제', '공정성', '기여'], '늦게 합류한 친구의 기여를 어떻게 인정할지 공정의 기준을 생각해 본다.'),
  c26: M(['moral', 'creative'], ['교실 규칙', '안전', '놀이'], '놀이 자체가 아니라 장소와 주변을 살피는 안전 기준을 정해 본다.'),
  c27: M(['moral', 'creative'], ['단체 사진', '배려', '시간'], '한 사람의 만족과 모두의 시간이 부딪힐 때의 결정 기준을 이야기해 본다.'),
  c28: M(['korean', 'moral'], ['놀림', '경계 설정', '우정'], '반복되는 농담에 멈춰 달라고 말하는 방법과 관계를 지키는 표현을 연습한다.'),
  c29: M(['social', 'creative'], ['구독', '자동 결제', '소비자'], '무료 체험과 자동 결제에서 소비자와 사업자의 책임을 함께 살펴본다.'),
  c30: M(['social', 'creative'], ['운동화', '또래 영향', '용돈'], '또래 문화와 소비 습관을 살펴보고 현명한 선택 기준을 찾아본다.'),
  c31: M(['social', 'moral'], ['중고 거래', '하자', '신뢰'], '중고 거래에서 미리 알려야 할 정보와 신뢰의 책임을 생각해 본다.'),
  c32: M(['korean', 'creative'], ['AI 번역', '숙제', '도구'], '번역기를 쓰는 순서와 도구 사용을 밝히는 학급 규칙을 정해 본다.'),
  c33: M(['moral', 'creative'], ['게임', '계정', '규칙'], '계정 공유의 규칙과 위험을 알고, 부탁을 거절하면서도 관계를 지키는 방법을 찾아본다.'),
  c34: M(['social', 'creative'], ['개인정보', '공용 기기', '로그아웃'], '공용 기기에서 지켜야 할 로그아웃·개인정보 확인 순서를 만들어 본다.'),
  c35: M(['science', 'creative'], ['비닐봉지', '준비', '환경'], '작은 소비 선택을 줄이는 준비와 습관을 함께 이야기해 본다.'),
  c36: M(['social', 'science', 'creative'], ['축제', '접근성', '일회용품'], '환경 목표와 이용자의 불편을 함께 줄이는 대안을 설계해 본다.'),
};

export function getCaseMeta(caseId: string): CaseMeta | undefined {
  return CASE_META[caseId];
}
