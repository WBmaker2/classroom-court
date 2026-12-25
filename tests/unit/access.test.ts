import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ACCESS_REQUEST_SENTENCE,
  ACCESS_REQUEST_SUBJECT,
  buildAccessRequestEmailBody,
  buildAccessRequestMailto,
  buildGmailComposeUrl,
  isAdminEmail,
  isValidEmail,
  normalizeEmail,
  resolveAccessRole,
} from '../../src/domain/access';

const ADMIN_EMAIL = 'admin@example.com';
const ADMIN_HASH = createHash('sha256').update(ADMIN_EMAIL).digest('hex');

describe('교사 접근 권한 규칙', () => {
  it('관리자 이메일은 대소문자·공백을 정리해 판별한다', () => {
    expect(isAdminEmail(ADMIN_EMAIL, ADMIN_HASH)).toBe(true);
    expect(isAdminEmail('  ADMIN@Example.com ', ADMIN_HASH)).toBe(true);
    expect(isAdminEmail(`${ADMIN_EMAIL}.evil`, ADMIN_HASH)).toBe(false);
    expect(isAdminEmail('')).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(normalizeEmail(' Teacher@Example.COM ')).toBe('teacher@example.com');
  });

  it('관리자·등록 교사·미등록 사용자를 구분한다', () => {
    expect(resolveAccessRole(ADMIN_EMAIL, false, ADMIN_HASH)).toBe('admin');
    expect(resolveAccessRole('teacher@example.com', true)).toBe('teacher');
    expect(resolveAccessRole('new@example.com', false)).toBe('guest');
    expect(resolveAccessRole('', true)).toBe('guest');
  });

  it('이메일 형식을 검사한다', () => {
    expect(isValidEmail('teacher@example.com')).toBe(true);
    expect(isValidEmail('  Teacher+class@school.kr ')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@example.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('권한 요청 이메일 본문에 요청 문구와 계정 정보를 담는다', () => {
    const body = buildAccessRequestEmailBody({
      email: 'New.Teacher@Example.com',
      displayName: '김교사',
      requestedAt: '2026. 12. 24. 오전 9:00',
    });
    expect(body.split('\n')[0]).toBe('교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.');
    expect(body).toBe(ACCESS_REQUEST_SENTENCE + '\n\n요청 계정: new.teacher@example.com\n요청 이름: 김교사\n요청 시각: 2026. 12. 24. 오전 9:00');
    expect(body).toContain('new.teacher@example.com');
  });

  it('관리자 주소로 mailto와 Gmail 작성 주소를 만든다', () => {
    const input = { email: 'new.teacher@example.com', displayName: '김교사', adminEmail: ADMIN_EMAIL };
    const mailto = buildAccessRequestMailto(input);
    expect(mailto.startsWith(`mailto:${ADMIN_EMAIL}?subject=`)).toBe(true);
    expect(mailto).toContain(encodeURIComponent(ACCESS_REQUEST_SUBJECT));
    expect(mailto).toContain(encodeURIComponent(ACCESS_REQUEST_SENTENCE));
    expect(mailto).toContain(encodeURIComponent('요청 계정: new.teacher@example.com'));
    expect(mailto).not.toContain(' ');
    const gmail = buildGmailComposeUrl(input);
    expect(gmail.startsWith('https://mail.google.com/mail/?view=cm&fs=1&to=')).toBe(true);
    expect(gmail).toContain(encodeURIComponent(ADMIN_EMAIL));
    expect(gmail).toContain(encodeURIComponent(ACCESS_REQUEST_SENTENCE));
  });

  it('관리자 주소를 모르면 받는 사람을 비워 둔다', () => {
    const input = { email: 'new.teacher@example.com' };
    expect(buildAccessRequestMailto(input).startsWith('mailto:?subject=')).toBe(true);
    expect(buildGmailComposeUrl(input)).toContain('&to=&su=');
  });
});
