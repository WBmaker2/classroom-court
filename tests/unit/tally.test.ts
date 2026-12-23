import { describe, expect, it } from 'vitest';
import { largestRemainderPercent, tally } from '../../src/domain/tally';

describe('largestRemainderPercent', () => {
  it('합이 항상 100이 된다', () => {
    const cases = [
      { counts: { a: 1, b: 1, abstain: 1 }, total: 3 },
      { counts: { a: 1, b: 2, abstain: 0 }, total: 3 },
      { counts: { a: 2, b: 2, abstain: 2 }, total: 6 },
      { counts: { a: 1, b: 1, abstain: 2 }, total: 4 },
      { counts: { a: 5, b: 3, abstain: 2 }, total: 10 },
      { counts: { a: 1, b: 1, abstain: 1 }, total: 3 },
    ];
    for (const { counts, total } of cases) {
      const result = largestRemainderPercent(counts, total);
      expect(result.a + result.b + result.abstain).toBe(100);
    }
  });

  it('3/3/3 분할은 동률일 때 a → b → abstain 순서로 1씩 더한다', () => {
    expect(largestRemainderPercent({ a: 1, b: 1, abstain: 1 }, 3)).toEqual({ a: 34, b: 33, abstain: 33 });
    expect(largestRemainderPercent({ a: 2, b: 2, abstain: 2 }, 6)).toEqual({ a: 34, b: 33, abstain: 33 });
  });

  it('1표 차이와 0표 항목을 정확히 계산한다', () => {
    expect(largestRemainderPercent({ a: 1, b: 2, abstain: 0 }, 3)).toEqual({ a: 33, b: 67, abstain: 0 });
    expect(largestRemainderPercent({ a: 0, b: 3, abstain: 0 }, 3)).toEqual({ a: 0, b: 100, abstain: 0 });
    expect(largestRemainderPercent({ a: 1, b: 0, abstain: 0 }, 1)).toEqual({ a: 100, b: 0, abstain: 0 });
    expect(largestRemainderPercent({ a: 1, b: 1, abstain: 2 }, 4)).toEqual({ a: 25, b: 25, abstain: 50 });
  });

  it('잘못된 total은 RangeError를 던진다', () => {
    expect(() => largestRemainderPercent({ a: 1, b: 0, abstain: 0 }, 0)).toThrow(RangeError);
    expect(() => largestRemainderPercent({ a: 1, b: 0, abstain: 0 }, 1.5)).toThrow(RangeError);
  });
});

describe('tally', () => {
  it('참여 0명은 empty이고 퍼센트가 없다', () => {
    expect(tally({ a: 0, b: 0, abstain: 0 })).toEqual({ total: 0, percents: null, tag: 'empty' });
  });

  it('참여 1~2명은 개수만 계산하고 퍼센트를 숨긴다', () => {
    const one = tally({ a: 1, b: 0, abstain: 0 });
    expect(one).toEqual({ total: 1, percents: null, tag: 'unanimous' });

    const two = tally({ a: 1, b: 1, abstain: 0 });
    expect(two).toEqual({ total: 2, percents: null, tag: 'tie' });
  });

  it('참여 3명 이상은 퍼센트를 계산한다', () => {
    expect(tally({ a: 2, b: 1, abstain: 1 })).toEqual({
      total: 4,
      percents: { a: 50, b: 25, abstain: 25 },
      tag: 'split',
    });
  });

  it('동률이 만장일치·보류 다수보다 먼저다', () => {
    expect(tally({ a: 2, b: 2, abstain: 5 })).toMatchObject({ tag: 'tie', percents: { a: 22, b: 22, abstain: 56 } });
    expect(tally({ a: 2, b: 2, abstain: 0 })).toMatchObject({ tag: 'tie', percents: { a: 50, b: 50, abstain: 0 } });
  });

  it('만장일치는 A 또는 B가 전체일 때다', () => {
    expect(tally({ a: 5, b: 0, abstain: 0 })).toMatchObject({ tag: 'unanimous', percents: { a: 100, b: 0, abstain: 0 } });
    expect(tally({ a: 0, b: 3, abstain: 0 })).toMatchObject({ tag: 'unanimous' });
    expect(tally({ a: 2, b: 2, abstain: 0 }).tag).toBe('tie');
  });

  it('보류가 과반이면 many-abstain이다', () => {
    expect(tally({ a: 1, b: 0, abstain: 2 })).toMatchObject({ tag: 'many-abstain' });
    expect(tally({ a: 0, b: 0, abstain: 1 })).toMatchObject({ tag: 'many-abstain', percents: null });
    expect(tally({ a: 1, b: 2, abstain: 2 }).tag).toBe('split');
    expect(tally({ a: 2, b: 2, abstain: 1 }).tag).toBe('tie');
  });

  it('일반 분포는 split이다', () => {
    expect(tally({ a: 5, b: 3, abstain: 2 })).toEqual({
      total: 10,
      percents: { a: 50, b: 30, abstain: 20 },
      tag: 'split',
    });
  });

  it('음수·소수 입력은 RangeError를 던진다', () => {
    expect(() => tally({ a: -1, b: 0, abstain: 0 })).toThrow(RangeError);
    expect(() => tally({ a: 1.5, b: 0, abstain: 0 })).toThrow(RangeError);
    expect(() => tally({ a: Number.NaN, b: 0, abstain: 0 })).toThrow(RangeError);
  });
});
