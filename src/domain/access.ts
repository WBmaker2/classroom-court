export const ADMIN_EMAIL = 'ketarou85@gmail.com';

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

export function isAdminEmail(raw: unknown): boolean {
  return normalizeEmail(raw) === ADMIN_EMAIL;
}

export function resolveAccessRole(rawEmail: unknown, teacherDocExists: boolean): AccessRole {
  const email = normalizeEmail(rawEmail);
  if (!email) return 'guest';
  if (email === ADMIN_EMAIL) return 'admin';
  return teacherDocExists ? 'teacher' : 'guest';
}

export type AccessRequestMailInput = {
  email: string;
  displayName?: string;
  requestedAt?: string;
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
  return `mailto:${ADMIN_EMAIL}?subject=${subject}&body=${body}`;
}

export function buildGmailComposeUrl(input: AccessRequestMailInput): string {
  const params = [
    'view=cm',
    'fs=1',
    `to=${encodeURIComponent(ADMIN_EMAIL)}`,
    `su=${encodeURIComponent(ACCESS_REQUEST_SUBJECT)}`,
    `body=${encodeURIComponent(buildAccessRequestEmailBody(input))}`,
  ];
  return `https://mail.google.com/mail/?${params.join('&')}`;
}
