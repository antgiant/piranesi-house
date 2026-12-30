// @ts-nocheck -- numeric kernel over typed arrays; see note.ts.
// The source-filter note model for harsh, pulsed voices (rooks): port of scripts/birds/bird_sf.py (synth) and bird_ship.py (decode).
// A note is a pitch track, a periodicity and the highest periodic frequency per frame, and a 24-band envelope; synthesis shapes a jittered pulse train (below the
// periodic cut-off) and white noise (above it) to that envelope, frame by frame (512-point frames, hop 128), and overlap-adds.
import { fft, gauss, half, mulberry32 } from './dsp';

export const SF_SR = 44100;
const NF = 512, HOP = 128, P = 2 * NF, STEP = 1.5, RANGE = 90;
const EDGES = Float64Array.from({ length: 25 }, (_, i) => 150 * (10000 / 150) ** (i / 24));
const CENT = Float64Array.from({ length: 24 }, (_, i) => Math.sqrt(EDGES[i] * EDGES[i + 1]));
const NB = NF / 2 + 1;
const FB = Float64Array.from({ length: NB }, (_, k) => (k * SF_SR) / NF);
const VALID: number[] = [];                                    // bands that hold at least one bin: the lowest ones can be narrower than a bin
for (let b = 0; b < 24; b++) { let any = false; for (let k = 0; k < NB; k++) if (FB[k] >= EDGES[b] && FB[k] < EDGES[b + 1]) any = true; if (any) VALID.push(b); }
const BAND_OF = Int8Array.from({ length: NB }, (_, k) => { for (let b = 0; b < 24; b++) if (FB[k] >= EDGES[b] && FB[k] < EDGES[b + 1]) return b; return -1; });
const WIN = Float64Array.from({ length: NF }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NF));
const SUMW = WIN.reduce((a, b) => a + b, 0);

export interface SfNote { n: number; nfr: number; f0: Float64Array; h: Float64Array; fc: Float64Array; E: Float64Array }

/** Decode a note as packed by bird_ship.py. */
export function decodeSf(blob: Uint8Array): SfNote {
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const n = dv.getUint32(0, true), nfr = dv.getUint16(4, true), dec = dv.getUint8(6), emax = dv.getFloat32(7, true);
  const k = Math.ceil(nfr / dec);
  let o = 11;
  const f0c = new Float64Array(k), hc = new Float64Array(k), fcc = new Float64Array(k);
  for (let i = 0; i < k; i++) f0c[i] = half(dv.getUint16(o + 2 * i, true));
  o += 2 * k;
  for (let i = 0; i < k; i++) hc[i] = dv.getUint8(o + i) / 255;
  o += k;
  for (let i = 0; i < k; i++) fcc[i] = dv.getUint8(o + i) * 40;
  o += k;
  const up = (v: Float64Array): Float64Array => { const r = new Float64Array(nfr); for (let j = 0; j < nfr; j++) { const x = j / dec, lo = Math.floor(x); r[j] = lo >= k - 1 ? v[k - 1] : v[lo] * (1 - (x - lo)) + v[lo + 1] * (x - lo); } return r; };
  const E = new Float64Array(24 * nfr);
  for (let b = 0; b < 24; b++) {
    const db = new Float64Array(k);
    for (let i = 0; i < k; i++) { const q = dv.getUint8(o + b * k + i); db[i] = q === 0 ? -240 : 20 * Math.log10(emax) + (q - 1) * STEP - RANGE; }
    for (let j = 0; j < nfr; j++) {
      const x = j / dec, lo = Math.floor(x);
      const d = lo >= k - 1 ? db[k - 1] : db[lo] * (1 - (x - lo)) + db[lo + 1] * (x - lo);
      const a = 10 ** (d / 20);
      E[b * nfr + j] = a < 1e-11 ? 0 : a;
    }
  }
  return { n, nfr, f0: up(f0c), h: up(hc), fc: up(fcc), E };
}

export interface SfOptions { pitch?: number; seed?: number }

/** Rebuild a note as samples at 44.1 kHz (the pulse train's own jitter and the noise come from the seed). */
export function synthSf(a: SfNote, o: SfOptions = {}): Float32Array<ArrayBuffer> {
  const { n, nfr } = a, pitch = o.pitch ?? 1;
  const rnd = mulberry32(o.seed ?? 2);
  const tc = (j: number): number => (NF / 2 + j * HOP) / SF_SR;
  const F0 = new Float64Array(n), jit = new Float64Array(n);
  for (let i = 0; i < n; i++) jit[i] = gauss(rnd);
  const W = 220, cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + jit[i];
  for (let i = 0; i < n; i++) {
    const x = (i / SF_SR - tc(0)) / (HOP / SF_SR);
    const lo = Math.floor(x);
    const f = x <= 0 ? a.f0[0] : x >= nfr - 1 ? a.f0[nfr - 1] : a.f0[lo] * (1 - (x - lo)) + a.f0[lo + 1] * (x - lo);
    const lo_i = Math.max(0, i - 110), hi_i = Math.min(n, i + 110);
    const mav = (cs[hi_i] - cs[lo_i]) / W;                      // 'same' convolution with a 220-sample box (the ends see zeros beyond)
    F0[i] = f * pitch * (1 + 0.002 * mav * 15);
  }
  let fmin = Infinity;
  for (let i = 0; i < n; i++) fmin = Math.min(fmin, F0[i]);
  const kmax = Math.floor(8000 / Math.max(fmin, 100));
  const pulse = new Float64Array(n + 2 * P), noise = new Float64Array(n + 2 * P);
  let ph = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    ph += F0[i] / SF_SR;
    let s = 0;
    for (let k = 1; k <= kmax; k++) if (k * F0[i] < 8000) s += Math.cos(2 * Math.PI * k * ph + ((0.9 * k * k) % 6.28)) / Math.sqrt(k);
    pulse[P + i] = s; ss += s * s;
  }
  const rms = Math.sqrt(ss / n) + 1e-12;
  for (let i = 0; i < n; i++) { pulse[P + i] /= rms; noise[P + i] = gauss(rnd); }
  const padFrames = P / HOP, nfr2 = nfr + 2 * padFrames;
  const col = (v: Float64Array, row: number, j: number): number => v[row * nfr + Math.min(Math.max(j - padFrames, 0), nfr - 1)];
  const frames = Math.floor((n + 2 * P - NF) / HOP) + 1, k = Math.min(frames, nfr2);
  const out = new Float64Array(n + 2 * P), norm = new Float64Array(n + 2 * P);
  const pr = new Float64Array(NF), pi = new Float64Array(NF), nr = new Float64Array(NF), ni = new Float64Array(NF);
  const zr = new Float64Array(NF), zi = new Float64Array(NF), eb = new Float64Array(24), lcv = VALID.map((b) => Math.log(CENT[b])), lr = new Float64Array(VALID.length);
  for (let j = 0; j < k; j++) {
    for (let i = 0; i < NF; i++) { pr[i] = pulse[j * HOP + i] * WIN[i]; pi[i] = 0; nr[i] = noise[j * HOP + i] * WIN[i]; ni[i] = 0; }
    fft(pr, pi); fft(nr, ni);
    const h = col(a.h, 0, j), fc = Math.max(col(a.fc, 0, j), 250);
    eb.fill(0);
    for (let q = 0; q < NB; q++) {
      const w = h / (1 + Math.exp((FB[q] - fc) / (0.12 * fc))), c = Math.sqrt(1 - w * w);
      zr[q] = w * pr[q] + c * nr[q]; zi[q] = w * pi[q] + c * ni[q];
      const b = BAND_OF[q];
      if (b >= 0) eb[b] += (zr[q] * zr[q] + zi[q] * zi[q]) / (SUMW * SUMW);
    }
    for (let v = 0; v < VALID.length; v++) { const b = VALID[v]; lr[v] = Math.log(Math.max(col(a.E, b, j) / Math.sqrt(eb[b] + 1e-18), 1e-9)); }
    for (let q = 0; q < NB; q++) {
      let g = 0;
      if (FB[q] >= EDGES[0] && FB[q] < EDGES[24]) {
        const lf = Math.log(Math.max(FB[q], 1));
        if (lf <= lcv[0]) g = lf < lcv[0] ? 0 : Math.exp(lr[0]);
        else if (lf >= lcv[lcv.length - 1]) g = lf > lcv[lcv.length - 1] ? 0 : Math.exp(lr[lr.length - 1]);
        else { let v = 1; while (lcv[v] < lf) v++; const t = (lf - lcv[v - 1]) / (lcv[v] - lcv[v - 1]); g = Math.exp(lr[v - 1] * (1 - t) + lr[v] * t); }
      }
      zr[q] *= g; zi[q] *= g;
    }
    for (let q = 1; q < NF / 2; q++) { zr[NF - q] = zr[q]; zi[NF - q] = -zi[q]; }
    zi[0] = 0; zi[NF / 2] = 0;
    fft(zr, zi, true);
    for (let i = 0; i < NF; i++) { out[j * HOP + i] += (zr[i] / NF) * WIN[i]; norm[j * HOP + i] += WIN[i] * WIN[i]; }
  }
  const res = new Float32Array(n);
  for (let i = 0; i < n; i++) { const m = norm[P + i]; res[i] = m > 1e-10 ? out[P + i] / m : 0; }
  return res;
}
