export type FirebaseWebConfig = {
  apiKey: string;
  projectId: string;
  appId: string;
  authDomain: string;
};

export function getFirebaseConfig(): FirebaseWebConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;
  if (!apiKey || !projectId || !appId) return null;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
  return { apiKey, projectId, appId, authDomain };
}

export function isFirebaseEmulator(): boolean {
  return import.meta.env.VITE_FIREBASE_USE_EMULATORS === 'true';
}

export function getFunctionsRegion(): string {
  return import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'asia-northeast3';
}

export function getAppCheckSiteKey(): string | null {
  return import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY || null;
}

export function isQrEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_QR === 'true' && getFirebaseConfig() !== null;
}

/**
 * 교사 Google 로그인과 관리자 페이지는 Firebase 설정이 있는 운영 빌드에서만 켠다.
 * 설정이 없는 기본 빌드(로컬 테스트·오프라인 정적 모드)는 기존처럼 로그인 없이 동작한다.
 */
export function isAuthRequired(): boolean {
  return import.meta.env.VITE_ENABLE_QR === 'true' && getFirebaseConfig() !== null;
}

export function getFirebaseAuthDomain(): string {
  const config = getFirebaseConfig();
  if (!config) return '';
  return import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${config.projectId}.firebaseapp.com`;
}

export const QR_DISABLED_COPY =
  '이 버전에서는 QR 실시간 투표를 사용할 수 없어요. 손들기·릴레이·혼자 모드로 수업을 진행해 주세요.';
