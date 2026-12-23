import { h } from '../app/dom';
import { iconEl } from './icons';
import type { ViewInstance } from './types';

export function createNotFoundView(): ViewInstance {
  document.title = '사건을 찾을 수 없어요 · 교실 재판소';
  const element = h(
    'div',
    { class: 'view message-view' },
    h('p', { class: 'eyebrow', text: '404' }),
    h('h1', { class: 'message-view__title', tabindex: '-1', text: '사건을 찾을 수 없어요.' }),
    h('p', {
      class: 'message-view__text',
      text: '주소가 바뀌었거나 없는 사건이에요. 홈에서 24개 사건을 다시 골라 주세요.',
    }),
    h(
      'a',
      { class: 'btn btn--primary btn--lg', href: '#/home' },
      '홈으로 가기',
      iconEl('arrowRight', 20),
    ),
  );
  return { element };
}

export function createQrUnavailableView(): ViewInstance {
  document.title = 'QR 투표 사용 불가 · 교실 재판소';
  const element = h(
    'div',
    { class: 'view message-view' },
    h('p', { class: 'eyebrow', text: 'QR 실시간 투표' }),
    h('h1', { class: 'message-view__title', tabindex: '-1', text: '이 버전에서는 QR 투표를 사용할 수 없어요.' }),
    h('p', {
      class: 'message-view__text',
      text: '이 버전은 인터넷 연결 없이 동작하는 기본 모드로 빌드되었어요. 손들기·릴레이·혼자 모드는 그대로 사용할 수 있어요.',
    }),
    h(
      'a',
      { class: 'btn btn--primary btn--lg', href: '#/home' },
      '홈으로 가기',
      iconEl('arrowRight', 20),
    ),
  );
  return { element };
}
