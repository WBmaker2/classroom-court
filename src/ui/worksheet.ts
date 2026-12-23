import { h } from '../app/dom';
import { AGE_LABELS, CATEGORY_LABELS } from '../data/catalog';
import { getCaseMeta, SUBJECT_LABELS } from '../data/curriculum';
import { REFLECTION_PROMPTS, TALK_FRAMES } from '../data/talkFrames';
import type { Choice, CourtCase } from '../domain/types';

export type WorksheetOptions = {
  caseData: CourtCase;
  firstChoice?: Choice | null;
  secondChoice?: Choice | null;
};

function checkboxes(caseData: CourtCase, selected?: Choice | null): HTMLElement {
  const items: { choice: Choice; label: string }[] = [
    { choice: 'a', label: `A · ${caseData.options[0].label}` },
    { choice: 'b', label: `B · ${caseData.options[1].label}` },
    { choice: 'abstain', label: '판단 보류 · 더 생각해 볼래요' },
  ];
  return h(
    'div',
    { class: 'worksheet-checks' },
    ...items.map((item) =>
      h(
        'span',
        { class: 'worksheet-check' },
        h('span', { class: 'worksheet-box', 'aria-hidden': 'true', text: selected === item.choice ? '✓' : '' }),
        h('span', { text: item.label }),
      ),
    ),
  );
}

function lines(count: number): HTMLElement {
  return h(
    'div',
    { class: 'worksheet-lines', 'aria-hidden': 'true' },
    ...Array.from({ length: count }, () => h('span', { class: 'worksheet-line' })),
  );
}

function buildWorksheet(options: WorksheetOptions): HTMLElement {
  const { caseData } = options;
  const meta = getCaseMeta(caseData.id);
  const argsA = h('ul', { class: 'worksheet-args' });
  caseData.arguments.a.forEach((arg) => argsA.append(h('li', { text: arg.title })));
  const argsB = h('ul', { class: 'worksheet-args' });
  caseData.arguments.b.forEach((arg) => argsB.append(h('li', { text: arg.title })));
  const frames = [TALK_FRAMES[0]!.frames[0]!, TALK_FRAMES[1]!.frames[0]!, TALK_FRAMES[2]!.frames[1]!];

  return h(
    'div',
    { id: 'print-root', class: 'worksheet' },
    h(
      'header',
      { class: 'worksheet__head' },
      h('p', { class: 'worksheet__brand', text: '교실 재판소 · 생각을 펼치는 토론 활동지' }),
      h('p', { class: 'worksheet__fields', text: '학년      반      번호      이름:' }),
    ),
    h(
      'section',
      { class: 'worksheet__case' },
      h(
        'p',
        { class: 'worksheet__meta' },
        `${CATEGORY_LABELS[caseData.category]} · ${AGE_LABELS[caseData.ageBand]}${meta ? ` · ${meta.subjects.map((subject) => SUBJECT_LABELS[subject]).join('·')}` : ''}`,
      ),
      h('h1', { class: 'worksheet__title', text: caseData.title }),
      h('p', { class: 'worksheet__situation', text: caseData.situation }),
      h('p', { class: 'worksheet__question', text: caseData.question }),
      meta ? h('p', { class: 'worksheet__goal', text: `수업 목표: ${meta.lessonGoal}` }) : null,
    ),
    h(
      'section',
      { class: 'worksheet__block' },
      h('h2', { text: '1. 양쪽 논거를 읽고, 가장 설득력 있다고 생각한 논거에 표시해요.' }),
      h(
        'div',
        { class: 'worksheet__args-grid' },
        h('div', null, h('h3', { text: `A · ${caseData.options[0].label} 측` }), argsA),
        h('div', null, h('h3', { text: `B · ${caseData.options[1].label} 측` }), argsB),
      ),
    ),
    h(
      'section',
      { class: 'worksheet__block' },
      h('h2', { text: '2. 읽기 전 내 판정과 이유' }),
      checkboxes(caseData, options.firstChoice),
      lines(2),
    ),
    h(
      'section',
      { class: 'worksheet__block' },
      h('h2', { text: '3. 토론 후 내 판정과 달라진 점' }),
      checkboxes(caseData, options.secondChoice),
      lines(2),
    ),
    h(
      'section',
      { class: 'worksheet__block' },
      h('h2', { text: '4. 생각 정리' }),
      h(
        'ol',
        { class: 'worksheet__reflection' },
        ...REFLECTION_PROMPTS.map((prompt) => h('li', { text: prompt })),
      ),
      lines(2),
    ),
    h(
      'footer',
      { class: 'worksheet__foot' },
      h('p', { text: `말틀: ${frames.join(' / ')}` }),
      h('p', { class: 'worksheet__note', text: '이 활동지는 점수나 정답을 매기지 않습니다. 달라지지 않아도 괜찮아요.' }),
    ),
  );
}

export function printWorksheet(options: WorksheetOptions): void {
  document.getElementById('print-root')?.remove();
  const root = buildWorksheet(options);
  document.body.append(root);
  const cleanup = (): void => {
    window.removeEventListener('afterprint', cleanup);
    document.getElementById('print-root')?.remove();
  };
  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => {
    try {
      window.print();
    } catch {
      cleanup();
    }
    window.setTimeout(cleanup, 1500);
  }, 60);
}
