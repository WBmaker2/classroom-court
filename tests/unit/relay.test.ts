import { describe, expect, it } from 'vitest';
import {
  canRevealRelay,
  castRelayVote,
  nextRelayVoter,
  startRelay,
  stopRelay,
} from '../../src/domain/relay';

describe('릴레이 상태 전이', () => {
  it('인원은 2~30명만 허용한다', () => {
    expect(startRelay(2).totalVoters).toBe(2);
    expect(startRelay(30).totalVoters).toBe(30);
    expect(() => startRelay(1)).toThrow(RangeError);
    expect(() => startRelay(31)).toThrow(RangeError);
    expect(() => startRelay(3.5)).toThrow(RangeError);
  });

  it('시작하면 넘김 화면이고 아직 공개할 수 없다', () => {
    const state = startRelay(3);
    expect(state).toMatchObject({
      totalVoters: 3,
      cast: 0,
      counts: { a: 0, b: 0, abstain: 0 },
      betweenVoters: true,
      stoppedEarly: false,
    });
    expect(canRevealRelay(state)).toBe(false);
  });

  it('넘김 화면에서는 투표할 수 없고 준비 후 한 표씩 들어간다', () => {
    let state = startRelay(3);
    expect(() => castRelayVote(state, 'a')).toThrow();
    state = nextRelayVoter(state);
    expect(state.betweenVoters).toBe(false);
    state = castRelayVote(state, 'a');
    expect(state).toMatchObject({ cast: 1, counts: { a: 1, b: 0, abstain: 0 }, betweenVoters: true });
    expect(canRevealRelay(state)).toBe(false);
  });

  it('전원 완료 전에는 다음 사람 없이 투표할 수 없다', () => {
    let state = startRelay(2);
    state = nextRelayVoter(state);
    state = castRelayVote(state, 'b');
    // castRelayVote는 다음 사람 활성화까지 하지 않는다.
    expect(state.betweenVoters).toBe(true);
    expect(() => castRelayVote(state, 'a')).toThrow();
  });

  it('전원 완료 후 공개할 수 있고 더 진행할 수 없다', () => {
    let state = startRelay(2);
    state = castRelayVote(nextRelayVoter(state), 'a');
    state = castRelayVote(nextRelayVoter(state), 'b');
    expect(state.cast).toBe(2);
    expect(state.betweenVoters).toBe(true);
    expect(canRevealRelay(state)).toBe(true);
    expect(() => nextRelayVoter(state)).toThrow();
    expect(() => castRelayVote(state, 'a')).toThrow();
  });

  it('1표 이상이면 그만 받을 수 있고 그 뒤에는 공개만 가능하다', () => {
    let state = startRelay(5);
    expect(() => stopRelay(state)).toThrow();
    state = castRelayVote(nextRelayVoter(state), 'abstain');
    const stopped = stopRelay(state);
    expect(stopped.stoppedEarly).toBe(true);
    expect(stopped.cast).toBe(1);
    expect(canRevealRelay(stopped)).toBe(true);
    expect(() => nextRelayVoter(stopped)).toThrow();
    expect(() => castRelayVote(stopped, 'a')).toThrow();
    expect(() => stopRelay(stopped)).toThrow();
  });

  it('원본 상태를 변경하지 않는다', () => {
    const original = startRelay(3);
    const snapshot = JSON.parse(JSON.stringify(original));
    const active = nextRelayVoter(original);
    const afterA = castRelayVote(active, 'a');
    const next = nextRelayVoter(afterA);
    stopRelay(castRelayVote(next, 'b'));
    expect(original).toEqual(snapshot);
  });
});
