import type { TallyTag } from './types';

export const TAG_COPY: Record<TallyTag, string> = {
  empty: '아직 집계된 표가 없어요.',
  tie: '의견이 팽팽해요. 어느 쪽도 정답이 아니에요.',
  unanimous: '모두 같은 생각이에요. 반대 입장에서도 한 번 생각해 볼까요?',
  'many-abstain': '판단을 보류한 친구들이 많아요. 어떤 정보가 더 필요할까요?',
  split: '의견이 갈렸어요. 어느 쪽 논거가 더 설득력 있나요?',
};

export const RESULT_HIDE_COPY = {
  hidden: '결과를 숨겼어요. 다시 보기를 누르면 분포가 나타나요.',
  hideButton: '결과 숨기기',
  showButton: '결과 다시 보기',
  firstPromptBadge: '먼저 생각해 볼 질문',
} as const;

export const RELAY_COPY = {
  handoffTitle: '다음 사람에게 기기를 넘겨주세요',
  handoffNote: '앞사람이 무엇을 골랐는지는 보이지 않아요.',
  readyButton: '준비됐어요, 투표하기',
  doneTitle: '모두 투표했어요',
  stoppedTitle: '투표를 마쳤어요',
  stopButton: '그만 받기',
  revealButton: '결과 공개',
} as const;
