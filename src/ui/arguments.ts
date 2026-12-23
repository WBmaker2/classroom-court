import { h } from '../app/dom';
import type { CourtCase } from '../domain/types';
import { iconEl } from './icons';

export type ArgumentsSection = {
  element: HTMLElement;
  expandAll: () => void;
  collapseAll: () => void;
  destroy: () => void;
};

let argumentSeq = 0;

export function createArgumentsSection(caseData: CourtCase): ArgumentsSection {
  argumentSeq += 1;
  const prefix = `args-${caseData.id}-${argumentSeq}`;
  const titleId = `${prefix}-title`;
  const toggleAllButton = h(
    'button',
    { type: 'button', class: 'text-btn', onClick: () => toggleAll() },
    '모두 펼치기',
  );

  const entries: {
    button: HTMLButtonElement;
    panel: HTMLDivElement;
    article: HTMLElement;
  }[] = [];

  function setOpen(entry: (typeof entries)[number], open: boolean): void {
    entry.button.setAttribute('aria-expanded', String(open));
    entry.panel.hidden = !open;
    entry.article.classList.toggle('is-open', open);
  }

  function syncToggleAll(): void {
    const allOpen = entries.length > 0 && entries.every((entry) => entry.button.getAttribute('aria-expanded') === 'true');
    toggleAllButton.textContent = allOpen ? '모두 접기' : '모두 펼치기';
  }

  function expandAll(): void {
    entries.forEach((entry) => setOpen(entry, true));
    syncToggleAll();
  }

  function collapseAll(): void {
    entries.forEach((entry) => setOpen(entry, false));
    syncToggleAll();
  }

  function toggleAll(): void {
    const allOpen = entries.every((entry) => entry.button.getAttribute('aria-expanded') === 'true');
    if (allOpen) collapseAll();
    else expandAll();
  }

  const grid = h('div', { class: 'arguments-grid' });

  (['a', 'b'] as const).forEach((side) => {
    const sideLabel = caseData.options[side === 'a' ? 0 : 1].label;
    const sideKey = side === 'a' ? 'A' : 'B';
    const list = h('div', { class: 'argument-list' });

    caseData.arguments[side].forEach((argument, index) => {
      const id = `${prefix}-${side}-${index}`;
      const bodyId = `${id}-body`;
      const panel = h('div', { class: 'argument__panel', id: bodyId, hidden: true }, h('p', { text: argument.body }));
      const article = h('article', { class: 'argument' });
      const button = h(
        'button',
        {
          type: 'button',
          class: 'argument__toggle',
          id,
          'aria-expanded': 'false',
          'aria-controls': bodyId,
          onClick: () => {
            const open = button.getAttribute('aria-expanded') !== 'true';
            setOpen(entry, open);
            syncToggleAll();
          },
        },
        h('span', { class: 'argument__index', 'aria-hidden': 'true', text: String(index + 1).padStart(2, '0') }),
        h('span', { class: 'argument__title', text: argument.title }),
        iconEl('chevronDown', 20, 'argument__chevron'),
      );
      const entry = { button, panel, article };
      article.append(h('h4', { class: 'argument__heading' }, button), panel);
      list.append(article);
      entries.push(entry);
    });

    grid.append(
      h(
        'section',
        { class: `argument-side argument-side--${side}`, 'aria-label': `${sideKey} 측 논거` },
        h(
          'header',
          { class: 'argument-side__head' },
          h('span', { class: `side-key side-key--${side}`, 'aria-hidden': 'true', text: sideKey }),
          h('h3', { class: 'argument-side__title', text: `${sideLabel} 측` }),
        ),
        list,
      ),
    );
  });

  const element = h(
    'section',
    { class: 'result-section arguments', 'aria-labelledby': titleId },
    h(
      'header',
      { class: 'section-head' },
      h('div', null, h('h2', { id: titleId, class: 'section-title', text: '양쪽 논거' })),
      toggleAllButton,
    ),
    grid,
  );

  return {
    element,
    expandAll,
    collapseAll,
    destroy: () => undefined,
  };
}
