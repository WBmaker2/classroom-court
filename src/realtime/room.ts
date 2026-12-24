import type { Choice, Counts } from '../domain/types';

export type RoomPhase = 'open' | 'closed' | 'revealed' | 'ended';

export type PublicRoom = {
  case_id: string;
  phase: RoomPhase;
  expected_count: number;
  joined: number;
  expires_at: string;
  counts?: Counts | null;
};

export type CourtRoomAdapter = {
  createRoom: (input: {
    caseId: string;
    expectedCount: number;
    hostToken: string;
  }) => Promise<{ code: string }>;
  watchPublicRoom: (
    code: string,
    onRoom: (room: PublicRoom) => void,
    onError: (error: RoomError) => void,
  ) => () => void;
  /** 호스트 화면 전용 실시간 참여 인원(학생 리스너 비용을 줄이기 위해 별도 문서로 구독) */
  watchPublicCount: (
    code: string,
    onJoined: (joined: number) => void,
    onError: (error: RoomError) => void,
  ) => () => void;
  getPublicRoom: (code: string) => Promise<PublicRoom>;
  /** 제출 후 화면 등에서 참여 인원을 한 번만 가볍게 조회 */
  getPublicCount: (code: string) => Promise<number>;
  submitVote: (input: {
    code: string;
    caseId: string;
    voterId: string;
    choice: Choice;
  }) => Promise<{ joined: number }>;
  close: (input: { code: string; hostToken: string }) => Promise<void>;
  reveal: (input: { code: string; hostToken: string }) => Promise<Counts>;
  startCase: (input: { code: string; hostToken: string; caseId: string }) => Promise<void>;
  endRoom: (input: { code: string; hostToken: string }) => Promise<void>;
};

export type RoomErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_CLOSED'
  | 'ROOM_REVEALED'
  | 'ROOM_ENDED'
  | 'CASE_MISMATCH'
  | 'CASE_ALREADY_USED'
  | 'HOST_AUTH_FAILED'
  | 'AUTH_REQUIRED'
  | 'TEACHER_NOT_ALLOWED'
  | 'NO_VOTES'
  | 'INVALID_STATE'
  | 'ROOM_CODE_EXHAUSTED'
  | 'INVALID_INPUT'
  | 'NETWORK'
  | 'UNKNOWN';

export const TERMINAL_ROOM_ERRORS: readonly RoomErrorCode[] = [
  'ROOM_NOT_FOUND',
  'ROOM_EXPIRED',
  'ROOM_CLOSED',
  'ROOM_REVEALED',
  'ROOM_ENDED',
  'CASE_MISMATCH',
  'CASE_ALREADY_USED',
  'HOST_AUTH_FAILED',
  'AUTH_REQUIRED',
  'TEACHER_NOT_ALLOWED',
  'NO_VOTES',
  'INVALID_STATE',
  'ROOM_CODE_EXHAUSTED',
  'INVALID_INPUT',
];

export class RoomError extends Error {
  readonly code: RoomErrorCode;

  constructor(code: RoomErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'RoomError';
    this.code = code;
  }
}

const ERROR_TOKENS: RoomErrorCode[] = [
  'ROOM_NOT_FOUND',
  'ROOM_EXPIRED',
  'ROOM_CLOSED',
  'ROOM_REVEALED',
  'ROOM_ENDED',
  'CASE_MISMATCH',
  'CASE_ALREADY_USED',
  'HOST_AUTH_FAILED',
  'AUTH_REQUIRED',
  'TEACHER_NOT_ALLOWED',
  'NO_VOTES',
  'INVALID_STATE',
  'ROOM_CODE_EXHAUSTED',
  'INVALID_INPUT',
  'NETWORK',
  'UNKNOWN',
];

export function parseRoomError(error: unknown): RoomError {
  if (error instanceof RoomError) return error;

  let message = '';
  if (typeof error === 'string') {
    message = error;
  } else if (error && typeof error === 'object') {
    const record = error as { message?: unknown; error_description?: unknown; details?: unknown };
    message = [record.message, record.error_description, record.details]
      .filter((part): part is string => typeof part === 'string')
      .join(' ');
  }

  const upper = message.toUpperCase();
  for (const token of ERROR_TOKENS) {
    if (upper.includes(token)) {
      return new RoomError(token, message);
    }
  }

  if (!message || /fetch|network|load failed|timeout|offline|connection|unavailable/i.test(message)) {
    return new RoomError('NETWORK', message || '네트워크 연결을 확인해 주세요.');
  }
  return new RoomError('UNKNOWN', message);
}

export function isTerminalRoomError(error: unknown): boolean {
  const parsed = parseRoomError(error);
  return TERMINAL_ROOM_ERRORS.includes(parsed.code);
}

export function roomErrorMessage(error: unknown): string {
  const parsed = parseRoomError(error);
  switch (parsed.code) {
    case 'ROOM_EXPIRED':
      return '방이 만료됐어요. 방은 만든 뒤 24시간이 지나면 자동으로 닫혀요.';
    case 'ROOM_NOT_FOUND':
      return '방을 찾을 수 없어요. 방 코드를 확인해 주세요.';
    case 'ROOM_CLOSED':
      return '투표가 마감된 방이에요.';
    case 'ROOM_REVEALED':
      return '이미 결과가 공개된 방이에요.';
    case 'ROOM_ENDED':
      return '선생님이 방을 종료했어요.';
    case 'CASE_MISMATCH':
      return '사건이 바뀌었어요. 화면을 다시 불러옵니다.';
    case 'CASE_ALREADY_USED':
      return '이미 이 방에서 진행한 사건이에요. 다른 사건을 고르거나 새 방을 만들어 주세요.';
    case 'HOST_AUTH_FAILED':
      return '교사용 방 정보가 맞지 않아요. 방을 다시 만들거나 손들기 모드로 진행해 주세요.';
    case 'AUTH_REQUIRED':
      return '교사 Google 로그인이 필요해요. 다시 로그인해 주세요.';
    case 'TEACHER_NOT_ALLOWED':
      return '사용 권한이 없는 계정이에요. 관리자에게 사용 권한을 요청해 주세요.';
    case 'NO_VOTES':
      return '아직 제출된 표가 없어요. 한 명 이상 투표하면 결과를 공개할 수 있어요.';
    case 'INVALID_STATE':
      return '지금 방 상태에서는 할 수 없는 동작이에요. 화면을 새로 확인해 주세요.';
    case 'ROOM_CODE_EXHAUSTED':
      return '방 코드를 만들지 못했어요. 잠시 후 다시 시도해 주세요.';
    case 'INVALID_INPUT':
      return '입력한 정보가 올바르지 않아요.';
    case 'NETWORK':
      return '연결이 불안정해요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
    default:
      return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
  }
}
