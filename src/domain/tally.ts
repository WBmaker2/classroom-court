import type { Counts, TallyResult, TallyTag } from './types';

function assertCounts(counts: Counts): void {
  for (const key of ['a', 'b', 'abstain'] as const) {
    const value = counts[key];
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`counts.${key}는 0 이상의 정수여야 합니다.`);
    }
  }
}

/**
 * Largest remainder method using integer arithmetic so the percentages always
 * add up to exactly 100.
 */
export function largestRemainderPercent(counts: Counts, total: number): Counts {
  assertCounts(counts);
  if (!Number.isInteger(total) || total <= 0) {
    throw new RangeError('total은 1 이상의 정수여야 합니다.');
  }

  const keys = ['a', 'b', 'abstain'] as const;
  const result: Counts = { a: 0, b: 0, abstain: 0 };
  const remainders: { key: (typeof keys)[number]; remainder: number; order: number }[] = [];

  let floorSum = 0;
  keys.forEach((key, order) => {
    const numerator = counts[key] * 100;
    const base = Math.floor(numerator / total);
    result[key] = base;
    floorSum += base;
    remainders.push({ key, remainder: numerator % total, order });
  });

  const left = 100 - floorSum;
  remainders.sort((x, y) => y.remainder - x.remainder || x.order - y.order);
  for (let i = 0; i < left; i += 1) {
    const target = remainders[i % remainders.length];
    if (target) {
      result[target.key] += 1;
    }
  }

  return result;
}

export function tally(counts: Counts): TallyResult {
  assertCounts(counts);
  const total = counts.a + counts.b + counts.abstain;
  if (total === 0) {
    return { total: 0, percents: null, tag: 'empty' };
  }

  const percents = total >= 3 ? largestRemainderPercent(counts, total) : null;
  const top = Math.max(counts.a, counts.b);

  let tag: TallyTag;
  if (counts.a === counts.b && top > 0) {
    tag = 'tie';
  } else if (counts.a === total || counts.b === total) {
    tag = 'unanimous';
  } else if (counts.abstain * 2 > total) {
    tag = 'many-abstain';
  } else {
    tag = 'split';
  }

  return { total, percents, tag };
}
