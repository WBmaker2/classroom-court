import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { getAppCheckSiteKey, getFirebaseConfig, getFunctionsRegion, isFirebaseEmulator } from './config';

export type FirebaseBundle = {
  app: FirebaseApp;
  db: Firestore;
  functions: Functions;
};

let bundle: FirebaseBundle | null = null;
let appCheckReady = false;

function emulatorFlags(): {
  __CC_FIRESTORE_EMULATOR__?: boolean;
  __CC_FUNCTIONS_EMULATOR__?: boolean;
  __CC_APP_CHECK_READY__?: boolean;
} {
  return globalThis as unknown as {
    __CC_FIRESTORE_EMULATOR__?: boolean;
    __CC_FUNCTIONS_EMULATOR__?: boolean;
    __CC_APP_CHECK_READY__?: boolean;
  };
}

/**
 * Firebase 앱·Firestore·Functions·App Check를 한곳에서 초기화한다.
 * 인증(Auth)과 QR 방 기능이 같은 앱과 App Check 토큰을 공유하도록 여기서 먼저 초기화한다.
 */
export function getFirebaseBundle(): FirebaseBundle {
  if (bundle) return bundle;
  const config = getFirebaseConfig();
  if (!config) throw new Error('Firebase 설정이 없습니다.');

  const app = getApps().length > 0 ? getApp() : initializeApp(config);
  const db = getFirestore(app);
  const functions = getFunctions(app, getFunctionsRegion());
  const flags = emulatorFlags();

  if (isFirebaseEmulator()) {
    const firestoreHost = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST || '127.0.0.1';
    const firestorePort = Number(import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT || 8080);
    const functionsHost = import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST || '127.0.0.1';
    const functionsPort = Number(import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT || 5001);
    if (!flags.__CC_FIRESTORE_EMULATOR__) {
      connectFirestoreEmulator(db, firestoreHost, firestorePort);
      flags.__CC_FIRESTORE_EMULATOR__ = true;
    }
    if (!flags.__CC_FUNCTIONS_EMULATOR__) {
      connectFunctionsEmulator(functions, functionsHost, functionsPort);
      flags.__CC_FUNCTIONS_EMULATOR__ = true;
    }
  } else if (!appCheckReady && !flags.__CC_APP_CHECK_READY__) {
    // App Check는 첫 Firestore/Function 요청 전에 초기화해야 한다.
    const siteKey = getAppCheckSiteKey();
    if (siteKey) {
      try {
        initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(siteKey),
          isTokenAutoRefreshEnabled: true,
        });
      } catch {
        // 같은 페이지에서 이미 초기화된 경우(핫 리로드 등)는 그대로 사용한다.
      }
      flags.__CC_APP_CHECK_READY__ = true;
    }
    appCheckReady = true;
  }

  bundle = { app, db, functions };
  return bundle;
}
