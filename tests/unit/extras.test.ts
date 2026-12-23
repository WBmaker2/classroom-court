import { describe, expect, it } from 'vitest';
import { CASES, getCase } from '../../src/data/catalog';
import { CASE_META, getCaseMeta, SUBJECT_LABELS } from '../../src/data/curriculum';
import { LESSON_SERIES, getSeries } from '../../src/data/series';
import { REFLECTION_PROMPTS, TALK_FRAMES } from '../../src/data/talkFrames';
import { FLOW_PRESETS, formatStepTime, getFlowPreset } from '../../src/domain/flow';

describe('36개 카드 메타데이터', () => {
  it('모든 카드에 교과·주제·수업 목표가 있고 검토 전 상태다', () => {
    for (const item of CASES) {
      const meta = getCaseMeta(item.id);
      expect(meta, item.id).toBeTruthy();
      expect(meta!.subjects.length).toBeGreaterThan(0);
      expect(meta!.topics.length).toBeGreaterThan(0);
      expect(meta!.lessonGoal.length).toBeGreaterThanOrEqual(10);
      expect(meta!.lessonGoal.length).toBeLessThanOrEqual(90);
      expect(meta!.reviewStatus).toBe('pending');
      for (const subject of meta!.subjects) {
        expect(SUBJECT_LABELS[subject]).toBeTruthy();
      }
    }
    expect(Object.keys(CASE_META)).toHaveLength(36);
  });
});

describe('주제별 수업 코스', () => {
  it('6개 코스가 각각 4개의 실제 카드로 이뤄진다', () => {
    expect(LESSON_SERIES).toHaveLength(6);
    for (const series of LESSON_SERIES) {
      expect(series.caseIds).toHaveLength(4);
      expect(new Set(series.caseIds).size).toBe(4);
      for (const id of series.caseIds) expect(getCase(id), id).toBeTruthy();
      expect(series.description.length).toBeGreaterThan(10);
    }
    expect(getSeries('digital-etiquette')?.title).toBe('디지털 예절 4종');
    expect(getSeries('missing')).toBeUndefined();
  });
});

describe('토론 말틀과 성찰 질문', () => {
  it('4묶음 말틀과 3개 성찰 질문이 있다', () => {
    expect(TALK_FRAMES.map((group) => group.id)).toEqual(['opinion', 'reason', 'listen', 'change']);
    for (const group of TALK_FRAMES) {
      expect(group.frames).toHaveLength(3);
      for (const frame of group.frames) expect(frame.length).toBeGreaterThan(5);
    }
    expect(REFLECTION_PROMPTS).toHaveLength(3);
    for (const prompt of REFLECTION_PROMPTS) expect(prompt.endsWith('?')).toBe(true);
  });
});

describe('토론 진행 템플릿', () => {
  it('기본·모둠 배심·찬반 입론 프리셋이 있다', () => {
    expect(FLOW_PRESETS.map((preset) => preset.id)).toEqual(['basic', 'jury', 'debate']);
    for (const preset of FLOW_PRESETS) {
      expect(preset.steps.length).toBeGreaterThanOrEqual(3);
      for (const step of preset.steps) {
        expect(step.seconds).toBeGreaterThanOrEqual(30);
        expect(step.label.length).toBeGreaterThan(0);
        expect(step.tip.length).toBeGreaterThan(5);
      }
      const ids = preset.steps.map((step) => step.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(getFlowPreset('debate').steps).toHaveLength(5);
    expect(getFlowPreset('jury').steps[0]!.label).toBe('배심 논거 고르기');
    expect(() => getFlowPreset('unknown' as never)).toThrow(RangeError);
  });

  it('단계 시간 표시는 분:초 형식이다', () => {
    expect(formatStepTime(60)).toBe('1:00');
    expect(formatStepTime(30)).toBe('0:30');
    expect(formatStepTime(0)).toBe('0:00');
    expect(formatStepTime(-5)).toBe('0:00');
  });
});
