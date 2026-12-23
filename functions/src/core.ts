import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

export type Choice = 'a' | 'b' | 'abstain';
export type RoomPhase = 'open' | 'closed' | 'revealed' | 'ended';
export type CaseStats = { a: number; b: number; abstain: number; joined: number };
export type Counts = { a: number; b: number; abstain: number };

export const REGION = 'asia-northeast3';
export const ADMIN_EMAIL = 'ketarou85@gmail.com';
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
export const CASE_ID_PATTERN = /^c(0[1-9]|[12][0-9]|3[0-6])$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const VALID_CHOICES: readonly Choice[] = ['a', 'b', 'abstain'];

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isAdminEmail(value: unknown): boolean {
  return normalizeEmail(value) === ADMIN_EMAIL;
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
