export type FirebaseWebConfig = {
  apiKey: string;
  projectId: string;
  appId: string;
};

export function getFirebaseConfig(): FirebaseWebConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;
  if (!apiKey || !projectId || !appId) return null;
  return { apiKey, projectId, appId };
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

export const QR_DISABLED_COPY =
  '이 버전에서는 QR 실시간 투표를 사용할 수 없어요. 손들기·릴레이·혼자 모드로 수업을 진행해 주세요.';
