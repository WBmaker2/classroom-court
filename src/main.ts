import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { announce, openHelp, openSettings } from './app/dialogs';
import { h } from './app/dom';
import { isPresenting, setPresenting, togglePresenting } from './app/presentation';
import { initRouter, setRouteGuard, type Route } from './app/router';
import { store } from './app/store';
import { getCase } from './data/catalog';
import { isQrEnabled } from './realtime/config';
import { createCaseView } from './ui/case-view';
import { createHomeView } from './ui/home';
import { iconEl } from './ui/icons';
import { createNotFoundView, createQrUnavailableView } from './ui/static-views';
import type { ViewInstance } from './ui/types';

const header = document.getElementById('app-header') as HTMLElement;
const main = document.getElementById('main') as HTMLElement;
const footer = document.getElementById('app-footer') as HTMLElement;
const toastRoot = document.getElementById('toast-root') as HTMLElement;

let activeView: ViewInstance | null = null;
let renderSequence = 0;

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

function renderHeader(): void {
  const isFullscreen = Boolean(document.fullscreenElement);
  const fullscreenLabel = isFullscreen ? '전체 화면 나가기' : '전체 화면';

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
      h(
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
      ),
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

async function renderRoute(route: Route, isFirstRender: boolean): Promise<void> {
  renderSequence += 1;
  const sequence = renderSequence;
  activeView?.destroy?.();
  activeView = null;
  setRouteGuard(null);

  let view: ViewInstance;
  switch (route.name) {
    case 'home':
      view = createHomeView();
      break;
    case 'case': {
      if (!getCase(route.id)) {
        view = createNotFoundView();
      } else {
        view = createCaseView(route.id, route.mode);
      }
      break;
    }
    case 'host': {
      if (!isQrEnabled()) {
        view = createQrUnavailableView();
      } else {
        try {
          const module = await import('./ui/room-panel');
          if (sequence !== renderSequence) return;
          view = module.createHostView(route.room);
        } catch {
          view = createReloadView();
        }
      }
      break;
    }
    case 'join': {
      if (!isQrEnabled()) {
        view = createQrUnavailableView();
      } else {
        try {
          const module = await import('./ui/join');
          if (sequence !== renderSequence) return;
          view = module.createJoinView(route.room);
        } catch {
          view = createReloadView();
        }
      }
      break;
    }
    default:
      view = createNotFoundView();
  }

  if (sequence !== renderSequence) return;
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
}

function setupGlobalEvents(): void {
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;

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
initRouter((route, isFirstRender) => {
  void renderRoute(route, isFirstRender);
});
