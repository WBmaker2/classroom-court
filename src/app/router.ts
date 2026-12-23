import type { VoteMode } from '../domain/types';

export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const CASE_ID_PATTERN = /^c(0[1-9]|[12][0-9]|3[0-6])$/;
const MODES: readonly VoteMode[] = ['hands', 'relay', 'solo', 'qr'];

export type Route =
  | { name: 'home' }
  | { name: 'case'; id: string; mode?: VoteMode }
  | { name: 'host'; room: string }
  | { name: 'join'; room: string }
  | { name: 'admin' }
  | { name: 'notfound' };

export type RouteGuard = () => boolean | Promise<boolean>;

type RouteHandler = (route: Route, isFirstRender: boolean) => void;

let handler: RouteHandler | null = null;
let currentHash = '#/home';
let currentRoute: Route = { name: 'home' };
let guard: RouteGuard | null = null;
let skipGuardOnce = false;
let initialized = false;

export function caseHash(id: string): string {
  return `#/case/${id}`;
}

export function hostHash(code: string): string {
  return `#/host?room=${code}`;
}

export function joinHash(code: string): string {
  return `#/join?room=${code}`;
}

export function normalizeHash(hash: string): string {
  if (!hash || hash === '#') return '#/home';
  return hash.startsWith('#') ? hash : `#${hash}`;
}

export function parseHash(hash: string): Route {
  const raw = normalizeHash(hash).slice(1);
  const [pathPart = '', queryPart = ''] = raw.split('?');
  const path = pathPart || '/home';
  const params = new URLSearchParams(queryPart);

  if (path === '/' || path === '/home') {
    return { name: 'home' };
  }

  if (path === '/admin') {
    return { name: 'admin' };
  }

  const caseMatch = /^\/case\/(c\d{2})$/.exec(path);
  if (caseMatch && CASE_ID_PATTERN.test(caseMatch[1] ?? '')) {
    const mode = params.get('mode');
    const parsedMode = mode && MODES.includes(mode as VoteMode) ? (mode as VoteMode) : undefined;
    return parsedMode
      ? { name: 'case', id: caseMatch[1] as string, mode: parsedMode }
      : { name: 'case', id: caseMatch[1] as string };
  }

  if (path === '/host' || path === '/join') {
    const room = (params.get('room') ?? '').toUpperCase();
    if (ROOM_CODE_PATTERN.test(room)) {
      return { name: path === '/host' ? 'host' : 'join', room };
    }
    return { name: 'notfound' };
  }

  return { name: 'notfound' };
}

export function getCurrentRoute(): Route {
  return currentRoute;
}

export function setRouteGuard(nextGuard: RouteGuard | null): void {
  guard = nextGuard;
}

function render(hash: string, isFirstRender = false): void {
  currentHash = hash;
  currentRoute = parseHash(hash);
  handler?.(currentRoute, isFirstRender);
}

export async function navigate(hash: string): Promise<void> {
  const target = normalizeHash(hash);
  if (target === currentHash) return;

  if (guard) {
    let allowed = false;
    try {
      allowed = await guard();
    } catch {
      allowed = false;
    }
    if (!allowed) return;
  }

  skipGuardOnce = true;
  if (normalizeHash(window.location.hash) === target) {
    skipGuardOnce = false;
    render(target);
  } else {
    window.location.hash = target;
  }
}

async function onHashChange(): Promise<void> {
  const rawHash = window.location.hash;
  // In-page anchors such as the skip link must never be treated as app routes.
  if (rawHash && !rawHash.startsWith('#/')) {
    try {
      window.history.replaceState(null, '', currentHash);
    } catch {
      // Ignore history failures; the current view stays mounted.
    }
    return;
  }
  const target = normalizeHash(rawHash);
  if (skipGuardOnce) {
    skipGuardOnce = false;
    render(target);
    return;
  }

  if (guard) {
    let allowed = false;
    try {
      allowed = await guard();
    } catch {
      allowed = false;
    }
    if (!allowed) {
      try {
        window.history.replaceState(null, '', currentHash);
      } catch {
        // Ignore history failures; the current view stays mounted.
      }
      return;
    }
  }
  render(target);
}

function onClick(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest<HTMLAnchorElement>('a[href^="#/"]');
  if (!anchor) return;
  if (anchor.target && anchor.target !== '_self') return;
  if (anchor.hasAttribute('download')) return;

  const href = anchor.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  void navigate(href);
}

/** 현재 경로를 다시 렌더링한다(로그인·권한 상태 변경 시 사용). */
export function refreshRoute(): void {
  if (!handler) return;
  handler(currentRoute, false);
}

export function initRouter(onRoute: RouteHandler): void {
  handler = onRoute;
  if (initialized) return;
  initialized = true;

  window.addEventListener('hashchange', () => {
    void onHashChange();
  });
  document.addEventListener('click', onClick);

  if (!window.location.hash) {
    try {
      window.history.replaceState(null, '', '#/home');
    } catch {
      window.location.hash = '#/home';
    }
  }
  render(normalizeHash(window.location.hash), true);
}
