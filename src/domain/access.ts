import { sha256Hex } from './sha256';

/** 관리자 이메일(소문자)의 SHA-256 값. 주소를 저장소에 남기지 않으려고 값만 둔다. firestore.rules, functions/src/core.ts와 같아야 한다. */
export const ADMIN_EMAIL_SHA256 = '53e4537aafeaab61d48bc4b9ab1e9f3a4bd6c9f816d58005e8383845cd2b627d';

export const ACCESS_REQUEST_SUBJECT = '[교실 재판소] 교사 사용 권한 승인 요청';
export const ACCESS_REQUEST_SENTENCE =
  '교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.';

export type AccessRole = 'admin' | 'teacher' | 'guest';

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function isValidEmail(raw: unknown): boolean {
  const email = normalizeEmail(raw);
  if (email.length < 6 || email.length > 254) return false;
  if (/\s/.test(email)) return false;
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email);
}

export function isAdminEmail(raw: unknown, expectedHash: string = ADMIN_EMAIL_SHA256): boolean {
  const email = normalizeEmail(raw);
  return email !== '' && sha256Hex(email) === expectedHash;
}

export function resolveAccessRole(
  rawEmail: unknown,
  teacherDocExists: boolean,
  expectedHash: string = ADMIN_EMAIL_SHA256,
): AccessRole {
  const email = normalizeEmail(rawEmail);
  if (!email) return 'guest';
  if (isAdminEmail(email, expectedHash)) return 'admin';
  return teacherDocExists ? 'teacher' : 'guest';
}

export type AccessRequestMailInput = {
  email: string;
  displayName?: string;
  requestedAt?: string;
  /** 서버가 알려 준 관리자 주소. 비어 있으면 받는 사람 없이 작성 창을 연다. */
  adminEmail?: string;
};

export function buildAccessRequestEmailBody(input: AccessRequestMailInput): string {
  const lines = [ACCESS_REQUEST_SENTENCE, '', `요청 계정: ${normalizeEmail(input.email)}`];
  const name = (input.displayName ?? '').trim();
  if (name) lines.push(`요청 이름: ${name}`);
  if (input.requestedAt) lines.push(`요청 시각: ${input.requestedAt}`);
  return lines.join('\n');
}

export function buildAccessRequestMailto(input: AccessRequestMailInput): string {
  const subject = encodeURIComponent(ACCESS_REQUEST_SUBJECT);
  const body = encodeURIComponent(buildAccessRequestEmailBody(input));
  return `mailto:${normalizeEmail(input.adminEmail)}?subject=${subject}&body=${body}`;
}

export function buildGmailComposeUrl(input: AccessRequestMailInput): string {
  const params = [
    'view=cm',
    'fs=1',
    `to=${encodeURIComponent(normalizeEmail(input.adminEmail))}`,
    `su=${encodeURIComponent(ACCESS_REQUEST_SUBJECT)}`,
    `body=${encodeURIComponent(buildAccessRequestEmailBody(input))}`,
  ];
  return `https://mail.google.com/mail/?${params.join('&')}`;
}
