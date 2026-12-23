import { store } from '../app/store';
import { openUpdates } from '../app/dialogs';
import { h } from '../app/dom';
import { caseHash, navigate } from '../app/router';
import {
  AGE_LABELS,
  CASES,
  CASE_COUNT,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  getCaseNumber,
} from '../data/catalog';
import { formatLocalDate, pickDailyCase, pickRandomCase } from '../domain/cases';
import type { CaseCategory, CourtCase } from '../domain/types';
import { iconEl } from './icons';
import type { ViewInstance } from './types';

type Filter = 'all' | CaseCategory;

const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
});

function caseRow(courtCase: CourtCase, seen: boolean): HTMLLIElement {
  const number = getCaseNumber(courtCase.id);
  return h(
    'li',
    { class: 'case-row-item' },
    h(
      'a',
      { class: 'case-row', href: caseHash(courtCase.id) },
      h('span', { class: 'case-row__num', text: number }),
      h('span', { class: 'case-row__cat', text: CATEGORY_LABELS[courtCase.category] }),
      h(
        'span',
        { class: 'case-row__main' },
        h('span', { class: 'case-row__title', text: courtCase.title }),
        h(
          'span',
          { class: 'case-row__opts' },
          h('span', { class: 'mini-choice mini-choice--a' }, `A ${courtCase.options[0].label}`),
          h('span', { class: 'mini-choice mini-choice--b' }, `B ${courtCase.options[1].label}`),
        ),
      ),
      h(
        'span',
        { class: 'case-row__side' },
        seen ? h('span', { class: 'seen-badge', text: '봤음' }) : null,
        iconEl('arrowRight', 20, 'case-row__arrow'),
      ),
    ),
  );
}

export function createHomeView(): ViewInstance {
  document.title = '교실 재판소';
  const todayDate = new Date();
  const todayKey = formatLocalDate(todayDate);
  const today = pickDailyCase(CASES, todayKey);
  let activeFilter: Filter = 'all';
  let seen = new Set(store.getProgress().seenIds);

  const ledgerNumber = h('strong', { class: 'ledger__num', text: String(store.todayCount()) });
  const ledger = h(
    'div',
    { class: 'ledger', 'aria-live': 'polite', 'aria-atomic': 'true' },
    h('span', { class: 'ledger__label', text: '오늘' }),
    ledgerNumber,
    h('span', { class: 'ledger__unit', text: '개 토론함' }),
  );

  const hero = h(
    'section',
    { class: 'hero', 'aria-labelledby': 'home-heading' },
    h(
      'div',
      { class: 'hero__intro' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        `오늘의 사건 · ${dateFormatter.format(todayDate)}`,
      ),
      h(
        'h1',
        { id: 'home-heading', class: 'hero__title' },
        '생각이 갈리는 순간,',
        h('br'),
        h('span', { class: 'hero__accent', text: '30초 판정' }),
        '과 ',
        h('span', { class: 'hero__accent', text: '5분 토론' }),
        '.',
      ),
      h('p', {
        class: 'hero__desc',
        text: '생활 속 딜레마를 읽고 내 판단을 고른 뒤, 학급의 생각 분포와 양쪽 논거를 보며 왜 그렇게 생각했는지 이야기합니다. 정답을 맞히는 곳이 아니라, 이유를 말하는 곳입니다.',
      }),
      ledger,
    ),
    h(
      'article',
      { class: 'today-docket', 'aria-labelledby': 'today-title' },
      h(
        'div',
        { class: 'today-docket__top' },
        h('span', { class: 'label-strong', text: '오늘의 사건' }),
        h('span', { class: 'today-docket__no', text: `CASE ${getCaseNumber(today.id)}` }),
      ),
      h(
        'div',
        { class: 'today-docket__meta' },
        h('span', { class: 'category-pill', text: CATEGORY_LABELS[today.category] }),
        h('span', { class: 'meta-text', text: AGE_LABELS[today.ageBand] }),
      ),
      h('h2', { id: 'today-title', class: 'today-docket__title', text: today.title }),
      h('p', { class: 'today-docket__question', text: `“${today.question}”` }),
      h(
        'div',
        { class: 'today-docket__options' },
        h(
          'span',
          { class: 'option-chip option-chip--a' },
          h('span', { class: 'side-key side-key--a', 'aria-hidden': 'true', text: 'A' }),
          today.options[0].label,
        ),
        h(
          'span',
          { class: 'option-chip option-chip--b' },
          h('span', { class: 'side-key side-key--b', 'aria-hidden': 'true', text: 'B' }),
          today.options[1].label,
        ),
      ),
      h(
        'a',
        { class: 'btn btn--primary btn--lg btn-pulse today-docket__cta', href: caseHash(today.id) },
        '이 사건으로 시작',
        iconEl('arrowRight', 20),
      ),
    ),
  );

  const listCount = h('p', { class: 'index-count', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const caseList = h('ol', { class: 'case-list', 'aria-label': '사건 목록' });
  const filterButtons = new Map<Filter, HTMLButtonElement>();

  function renderList(): void {
    const filtered =
      activeFilter === 'all' ? CASES : CASES.filter((item) => item.category === activeFilter);
    listCount.textContent = `${filtered.length}개 사건`;
    caseList.replaceChildren(...filtered.map((item) => caseRow(item, seen.has(item.id))));
  }

  function setFilter(filter: Filter): void {
    activeFilter = filter;
    for (const [key, button] of filterButtons) {
      button.setAttribute('aria-pressed', String(key === filter));
    }
    renderList();
  }

  const filterRow = h('div', { class: 'filter-row', role: 'group', 'aria-label': '카테고리 필터' });
  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: '전체', count: CASE_COUNT },
    ...CATEGORY_ORDER.map((category) => ({
      key: category as Filter,
      label: CATEGORY_LABELS[category],
      count: CASES.filter((item) => item.category === category).length,
    })),
  ];
  filters.forEach(({ key, label, count }) => {
    const button = h(
      'button',
      {
        type: 'button',
        class: 'filter-btn',
        'aria-pressed': String(key === activeFilter),
        onClick: () => setFilter(key),
      },
      h('span', { text: label }),
      h('span', { class: 'filter-btn__count', text: String(count) }),
    );
    filterButtons.set(key, button);
    filterRow.append(button);
  });

  const randomButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--outline',
      onClick: () => {
        const lastId = store.getProgress().lastCaseId ?? today.id;
        const picked = pickRandomCase(CASES, lastId);
        void navigate(caseHash(picked.id));
      },
    },
    iconEl('shuffle', 18),
    '랜덤 사건',
  );

  const indexSection = h(
    'section',
    { class: 'index-section', 'aria-labelledby': 'index-title' },
    h(
      'header',
      { class: 'section-head index-head' },
      h(
        'div',
        null,
        h('p', { class: 'eyebrow', text: '사건 목록' }),
        h('h2', { id: 'index-title', class: 'section-title section-title--lg', text: `${CASE_COUNT}개 사건` }),
      ),
      h('div', { class: 'index-tools' }, listCount, randomButton),
    ),
    filterRow,
    caseList,
  );

  const updatesButton = h(
    'button',
    { type: 'button', class: 'btn btn--ghost', onClick: () => openUpdates() },
    iconEl('history', 18),
    '업데이트 내역',
  );

  const principlesSection = h(
    'section',
    { class: 'principles-section', 'aria-labelledby': 'principles-title' },
    h(
      'header',
      { class: 'principles-head' },
      h('p', { class: 'eyebrow', text: '이 앱이 지키는 것' }),
      h('h2', {
        id: 'principles-title',
        class: 'section-title section-title--lg',
        text: '정답을 맞히는 곳이 아니라, 이유를 말하는 곳.',
      }),
    ),
    h(
      'div',
      { class: 'principles-grid' },
      h(
        'article',
        { class: 'principle' },
        h('span', { class: 'principle__no', 'aria-hidden': 'true', text: '01' }),
        h('h3', { text: '정답 없는 사건' }),
        h('p', { text: '양쪽 선택지에 모두 그럴듯한 논거가 있습니다. 결과는 우열이 아니라 생각의 분포입니다.' }),
      ),
      h(
        'article',
        { class: 'principle' },
        h('span', { class: 'principle__no', 'aria-hidden': 'true', text: '02' }),
        h('h3', { text: '이름 없는 기록' }),
        h('p', { text: '실명과 자유 입력을 받지 않고, 개인별 선택도 저장하지 않습니다. 남는 것은 학급의 분포뿐입니다.' }),
      ),
      h(
        'article',
        { class: 'principle' },
        h('span', { class: 'principle__no', 'aria-hidden': 'true', text: '03' }),
        h('h3', { text: '준비 없는 시작' }),
        h('p', { text: '로그인 없이 프로젝터에 띄워 손들기로 바로 시작합니다. 기본 토론은 인터넷이 없어도 동작합니다.' }),
      ),
    ),
    h(
      'div',
      { class: 'home-foot' },
      updatesButton,
      h('p', {
        class: 'home-foot__note',
        text: '교실 재판소는 수업 도입과 토론을 돕는 도구입니다. 모든 사건은 가상의 상황입니다.',
      }),
    ),
  );

  const root = h('div', { class: 'view home-view' }, hero, indexSection, principlesSection);

  function onProgressChange(): void {
    seen = new Set(store.getProgress().seenIds);
    ledgerNumber.textContent = String(store.todayCount());
    renderList();
  }
  window.addEventListener('cc:progress-changed', onProgressChange);

  renderList();

  return {
    element: root,
    destroy: () => {
      window.removeEventListener('cc:progress-changed', onProgressChange);
    },
  };
}
