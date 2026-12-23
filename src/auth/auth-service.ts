import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  ADMIN_EMAIL,
  isAdminEmail,
  normalizeEmail,
  resolveAccessRole,
  type AccessRole,
} from '../domain/access';
import { isFirebaseEmulator } from '../realtime/config';
import { getFirebaseBundle } from '../realtime/firebase-app';
import { parseRoomError, roomErrorMessage } from '../realtime/room';
import type {
  AccessRequestRecord,
  AccessRequestResult,
  TeacherRecord,
  TeacherUser,
} from './types';

let authInstance: Auth | null = null;
let authEmulatorConnected = false;

function getAuthInstance(): Auth {
  if (authInstance) return authInstance;
  const { app } = getFirebaseBundle();
  const auth = getAuth(app);
  if (isFirebaseEmulator() && !authEmulatorConnected) {
    const host = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1';
    const port = Number(import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_PORT || 9099);
    connectAuthEmulator(auth, `http://${host}:${port}`, { disableWarnings: true });
    authEmulatorConnected = true;
  }
  authInstance = auth;
  return auth;
}

function toTeacherUser(user: User): TeacherUser | null {
  const email = normalizeEmail(user.email);
  if (!email) return null;
  return {
    uid: user.uid,
    email,
    displayName: (user.displayName ?? '').trim(),
  };
}

function currentAdminEmail(): string {
  return normalizeEmail(getAuthInstance().currentUser?.email);
}

function assertAdmin(): void {
  if (!isAdminEmail(currentAdminEmail())) throw new Error('ADMIN_ONLY');
}

function toIsoString(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const toDate = (value as { toDate?: unknown }).toDate;
    if (typeof toDate === 'function') {
      try {
        return (toDate as () => Date).call(value).toISOString();
      } catch {
        return null;
      }
    }
  }
  return typeof value === 'string' ? value : null;
}

// ---------------------------------------------------------------------------
// 로그인 상태
// ---------------------------------------------------------------------------

export function watchAuth(onChange: (user: TeacherUser | null) => void): () => void {
  return onAuthStateChanged(getAuthInstance(), (user) => {
    onChange(user ? toTeacherUser(user) : null);
  });
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(getAuthInstance(), provider);
}

export async function signOutTeacher(): Promise<void> {
  await signOut(getAuthInstance());
}

// ---------------------------------------------------------------------------
// 교사 권한 확인
// ---------------------------------------------------------------------------

export async function getAccessRole(user: TeacherUser): Promise<AccessRole> {
  if (isAdminEmail(user.email)) return 'admin';
  const { db } = getFirebaseBundle();
  const snapshot = await getDoc(doc(db, 'teachers', normalizeEmail(user.email)));
  return resolveAccessRole(user.email, snapshot.exists());
}

export function watchTeacherAccess(email: string, onChange: (allowed: boolean) => void): () => void {
  const normalized = normalizeEmail(email);
  if (!normalized || isAdminEmail(normalized)) return () => undefined;
  const { db } = getFirebaseBundle();
  return onSnapshot(
    doc(db, 'teachers', normalized),
    (snapshot) => onChange(snapshot.exists()),
    () => undefined,
  );
}

export async function requestTeacherAccess(): Promise<AccessRequestResult> {
  const { functions } = getFirebaseBundle();
  const callable = httpsCallable<Record<string, never>, unknown>(functions, 'court_requestAccess');
  try {
    const result = await callable({});
    const data = (result.data ?? {}) as { status?: unknown; adminEmail?: unknown };
    return {
      status: data.status === 'already_allowed' ? 'already_allowed' : 'pending',
      adminEmail: typeof data.adminEmail === 'string' ? data.adminEmail : ADMIN_EMAIL,
    };
  } catch (error) {
    throw parseRoomError(error);
  }
}

// ---------------------------------------------------------------------------
// 관리자 페이지
// ---------------------------------------------------------------------------

export function watchTeachers(
  onChange: (teachers: TeacherRecord[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const { db } = getFirebaseBundle();
  return onSnapshot(
    collection(db, 'teachers'),
    (snapshot) => {
      const teachers: TeacherRecord[] = [];
      for (const item of snapshot.docs) {
        const data = item.data() as Record<string, unknown>;
        const email = normalizeEmail(typeof data.email === 'string' ? data.email : item.id);
        if (!email) continue;
        teachers.push({
          email,
          addedBy: typeof data.addedBy === 'string' ? data.addedBy : '',
          addedAt: toIsoString(data.addedAt),
        });
      }
      teachers.sort((a, b) => a.email.localeCompare(b.email));
      onChange(teachers);
    },
    (error) => onError?.(error),
  );
}

export function watchAccessRequests(
  onChange: (requests: AccessRequestRecord[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const { db } = getFirebaseBundle();
  const ordered = query(collection(db, 'accessRequests'), orderBy('requestedAt', 'desc'));
  return onSnapshot(
    ordered,
    (snapshot) => {
      const requests: AccessRequestRecord[] = [];
      for (const item of snapshot.docs) {
        const data = item.data() as Record<string, unknown>;
        const email = normalizeEmail(data.email);
        if (!email) continue;
        const status =
          data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending';
        requests.push({
          uid: typeof data.uid === 'string' ? data.uid : item.id,
          email,
          displayName: typeof data.displayName === 'string' ? data.displayName : '',
          status,
          requestedAt: toIsoString(data.requestedAt),
        });
      }
      onChange(requests);
    },
    (error) => onError?.(error),
  );
}

export async function addTeacher(rawEmail: string): Promise<string> {
  assertAdmin();
  const email = normalizeEmail(rawEmail);
  const { db } = getFirebaseBundle();
  await setDoc(doc(db, 'teachers', email), {
    email,
    addedBy: currentAdminEmail(),
    addedAt: serverTimestamp(),
  });
  return email;
}

export async function removeTeacher(rawEmail: string): Promise<void> {
  assertAdmin();
  const email = normalizeEmail(rawEmail);
  if (isAdminEmail(email)) throw new Error('ADMIN_ONLY');
  const { db } = getFirebaseBundle();
  await deleteDoc(doc(db, 'teachers', email));
}

export async function approveAccessRequest(uid: string, rawEmail: string): Promise<void> {
  assertAdmin();
  const email = normalizeEmail(rawEmail);
  const { db } = getFirebaseBundle();
  const batch = writeBatch(db);
  batch.set(doc(db, 'teachers', email), {
    email,
    addedBy: currentAdminEmail(),
    addedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'accessRequests', uid), {
    status: 'approved',
    decidedBy: currentAdminEmail(),
    decidedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function rejectAccessRequest(uid: string): Promise<void> {
  assertAdmin();
  const { db } = getFirebaseBundle();
  await updateDoc(doc(db, 'accessRequests', uid), {
    status: 'rejected',
    decidedBy: currentAdminEmail(),
    decidedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------------------
// 오류 문구
// ---------------------------------------------------------------------------

export function friendlyAuthError(error: unknown): string {
  if (error instanceof Error && error.name === 'RoomError') {
    return roomErrorMessage(error);
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    switch (code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return '로그인 창을 닫았어요. 다시 시도해 주세요.';
      case 'auth/popup-blocked':
        return '로그인 팝업이 차단됐어요. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.';
      case 'auth/unauthorized-domain':
        return '이 주소는 Google 로그인 허용 도메인에 없어요. 관리자에게 알려 주세요.';
      case 'auth/operation-not-allowed':
        return 'Google 로그인이 설정되지 않았어요. 관리자에게 알려 주세요.';
      case 'auth/network-request-failed':
      case 'unavailable':
        return '인터넷 연결을 확인하고 다시 시도해 주세요.';
      case 'permission-denied':
        return '서버 권한을 확인하지 못했어요. 잠시 후 다시 시도하거나 관리자에게 알려 주세요.';
      default:
        break;
    }
  }
  if (error instanceof Error && error.message === 'ADMIN_ONLY') {
    return '관리자만 할 수 있는 작업이에요.';
  }
  if (error instanceof Error && error.message === 'network') {
    return '인터넷 연결을 확인하고 다시 시도해 주세요.';
  }
  return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
}
