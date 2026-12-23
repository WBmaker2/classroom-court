import { h } from '../app/dom';
import { getCaseMeta, SUBJECT_LABELS } from '../data/curriculum';
import { REFLECTION_PROMPTS, TALK_FRAMES } from '../data/talkFrames';

export function buildTalkFramesSection(): HTMLElement {
  const grid = h('div', { class: 'talk-frames__grid' });
  TALK_FRAMES.forEach((group) => {
    const list = h('ul', { class: 'talk-frames__list' });
    group.frames.forEach((frame) => list.append(h('li', { text: frame })));
    grid.append(
      h(
        'section',
        { class: 'talk-frames__group' },
        h('h3', { class: 'talk-frames__group-title', text: group.title }),
        h('p', { class: 'talk-frames__hint', text: group.hint }),
        list,
      ),
    );
  });

  return h(
    'details',
    { class: 'talk-frames' },
    h('summary', { class: 'talk-frames__summary' }, '토론 말틀 보기', h('span', { class: 'talk-frames__note', text: '의견 · 근거 · 반대 · 변화' })),
    grid,
  );
}

export function buildReflectionSection(): HTMLElement {
  const list = h('ol', { class: 'reflection-list' });
  REFLECTION_PROMPTS.forEach((prompt) => list.append(h('li', { text: prompt })));
  return h(
    'section',
    { class: 'result-section reflection', 'aria-labelledby': 'reflection-title' },
    h(
      'header',
      { class: 'section-head' },
      h('div', null, h('h2', { id: 'reflection-title', class: 'section-title', text: '생각 정리' })),
      h('p', { class: 'section-kicker', text: '점수나 정답은 없어요. 활동지에 적어도 좋아요.' }),
    ),
    list,
  );
}

export function buildCurriculumRow(caseId: string): HTMLElement | null {
  const meta = getCaseMeta(caseId);
  if (!meta) return null;
  const row = h('div', { class: 'curriculum-row', 'aria-label': '교과와 주제' });
  meta.subjects.forEach((subject) => {
    row.append(h('span', { class: 'subject-chip', text: SUBJECT_LABELS[subject] }));
  });
  meta.topics.forEach((topic) => row.append(h('span', { class: 'topic-chip', text: `#${topic}` })));
  return row;
}

export function buildLessonMetaDetails(caseId: string): HTMLElement | null {
  const meta = getCaseMeta(caseId);
  if (!meta) return null;
  return h(
    'details',
    { class: 'lesson-meta' },
    h('summary', { class: 'lesson-meta__summary' }, '수업 메타'),
    h('div', { class: 'lesson-meta__body' }, buildCurriculumRow(caseId)),
    h('p', { class: 'lesson-meta__goal' }, h('strong', { text: '수업 목표 ' }), meta.lessonGoal),
    h('p', {
      class: 'lesson-meta__status',
      text: `카드 검토 상태: ${meta.reviewStatus === 'reviewed' ? '교사 검토 완료' : '교사 검토 전'}`,
    }),
  );
}
