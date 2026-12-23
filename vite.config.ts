import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const base = process.env.BASE_PATH || '/';
const qrEnabled =
  process.env.VITE_ENABLE_QR === 'true' &&
  Boolean(process.env.VITE_SUPABASE_URL) &&
  Boolean(process.env.VITE_SUPABASE_ANON_KEY);

function contentSecurityPolicy(): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  if (qrEnabled && process.env.VITE_SUPABASE_URL) {
    try {
      const url = new URL(process.env.VITE_SUPABASE_URL);
      const wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const index = directives.indexOf("connect-src 'self'");
      directives[index] = `connect-src 'self' ${url.origin} ${wsProtocol}//${url.host}`;
    } catch {
      // A malformed URL leaves the strict same-origin policy in place.
    }
  } else {
    const index = directives.indexOf("connect-src 'self'");
    directives[index] = "connect-src 'none'";
  }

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
