import { announce, confirmDialog } from '../app/dialogs';
import { h, type Child } from '../app/dom';
import { caseHash, hostHash, navigate } from '../app/router';
import { store } from '../app/store';
import { AGE_LABELS, CASES, CATEGORY_LABELS, getCase, getCaseNumber } from '../data/catalog';
import { neighborCase, pickRandomCase } from '../domain/cases';
import { RELAY_COPY, RESULT_HIDE_COPY } from '../domain/copy';
import { canRevealRelay, castRelayVote, nextRelayVoter, startRelay, stopRelay } from '../domain/relay';
import { tally } from '../domain/tally';
import { ZERO_COUNTS, type Choice, type Counts, type CourtCase, type RelayState, type TallyResult, type VoteMode } from '../domain/types';
import { isQrEnabled } from '../realtime/config';
import { roomErrorMessage } from '../realtime/room';
import { findHostRoomForCase } from '../realtime/session';
import { createArgumentsSection, type ArgumentsSection } from './arguments';
import { createFlowTimer, type FlowTimerHandle } from './flow-timer';
import { iconEl } from './icons';
import {
  buildCurriculumRow,
  buildLessonMetaDetails,
  buildReflectionSection,
  buildTalkFramesSection,
} from './lesson-extras';
import { createQrRoomForCase } from './qr-open';
import {
  buildDistributionSection,
  buildHiddenPlaceholder,
  buildPromptsSection,
  buildSoloChoiceSection,
  buildTagMessage,
  choiceText,
  modeLabel,
  resultLabel,
  sideKey,
} from './result';
import {
  createDiscussionTimer,
  createThinkTimer,
  type DiscussionTimerHandle,
  type ThinkTimerHandle,
} from './timers';
import { createReadAloudButton, type ReadAloudHandle } from './tts';
import type { ViewInstance } from './types';
import { printWorksheet } from './worksheet';

const CHOICES: readonly Choice[] = ['a', 'b', 'abstain'];
const HANDS_MIN = 1;
const HANDS_MAX = 40;
const HANDS_DEFAULT = 30;
const RELAY_DEFAULT = 6;

function sumCounts(counts: Counts): number {
  return counts.a + counts.b + counts.abstain;
}

function choiceDisplayName(caseData: CourtCase, choice: Choice): string {
  return resultLabel(caseData, choice);
}

function buildChoiceList(
  caseData: CourtCase,
  onChoose: (choice: Choice) => void,
): {
  element: HTMLDivElement;
  buttons: Record<Choice, HTMLButtonElement>;
  setDisabled: (disabled: boolean) => void;
} {
  const buttons = {} as Record<Choice, HTMLButtonElement>;

  const makeButton = (choice: Choice, ariaLabel: string, content: Child[]): HTMLButtonElement => {
    const button = h(
      'button',
      {
        type: 'button',
        class: `choice-btn choice-btn--${choice}`,
        'data-choice': choice,
        'aria-label': ariaLabel,
        onClick: () => onChoose(choice),
      },
      h('span', { class: `choice-btn__band choice-band--${choice}`, 'aria-hidden': 'true' }),
      ...content,
      iconEl('arrowRight', 22, 'choice-btn__arrow'),
    );
    buttons[choice] = button;
    return button;
  };

  const list = h(
    'div',
    { class: 'choice-list', role: 'group', 'aria-label': '판정 선택' },
    makeButton('a', `A, ${caseData.options[0].label}로 판정하기`, [
      h('span', { class: 'choice-btn__key', 'aria-hidden': 'true', text: 'A' }),
      h('span', { class: 'choice-btn__label', text: caseData.options[0].label }),
    ]),
    makeButton('b', `B, ${caseData.options[1].label}로 판정하기`, [
      h('span', { class: 'choice-btn__key', 'aria-hidden': 'true', text: 'B' }),
      h('span', { class: 'choice-btn__label', text: caseData.options[1].label }),
    ]),
    makeButton('abstain', '판단 보류, 더 생각해 볼래요', [
      h('span', { class: 'choice-btn__key choice-btn__key--abstain', 'aria-hidden': 'true', text: '보류' }),
      h(
        'span',
        { class: 'choice-btn__text' },
        h('span', { class: 'choice-btn__label', text: '판단 보류' }),
        h('span', { class: 'choice-btn__sub', text: '더 생각해 볼래요' }),
      ),
    ]),
  );

  return {
    element: list,
    buttons,
    setDisabled: (disabled: boolean) => {
      CHOICES.forEach((choice) => {
        buttons[choice].disabled = disabled;
      });
    },
  };
}

export function createCaseView(caseId: string, modeOverride?: VoteMode): ViewInstance {
  const foundCase = getCase(caseId);
  if (!foundCase) {
    throw new RangeError(`사건을 찾을 수 없습니다: ${caseId}`);
  }
  const caseData: CourtCase = foundCase;

  const settings = store.getSettings();
  const thinkSec = settings.thinkSec;
  const qrAvailable = isQrEnabled();
  const number = getCaseNumber(caseData.id);

  let mode: VoteMode = modeOverride ?? store.getPreferredMode();
  if (mode === 'qr' && !qrAvailable) mode = 'hands';
  if (modeOverride) store.setPreferredMode(mode);

  store.markCaseOpened(caseData.id);

  // Page-local state. Individual votes live only in memory until the result is revealed.
  let phase: 'card' | 'result' = 'card';
  let destroyed = false;
  let root = h('div', { class: 'view case-view' });
  let actionZoneRef: HTMLElement | null = null;
  let cardThinkComplete = thinkSec === 0;
  let handsCounts: Counts = { ...ZERO_COUNTS };
  let handsClassSize = HANDS_DEFAULT;
  let relay: RelayState | null = null;
  let relayTotal = RELAY_DEFAULT;
  let soloChoiceForResult: Choice | null = null;

  let resultMode: VoteMode = mode;
  let resultCounts: Counts | null = null;
  let resultTally: TallyResult | null = null;
  let resultSummary = '';
  let resultHidden = false;
  let round: 1 | 2 = 1;
  let firstRoundMode: 'hands' | 'relay' | 'solo' | null = null;
  let baselineCounts: Counts | null = null;
  let baselineSoloChoice: Choice | null = null;
  let resultHideButton: HTMLButtonElement | null = null;
  let revealBlockEl: HTMLElement | null = null;
  let placeholderEl: HTMLElement | null = null;

  let activeThink: ThinkTimerHandle | null = null;
  let argsSection: ArgumentsSection | null = null;
  let discussionTimer: DiscussionTimerHandle | null = null;
  let flowTimer: FlowTimerHandle | null = null;
  let readAloud: ReadAloudHandle | null = null;
  let keyChoiceHandler: ((choice: Choice) => void) | null = null;
  let keyRevealHandler: (() => void) | null = null;

  let qrExpected = 30;
  let qrPersistHost = false;
  let qrBusy = false;
  let qrError: string | null = null;

  function disposeThinkTimer(): void {
    activeThink?.destroy();
    activeThink = null;
  }

  function clearActionHandlers(): void {
    keyChoiceHandler = null;
    keyRevealHandler = null;
  }

  function disposeReadAloud(): void {
    readAloud?.destroy();
    readAloud = null;
  }

  function disposeResultParts(): void {
    argsSection?.destroy();
    argsSection = null;
    discussionTimer?.destroy();
    discussionTimer = null;
    flowTimer?.destroy();
    flowTimer = null;
    disposeReadAloud();
    resultHideButton = null;
    revealBlockEl = null;
    placeholderEl = null;
  }

  function focusById(id: string): void {
    const target = root.querySelector<HTMLElement>(`#${id}`);
    target?.focus({ preventScroll: true });
  }

  function playlistIds(): string[] {
    return store.getPlaylist().filter((id) => Boolean(getCase(id)));
  }

  function nextCaseForResult(): CourtCase {
    const ids = playlistIds();
    const index = ids.indexOf(caseData.id);
    const nextId = index >= 0 ? ids[index + 1] : undefined;
    if (nextId) {
      const found = getCase(nextId);
      if (found) return found;
    }
    return neighborCase(CASES, caseData.id, 1);
  }

  function buildTopline(): HTMLElement {
    const index = CASES.findIndex((item) => item.id === caseData.id);
    const playlist = playlistIds();
    const playlistIndex = playlist.indexOf(caseData.id);
    return h(
      'div',
      { class: 'case-topline' },
      h('a', { class: 'topline-link', href: '#/home' }, iconEl('arrowLeft', 18), '홈'),
      h(
        'p',
        { class: 'case-topline__folio' },
        '사건 ',
        h('strong', { text: String(index + 1).padStart(2, '0') }),
        ` / ${CASES.length}`,
        playlistIndex >= 0
          ? h('span', { class: 'case-topline__playlist', text: ` · 수업 순서 ${playlistIndex + 1}/${playlist.length}` })
          : null,
      ),
      h(
        'div',
        { class: 'case-topline__tools' },
        h(
          'button',
          {
            type: 'button',
            class: 'tool-btn',
            'aria-label': '이전 사건',
            title: '이전 사건',
            onClick: () => void navigate(caseHash(neighborCase(CASES, caseData.id, -1).id)),
          },
          iconEl('arrowLeft', 20),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'tool-btn',
            'aria-label': '다음 사건',
            title: '다음 사건',
            onClick: () => void navigate(caseHash(neighborCase(CASES, caseData.id, 1).id)),
          },
          iconEl('arrowRight', 20),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'tool-btn tool-btn--text',
            'aria-label': '랜덤 사건',
            title: '랜덤 사건',
            onClick: () => {
              const picked = pickRandomCase(CASES, caseData.id);
              void navigate(caseHash(picked.id));
            },
          },
          iconEl('shuffle', 20),
          h('span', { class: 'tool-btn__text', text: '랜덤' }),
        ),
      ),
    );
  }

  function buildSheetHeader(): HTMLElement {
    return h(
      'header',
      { class: 'case-header' },
      h('div', { class: 'case-header__no', 'aria-hidden': 'true', text: number }),
      h(
        'div',
        { class: 'case-header__text' },
        h(
          'div',
          { class: 'meta-row' },
          h('span', { class: 'category-pill', text: CATEGORY_LABELS[caseData.category] }),
          h('span', { class: 'meta-text', text: AGE_LABELS[caseData.ageBand] }),
        ),
        h('h1', { class: 'case-title', text: caseData.title }),
      ),
    );
  }

  function isHandsBlocked(): boolean {
    return thinkSec > 0 && !cardThinkComplete;
  }

  function hasUnrevealedActivity(): boolean {
    if (phase === 'result') return false;
    if (mode === 'hands') return sumCounts(handsCounts) > 0;
    if (mode === 'relay') return relay !== null;
    return false;
  }

  function resetModeData(): void {
    handsCounts = { ...ZERO_COUNTS };
    handsClassSize = HANDS_DEFAULT;
    relay = null;
    relayTotal = RELAY_DEFAULT;
    soloChoiceForResult = null;
  }

  async function switchMode(next: VoteMode): Promise<void> {
    if (next === mode) return;
    if (hasUnrevealedActivity()) {
      const confirmed = await confirmDialog({
        title: '진행 방식을 바꿀까요?',
        body: '지금까지 집계한 표가 사라져요. 결과를 공개하기 전에 방식을 바꾸면 이 집계는 반영되지 않아요.',
        confirmLabel: '방식 바꾸기',
        cancelLabel: '계속하기',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    mode = next;
    store.setPreferredMode(next);
    resetModeData();
    qrError = null;
    renderActionZone();
    actionZoneRef
      ?.querySelector<HTMLElement>('.mode-tab[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    announce(`${modeLabel(next)} 방식으로 바꿨어요.`);
  }

  // ---------- Card phase ----------

  function renderCardPhase(): void {
    phase = 'card';
    disposeResultParts();
    document.title = `${caseData.title} · 교실 재판소`;
    actionZoneRef = h('div', { class: 'action-zone' });
    readAloud = createReadAloudButton(
      () => `${caseData.title}. ${caseData.situation} 질문. ${caseData.question}`,
    );
    const readButton = readAloud.button;

    const sheet = h(
      'article',
      { class: 'case-sheet' },
      buildSheetHeader(),
      h(
        'div',
        { class: 'case-sheet__body' },
        h(
          'section',
          { class: 'situation-block', 'aria-labelledby': 'situation-label' },
          h(
            'div',
            { class: 'situation-label-row' },
            h('p', { class: 'kicker', id: 'situation-label', text: '사건 내용' }),
            readButton,
          ),
          h('p', { class: 'situation-text', text: caseData.situation }),
          h(
            'section',
            { class: 'question-block', 'aria-labelledby': 'question-text' },
            h('span', { class: 'question-mark', 'aria-hidden': 'true', text: 'Q' }),
            h('h2', { class: 'question-text', id: 'question-text', text: caseData.question }),
          ),
          buildCurriculumRow(caseData.id),
        ),
        round === 2
          ? h('div', { class: 'round-badge', role: 'status' }, '2차 투표 · 양쪽 논거를 읽은 뒤의 생각을 다시 골라요')
          : null,
        actionZoneRef,
        buildLessonMetaDetails(caseData.id),
        caseData.teacherNote
          ? h(
              'details',
              { class: 'teacher-note' },
              h('summary', { class: 'teacher-note__summary' }, '교사용 메모'),
              h('p', { class: 'teacher-note__body', text: caseData.teacherNote }),
            )
          : null,
      ),
    );

    root.replaceChildren(buildTopline(), sheet);
    renderActionZone();
  }

  function renderActionZone(): void {
    if (!actionZoneRef || destroyed) return;
    disposeThinkTimer();
    clearActionHandlers();

    const modeBar = buildModeBar();
    let panel: HTMLElement;
    if (mode === 'hands') panel = buildHandsPanel();
    else if (mode === 'solo') panel = buildSoloPanel();
    else if (mode === 'relay') panel = buildRelayPanel();
    else panel = buildQrPanel();

    actionZoneRef.replaceChildren(modeBar, panel);
  }

  function buildModeBar(): HTMLElement {
    if (round === 2) {
      return h(
        'div',
        { class: 'mode-bar' },
        h('span', { class: 'mode-bar__label', text: '2차 투표' }),
        h('span', { class: 'round-mode-chip', text: `${modeLabel(mode)} 방식 그대로 다시 투표해요` }),
      );
    }
    const modes: VoteMode[] = ['hands', 'relay', 'solo'];
    if (qrAvailable) modes.push('qr');
    const tabs = h('div', { class: 'mode-tabs' });

    for (const item of modes) {
      const label = item === 'hands' ? '손들기' : item === 'relay' ? '릴레이' : item === 'solo' ? '혼자' : 'QR 투표';
      tabs.append(
        h(
          'button',
          {
            type: 'button',
            class: 'mode-tab',
            'aria-pressed': String(mode === item),
            disabled: qrBusy,
            onClick: () => void switchMode(item),
          },
          item === 'qr' ? iconEl('qr', 18) : null,
          label,
        ),
      );
    }

    return h(
      'div',
      { class: 'mode-bar' },
      h('span', { class: 'mode-bar__label', text: '진행 방식' }),
      tabs,
    );
  }

  function buildHandsPanel(): HTMLElement {
    const thinkSlot = h('div', { class: 'think-slot' });
    const plus = {} as Record<Choice, HTMLButtonElement>;
    const minus = {} as Record<Choice, HTMLButtonElement>;
    const countEls = {} as Record<Choice, HTMLElement>;

    const sizeValue = h('output', { class: 'size-stepper__value', 'aria-live': 'polite', text: `${handsClassSize}명` });
    const totalEl = h('p', { class: 'hands-total', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const sizeMinus = h(
      'button',
      {
        type: 'button',
        class: 'step-btn',
        'aria-label': '학급 인원 1명 줄이기',
        onClick: () => changeClassSize(-1),
      },
      iconEl('minus', 18),
    );
    const sizePlus = h(
      'button',
      {
        type: 'button',
        class: 'step-btn',
        'aria-label': '학급 인원 1명 늘리기',
        onClick: () => changeClassSize(1),
      },
      iconEl('plus', 18),
    );

    const grid = h('div', { class: 'count-grid hands-grid' });

    for (const key of CHOICES) {
      const countEl = h('strong', { class: 'count-tile__num', text: '0' });
      const plusBtn = h(
        'button',
        {
          type: 'button',
          class: 'vote-step vote-step--plus',
          onClick: () => addVote(key),
        },
        iconEl('plus', 22),
      );
      const minusBtn = h(
        'button',
        {
          type: 'button',
          class: 'vote-step vote-step--minus',
          onClick: () => removeVote(key),
        },
        iconEl('minus', 22),
      );
      plus[key] = plusBtn;
      minus[key] = minusBtn;
      countEls[key] = countEl;

      const titleText = key === 'abstain' ? '판단 보류' : caseData.options[key === 'a' ? 0 : 1].label;
      grid.append(
        h(
          'div',
          { class: `count-tile count-tile--${key}` },
          h('div', { class: `count-tile__band choice-band--${key}`, 'aria-hidden': 'true' }),
          h(
            'div',
            { class: 'count-tile__head' },
            h('span', { class: `side-key side-key--${key}`, 'aria-hidden': 'true', text: sideKey(key) }),
            h(
              'span',
              { class: 'count-tile__names' },
              h('span', { class: 'count-tile__name', text: titleText }),
              key === 'abstain' ? h('span', { class: 'count-tile__sub', text: '더 생각해 볼래요' }) : null,
            ),
          ),
          h('div', { class: 'count-tile__readout' }, countEl, h('span', { class: 'count-tile__unit', text: '표' })),
          h('div', { class: 'count-tile__controls' }, minusBtn, plusBtn),
        ),
      );
    }

    const revealHint = h('p', { class: 'action-hint' });
    const revealBtn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn--lg btn-pulse', onClick: () => revealHands() },
      '결과 공개',
      iconEl('arrowRight', 20),
    );

    function sync(): void {
      const total = sumCounts(handsCounts);
      const blocked = isHandsBlocked();
      for (const key of CHOICES) {
        countEls[key].textContent = String(handsCounts[key]);
        const plusBtn = plus[key];
        const minusBtn = minus[key];
        plusBtn.disabled = blocked || total >= handsClassSize;
        minusBtn.disabled = blocked || handsCounts[key] <= 0;
        plusBtn.setAttribute(
          'aria-label',
          `${choiceDisplayName(caseData, key)}에 1표 추가, 현재 ${handsCounts[key]}표`,
        );
        minusBtn.setAttribute(
          'aria-label',
          `${choiceDisplayName(caseData, key)}에서 1표 빼기, 현재 ${handsCounts[key]}표`,
        );
      }
      sizeValue.textContent = `${handsClassSize}명`;
      sizeMinus.disabled = handsClassSize <= HANDS_MIN || handsClassSize - 1 < total;
      sizePlus.disabled = handsClassSize >= HANDS_MAX;
      totalEl.textContent = `합계 ${total} / ${handsClassSize}명`;
      revealBtn.disabled = blocked || total < 1;
      revealBtn.classList.toggle('btn-pulse', !revealBtn.disabled);
      revealHint.textContent = blocked
        ? '생각 타이머가 끝나면 표를 넣고 결과를 공개할 수 있어요.'
        : total < 1
          ? '손든 학생 수를 기록하면 결과를 공개할 수 있어요.'
          : total >= handsClassSize
            ? '학급 인원만큼 모두 기록했어요. 결과를 공개해도 좋아요.'
            : `아직 ${handsClassSize - total}명의 자리가 남아 있어요. 다 세었으면 결과를 공개하세요.`;
    }

    function addVote(key: Choice): void {
      if (isHandsBlocked()) return;
      const total = sumCounts(handsCounts);
      if (total >= handsClassSize) return;
      const source = plus[key];
      const hadFocus = source === document.activeElement;
      handsCounts = { ...handsCounts, [key]: handsCounts[key] + 1 };
      sync();
      announce(`${choiceDisplayName(caseData, key)} ${handsCounts[key]}표. 합계 ${sumCounts(handsCounts)}표.`);
      if (hadFocus && source.disabled) {
        minus[key].focus();
        announce('학급 인원만큼 모았어요. 더 기록하려면 학급 인원을 늘려 주세요.');
      }
    }

    function removeVote(key: Choice): void {
      if (isHandsBlocked() || handsCounts[key] <= 0) return;
      const source = minus[key];
      const hadFocus = source === document.activeElement;
      handsCounts = { ...handsCounts, [key]: handsCounts[key] - 1 };
      sync();
      announce(`${choiceDisplayName(caseData, key)} ${handsCounts[key]}표. 합계 ${sumCounts(handsCounts)}표.`);
      if (hadFocus && source.disabled) plus[key].focus();
    }

    function changeClassSize(delta: number): void {
      const total = sumCounts(handsCounts);
      const source = delta < 0 ? sizeMinus : sizePlus;
      const hadFocus = source === document.activeElement;
      const next = Math.min(HANDS_MAX, Math.max(HANDS_MIN, handsClassSize + delta));
      if (next < total) return;
      handsClassSize = next;
      sync();
      announce(`학급 인원을 ${handsClassSize}명으로 바꿨어요.`);
      if (hadFocus && source.disabled) {
        (delta < 0 ? sizePlus : sizeMinus).focus();
      }
    }

    function revealHands(): void {
      if (isHandsBlocked() || sumCounts(handsCounts) < 1) return;
      enterGroupResult('hands', handsCounts);
    }

    if (thinkSec > 0 && !cardThinkComplete) {
      const timer = createThinkTimer(thinkSec, {
        onDone: (reason, focusWasInside) => {
          activeThink = null;
          cardThinkComplete = true;
          if (reason === 'skipped') announce('생각 타이머를 건너뛰었어요. 이제 표를 넣을 수 있어요.');
          sync();
          if (focusWasInside) plus.a.focus();
        },
      });
      activeThink = timer;
      thinkSlot.append(timer.element);
    }

    keyChoiceHandler = (choice) => addVote(choice);
    keyRevealHandler = () => {
      if (!revealBtn.disabled) revealHands();
    };

    sync();

    return h(
      'div',
      { class: 'hands-panel' },
      h(
        'div',
        { class: 'hands-top' },
        h(
          'div',
          { class: 'size-stepper', role: 'group', 'aria-label': '학급 인원' },
          h('span', { class: 'size-stepper__label', text: '학급 인원' }),
          sizeMinus,
          sizeValue,
          sizePlus,
        ),
        totalEl,
      ),
      thinkSlot,
      grid,
      h(
        'div',
        { class: 'action-foot' },
        revealHint,
        revealBtn,
      ),
    );
  }

  function buildSoloPanel(): HTMLElement {
    const thinkSlot = h('div', { class: 'think-slot' });
    const isBlocked = (): boolean => thinkSec > 0 && !cardThinkComplete;

    const choices = buildChoiceList(caseData, (choice) => {
      if (isBlocked()) return;
      enterSoloResult(choice);
    });
    choices.setDisabled(isBlocked());

    if (thinkSec > 0 && !cardThinkComplete) {
      const timer = createThinkTimer(thinkSec, {
        onDone: (reason, focusWasInside) => {
          activeThink = null;
          cardThinkComplete = true;
          if (reason === 'skipped') announce('생각 타이머를 건너뛰었어요. 이제 선택할 수 있어요.');
          choices.setDisabled(false);
          if (focusWasInside) choices.buttons.a.focus();
        },
      });
      activeThink = timer;
      thinkSlot.append(timer.element);
    }

    keyChoiceHandler = (choice) => {
      if (isBlocked()) return;
      enterSoloResult(choice);
    };

    return h(
      'div',
      { class: 'solo-panel' },
      h(
        'div',
        { class: 'action-head' },
        h('h2', { class: 'action-title', text: '혼자 판정하기' }),
        h('p', {
          class: 'action-lead',
          text: '선택하면 내 판정과 양쪽 논거를 바로 볼 수 있어요. 학급 비율처럼 보이는 가짜 수치는 만들지 않아요.',
        }),
      ),
      thinkSlot,
      choices.element,
    );
  }

  // ---------- Relay ----------

  function buildRelayPanel(): HTMLElement {
    if (!relay) return buildRelaySetup();
    if (relay.stoppedEarly) return buildRelayDone(true);
    if (relay.cast >= relay.totalVoters) return buildRelayDone(false);
    if (relay.betweenVoters) return buildRelayHandoff();
    return buildRelayActive();
  }

  function buildRelaySetup(): HTMLElement {
    const valueEl = h('strong', { class: 'relay-count__value', text: String(relayTotal) });
    const range = h('input', {
      type: 'range',
      id: 'relay-total',
      class: 'size-range',
      min: '2',
      max: '30',
      step: '1',
      value: String(relayTotal),
      'aria-describedby': 'relay-total-hint',
      onInput: (event: Event) => {
        relayTotal = Number((event.currentTarget as HTMLInputElement).value);
        valueEl.textContent = String(relayTotal);
      },
    });

    const startButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--primary btn--lg btn-pulse',
        onClick: () => {
          relay = startRelay(relayTotal);
          renderActionZone();
          focusById('relay-stage-title');
          announce(`릴레이 투표를 시작했어요. ${relayTotal}명 중 첫 번째 사람에게 기기를 건네주세요.`);
        },
      },
      '투표 시작',
      iconEl('arrowRight', 20),
    );

    return h(
      'div',
      { class: 'relay-panel relay-setup' },
      h(
        'div',
        { class: 'action-head' },
        h('h2', { class: 'action-title', text: '릴레이 투표 준비' }),
        h('p', {
          class: 'action-lead',
          text: '기기 한 대를 돌려가며 한 사람씩 익명으로 투표해요. 투표하는 동안에는 중간 집계를 보여주지 않고, 전원이 끝나거나 그만 받은 뒤에만 결과를 공개할 수 있어요.',
        }),
      ),
      h(
        'div',
        { class: 'relay-count' },
        h('label', { class: 'relay-count__label', for: 'relay-total', text: '총 인원' }),
        h('div', { class: 'relay-count__readout' }, valueEl, h('span', { text: '명' })),
      ),
      range,
      h('p', { class: 'field-hint', id: 'relay-total-hint', text: '2명에서 30명까지 정할 수 있어요. 기본은 6명이에요.' }),
      h('div', { class: 'action-foot action-foot--end' }, startButton),
    );
  }

  function buildRelayProgress(cast: number, total: number, stopped = false): HTMLElement {
    return h(
      'div',
      { class: 'relay-progress-wrap' },
      h(
        'p',
        { class: 'relay-progress' },
        '릴레이 투표 · ',
        h('strong', { text: String(cast) }),
        stopped ? '명 참여' : ` / ${total}명 완료`,
      ),
      h('progress', {
        class: 'relay-progress__bar',
        max: String(total),
        value: String(cast),
        'aria-hidden': 'true',
      }),
    );
  }

  function buildRelayHandoff(): HTMLElement {
    if (!relay) return h('div');
    const cast = relay.cast;
    const total = relay.totalVoters;

    const ready = (): void => {
      if (!relay || !relay.betweenVoters) return;
      try {
        relay = nextRelayVoter(relay);
      } catch {
        return;
      }
      renderActionZone();
      focusById('relay-active-title');
    };

    const askStop = async (): Promise<void> => {
      if (!relay) return;
      const confirmed = await confirmDialog({
        title: '남은 사람은 건너뛸까요?',
        body: '남은 사람은 건너뛰고 지금까지의 결과를 볼까요? 지금까지 기록된 표만 결과에 반영돼요.',
        confirmLabel: '그만 받기',
        cancelLabel: '계속 받기',
      });
      if (!confirmed || !relay) return;
      try {
        relay = stopRelay(relay);
      } catch {
        return;
      }
      renderActionZone();
      focusById('relay-stage-title');
      announce('투표를 마쳤어요. 결과를 공개할 수 있어요.');
    };

    return h(
      'div',
      { class: 'relay-stage relay-handoff' },
      buildRelayProgress(cast, total),
      h('h2', {
        class: 'relay-title',
        id: 'relay-stage-title',
        tabindex: '-1',
        text: RELAY_COPY.handoffTitle,
      }),
      h('p', { class: 'relay-note', text: RELAY_COPY.handoffNote }),
      h(
        'div',
        { class: 'relay-actions' },
        h(
          'button',
          { type: 'button', class: 'btn btn--primary btn--lg btn-pulse', onClick: ready },
          RELAY_COPY.readyButton,
          iconEl('arrowRight', 20),
        ),
        cast >= 1
          ? h(
              'button',
              { type: 'button', class: 'btn btn--ghost', onClick: () => void askStop() },
              RELAY_COPY.stopButton,
            )
          : null,
      ),
    );
  }

  function buildRelayActive(): HTMLElement {
    if (!relay) return h('div');
    const cast = relay.cast;
    const total = relay.totalVoters;
    const thinkSlot = h('div', { class: 'think-slot' });

    const castVote = (choice: Choice): void => {
      if (!relay || relay.betweenVoters || relay.stoppedEarly || relay.cast >= relay.totalVoters) return;
      const wasBlocked = activeThink?.isBlocked() ?? false;
      if (wasBlocked) return;
      try {
        relay = castRelayVote(relay, choice);
      } catch {
        return;
      }
      const finished = relay.cast >= relay.totalVoters;
      renderActionZone();
      focusById('relay-stage-title');
      if (finished) {
        announce('모든 투표가 끝났어요. 결과를 공개할 수 있어요.');
      } else {
        announce('투표가 기록됐어요. 다음 사람에게 기기를 넘겨주세요.');
      }
    };

    const choices = buildChoiceList(caseData, castVote);
    choices.setDisabled(thinkSec > 0);

    if (thinkSec > 0) {
      const timer = createThinkTimer(thinkSec, {
        onDone: (reason, focusWasInside) => {
          activeThink = null;
          if (reason === 'skipped') announce('생각 타이머를 건너뛰었어요. 이제 선택할 수 있어요.');
          choices.setDisabled(false);
          if (focusWasInside) choices.buttons.a.focus();
        },
      });
      activeThink = timer;
      thinkSlot.append(timer.element);
    }

    keyChoiceHandler = (choice) => {
      if (activeThink?.isBlocked()) return;
      castVote(choice);
    };

    return h(
      'div',
      { class: 'relay-stage relay-active' },
      buildRelayProgress(cast, total),
      h('h2', {
        class: 'relay-subtitle',
        id: 'relay-active-title',
        tabindex: '-1',
        text: '지금 투표할 차례예요',
      }),
      h('p', {
        class: 'relay-note',
        text: '상황과 질문을 다시 읽고 하나를 고르세요. 선택하면 바로 다음 사람에게 넘어가요.',
      }),
      thinkSlot,
      choices.element,
    );
  }

  function buildRelayDone(stopped: boolean): HTMLElement {
    if (!relay) return h('div');
    const cast = relay.cast;
    const total = relay.totalVoters;

    const reveal = (): void => {
      if (!relay || !canRevealRelay(relay)) return;
      enterGroupResult('relay', relay.counts);
    };
    keyRevealHandler = reveal;

    return h(
      'div',
      { class: 'relay-stage relay-done' },
      buildRelayProgress(cast, total, stopped),
      h('h2', {
        class: 'relay-title',
        id: 'relay-stage-title',
        tabindex: '-1',
        text: stopped ? RELAY_COPY.stoppedTitle : RELAY_COPY.doneTitle,
      }),
      h('p', {
        class: 'relay-note',
        text: stopped
          ? `참여한 ${cast}명의 표로 결과를 공개할 수 있어요.`
          : '익명 투표가 모두 끝났어요. 이제 결과를 공개할 수 있어요.',
      }),
      h(
        'div',
        { class: 'relay-actions' },
        h(
          'button',
          { type: 'button', class: 'btn btn--primary btn--lg btn-pulse', onClick: reveal },
          RELAY_COPY.revealButton,
          iconEl('arrowRight', 20),
        ),
      ),
    );
  }

  // ---------- QR entry (Phase 2) ----------

  function buildQrPanel(): HTMLElement {
    const existing = findHostRoomForCase(caseData.id);
    const online = navigator.onLine;
    const rangeId = `qr-expected-${caseData.id}`;
    const rangeHintId = `qr-range-hint-${caseData.id}`;
    const output = h('output', { class: 'range-label__output', for: rangeId, text: `${qrExpected}명` });

    const range = h('input', {
      type: 'range',
      id: rangeId,
      class: 'size-range',
      min: '2',
      max: '30',
      step: '1',
      value: String(qrExpected),
      'aria-describedby': rangeHintId,
      onInput: (event: Event) => {
        qrExpected = Number((event.currentTarget as HTMLInputElement).value);
        output.textContent = `${qrExpected}명`;
      },
    });

    const openButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--primary btn--lg btn-pulse',
        onClick: () => void openQrRoom(openButton),
      },
      iconEl('qr', 20),
      qrBusy ? '방 만드는 중…' : 'QR 투표 열기',
    );
    if (qrBusy) openButton.disabled = true;

    async function openQrRoom(button: HTMLButtonElement): Promise<void> {
      if (qrBusy) return;
      if (!navigator.onLine) {
        qrError = '오프라인 상태예요. QR 투표는 인터넷 연결이 필요해요. 연결한 뒤 다시 시도하거나 손들기 모드로 진행해 주세요.';
        renderActionZone();
        return;
      }
      qrBusy = true;
      qrError = null;
      button.disabled = true;
      button.replaceChildren(iconEl('qr', 20), '방 만드는 중…');
      announce('QR 방을 만드는 중이에요.');
      try {
        const { code } = await createQrRoomForCase(caseData.id, qrExpected, qrPersistHost);
        qrBusy = false;
        if (destroyed) return;
        mode = 'qr';
        store.setPreferredMode('qr');
        await navigate(hostHash(code));
      } catch (error) {
        qrBusy = false;
        if (destroyed) return;
        qrError = roomErrorMessage(error);
        renderActionZone();
        root.querySelector<HTMLElement>('.qr-panel__error')?.focus();
        announce(qrError);
      }
    }

    const resume = existing
      ? h(
          'div',
          { class: 'qr-resume' },
          h(
            'div',
            null,
            h('strong', { text: '이 사건으로 만든 방이 있어요.' }),
            h('p', { text: `방 코드 ${existing.code} · 같은 탭에서 이어서 관리할 수 있어요.` }),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn--outline',
              onClick: () => void navigate(hostHash(existing.code)),
            },
            '방 이어서 관리',
          ),
        )
      : null;

    const errorBox = qrError
      ? h(
          'div',
          { class: 'qr-panel__error', role: 'alert', tabindex: '-1' },
          h('p', { text: qrError }),
        )
      : null;

    return h(
      'div',
      { class: 'qr-panel' },
      h(
        'div',
        { class: 'action-head' },
        h('h2', { class: 'action-title', text: 'QR 실시간 투표' }),
        h('p', {
          class: 'action-lead',
          text: '학생 개인 기기로 익명 투표를 받아요. 방을 만들면 6자리 코드와 QR이 나타나고, 결과는 선생님이 공개할 때 학생 화면에도 함께 보여요.',
        }),
      ),
      resume,
      h(
        'div',
        { class: 'qr-setup' },
        h(
          'label',
          { class: 'range-label', for: rangeId },
          '예상 인원 ',
          output,
        ),
        range,
        h('p', {
          class: 'field-hint',
          id: rangeHintId,
          text: '참여 인원 표시 N / M에 쓰여요. 실제 제출이 이 인원을 넘어도 그대로 받아요.',
        }),
        h(
          'label',
          { class: 'check-row qr-persist' },
          h('input', {
            type: 'checkbox',
            checked: qrPersistHost,
            onChange: (event: Event) => {
              qrPersistHost = (event.currentTarget as HTMLInputElement).checked;
            },
          }),
          h(
            'span',
            null,
            h('strong', { text: '이 기기에 방 관리 권한 저장(24시간)' }),
            h('span', {
              class: 'check-row__hint',
              text: '끄면 탭을 닫을 때 관리 권한이 사라져요. 공용 기기에서는 끄세요.',
            }),
          ),
        ),
      ),
      errorBox,
      h(
        'div',
        { class: 'action-foot' },
        h('p', {
          class: 'action-hint',
          text: online
            ? '인터넷 연결이 필요해요. 연결이 어려우면 손들기 모드로 이어서 수업할 수 있어요.'
            : '지금은 오프라인 상태예요. 연결되면 QR 투표를 열 수 있어요.',
        }),
        h(
          'div',
          { class: 'action-foot__buttons' },
          h(
            'button',
            { type: 'button', class: 'btn btn--ghost', onClick: () => void switchMode('hands') },
            '손들기로 진행',
          ),
          openButton,
        ),
      ),
    );
  }

  // ---------- Result phase ----------

  function enterGroupResult(nextMode: 'hands' | 'relay', counts: Counts): void {
    if (round === 1) {
      firstRoundMode = nextMode;
      baselineCounts = { ...counts };
      baselineSoloChoice = null;
    }
    resultMode = nextMode;
    resultCounts = { ...counts };
    soloChoiceForResult = null;
    exposeResult();
  }

  function enterSoloResult(choice: Choice): void {
    if (round === 1) {
      firstRoundMode = 'solo';
      baselineSoloChoice = choice;
      baselineCounts = null;
    }
    resultMode = 'solo';
    resultCounts = null;
    soloChoiceForResult = choice;
    exposeResult();
  }

  function startSecondRound(): void {
    if (round === 2 || !firstRoundMode) return;
    round = 2;
    mode = firstRoundMode;
    store.setPreferredMode(mode);
    resetModeData();
    cardThinkComplete = thinkSec === 0;
    qrError = null;
    resultCounts = null;
    resultTally = null;
    resultHidden = false;
    resultSummary = '';
    renderCardPhase();
    focusById('question-text');
    announce(
      mode === 'solo'
        ? '2차 판단을 시작해요. 양쪽 논거를 읽고 다시 골라 보세요.'
        : '2차 투표를 시작해요. 양쪽 논거를 읽고 다시 골라 보세요.',
    );
  }

  function snapshotBox(title: string, counts: Counts): HTMLElement {
    const t = tally(counts);
    const keys: Choice[] = ['a', 'b', 'abstain'];
    const list = h('ul', { class: 'round-snapshot' });
    keys.forEach((key) => {
      const label =
        key === 'abstain' ? '판단 보류' : caseData.options[key === 'a' ? 0 : 1].label;
      const percent = t.percents?.[key];
      list.append(
        h(
          'li',
          null,
          h('span', { class: 'round-snapshot__label' }, h('span', { class: `side-key side-key--${key}`, 'aria-hidden': 'true', text: sideKey(key) }), label),
          h('strong', { text: `${counts[key]}명` }),
          percent !== undefined ? h('em', { text: `${percent}%` }) : null,
        ),
      );
    });
    return h(
      'div',
      { class: 'round-card' },
      h('h3', { class: 'round-card__title', text: title }),
      h('p', { class: 'round-card__meta', text: `참여 ${t.total}명` }),
      list,
    );
  }

  function buildRoundComparison(show: boolean): HTMLElement | null {
    if (round !== 2 || !firstRoundMode || !show) return null;

    if (firstRoundMode === 'solo') {
      const first = baselineSoloChoice ?? 'abstain';
      const second = soloChoiceForResult ?? 'abstain';
      const same = first === second;
      return h(
        'section',
        { class: 'round-compare round-compare--solo', 'aria-labelledby': 'round-compare-title' },
        h('p', { class: 'eyebrow', text: '논거 읽기 전과 후' }),
        h('h3', { id: 'round-compare-title', class: 'round-compare__title', text: '1차와 2차 판단' }),
        h(
          'div',
          { class: 'round-solo-flow' },
          h('div', { class: 'round-solo-box' }, h('span', { text: '1차' }), h('strong', { text: choiceText(caseData, first) })),
          h('span', { class: 'round-arrow', 'aria-hidden': 'true', text: '→' }),
          h('div', { class: 'round-solo-box' }, h('span', { text: '2차' }), h('strong', { text: choiceText(caseData, second) })),
        ),
        h('p', {
          class: 'round-compare__note',
          text: same
            ? '같은 판정을 유지했어요. 이유가 더 분명해졌는지 이야기해 보세요.'
            : '판정이 바뀌었어요. 어느 논거가 생각을 바꾸었는지 이야기해 보세요.',
        }),
      );
    }

    if (!baselineCounts || !resultCounts) return null;
    const firstCounts = baselineCounts;
    const secondCounts = resultCounts;
    const keys: Choice[] = ['a', 'b', 'abstain'];
    const deltas = keys.map((key) => {
      const diff = secondCounts[key] - firstCounts[key];
      const label =
        key === 'abstain'
          ? '보류'
          : `${key.toUpperCase()} ${caseData.options[key === 'a' ? 0 : 1].label}`;
      return `${label} ${diff === 0 ? '변화 없음' : `${diff > 0 ? '+' : ''}${diff}명`}`;
    });

    return h(
      'section',
      { class: 'round-compare', 'aria-labelledby': 'round-compare-title' },
      h('p', { class: 'eyebrow', text: '논거 읽기 전과 후' }),
      h('h3', { id: 'round-compare-title', class: 'round-compare__title', text: '1차와 2차 분포' }),
      h(
        'div',
        { class: 'round-compare__grid' },
        snapshotBox('1차', firstCounts),
        h('span', { class: 'round-arrow', 'aria-hidden': 'true', text: '→' }),
        snapshotBox('2차', secondCounts),
      ),
      h('p', { class: 'round-compare__delta', text: `변화: ${deltas.join(' · ')}` }),
      h('p', {
        class: 'round-compare__note',
        text: '생각이 달라졌나요? 달라지지 않아도 괜찮아요. 어느 논거가 영향을 주었는지 이야기해 보세요.',
      }),
    );
  }

  function exposeResult(): void {
    phase = 'result';
    disposeThinkTimer();
    clearActionHandlers();
    store.recordReveal(caseData.id);
    renderResultPage();
  }

  function toggleResultHidden(): void {
    if (resultMode === 'solo' || !revealBlockEl || !placeholderEl || !resultHideButton) return;
    resultHidden = !resultHidden;
    revealBlockEl.hidden = resultHidden;
    placeholderEl.hidden = !resultHidden;
    resultHideButton.textContent = resultHidden ? RESULT_HIDE_COPY.showButton : RESULT_HIDE_COPY.hideButton;
    if (resultHidden) {
      announce('결과를 숨겼어요. 양쪽 논거와 토론 질문은 그대로 볼 수 있어요.');
    } else {
      announce(`결과를 다시 보여요. ${resultSummary}`);
    }
  }

  function renderResultPage(): void {
    disposeResultParts();
    resultHidden = false;
    resultTally = null;
    const isSolo = resultMode === 'solo';
    const sections: Child[] = [];
    const comparison = buildRoundComparison(true);

    if (isSolo) {
      if (comparison) sections.push(comparison);
      const choice = soloChoiceForResult ?? 'abstain';
      sections.push(buildSoloChoiceSection(caseData, choice));
      resultSummary = `판정은 ${choiceText(caseData, choice)}입니다. 양쪽 논거와 토론 질문을 볼 수 있어요.`;
    } else {
      const counts = resultCounts ?? { ...ZERO_COUNTS };
      const distribution = buildDistributionSection(caseData, counts);
      resultTally = distribution.tally;
      resultSummary = distribution.summary;
      revealBlockEl = h(
        'div',
        { class: 'result-reveal', id: 'result-reveal' },
        comparison,
        distribution.element,
        buildTagMessage(distribution.tally),
      );
      placeholderEl = buildHiddenPlaceholder();
      placeholderEl.hidden = true;
      sections.push(h('div', { class: 'result-reveal-wrap' }, revealBlockEl, placeholderEl));
    }

    readAloud = createReadAloudButton(() => `${caseData.title}. ${caseData.question}`);
    argsSection = createArgumentsSection(caseData);
    const prompts = buildPromptsSection(caseData, !isSolo && resultTally?.tag === 'unanimous');
    flowTimer = createFlowTimer();
    discussionTimer = createDiscussionTimer(store.getSettings().discussSec);

    const actionsLeft = h('div', { class: 'result-actions__left' });
    if (!isSolo) {
      resultHideButton = h(
        'button',
        { type: 'button', class: 'btn btn--outline', onClick: () => toggleResultHidden() },
        RESULT_HIDE_COPY.hideButton,
      );
      actionsLeft.append(resultHideButton);
    }
    if (round === 1 && resultMode !== 'qr') {
      actionsLeft.append(
        h(
          'button',
          { type: 'button', class: 'btn btn--outline', onClick: () => startSecondRound() },
          isSolo ? '논거 읽고 다시 판단하기' : '논거 읽고 다시 투표',
        ),
      );
    }
    actionsLeft.append(
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn--outline',
          onClick: () =>
            printWorksheet({
              caseData,
              firstChoice: isSolo ? baselineSoloChoice : null,
              secondChoice: isSolo && round === 2 ? soloChoiceForResult : null,
            }),
        },
        '활동지 인쇄',
      ),
    );

    const nextTarget = nextCaseForResult();
    const nextButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--primary btn--lg',
        title: `다음 사건: ${nextTarget.title}`,
        onClick: () => void navigate(caseHash(nextTarget.id)),
      },
      '다음 사건',
      iconEl('arrowRight', 20),
    );

    const tools = h(
      'div',
      { class: 'result-tools' },
      discussionTimer.element,
      h('div', { class: 'result-actions' }, actionsLeft, nextButton),
    );

    const header = h(
      'header',
      { class: 'result-header' },
      h(
        'div',
        { class: 'meta-row' },
        h('span', { class: 'category-pill', text: CATEGORY_LABELS[caseData.category] }),
        h('span', { class: 'meta-text', text: `${modeLabel(resultMode)} 모드${round === 2 ? ' · 2차 투표' : ''}` }),
        h('span', { class: 'meta-text', text: AGE_LABELS[caseData.ageBand] }),
      ),
      h('h1', { class: 'result-case-title', id: 'result-title', tabindex: '-1', text: caseData.title }),
      h(
        'div',
        { class: 'result-header__question-row' },
        h('p', { class: 'result-case-question', text: caseData.question }),
        readAloud.button,
      ),
    );

    const sheet = h(
      'article',
      { class: 'result-sheet', 'aria-labelledby': 'result-title' },
      header,
      ...sections,
      argsSection.element,
      buildTalkFramesSection(),
      prompts,
      buildReflectionSection(),
      flowTimer.element,
      tools,
    );

    document.title = `결과 · ${caseData.title} · 교실 재판소`;
    root.replaceChildren(buildTopline(), sheet);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    focusById('result-title');
    announce(resultSummary);
  }

  // ---------- Keyboard and lifecycle ----------

  function handleKey(key: string): boolean {
    if (key === 'ArrowLeft') {
      void navigate(caseHash(neighborCase(CASES, caseData.id, -1).id));
      return true;
    }
    if (key === 'ArrowRight') {
      void navigate(caseHash(neighborCase(CASES, caseData.id, 1).id));
      return true;
    }

    const lower = key.toLowerCase();
    if (phase === 'result') {
      if (lower === 'r' && resultMode !== 'solo') {
        toggleResultHidden();
        return true;
      }
      return false;
    }

    if (key === '1') {
      if (!keyChoiceHandler) return false;
      keyChoiceHandler('a');
      return true;
    }
    if (key === '2') {
      if (!keyChoiceHandler) return false;
      keyChoiceHandler('b');
      return true;
    }
    if (key === '3') {
      if (!keyChoiceHandler) return false;
      keyChoiceHandler('abstain');
      return true;
    }
    if (lower === 'r') {
      if (!keyRevealHandler) return false;
      keyRevealHandler();
      return true;
    }
    return false;
  }

  function guard(): boolean | Promise<boolean> {
    if (!hasUnrevealedActivity()) return true;
    return confirmDialog({
      title: '이 화면을 나갈까요?',
      body: '아직 결과를 공개하지 않았어요. 지금 나가면 지금까지 집계한 표가 사라져요.',
      confirmLabel: '나가기',
      cancelLabel: '계속하기',
      tone: 'danger',
    });
  }

  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (phase === 'card' && !destroyed && hasUnrevealedActivity()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  document.title = `${caseData.title} · 교실 재판소`;
  window.addEventListener('beforeunload', onBeforeUnload);
  renderCardPhase();

  return {
    element: root,
    guard,
    handleKey,
    destroy: () => {
      destroyed = true;
      window.removeEventListener('beforeunload', onBeforeUnload);
      disposeThinkTimer();
      disposeResultParts();
      clearActionHandlers();
    },
  };
}
