import { readFileSync, existsSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const manifestPath = path.join(dist, '.vite', 'manifest.json');

if (!existsSync(manifestPath)) {
  console.error('dist/.vite/manifest.json이 없습니다. 먼저 npm run build를 실행해 주세요.');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const files = new Map();

function add(rel) {
  if (!rel) return;
  const clean = rel.replace(/^\//, '');
  if (files.has(clean)) return;
  const full = path.join(dist, clean);
  if (existsSync(full)) files.set(clean, statSync(full).size);
}

add('index.html');
for (const entry of Object.values(manifest)) {
  if (!entry || typeof entry !== 'object') continue;
  if (entry.isEntry) {
    add(entry.file);
    for (const css of entry.css ?? []) add(css);
    for (const asset of entry.assets ?? []) {
      if (String(asset).endsWith('.css')) add(asset);
    }
  }
}

let rawTotal = 0;
let gzipTotal = 0;
for (const [rel, size] of files) {
  const full = path.join(dist, rel);
  const gzipSize = gzipSync(readFileSync(full), { level: 9 }).length;
  rawTotal += size;
  gzipTotal += gzipSize;
  console.log(`${rel.padEnd(42)} ${(size / 1024).toFixed(1).padStart(7)} KB  →  ${(gzipSize / 1024).toFixed(1).padStart(6)} KB gzip`);
}

const limit = 200 * 1024;
console.log(`\n초기 전송량(gzip): ${(gzipTotal / 1024).toFixed(1)} KB / 200 KB (원본 ${(rawTotal / 1024).toFixed(1)} KB)`);
if (gzipTotal > limit) {
  console.error('초기 전송량이 200KB(gzip)를 넘었습니다.');
  process.exit(1);
}
console.log('번들 예산 통과');
