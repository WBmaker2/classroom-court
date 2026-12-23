/**
 * 기본 빌드(VITE_ENABLE_QR 미설정)에서는 Firebase Auth 청크를 번들에서 제외한다.
 */
export async function loadAuthService() {
  if (import.meta.env.VITE_ENABLE_QR !== 'true') throw new Error('AUTH_DISABLED');
  return import('./auth-service');
}
