// @ts-nocheck -- numeric kernel over typed arrays; see note.ts.
// The fine source-filter note model for harsh, pulsed voices (rooks): port of scripts/birds/bird_sf.py (synth) and bird_ship.py (decode).
// A note is its measured spectrogram (512-point frames, hop 128: 86 Hz and 2.9 ms resolution, to 8 kHz, in 4 dB steps) plus a pitch track and the periodicity that
// say how to build the phase: a jittered pulse train below the periodic cut-off, noise above it. The measured magnitudes are forced on that excitation, and a few
// rounds of Griffin and Lim make the spectrogram consistent, which keeps the pulse texture and the comb of harmonics that a band envelope blurs away.
import { fft, gauss, half, mulberry32 } from './dsp';

export const SF_SR = 44100;
const NF = 512, HOP = 128, P = 2 * NF, RANGE = 80, NB = NF / 2 + 1;
/** Rounds of consistency. 30 reaches 0.97 to 0.99 on the unblurred texture score; 24 is nearly as good and costs about 100 ms a note. */
export const GL_ROUNDS = 24;
const FB = Float64Array.from({ length: NB }, (_, k) => (k * SF_SR) / NF);
const WIN = Float64Array.from({ length: NF }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NF));
const SUMW = WIN.reduce((a, b) => a + b, 0);

export interface SfNote { n: number; nfr: number; nbin: number; f0: Float64Array; h: Float64Array; fc: Float64Array; M: Float64Array }

/** Decode a note as packed by bird_ship.py. */
export function decodeSf(blob: Uint8Array): SfNote {
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const n = dv.getUint32(0, true), nfr = dv.getUint16(4, true), nbin = dv.getUint8(6), step = dv.getUint8(7) / 10, mmax = dv.getFloat32(8, true);
  const dec = 4, k = Math.ceil(nfr / dec);
  let o = 12;
  const f0c = new Float64Array(k), hc = new Float64Array(k), fcc = new Float64Array(k);
  for (let i = 0; i < k; i++) f0c[i] = half(dv.getUint16(o + 2 * i, true));
  o += 2 * k;
  for (let i = 0; i < k; i++) hc[i] = dv.getUint8(o + i) / 255;
  o += k;
  for (let i = 0; i < k; i++) fcc[i] = dv.getUint8(o + i) * 40;
  o += k;
  const up = (v: Float64Array): Float64Array => { const r = new Float64Array(nfr); for (let j = 0; j < nfr; j++) { const x = j / dec, lo = Math.floor(x); r[j] = lo >= k - 1 ? v[k - 1] : v[lo] * (1 - (x - lo)) + v[lo + 1] * (x - lo); } return r; };
  const M = new Float64Array(nbin * nfr);
  const q = new Int32Array(nbin);
  const lut = new Float64Array(256);
  for (let c = 1; c < 256; c++) lut[c] = mmax * 10 ** (((c - 1) * step - RANGE) / 20);
  for (let j = 0; j < nfr; j++) for (let b = 0; b < nbin; b++) { q[b] = (q[b] + dv.getUint8(o + j * nbin + b)) & 255; M[b * nfr + j] = lut[q[b]]; }
  return { n, nfr, nbin, f0: up(f0c), h: up(hc), fc: up(fcc), M };
}

export interface SfOptions { pitch?: number; seed?: number; rounds?: number }

/** Rebuild a note as samples at 44.1 kHz (the pulse train's jitter and the noise come from the seed). */
export function synthSf(a: SfNote, o: SfOptions = {}): Float32Array<ArrayBuffer> {
  const { n, nfr, nbin } = a, pitch = o.pitch ?? 1, rounds = o.rounds ?? GL_ROUNDS;
  const rnd = mulberry32(o.seed ?? 2);
  const tc0 = NF / 2 / SF_SR;
  const F0 = new Float64Array(n), jit = new Float64Array(n);
  for (let i = 0; i < n; i++) jit[i] = gauss(rnd);
  const cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + jit[i];
  for (let i = 0; i < n; i++) {
    const x = (i / SF_SR - tc0) / (HOP / SF_SR), lo = Math.floor(x);
    const f = x <= 0 ? a.f0[0] : x >= nfr - 1 ? a.f0[nfr - 1] : a.f0[lo] * (1 - (x - lo)) + a.f0[lo + 1] * (x - lo);
    const mav = (cs[Math.min(n, i + 110)] - cs[Math.max(0, i - 110)]) / 220;       // a 220-sample box: slight jitter, pulses are never exact
    F0[i] = f * pitch * (1 + 0.002 * mav * 15);
  }
  let fmin = Infinity;
  for (let i = 0; i < n; i++) fmin = Math.min(fmin, F0[i]);
  const kmax = Math.floor(8000 / Math.max(fmin, 100));
  const L = n + 2 * P;
  const pulse = new Float64Array(L), noise = new Float64Array(L);
  let ph = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    ph += F0[i] / SF_SR;
    let s = 0;
    for (let k = 1; k <= kmax; k++) if (k * F0[i] < 8000) s += Math.cos(2 * Math.PI * k * ph + ((0.9 * k * k) % 6.28)) / Math.sqrt(k);
    pulse[P + i] = s; ss += s * s;
  }
  const rms = Math.sqrt(ss / n) + 1e-12;
  for (let i = 0; i < n; i++) { pulse[P + i] /= rms; noise[P + i] = gauss(rnd); }
  const padF = P / HOP, nfr2 = nfr + 2 * padF;
  const colOf = (j: number): number => Math.min(Math.max(j - padF, 0), nfr - 1);
  const frames = Math.floor((L - NF) / HOP) + 1, k = Math.min(frames, nfr2);
  const pr = new Float64Array(NF), pi = new Float64Array(NF), nr = new Float64Array(NF), ni = new Float64Array(NF);
  const zr = new Float64Array(NF), zi = new Float64Array(NF);
  const out = new Float64Array(L), norm = new Float64Array(L);
  const force = (j: number, mix: boolean): void => {         // put the measured magnitude on this frame's spectrum (in zr, zi)
    const c = colOf(j);
    for (let b = 1; b <= nbin; b++) {
      const m = Math.hypot(zr[b], zi[b]) + 1e-12, g = (a.M[(b - 1) * nfr + c] * SUMW) / m;
      zr[b] *= g; zi[b] *= g;
    }
    zr[0] = 0; zi[0] = 0;
    for (let b = nbin + 1; b < NB; b++) { zr[b] = 0; zi[b] = 0; }
  };
  const overlapAdd = (): void => {
    for (let q = 1; q < NF / 2; q++) { zr[NF - q] = zr[q]; zi[NF - q] = -zi[q]; }
    zi[0] = 0; zi[NF / 2] = 0;
    fft(zr, zi, true);
  };
  // first pass: the excitation, per bin the pulse train below the periodic cut-off (weighted by the periodicity), noise elsewhere, then the magnitudes forced
  for (let j = 0; j < k; j++) {
    for (let i = 0; i < NF; i++) { pr[i] = pulse[j * HOP + i] * WIN[i]; pi[i] = 0; nr[i] = noise[j * HOP + i] * WIN[i]; ni[i] = 0; }
    fft(pr, pi); fft(nr, ni);
    const c = colOf(j), h = a.h[c], fc = Math.max(a.fc[c], 250);
    for (let q = 0; q < NB; q++) {
      const w = h / (1 + Math.exp((FB[q] - fc) / (0.12 * fc))), cc = Math.sqrt(1 - w * w);
      zr[q] = w * pr[q] + cc * nr[q]; zi[q] = w * pi[q] + cc * ni[q];
    }
    force(j, true);
    overlapAdd();
    for (let i = 0; i < NF; i++) { out[j * HOP + i] += (zr[i] / NF) * WIN[i]; norm[j * HOP + i] += WIN[i] * WIN[i]; }
  }
  const y = new Float64Array(L);
  const settle = (): void => { for (let i = 0; i < L; i++) y[i] = norm[i] > 1e-10 ? out[i] / norm[i] : 0; };
  settle();
  // rounds of consistency: re-analyse the result, put the measured magnitudes back on the new phases, rebuild
  for (let r = 0; r < rounds; r++) {
    out.fill(0); norm.fill(0);
    for (let j = 0; j < k; j++) {
      for (let i = 0; i < NF; i++) { zr[i] = y[j * HOP + i] * WIN[i]; zi[i] = 0; }
      fft(zr, zi);
      force(j, false);
      overlapAdd();
      for (let i = 0; i < NF; i++) { out[j * HOP + i] += (zr[i] / NF) * WIN[i]; norm[j * HOP + i] += WIN[i] * WIN[i]; }
    }
    settle();
  }
  const res = new Float32Array(n);
  for (let i = 0; i < n; i++) res[i] = y[P + i];
  return res;
}
