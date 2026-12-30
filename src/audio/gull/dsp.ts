// @ts-nocheck -- numeric kernels over typed arrays whose indices are in range by construction; the repo-wide noUncheckedIndexedAccess would need a non-null assertion on nearly every access.
// Small DSP helpers for the gull voices: a seeded random source, 16-bit float decoding, and a radix-2 FFT.

/** A small seeded generator (mulberry32): the same seed gives the same notes, so calls can be tested. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One standard normal value from two uniform ones. */
export function gauss(rnd: () => number): number {
  const u = Math.max(rnd(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
}

/** IEEE half-precision (as numpy's float16) to a number. */
export function half(u: number): number {
  const s = u & 0x8000 ? -1 : 1, e = (u >> 10) & 31, f = u & 1023;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + f / 1024);
}

const tables = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>();
function table(n: number) {
  let t = tables.get(n);
  if (!t) {
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    t = { cos, sin, rev };
    tables.set(n, t);
  }
  return t;
}

/** In-place complex FFT of length n (a power of two). inverse = true gives the unscaled inverse (divide by n yourself). */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length, { cos, sin, rev } = table(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { const a = re[i]; re[i] = re[j]; re[j] = a; const b = im[i]; im[i] = im[j]; im[j] = b; } }
  for (let size = 2; size <= n; size <<= 1) {
    const hs = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < hs; j++, k += step) {
        const wr = cos[k], wi = inverse ? sin[k] : -sin[k];
        const a = i + j, b = a + hs;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
