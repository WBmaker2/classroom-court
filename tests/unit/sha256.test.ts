import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../src/domain/sha256';

describe('sha256Hex', () => {
  it('Node 표준 구현과 같은 값을 낸다', () => {
    const samples = ['', 'abc', 'admin@example.com', '한글 이메일', ...[55, 56, 63, 64, 65, 200].map((n) => 'a'.repeat(n))];
    for (const text of samples) {
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }
  });
});
