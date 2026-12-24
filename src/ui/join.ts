import { announce } from '../app/dialogs';
import { h, type Child } from '../app/dom';
import { AGE_LABELS, CATEGORY_LABELS, getCase, getCaseNumber } from '../data/catalog';
import type { Choice, Counts, CourtCase } from '../domain/types';
import { withRetry } from '../realtime/retry';
import {
  parseRoomError,
  roomErrorMessage,
  type CourtRoomAdapter,
  type PublicRoom,
  type RoomErrorCode,
} from '../realtime/room';
import { ensureJoinRecord, formatAnonNo, saveJoinRecord } from '../realtime/session';
import { createArgumentsSection, type ArgumentsSection } from './arguments';
import { iconEl } from './icons';
import {
  buildReflectionSection,
  buildTalkFramesSection,
} from './lesson-extras';
import {
  buildDistributionSection,
  buildPromptsSection,
  buildResultSummary,
  buildTagMessage,
} from './result';
import type { ViewInstance } from './types';

function safeCounts(value: Counts | null | undefined): Counts {
  if (!value) return { a: 0, b: 0, abstain: 0 };
  return {
    a: Number.isInteger(value.a) && value.a >= 0 ? value.a : 0,
    b: Number.isInteger(value.b) && value.b >= 0 ? value.b : 0,
    abstain: Number.isInteger(value.abstain) && value.abstain >= 0 ? value.abstain : 0,
  };
}

function choiceLabel(caseData: CourtCase, choice: Choice): string {
  if (choice === 'a') return `A, ${caseData.options[0].label}`;
  if (choice === 'b') return `B, ${caseData.options[1].label}`;
  return '판단 보류, 더 생각해 볼래요';
}

export function createJoinView(code: string): ViewInstance {
  const root = h('div', { class: 'view join-view' });
  const attachedRecord = ensureJoinRecord(code);
  const voterId = attachedRecord.voterId;
  const anonNo = attachedRecord.anonNo;
  const anonLabel = `익명 ${formatAnonNo(anonNo)}`;
  let submittedCaseIds = [...attachedRecord.submittedCaseIds];
  let recordExpiresAt = attachedRecord.expiresAt;

  document.title = `${anonLabel} 참여 · 교실 재판소`;

  let adapter: CourtRoomAdapter | null = null;
  let unsubscribe: (() => void) | null = null;
  let loaded = false;
  let room: PublicRoom | null = null;
  let terminalError: string | null = null;
  let terminalCode: RoomErrorCode | null = null;
  let connectError: string | null = null;
  let submitError: string | null = null;
  let submitting = false;
  let destroyed = false;
  let joinedFetchCase: string | null = null;
  let argsSection: ArgumentsSection | null = null;

  function persistRecord(): void {
    saveJoinRecord(code, {
      voterId,
      anonNo,
      submittedCaseIds: [...submittedCaseIds],
      expiresAt: recordExpiresAt,
    });
  }

  function viewKind(value: PublicRoom): string {
    if (value.phase === 'open') {
      return `open:${value.case_id}:${submittedCaseIds.includes(value.case_id) ? 'submitted' : 'card'}`;
    }
    return `${value.phase}:${value.case_id}`;
  }

  function updateJoinCountsUI(): void {
    if (!room) return;
    const joined = root.querySelector<HTMLElement>('#join-joined');
    const expected = root.querySelector<HTMLElement>('#join-expected');
    if (joined) joined.textContent = String(room.joined);
    if (expected) expected.textContent = String(room.expected_count);
  }

  function renderPage(focusTarget = '#join-title'): void {
    if (destroyed) return;
    argsSection?.destroy();
    argsSection = null;

    let content: HTMLElement;
    if (terminalError) {
      content = buildTerminalState(terminalCode, terminalError);
    } else if (!loaded && connectError) {
      content = buildConnectError();
    } else if (!loaded || !room) {
      content = buildLoadingState();
    } else {
      content = buildContent(room);
    }

    root.replaceChildren(content);
    const target = root.querySelector<HTMLElement>(focusTarget) ?? root.querySelector<HTMLElement>('#join-title');
    target?.focus({ preventScroll: true });
  }

  function joinHeader(): HTMLElement {
    return h(
      'header',
      { class: 'join-bar' },
      h(
        'div',
        { class: 'join-bar__who' },
        h('span', { class: 'eyebrow', text: '교실 재판소' }),
        h('strong', { class: 'join-bar__anon', text: anonLabel }),
      ),
      h('span', { class: 'join-bar__room', text: `방 ${code}` }),
    );
  }

  function pageWrap(...children: Child[]): HTMLElement {
    return h(
      'div',
      { class: 'join-page' },
      joinHeader(),
      h('div', { id: 'join-banner', class: 'join-banner', hidden: true }),
      ...children,
    );
  }

  function buildLoadingState(): HTMLElement {
    return pageWrap(
      h(
        'div',
        { class: 'message-view message-view--compact' },
        h('h1', { id: 'join-title', class: 'message-view__title', tabindex: '-1', text: '방에 연결하는 중…' }),
        h('p', { class: 'message-view__text', text: '선생님이 연 방을 확인하고 있어요.' }),
      ),
    );
  }

  function buildConnectError(): HTMLElement {
    return pageWrap(
      h(
        'div',
        { class: 'message-view message-view--compact' },
        h('p', { class: 'eyebrow', text: '연결 문제' }),
        h('h1', { id: 'join-title', class: 'message-view__title', tabindex: '-1', text: connectError ?? '연결이 불안정해요.' }),
        h('p', { class: 'message-view__text', text: '인터넷 연결을 확인하고 다시 시도해 주세요. 계속되지 않으면 선생님께 알려 주세요.' }),
        h(
          'div',
          { class: 'message-view__actions' },
          h('button', { type: 'button', class: 'btn btn--primary btn--lg', onClick: () => connectSubscription() }, '다시 시도'),
          h('a', { class: 'btn btn--ghost', href: '#/home' }, '홈으로 가기'),
        ),
      ),
    );
  }

  function buildTerminalState(terminal: RoomErrorCode | null, message: string): HTMLElement {
    const ended = terminal === 'ROOM_ENDED';
    return pageWrap(
      h(
        'div',
        { class: 'message-view message-view--compact' },
        h('p', { class: 'eyebrow', text: ended ? '방 종료' : '참여할 수 없어요' }),
        h('h1', { id: 'join-title', class: 'message-view__title', tabindex: '-1', text: ended ? '방이 종료됐어요.' : message }),
        h('p', {
          class: 'message-view__text',
          text: ended
            ? '선생님이 방을 닫았어요. 결과 공개까지 마친 방이에요. 궁금한 점은 선생님께 물어보세요.'
            : '선생님께 알려 주세요. 방은 만든 뒤 24시간이 지나면 자동으로 닫혀요.',
        }),
        h('div', { class: 'message-view__actions' }, h('a', { class: 'btn btn--ghost', href: '#/home' }, '홈으로 가기')),
      ),
    );
  }

  function metaRow(caseData: CourtCase): HTMLElement {
    return h(
      'div',
      { class: 'meta-row' },
      h('span', { class: 'category-pill', text: CATEGORY_LABELS[caseData.category] }),
      h('span', { class: 'meta-text', text: AGE_LABELS[caseData.ageBand] }),
      h('span', { class: 'meta-text', text: `사건 ${getCaseNumber(caseData.id)}` }),
    );
  }

  function countLine(): HTMLElement {
    const currentJoined = room?.joined ?? 0;
    const currentExpected = room?.expected_count ?? 30;
    return h(
      'div',
      { class: 'join-count', 'aria-live': 'polite', 'aria-atomic': 'true' },
      h('span', { class: 'join-count__label', text: '참여 인원' }),
      h(
        'strong',
        { class: 'join-count__value' },
        h('span', { id: 'join-joined', text: String(currentJoined) }),
        ' / ',
        h('span', { id: 'join-expected', text: String(currentExpected) }),
        '명',
      ),
    );
  }

  async function submitVote(choice: Choice, caseIdAtSubmit: string): Promise<void> {
    if (!adapter || !room || submitting) return;
    if (!navigator.onLine) {
      submitError = '오프라인 상태예요. 인터넷 연결을 확인한 뒤 다시 제출해 주세요.';
      const slot = root.querySelector<HTMLElement>('#join-submit-error');
      if (slot) slot.textContent = submitError;
      announce(submitError);
      return;
    }

    submitting = true;
    submitError = null;
    const buttons = root.querySelectorAll<HTMLButtonElement>('.join-choice');
    buttons.forEach((button) => {
      button.disabled = true;
    });
    const errorSlot = root.querySelector<HTMLElement>('#join-submit-error');
    if (errorSlot) errorSlot.textContent = '';
    const statusEl = root.querySelector<HTMLElement>('#join-submit-status');
    if (statusEl) statusEl.textContent = '제출하는 중…';

    try {
      const result = await withRetry(
        () => adapter!.submitVote({ code, caseId: caseIdAtSubmit, voterId, choice }),
        {
          delayMs: 3000,
          onRetry: () => {
            if (statusEl) statusEl.textContent = '연결을 다시 시도하는 중…';
          },
        },
      );
      if (!submittedCaseIds.includes(caseIdAtSubmit)) submittedCaseIds.push(caseIdAtSubmit);
      persistRecord();
      submitting = false;
      joinedFetchCase = caseIdAtSubmit;
      if (room) room = { ...room, joined: Math.max(room.joined, result.joined) };
      renderPage();
      announce('제출 완료! 결과는 선생님이 공개해요.');
    } catch (error) {
      submitting = false;
      const parsed = parseRoomError(error);
      if (
        parsed.code === 'ROOM_CLOSED' ||
        parsed.code === 'ROOM_REVEALED' ||
        parsed.code === 'ROOM_ENDED' ||
        parsed.code === 'CASE_MISMATCH' ||
        parsed.code === 'ROOM_EXPIRED' ||
        parsed.code === 'ROOM_NOT_FOUND'
      ) {
        submitError = null;
        if (statusEl) statusEl.textContent = '방 상태를 다시 확인하는 중…';
        await resyncState();
        return;
      }
      submitError = roomErrorMessage(parsed);
      if (statusEl) statusEl.textContent = '제출하지 못했어요.';
      if (errorSlot) errorSlot.textContent = submitError;
      buttons.forEach((button) => {
        button.disabled = false;
      });
      announce(submitError);
    }
  }

  async function resyncState(): Promise<void> {
    if (!adapter || destroyed) return;
    try {
      const next = await adapter.getPublicRoom(code);
      handleRoom(next);
    } catch (error) {
      const parsed = parseRoomError(error);
      if (parsed.code === 'ROOM_EXPIRED' || parsed.code === 'ROOM_NOT_FOUND' || parsed.code === 'ROOM_ENDED') {
        showTerminal(parsed.code, roomErrorMessage(parsed));
      }
    }
  }

  /** 이미 제출한 학생이 화면을 다시 열었을 때만 참여 인원을 1회 조회한다(실시간 리스너 비용 제거). */
  async function refreshJoinedOnce(caseIdValue: string): Promise<void> {
    if (!adapter || destroyed || joinedFetchCase === caseIdValue) return;
    joinedFetchCase = caseIdValue;
    try {
      const count = await adapter.getPublicCount(code);
      if (destroyed || !room || room.phase !== 'open' || room.case_id !== caseIdValue) return;
      const next = Math.max(room.joined, count);
      if (next !== room.joined) {
        room = { ...room, joined: next };
        updateJoinCountsUI();
      }
    } catch {
      if (joinedFetchCase === caseIdValue) joinedFetchCase = null;
    }
  }

  function showTerminal(codeValue: RoomErrorCode, message: string): void {
    terminalCode = codeValue;
    terminalError = message;
    loaded = false;
    room = null;
    renderPage();
  }

  function buildVoteCard(caseData: CourtCase): HTMLElement {
    const choices: HTMLDivElement = h('div', { class: 'join-choices', role: 'group', 'aria-label': '판정 선택' });
    const caseIdAtSubmit = caseData.id;

    const addChoice = (choice: Choice, label: string, sub?: string): void => {
      choices.append(
        h(
          'button',
          {
            type: 'button',
            class: `join-choice join-choice--${choice}`,
            'aria-label': choiceLabel(caseData, choice),
            onClick: () => void submitVote(choice, caseIdAtSubmit),
          },
          h('span', { class: `join-choice__band choice-band--${choice}`, 'aria-hidden': 'true' }),
          h('span', {
            class: 'join-choice__key',
            'aria-hidden': 'true',
            text: choice === 'a' ? 'A' : choice === 'b' ? 'B' : '보류',
          }),
          h(
            'span',
            { class: 'join-choice__text' },
            h('span', { class: 'join-choice__label', text: label }),
            sub ? h('span', { class: 'join-choice__sub', text: sub }) : null,
          ),
          iconEl('arrowRight', 20, 'join-choice__arrow'),
        ),
      );
    };

    addChoice('a', caseData.options[0].label);
    addChoice('b', caseData.options[1].label);
    addChoice('abstain', '판단 보류', '더 생각해 볼래요');

    return h(
      'article',
      { class: 'join-card', 'aria-labelledby': 'join-title' },
      metaRow(caseData),
      h('h1', { id: 'join-title', class: 'join-card__title', tabindex: '-1', text: caseData.title }),
      h('p', { class: 'join-card__situation', text: caseData.situation }),
      h(
        'section',
        { class: 'join-question', 'aria-labelledby': 'join-question-text' },
        h('span', { class: 'question-mark', 'aria-hidden': 'true', text: 'Q' }),
        h('h2', { id: 'join-question-text', class: 'question-text', text: caseData.question }),
      ),
      choices,
      h('p', { id: 'join-submit-status', class: 'join-status', 'aria-live': 'polite' }),
      h('p', { id: 'join-submit-error', class: 'join-error', role: 'alert' }),
      h('p', {
        class: 'join-hint',
        text: '제출하면 끝! 결과는 선생님이 공개해요. 제출한 선택은 바꿀 수 없어요.',
      }),
    );
  }

  function buildSubmittedCard(caseData: CourtCase): HTMLElement {
    return h(
      'article',
      { class: 'join-card join-card--submitted', 'aria-labelledby': 'join-title' },
      metaRow(caseData),
      h('div', { class: 'submitted-mark', 'aria-hidden': 'true' }, iconEl('check', 26)),
      h('h1', { id: 'join-title', class: 'join-card__title join-card__title--submitted', tabindex: '-1', text: '제출 완료!' }),
      h('p', { class: 'join-card__case-name', text: caseData.title }),
      h('p', { class: 'join-card__submitted-copy', text: '결과는 선생님이 공개해요. 공개되면 이 화면에 결과와 양쪽 논거가 함께 나타나요.' }),
      countLine(),
      h('p', { class: 'join-hint', text: '선택한 내용은 화면에 남지 않아요. 잠시만 기다려 주세요.' }),
    );
  }

  function buildClosedCard(caseData: CourtCase): HTMLElement {
    return h(
      'article',
      { class: 'join-card join-card--waiting', 'aria-labelledby': 'join-title' },
      metaRow(caseData),
      h('h1', { id: 'join-title', class: 'join-card__title', tabindex: '-1', text: '투표가 마감됐어요.' }),
      h('p', { class: 'join-card__case-name', text: caseData.title }),
      h('p', {
        class: 'join-card__submitted-copy',
        text: '결과를 기다려 주세요. 선생님이 결과를 공개하면 이 화면에 바로 나타나요.',
      }),
      countLine(),
    );
  }

  function buildResultView(caseData: CourtCase, current: PublicRoom): HTMLElement {
    const distribution = buildDistributionSection(caseData, safeCounts(current.counts));
    argsSection = createArgumentsSection(caseData);

    return h(
      'article',
      { class: 'result-sheet join-result', 'aria-labelledby': 'join-title' },
      h(
        'header',
        { class: 'result-header' },
        h(
          'div',
          { class: 'meta-row' },
          h('span', { class: 'category-pill', text: CATEGORY_LABELS[caseData.category] }),
          h('span', { class: 'meta-text', text: '결과 공개' }),
          h('span', { class: 'meta-text', text: AGE_LABELS[caseData.ageBand] }),
        ),
        h('h1', { id: 'join-title', class: 'result-case-title', tabindex: '-1', text: caseData.title }),
        h('p', { class: 'result-case-question', text: caseData.question }),
      ),
      distribution.element,
      buildTagMessage(distribution.tally),
      argsSection.element,
      buildTalkFramesSection(),
      buildPromptsSection(caseData, distribution.tally.tag === 'unanimous'),
      buildReflectionSection(),
      h('p', {
        class: 'join-result__foot',
        text: '결과는 선생님이 공개했어요. 선생님이 다음 사건을 열면 이 화면이 새 사건으로 바뀌어요.',
      }),
    );
  }

  function buildContent(current: PublicRoom): HTMLElement {
    if (current.phase === 'ended') {
      return buildTerminalState('ROOM_ENDED', roomErrorMessage('ROOM_ENDED'));
    }
    const caseData = getCase(current.case_id);
    if (!caseData) {
      return pageWrap(
        h(
          'div',
          { class: 'message-view message-view--compact' },
          h('h1', { id: 'join-title', class: 'message-view__title', tabindex: '-1', text: '사건 정보를 찾을 수 없어요.' }),
          h('p', { class: 'message-view__text', text: '선생님께 알려 주세요.' }),
        ),
      );
    }

    let content: HTMLElement;
    if (current.phase === 'revealed') {
      content = buildResultView(caseData, current);
    } else if (current.phase === 'closed') {
      content = buildClosedCard(caseData);
    } else if (submittedCaseIds.includes(current.case_id)) {
      content = buildSubmittedCard(caseData);
    } else {
      content = buildVoteCard(caseData);
    }
    return pageWrap(content);
  }

  function handleRoom(next: PublicRoom): void {
    const previousRoom = room;
    const previousKind = previousRoom ? viewKind(previousRoom) : null;
    loaded = true;
    connectError = null;
    room = next;
    const nextKind = viewKind(next);

    if (!previousKind || previousKind !== nextKind) {
      submitError = null;
      renderPage();
      if (previousRoom) {
        const caseData = getCase(next.case_id);
        if (next.phase === 'revealed' && previousRoom.phase !== 'revealed') {
          if (caseData) announce(`결과가 공개됐어요. ${buildResultSummary(caseData, safeCounts(next.counts))}`);
          else announce('결과가 공개됐어요.');
        } else if (next.phase === 'ended') {
          announce('방이 종료됐어요.');
        } else if (next.phase === 'open' && previousRoom.case_id !== next.case_id) {
          announce('새 사건이 열렸어요.');
        }
      }
    } else {
      updateJoinCountsUI();
    }
    if (next.phase === 'open' && submittedCaseIds.includes(next.case_id)) {
      void refreshJoinedOnce(next.case_id);
    }
  }

  function connectSubscription(): void {
    if (destroyed || !adapter) return;
    unsubscribe?.();
    unsubscribe = null;
    connectError = null;
    terminalError = null;
    terminalCode = null;
    renderPage();
    unsubscribe = adapter.watchPublicRoom(
      code,
      (next) => {
        if (!destroyed) handleRoom(next);
      },
      (error) => {
        if (destroyed) return;
        const parsed = parseRoomError(error);
        if (
          parsed.code === 'ROOM_EXPIRED' ||
          parsed.code === 'ROOM_NOT_FOUND' ||
          parsed.code === 'ROOM_ENDED'
        ) {
          showTerminal(parsed.code, roomErrorMessage(parsed));
        } else if (loaded) {
          connectError = roomErrorMessage(parsed);
          announce(connectError);
        } else {
          connectError = roomErrorMessage(parsed);
          renderPage();
        }
      },
    );
  }

  async function init(): Promise<void> {
    renderPage();
    try {
      const module = await import('../realtime/firebase-room');
      if (destroyed) return;
      adapter = module.roomAdapter;
      connectSubscription();
    } catch (error) {
      if (destroyed) return;
      connectError = roomErrorMessage(parseRoomError(error));
      renderPage();
    }
  }

  void init();

  return {
    element: root,
    destroy: () => {
      destroyed = true;
      unsubscribe?.();
      unsubscribe = null;
      argsSection?.destroy();
      argsSection = null;
      if (submitting) submitting = false;
    },
  };
}
