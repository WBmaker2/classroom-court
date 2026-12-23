import { describe, expect, it } from 'vitest';
import {
  createTimer,
  dueAnnouncements,
  isTimerDone,
  normalizeTimer,
  pauseTimer,
  remainingMs,
  remainingSec,
  resetTimer,
  resumeTimer,
  startTimer,
} from '../../src/domain/timer';

describe('타이머 계산', () => {
  it('0 이하 길이는 거부한다', () => {
    expect(() => createTimer(0, 1000)).toThrow(RangeError);
    expect(() => createTimer(-5, 1000)).toThrow(RangeError);
  });

  it('생각 타이머는 endsAt 기준으로 남은 시간을 계산한다', () => {
    let timer = createTimer(10, 1000, true);
    expect(remainingMs(timer, 1000)).toBe(10000);
    expect(remainingSec(timer, 1000)).toBe(10);
    expect(isTimerDone(timer, 1000)).toBe(false);

    // 6.2초 뒤(백그라운드 지연을 가정): 남은 시간은 3.8초 → 표시 4초
    expect(remainingMs(timer, 7200)).toBe(3800);
    expect(remainingSec(timer, 7200)).toBe(4);

    timer = normalizeTimer(timer, 11000);
    expect(timer.status).toBe('done');
    expect(remainingMs(timer, 11000)).toBe(0);
    expect(isTimerDone(timer, 11000)).toBe(true);
  });

  it('생각 타이머 10초는 0초 알림만, 20초는 10초와 0초 알림을 낸다', () => {
    let ten = createTimer(10, 0);
    let result = dueAnnouncements(ten, 1000);
    expect(result.due).toEqual([]);
    ten = result.timer;
    result = dueAnnouncements(ten, 9000);
    expect(result.due).toEqual([]);
    result = dueAnnouncements(result.timer, 10000);
    expect(result.due).toEqual([0]);
    // 같은 시점을 다시 확인해도 중복 알림이 없다.
    expect(dueAnnouncements(result.timer, 10001).due).toEqual([]);

    let twenty = createTimer(20, 0);
    let announced = dueAnnouncements(twenty, 10000);
    expect(announced.due).toEqual([10]);
    twenty = announced.timer;
    announced = dueAnnouncements(twenty, 19999);
    expect(announced.due).toEqual([]);
    announced = dueAnnouncements(twenty, 20000);
    expect(announced.due).toEqual([0]);
  });

  it('토론 타이머는 30·10·0초에 한 번씩 알린다', () => {
    let timer = createTimer(60, 0);
    let result = dueAnnouncements(timer, 29999);
    expect(result.due).toEqual([]);
    result = dueAnnouncements(timer, 30000);
    expect(result.due).toEqual([30]);
    timer = result.timer;
    result = dueAnnouncements(timer, 49999);
    expect(result.due).toEqual([]);
    result = dueAnnouncements(timer, 50000);
    expect(result.due).toEqual([10]);
    timer = result.timer;
    result = dueAnnouncements(timer, 59999);
    expect(result.due).toEqual([]);
    result = dueAnnouncements(timer, 60000);
    expect(result.due).toEqual([0]);
    timer = result.timer;
    expect(dueAnnouncements(timer, 60000).due).toEqual([]);
    expect(timer.status).toBe('done');
  });

  it('백그라운드에서 오래 지연되면 미뤄 둔 알림 기준을 한 번에 반환한다', () => {
    const timer = createTimer(60, 0);
    const result = dueAnnouncements(timer, 61000);
    expect(result.due).toEqual([30, 10, 0]);
    expect(result.timer.status).toBe('done');
  });

  it('일시정지·재개·초기화가 남은 시간을 보존한다', () => {
    let timer = createTimer(60, 0, false);
    expect(timer.status).toBe('idle');
    expect(remainingSec(timer, 0)).toBe(60);

    timer = startTimer(timer, 1000);
    expect(timer.status).toBe('running');
    timer = pauseTimer(timer, 11000); // 50초 남음
    expect(timer.status).toBe('paused');
    expect(timer.endsAt).toBeNull();
    expect(remainingSec(timer, 50000)).toBe(50);

    timer = resumeTimer(timer, 50000);
    expect(timer.status).toBe('running');
    expect(remainingMs(timer, 50000)).toBe(50000);
    expect(remainingMs(timer, 55000)).toBe(45000);

    timer = resetTimer(timer, 60000, false);
    expect(timer.status).toBe('idle');
    expect(remainingSec(timer, 60000)).toBe(60);
    expect(timer.announced).toEqual([]);

    const replayed = resetTimer(timer, 70000, true);
    expect(replayed.status).toBe('running');
    expect(replayed.endsAt).toBe(130000);
  });

  it('일시정지 중에는 알림이 나가지 않는다', () => {
    let timer = createTimer(60, 0);
    timer = pauseTimer(timer, 20000); // 40초 남음
    const result = dueAnnouncements(timer, 50000);
    expect(result.due).toEqual([]);
    expect(result.timer.status).toBe('paused');
  });
});
