import { describe, expect, it } from 'vitest';
import {
  formatLocalDate,
  hashDate,
  neighborCase,
  pickDailyCase,
  pickRandomCase,
} from '../../src/domain/cases';
import { CASES } from '../../src/data/catalog';

describe('formatLocalDate', () => {
  it('로컬 연월일을 YYYY-MM-DD로 만든다', () => {
    expect(formatLocalDate(new Date(2026, 11, 23, 23, 59))).toBe('2026-12-23');
    expect(formatLocalDate(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
  });
});

describe('pickDailyCase', () => {
  it('같은 날짜는 항상 같은 사건을 고른다', () => {
    const first = pickDailyCase(CASES, '2026-12-23');
    const second = pickDailyCase(CASES, '2026-12-23');
    expect(first.id).toBe(second.id);
  });

  it('여러 날짜에서 24개 범위 안의 사건을 고르고 날짜별로 고르게 나뉜다', () => {
    const seen = new Set<string>();
    for (let day = 1; day <= 28; day += 1) {
      const id = pickDailyCase(CASES, `2026-02-${String(day).padStart(2, '0')}`).id;
      expect(CASES.some((item) => item.id === id)).toBe(true);
      seen.add(id);
    }
    expect(seen.size).toBeGreaterThan(5);
    expect(pickDailyCase(CASES, '2026-12-23').id).not.toBe(pickDailyCase(CASES, '2026-12-24').id);
  });

  it('잘못된 날짜는 RangeError를 던진다', () => {
    expect(() => pickDailyCase(CASES, '2026-02-30')).toThrow(RangeError);
    expect(() => pickDailyCase(CASES, '2026-13-01')).toThrow(RangeError);
    expect(() => pickDailyCase(CASES, '12/23/2026')).toThrow(RangeError);
    expect(() => pickDailyCase([], '2026-12-23')).toThrow(RangeError);
  });

  it('해시는 32비트 부호 없는 정수다', () => {
    expect(Number.isInteger(hashDate('2026-12-23'))).toBe(true);
    expect(hashDate('2026-12-23')).toBeGreaterThanOrEqual(0);
    expect(hashDate('2026-12-23')).toBeLessThanOrEqual(0xffffffff);
  });
});

describe('pickRandomCase', () => {
  it('직전 사건을 제외한다', () => {
    for (let i = 0; i < 30; i += 1) {
      const picked = pickRandomCase(CASES, 'c01');
      expect(picked.id).not.toBe('c01');
    }
  });

  it('고정 rng로 결과를 재현할 수 있다', () => {
    const first = pickRandomCase(CASES, 'c01', () => 0);
    const second = pickRandomCase(CASES, 'c01', () => 0);
    expect(first.id).toBe(second.id);
    expect(first.id).toBe('c02');
    expect(pickRandomCase(CASES, 'c01', () => 0.999999).id).toBe('c24');
  });

  it('후보가 1개거나 없으면 안전하게 처리한다', () => {
    const only = [CASES[0]!];
    expect(pickRandomCase(only, 'c01', () => 0.4).id).toBe('c01');
    const two = [CASES[0]!, CASES[1]!];
    expect(pickRandomCase(two, 'c01', () => 0.99).id).toBe('c02');
    expect(pickRandomCase(two, 'not-a-case', () => 0).id).toBe('c01');
    expect(() => pickRandomCase([], null)).toThrow(RangeError);
  });
});

describe('neighborCase', () => {
  it('처음과 끝에서 순환한다', () => {
    expect(neighborCase(CASES, 'c01', -1).id).toBe('c24');
    expect(neighborCase(CASES, 'c24', 1).id).toBe('c01');
    expect(neighborCase(CASES, 'c01', 1).id).toBe('c02');
    expect(neighborCase(CASES, 'c24', -1).id).toBe('c23');
  });

  it('알 수 없는 ID는 첫 사건을 기준으로 계산한다', () => {
    expect(neighborCase(CASES, 'unknown', 1).id).toBe('c02');
  });
});
