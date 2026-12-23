import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const base = process.env.BASE_PATH || '/';
const qrEnabled =
  process.env.VITE_ENABLE_QR === 'true' &&
  Boolean(process.env.VITE_FIREBASE_API_KEY) &&
  Boolean(process.env.VITE_FIREBASE_PROJECT_ID) &&
  Boolean(process.env.VITE_FIREBASE_APP_ID);
const firebaseEmulator = process.env.VITE_FIREBASE_USE_EMULATORS === 'true';
const functionsRegion = process.env.VITE_FIREBASE_FUNCTIONS_REGION || 'asia-northeast3';
const projectId = process.env.VITE_FIREBASE_PROJECT_ID || 'demo-classroom-court';
const authDomain = process.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
const authEmulatorHost = process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1';
const authEmulatorPort = process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT || '9099';

function contentSecurityPolicy(): string {
  const connect = ["'self'"];
  let scriptSrc = "'self'";
  const extra: string[] = [];

  if (qrEnabled) {
    scriptSrc +=
      ' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://apis.google.com';
    connect.push('https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/');
    const frame = [
      'https://www.google.com/recaptcha/',
      'https://recaptcha.google.com/recaptcha/',
      'https://accounts.google.com',
      `https://${authDomain}`,
      `https://${projectId}.firebaseapp.com`,
      `https://${projectId}.web.app`,
    ];
    if (firebaseEmulator) {
      const authEmulatorOrigin = `http://${authEmulatorHost}:${authEmulatorPort}`;
      connect.push(
        'http://127.0.0.1:8080',
        'http://127.0.0.1:5001',
        authEmulatorOrigin,
        'http://localhost:9099',
      );
      frame.push(authEmulatorOrigin, 'http://localhost:9099');
    } else {
      connect.push(
        `https://${functionsRegion}-${projectId}.cloudfunctions.net`,
        'https://firestore.googleapis.com',
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com',
        'https://www.googleapis.com',
        'https://firebaseinstallations.googleapis.com',
        'https://firebaseappcheck.googleapis.com',
        'https://content-firebaseappcheck.googleapis.com',
        'https://recaptchaenterprise.googleapis.com',
        `https://${authDomain}`,
        `https://${projectId}.firebaseapp.com`,
        `https://${projectId}.web.app`,
      );
    }
    extra.push(`frame-src ${[...new Set(frame)].join(' ')}`);
  }

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${qrEnabled ? [...new Set(connect)].join(' ') : "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...extra,
  ];
  return directives.join('; ');
}

export default defineConfig({
  base,
  plugins: [
    {
      name: 'classroom-court-csp',
      apply: 'build',
      transformIndexHtml() {
        return [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: contentSecurityPolicy(),
            },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: '교실 재판소',
        short_name: '교실 재판소',
        description:
          '생활 속 딜레마 사건을 읽고 30초 동안 판정한 뒤, 학급 분포와 양쪽 논거를 보며 5분 토론을 시작하는 교실 토론 앱',
        lang: 'ko',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#D40022',
        background_color: '#F1F2F3',
        categories: ['education'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // QR 전용 청크는 온라인에서만 쓰므로 첫 방문 선캐시에서 제외한다.
        globIgnores: ['**/firebase-room-*.js', '**/room-panel-*.js', '**/join-*.js'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    target: 'es2022',
    manifest: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  preview: {
    port: 4173,
    host: '127.0.0.1',
  },
});
