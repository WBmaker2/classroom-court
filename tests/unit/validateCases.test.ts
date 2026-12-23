import { describe, expect, it } from 'vitest';
import { CasePackError, validateCasePack } from '../../src/domain/cases';
import type { CasePack } from '../../src/domain/types';
import rawCases from '../../src/data/cases.json';

const clone = (): CasePack => JSON.parse(JSON.stringify(rawCases)) as CasePack;

const SENSITIVE_TEACHER_NOTE_IDS = [
  'c01',
  'c04',
  'c05',
  'c08',
  'c10',
  'c12',
  'c13',
  'c15',
  'c17',
  'c19',
  'c20',
  'c23',
  'c24',
];

function expectIssues(pack: unknown, fragment: string): void {
  try {
    validateCasePack(pack);
    throw new Error('검증이 실패해야 합니다.');
  } catch (error) {
    expect(error).toBeInstanceOf(CasePackError);
    const issues = (error as CasePackError).issues;
    expect(issues.some((issue) => issue.includes(fragment))).toBe(true);
  }
}

describe('실제 사건 카드 36개', () => {
  it('구조·길이·금칙 패턴 검증을 통과한다', () => {
    const cases = validateCasePack(rawCases);
    expect(cases).toHaveLength(36);
    expect(cases.map((item) => item.id)).toEqual(
      Array.from({ length: 36 }, (_, i) => `c${String(i + 1).padStart(2, '0')}`),
    );
  });

  it('카테고리 분포가 5·5·4·5·5이고 c10은 환경·공공이다', () => {
    const cases = validateCasePack(rawCases);
    const counts = cases.reduce<Record<string, number>>((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({
      digital: 8,
      classroom: 7,
      relationship: 7,
      consumer: 7,
      environment: 7,
    });
    expect(cases.find((item) => item.id === 'c10')?.category).toBe('environment');
  });

  it('연령대가 초등 고학년·중등·고등에 고루 분포한다', () => {
    const cases = validateCasePack(rawCases);
    const count = (band: string) => cases.filter((item) => item.ageBand === band).length;
    expect(count('elementary-upper')).toBeGreaterThanOrEqual(14);
    expect(count('middle')).toBeGreaterThanOrEqual(14);
    expect(count('high')).toBeGreaterThanOrEqual(8);
  });

  it('민감 카드에는 교사용 메모가 있다', () => {
    const cases = validateCasePack(rawCases);
    for (const id of SENSITIVE_TEACHER_NOTE_IDS) {
      const found = cases.find((item) => item.id === id);
      expect(found?.teacherNote, id).toBeTruthy();
      expect((found?.teacherNote ?? '').length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('validateCasePack 오류 검출', () => {
  it('36개가 아니면 실패한다', () => {
    const pack = clone();
    const shorter = { ...pack, cases: pack.cases.slice(0, 35) };
    expectIssues(shorter, '정확히 36개');
  });

  it('ID가 중복되면 실패한다', () => {
    const pack = clone();
    pack.cases[1] = { ...pack.cases[1]!, id: 'c01' };
    expectIssues(pack, "c01'가 중복");
  });

  it('순서가 바뀌면 실패한다', () => {
    const pack = clone();
    const first = pack.cases[0]!;
    pack.cases[0] = pack.cases[1]!;
    pack.cases[1] = first;
    expectIssues(pack, '순서로 정렬');
  });

  it('상황 길이와 문장 수를 검사한다', () => {
    const pack = clone();
    pack.cases[0]!.situation = '짧은 상황.';
    expectIssues(pack, '80~220자');
  });

  it('질문이 물음표로 끝나지 않으면 실패한다', () => {
    const pack = clone();
    pack.cases[0]!.question = '준호의 행동은 장난일까, 괴롭힘일까';
    expectIssues(pack, "'?'로 끝나야");
  });

  it('선택지가 2개가 아니면 실패한다', () => {
    const pack = clone();
    (pack.cases[0] as { options: unknown[] }).options.push({ id: 'c', label: '기타' });
    expectIssues(pack, '정확히 2개');
  });

  it('선택지 라벨 길이와 중복을 검사한다', () => {
    const pack = clone();
    pack.cases[0]!.options[0].label = '장난';
    pack.cases[0]!.options[1].label = '장난';
    expectIssues(pack, '서로 같습니다');

    const pack2 = clone();
    pack2.cases[0]!.options[0].label = '아주아주아주아주아주긴라벨';
    expectIssues(pack2, '2~12자');
  });

  it('논거가 2개 미만이면 실패한다', () => {
    const pack = clone();
    pack.cases[0]!.arguments.a = pack.cases[0]!.arguments.a.slice(0, 1);
    expectIssues(pack, 'arguments.a: 2~3개');
  });

  it('토론 질문이 2개가 아니거나 중복되면 실패한다', () => {
    const pack = clone();
    (pack.cases[0] as { discussionPrompts: string[] }).discussionPrompts = ['하나인가?'];
    expectIssues(pack, '정확히 2개');

    const pack2 = clone();
    pack2.cases[0]!.discussionPrompts = ['같은 질문인가?', '같은 질문인가?'];
    expectIssues(pack2, '서로 같습니다');
  });

  it('이메일·학교명·정답 암시·유해 표현을 검출한다', () => {
    const emailPack = clone();
    emailPack.cases[0]!.situation += ' 문의는 test@example.com으로 했다.';
    expectIssues(emailPack, '이메일·URL');

    const schoolPack = clone();
    schoolPack.cases[0]!.situation += ' 한빛초등학교에서 있었다.';
    expectIssues(schoolPack, '구체적 학교명');

    const hintPack = clone();
    hintPack.cases[0]!.options[0].label = '당연히 장난';
    expectIssues(hintPack, '정답을 암시');

    const harmfulPack = clone();
    harmfulPack.cases[0]!.situation += ' 폭행이 이어졌다.';
    expectIssues(harmfulPack, '폭력·자해');
  });

  it('여러 오류를 한 번에 모아 보고한다', () => {
    const pack = clone();
    pack.cases[0]!.title = '';
    pack.cases[0]!.question = '짧음';
    try {
      validateCasePack(pack);
      throw new Error('실패해야 합니다.');
    } catch (error) {
      expect(error).toBeInstanceOf(CasePackError);
      expect((error as CasePackError).issues.length).toBeGreaterThanOrEqual(2);
    }
  });
});
