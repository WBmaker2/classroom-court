import type {
  AgeBand,
  Argument,
  CaseCategory,
  CaseOption,
  CourtCase,
} from './types';

export class CasePackError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`사건 카드 검증에 실패했습니다.\n${issues.join('\n')}`);
    this.name = 'CasePackError';
    this.issues = issues;
  }
}

const CATEGORIES: readonly CaseCategory[] = [
  'classroom',
  'relationship',
  'consumer',
  'digital',
  'environment',
];
const AGE_BANDS: readonly AgeBand[] = ['elementary-upper', 'middle', 'high', 'all'];

const EXPECTED_IDS = Array.from({ length: 36 }, (_, i) => `c${String(i + 1).padStart(2, '0')}`);
const ID_PATTERN = /^c(0[1-9]|[12][0-9]|3[0-6])$/;

const PII_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: '이메일', pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i },
  { label: 'URL', pattern: /(?:https?:\/\/|www\.)\S+/i },
  { label: '전화번호', pattern: /\b0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}\b/ },
  { label: '학급 번호', pattern: /\d+\s*학년\s*\d+\s*반/ },
  { label: '학생 번호', pattern: /\d+\s*번(?=\s|$|[.,?!])/ },
  {
    label: '구체적 학교명',
    pattern: /[가-힣A-Za-z0-9]{2,}(?:초등학교|중학교|고등학교)/,
  },
];

const HINT_PATTERN = /나쁜|당연|명백|정답|오답|착한|옳은|그른|틀렸|범죄/;
const HARMFUL_PATTERN = /자살|자해|성폭력|성추행|강간|살해|폭행|집단따돌림/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function charLength(text: string): number {
  return Array.from(text).length;
}

function sentenceCount(text: string): number {
  return text.match(/[.!?](?=\s|$)/g)?.length ?? 0;
}

function scanForbidden(text: string, path: string, issues: string[]): void {
  if (PII_PATTERNS.some(({ pattern }) => pattern.test(text))) {
    issues.push(`${path}: 이메일·URL·전화번호·학급/학생 번호·구체적 학교명은 넣을 수 없습니다.`);
  }
  if (HARMFUL_PATTERN.test(text)) {
    issues.push(`${path}: 폭력·자해·성적 내용·차별로 읽힐 수 있는 표현은 넣을 수 없습니다.`);
  }
}

function readText(
  record: Record<string, unknown>,
  key: string,
  path: string,
  range: { min: number; max: number },
  issues: string[],
): string | null {
  const value = record[key];
  if (typeof value !== 'string') {
    issues.push(`${path}.${key}: 문자열이어야 합니다.`);
    return null;
  }
  const trimmed = value.trim();
  const length = charLength(trimmed);
  if (length < range.min || length > range.max) {
    issues.push(`${path}.${key}: ${range.min}~${range.max}자여야 합니다(현재 ${length}자).`);
  }
  scanForbidden(trimmed, `${path}.${key}`, issues);
  return trimmed;
}

function validateCase(item: unknown, index: number, issues: string[]): CourtCase | null {
  const basePath = `cases[${index}]`;
  if (!isRecord(item)) {
    issues.push(`${basePath}: 객체여야 합니다.`);
    return null;
  }

  const id = item.id;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    issues.push(`${basePath}.id: c01~c36 형식이어야 합니다.`);
  }
  const path = typeof id === 'string' && ID_PATTERN.test(id) ? `${basePath} (${id})` : basePath;

  if (typeof item.category !== 'string' || !CATEGORIES.includes(item.category as CaseCategory)) {
    issues.push(`${path}.category: 허용된 카테고리가 아닙니다.`);
  }
  if (typeof item.ageBand !== 'string' || !AGE_BANDS.includes(item.ageBand as AgeBand)) {
    issues.push(`${path}.ageBand: 허용된 연령대가 아닙니다.`);
  }

  const title = readText(item, 'title', path, { min: 1, max: 30 }, issues);
  if (title && HINT_PATTERN.test(title)) {
    issues.push(`${path}.title: 정답을 암시하는 표현이 있습니다.`);
  }

  const situation = readText(item, 'situation', path, { min: 80, max: 220 }, issues);
  if (situation) {
    const count = sentenceCount(situation);
    if (count < 2 || count > 4 || !/[.!?]$/.test(situation)) {
      issues.push(`${path}.situation: 2~4문장이어야 하고 문장 부호로 끝나야 합니다(현재 ${count}문장).`);
    }
  }

  const question = readText(item, 'question', path, { min: 1, max: 80 }, issues);
  if (question) {
    if (!question.endsWith('?')) {
      issues.push(`${path}.question: '?'로 끝나야 합니다.`);
    }
    if (HINT_PATTERN.test(question)) {
      issues.push(`${path}.question: 정답을 암시하는 표현이 있습니다.`);
    }
  }

  const rawOptions = item.options;
  let options: [CaseOption, CaseOption] | null = null;
  if (!Array.isArray(rawOptions) || rawOptions.length !== 2) {
    issues.push(`${path}.options: 정확히 2개여야 합니다.`);
  } else {
    const labels: string[] = [];
    const parsed: CaseOption[] = [];
    rawOptions.forEach((rawOption, optionIndex) => {
      const expectedId = optionIndex === 0 ? 'a' : 'b';
      if (!isRecord(rawOption)) {
        issues.push(`${path}.options[${optionIndex}]: 객체여야 합니다.`);
        return;
      }
      if (rawOption.id !== expectedId) {
        issues.push(`${path}.options[${optionIndex}].id: '${expectedId}'여야 합니다.`);
      }
      if (typeof rawOption.label !== 'string') {
        issues.push(`${path}.options[${optionIndex}].label: 문자열이어야 합니다.`);
        return;
      }
      const label = rawOption.label.trim();
      const length = charLength(label);
      if (length < 2 || length > 12) {
        issues.push(`${path}.options[${optionIndex}].label: 2~12자여야 합니다(현재 ${length}자).`);
      }
      if (HINT_PATTERN.test(label)) {
        issues.push(`${path}.options[${optionIndex}].label: 정답을 암시하는 표현이 있습니다.`);
      }
      scanForbidden(label, `${path}.options[${optionIndex}].label`, issues);
      labels.push(label);
      parsed.push({ id: expectedId, label });
    });
    if (labels.length === 2 && labels[0] === labels[1]) {
      issues.push(`${path}.options: 선택지 라벨이 서로 같습니다.`);
    }
    if (parsed.length === 2) {
      options = [parsed[0] as CaseOption, parsed[1] as CaseOption];
    }
  }

  let parsedArguments: { a: Argument[]; b: Argument[] } | null = null;
  if (!isRecord(item.arguments)) {
    issues.push(`${path}.arguments: 객체여야 합니다.`);
  } else {
    const sides: { a: Argument[]; b: Argument[] } = { a: [], b: [] };
    let argumentsValid = true;
    for (const side of ['a', 'b'] as const) {
      const rawList = item.arguments[side];
      if (!Array.isArray(rawList) || rawList.length < 2 || rawList.length > 3) {
        issues.push(`${path}.arguments.${side}: 2~3개여야 합니다.`);
        argumentsValid = false;
        continue;
      }
      rawList.forEach((rawArg, argIndex) => {
        const argPath = `${path}.arguments.${side}[${argIndex}]`;
        if (!isRecord(rawArg)) {
          issues.push(`${argPath}: 객체여야 합니다.`);
          argumentsValid = false;
          return;
        }
        const argTitle = readText(rawArg, 'title', argPath, { min: 1, max: 30 }, issues);
        const body = readText(rawArg, 'body', argPath, { min: 10, max: 160 }, issues);
        if (body) {
          const count = sentenceCount(body);
          if (count < 1 || count > 2 || !/[.!?]$/.test(body)) {
            issues.push(`${argPath}.body: 1~2문장이어야 하고 문장 부호로 끝나야 합니다(현재 ${count}문장).`);
          }
        }
        if (argTitle && body) {
          sides[side].push({ title: argTitle, body });
        } else {
          argumentsValid = false;
        }
      });
    }
    if (argumentsValid) {
      parsedArguments = sides;
    }
  }

  let prompts: [string, string] | null = null;
  if (!Array.isArray(item.discussionPrompts) || item.discussionPrompts.length !== 2) {
    issues.push(`${path}.discussionPrompts: 정확히 2개여야 합니다.`);
  } else {
    const parsedPrompts: string[] = [];
    item.discussionPrompts.forEach((rawPrompt, promptIndex) => {
      const promptPath = `${path}.discussionPrompts[${promptIndex}]`;
      if (typeof rawPrompt !== 'string') {
        issues.push(`${promptPath}: 문자열이어야 합니다.`);
        return;
      }
      const prompt = rawPrompt.trim();
      const length = charLength(prompt);
      if (length < 5 || length > 100) {
        issues.push(`${promptPath}: 5~100자여야 합니다(현재 ${length}자).`);
      }
      if (!prompt.endsWith('?')) {
        issues.push(`${promptPath}: '?'로 끝나야 합니다.`);
      }
      scanForbidden(prompt, promptPath, issues);
      parsedPrompts.push(prompt);
    });
    if (parsedPrompts.length === 2) {
      if (parsedPrompts[0] === parsedPrompts[1]) {
        issues.push(`${path}.discussionPrompts: 두 질문이 서로 같습니다.`);
      } else {
        prompts = [parsedPrompts[0] as string, parsedPrompts[1] as string];
      }
    }
  }

  let teacherNote: string | undefined;
  if (item.teacherNote !== undefined) {
    const note = readText(item, 'teacherNote', path, { min: 10, max: 200 }, issues);
    if (note) teacherNote = note;
  }

  if (
    typeof id !== 'string' ||
    !ID_PATTERN.test(id) ||
    typeof item.category !== 'string' ||
    !CATEGORIES.includes(item.category as CaseCategory) ||
    typeof item.ageBand !== 'string' ||
    !AGE_BANDS.includes(item.ageBand as AgeBand) ||
    !title ||
    !situation ||
    !question ||
    !options ||
    !parsedArguments ||
    !prompts
  ) {
    return null;
  }

  const result: CourtCase = {
    id,
    category: item.category as CaseCategory,
    ageBand: item.ageBand as AgeBand,
    title,
    situation,
    question,
    options,
    arguments: parsedArguments,
    discussionPrompts: prompts,
  };
  if (teacherNote !== undefined) {
    result.teacherNote = teacherNote;
  }
  return result;
}

export function validateCasePack(raw: unknown): CourtCase[] {
  const issues: string[] = [];

  if (!isRecord(raw)) {
    throw new CasePackError(['루트: 객체여야 합니다.']);
  }
  if (raw.version !== 1) {
    issues.push('version: 1이어야 합니다.');
  }
  if (!Array.isArray(raw.cases)) {
    issues.push('cases: 배열이어야 합니다.');
    throw new CasePackError(issues);
  }
  if (raw.cases.length !== 36) {
    issues.push(`cases: 정확히 36개여야 합니다(현재 ${raw.cases.length}개).`);
  }

  const seen = new Set<string>();
  const idsInOrder: string[] = [];
  const parsed: CourtCase[] = [];

  raw.cases.forEach((item, index) => {
    if (isRecord(item) && typeof item.id === 'string') {
      if (seen.has(item.id)) {
        issues.push(`cases[${index}].id: '${item.id}'가 중복되었습니다.`);
      }
      seen.add(item.id);
      idsInOrder.push(item.id);
    }
    const courtCase = validateCase(item, index, issues);
    if (courtCase) parsed.push(courtCase);
  });

  for (const expected of EXPECTED_IDS) {
    if (!seen.has(expected)) {
      issues.push(`cases: ${expected} 카드가 없습니다.`);
    }
  }
  if (raw.cases.length === 36 && idsOutOfOrder(idsInOrder)) {
    issues.push('cases: c01~c36 순서로 정렬되어야 합니다.');
  }

  if (issues.length > 0) {
    throw new CasePackError(issues);
  }

  return parsed;
}

function idsOutOfOrder(ids: string[]): boolean {
  return ids.some((id, index) => id !== EXPECTED_IDS[index]);
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidLocalDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function hashDate(localDate: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < localDate.length; i += 1) {
    hash ^= localDate.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function pickDailyCase(cases: CourtCase[], localDate: string): CourtCase {
  if (cases.length === 0) {
    throw new RangeError('사건 목록이 비어 있습니다.');
  }
  if (!isValidLocalDate(localDate)) {
    throw new RangeError(`올바른 날짜가 아닙니다: ${localDate}`);
  }
  const index = hashDate(localDate) % cases.length;
  return cases[index] as CourtCase;
}

export function pickRandomCase(
  cases: CourtCase[],
  excludeId: string | null,
  rng: () => number = Math.random,
): CourtCase {
  if (cases.length === 0) {
    throw new RangeError('사건 목록이 비어 있습니다.');
  }
  const candidates = cases.filter((item) => item.id !== excludeId);
  if (candidates.length === 0) {
    return cases[0] as CourtCase;
  }
  const raw = rng();
  const safe = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999999999) : 0;
  const index = Math.floor(safe * candidates.length);
  return candidates[index] as CourtCase;
}

export function neighborCase(cases: CourtCase[], currentId: string, step: number): CourtCase {
  if (cases.length === 0) {
    throw new RangeError('사건 목록이 비어 있습니다.');
  }
  const found = cases.findIndex((item) => item.id === currentId);
  const base = found >= 0 ? found : 0;
  const length = cases.length;
  const index = (((base + step) % length) + length) % length;
  return cases[index] as CourtCase;
}
