import { UPDATES } from '../data/updates';
import type { Settings } from '../domain/types';
import { h } from './dom';
import { iconEl, type IconName } from '../ui/icons';
import { navigate } from './router';
import { store } from './store';

let dialogSeq = 0;
const announceTimers = new Map<string, number>();

function announceInto(id: string, message: string): void {
  const element = document.getElementById(id);
  if (!element) return;
  const previous = announceTimers.get(id);
  if (previous) window.clearTimeout(previous);
  element.textContent = '';
  const timer = window.setTimeout(() => {
    element.textContent = message;
    announceTimers.delete(id);
  }, 40);
  announceTimers.set(id, timer);
}

export function announce(message: string): void {
  announceInto('status-live', message);
}

export function announceTimer(message: string): void {
  announceInto('timer-live', message);
}

function dialogIconButton(icon: IconName, label: string, onClick: () => void): HTMLButtonElement {
  return h(
    'button',
    {
      type: 'button',
      class: 'icon-btn dialog__close',
      'aria-label': label,
      title: label,
      onClick,
    },
    iconEl(icon, 22),
  );
}

function buildDialog(
  title: string,
  options: { eyebrow?: string; className?: string } = {},
): { dialog: HTMLDialogElement; body: HTMLDivElement; titleId: string; footer: HTMLElement } {
  dialogSeq += 1;
  const titleId = `dialog-title-${dialogSeq}`;
  const dialog = h('dialog', {
    class: `dialog${options.className ? ` ${options.className}` : ''}`,
    'aria-labelledby': titleId,
  });
  const head = h(
    'header',
    { class: 'dialog__head' },
    h(
      'div',
      null,
      options.eyebrow ? h('p', { class: 'eyebrow', text: options.eyebrow }) : null,
      h('h2', { id: titleId, class: 'dialog__title', text: title }),
    ),
    dialogIconButton('close', '닫기', () => dialog.close()),
  );
  const body = h('div', {
    class: 'dialog__body',
    tabindex: '0',
    role: 'region',
    'aria-labelledby': titleId,
  });
  const footer = h('footer', { class: 'dialog__foot' });
  dialog.append(head, body, footer);
  return { dialog, body, titleId, footer };
}

function mountDialog(dialog: HTMLDialogElement, fallbackFocus?: HTMLElement | null): void {
  const root = document.getElementById('dialog-root');
  if (!root) return;
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  root.appendChild(dialog);
  dialog.showModal();
  if (fallbackFocus) fallbackFocus.focus();

  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (previous && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    },
    { once: true },
  );
}

function closeOnBackdrop(dialog: HTMLDialogElement): void {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

export function confirmDialog(options: {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  eyebrow?: string;
  focusConfirm?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let result = false;
    const { dialog, body, footer } = buildDialog(options.title, {
      eyebrow: options.eyebrow ?? '확인',
      className: 'dialog--confirm',
    });
    body.append(h('p', { class: 'dialog__text', text: options.body }));

    const cancelButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--ghost',
        autofocus: options.focusConfirm ? undefined : true,
        onClick: () => dialog.close(),
      },
      options.cancelLabel ?? '취소',
    );
    const confirmButton = h(
      'button',
      {
        type: 'button',
        class: `btn ${options.tone === 'danger' ? 'btn--danger' : 'btn--primary'}`,
        autofocus: options.focusConfirm ? true : undefined,
        onClick: () => {
          result = true;
          dialog.close();
        },
      },
      options.confirmLabel ?? '확인',
    );
    footer.append(cancelButton, confirmButton);

    dialog.addEventListener(
      'close',
      () => {
        resolve(result);
      },
      { once: true },
    );
    closeOnBackdrop(dialog);
    mountDialog(dialog);
  });
}

function radioGroup<K extends keyof Settings>(options: {
  name: K;
  legend: string;
  hint?: string;
  current: Settings[K];
  choices: { value: Settings[K]; label: string; meta?: string }[];
  onSelect: (value: Settings[K]) => void;
}): HTMLFieldSetElement {
  const groupName = `setting-${options.name}`;
  const fieldset = h('fieldset', { class: 'fieldset' });
  fieldset.append(h('legend', { class: 'fieldset__legend', text: options.legend }));
  if (options.hint) fieldset.append(h('p', { class: 'fieldset__hint', text: options.hint }));

  const row = h('div', { class: 'segmented' });
  for (const choice of options.choices) {
    const input = h('input', {
      type: 'radio',
      name: groupName,
      value: String(choice.value),
      checked: choice.value === options.current,
      class: 'segmented__input',
      'aria-label': `${options.legend} ${choice.label}${choice.meta ? `, ${choice.meta}` : ''}`,
      onChange: () => options.onSelect(choice.value),
    });
    const label = h(
      'label',
      { class: 'segmented__item' },
      input,
      h(
        'span',
        { class: 'segmented__face' },
        h('span', { class: 'segmented__label', text: choice.label }),
        choice.meta ? h('span', { class: 'segmented__meta', text: choice.meta }) : null,
      ),
    );
    row.append(label);
  }
  fieldset.append(row);
  return fieldset;
}

export function openSettings(): void {
  const s = store.getSettings();
  const { dialog, body, footer } = buildDialog('설정', { eyebrow: '이 기기에서만 적용', className: 'dialog--settings' });

  const form = h('div', { class: 'settings-form' });

  form.append(
    radioGroup({
      name: 'fontSize',
      legend: '글자 크기',
      hint: '프로젝터와 교실 뒷자리에서 읽기 편한 크기를 고르세요.',
      current: s.fontSize,
      choices: [
        { value: 'md', label: '기본', meta: '상황 24px' },
        { value: 'lg', label: '크게', meta: '상황 30px' },
        { value: 'xl', label: '아주 크게', meta: '상황 36px' },
      ],
      onSelect: (value) => store.updateSettings({ fontSize: value }),
    }),
  );

  form.append(
    radioGroup({
      name: 'thinkSec',
      legend: '생각 타이머',
      hint: '사건을 읽고 바로 손을 들기 전에 잠깐 생각할 시간을 둡니다.',
      current: s.thinkSec,
      choices: [
        { value: 0, label: '끄기', meta: '바로 선택' },
        { value: 10, label: '10초', meta: '기본' },
        { value: 20, label: '20초', meta: '천천히' },
      ],
      onSelect: (value) => store.updateSettings({ thinkSec: value }),
    }),
  );

  form.append(
    radioGroup({
      name: 'discussSec',
      legend: '토론 타이머',
      hint: '결과 화면에서 시작 버튼을 누르면 이 시간으로 돌아갑니다.',
      current: s.discussSec,
      choices: [
        { value: 60, label: '1분' },
        { value: 120, label: '2분' },
        { value: 180, label: '3분' },
      ],
      onSelect: (value) => store.updateSettings({ discussSec: value }),
    }),
  );

  const motionInput = h('input', {
    type: 'checkbox',
    name: 'reducedMotion',
    checked: s.reducedMotion,
    onChange: (event: Event) => {
      store.updateSettings({ reducedMotion: (event.currentTarget as HTMLInputElement).checked });
    },
  });
  form.append(
    h(
      'label',
      { class: 'check-row' },
      motionInput,
      h(
        'span',
        null,
        h('strong', { text: '모션 줄이기' }),
        h('span', { class: 'check-row__hint', text: '결과 막대와 화면 전환을 움직임 없이 바로 표시해요.' }),
      ),
    ),
  );

  const resetButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--danger-ghost',
      onClick: async () => {
        const confirmed = await confirmDialog({
          title: '저장한 기록을 초기화할까요?',
          body: '글자 크기·타이머 설정과 오늘 토론한 사건 기록이 이 기기에서 사라져요. 개인별 선택은 원래 저장하지 않아요.',
          confirmLabel: '모두 지우기',
          cancelLabel: '그대로 두기',
          tone: 'danger',
        });
        if (!confirmed) return;
        store.resetData();
        dialog.close();
        await navigate('#/home');
        announce('저장한 기록을 모두 지웠어요. 기본 설정으로 돌아왔습니다.');
      },
    },
    '데이터 초기화',
  );

  const resetBlock = h(
    'section',
    { class: 'settings-danger', 'aria-labelledby': 'settings-reset-title' },
    h('h3', { id: 'settings-reset-title', class: 'settings-danger__title', text: '이 기기의 기록' }),
    h('p', { class: 'fieldset__hint', text: '진행 기록과 수업 순서는 이 브라우저에만 저장됩니다. 초기화해도 사건 카드는 그대로 남아요.' }),
    resetButton,
  );
  form.append(resetBlock);
  body.append(form);

  footer.append(
    h('p', {
      class: 'dialog__privacy',
      text: '설정과 오늘 토론한 사건 수만 저장합니다. 학생 이름과 개인별 선택은 저장하지 않아요.',
    }),
    h('button', { type: 'button', class: 'btn btn--primary', onClick: () => dialog.close() }, '닫기'),
  );

  closeOnBackdrop(dialog);
  mountDialog(dialog);
}

function shortcutRow(keys: string[], description: string): HTMLTableRowElement {
  const keyCell = h('th', { scope: 'row' });
  keys.forEach((key, index) => {
    if (index > 0) keyCell.append(' ');
    keyCell.append(h('kbd', { text: key }));
  });
  return h('tr', null, keyCell, h('td', { text: description }));
}

export function openHelp(): void {
  const { dialog, body, footer } = buildDialog('사용 안내와 단축키', { eyebrow: '교실 재판소 도움말', className: 'dialog--help' });

  const table = h(
    'table',
    { class: 'shortcut-table' },
    h('caption', { class: 'sr-only', text: '키보드 단축키' }),
    h(
      'thead',
      null,
      h('tr', null, h('th', { scope: 'col', text: '키' }), h('th', { scope: 'col', text: '동작' })),
    ),
    h(
      'tbody',
      null,
      shortcutRow(['1'], 'A 선택 · 손들기에서는 A에 1표 추가'),
      shortcutRow(['2'], 'B 선택 · 손들기에서는 B에 1표 추가'),
      shortcutRow(['3'], '판단 보류 선택 · 손들기에서는 보류에 1표 추가'),
      shortcutRow(['←', '→'], '이전 사건 · 다음 사건'),
      shortcutRow(['R'], '결과 공개 · 결과 화면에서는 숨기기/다시 보기'),
      shortcutRow(['F'], '전체 화면 들어가기 · 나가기'),
      shortcutRow(['P'], '발표 모드 들어가기 · 나가기 (Esc로도 종료)'),
      shortcutRow(['?'], '이 도움말 열기'),
      shortcutRow(['Esc'], '대화상자 닫기'),
    ),
  );

  body.append(
    h(
      'section',
      { class: 'help-section' },
      h('h3', { text: '수업에서 이렇게 써요' }),
      h(
        'ol',
        { class: 'help-steps' },
        h('li', { text: '홈에서 오늘의 사건이나 목록의 사건을 고릅니다.' }),
        h('li', { text: '상황과 질문을 읽고, 생각 타이머가 끝나면 판정합니다.' }),
        h('li', { text: '결과 분포를 본 뒤 양쪽 논거를 펼쳐 읽습니다.' }),
        h('li', { text: '토론 질문으로 대화를 이어 가고, 필요하면 토론 타이머를 씁니다.' }),
      ),
    ),
    h(
      'section',
      { class: 'help-section' },
      h('h3', { text: '진행 방식' }),
      h(
        'ul',
        { class: 'help-list' },
        h('li', null, h('strong', { text: '손들기 ' }), '프로젝터 앞에서 교사가 손든 수를 세어 +1, −1로 기록합니다.'),
        h('li', null, h('strong', { text: '릴레이 ' }), '기기 한 대를 돌려가며 한 사람씩 익명으로 투표합니다. 넘김 화면에는 앞사람의 선택이 보이지 않고, 중간 집계도 나오지 않습니다.'),
        h('li', null, h('strong', { text: '혼자 ' }), '한 사람이 바로 판정하고 양쪽 논거를 읽습니다. 학급 비율처럼 보이는 가짜 수치는 만들지 않습니다.'),
        h('li', null, h('strong', { text: 'QR 투표 ' }), '인터넷이 되는 교실에서 학생 개인 기기로 참여합니다. 결과는 선생님이 공개할 때 학생 화면에도 함께 나타납니다.'),
      ),
    ),
    h(
      'section',
      { class: 'help-section' },
      h('h3', { text: '교사용 안내' }),
      h('p', {
        text: '모든 사건은 가상의 인물과 상황입니다. 실제 학급 학생 이름이나 실제 학교 사건을 소재로 쓰지 않았습니다. 민감한 주제의 카드에는 사건 화면 아래에 교사용 메모가 있습니다.',
      }),
      h('p', {
        text: '결과 화면의 결과 숨기기는 분포와 안내 문구만 가리고 양쪽 논거와 토론 질문은 그대로 둡니다. 다시 보여도 오늘 토론 횟수는 늘지 않습니다.',
      }),
    ),
    h(
      'section',
      { class: 'help-section' },
      h('h3', { text: '키보드 단축키' }),
      table,
      h('p', {
        class: 'help-note',
        text: '생각 타이머가 끝나거나 건너뛰기 전에는 1·2·3이 동작하지 않아요. 릴레이에서는 차례가 돌아왔을 때만 동작합니다.',
      }),
    ),
  );

  footer.append(h('button', { type: 'button', class: 'btn btn--primary', onClick: () => dialog.close() }, '닫기'));
  closeOnBackdrop(dialog);
  mountDialog(dialog);
}

function formatUpdateDate(date: string): string {
  const [year, month, day] = date.split('-');
  if (!year || !month || !day) return date;
  return `${year}년 ${Number(month)}월 ${Number(day)}일`;
}

export function openUpdates(): void {
  const { dialog, body, footer } = buildDialog('업데이트 내역', { eyebrow: '처음부터 지금까지', className: 'dialog--updates' });
  body.append(
    h('p', {
      class: 'dialog__text',
      text: '교실 재판소가 처음 만들어지고 지금 모습이 되기까지의 기록입니다.',
    }),
  );

  const timeline = h('ol', { class: 'timeline' });
  for (const update of UPDATES) {
    const item = h(
      'li',
      { class: 'timeline__item' },
      h('time', { class: 'timeline__date', datetime: update.date, text: formatUpdateDate(update.date) }),
      h(
        'ul',
        { class: 'timeline__entries' },
        ...update.entries.map((entry) => h('li', { text: entry })),
      ),
    );
    timeline.append(item);
  }
  body.append(timeline);

  footer.append(h('button', { type: 'button', class: 'btn btn--primary', onClick: () => dialog.close() }, '닫기'));
  closeOnBackdrop(dialog);
  mountDialog(dialog);
}
