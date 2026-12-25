import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { loadAuthService } from './auth/loader';
import type { TeacherUser } from './auth/types';
import { announce, confirmDialog, openHelp, openSettings } from './app/dialogs';
import { h } from './app/dom';
import { isPresenting, setPresenting, togglePresenting } from './app/presentation';
import { initRouter, refreshRoute, setRouteGuard, type Route } from './app/router';
import { store } from './app/store';
import { getCase } from './data/catalog';
import {
  buildAccessRequestMailto,
  buildGmailComposeUrl,
} from './domain/access';
import { isAuthRequired, isQrEnabled } from './realtime/config';
import { createAdminView } from './ui/admin-view';
import {
  createAccessPendingView,
  createAdminOnlyView,
  createAdminUnavailableView,
  createAuthCheckingView,
  createAuthErrorView,
  createSignInView,
  type AccessRequestUiState,
} from './ui/auth-views';
import { createCaseView } from './ui/case-view';
import { createHomeView } from './ui/home';
import { iconEl } from './ui/icons';
import { createNotFoundView, createQrUnavailableView } from './ui/static-views';
import type { ViewInstance } from './ui/types';

type ActiveAuthService = typeof import('./auth/auth-service');

type AuthUiState =
  | { status: 'disabled' }
  | { status: 'checking'; user: TeacherUser | null }
  | { status: 'signed-out' }
  | { status: 'error'; user: TeacherUser; message: string }
  | { status: 'pending'; user: TeacherUser }
  | { status: 'admin'; user: TeacherUser }
  | { status: 'teacher'; user: TeacherUser };

const header = document.getElementById('app-header') as HTMLElement;
const main = document.getElementById('main') as HTMLElement;
const footer = document.getElementById('app-footer') as HTMLElement;
const toastRoot = document.getElementById('toast-root') as HTMLElement;

let activeView: ViewInstance | null = null;
let renderSequence = 0;

let authService: ActiveAuthService | null = null;
let teacherWatchUnsub: (() => void) | null = null;
let authState: AuthUiState = isAuthRequired()
  ? { status: 'checking', user: null }
  : { status: 'disabled' };
let authEpoch = 0;
let signInBusy = false;
let signInError: string | null = null;
let requestState: AccessRequestUiState = { kind: 'idle' };
let promptedUid: string | null = null;

function isAuthorized(): boolean {
  return authState.status === 'teacher' || authState.status === 'admin';
}

function currentUser(): TeacherUser | null {
  return authState.status === 'checking'
    ? authState.user
    : authState.status === 'error' ||
        authState.status === 'pending' ||
        authState.status === 'admin' ||
        authState.status === 'teacher'
      ? authState.user
      : null;
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    announce('전체 화면을 사용할 수 없어요. 브라우저 메뉴의 전체 화면을 이용해 주세요.');
  }
}

function renderAccountMenu(): HTMLElement {
  const user = currentUser();
  const details = h('details', { class: 'account-menu' });
  const summary = h(
    'summary',
    {
      class: 'bar-btn account-menu__trigger',
      'aria-label': '계정 메뉴',
      title: '계정 메뉴',
    },
    iconEl('user', 20),
    h('span', { class: 'bar-btn__text', text: '계정' }),
  );
  const adminLink =
    authState.status === 'admin'
      ? h(
          'a',
          {
            class: 'account-menu__item',
            href: '#/admin',
            onClick: () => {
              details.open = false;
            },
          },
          iconEl('shield', 18),
          h('span', { text: '관리자 페이지' }),
        )
      : null;
  const panel = h(
    'div',
    { class: 'account-menu__panel' },
    h('p', { class: 'account-menu__label', text: '로그인한 Google 계정' }),
    h('p', { class: 'account-menu__email', text: user?.email ?? '' }),
    adminLink,
    h(
      'button',
      {
        type: 'button',
        class: 'account-menu__item',
        onClick: () => {
          details.open = false;
          void handleSignOut();
        },
      },
      iconEl('logout', 18),
      h('span', { text: '로그아웃' }),
    ),
  );
  details.append(summary, panel);
  return details;
}

function renderHeader(): void {
  const isFullscreen = Boolean(document.fullscreenElement);
  const fullscreenLabel = isFullscreen ? '전체 화면 나가기' : '전체 화면';
  const authOn = isAuthRequired();
  const showTools = !authOn || isAuthorized();
  document.documentElement.dataset.auth = authOn ? 'on' : 'off';

  const nav = showTools
    ? h(
        'nav',
        { class: 'app-bar__nav', 'aria-label': '앱 도구' },
        h(
          'button',
          {
            type: 'button',
            class: 'bar-btn',
            'aria-label': '발표 모드',
            title: '발표 모드 (P)',
            'aria-pressed': String(isPresenting()),
            onClick: () => togglePresenting(),
          },
          iconEl('present', 20),
          h('span', { class: 'bar-btn__text', text: '발표 모드' }),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'bar-btn',
            'aria-label': fullscreenLabel,
            title: fullscreenLabel,
            onClick: () => void toggleFullscreen(),
          },
          iconEl(isFullscreen ? 'exitFullscreen' : 'fullscreen', 20),
          h('span', { class: 'bar-btn__text', text: isFullscreen ? '화면 나가기' : '전체 화면' }),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'bar-btn',
            'aria-label': '설정',
            title: '설정',
            onClick: () => openSettings(),
          },
          iconEl('settings', 20),
          h('span', { class: 'bar-btn__text', text: '설정' }),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'bar-btn',
            'aria-label': '도움말',
            title: '도움말',
            onClick: () => openHelp(),
          },
          iconEl('help', 20),
          h('span', { class: 'bar-btn__text', text: '도움말' }),
        ),
        authOn ? renderAccountMenu() : null,
      )
    : null;

  header.replaceChildren(
    h(
      'div',
      { class: 'app-bar__inner' },
      h(
        'a',
        { class: 'brand', href: '#/home', 'aria-label': '교실 재판소 홈' },
        h('span', { class: 'brand__mark', 'aria-hidden': 'true' }),
        h('span', { class: 'brand__text', text: '교실 재판소' }),
      ),
      nav,
    ),
  );
}

function renderFooter(): void {
  footer.replaceChildren(
    h(
      'div',
      { class: 'site-footer__inner' },
      h('span', { class: 'site-footer__brand', text: '교실 재판소' }),
      h('span', { class: 'site-footer__text', text: '생활 속 딜레마로 시작하는 교실 토론' }),
    ),
  );
}

function showStorageWarning(message: string): void {
  announce(message);
  let warning = footer.querySelector<HTMLElement>('.storage-warning');
  if (!warning) {
    warning = h('p', { class: 'storage-warning', role: 'status' });
    footer.querySelector('.site-footer__inner')?.appendChild(warning);
  }
  warning.textContent = message;
}

function showUpdateToast(applyUpdate: () => Promise<void>): void {
  if (toastRoot.querySelector('.update-toast')) return;
  const button = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--primary',
      onClick: () => {
        void applyUpdate();
      },
    },
    '새로고침',
  );
  const toast = h(
    'div',
    { class: 'update-toast', role: 'status' },
    h('p', { class: 'update-toast__text', text: '새 버전이 준비됐어요.' }),
    button,
    h(
      'button',
      {
        type: 'button',
        class: 'icon-btn',
        'aria-label': '나중에',
        title: '나중에',
        onClick: () => toast.remove(),
      },
      iconEl('close', 18),
    ),
  );
  toastRoot.append(toast);
}

function setupPwa(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        showUpdateToast(async () => {
          await updateSW(true);
        });
      },
    });
  } catch {
    // PWA is an enhancement; the app keeps working without service workers.
  }
}

function createReloadView(): ViewInstance {
  document.title = '새로고침이 필요해요 · 교실 재판소';
  return {
    element: h(
      'div',
      { class: 'view message-view' },
      h('p', { class: 'eyebrow', text: '업데이트' }),
      h('h1', { class: 'message-view__title', tabindex: '-1', text: '새 버전을 불러오려면 새로고침해 주세요.' }),
      h('p', {
        class: 'message-view__text',
        text: '앱의 새 버전이 준비됐어요. 아래 버튼을 누르면 최신 화면으로 다시 열려요.',
      }),
      h(
        'button',
        { type: 'button', class: 'btn btn--primary btn--lg', onClick: () => window.location.reload() },
        '새로고침',
      ),
    ),
  };
}

// ---------------------------------------------------------------------------
// 교사 로그인·권한 상태
// ---------------------------------------------------------------------------

function stopTeacherWatch(): void {
  teacherWatchUnsub?.();
  teacherWatchUnsub = null;
}

function scheduleAccessPrompt(): void {
  if (authState.status !== 'pending') return;
  const user = authState.user;
  if (promptedUid === user.uid) return;
  promptedUid = user.uid;
  const epoch = authEpoch;
  void (async () => {
    const confirmed = await confirmDialog({
      eyebrow: '사용 권한 요청',
      title: '교사 사용 권한 요청',
      body: '관리자에게 사용 권한을 요청하겠습니까?',
      confirmLabel: '요청',
      cancelLabel: '닫기',
    });
    if (!confirmed) return;
    if (epoch !== authEpoch || authState.status !== 'pending' || authState.user.uid !== user.uid) return;
    await submitAccessRequest();
  })();
}

async function submitAccessRequest(): Promise<void> {
  if (!authService || authState.status !== 'pending' || requestState.kind === 'sending') return;
  const user = authState.user;
  const epoch = authEpoch;
  const requestedAt = new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());
  // await 전에 빈 탭을 먼저 열어 팝업 차단을 피하고, 요청 접수 뒤 Gmail 작성 창으로 이동한다.
  let composeWindow: Window | null = null;
  try {
    composeWindow = window.open('about:blank', '_blank');
  } catch {
    composeWindow = null;
  }
  requestState = { kind: 'sending' };
  refreshRoute();
  try {
    const result = await authService.requestTeacherAccess();
    if (epoch !== authEpoch || authState.status !== 'pending' || authState.user.uid !== user.uid) {
      composeWindow?.close();
      return;
    }
    if (result.status === 'already_allowed') {
      composeWindow?.close();
      requestState = { kind: 'idle' };
      await checkAccessAgain();
      return;
    }
    const input = {
      email: user.email,
      displayName: user.displayName,
      requestedAt,
      adminEmail: result.adminEmail,
    };
    const mailto = buildAccessRequestMailto(input);
    const gmail = buildGmailComposeUrl(input);
    requestState = { kind: 'sent', mailto, gmail };
    refreshRoute();
    announce('사용 권한 요청을 접수했어요. 관리자에게 보내는 메일 작성 창을 열게요.');
    if (composeWindow && !composeWindow.closed) {
      try {
        composeWindow.opener = null;
        composeWindow.location.href = gmail;
      } catch {
        composeWindow.close();
      }
    }
  } catch (error) {
    composeWindow?.close();
    if (epoch !== authEpoch || authState.status !== 'pending') return;
    requestState = {
      kind: 'error',
      message: authService.friendlyAuthError(error),
    };
    refreshRoute();
  }
}

async function retryAccessAfterError(): Promise<void> {
  if (!authService || authState.status !== 'error') return;
  const user = authState.user;
  const epoch = authEpoch;
  authState = { status: 'checking', user };
  renderHeader();
  refreshRoute();
  await resolveAccess(user, epoch);
}

async function checkAccessAgain(): Promise<void> {
  if (!authService || (authState.status !== 'pending' && authState.status !== 'error')) return;
  const user = authState.user;
  const epoch = authEpoch;
  try {
    const role = await authService.getAccessRole(user);
    if (epoch !== authEpoch) return;
    if (role === 'admin' || role === 'teacher') {
      authState = { status: role, user };
      requestState = { kind: 'idle' };
      stopTeacherWatch();
      subscribeTeacherAccess(user, epoch);
      renderHeader();
      refreshRoute();
      announce('교사 사용 권한이 승인됐어요. 교실 재판소를 사용할 수 있어요.');
      return;
    }
    if (authState.status === 'error') {
      authState = { status: 'pending', user };
      renderHeader();
      refreshRoute();
    }
    announce('아직 승인 전이에요. 관리자가 승인하면 바로 열려요.');
  } catch (error) {
    if (epoch !== authEpoch) return;
    announce(authService.friendlyAuthError(error));
  }
}

function subscribeTeacherAccess(user: TeacherUser, epoch: number): void {
  if (!authService || teacherWatchUnsub) return;
  teacherWatchUnsub = authService.watchTeacherAccess(user.email, (exists) => {
    if (epoch !== authEpoch) return;
    if (exists && authState.status === 'pending') {
      authState = { status: 'teacher', user };
      requestState = { kind: 'idle' };
      renderHeader();
      refreshRoute();
      announce('교사 사용 권한이 승인됐어요. 교실 재판소를 사용할 수 있어요.');
    } else if (!exists && authState.status === 'teacher') {
      authState = { status: 'pending', user };
      requestState = { kind: 'idle' };
      setPresenting(false);
      renderHeader();
      refreshRoute();
      announce('교사 사용 권한이 해제됐어요.');
    }
  });
}

async function resolveAccess(user: TeacherUser, epoch: number): Promise<void> {
  if (!authService) return;
  try {
    const role = await authService.getAccessRole(user);
    if (epoch !== authEpoch) return;
    signInError = null;
    if (role === 'admin') {
      authState = { status: 'admin', user };
      requestState = { kind: 'idle' };
      stopTeacherWatch();
    } else if (role === 'teacher') {
      authState = { status: 'teacher', user };
      requestState = { kind: 'idle' };
      subscribeTeacherAccess(user, epoch);
    } else {
      authState = { status: 'pending', user };
      requestState = { kind: 'idle' };
      subscribeTeacherAccess(user, epoch);
    }
    renderHeader();
    refreshRoute();
  } catch (error) {
    if (epoch !== authEpoch) return;
    authState = {
      status: 'error',
      user,
      message: authService.friendlyAuthError(error),
    };
    renderHeader();
    refreshRoute();
  }
}

function handleAuthUser(user: TeacherUser | null): void {
  authEpoch += 1;
  const epoch = authEpoch;
  stopTeacherWatch();
  signInBusy = false;
  signInError = null;
  requestState = { kind: 'idle' };

  if (!user) {
    promptedUid = null;
    setPresenting(false);
    authState = { status: 'signed-out' };
    renderHeader();
    refreshRoute();
    return;
  }
  if (!user.email) {
    void authService?.signOutTeacher();
    return;
  }
  authState = { status: 'checking', user };
  renderHeader();
  refreshRoute();
  void resolveAccess(user, epoch);
}

async function handleSignIn(): Promise<void> {
  if (signInBusy) return;
  if (!authService) {
    window.location.reload();
    return;
  }
  signInBusy = true;
  signInError = null;
  refreshRoute();
  try {
    await authService.signInWithGoogle();
    // 성공 시 onAuthStateChanged가 상태를 갱신한다.
    signInBusy = false;
    if (authState.status === 'signed-out') refreshRoute();
  } catch (error) {
    signInBusy = false;
    signInError = authService.friendlyAuthError(error);
    announce(signInError);
    refreshRoute();
  }
}

async function handleSignOut(): Promise<void> {
  promptedUid = null;
  signInError = null;
  requestState = { kind: 'idle' };
  setPresenting(false);
  if (!authService) {
    authState = { status: isAuthRequired() ? 'signed-out' : 'disabled' };
    renderHeader();
    refreshRoute();
    return;
  }
  try {
    await authService.signOutTeacher();
  } catch (error) {
    announce(authService.friendlyAuthError(error));
  }
}

function setupAuth(): void {
  if (!isAuthRequired()) return;
  void (async () => {
    try {
      const service = await loadAuthService();
      authService = service;
      service.watchAuth((user) => handleAuthUser(user));
    } catch {
      signInError = '로그인 기능을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
      authState = { status: 'signed-out' };
      renderHeader();
      refreshRoute();
    }
  })();
}

// ---------------------------------------------------------------------------
// 라우트 렌더링
// ---------------------------------------------------------------------------

function buildRouteView(route: Route): ViewInstance {
  switch (route.name) {
    case 'home':
      return createHomeView();
    case 'case': {
      if (!getCase(route.id)) return createNotFoundView();
      return createCaseView(route.id, route.mode);
    }
    case 'admin':
      return createAdminUnavailableView();
    default:
      return createNotFoundView();
  }
}

async function renderRoute(route: Route, isFirstRender: boolean): Promise<void> {
  renderSequence += 1;
  const sequence = renderSequence;
  activeView?.destroy?.();
  activeView = null;
  setRouteGuard(null);

  let view: ViewInstance | null = null;
  const authOn = isAuthRequired();
  const state = authState;

  if (authOn && route.name !== 'join') {
    if (state.status === 'checking') {
      view = createAuthCheckingView();
    } else if (state.status === 'signed-out') {
      view = createSignInView({
        adminMode: route.name === 'admin',
        busy: signInBusy,
        error: signInError,
        onSignIn: () => void handleSignIn(),
      });
    } else if (state.status === 'error') {
      view = createAuthErrorView({
        message: state.message,
        onRetry: () => void retryAccessAfterError(),
        onSignOut: () => void handleSignOut(),
      });
    } else if (state.status === 'pending') {
      view =
        route.name === 'admin'
          ? createAdminOnlyView({
              user: state.user,
              onSignOut: () => void handleSignOut(),
            })
          : createAccessPendingView({
              user: state.user,
              requestState,
              onRequest: () => void submitAccessRequest(),
              onCheckAgain: () => void checkAccessAgain(),
              onSignOut: () => void handleSignOut(),
            });
    } else if (route.name === 'admin') {
      if (state.status === 'admin' && authService) {
        view = createAdminView({
          adminUser: state.user,
          service: authService,
          onSignOut: () => void handleSignOut(),
        });
      } else if (state.status === 'teacher' || state.status === 'admin') {
        view = createAdminOnlyView({
          user: state.user,
          onSignOut: () => void handleSignOut(),
        });
      } else {
        view = createSignInView({
          adminMode: true,
          busy: signInBusy,
          error: signInError,
          onSignIn: () => void handleSignIn(),
        });
      }
    } else {
      view = await buildNormalRouteView(route, sequence);
    }
  } else {
    view = await buildNormalRouteView(route, sequence);
  }

  if (!view) return;
  if (sequence !== renderSequence) {
    view.destroy?.();
    return;
  }
  activeView = view;
  main.replaceChildren(view.element);
  setRouteGuard(view.guard ?? null);

  if (!isFirstRender) {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    const heading = main.querySelector<HTMLElement>('h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    } else {
      main.focus({ preventScroll: true });
    }
  }

  if (authOn && authState.status === 'pending' && route.name !== 'admin') {
    scheduleAccessPrompt();
  }
}

async function buildNormalRouteView(route: Route, sequence: number): Promise<ViewInstance | null> {
  if (route.name === 'host') {
    if (!isQrEnabled()) return createQrUnavailableView();
    try {
      const module = await import('./ui/room-panel');
      if (sequence !== renderSequence) return null;
      return module.createHostView(route.room);
    } catch {
      return createReloadView();
    }
  }
  if (route.name === 'join') {
    if (!isQrEnabled()) return createQrUnavailableView();
    try {
      const module = await import('./ui/join');
      if (sequence !== renderSequence) return null;
      return module.createJoinView(route.room);
    } catch {
      return createReloadView();
    }
  }
  return buildRouteView(route);
}

// ---------------------------------------------------------------------------
// 전역 이벤트
// ---------------------------------------------------------------------------

function setupGlobalEvents(): void {
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      const openMenu = document.querySelector<HTMLDetailsElement>('details.account-menu[open]');
      if (openMenu) {
        event.preventDefault();
        openMenu.open = false;
        openMenu.querySelector<HTMLElement>('summary')?.focus();
        return;
      }
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (isAuthRequired() && !isAuthorized()) return;

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest('input, select, textarea, [contenteditable="true"]')
    ) {
      return;
    }
    if (event.repeat) return;

    const key = event.key;
    if (key === 'p' || key === 'P') {
      event.preventDefault();
      togglePresenting();
      return;
    }
    if (key === 'Escape') {
      if (isPresenting()) {
        event.preventDefault();
        setPresenting(false);
      }
      return;
    }
    if (key === '?') {
      event.preventDefault();
      openHelp();
      return;
    }
    if (key === 'f' || key === 'F') {
      event.preventDefault();
      void toggleFullscreen();
      return;
    }
    if (activeView?.handleKey?.(key, event)) {
      event.preventDefault();
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const openMenu = document.querySelector<HTMLDetailsElement>('details.account-menu[open]');
    if (openMenu && !openMenu.contains(target)) {
      openMenu.open = false;
    }
    const skip = target.closest<HTMLAnchorElement>('a.skip-link');
    if (!skip) return;
    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
  });

  document.addEventListener('fullscreenchange', renderHeader);

  window.addEventListener('cc:storage-failed', (event) => {
    const detail = (event as CustomEvent<string>).detail;
    showStorageWarning(detail || '이 브라우저에서는 기록을 저장할 수 없어요.');
  });

  window.addEventListener('cc:presentation-changed', (event) => {
    const active = Boolean((event as CustomEvent<{ presenting: boolean }>).detail?.presenting);
    announce(active ? '발표 모드를 시작했어요. Esc 또는 P로 끝낼 수 있어요.' : '발표 모드를 끝냈어요.');
  });

  const exitButton = h(
    'button',
    {
      type: 'button',
      id: 'presentation-exit',
      class: 'presentation-exit',
      hidden: true,
      onClick: () => setPresenting(false),
    },
    iconEl('present', 20),
    '발표 모드 종료',
    h('kbd', { text: 'Esc' }),
  );
  document.body.append(exitButton);
}

store.init();
renderHeader();
renderFooter();
setupGlobalEvents();
setupPwa();
setupAuth();
initRouter((route, isFirstRender) => {
  void renderRoute(route, isFirstRender);
});
