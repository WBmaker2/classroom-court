export type TalkFrameGroup = {
  id: 'opinion' | 'reason' | 'listen' | 'change';
  title: string;
  hint: string;
  frames: string[];
};

export const TALK_FRAMES: TalkFrameGroup[] = [
  {
    id: 'opinion',
    title: '의견 말하기',
    hint: '내 생각을 한 문장으로 시작해요.',
    frames: [
      '나는 ~라고 생각해요.',
      '내가 보기에는 ~인 것 같아요.',
      '나는 ~쪽에 더 마음이 가요.',
    ],
  },
  {
    id: 'reason',
    title: '근거 들기',
    hint: '왜 그렇게 생각했는지 이어서 말해요.',
    frames: [
      '왜냐하면 ~이기 때문이에요.',
      '예를 들어 ~한 일이 있었어요.',
      '~라는 점을 생각하면 그래요.',
    ],
  },
  {
    id: 'listen',
    title: '반대 듣기',
    hint: '상대를 평가하지 않고 다르게 보는 지점을 말해요.',
    frames: [
      '~라는 의견도 이해돼요.',
      '그렇다면 ~한 경우는 어떨까요?',
      '나는 ~부분은 다르게 생각해요.',
    ],
  },
  {
    id: 'change',
    title: '생각 바꾸기',
    hint: '바뀌지 않아도 괜찮아요. 달라진 점이나 더 알고 싶은 점을 말해요.',
    frames: [
      '처음에는 ~라고 생각했는데, ~를 듣고 생각이 바뀌었어요.',
      '~라는 점은 미처 생각하지 못했어요.',
      '아직 잘 모르겠어요. ~에 대해 더 알고 싶어요.',
    ],
  },
];

export const REFLECTION_PROMPTS: string[] = [
  '가장 설득력 있었던 반대 논거는 무엇인가요?',
  '내 생각이 바뀌었다면 무엇 때문인가요?',
  '아직 궁금한 점이나 더 알아보고 싶은 점은 무엇인가요?',
];
