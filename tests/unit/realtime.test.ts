import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RoomError,
  isTerminalRoomError,
  parseRoomError,
  roomErrorMessage,
} from '../../src/realtime/room';
import { anonNoFromVoterId, formatAnonNo, randomUuid } from '../../src/realtime/session';
import { withRetry } from '../../src/realtime/retry';

describe('방 오류 매핑', () => {
  it('서버 오류 토큰을 RoomError로 바꾼다', () => {
    expect(parseRoomError({ message: 'ROOM_EXPIRED' }).code).toBe('ROOM_EXPIRED');
    expect(parseRoomError('HOST_AUTH_FAILED: invalid token').code).toBe('HOST_AUTH_FAILED');
    expect(parseRoomError('TEACHER_NOT_ALLOWED: permission-denied').code).toBe('TEACHER_NOT_ALLOWED');
    expect(parseRoomError(new RoomError('CASE_ALREADY_USED')).code).toBe('CASE_ALREADY_USED');
  });

  it('네트워크 오류와 알 수 없는 오류를 구분한다', () => {
    expect(parseRoomError(new TypeError('Failed to fetch')).code).toBe('NETWORK');
    expect(parseRoomError({ message: 'Load failed' }).code).toBe('NETWORK');
    expect(parseRoomError({ message: 'something odd' }).code).toBe('UNKNOWN');
    expect(parseRoomError(null).code).toBe('NETWORK');
  });

  it('확정 오류와 재시도 가능한 오류를 구분한다', () => {
    expect(isTerminalRoomError(new RoomError('ROOM_EXPIRED'))).toBe(true);
    expect(isTerminalRoomError(new RoomError('CASE_ALREADY_USED'))).toBe(true);
    expect(isTerminalRoomError(new RoomError('AUTH_REQUIRED'))).toBe(true);
    expect(isTerminalRoomError(new RoomError('TEACHER_NOT_ALLOWED'))).toBe(true);
    expect(isTerminalRoomError(new RoomError('NETWORK'))).toBe(false);
    expect(isTerminalRoomError(new RoomError('UNKNOWN'))).toBe(false);
  });

  it('사용자 문구를 한국어로 제공한다', () => {
    expect(roomErrorMessage('ROOM_EXPIRED')).toContain('만료');
    expect(roomErrorMessage('CASE_ALREADY_USED')).toContain('이미 이 방에서');
    expect(roomErrorMessage('AUTH_REQUIRED')).toContain('로그인');
    expect(roomErrorMessage('TEACHER_NOT_ALLOWED')).toContain('사용 권한');
    expect(roomErrorMessage('NETWORK')).toContain('인터넷 연결');
  });
});

describe('익명 번호', () => {
  it('UUID 앞 8자리로 01~30 범위를 만든다', () => {
    expect(formatAnonNo(7)).toBe('07');
    expect(formatAnonNo(30)).toBe('30');
    for (const id of [
      '00000000-0000-4000-8000-000000000000',
      'ffffffff-ffff-4fff-8fff-ffffffffffff',
      '8f14e45f-ceea-467a-9c1f-2b3c4d5e6f70',
    ]) {
      const no = anonNoFromVoterId(id);
      expect(no).toBeGreaterThanOrEqual(1);
      expect(no).toBeLessThanOrEqual(30);
      expect(Number.isInteger(no)).toBe(true);
    }
    expect(anonNoFromVoterId('not-a-uuid')).toBe(1);
  });

  it('randomUuid는 UUID v4 형식을 만든다', () => {
    for (let i = 0; i < 5; i += 1) {
      expect(randomUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    }
  });
});

describe('withRetry', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('네트워크 오류는 3초 뒤 한 번만 다시 시도한다', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const promise = withRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw new RoomError('NETWORK');
        return 'ok';
      },
      { delayMs: 3000 },
    );
    await vi.advanceTimersByTimeAsync(2999);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe('ok');
    expect(calls).toBe(2);
  });

  it('확정 오류는 재시도하지 않는다', async () => {
    vi.useFakeTimers();
    let calls = 0;
    await expect(
      withRetry(async () => {
        calls += 1;
        throw new RoomError('ROOM_EXPIRED');
      }),
    ).rejects.toMatchObject({ code: 'ROOM_EXPIRED' });
    expect(calls).toBe(1);
  });

  it('두 번 실패하면 마지막 오류를 던진다', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const promise = withRetry(async () => {
      calls += 1;
      throw new RoomError('NETWORK');
    });
    const assertion = expect(promise).rejects.toMatchObject({ code: 'NETWORK' });
    await vi.advanceTimersByTimeAsync(3000);
    await assertion;
    expect(calls).toBe(2);
  });
});
