export type Choice = 'a' | 'b' | 'abstain';

export type Counts = {
  a: number;
  b: number;
  abstain: number;
};

export type TallyTag = 'empty' | 'tie' | 'unanimous' | 'many-abstain' | 'split';

export type TallyResult = {
  total: number;
  percents: Counts | null;
  tag: TallyTag;
};

export type CaseCategory = 'classroom' | 'relationship' | 'consumer' | 'digital' | 'environment';

export type AgeBand = 'elementary-upper' | 'middle' | 'high' | 'all';

export type CaseOption = {
  id: 'a' | 'b';
  label: string;
};

export type Argument = {
  title: string;
  body: string;
};

export type CourtCase = {
  id: string;
  category: CaseCategory;
  ageBand: AgeBand;
  title: string;
  situation: string;
  question: string;
  options: [CaseOption, CaseOption];
  arguments: {
    a: Argument[];
    b: Argument[];
  };
  discussionPrompts: [string, string];
  teacherNote?: string;
};

export type CasePack = {
  version: 1;
  cases: CourtCase[];
};

export type FontSize = 'md' | 'lg' | 'xl';

export type Settings = {
  fontSize: FontSize;
  thinkSec: 0 | 10 | 20;
  discussSec: 60 | 120 | 180;
  reducedMotion: boolean;
};

export type Progress = {
  seenIds: string[];
  doneByDate: Record<string, number>;
  lastCaseId: string | null;
};

export type VoteMode = 'hands' | 'relay' | 'solo' | 'qr';

export type RelayState = {
  totalVoters: number;
  cast: number;
  counts: Counts;
  betweenVoters: boolean;
  stoppedEarly: boolean;
};

export const ZERO_COUNTS: Counts = Object.freeze({ a: 0, b: 0, abstain: 0 });

export function isChoice(value: unknown): value is Choice {
  return value === 'a' || value === 'b' || value === 'abstain';
}
