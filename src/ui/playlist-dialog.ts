import { announce } from '../app/dialogs';
import { h } from '../app/dom';
import { store } from '../app/store';
import { CASES, CATEGORY_LABELS, getCase, getCaseNumber } from '../data/catalog';
import { PLAYLIST_MAX } from '../app/storage';
import { iconEl } from './icons';

export function openPlaylistEditor(): void {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let ids = store.getPlaylist().filter((id) => Boolean(getCase(id)));

  const dialog = h('dialog', {
    class: 'dialog dialog--playlist',
    'aria-labelledby': 'playlist-dialog-title',
  });
  const body = h('div', { class: 'dialog__body', tabindex: '0', role: 'region', 'aria-labelledby': 'playlist-dialog-title' });
  const footCount = h('p', { class: 'dialog__privacy' });

  const dialogRoot = document.getElementById('dialog-root');
  if (!dialogRoot) return;

  function save(): void {
    store.setPlaylist(ids);
    ids = store.getPlaylist();
  }

  function focusKey(key: string): void {
    window.requestAnimationFrame(() => {
      body.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)?.focus({ preventScroll: true });
    });
  }

  function move(index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    const copy = [...ids];
    const [item] = copy.splice(index, 1);
    if (item) copy.splice(target, 0, item);
    ids = copy;
    save();
    render(`move-${item}-${delta < 0 ? 'up' : 'down'}`);
  }

  function remove(index: number): void {
    const [removed] = ids.splice(index, 1);
    save();
    render(removed ? `add-${removed}` : undefined);
    announce('수업 순서에서 사건을 뺐어요.');
  }

  function add(id: string): void {
    if (ids.includes(id) || ids.length >= PLAYLIST_MAX) return;
    ids.push(id);
    save();
    render(`remove-${id}`);
    announce('수업 순서에 사건을 담았어요.');
  }

  function render(focus?: string): void {
    const currentList = h('ol', { class: 'playlist-current' });
    if (ids.length === 0) {
      currentList.append(h('li', { class: 'playlist-empty', text: '아직 담은 사건이 없어요. 오른쪽에서 사건을 골라 순서를 만들어 보세요.' }));
    } else {
      ids.forEach((id, index) => {
        const item = getCase(id);
        if (!item) return;
        currentList.append(
          h(
            'li',
            { class: 'playlist-current__item' },
            h('span', { class: 'playlist-current__no', 'aria-hidden': 'true', text: String(index + 1).padStart(2, '0') }),
            h(
              'div',
              { class: 'playlist-current__text' },
              h('strong', { text: item.title }),
              h('span', { text: `${CATEGORY_LABELS[item.category]} · 사건 ${getCaseNumber(item.id)}` }),
            ),
            h(
              'div',
              { class: 'playlist-current__controls' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'icon-btn icon-btn--bordered',
                  'aria-label': `${item.title} 위로 이동`,
                  'data-focus-key': `move-${id}-up`,
                  disabled: index === 0,
                  onClick: () => move(index, -1),
                },
                iconEl('chevronDown', 20, 'rotate-180'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'icon-btn icon-btn--bordered',
                  'aria-label': `${item.title} 아래로 이동`,
                  'data-focus-key': `move-${id}-down`,
                  disabled: index === ids.length - 1,
                  onClick: () => move(index, 1),
                },
                iconEl('chevronDown', 20),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn--ghost btn--small',
                  'data-focus-key': `remove-${id}`,
                  onClick: () => remove(index),
                },
                '빼기',
              ),
            ),
          ),
        );
      });
    }

    const library = h('ul', { class: 'playlist-library' });
    CASES.forEach((item) => {
      const included = ids.includes(item.id);
      library.append(
        h(
          'li',
          { class: `playlist-library__item${included ? ' is-included' : ''}` },
          h(
            'div',
            { class: 'playlist-library__text' },
            h('strong', { text: item.title }),
            h('span', { text: `${CATEGORY_LABELS[item.category]} · 사건 ${getCaseNumber(item.id)}` }),
          ),
          h(
            'button',
            {
              type: 'button',
              class: included ? 'btn btn--ghost btn--small' : 'btn btn--outline btn--small',
              'data-focus-key': included ? `remove-${item.id}` : `add-${item.id}`,
              disabled: included || ids.length >= PLAYLIST_MAX,
              'aria-label': included ? `${item.title} 담김` : `${item.title} 수업 순서에 담기`,
              onClick: () => (included ? remove(ids.indexOf(item.id)) : add(item.id)),
            },
            included ? '담김' : '담기',
          ),
        ),
      );
    });

    const maxNote = ids.length >= PLAYLIST_MAX ? ' · 최대 12개를 채웠어요.' : '';
    footCount.textContent = `${ids.length} / ${PLAYLIST_MAX}개${maxNote} 순서는 이 기기에만 저장됩니다.`;

    body.replaceChildren(
      h(
        'div',
        { class: 'playlist-editor' },
        h(
          'section',
          { class: 'playlist-editor__col', 'aria-labelledby': 'playlist-current-title' },
          h('h3', { id: 'playlist-current-title', class: 'playlist-editor__title', text: '이번 수업 순서' }),
          currentList,
        ),
        h(
          'section',
          { class: 'playlist-editor__col', 'aria-labelledby': 'playlist-library-title' },
          h('h3', { id: 'playlist-library-title', class: 'playlist-editor__title', text: '사건 담기' }),
          library,
        ),
      ),
    );

    if (focus) focusKey(focus);
  }

  dialog.append(
    h(
      'header',
      { class: 'dialog__head' },
      h(
        'div',
        null,
        h('p', { class: 'eyebrow', text: '이 기기에만 저장' }),
        h('h2', { id: 'playlist-dialog-title', class: 'dialog__title', text: '내 수업 순서' }),
      ),
      h(
        'button',
        { type: 'button', class: 'icon-btn dialog__close', 'aria-label': '닫기', onClick: () => dialog.close() },
        iconEl('close', 22),
      ),
    ),
    body,
    h(
      'footer',
      { class: 'dialog__foot' },
      footCount,
      h('button', { type: 'button', class: 'btn btn--primary', onClick: () => dialog.close() }, '순서 저장하고 닫기'),
    ),
  );

  dialog.addEventListener(
    'click',
    (event) => {
      if (event.target === dialog) dialog.close();
    },
  );
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    },
    { once: true },
  );

  dialogRoot.append(dialog);
  render();
  dialog.showModal();
}
