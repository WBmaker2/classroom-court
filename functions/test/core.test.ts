import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CASE_ID_PATTERN,
  ROOM_ALPHABET,
  ROOM_CODE_PATTERN,
  countsFromStats,
  emptyStats,
  generateRoomCode,
  hashHostToken,
  isAdminEmail,
  isValidExpectedCount,
  isValidHostToken,
  isValidVoterId,
  normalizeEmail,
  verifyHostToken,
  voteDocId,
} from '../src/core';

describe('교사 접근 권한 순수 로직', () => {
  it('관리자 이메일과 정규화된 이메일을 판별한다', () => {
    const hash = createHash('sha256').update('admin@example.com').digest('hex');
    expect(isAdminEmail('admin@example.com', hash)).toBe(true);
    expect(isAdminEmail(' ADMIN@Example.COM ', hash)).toBe(true);
    expect(isAdminEmail('teacher@example.com')).toBe(false);
    expect(isAdminEmail(undefined)).toBe(false);
    expect(normalizeEmail(' Teacher@Example.COM ')).toBe('teacher@example.com');
    expect(normalizeEmail(123)).toBe('');
  });
});

describe('Firebase 함수 순수 로직', () => {
  it('사건 ID·방 코드·UUID·호스트 토큰 형식을 검사한다', () => {
    expect(CASE_ID_PATTERN.test('c01')).toBe(true);
    expect(CASE_ID_PATTERN.test('c36')).toBe(true);
    expect(CASE_ID_PATTERN.test('c37')).toBe(false);
    expect(ROOM_CODE_PATTERN.test('ABC234')).toBe(true);
    expect(ROOM_CODE_PATTERN.test('ABIO01')).toBe(false);
    expect(isValidVoterId('8f14e45f-ceea-467a-9c1f-2b3c4d5e6f70')).toBe(true);
    expect(isValidVoterId('not-a-uuid')).toBe(false);
    expect(isValidHostToken('1234567890abcdef')).toBe(true);
    expect(isValidHostToken('short')).toBe(false);
    expect(isValidExpectedCount(2)).toBe(true);
    expect(isValidExpectedCount(30)).toBe(true);
    expect(isValidExpectedCount(31)).toBe(false);
    expect(isValidExpectedCount(2.5)).toBe(false);
  });

  it('방 코드는 혼동 문자를 뺀 32문자로 6자리를 만든다', () => {
    expect(ROOM_ALPHABET).toHaveLength(32);
    expect(ROOM_CODE_PATTERN.test(generateRoomCode())).toBe(true);
    let i = 0;
    const code = generateRoomCode(() => {
      const value = i % 32;
      i += 1;
      return value;
    });
    expect(code).toBe('ABCDEF');
    expect(generateRoomCode(() => 31)).toBe('999999');
  });

  it('호스트 토큰은 salt를 섞은 SHA-256으로 검증한다', () => {
    const salt = '00112233445566778899aabbccddeeff';
    const token = 'teacher-token-123456';
    const hash = hashHostToken(token, salt);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const room = { hostTokenSalt: salt, hostTokenHash: hash };
    expect(verifyHostToken(token, room)).toBe(true);
    expect(verifyHostToken('teacher-token-123457', room)).toBe(false);
    expect(verifyHostToken(token, { hostTokenSalt: salt, hostTokenHash: 'zz' })).toBe(false);
    expect(verifyHostToken(undefined, room)).toBe(false);
    expect(verifyHostToken(token, {})).toBe(false);
  });

  it('표 문서 ID는 사건과 기기 해시로 결정되고 원본 UUID를 담지 않는다', () => {
    const voter = '8f14e45f-ceea-467a-9c1f-2b3c4d5e6f70';
    const id1 = voteDocId('c01', voter);
    const id2 = voteDocId('c01', voter);
    const other = voteDocId('c01', '00000000-0000-4000-8000-000000000000');
    expect(id1).toBe(id2);
    expect(id1).not.toBe(other);
    expect(id1.startsWith('c01_')).toBe(true);
    expect(id1).not.toContain(voter);
    expect(id1.length).toBeLessThanOrEqual(36);
  });

  it('통계 변환은 선택별 값과 참여 수만 복사한다', () => {
    const stats = emptyStats();
    stats.a = 2;
    stats.joined = 2;
    expect(countsFromStats(stats)).toEqual({ a: 2, b: 0, abstain: 0 });
  });
});
