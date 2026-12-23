import rawCases from './cases.json';
import { validateCasePack } from '../domain/cases';
import type { AgeBand, CaseCategory, CourtCase } from '../domain/types';

export const CATEGORY_ORDER: readonly CaseCategory[] = [
  'classroom',
  'relationship',
  'consumer',
  'digital',
  'environment',
];

export const CATEGORY_LABELS: Record<CaseCategory, string> = {
  classroom: '학급생활',
  relationship: '우정·관계',
  consumer: '소비·경제',
  digital: '디지털·AI',
  environment: '환경·공공',
};

export const AGE_LABELS: Record<AgeBand, string> = {
  'elementary-upper': '초등 고학년',
  middle: '중등',
  high: '고등',
  all: '전 학년',
};

export const CASES: CourtCase[] = validateCasePack(rawCases);

const CASE_MAP: ReadonlyMap<string, CourtCase> = new Map(
  CASES.map((courtCase) => [courtCase.id, courtCase]),
);

export function getCase(id: string): CourtCase | undefined {
  return CASE_MAP.get(id);
}

export function getCaseOrThrow(id: string): CourtCase {
  const found = CASE_MAP.get(id);
  if (!found) {
    throw new RangeError(`사건을 찾을 수 없습니다: ${id}`);
  }
  return found;
}

export function getCaseNumber(id: string): string {
  return id.replace(/^c/i, '');
}

export const CASE_COUNT = CASES.length;
