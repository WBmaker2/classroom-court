/**
 * 문자열의 SHA-256 값을 소문자 16진수로 돌려준다.
 * Web Crypto(`crypto.subtle`)는 비동기라서, 화면을 그리면서 바로 비교해야 하는 곳에 쓴다.
 */
const K = new Uint32Array(64);
const INITIAL = new Uint32Array(8);

// 소수의 세제곱근·제곱근 소수부 앞 32비트로 표준 상수를 만든다.
for (let candidate = 2, found = 0; found < 64; candidate += 1) {
  let prime = true;
  for (let d = 2; d * d <= candidate; d += 1) {
    if (candidate % d === 0) {
      prime = false;
      break;
    }
  }
  if (!prime) continue;
  if (found < 8) INITIAL[found] = (Math.sqrt(candidate) % 1) * 2 ** 32;
  K[found] = (Math.cbrt(candidate) % 1) * 2 ** 32;
  found += 1;
}

const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

export function sha256Hex(text: string): string {
  const input = new TextEncoder().encode(text);
  const data = new Uint8Array((((input.length + 8) >> 6) + 1) * 64);
  data.set(input);
  data[input.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(data.length - 8, Math.floor(input.length / 2 ** 29));
  view.setUint32(data.length - 4, (input.length << 3) >>> 0);

  const state = Uint32Array.from(INITIAL);
  const w = new Uint32Array(64);
  const at = (list: Uint32Array, index: number): number => list[index] as number;

  for (let offset = 0; offset < data.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const a = at(w, i - 15);
      const b = at(w, i - 2);
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = at(w, i - 16) + s0 + at(w, i - 7) + s1;
    }
    const v = Uint32Array.from(state);
    for (let i = 0; i < 64; i += 1) {
      const a = at(v, 0);
      const e = at(v, 4);
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & at(v, 5)) ^ (~e & at(v, 6));
      const t1 = at(v, 7) + s1 + ch + at(K, i) + at(w, i);
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & at(v, 1)) ^ (a & at(v, 2)) ^ (at(v, 1) & at(v, 2));
      v.copyWithin(1, 0, 7);
      v[4] = at(v, 4) + t1;
      v[0] = t1 + s0 + maj;
    }
    for (let i = 0; i < 8; i += 1) state[i] = at(state, i) + at(v, i);
  }
  return Array.from(state, (word) => word.toString(16).padStart(8, '0')).join('');
}
