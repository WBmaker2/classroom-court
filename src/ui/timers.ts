import { formatDuration, h } from '../app/dom';
import { announceTimer } from '../app/dialogs';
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
  type TimerState,
} from '../domain/timer';
import { iconEl } from './icons';

function announceDue(due: number[], kind: 'think' | 'discuss'): void {
  if (due.length === 0) return;
  const seconds = due[due.length - 1];
  if (seconds === undefined) return;

  if (kind === 'think') {
    announceTimer(seconds === 0 ? '생각할 시간이 끝났어요. 이제 선택할 수 있어요.' : `생각할 시간이 ${seconds}초 남았어요.`);
  } else {
    announceTimer(seconds === 0 ? '토론 시간이 끝났어요.' : `토론 시간이 ${seconds}초 남았어요.`);
  }
}

export type ThinkTimerHandle = {
  element: HTMLElement;
  isBlocked: () => boolean;
  skip: () => void;
  destroy: () => void;
};

/**
 * Counts down a short thinking period. While blocked, callers disable the
 * voting controls and re-enable them in `onDone`. The remaining time is based
 * on Date.now() so background throttling does not make it drift.
 */
export function createThinkTimer(
  seconds: number,
  options: {
    onDone: (reason: 'expired' | 'skipped', focusWasInside: boolean) => void;
    label?: string;
  },
): ThinkTimerHandle {
  let finished = false;
  let timer: TimerState = createTimer(seconds, Date.now(), true);
  let intervalId: number | null = null;

  const secondsEl = h('strong', {
    class: 'think-timer__seconds',
    'aria-hidden': 'true',
    text: String(seconds),
  });
  const bar = h('progress', {
    class: 'think-timer__bar',
    max: String(seconds),
    value: String(seconds),
    'aria-hidden': 'true',
  });
  const skipButton = h(
    'button',
    { type: 'button', class: 'btn btn--ghost think-timer__skip', onClick: () => finish('skipped') },
    '건너뛰기',
  );
  const doneStatus = h(
    'span',
    { class: 'think-timer__done', hidden: true },
    iconEl('check', 18),
    h('span', { text: options.label ?? '선택할 수 있어요' }),
  );

  const element = h(
    'div',
    { class: 'think-timer', role: 'group', 'aria-label': `생각 타이머 ${seconds}초` },
    h('span', { class: 'think-timer__label', text: '생각할 시간' }),
    h('span', { class: 'think-timer__clock' }, secondsEl, h('span', { class: 'think-timer__unit', text: '초' })),
    bar,
    skipButton,
    doneStatus,
  );

  function updateDisplay(now: number): void {
    const sec = remainingSec(timer, now);
    secondsEl.textContent = String(sec);
    bar.setAttribute('value', String(Math.max(0, Math.min(seconds, sec))));
  }

  function stopTicker(): void {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function finish(reason: 'expired' | 'skipped'): void {
    if (finished) return;
    const focusWasInside = element.contains(document.activeElement);
    finished = true;
    stopTicker();
    timer = { ...timer, status: 'done', remainingOnPause: null };
    element.classList.add('is-done');
    skipButton.hidden = true;
    bar.hidden = true;
    secondsEl.parentElement?.setAttribute('hidden', '');
    doneStatus.hidden = false;
    options.onDone(reason, focusWasInside);
  }

  function tick(): void {
    if (finished) return;
    const now = Date.now();
    const announced = dueAnnouncements(timer, now);
    timer = announced.timer;
    announceDue(announced.due, 'think');
    if (isTimerDone(timer, now)) {
      finish('expired');
      return;
    }
    updateDisplay(now);
  }

  intervalId = window.setInterval(tick, 200);

  return {
    element,
    isBlocked: () => !finished && !isTimerDone(timer, Date.now()),
    skip: () => finish('skipped'),
    destroy: () => stopTicker(),
  };
}

export type DiscussionTimerHandle = {
  element: HTMLElement;
  destroy: () => void;
};

export function createDiscussionTimer(seconds: number): DiscussionTimerHandle {
  let timer: TimerState = createTimer(seconds, Date.now(), false);
  let intervalId: number | null = null;

  const timeEl = h('strong', {
    class: 'discussion-timer__time',
    'aria-hidden': 'true',
    text: formatDuration(seconds),
  });
  const bar = h('progress', {
    class: 'discussion-timer__bar',
    max: String(seconds),
    value: String(seconds),
    'aria-hidden': 'true',
  });
  const statusEl = h('span', { class: 'discussion-timer__status', text: '준비됨' });
  const primaryIcon = h('span', { class: 'icon' });
  const primaryLabel = h('span', { text: '시작' });
  const primaryButton = h(
    'button',
    { type: 'button', class: 'btn btn--dark discussion-timer__primary', onClick: () => onPrimary() },
    primaryIcon,
    primaryLabel,
  );
  const resetButton = h(
    'button',
    { type: 'button', class: 'btn btn--ghost', hidden: true, onClick: () => onReset() },
    iconEl('reset', 18),
    '초기화',
  );

  const element = h(
    'section',
    { class: 'discussion-timer', role: 'group', 'aria-label': '토론 타이머' },
    h(
      'div',
      { class: 'discussion-timer__head' },
      h('span', { class: 'eyebrow', text: '토론 타이머' }),
      statusEl,
    ),
    h(
      'div',
      { class: 'discussion-timer__main' },
      timeEl,
      h('div', { class: 'discussion-timer__track' }, bar),
    ),
    h('div', { class: 'discussion-timer__controls' }, primaryButton, resetButton),
  );

  function setPrimary(iconName: 'play' | 'pause', label: string): void {
    primaryIcon.innerHTML = iconEl(iconName, 18).innerHTML;
    primaryLabel.textContent = label;
  }

  function updateDisplay(): void {
    const sec = remainingSec(timer, Date.now());
    timeEl.textContent = formatDuration(sec);
    bar.setAttribute('value', String(Math.max(0, Math.min(seconds, sec))));
  }

  function stopTicker(): void {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function startTicker(): void {
    if (intervalId !== null) return;
    intervalId = window.setInterval(tick, 200);
  }

  function onExpired(): void {
    stopTicker();
    statusEl.textContent = '시간이 끝났어요';
    setPrimary('play', '다시 시작');
    resetButton.hidden = false;
  }

  function tick(): void {
    const now = Date.now();
    if (timer.status !== 'running') {
      stopTicker();
      return;
    }
    const announced = dueAnnouncements(timer, now);
    timer = announced.timer;
    announceDue(announced.due, 'discuss');
    if (isTimerDone(timer, now)) {
      timer = normalizeTimer(timer, now);
      updateDisplay();
      onExpired();
      return;
    }
    updateDisplay();
  }

  function onPrimary(): void {
    const now = Date.now();
    switch (timer.status) {
      case 'idle':
        timer = startTimer(timer, now);
        statusEl.textContent = '진행 중';
        setPrimary('pause', '일시정지');
        resetButton.hidden = false;
        startTicker();
        break;
      case 'running':
        timer = pauseTimer(timer, now);
        statusEl.textContent = '일시정지됨';
        setPrimary('play', '계속');
        stopTicker();
        updateDisplay();
        break;
      case 'paused':
        timer = resumeTimer(timer, now);
        statusEl.textContent = '진행 중';
        setPrimary('pause', '일시정지');
        startTicker();
        break;
      case 'done':
        timer = resetTimer(timer, now, true);
        statusEl.textContent = '진행 중';
        setPrimary('pause', '일시정지');
        resetButton.hidden = false;
        startTicker();
        break;
    }
  }

  function onReset(): void {
    stopTicker();
    timer = resetTimer(timer, Date.now(), false);
    statusEl.textContent = '준비됨';
    setPrimary('play', '시작');
    resetButton.hidden = true;
    updateDisplay();
  }

  setPrimary('play', '시작');

  return {
    element,
    destroy: () => stopTicker(),
  };
}

export function timerRemainingLabel(timer: TimerState, now: number): string {
  return formatDuration(remainingSec(timer, now));
}

export function timerRemainingMs(timer: TimerState, now: number): number {
  return remainingMs(timer, now);
}
