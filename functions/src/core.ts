import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

export type Choice = 'a' | 'b' | 'abstain';
export type RoomPhase = 'open' | 'closed' | 'revealed' | 'ended';
export type CaseStats = { a: number; b: number; abstain: number; joined: number };
export type Counts = { a: number; b: number; abstain: number };

export const REGION = 'asia-northeast3';
/** 관리자 이메일(소문자)의 SHA-256 값. firestore.rules, src/domain/access.ts와 같아야 한다. 에뮬레이터 시험에서만 환경 변수로 바꾼다. */
export const ADMIN_EMAIL_SHA256 =
  (process.env.FUNCTIONS_EMULATOR === 'true' && process.env.TEST_ADMIN_EMAIL_SHA256) ||
  '53e4537aafeaab61d48bc4b9ab1e9f3a4bd6c9f816d58005e8383845cd2b627d';
/** 승인 요청 메일을 받을 주소. 배포하는 컴퓨터의 functions/.env에만 둔다. 비어 있으면 받는 사람 없이 메일 작성 창이 열린다. */
export const ADMIN_CONTACT_EMAIL = (process.env.ADMIN_CONTACT_EMAIL ?? '').trim();
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
export const CASE_ID_PATTERN = /^c(0[1-9]|[12][0-9]|3[0-6])$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const VALID_CHOICES: readonly Choice[] = ['a', 'b', 'abstain'];

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isAdminEmail(value: unknown, expectedHash: string = ADMIN_EMAIL_SHA256): boolean {
  const email = normalizeEmail(value);
  return email !== '' && createHash('sha256').update(email).digest('hex') === expectedHash;
}

export function isValidCaseId(value: unknown): value is string {
  return typeof value === 'string' && CASE_ID_PATTERN.test(value);
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === 'string' && ROOM_CODE_PATTERN.test(value);
}

export function isValidVoterId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isValidHostToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 16 && value.length <= 120;
}

export function isValidChoice(value: unknown): value is Choice {
  return typeof value === 'string' && VALID_CHOICES.includes(value as Choice);
}

export function isValidExpectedCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 30;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashHostToken(token: string, salt: string): string {
  return sha256Hex(`${salt}:${token}`);
}

export function verifyHostToken(
  token: unknown,
  room: { hostTokenSalt?: unknown; hostTokenHash?: unknown },
): boolean {
  if (!isValidHostToken(token)) return false;
  if (typeof room.hostTokenSalt !== 'string' || typeof room.hostTokenHash !== 'string') return false;
  const expected = Buffer.from(room.hostTokenHash, 'hex');
  const actual = Buffer.from(hashHostToken(token, room.hostTokenSalt), 'hex');
  return expected.length === actual.length && expected.length > 0 && timingSafeEqual(expected, actual);
}

export function voteDocId(caseId: string, voterId: string): string {
  return `${caseId}_${sha256Hex(voterId).slice(0, 32)}`;
}

export function generateRoomCode(nextInt: (max: number) => number = (max) => randomInt(max)): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += ROOM_ALPHABET[nextInt(ROOM_ALPHABET.length)] ?? 'A';
  }
  return code;
}

export function emptyStats(): CaseStats {
  return { a: 0, b: 0, abstain: 0, joined: 0 };
}

export function countsFromStats(stats: CaseStats): Counts {
  return { a: stats.a, b: stats.b, abstain: stats.abstain };
}
