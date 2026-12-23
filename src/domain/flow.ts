export type FlowStep = {
  id: string;
  label: string;
  seconds: number;
  tip: string;
};

export type FlowPresetId = 'basic' | 'jury' | 'debate';

export type FlowPreset = {
  id: FlowPresetId;
  title: string;
  description: string;
  steps: FlowStep[];
};

export const FLOW_PRESETS: FlowPreset[] = [
  {
    id: 'basic',
    title: '기본 흐름',
    description: '생각을 정리하고 짝·모둠에서 나눈 뒤 전체와 함께 이야기해요.',
    steps: [
      { id: 'think', label: '생각 정리', seconds: 60, tip: '내 의견과 이유를 한 가지씩 적거나 떠올려요.' },
      { id: 'pair', label: '짝·모둠 나눔', seconds: 120, tip: '돌아가며 말하고, 친구의 이유도 끝까지 들어요.' },
      { id: 'share', label: '전체 나눔', seconds: 60, tip: '서로 달랐던 의견과 근거를 하나씩 나눠요.' },
    ],
  },
  {
    id: 'jury',
    title: '모둠 배심',
    description: 'A·B 배심으로 나누어 논거를 고르고 발표한 뒤, 반 전체가 다시 생각해요.',
    steps: [
      { id: 'pick', label: '배심 논거 고르기', seconds: 60, tip: '우리 측 논거 중 가장 설득력 있는 것을 골라요.' },
      { id: 'jury-talk', label: '배심 토론', seconds: 120, tip: '상대 배심의 논거를 듣고 반박할 점을 정리해요.' },
      { id: 'present', label: '배심 발표', seconds: 60, tip: '사람이 아니라 주장과 근거를 중심으로 발표해요.' },
      { id: 'wrap', label: '전체 정리', seconds: 30, tip: '어떤 논거가 가장 설득력 있었는지 이야기해요.' },
    ],
  },
  {
    id: 'debate',
    title: '찬반 입론',
    description: '찬성과 반대가 차례로 입론·반론·최종 발언을 합니다.',
    steps: [
      { id: 'pro', label: '찬성 입론', seconds: 60, tip: '주장과 근거 두 가지를 차분히 말해요.' },
      { id: 'con', label: '반대 반론', seconds: 60, tip: '상대 주장의 약한 지점을 근거와 함께 짚어요.' },
      { id: 'pro-final', label: '찬성 최종 발언', seconds: 30, tip: '새로운 근거보다 핵심을 한 가지로 정리해요.' },
      { id: 'con-final', label: '반대 최종 발언', seconds: 30, tip: '상대가 놓친 관점을 간결하게 말해요.' },
      { id: 'wrap', label: '전체 정리', seconds: 30, tip: '사람을 평가하지 않고 논거의 힘을 이야기해요.' },
    ],
  },
];

export function getFlowPreset(id: FlowPresetId): FlowPreset {
  const found = FLOW_PRESETS.find((preset) => preset.id === id);
  if (!found) throw new RangeError(`알 수 없는 진행 템플릿: ${id}`);
  return found;
}

export function formatStepTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
