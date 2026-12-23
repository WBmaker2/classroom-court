import { h } from '../app/dom';
import { RESULT_HIDE_COPY, TAG_COPY } from '../domain/copy';
import { tally } from '../domain/tally';
import type { Choice, Counts, CourtCase, TallyResult, VoteMode } from '../domain/types';

export type DistributionView = {
  element: HTMLElement;
  tally: TallyResult;
  summary: string;
};

export function modeLabel(mode: VoteMode): string {
  switch (mode) {
    case 'hands':
      return '손들기';
    case 'relay':
      return '릴레이';
    case 'solo':
      return '혼자';
    case 'qr':
      return 'QR 실시간';
  }
}

export function choiceText(caseData: CourtCase, choice: Choice): string {
  if (choice === 'a') return `A · ${caseData.options[0].label}`;
  if (choice === 'b') return `B · ${caseData.options[1].label}`;
  return '보류 · 더 생각해 볼래요';
}

export function sideKey(choice: Choice): string {
  return choice === 'a' ? 'A' : choice === 'b' ? 'B' : '보류';
}

export function resultLabel(caseData: CourtCase, key: Choice): string {
  if (key === 'a') return `A ${caseData.options[0].label}`;
  if (key === 'b') return `B ${caseData.options[1].label}`;
  return '보류';
}

function rowName(caseData: CourtCase, key: Choice): string {
  if (key === 'a') return caseData.options[0].label;
  if (key === 'b') return caseData.options[1].label;
  return '판단 보류';
}

export function buildResultSummary(caseData: CourtCase, counts: Counts, result: TallyResult = tally(counts)): string {
  if (result.total === 0) return TAG_COPY.empty;
  const labelA = resultLabel(caseData, 'a');
  const labelB = resultLabel(caseData, 'b');
  let parts: string;
  if (result.percents) {
    parts = `${labelA} ${result.percents.a}퍼센트 ${counts.a}명, ${labelB} ${result.percents.b}퍼센트 ${counts.b}명, 보류 ${result.percents.abstain}퍼센트 ${counts.abstain}명`;
  } else {
    parts = `${labelA} ${counts.a}명, ${labelB} ${counts.b}명, 보류 ${counts.abstain}명`;
  }
  return `참여 ${result.total}명. ${parts}. ${TAG_COPY[result.tag]}`;
}

export function buildDistributionSection(caseData: CourtCase, counts: Counts): DistributionView {
  const result = tally(counts);
  const titleId = `dist-title-${caseData.id}`;
  const summary = buildResultSummary(caseData, counts, result);

  const rows = h('div', {
    class: `distribution-rows${result.percents ? '' : ' distribution-rows--counts-only'}`,
  });

  if (result.total === 0) {
    rows.append(h('p', { class: 'empty-state', text: TAG_COPY.empty }));
  } else {
    const keys: Choice[] = ['a', 'b', 'abstain'];
    keys.forEach((key) => {
      const name = rowName(caseData, key);
      const count = counts[key];
      const percent = result.percents?.[key];

      if (percent !== undefined) {
        rows.append(
          h(
            'div',
            { class: `dist-row dist-row--${key}` },
            h(
              'div',
              { class: 'dist-label' },
              h('span', { class: `side-key side-key--${key}`, 'aria-hidden': 'true', text: sideKey(key) }),
              h('span', { class: 'dist-name', text: name }),
            ),
            h(
              'div',
              { class: 'dist-bar' },
              h('progress', {
                class: `bar bar--${key}`,
                max: '100',
                value: String(percent),
                'aria-hidden': 'true',
              }),
            ),
            h(
              'div',
              { class: 'dist-value' },
              h('strong', { class: 'dist-percent', text: `${percent}%` }),
              h('span', { class: 'dist-count', text: `${count}명` }),
            ),
          ),
        );
      } else {
        rows.append(
          h(
            'div',
            { class: `dist-row dist-row--${key}` },
            h(
              'div',
              { class: 'dist-label' },
              h('span', { class: `side-key side-key--${key}`, 'aria-hidden': 'true', text: sideKey(key) }),
              h('span', { class: 'dist-name', text: name }),
            ),
            h('div', { class: 'dist-value dist-value--count-only' }, h('strong', { text: `${count}명` })),
          ),
        );
      }
    });
  }

  const element = h(
    'section',
    { class: 'result-section distribution', 'aria-labelledby': titleId },
    h(
      'header',
      { class: 'section-head' },
      h('div', null, h('h2', { id: titleId, class: 'section-title', text: '결과' })),
      h('p', { class: 'result-participation' }, '참여 ', h('strong', { text: String(result.total) }), '명'),
    ),
    rows,
    result.total > 0 && !result.percents
      ? h('p', {
          class: 'distribution-note',
          text: '참여한 사람이 3명 미만이라 개수만 보여요. 퍼센트는 3명 이상일 때 계산합니다.',
        })
      : null,
  );

  return { element, tally: result, summary };
}

export function buildTagMessage(result: TallyResult): HTMLElement {
  return h(
    'div',
    { class: `tag-box tag-box--${result.tag}` },
    h('span', { class: 'tag-box__rule', 'aria-hidden': 'true' }),
    h('p', { class: 'tag-box__text', text: TAG_COPY[result.tag] }),
  );
}

export function buildHiddenPlaceholder(): HTMLElement {
  return h(
    'div',
    { class: 'result-hidden-box' },
    h('span', { class: 'result-hidden-box__mark', 'aria-hidden': 'true' }),
    h('p', { text: RESULT_HIDE_COPY.hidden }),
  );
}

export function buildPromptsSection(caseData: CourtCase, emphasizeFirst: boolean): HTMLElement {
  const titleId = `prompts-title-${caseData.id}`;
  const list = h('ol', { class: 'prompt-list' });

  caseData.discussionPrompts.forEach((prompt, index) => {
    const emphasize = emphasizeFirst && index === 0;
    list.append(
      h(
        'li',
        { class: `prompt-item${emphasize ? ' prompt-item--first' : ''}` },
        h('span', { class: 'prompt-no', 'aria-hidden': 'true', text: String(index + 1).padStart(2, '0') }),
        h(
          'div',
          { class: 'prompt-body' },
          h('p', { class: 'prompt-text', text: prompt }),
          emphasize
            ? h('span', { class: 'prompt-badge' }, h('span', { class: 'prompt-badge__dot', 'aria-hidden': 'true' }), RESULT_HIDE_COPY.firstPromptBadge)
            : null,
        ),
      ),
    );
  });

  return h(
    'section',
    { class: 'result-section prompts', 'aria-labelledby': titleId },
    h(
      'header',
      { class: 'section-head' },
      h('div', null, h('h2', { id: titleId, class: 'section-title', text: '토론 질문' })),
      h('p', { class: 'section-kicker', text: '두 질문 중 하나부터 시작해 보세요.' }),
    ),
    list,
  );
}

export function buildSoloChoiceSection(caseData: CourtCase, choice: Choice): HTMLElement {
  const titleId = `solo-choice-title-${caseData.id}`;
  const choiceLabel = caseData.options[choice === 'a' ? 0 : 1]?.label ?? '';
  return h(
    'section',
    { class: 'result-section solo-choice', 'aria-labelledby': titleId },
    h('p', { class: 'eyebrow', text: '나의 판정' }),
    h(
      'div',
      { class: `own-choice own-choice--${choice}` },
      h('span', { class: `side-key side-key--${choice}`, 'aria-hidden': 'true', text: sideKey(choice) }),
      h(
        'div',
        null,
        h('h2', { id: titleId, class: 'own-choice__title', text: choice === 'abstain' ? '판단 보류' : choiceLabel }),
        h('p', {
          class: 'own-choice__desc',
          text:
            choice === 'abstain'
              ? '아직 결정하지 못했거나 더 알아보고 싶은 마음이에요.'
              : '한 사람의 선택이에요. 양쪽 논거를 읽고 반대 입장에서도 생각해 보세요.',
        }),
      ),
    ),
  );
}
