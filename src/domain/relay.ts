import { ZERO_COUNTS, type Choice, type RelayState } from './types';

export function startRelay(totalVoters: number): RelayState {
  if (!Number.isInteger(totalVoters) || totalVoters < 2 || totalVoters > 30) {
    throw new RangeError('릴레이 인원은 2명 이상 30명 이하여야 합니다.');
  }

  return {
    totalVoters,
    cast: 0,
    counts: { ...ZERO_COUNTS },
    betweenVoters: true,
    stoppedEarly: false,
  };
}

export function nextRelayVoter(state: RelayState): RelayState {
  if (state.stoppedEarly) {
    throw new Error('그만 받은 투표는 다시 시작할 수 없습니다.');
  }
  if (state.cast >= state.totalVoters) {
    throw new Error('모든 사람이 투표를 마쳤습니다.');
  }
  if (!state.betweenVoters) {
    throw new Error('이미 다음 사람이 투표하고 있습니다.');
  }
  return { ...state, betweenVoters: false };
}

export function castRelayVote(state: RelayState, choice: Choice): RelayState {
  if (state.betweenVoters) {
    throw new Error('다음 사람이 준비되기 전에는 투표할 수 없습니다.');
  }
  if (state.stoppedEarly || state.cast >= state.totalVoters) {
    throw new Error('이미 투표가 끝났습니다.');
  }

  return {
    ...state,
    cast: state.cast + 1,
    counts: {
      ...state.counts,
      [choice]: state.counts[choice] + 1,
    },
    betweenVoters: true,
  };
}

export function stopRelay(state: RelayState): RelayState {
  if (state.cast < 1) {
    throw new Error('한 표 이상 받은 뒤에 그만 받을 수 있습니다.');
  }
  if (state.cast >= state.totalVoters || state.stoppedEarly) {
    throw new Error('이미 끝난 투표입니다.');
  }
  return { ...state, stoppedEarly: true, betweenVoters: true };
}

export function canRevealRelay(state: RelayState): boolean {
  return state.cast >= 1 && (state.cast === state.totalVoters || state.stoppedEarly);
}
