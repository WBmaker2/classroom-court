import { announce, confirmDialog } from '../app/dialogs';
import { h, type Child } from '../app/dom';
import { caseHash, navigate } from '../app/router';
import { store } from '../app/store';
import { AGE_LABELS, CASES, CATEGORY_LABELS, getCase, getCaseNumber } from '../data/catalog';
import { RESULT_HIDE_COPY } from '../domain/copy';
import type { Counts, CourtCase } from '../domain/types';
import { withRetry } from '../realtime/retry';
import {
  parseRoomError,
  roomErrorMessage,
  isTerminalRoomError,
  type CourtRoomAdapter,
  type PublicRoom,
  type RoomPhase,
  type RoomSubscription,
} from '../realtime/room';
import { renderQr } from '../realtime/qr';
import { buildJoinUrl, getHostRecord, removeHostRecord, saveHostRecord, type HostRecord } from '../realtime/session';
import { createArgumentsSection, type ArgumentsSection } from './arguments';
import { iconEl } from './icons';
import {
  buildDistributionSection,
  buildHiddenPlaceholder,
  buildPromptsSection,
  buildResultSummary,
  buildTagMessage,
} from './result';
import { createDiscussionTimer, type DiscussionTimerHandle } from './timers';
import type { ViewInstance } from './types';

function safeCounts(value: Counts | null | undefined): Counts {
  if (!value) return { a: 0, b: 0, abstain: 0 };
  return {
    a: Number.isInteger(value.a) && value.a >= 0 ? value.a : 0,
    b: Number.isInteger(value.b) && value.b >= 0 ? value.b : 0,
    abstain: Number.isInteger(value.abstain) && value.abstain >= 0 ? value.abstain : 0,
  };
}

function nextUnusedCase(currentId: string, used: Set<string>): CourtCase | null {
  const index = CASES.findIndex((item) => item.id === currentId);
  const start = index >= 0 ? index : 0;
  for (let offset = 1; offset <= CASES.length; offset += 1) {
    const candidate = CASES[(start + offset) % CASES.length];
    if (candidate && !used.has(candidate.id)) return candidate;
  }
  return null;
}

export function createHostView(code: string): ViewInstance {
  const root = h('div', { class: 'view host-view' });
  const initialRecord = getHostRecord(code);
  document.title = 'QR 방 관리 · 교실 재판소';

  if (!initialRecord) {
    root.append(
      h(
        'div',
        { class: 'view message-view' },
        h('p', { class: 'eyebrow', text: 'QR 실시간 투표' }),
        h('h1', { class: 'message-view__title', tabindex: '-1', text: '교사용 방 정보를 찾을 수 없어요.' }),
        h('p', {
          class: 'message-view__text',
          text: '같은 탭에서 방을 만들었을 때만 이어서 관리할 수 있어요. 사건 화면에서 QR 투표를 다시 열거나 손들기 모드로 진행해 주세요.',
        }),
        h('a', { class: 'btn btn--primary btn--lg', href: '#/home' }, '홈으로 가기', iconEl('arrowRight', 20)),
      ),
    );
    return { element: root };
  }

  const record: HostRecord = initialRecord;
  const hostToken = record.hostToken;
  let caseId = record.caseId;
  let expectedCount = record.expectedCount;
  let usedCaseIds = [...record.usedCaseIds];
  if (!usedCaseIds.includes(caseId)) usedCaseIds.push(caseId);

  let adapter: CourtRoomAdapter | null = null;
  let subscription: RoomSubscription | null = null;
  let loaded = false;
  let phase: RoomPhase | null = null;
  let joined = 0;
  let counts: Counts | null = null;
  let failureCount = 0;
  let offlineBanner = false;
  let initialNetworkError: string | null = null;
  let terminalError: string | null = null;
  let actionError: string | null = null;
  let actionNotice: string | null = null;
  let busy: 'load' | 'close' | 'reveal' | 'start' | 'end' | null = 'load';
  let qrCollapsed = false;
  let resultHidden = false;
  let resultSummary = '';
  let retryAction: (() => Promise<void>) | null = null;
  let leavingIntentionally = false;
  let destroyed = false;
  let refreshing = false;
  let pollTimer: number | null = null;

  let argsSection: ArgumentsSection | null = null;
  let discussionTimer: DiscussionTimerHandle | null = null;
  let revealBlockEl: HTMLElement | null = null;
  let placeholderEl: HTMLElement | null = null;
  let hideButtonEl: HTMLButtonElement | null = null;
  let joinedEl: HTMLElement | null = null;
  let expectedEl: HTMLElement | null = null;
  let bannerEl: HTMLElement | null = null;
  let revealBtnEl: HTMLButtonElement | null = null;
  let revealHintEl: HTMLElement | null = null;

  const joinUrl = buildJoinUrl(code);
  const settings = store.getSettings();

  function persistRecord(): void {
    saveHostRecord(code, {
      hostToken,
      expectedCount,
      caseId,
      usedCaseIds: [...new Set(usedCaseIds)],
      createdAt: record.createdAt,
    });
  }

  function disposeResultParts(): void {
    argsSection?.destroy();
    argsSection = null;
    discussionTimer?.destroy();
    discussionTimer = null;
    revealBlockEl = null;
    placeholderEl = null;
    hideButtonEl = null;
  }

  function disposeRefs(): void {
    disposeResultParts();
    joinedEl = null;
    expectedEl = null;
    bannerEl = null;
    revealBtnEl = null;
    revealHintEl = null;
  }

  function shouldPoll(): boolean {
    return (
      !destroyed &&
      !document.hidden &&
      loaded &&
      !terminalError &&
      busy === null &&
      (phase === 'open' || phase === 'closed')
    );
  }

  function clearPoll(): void {
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function schedulePoll(delay = 2000): void {
    clearPoll();
    if (!shouldPoll()) return;
    pollTimer = window.setTimeout(() => {
      pollTimer = null;
      void refresh(false);
    }, delay);
  }

  function updateJoinedUI(): void {
    if (joinedEl) joinedEl.textContent = String(joined);
    if (expectedEl) expectedEl.textContent = String(expectedCount);
    if (revealBtnEl && busy === null) {
      const canReveal = joined >= 1;
      revealBtnEl.disabled = !canReveal;
      revealBtnEl.classList.toggle('btn-pulse', canReveal);
    }
    if (revealHintEl) {
      revealHintEl.textContent =
        joined < 1
          ? '한 명 이상 제출하면 결과를 공개할 수 있어요.'
          : '준비되면 결과를 공개하세요. 공개 전에는 선택별 집계가 보이지 않아요.';
    }
  }

  function renderBannerContent(): void {
    if (!bannerEl) return;
    bannerEl.replaceChildren();
    if (actionNotice) {
      bannerEl.append(
        h('div', { class: 'banner banner--info', role: 'status' }, h('p', { text: actionNotice })),
      );
    }
    const message = actionError ?? (offlineBanner ? '실시간 연결이 불안정해요. 자동으로 다시 연결하고 있어요.' : null);
    if (message) {
      bannerEl.append(
        h(
          'div',
          { class: 'banner banner--error', role: 'alert' },
          h('p', { text: message }),
          h(
            'div',
            { class: 'banner__actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--outline',
                onClick: () => {
                  const action = retryAction;
                  retryAction = null;
                  actionError = null;
                  actionNotice = null;
                  failureCount = 0;
                  updateBanner();
                  if (action) void action();
                  else void refresh(false);
                },
              },
              '다시 시도',
            ),
            h(
              'button',
              { type: 'button', class: 'btn btn--ghost', onClick: () => void fallbackToHands() },
              '손들기 모드로 계속하기',
            ),
          ),
        ),
      );
    }
  }

  function updateBanner(): void {
    if (!bannerEl) return;
    bannerEl.hidden = !actionNotice && !actionError && !offlineBanner;
    renderBannerContent();
  }

  async function fallbackToHands(): Promise<void> {
    if (busy) return;
    const caseData = getCase(caseId);
    if (!caseData) {
      leavingIntentionally = true;
      await navigate('#/home');
      return;
    }
    if (phase !== 'revealed' && joined > 0) {
      const confirmed = await confirmDialog({
        title: '손들기 모드로 계속할까요?',
        body: 'QR 투표를 접고 손들기로 계속하면 지금까지 모인 표는 결과에 반영되지 않아요. 방은 닫기를 시도하고, 연결이 안 되면 24시간 뒤 자동으로 만료돼요.',
        confirmLabel: '손들기로 계속',
        cancelLabel: 'QR 유지',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    if (adapter && phase !== 'revealed') {
      void adapter.close(code, hostToken).catch(() => undefined);
      subscription?.send('closed');
    }
    removeHostRecord(code);
    store.setPreferredMode('hands');
    leavingIntentionally = true;
    await navigate(caseHash(caseId));
    announce('손들기 모드로 열었어요.');
  }

  function handleTerminal(error: unknown): void {
    const parsed = parseRoomError(error);
    terminalError = roomErrorMessage(parsed);
    removeHostRecord(code);
    clearPoll();
    renderPage();
  }

  async function refresh(isInitial = false): Promise<void> {
    if (!adapter || destroyed || refreshing || busy !== null) return;
    if (!isInitial && terminalError) return;
    refreshing = true;
    try {
      const room: PublicRoom = await adapter.getPublicRoom(code);
      const hadOfflineBanner = offlineBanner;
      failureCount = 0;
      offlineBanner = false;
      initialNetworkError = null;
      handleRoom(room);
      if (hadOfflineBanner) updateBanner();
    } catch (error) {
      const parsed = parseRoomError(error);
      if (isTerminalRoomError(parsed)) {
        refreshing = false;
        handleTerminal(parsed);
        return;
      }
      failureCount += 1;
      if (!loaded && isInitial) {
        initialNetworkError = roomErrorMessage(parsed);
        renderPage();
      } else if (failureCount >= 2) {
        offlineBanner = true;
        updateBanner();
      }
    } finally {
      refreshing = false;
      schedulePoll(failureCount >= 2 ? 5000 : 2000);
    }
  }

  function handleRoom(room: PublicRoom): void {
    const previousPhase = phase;
    const previousCase = caseId;
    const firstLoad = !loaded;

    loaded = true;
    phase = room.phase;
    joined = Number.isFinite(room.joined) ? room.joined : 0;
    expectedCount = Number.isFinite(room.expected_count) ? room.expected_count : expectedCount;

    if (room.case_id && room.case_id !== caseId) {
      caseId = room.case_id;
      if (!usedCaseIds.includes(caseId)) usedCaseIds.push(caseId);
      persistRecord();
    }

    if (phase === 'revealed') {
      counts = safeCounts(room.counts);
    } else {
      counts = null;
    }

    const phaseChanged = previousPhase !== phase || previousCase !== caseId || firstLoad;
    if (phaseChanged) {
      if (previousPhase !== phase || previousCase !== caseId) {
        actionError = null;
        retryAction = null;
      }
      if (phase === 'revealed') {
        actionNotice = null;
        const caseData = getCase(caseId);
        if (caseData) {
          store.recordReveal(caseData.id);
          resultSummary = buildResultSummary(caseData, counts ?? safeCounts(null));
        }
      }
      renderPage();
      if (phase === 'revealed' && previousPhase !== 'revealed') {
        announce(resultSummary);
      }
    } else {
      updateJoinedUI();
    }
  }

  function isFatalHostError(error: unknown): boolean {
    const code = parseRoomError(error).code;
    return (
      code === 'ROOM_EXPIRED' ||
      code === 'ROOM_NOT_FOUND' ||
      code === 'HOST_AUTH_FAILED' ||
      code === 'INVALID_INPUT'
    );
  }

  async function onCloseVotes(): Promise<void> {
    if (!adapter || busy) return;
    const confirmed = await confirmDialog({
      title: '투표를 마감할까요?',
      body: '지금 투표를 마감하면 학생들이 새로 제출할 수 없어요. 결과는 아직 공개되지 않고, 다음 단계에서 공개할 수 있어요.',
      confirmLabel: '투표 마감',
      cancelLabel: '계속 받기',
    });
    if (!confirmed) return;
    busy = 'close';
    actionError = null;
    actionNotice = null;
    retryAction = null;
    updateBanner();
    try {
      await withRetry(() => adapter!.close(code, hostToken));
      subscription?.send('closed');
      busy = null;
      retryAction = null;
      await refresh(true);
      announce('투표를 마감했어요. 결과를 공개할 수 있어요.');
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleTerminal(error);
        return;
      }
      actionError = roomErrorMessage(error);
      retryAction = () => onCloseVotes();
      renderPage();
    }
  }

  async function onReveal(): Promise<void> {
    if (!adapter || busy || joined < 1) return;
    if (phase === 'open') {
      const confirmed = await confirmDialog({
        title: '결과를 공개할까요?',
        body: '투표를 마감하고 결과를 공개할까요? 공개하면 선생님 화면과 학생 화면에 결과 분포와 양쪽 논거가 함께 나타나요.',
        confirmLabel: '결과 공개',
        cancelLabel: '취소',
        focusConfirm: true,
      });
      if (!confirmed) return;
    }
    busy = 'reveal';
    actionError = null;
    actionNotice = null;
    retryAction = null;
    updateBanner();
    const revealBtn = root.querySelector<HTMLButtonElement>('#host-reveal');
    if (revealBtn) {
      revealBtn.disabled = true;
      revealBtn.textContent = '공개하는 중…';
    }
    try {
      const revealedCounts = safeCounts(await withRetry(() => adapter!.reveal(code, hostToken)));
      subscription?.send('reveal');
      busy = null;
      retryAction = null;
      counts = revealedCounts;
      phase = 'revealed';
      const caseData = getCase(caseId);
      if (caseData) {
        store.recordReveal(caseData.id);
        resultSummary = buildResultSummary(caseData, revealedCounts);
      }
      clearPoll();
      renderPage();
      announce(resultSummary);
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleTerminal(error);
        return;
      }
      actionError = roomErrorMessage(error);
      retryAction = () => onReveal();
      renderPage();
    }
  }

  async function onStartNextCase(): Promise<void> {
    if (!adapter || busy) return;
    const used = new Set([...usedCaseIds, caseId]);
    const nextCase = nextUnusedCase(caseId, used);
    if (!nextCase) {
      actionNotice = '이 방에서 24개 사건을 모두 진행했어요. 새 방을 만들려면 사건 화면에서 QR 투표 열기를 눌러 주세요.';
      updateBanner();
      return;
    }
    const confirmed = await confirmDialog({
      title: '같은 방에서 다음 사건을 시작할까요?',
      body: `같은 방 코드와 QR을 그대로 사용해 '${nextCase.title}' 사건을 엽니다. 지금 사건의 결과는 학생 화면에서 사라지고, 학생들은 새 사건에 다시 투표할 수 있어요.`,
      confirmLabel: '다음 사건 시작',
      cancelLabel: '취소',
    });
    if (!confirmed) return;
    busy = 'start';
    actionError = null;
    actionNotice = null;
    retryAction = null;
    updateBanner();
    try {
      await withRetry(() => adapter!.startCase(code, hostToken, nextCase.id));
      usedCaseIds = [...new Set([...usedCaseIds, nextCase.id])];
      caseId = nextCase.id;
      persistRecord();
      phase = 'open';
      joined = 0;
      counts = null;
      resultHidden = false;
      qrCollapsed = false;
      busy = null;
      retryAction = null;
      subscription?.send('case-changed');
      renderPage();
      announce(`같은 방에서 ${nextCase.title} 사건을 열었어요.`);
      schedulePoll();
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleTerminal(error);
        return;
      }
      const parsed = parseRoomError(error);
      if (parsed.code === 'CASE_ALREADY_USED') {
        usedCaseIds = [...new Set([...usedCaseIds, nextCase.id])];
        persistRecord();
        actionError = '이미 이 방에서 진행한 사건이었어요. 다시 시도하면 다음 사건을 엽니다.';
      } else {
        actionError = roomErrorMessage(parsed);
      }
      retryAction = () => onStartNextCase();
      renderPage();
    }
  }

  async function onEndRoom(): Promise<void> {
    if (!adapter || busy) return;
    const confirmed = await confirmDialog({
      title: '방을 종료할까요?',
      body: '방을 종료하면 학생 화면에서 결과도 더 이상 보이지 않아요. 같은 방으로 다시 이어서 진행할 수 없어요.',
      confirmLabel: '방 종료',
      cancelLabel: '취소',
      tone: 'danger',
    });
    if (!confirmed) return;
    busy = 'end';
    actionError = null;
    actionNotice = null;
    retryAction = null;
    updateBanner();
    try {
      await withRetry(() => adapter!.close(code, hostToken));
      subscription?.send('closed');
      removeHostRecord(code);
      leavingIntentionally = true;
      busy = null;
      retryAction = null;
      await navigate('#/home');
      announce('방을 종료했어요.');
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleTerminal(error);
        return;
      }
      actionError = roomErrorMessage(error);
      retryAction = () => onEndRoom();
      renderPage();
    }
  }

  function toggleResultHidden(): void {
    if (!revealBlockEl || !placeholderEl || !hideButtonEl) return;
    resultHidden = !resultHidden;
    revealBlockEl.hidden = resultHidden;
    placeholderEl.hidden = !resultHidden;
    hideButtonEl.textContent = resultHidden ? RESULT_HIDE_COPY.showButton : RESULT_HIDE_COPY.hideButton;
    if (resultHidden) {
      announce('결과를 숨겼어요. 양쪽 논거와 토론 질문은 그대로 볼 수 있어요.');
    } else {
      announce(`결과를 다시 보여요. ${resultSummary}`);
    }
  }

  function topLine(folio: string): HTMLElement {
    return h(
      'div',
      { class: 'case-topline' },
      h('a', { class: 'topline-link', href: '#/home' }, iconEl('arrowLeft', 18), '홈'),
      h('p', { class: 'case-topline__folio' }, folio),
    );
  }

  function buildWaitingPage(caseData: CourtCase): HTMLElement {
    const isClosed = phase === 'closed';
    const revealDisabled = joined < 1 || busy !== null;
    const closeDisabled = busy !== null;

    const revealButton = h(
      'button',
      {
        type: 'button',
        id: 'host-reveal',
        class: 'btn btn--primary btn--lg btn-pulse',
        disabled: revealDisabled,
        onClick: () => void onReveal(),
      },
      busy === 'reveal' ? '공개하는 중…' : '결과 공개',
      iconEl('arrowRight', 20),
    );
    const closeButton = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--outline',
        disabled: closeDisabled || isClosed,
        onClick: () => void onCloseVotes(),
      },
      isClosed ? '투표 마감됨' : busy === 'close' ? '마감하는 중…' : '투표 마감',
    );

    let qrPanel: Child;
    if (qrCollapsed) {
      qrPanel = h(
        'div',
        { class: 'qr-collapsed' },
        h('p', { class: 'eyebrow', text: '학생 참여 QR' }),
        h('p', { class: 'qr-collapsed__code', text: code }),
        h(
          'button',
          {
            type: 'button',
            id: 'host-qr-toggle',
            class: 'btn btn--outline',
            onClick: () => {
              qrCollapsed = false;
              renderPage('#host-qr-toggle');
            },
          },
          iconEl('qr', 18),
          'QR 펼치기',
        ),
      );
    } else {
      qrPanel = h(
        'section',
        { class: 'qr-card', 'aria-labelledby': 'qr-card-title' },
        h(
          'div',
          { class: 'qr-card__head' },
          h('div', null, h('p', { class: 'eyebrow', text: '학생 참여 QR' }), h('h2', { id: 'qr-card-title', class: 'qr-card__title', text: '학생 기기로 참여' })),
          h(
            'button',
            {
              type: 'button',
              id: 'host-qr-toggle',
              class: 'btn btn--ghost btn--small',
              onClick: () => {
                qrCollapsed = true;
                renderPage('#host-qr-toggle');
              },
            },
            'QR 접기',
          ),
        ),
        h('div', { class: 'qr-canvas-wrap' }, h('canvas', { id: 'room-qr', width: '320', height: '320', role: 'img', 'aria-label': `학생 참여 QR 코드, 방 코드 ${code}` })),
        h('p', { class: 'qr-code-label', text: '방 코드' }),
        h('p', { class: 'qr-code-value', text: code }),
        h('p', { class: 'qr-link' }, h('span', { class: 'qr-link__label', text: '참여 주소' }), h('code', { class: 'qr-link__url', text: joinUrl })),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn--outline copy-btn',
            onClick: async (event: Event) => {
              const button = event.currentTarget as HTMLButtonElement;
              const status = root.querySelector<HTMLElement>('.copy-status');
              try {
                await navigator.clipboard.writeText(joinUrl);
                if (status) status.textContent = '참여 링크를 복사했어요.';
                button.textContent = '복사했어요';
              } catch {
                if (status) status.textContent = '복사할 수 없어요. 참여 주소를 길게 눌러 직접 복사해 주세요.';
              }
            },
          },
          iconEl('copy', 18),
          '참여 링크 복사',
        ),
        h('p', { class: 'copy-status', 'aria-live': 'polite' }),
      );
    }

    const page = h(
      'div',
      { class: 'host-page' },
      topLine(`방 코드 ${code} · ${caseData.id.toUpperCase()}`),
      h('div', { id: 'host-banner', class: 'host-banner', hidden: true }),
      h(
        'article',
        { class: 'host-wait' },
        h(
          'header',
          { class: 'host-head' },
          h('p', { class: 'eyebrow', text: `QR 실시간 투표 · ${isClosed ? '투표 마감' : '참여 받는 중'}` }),
          h('h1', {
            id: 'host-title',
            class: 'host-title',
            tabindex: '-1',
            text: isClosed ? '투표를 마감했어요. 결과를 공개해 주세요.' : '학생 기기로 익명 투표를 받아요.',
          }),
          h('p', {
            class: 'host-desc',
            text: isClosed
              ? '결과를 공개하면 이 화면과 학생 화면에 결과 분포와 양쪽 논거가 함께 나타나요.'
              : '학생이 QR을 찍거나 방 코드로 참여해 한 번씩 익명 투표해요. 공개하기 전에는 선택별 집계를 이 화면에도 학생 화면에도 보여주지 않아요.',
          }),
        ),
        h(
          'div',
          { class: `host-grid${qrCollapsed ? ' host-grid--collapsed' : ''}` },
          qrPanel,
          h(
            'section',
            { class: 'host-case', 'aria-labelledby': 'host-case-title' },
            h(
              'div',
              { class: 'meta-row' },
              h('span', { class: 'category-pill', text: CATEGORY_LABELS[caseData.category] }),
              h('span', { class: 'meta-text', text: AGE_LABELS[caseData.ageBand] }),
              h('span', { class: 'meta-text', text: `사건 ${getCaseNumber(caseData.id)} / ${CASES.length}` }),
            ),
            h('h2', { id: 'host-case-title', class: 'host-case__title', text: caseData.title }),
            h('p', { class: 'host-case__question', text: caseData.question }),
            h('p', { class: 'host-case__situation', text: caseData.situation }),
            h(
              'div',
              { class: 'host-case__options' },
              h(
                'span',
                { class: 'option-chip option-chip--a' },
                h('span', { class: 'side-key side-key--a', 'aria-hidden': 'true', text: 'A' }),
                caseData.options[0].label,
              ),
              h(
                'span',
                { class: 'option-chip option-chip--b' },
                h('span', { class: 'side-key side-key--b', 'aria-hidden': 'true', text: 'B' }),
                caseData.options[1].label,
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'host-stats' },
          h(
            'div',
            { class: 'host-stat' },
            h('span', { class: 'host-stat__label', text: '제출한 학생' }),
            h(
              'p',
              { class: 'host-stat__value', 'aria-live': 'polite', 'aria-atomic': 'true' },
              h('strong', { id: 'host-joined', text: String(joined) }),
              ' / ',
              h('span', { id: 'host-expected', text: String(expectedCount) }),
              '명',
            ),
          ),
          h(
            'div',
            { class: 'host-stat' },
            h('span', { class: 'host-stat__label', text: '방 코드' }),
            h('p', { class: 'host-stat__value host-stat__value--code', text: code }),
          ),
          h(
            'div',
            { class: 'host-stat host-stat--actions' },
            h('p', { class: 'host-stat__hint', id: 'host-reveal-hint', text: joined < 1 ? '한 명 이상 제출하면 결과를 공개할 수 있어요.' : '준비되면 결과를 공개하세요. 공개 전에는 선택별 집계가 보이지 않아요.' }),
            h('div', { class: 'host-stat__buttons' }, closeButton, revealButton),
          ),
        ),
      ),
    );
    return page;
  }

  function buildRevealedPage(caseData: CourtCase): HTMLElement {
    const safe = safeCounts(counts);
    const distribution = buildDistributionSection(caseData, safe);
    revealBlockEl = h(
      'div',
      { class: 'result-reveal', id: 'host-reveal-block' },
      distribution.element,
      buildTagMessage(distribution.tally),
    );
    placeholderEl = buildHiddenPlaceholder();
    placeholderEl.hidden = true;
    argsSection = createArgumentsSection(caseData);
    discussionTimer = createDiscussionTimer(settings.discussSec);
    hideButtonEl = h(
      'button',
      { type: 'button', class: 'btn btn--outline', onClick: () => toggleResultHidden() },
      RESULT_HIDE_COPY.hideButton,
    );

    const distributionNote = h('p', {
      class: 'host-result__note',
      text: '같은 방에서 다음 사건을 시작하면 같은 QR과 코드를 그대로 써요. 지금 사건의 결과는 학생 화면에서 사라지고, 학생들은 새 사건에 다시 투표할 수 있어요.',
    });

    return h(
      'div',
      { class: 'host-page host-page--result' },
      topLine(`방 코드 ${code} · 결과 공개`),
      h('div', { id: 'host-banner', class: 'host-banner', hidden: true }),
      h(
        'article',
        { class: 'result-sheet host-result', 'aria-labelledby': 'host-title' },
        h(
          'header',
          { class: 'result-header' },
          h(
            'div',
            { class: 'meta-row' },
            h('span', { class: 'category-pill', text: CATEGORY_LABELS[caseData.category] }),
            h('span', { class: 'meta-text', text: 'QR 실시간 모드' }),
            h('span', { class: 'meta-text', text: `방 코드 ${code}` }),
          ),
          h('h1', { class: 'result-case-title', id: 'host-title', tabindex: '-1', text: caseData.title }),
          h('p', { class: 'result-case-question', text: caseData.question }),
        ),
        h(
          'div',
          { class: 'result-reveal-wrap' },
          revealBlockEl,
          placeholderEl,
        ),
        argsSection.element,
        buildPromptsSection(caseData, distribution.tally.tag === 'unanimous'),
        discussionTimer.element,
        h(
          'div',
          { class: 'host-result__tools' },
          hideButtonEl,
          h(
            'div',
            { class: 'host-result__buttons' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--outline',
                disabled: busy !== null,
                onClick: () => void onEndRoom(),
              },
              busy === 'end' ? '종료하는 중…' : '방 종료',
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--primary btn--lg btn-pulse',
                disabled: busy !== null,
                onClick: () => void onStartNextCase(),
              },
              busy === 'start' ? '여는 중…' : '같은 방에서 다음 사건',
              iconEl('arrowRight', 20),
            ),
          ),
        ),
        distributionNote,
      ),
    );
  }

  function buildLoadingPage(): HTMLElement {
    return h(
      'div',
      { class: 'host-page' },
      h(
        'div',
        { class: 'message-view' },
        h('p', { class: 'eyebrow', text: 'QR 실시간 투표' }),
        h('h1', { id: 'host-title', class: 'message-view__title', tabindex: '-1', text: '방을 불러오는 중…' }),
        h('p', { class: 'message-view__text', text: `방 코드 ${code}의 상태를 확인하고 있어요.` }),
      ),
    );
  }

  function buildErrorPage(message: string, terminal: boolean): HTMLElement {
    const caseData = getCase(caseId);
    const actions: Child[] = [];
    if (!terminal) {
      actions.push(
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn--primary btn--lg',
            onClick: () => {
              initialNetworkError = null;
              busy = 'load';
              renderPage();
              busy = null;
              void refresh(true);
            },
          },
          '다시 시도',
        ),
      );
    }
    if (caseData) {
      actions.push(
        h(
          'button',
          { type: 'button', class: 'btn btn--outline', onClick: () => void fallbackToHands() },
          '손들기 모드로 계속하기',
        ),
      );
    }
    actions.push(h('a', { class: 'btn btn--ghost', href: '#/home' }, '홈으로 가기'));

    return h(
      'div',
      { class: 'host-page' },
      topLine(`방 코드 ${code}`),
      h(
        'div',
        { class: 'message-view' },
        h('p', { class: 'eyebrow', text: terminal ? '방을 이어갈 수 없어요' : '연결 문제' }),
        h('h1', { id: 'host-title', class: 'message-view__title', tabindex: '-1', text: message }),
        h('p', {
          class: 'message-view__text',
          text: terminal
            ? '이미 만료되었거나 닫힌 방이에요. 같은 사건을 손들기 모드로 다시 시작하거나 새 방을 만들어 주세요.'
            : '네트워크 상태를 확인한 뒤 다시 시도해 주세요. QR 투표가 어려우면 손들기 모드로 같은 사건을 이어갈 수 있어요.',
        }),
        h('div', { class: 'message-view__actions' }, actions),
      ),
    );
  }

  function renderPage(focusTarget = '#host-title'): void {
    if (destroyed) return;
    disposeRefs();
    let page: HTMLElement;

    if (terminalError) {
      page = buildErrorPage(terminalError, true);
    } else if (!loaded && initialNetworkError) {
      page = buildErrorPage(initialNetworkError, false);
    } else if (!loaded) {
      page = buildLoadingPage();
    } else {
      const caseData = getCase(caseId);
      if (!caseData) {
        page = buildErrorPage('사건 정보를 찾을 수 없어요.', true);
      } else if (phase === 'revealed') {
        page = buildRevealedPage(caseData);
      } else {
        page = buildWaitingPage(caseData);
      }
    }

    root.replaceChildren(page);
    bannerEl = root.querySelector<HTMLElement>('#host-banner');
    joinedEl = root.querySelector<HTMLElement>('#host-joined');
    expectedEl = root.querySelector<HTMLElement>('#host-expected');
    revealBtnEl = root.querySelector<HTMLButtonElement>('#host-reveal');
    revealHintEl = root.querySelector<HTMLElement>('#host-reveal-hint');
    if (bannerEl) {
      bannerEl.hidden = !actionNotice && !actionError && !offlineBanner;
      renderBannerContent();
    }

    const canvas = root.querySelector<HTMLCanvasElement>('#room-qr');
    if (canvas) {
      void renderQr(canvas, joinUrl).catch(() => {
        const wrap = canvas.closest('.qr-canvas-wrap');
        wrap?.replaceChildren(
          h('p', {
            class: 'qr-error',
            text: 'QR을 만들지 못했어요. 아래 방 코드와 참여 주소를 이용해 주세요.',
          }),
        );
      });
    }

    const target = root.querySelector<HTMLElement>(focusTarget) ?? root.querySelector<HTMLElement>('#host-title');
    target?.focus({ preventScroll: true });
  }

  function onVisibilityChange(): void {
    if (document.hidden) {
      clearPoll();
      return;
    }
    if (!terminalError && (phase === 'open' || phase === 'closed')) void refresh(false);
  }

  function onOnline(): void {
    offlineBanner = false;
    failureCount = 0;
    if (loaded) {
      updateBanner();
      void refresh(false);
    } else if (initialNetworkError) {
      initialNetworkError = null;
      void refresh(true);
    }
  }

  function onOffline(): void {
    offlineBanner = true;
    updateBanner();
  }

  function guard(): boolean | Promise<boolean> {
    if (leavingIntentionally || terminalError || !loaded || phase === 'revealed' || busy !== null) {
      return true;
    }
    return confirmDialog({
      title: '방 화면을 나갈까요?',
      body: '아직 결과를 공개하지 않았어요. 방은 24시간 동안 유지되고 같은 탭의 사건 화면에서 다시 이어갈 수 있지만, 지금 화면은 닫혀요.',
      confirmLabel: '나가기',
      cancelLabel: '방에 남기',
    });
  }

  async function init(): Promise<void> {
    busy = 'load';
    renderPage();
    try {
      const module = await import('../realtime/supabase-room');
      adapter = module.roomAdapter;
      subscription = adapter.subscribeRoom(code, (event) => {
        if (event !== 'sync') void refresh(false);
      });
      busy = null;
      await refresh(true);
    } catch (error) {
      busy = null;
      if (isTerminalRoomError(error)) {
        terminalError = roomErrorMessage(error);
      } else {
        initialNetworkError = roomErrorMessage(error);
      }
      renderPage();
    }
  }

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibilityChange);

  void init();

  return {
    element: root,
    guard,
    destroy: () => {
      destroyed = true;
      clearPoll();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      subscription?.close();
      subscription = null;
      disposeRefs();
    },
  };
}
