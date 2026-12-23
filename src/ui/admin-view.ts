import { announce, confirmDialog } from '../app/dialogs';
import { h } from '../app/dom';
import type * as AuthServiceModule from '../auth/auth-service';
import type { AccessRequestRecord, TeacherRecord, TeacherUser } from '../auth/types';
import { isAdminEmail, isValidEmail, normalizeEmail } from '../domain/access';
import { iconEl } from './icons';
import type { ViewInstance } from './types';

type AuthService = typeof AuthServiceModule;

function formatDateTime(iso: string | null): string {
  if (!iso) return '방금 전';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function createAdminView(options: {
  adminUser: TeacherUser;
  service: AuthService;
  onSignOut: () => void;
}): ViewInstance {
  const { adminUser, service, onSignOut } = options;
  const adminEmail = normalizeEmail(adminUser.email);
  document.title = '교사 사용 권한 관리 · 교실 재판소';

  let destroyed = false;
  let teachers: TeacherRecord[] | null = null;
  let requests: AccessRequestRecord[] | null = null;
  let actionError = '';
  let loadError = '';
  const busyKeys = new Set<string>();

  const banner = h('p', { class: 'admin-alert', role: 'alert', hidden: true });
  const actionStatus = h('p', { class: 'admin-status', role: 'status', 'aria-live': 'polite' });

  // -------------------------------------------------------------------------
  // 권한 요청
  // -------------------------------------------------------------------------
  const requestsCount = h('span', { class: 'admin-count' });
  const requestsList = h('ul', { class: 'admin-request-list' });
  const requestsEmpty = h('p', {
    class: 'admin-empty',
    text: '대기 중인 사용 권한 요청이 없어요.',
    hidden: true,
  });

  function syncBanner(): void {
    const message = actionError || loadError;
    banner.textContent = message;
    banner.hidden = !message;
  }

  function setActionError(message: string): void {
    actionError = message;
    syncBanner();
    if (message) announce(message);
  }

  function renderRequests(): void {
    if (destroyed) return;
    const pending = (requests ?? []).filter((item) => item.status === 'pending');
    requestsList.replaceChildren();
    requestsEmpty.hidden = !(requests !== null && pending.length === 0);
    requestsCount.textContent =
      requests === null ? '불러오는 중…' : pending.length > 0 ? `${pending.length}건 대기` : '대기 없음';
    if (requests === null) {
      requestsList.append(h('li', { class: 'admin-loading', text: '권한 요청을 불러오는 중…' }));
      return;
    }
    for (const item of pending) {
      const approveKey = `approve:${item.uid}`;
      const rejectKey = `reject:${item.uid}`;
      const rowBusy = busyKeys.has(approveKey) || busyKeys.has(rejectKey);
      const name = item.displayName.trim();
      requestsList.append(
        h(
          'li',
          { class: 'admin-request' },
          h(
            'div',
            { class: 'admin-request__who' },
            h('strong', { class: 'admin-request__email', text: item.email }),
            name ? h('span', { class: 'admin-request__name', text: name }) : null,
            h('span', {
              class: 'admin-request__time',
              text: `요청 ${formatDateTime(item.requestedAt)}`,
            }),
          ),
          h(
            'div',
            { class: 'admin-request__actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--primary btn--small',
                disabled: rowBusy,
                'aria-label': `${item.email} 권한 승인`,
                onClick: () => void approve(item),
              },
              '승인',
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--outline btn--small',
                disabled: rowBusy,
                'aria-label': `${item.email} 권한 요청 거절`,
                onClick: () => void reject(item),
              },
              '거절',
            ),
          ),
        ),
      );
    }
  }

  async function approve(item: AccessRequestRecord): Promise<void> {
    const key = `approve:${item.uid}`;
    if (busyKeys.has(key)) return;
    actionError = '';
    actionStatus.textContent = '';
    busyKeys.add(key);
    renderRequests();
    try {
      await service.approveAccessRequest(item.uid, item.email);
      const message = `${item.email} 님을 교사로 등록했어요.`;
      actionStatus.textContent = message;
      announce(message);
    } catch (error) {
      setActionError(service.friendlyAuthError(error));
    } finally {
      busyKeys.delete(key);
      renderRequests();
    }
  }

  async function reject(item: AccessRequestRecord): Promise<void> {
    const key = `reject:${item.uid}`;
    if (busyKeys.has(key)) return;
    const confirmed = await confirmDialog({
      title: '권한 요청을 거절할까요?',
      body: `${item.email} 계정의 사용 권한 요청을 거절해요. 필요하면 아래에서 직접 교사로 등록할 수 있어요.`,
      confirmLabel: '거절',
      cancelLabel: '취소',
      tone: 'danger',
    });
    if (!confirmed) return;
    actionError = '';
    actionStatus.textContent = '';
    busyKeys.add(key);
    renderRequests();
    try {
      await service.rejectAccessRequest(item.uid);
      const message = `${item.email} 님의 권한 요청을 거절했어요.`;
      actionStatus.textContent = message;
      announce(message);
    } catch (error) {
      setActionError(service.friendlyAuthError(error));
    } finally {
      busyKeys.delete(key);
      renderRequests();
    }
  }

  // -------------------------------------------------------------------------
  // 등록된 교사
  // -------------------------------------------------------------------------
  const teachersCount = h('span', { class: 'admin-count' });
  const teachersList = h('ul', { class: 'teacher-list' });

  function renderTeachers(): void {
    if (destroyed) return;
    teachersList.replaceChildren();
    const registered = teachers ?? [];
    teachersCount.textContent =
      teachers === null
        ? '불러오는 중…'
        : `교사 ${registered.length}명 · 관리자 1명`;
    teachersList.append(
      h(
        'li',
        { class: 'teacher-row teacher-row--admin' },
        h(
          'div',
          { class: 'teacher-row__who' },
          h('span', { class: 'teacher-row__badge', text: '관리자' }),
          h('strong', { class: 'teacher-row__email', text: adminEmail }),
          h('span', { class: 'teacher-row__meta', text: '기본 관리자 · 삭제할 수 없어요' }),
        ),
      ),
    );
    if (teachers === null) {
      teachersList.append(h('li', { class: 'admin-loading', text: '교사 목록을 불러오는 중…' }));
      return;
    }
    if (registered.length === 0) {
      teachersList.append(
        h('li', {
          class: 'admin-empty admin-empty--inline',
          text: '아직 등록한 교사가 없어요. 위에서 이메일을 입력하거나 권한 요청을 승인해 보세요.',
        }),
      );
      return;
    }
    for (const teacher of registered) {
      const key = `remove:${teacher.email}`;
      const added = formatDate(teacher.addedAt);
      teachersList.append(
        h(
          'li',
          { class: 'teacher-row' },
          h(
            'div',
            { class: 'teacher-row__who' },
            h('strong', { class: 'teacher-row__email', text: teacher.email }),
            added ? h('span', { class: 'teacher-row__meta', text: `등록 ${added}` }) : null,
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn--outline btn--small',
              disabled: busyKeys.has(key),
              'aria-label': `${teacher.email} 교사 권한 삭제`,
              onClick: () => void removeTeacher(teacher),
            },
            '삭제',
          ),
        ),
      );
    }
  }

  async function removeTeacher(teacher: TeacherRecord): Promise<void> {
    const key = `remove:${teacher.email}`;
    if (busyKeys.has(key)) return;
    if (isAdminEmail(teacher.email)) return;
    const confirmed = await confirmDialog({
      title: '교사 권한을 삭제할까요?',
      body: `${teacher.email} 계정은 더 이상 교실 재판소를 사용할 수 없어요.`,
      confirmLabel: '권한 삭제',
      cancelLabel: '취소',
      tone: 'danger',
    });
    if (!confirmed) return;
    actionError = '';
    actionStatus.textContent = '';
    busyKeys.add(key);
    renderTeachers();
    try {
      await service.removeTeacher(teacher.email);
      const message = `${teacher.email} 님의 교사 권한을 삭제했어요.`;
      actionStatus.textContent = message;
      announce(message);
    } catch (error) {
      setActionError(service.friendlyAuthError(error));
    } finally {
      busyKeys.delete(key);
      renderTeachers();
    }
  }

  // -------------------------------------------------------------------------
  // 직접 등록 폼
  // -------------------------------------------------------------------------
  const emailInput = h('input', {
    id: 'admin-teacher-email',
    class: 'input',
    type: 'email',
    name: 'teacherEmail',
    placeholder: 'teacher@example.com',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: '254',
    'aria-describedby': 'admin-add-help admin-add-error',
  });
  const addError = h('p', { id: 'admin-add-error', class: 'admin-field-error', role: 'alert' });
  const addHelp = h('p', {
    id: 'admin-add-help',
    class: 'admin-field-help',
    text: '교사가 Google 로그인에 사용하는 계정 이메일을 등록해 주세요.',
  });
  const addButton = h(
    'button',
    { type: 'submit', class: 'btn btn--primary' },
    '교사 등록',
  );

  function setAddError(message: string): void {
    addError.textContent = message;
    if (message) emailInput.setAttribute('aria-invalid', 'true');
    else emailInput.removeAttribute('aria-invalid');
  }

  const addForm = h(
    'form',
    {
      class: 'admin-add',
      novalidate: true,
      'aria-label': '교사 Google 계정 직접 등록',
      onSubmit: (event: Event) => {
        event.preventDefault();
        void submitAdd();
      },
    },
    h('label', { class: 'admin-add__label', for: 'admin-teacher-email', text: '교사 Google 계정 이메일' }),
    h('div', { class: 'admin-add__row' }, emailInput, addButton),
    addError,
    addHelp,
  );

  async function submitAdd(): Promise<void> {
    if (addButton.disabled) return;
    const email = normalizeEmail(emailInput.value);
    if (!isValidEmail(email)) {
      setAddError('올바른 Google 계정 이메일을 입력해 주세요. 예) teacher@example.com');
      emailInput.focus();
      return;
    }
    if (isAdminEmail(email)) {
      setAddError('관리자 계정은 이미 등록되어 있어요.');
      emailInput.focus();
      return;
    }
    if ((teachers ?? []).some((item) => item.email === email)) {
      setAddError('이미 등록된 교사예요.');
      emailInput.focus();
      return;
    }
    setAddError('');
    actionError = '';
    addButton.disabled = true;
    addButton.textContent = '등록 중…';
    try {
      await service.addTeacher(email);
      emailInput.value = '';
      const message = `${email} 님을 교사로 등록했어요.`;
      actionStatus.textContent = message;
      announce(message);
    } catch (error) {
      setAddError(service.friendlyAuthError(error));
    } finally {
      addButton.disabled = false;
      addButton.textContent = '교사 등록';
      emailInput.focus();
    }
  }

  const element = h(
    'div',
    { class: 'view admin-view' },
    h(
      'header',
      { class: 'admin-head' },
      h(
        'p',
        { class: 'eyebrow' },
        h('span', { class: 'eyebrow__square', 'aria-hidden': 'true' }),
        '관리자',
      ),
      h('h1', { class: 'admin-title', tabindex: '-1', text: '교사 사용 권한 관리' }),
      h('p', {
        class: 'admin-desc',
        text: '관리자가 등록한 Google 계정의 교사만 교실 재판소를 사용할 수 있어요. 등록되지 않은 계정은 사용 권한을 요청할 수 있어요.',
      }),
      h(
        'div',
        { class: 'admin-head__meta' },
        h(
          'p',
          { class: 'auth-account admin-head__account' },
          h('span', { class: 'auth-account__label', text: '관리자 계정' }),
          h('strong', { class: 'auth-account__email', text: adminEmail }),
        ),
        h(
          'div',
          { class: 'admin-head__actions' },
          h(
            'a',
            { class: 'btn btn--outline', href: '#/home' },
            iconEl('arrowLeft', 18),
            '교실 재판소로 가기',
          ),
          h(
            'button',
            { type: 'button', class: 'btn btn--ghost', onClick: onSignOut },
            '로그아웃',
          ),
        ),
      ),
    ),
    banner,
    actionStatus,
    h(
      'section',
      { class: 'admin-section', 'aria-labelledby': 'admin-requests-title' },
      h(
        'div',
        { class: 'admin-section__head' },
        h('h2', { id: 'admin-requests-title', class: 'admin-section__title', text: '사용 권한 요청' }),
        requestsCount,
      ),
      h('p', {
        class: 'admin-section__desc',
        text: '교사가 Google 로그인 뒤 사용 권한을 요청하면 여기에 나타나요. 승인하면 바로 교사로 등록돼요.',
      }),
      requestsList,
      requestsEmpty,
    ),
    h(
      'section',
      { class: 'admin-section', 'aria-labelledby': 'admin-teachers-title' },
      h(
        'div',
        { class: 'admin-section__head' },
        h('h2', { id: 'admin-teachers-title', class: 'admin-section__title', text: '등록된 교사' }),
        teachersCount,
      ),
      h('p', {
        class: 'admin-section__desc',
        text: '관리자가 등록한 Google 계정의 교사만 교실 재판소에 들어올 수 있어요. 삭제하면 바로 접근이 막혀요.',
      }),
      addForm,
      teachersList,
    ),
    h('p', {
      class: 'admin-note',
      text: '관리자 계정은 ketarou85@gmail.com으로 고정되어 있어요. 학생은 Google 로그인 없이 QR 참여 링크로 들어오며, 여기에 학생 정보는 저장하지 않아요.',
    }),
  );

  const unsubscribeTeachers = service.watchTeachers(
    (list) => {
      teachers = list;
      renderTeachers();
    },
    (error) => {
      loadError = service.friendlyAuthError(error);
      syncBanner();
      if (teachers === null) {
        teachers = [];
        teachersCount.textContent = '불러오지 못했어요';
        renderTeachers();
      }
    },
  );
  const unsubscribeRequests = service.watchAccessRequests(
    (list) => {
      requests = list;
      renderRequests();
    },
    (error) => {
      loadError = service.friendlyAuthError(error);
      syncBanner();
      if (requests === null) {
        requests = [];
        requestsCount.textContent = '불러오지 못했어요';
        renderRequests();
      }
    },
  );

  // 초기에는 로딩 상태를 먼저 보여 준다.
  requestsList.append(h('li', { class: 'admin-loading', text: '권한 요청을 불러오는 중…' }));
  teachersList.append(h('li', { class: 'admin-loading', text: '교사 목록을 불러오는 중…' }));
  requestsCount.textContent = '불러오는 중…';
  teachersCount.textContent = '불러오는 중…';

  return {
    element,
    destroy: () => {
      destroyed = true;
      unsubscribeTeachers();
      unsubscribeRequests();
    },
  };
}
