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
  type CourtRoomAdapter,
  type PublicRoom,
  type RoomPhase,
} from '../realtime/room';
import { renderQr } from '../realtime/qr';
import {
  buildJoinUrl,
  getHostRecord,
  removeHostRecord,
  saveHostRecord,
  type HostRecord,
} from '../realtime/session';
import { createArgumentsSection, type ArgumentsSection } from './arguments';
import { createFlowTimer, type FlowTimerHandle } from './flow-timer';
import { iconEl } from './icons';
import {
  buildCurriculumRow,
  buildReflectionSection,
  buildTalkFramesSection,
} from './lesson-extras';
import {
  buildDistributionSection,
  buildHiddenPlaceholder,
  buildPromptsSection,
  buildResultSummary,
  buildTagMessage,
} from './result';
import { createDiscussionTimer, type DiscussionTimerHandle } from './timers';
import type { ViewInstance } from './types';
import { printWorksheet } from './worksheet';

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
  let unsubscribe: (() => void) | null = null;
  let unsubscribeCount: (() => void) | null = null;
  let liveJoined: number | null = null;
  let liveJoinedCase: string | null = null;
  let loaded = false;
  let phase: RoomPhase | null = null;
  let joined = 0;
  let counts: Counts | null = null;
  let fatalError: string | null = null;
  let connectError: string | null = null;
  let actionError: string | null = null;
  let actionNotice: string | null = null;
  let retryAction: (() => Promise<void>) | null = null;
  let busy: 'close' | 'reveal' | 'start' | 'end' | null = null;
  let qrCollapsed = false;
  let resultHidden = false;
  let resultSummary = '';
  let leavingIntentionally = false;
  let destroyed = false;

  let argsSection: ArgumentsSection | null = null;
  let discussionTimer: DiscussionTimerHandle | null = null;
  let flowTimer: FlowTimerHandle | null = null;
  let revealBlockEl: HTMLElement | null = null;
  let placeholderEl: HTMLElement | null = null;
  let hideButtonEl: HTMLButtonElement | null = null;
  let bannerEl: HTMLElement | null = null;
  let joinedEl: HTMLElement | null = null;
  let expectedEl: HTMLElement | null = null;
  let revealBtnEl: HTMLButtonElement | null = null;
  let revealHintEl: HTMLElement | null = null;

  const joinUrl = buildJoinUrl(code);
  const settings = store.getSettings();

  function persistRecord(): void {
    const persistent = (() => {
      try {
        const raw = window.localStorage.getItem('classroom-court:v1:host-rooms');
        return Boolean(raw && raw.includes(`"${code}"`));
      } catch {
        return false;
      }
    })();
    saveHostRecord(
      code,
      {
        hostToken,
        expectedCount,
        caseId,
        usedCaseIds: [...new Set(usedCaseIds)],
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
      },
      persistent,
    );
  }

  function disposeResultParts(): void {
    argsSection?.destroy();
    argsSection = null;
    discussionTimer?.destroy();
    discussionTimer = null;
    flowTimer?.destroy();
    flowTimer = null;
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
          ? phase === 'closed'
            ? '아직 제출된 표가 없어 결과를 공개할 수 없어요.'
            : '한 명 이상 제출하면 결과를 공개할 수 있어요.'
          : phase === 'closed'
            ? '준비되면 결과를 공개하세요. 공개 전에는 선택별 집계가 보이지 않아요.'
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
    const message = actionError ?? connectError;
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
                  connectError = null;
                  actionNotice = null;
                  updateBanner();
                  if (action) void action();
                  else connectSubscription();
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
    bannerEl.hidden = !actionNotice && !actionError && !connectError;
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
    if (phase !== 'revealed' && phase !== 'ended' && joined > 0) {
      const confirmed = await confirmDialog({
        title: '손들기 모드로 계속할까요?',
        body: 'QR 투표를 접고 손들기로 계속하면 지금까지 모인 표는 결과에 반영되지 않아요. 방은 닫기를 시도하고, 연결이 안 되면 24시간 뒤 자동으로 만료돼요.',
        confirmLabel: '손들기로 계속',
        cancelLabel: 'QR 유지',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    if (adapter && (phase === 'open' || phase === 'closed')) {
      void adapter.close({ code, hostToken }).catch(() => undefined);
    }
    removeHostRecord(code);
    unsubscribe?.();
    unsubscribe = null;
    store.setPreferredMode('hands');
    leavingIntentionally = true;
    await navigate(caseHash(caseId));
    announce('손들기 모드로 열었어요.');
  }

  function handleFatal(error: unknown): void {
    const parsed = parseRoomError(error);
    fatalError = roomErrorMessage(parsed);
    unsubscribeCount?.();
    unsubscribeCount = null;
    removeHostRecord(code);
    renderPage();
  }

  function handleJoinedCount(count: number): void {
    if (destroyed) return;
    const next = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
    liveJoined = next;
    liveJoinedCase = loaded ? caseId : null;
    if (loaded && phase === 'open' && liveJoinedCase === caseId && joined !== next) {
      joined = next;
      updateJoinedUI();
    }
  }

  function isFatalHostError(error: unknown): boolean {
    const parsed = parseRoomError(error);
    return (
      parsed.code === 'ROOM_EXPIRED' ||
      parsed.code === 'ROOM_NOT_FOUND' ||
      parsed.code === 'HOST_AUTH_FAILED' ||
      parsed.code === 'AUTH_REQUIRED' ||
      parsed.code === 'TEACHER_NOT_ALLOWED' ||
      parsed.code === 'INVALID_INPUT' ||
      parsed.code === 'ROOM_ENDED'
    );
  }

  function handleRoom(room: PublicRoom): void {
    const previousPhase = phase;
    const previousCase = caseId;
    const firstRoom = !loaded;
    loaded = true;
    connectError = null;
    phase = room.phase;
    if (!firstRoom && previousCase && room.case_id !== previousCase) {
      liveJoined = null;
      liveJoinedCase = null;
    }
    const snapshotJoined = Number.isFinite(room.joined) ? room.joined : 0;
    if (
      phase === 'open' &&
      liveJoined !== null &&
      (liveJoinedCase === room.case_id || liveJoinedCase === null)
    ) {
      joined = liveJoined;
      liveJoinedCase = room.case_id;
    } else {
      joined = snapshotJoined;
    }
    expectedCount = Number.isFinite(room.expected_count) ? room.expected_count : expectedCount;

    if (room.case_id && room.case_id !== caseId) {
      caseId = room.case_id;
      if (!usedCaseIds.includes(caseId)) usedCaseIds.push(caseId);
      persistRecord();
    }

    counts = phase === 'revealed' ? safeCounts(room.counts) : null;
    const phaseChanged = previousPhase !== phase || previousCase !== caseId || firstRoom;
    if (!phaseChanged) {
      updateJoinedUI();
      return;
    }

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
    if (phase === 'ended') {
      actionNotice = null;
      actionError = null;
      retryAction = null;
      resultHidden = false;
      removeHostRecord(code);
    }

    renderPage();
    if (phase === 'revealed' && previousPhase !== 'revealed') announce(resultSummary);
    if (phase === 'ended' && previousPhase !== 'ended') announce('방이 종료됐어요.');
  }

  function completeAction(room: PublicRoom): void {
    busy = null;
    retryAction = null;
    if (phase === room.phase && (room.phase === 'ended' || caseId === room.case_id)) {
      // The real-time snapshot may have rendered while busy; rebuild to release disabled buttons.
      renderPage();
    } else {
      handleRoom(room);
    }
  }

  function connectSubscription(): void {
    if (destroyed || !adapter) return;
    unsubscribe?.();
    unsubscribe = null;
    unsubscribeCount?.();
    unsubscribeCount = null;
    connectError = null;
    renderPage();
    unsubscribe = adapter.watchPublicRoom(
      code,
      (room) => {
        if (!destroyed) handleRoom(room);
      },
      (error) => {
        if (destroyed) return;
        const parsed = parseRoomError(error);
        if (parsed.code === 'ROOM_EXPIRED' || parsed.code === 'ROOM_NOT_FOUND' || parsed.code === 'ROOM_ENDED') {
          handleFatal(parsed);
        } else {
          connectError = roomErrorMessage(parsed);
          if (loaded) updateBanner();
          else renderPage();
        }
      },
    );
    // 호스트만 구독하는 초경량 카운터. 오류는 publicRooms 구독이 처리한다.
    unsubscribeCount = adapter.watchPublicCount(
      code,
      (count) => {
        if (!destroyed) handleJoinedCount(count);
      },
      () => undefined,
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
    renderPage();
    try {
      await withRetry(() => adapter!.close({ code, hostToken }));
      completeAction({ case_id: caseId, phase: 'closed', expected_count: expectedCount, joined, expires_at: new Date(Date.now() + 3_600_000).toISOString() });
      announce('투표를 마감했어요. 결과를 공개할 수 있어요.');
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleFatal(error);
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
    renderPage();
    try {
      const revealed = safeCounts(await withRetry(() => adapter!.reveal({ code, hostToken })));
      completeAction({
        case_id: caseId,
        phase: 'revealed',
        expected_count: expectedCount,
        joined,
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        counts: revealed,
      });
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleFatal(error);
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
      actionNotice = '이 방에서 모든 사건을 진행했어요. 새 방을 만들려면 사건 화면에서 QR 투표 열기를 눌러 주세요.';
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
    renderPage();
    try {
      await withRetry(() => adapter!.startCase({ code, hostToken, caseId: nextCase.id }));
      usedCaseIds = [...new Set([...usedCaseIds, nextCase.id])];
      caseId = nextCase.id;
      persistRecord();
      resultHidden = false;
      qrCollapsed = false;
      completeAction({
        case_id: nextCase.id,
        phase: 'open',
        expected_count: expectedCount,
        joined: 0,
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      });
      announce(`같은 방에서 ${nextCase.title} 사건을 열었어요.`);
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleFatal(error);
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
      body: '방을 종료하면 학생 화면에 결과가 더 이상 보이지 않고 “방이 종료됐어요.”로 바뀌어요. 같은 방으로 다시 이어서 진행할 수 없어요.',
      confirmLabel: '방 종료',
      cancelLabel: '취소',
      tone: 'danger',
    });
    if (!confirmed) return;
    busy = 'end';
    actionError = null;
    actionNotice = null;
    retryAction = null;
    renderPage();
    try {
      await withRetry(() => adapter!.endRoom({ code, hostToken }));
      completeAction({
        case_id: caseId,
        phase: 'ended',
        expected_count: expectedCount,
        joined,
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      });
    } catch (error) {
      busy = null;
      if (isFatalHostError(error)) {
        handleFatal(error);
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
    const closeDisabled = busy !== null || isClosed;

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
        disabled: closeDisabled,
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

    return h(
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
            buildCurriculumRow(caseData.id),
            h(
              'div',
              { class: 'host-case__options' },
              h('span', { class: 'option-chip option-chip--a' }, h('span', { class: 'side-key side-key--a', 'aria-hidden': 'true', text: 'A' }), caseData.options[0].label),
              h('span', { class: 'option-chip option-chip--b' }, h('span', { class: 'side-key side-key--b', 'aria-hidden': 'true', text: 'B' }), caseData.options[1].label),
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
            h('p', { class: 'host-stat__hint', id: 'host-reveal-hint' }),
            h('div', { class: 'host-stat__buttons' }, closeButton, revealButton),
          ),
        ),
      ),
    );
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
    flowTimer = createFlowTimer();
    hideButtonEl = h(
      'button',
      { type: 'button', class: 'btn btn--outline', onClick: () => toggleResultHidden() },
      RESULT_HIDE_COPY.hideButton,
    );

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
            h('span', { class: 'meta-text', text: AGE_LABELS[caseData.ageBand] }),
          ),
          h('h1', { class: 'result-case-title', id: 'host-title', tabindex: '-1', text: caseData.title }),
          h('p', { class: 'result-case-question', text: caseData.question }),
        ),
        h('div', { class: 'result-reveal-wrap' }, revealBlockEl, placeholderEl),
        argsSection.element,
        buildTalkFramesSection(),
        buildPromptsSection(caseData, distribution.tally.tag === 'unanimous'),
        buildReflectionSection(),
        flowTimer.element,
        discussionTimer.element,
        h(
          'div',
          { class: 'host-result__tools' },
          h(
            'div',
            { class: 'host-result__left-tools' },
            hideButtonEl,
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--outline',
                onClick: () => printWorksheet({ caseData }),
              },
              '활동지 인쇄',
            ),
          ),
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
        h('p', {
          class: 'host-result__note',
          text: '같은 방에서 다음 사건을 시작하면 같은 QR과 코드를 그대로 써요. 지금 사건의 결과는 학생 화면에서 사라지고, 학생들은 새 사건에 다시 투표할 수 있어요.',
        }),
      ),
    );
  }

  function buildEndedPage(caseData: CourtCase | null): HTMLElement {
    return h(
      'div',
      { class: 'host-page' },
      topLine(`방 코드 ${code} · 종료됨`),
      h(
        'div',
        { class: 'message-view' },
        h('p', { class: 'eyebrow', text: 'QR 실시간 투표' }),
        h('h1', { id: 'host-title', class: 'message-view__title', tabindex: '-1', text: '방이 종료됐어요.' }),
        h('p', {
          class: 'message-view__text',
          text: caseData
            ? `‘${caseData.title}’ 방을 닫았어요. 학생 화면에는 “방이 종료됐어요.”가 표시되고, 남은 표는 정리돼요. 같은 사건을 손들기 모드로 다시 진행할 수 있어요.`
            : '방을 닫았어요. 학생 화면에는 “방이 종료됐어요.”가 표시돼요.',
        }),
        h(
          'div',
          { class: 'message-view__actions' },
          caseData
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn--primary btn--lg',
                  onClick: () => {
                    store.setPreferredMode('hands');
                    leavingIntentionally = true;
                    void navigate(caseHash(caseId));
                  },
                },
                '같은 사건을 손들기로 시작',
              )
            : null,
          h('a', { class: 'btn btn--outline', href: '#/home' }, '홈으로 가기'),
        ),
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
            onClick: () => connectSubscription(),
          },
          '다시 시도',
        ),
      );
    }
    if (caseData) {
      actions.push(
        h('button', { type: 'button', class: 'btn btn--outline', onClick: () => void fallbackToHands() }, '손들기 모드로 계속하기'),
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

    if (fatalError) {
      page = buildErrorPage(fatalError, true);
    } else if (!loaded) {
      page = connectError ? buildErrorPage(connectError, false) : buildLoadingPage();
    } else if (phase === 'ended') {
      page = buildEndedPage(getCase(caseId) ?? null);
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
    if (bannerEl) updateBanner();

    const canvas = root.querySelector<HTMLCanvasElement>('#room-qr');
    if (canvas) {
      void renderQr(canvas, joinUrl).catch(() => {
        const wrap = canvas.closest('.qr-canvas-wrap');
        wrap?.replaceChildren(
          h('p', { class: 'qr-error', text: 'QR을 만들지 못했어요. 아래 방 코드와 참여 주소를 이용해 주세요.' }),
        );
      });
    }

    const target = root.querySelector<HTMLElement>(focusTarget) ?? root.querySelector<HTMLElement>('#host-title');
    target?.focus({ preventScroll: true });
  }

  function guard(): boolean | Promise<boolean> {
    if (leavingIntentionally || destroyed || !loaded || fatalError || phase === 'ended' || busy !== null) {
      return true;
    }
    return confirmDialog({
      title: '방 화면을 나갈까요?',
      body: '방은 24시간 동안 유지되고 같은 탭의 사건 화면에서 다시 이어갈 수 있어요. 지금 화면을 나가면 진행 중인 방을 바로 관리할 수 없어요.',
      confirmLabel: '나가기',
      cancelLabel: '방에 남기',
    });
  }

  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (loaded && (phase === 'open' || phase === 'closed') && !destroyed) {
      event.preventDefault();
      event.returnValue = '';
    }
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
      connectError = roomErrorMessage(error);
      renderPage();
    }
  }

  window.addEventListener('beforeunload', onBeforeUnload);
  void init();

  return {
    element: root,
    guard,
    destroy: () => {
      destroyed = true;
      unsubscribe?.();
      unsubscribe = null;
      unsubscribeCount?.();
      unsubscribeCount = null;
      window.removeEventListener('beforeunload', onBeforeUnload);
      disposeRefs();
    },
  };
}
