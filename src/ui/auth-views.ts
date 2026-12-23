import { h } from '../app/dom';
import type { TeacherUser } from '../auth/types';
import type { ViewInstance } from './types';

export type AccessRequestUiState =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent'; mailto: string; gmail: string }
  | { kind: 'error'; message: string };

function googleMark(): HTMLElement {
  return h('span', {
    class: 'google-mark',
    'aria-hidden': 'true',
    html: '<svg width="20" height="20" viewBox="0 0 48 48" focusable="false"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.2-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z"/></svg>',
  });
}

export function createAuthCheckingView(): ViewInstance {
  document.title = '로그인 확인 · 교실 재판소';
  const element = h(
    'div',
    { class: 'view auth-view' },
    h(
      'section',
      { class: 'auth-card auth-card--center', 'aria-busy': 'true' },
      h('span', { class: 'auth-spinner', 'aria-hidden': 'true' }),
      h('p', { class: 'eyebrow', text: '교사 로그인' }),
      h('h1', { class: 'auth-card__title', tabindex: '-1', text: '로그인 상태를 확인하고 있어요.' }),
      h('p', { class: 'auth-card__desc', text: '잠시만 기다려 주세요.' }),
    ),
  );
  return { element };
}

export function createSignInView(options: {
  adminMode: boolean;
  busy: boolean;
  error: string | null;
  onSignIn: () => void;
}): ViewInstance {
  const { adminMode, busy, error, onSignIn } = options;
  document.title = `${adminMode ? '관리자 로그인' : '교사 로그인'} · 교실 재판소`;
  const buttonLabel = adminMode ? 'Google 관리자 계정으로 로그인' : 'Google 계정으로 로그인';
  const element = h(
    'div',
    { class: 'view auth-view' },
    h(
      'section',
      { class: 'auth-card', 'aria-labelledby': 'auth-title' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        adminMode ? '관리자 로그인' : '교사 로그인',
      ),
      h('h1', {
        id: 'auth-title',
        class: 'auth-card__title',
        tabindex: '-1',
        text: adminMode ? '관리자 Google 계정으로 로그인해 주세요.' : '교사 Google 계정으로 로그인해 주세요.',
      }),
      h('p', {
        class: 'auth-card__desc',
        text: adminMode
          ? '관리자로 등록된 Google 계정만 관리자 페이지를 열 수 있어요.'
          : '관리자가 등록한 교사 Google 계정만 교실 재판소를 사용할 수 있어요. 등록되지 않은 계정은 로그인 후 관리자에게 사용 권한을 요청할 수 있어요.',
      }),
      error ? h('p', { class: 'auth-alert', role: 'alert', text: error }) : null,
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary btn--lg auth-google-btn',
          disabled: busy,
          'aria-busy': String(busy),
          onClick: onSignIn,
        },
        googleMark(),
        busy ? 'Google 로그인 창을 여는 중…' : buttonLabel,
      ),
      h('p', {
        class: 'auth-card__note',
        text: '학생은 Google 로그인 없이 선생님이 알려준 QR 코드나 참여 링크로 바로 참여해요.',
      }),
    ),
  );
  return { element };
}

export function createAuthErrorView(options: {
  message: string;
  onRetry: () => void;
  onSignOut: () => void;
}): ViewInstance {
  document.title = '권한 확인 오류 · 교실 재판소';
  const element = h(
    'div',
    { class: 'view auth-view' },
    h(
      'section',
      { class: 'auth-card', 'aria-labelledby': 'auth-title' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        '권한 확인',
      ),
      h('h1', { id: 'auth-title', class: 'auth-card__title', tabindex: '-1', text: '사용 권한을 확인하지 못했어요.' }),
      h('p', { class: 'auth-alert', role: 'alert', text: options.message }),
      h(
        'div',
        { class: 'auth-actions' },
        h('button', { type: 'button', class: 'btn btn--primary btn--lg', onClick: options.onRetry }, '다시 확인'),
        h('button', { type: 'button', class: 'btn btn--outline btn--lg', onClick: options.onSignOut }, '로그아웃'),
      ),
    ),
  );
  return { element };
}

export function createAccessPendingView(options: {
  user: TeacherUser;
  requestState: AccessRequestUiState;
  onRequest: () => void;
  onCheckAgain: () => void;
  onSignOut: () => void;
}): ViewInstance {
  const { user, requestState, onRequest, onCheckAgain, onSignOut } = options;
  document.title = '사용 권한 요청 · 교실 재판소';
  const sending = requestState.kind === 'sending';
  const sent = requestState.kind === 'sent';
  const requestLabel =
    requestState.kind === 'sending'
      ? '요청 보내는 중…'
      : sent
        ? '요청 다시 보내기'
        : requestState.kind === 'error'
          ? '요청 다시 시도'
          : '관리자에게 사용 권한 요청';

  const element = h(
    'div',
    { class: 'view auth-view' },
    h(
      'section',
      { class: 'auth-card auth-card--pending', 'aria-labelledby': 'auth-title' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        '교사 사용 권한',
      ),
      h('h1', { id: 'auth-title', class: 'auth-card__title', tabindex: '-1', text: '아직 사용 승인 전이에요.' }),
      h(
        'p',
        { class: 'auth-account' },
        h('span', { class: 'auth-account__label', text: '로그인한 Google 계정' }),
        h('strong', { class: 'auth-account__email', text: user.email }),
      ),
      h('p', {
        class: 'auth-card__desc',
        text: '관리자가 이 Google 계정을 교사로 등록해야 교실 재판소를 사용할 수 있어요. 관리자에게 사용 권한을 요청해 보세요.',
      }),
      sent
        ? h(
            'div',
            { class: 'auth-notice', role: 'status' },
            h('strong', { text: '사용 권한 요청을 접수했어요.' }),
            h('p', {
              text: '관리자(ketarou85@gmail.com)에게 보내는 Gmail 작성 창을 새 탭으로 열었어요. 메일 앱을 쓴다면 아래 “메일 앱 열기”를 눌러 주세요. 작성 창에서 요청 메일을 보내 주세요.',
            }),
            h(
              'p',
              { class: 'auth-notice__quote', text: '메일 내용: 교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.' },
            ),
            h(
              'div',
              { class: 'auth-notice__links' },
              h(
                'a',
                {
                  class: 'btn btn--primary btn--small',
                  href: requestState.gmail,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
                'Gmail로 열기',
              ),
              h('a', { class: 'btn btn--outline btn--small', href: requestState.mailto }, '메일 앱 열기'),
            ),
          )
        : null,
      requestState.kind === 'error'
        ? h('p', { class: 'auth-alert', role: 'alert', text: requestState.message })
        : null,
      h(
        'div',
        { class: 'auth-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn--primary btn--lg',
            disabled: sending,
            'aria-busy': String(sending),
            onClick: onRequest,
          },
          requestLabel,
        ),
        h('button', { type: 'button', class: 'btn btn--outline btn--lg', onClick: onCheckAgain }, '승인 확인'),
        h('button', { type: 'button', class: 'btn btn--ghost btn--lg', onClick: onSignOut }, '로그아웃'),
      ),
      h('p', {
        class: 'auth-card__note',
        text: '관리자가 승인하면 교실 재판소를 바로 사용할 수 있어요. 승인 전에는 홈·사건 카드·QR 방 만들기를 사용할 수 없어요.',
      }),
    ),
  );
  return { element };
}

export function createAdminOnlyView(options: {
  user: TeacherUser;
  onSignOut: () => void;
}): ViewInstance {
  document.title = '관리자 전용 · 교실 재판소';
  const element = h(
    'div',
    { class: 'view auth-view' },
    h(
      'section',
      { class: 'auth-card', 'aria-labelledby': 'auth-title' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        '관리자 페이지',
      ),
      h('h1', { id: 'auth-title', class: 'auth-card__title', tabindex: '-1', text: '관리자만 사용할 수 있어요.' }),
      h(
        'p',
        { class: 'auth-account' },
        h('span', { class: 'auth-account__label', text: '로그인한 Google 계정' }),
        h('strong', { class: 'auth-account__email', text: options.user.email }),
      ),
      h('p', {
        class: 'auth-card__desc',
        text: '관리자 계정으로 로그인해야 교사 권한을 관리할 수 있어요.',
      }),
      h(
        'div',
        { class: 'auth-actions' },
        h('a', { class: 'btn btn--primary btn--lg', href: '#/home' }, '교실 재판소로 가기'),
        h('button', { type: 'button', class: 'btn btn--outline btn--lg', onClick: options.onSignOut }, '로그아웃'),
      ),
    ),
  );
  return { element };
}

export function createAdminUnavailableView(): ViewInstance {
  document.title = '관리자 페이지 사용 불가 · 교실 재판소';
  const element = h(
    'div',
    { class: 'view auth-view' },
    h(
      'section',
      { class: 'auth-card', 'aria-labelledby': 'auth-title' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        '관리자 페이지',
      ),
      h('h1', { id: 'auth-title', class: 'auth-card__title', tabindex: '-1', text: '이 빌드에서는 관리자 페이지를 사용할 수 없어요.' }),
      h('p', {
        class: 'auth-card__desc',
        text: '교사 Google 로그인과 Firebase가 설정된 운영 빌드에서만 관리자 페이지를 열 수 있어요.',
      }),
      h(
        'div',
        { class: 'auth-actions' },
        h('a', { class: 'btn btn--primary btn--lg', href: '#/home' }, '홈으로 가기'),
      ),
    ),
  );
  return { element };
}

export { googleMark };
