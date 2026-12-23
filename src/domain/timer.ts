export type TimerStatus = 'idle' | 'running' | 'paused' | 'done';

export type TimerState = {
  durationMs: number;
  status: TimerStatus;
  endsAt: number | null;
  remainingOnPause: number | null;
  announced: number[];
};

const THRESHOLDS = [30, 10, 0] as const;

export function createTimer(durationSec: number, now: number, autoStart = true): TimerState {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new RangeError('타이머 길이는 0보다 커야 합니다.');
  }
  const durationMs = Math.round(durationSec * 1000);
  return {
    durationMs,
    status: autoStart ? 'running' : 'idle',
    endsAt: autoStart ? now + durationMs : null,
    remainingOnPause: null,
    announced: [],
  };
}

export function remainingMs(timer: TimerState, now: number): number {
  switch (timer.status) {
    case 'idle':
      return timer.durationMs;
    case 'paused':
      return timer.remainingOnPause ?? timer.durationMs;
    case 'done':
      return 0;
    case 'running':
      return Math.max(0, (timer.endsAt ?? now) - now);
  }
}

export function remainingSec(timer: TimerState, now: number): number {
  return Math.ceil(remainingMs(timer, now) / 1000);
}

export function isTimerDone(timer: TimerState, now: number): boolean {
  return timer.status === 'done' || (timer.status === 'running' && remainingMs(timer, now) <= 0);
}

export function normalizeTimer(timer: TimerState, now: number): TimerState {
  if (timer.status === 'running' && remainingMs(timer, now) <= 0) {
    return { ...timer, status: 'done', remainingOnPause: null };
  }
  return timer;
}

export function startTimer(timer: TimerState, now: number): TimerState {
  return {
    ...timer,
    status: 'running',
    endsAt: now + timer.durationMs,
    remainingOnPause: null,
    announced: [],
  };
}

export function pauseTimer(timer: TimerState, now: number): TimerState {
  if (timer.status !== 'running') {
    return normalizeTimer(timer, now);
  }
  const remaining = remainingMs(timer, now);
  if (remaining <= 0) {
    return { ...timer, status: 'done', remainingOnPause: null };
  }
  return { ...timer, status: 'paused', endsAt: null, remainingOnPause: remaining };
}

export function resumeTimer(timer: TimerState, now: number): TimerState {
  if (timer.status === 'idle') {
    return startTimer(timer, now);
  }
  if (timer.status !== 'paused') {
    return timer;
  }
  return {
    ...timer,
    status: 'running',
    endsAt: now + (timer.remainingOnPause ?? timer.durationMs),
    remainingOnPause: null,
  };
}

export function resetTimer(timer: TimerState, now: number, autoStart = false): TimerState {
  return {
    ...timer,
    status: autoStart ? 'running' : 'idle',
    endsAt: autoStart ? now + timer.durationMs : null,
    remainingOnPause: null,
    announced: [],
  };
}

/**
 * Returns the announcement thresholds (30, 10, 0 seconds) that have just been
 * crossed and removes them from future ticks. Thresholds equal to the initial
 * duration are skipped so the timer does not announce its starting value.
 */
export function dueAnnouncements(
  timer: TimerState,
  now: number,
): { timer: TimerState; due: number[] } {
  const normalized = normalizeTimer(timer, now);
  if (normalized.status === 'idle' || normalized.status === 'paused') {
    return { timer: normalized, due: [] };
  }

  const rem = remainingMs(normalized, now);
  const thresholds = THRESHOLDS.filter((seconds) => seconds * 1000 < normalized.durationMs);
  const due = thresholds.filter(
    (seconds) => rem <= seconds * 1000 && !normalized.announced.includes(seconds),
  );

  if (due.length === 0) {
    return { timer: normalized, due: [] };
  }

  return {
    timer: { ...normalized, announced: [...normalized.announced, ...due] },
    due,
  };
}
