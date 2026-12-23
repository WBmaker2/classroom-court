import { announceTimer } from '../app/dialogs';
import { h } from '../app/dom';
import {
  FLOW_PRESETS,
  formatStepTime,
  getFlowPreset,
  type FlowPresetId,
} from '../domain/flow';
import {
  createTimer,
  dueAnnouncements,
  isTimerDone,
  normalizeTimer,
  pauseTimer,
  remainingSec,
  resumeTimer,
  startTimer,
  type TimerState,
} from '../domain/timer';
import { iconEl } from './icons';

export type FlowTimerHandle = {
  element: HTMLElement;
  destroy: () => void;
};

function announceDue(due: number[], label: string): void {
  if (due.length === 0) return;
  const seconds = due[due.length - 1];
  if (seconds === undefined) return;
  announceTimer(seconds === 0 ? `${label} 시간이 끝났어요.` : `${label} ${seconds}초 남았어요.`);
}

export function createFlowTimer(): FlowTimerHandle {
  let presetId: FlowPresetId = 'basic';
  let stepIndex = 0;
  let timer: TimerState = createTimer(getFlowPreset(presetId).steps[0]!.seconds, Date.now(), false);
  let intervalId: number | null = null;
  let destroyed = false;

  const preset = (): ReturnType<typeof getFlowPreset> => getFlowPreset(presetId);
  const step = () => preset().steps[stepIndex]!;

  const select = h('select', {
    class: 'flow-preset__select',
    'aria-label': '토론 진행 템플릿 선택',
    onChange: (event: Event) => {
      presetId = (event.currentTarget as HTMLSelectElement).value as FlowPresetId;
      selectPreset();
    },
  });
  for (const item of FLOW_PRESETS) {
    select.append(h('option', { value: item.id, text: item.title }));
  }

  const descEl = h('p', { class: 'flow-timer__desc' });
  const stepsEl = h('ol', { class: 'flow-steps' });
  const stepLabelEl = h('span', { class: 'flow-step-label' });
  const stepTipEl = h('p', { class: 'flow-step-tip' });
  const timeEl = h('strong', { class: 'flow-timer__time', 'aria-hidden': 'true' });
  const barEl = h('progress', { class: 'flow-timer__bar', 'aria-hidden': 'true' });
  const statusEl = h('span', { class: 'flow-timer__status', text: '준비됨' });

  const primaryIcon = h('span', { class: 'icon' });
  const primaryLabel = h('span');
  const primaryButton = h(
    'button',
    { type: 'button', class: 'btn btn--dark flow-timer__primary', onClick: () => onPrimary() },
    primaryIcon,
    primaryLabel,
  );
  const nextButton = h(
    'button',
    { type: 'button', class: 'btn btn--outline', onClick: () => advance(false) },
    '다음 단계',
    iconEl('arrowRight', 18),
  );
  const resetButton = h(
    'button',
    { type: 'button', class: 'btn btn--ghost', onClick: () => resetAll() },
    iconEl('reset', 18),
    '처음부터',
  );

  const element = h(
    'section',
    { class: 'flow-timer', 'aria-labelledby': 'flow-timer-title' },
    h(
      'header',
      { class: 'flow-timer__head' },
      h(
        'div',
        null,
        h('p', { class: 'eyebrow', text: '토론 진행' }),
        h('h3', { id: 'flow-timer-title', class: 'flow-timer__title', text: '진행 템플릿 타이머' }),
      ),
      h('label', { class: 'flow-preset' }, select),
    ),
    descEl,
    stepsEl,
    h(
      'div',
      { class: 'flow-timer__now' },
      h('div', { class: 'flow-timer__step' }, stepLabelEl, stepTipEl),
      h(
        'div',
        { class: 'flow-timer__clock' },
        timeEl,
        barEl,
      ),
    ),
    h(
      'div',
      { class: 'flow-timer__foot' },
      statusEl,
      h('div', { class: 'flow-timer__controls' }, primaryButton, nextButton, resetButton),
    ),
  );

  function stopTicker(): void {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function startTicker(): void {
    stopTicker();
    if (destroyed) return;
    intervalId = window.setInterval(tick, 200);
  }

  function setPrimary(iconName: 'play' | 'pause' | 'arrowRight' | 'reset', label: string): void {
    primaryIcon.innerHTML = iconEl(iconName, 18).innerHTML;
    primaryLabel.textContent = label;
  }

  function updateClock(): void {
    const seconds = step().seconds;
    const rem = remainingSec(timer, Date.now());
    timeEl.textContent = formatStepTime(rem);
    barEl.setAttribute('max', String(seconds));
    barEl.setAttribute('value', String(Math.max(0, Math.min(seconds, rem))));
  }

  function renderSteps(): void {
    stepsEl.replaceChildren();
    preset().steps.forEach((item, index) => {
      const state = index < stepIndex ? 'done' : index === stepIndex ? 'current' : 'upcoming';
      stepsEl.append(
        h(
          'li',
          {
            class: `flow-step flow-step--${state}`,
            'aria-current': index === stepIndex ? 'step' : undefined,
          },
          h('span', { class: 'flow-step__no', 'aria-hidden': 'true', text: String(index + 1) }),
          h('span', { class: 'flow-step__name', text: item.label }),
          h('span', { class: 'flow-step__time', text: formatStepTime(item.seconds) }),
        ),
      );
    });
  }

  function renderStatic(): void {
    const currentPreset = preset();
    descEl.textContent = currentPreset.description;
    select.value = presetId;
    renderSteps();
    stepLabelEl.textContent = `단계 ${stepIndex + 1}/${currentPreset.steps.length} · ${step().label}`;
    stepTipEl.textContent = step().tip;
    nextButton.disabled = stepIndex >= currentPreset.steps.length - 1;
  }

  function syncControls(): void {
    const last = stepIndex >= preset().steps.length - 1;
    if (timer.status === 'idle') {
      statusEl.textContent = '준비됨';
      setPrimary('play', '시작');
    } else if (timer.status === 'running') {
      statusEl.textContent = '진행 중';
      setPrimary('pause', '일시정지');
    } else if (timer.status === 'paused') {
      statusEl.textContent = '일시정지됨';
      setPrimary('play', '계속');
    } else {
      statusEl.textContent = '이 단계 시간이 끝났어요';
      if (last) setPrimary('reset', '처음부터');
      else setPrimary('arrowRight', '다음 단계 시작');
    }
    updateClock();
  }

  function tick(): void {
    if (destroyed || timer.status !== 'running') {
      stopTicker();
      return;
    }
    const now = Date.now();
    const announced = dueAnnouncements(timer, now);
    timer = announced.timer;
    announceDue(announced.due, step().label);
    if (isTimerDone(timer, now)) {
      timer = normalizeTimer(timer, now);
      stopTicker();
      syncControls();
      return;
    }
    updateClock();
  }

  function selectPreset(): void {
    stopTicker();
    stepIndex = 0;
    timer = createTimer(step().seconds, Date.now(), false);
    renderStatic();
    syncControls();
  }

  function advance(autoStart: boolean): void {
    if (stepIndex >= preset().steps.length - 1) return;
    stopTicker();
    stepIndex += 1;
    timer = createTimer(step().seconds, Date.now(), autoStart);
    renderStatic();
    if (autoStart) startTicker();
    syncControls();
  }

  function resetAll(): void {
    stopTicker();
    stepIndex = 0;
    timer = createTimer(step().seconds, Date.now(), false);
    renderStatic();
    syncControls();
  }

  function onPrimary(): void {
    const now = Date.now();
    if (timer.status === 'idle') {
      timer = startTimer(timer, now);
      syncControls();
      startTicker();
    } else if (timer.status === 'running') {
      timer = pauseTimer(timer, now);
      stopTicker();
      syncControls();
    } else if (timer.status === 'paused') {
      timer = resumeTimer(timer, now);
      syncControls();
      startTicker();
    } else if (stepIndex >= preset().steps.length - 1) {
      resetAll();
    } else {
      advance(true);
    }
  }

  renderStatic();
  syncControls();

  return {
    element,
    destroy: () => {
      destroyed = true;
      stopTicker();
    },
  };
}
