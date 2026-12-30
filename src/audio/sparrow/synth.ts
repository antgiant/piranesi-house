// A house sparrow built from a description rather than from recordings (owner's brief, design/birds-restart.md step 10): a compact, modular vocabulary of one song unit
// (the cheep) and a handful of calls made of frequency sweeps, harmonic warbles and broadband noise bursts. Everything is generated at 44.1 kHz from a seeded random source.
import { gauss, mulberry32 } from '../gull/dsp';

export const SPARROW_SR = 44100;
export type SparrowCall = 'cheep' | 'social' | 'eating' | 'chur' | 'chatter' | 'alarm' | 'begging';
export const SPARROW_CALLS: readonly SparrowCall[] = ['cheep', 'social', 'eating', 'chur', 'chatter', 'alarm', 'begging'];
type Rnd = () => number;
const SR = SPARROW_SR, TAU = 2 * Math.PI;
const U = (r: Rnd, a: number, b: number): number => a + (b - a) * r();

/** A pitch contour as [seconds, Hz] points, joined by raised-cosine (smooth) steps. */
type Contour = [number, number][];
function contourAt(c: Contour, t: number): number {
  if (t <= c[0]![0]) return c[0]![1];
  for (let i = 1; i < c.length; i++) {
    const [t1, f1] = c[i]!;
    if (t <= t1) { const [t0, f0] = c[i - 1]!; const u = (t - t0) / Math.max(t1 - t0, 1e-6); const s = 0.5 - 0.5 * Math.cos(Math.PI * u); return f0 * (1 - s) + f1 * s; }
  }
  return c[c.length - 1]![1];
}

/** A tonal note: a sine with a light second and third harmonic, following a contour, with optional vibrato (the warble) and a per-segment loudness. */
function tone(dur: number, contour: Contour, o: { amp?: [number, number][]; vibHz?: number; vibDepth?: number; h2?: number; h3?: number; attack?: number; release?: number; rough?: number }, r: Rnd): Float32Array {
  const n = Math.round(dur * SR), y = new Float32Array(n);
  const h2 = o.h2 ?? 0.25, h3 = o.h3 ?? 0.08, at = o.attack ?? 0.004, rel = o.release ?? 0.012, vib = o.vibHz ?? 0, vd = o.vibDepth ?? 0, ph0 = r() * TAU, vph = r() * TAU, rough = o.rough ?? 0;
  const amps = o.amp ?? [[0, 1], [dur, 1]];
  let ph = ph0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let f = contourAt(contour, t);
    if (vib) f *= 1 + vd * Math.sin(TAU * vib * t + vph) * (0.7 + 0.3 * Math.sin(TAU * 7.3 * t));      // a fast, slightly irregular vibrato
    if (rough) f *= 1 + rough * Math.sin(TAU * 83 * t);
    ph += (TAU * f) / SR;
    let s = Math.sin(ph) + h2 * Math.sin(2 * ph + 0.4) + h3 * Math.sin(3 * ph);
    if (rough) s *= 1 - 0.5 * rough * 6 * (0.5 + 0.5 * Math.sin(TAU * 83 * t));
    let a = amps[amps.length - 1]![1];
    for (let k = 1; k < amps.length; k++) if (t <= amps[k]![0]) { const [t0, a0] = amps[k - 1]!, [t1, a1] = amps[k]!; const u = (t - t0) / Math.max(t1 - t0, 1e-6); a = a0 + (a1 - a0) * u; break; }
    const e = Math.min(1, t / at) * Math.min(1, (dur - t) / rel);
    y[i] = s * a * Math.max(e, 0) * 0.5;
  }
  return y;
}

/** A second-order band-pass (constant skirt gain). */
function bandpass(x: Float32Array, f: number, q: number): Float32Array {
  const w = (TAU * f) / SR, al = Math.sin(w) / (2 * q), b0 = al, b2 = -al, a0 = 1 + al, a1 = -2 * Math.cos(w), a2 = 1 - al;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i]! + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** Two one-pole low-passes in a row (12 dB an octave): takes the hiss off above fc. */
function lowpass(x: Float32Array, fc: number): Float32Array {
  const a = Math.exp((-TAU * fc) / SR), y = new Float32Array(x.length);
  let p = 0, q = 0;
  for (let i = 0; i < x.length; i++) { p = a * p + (1 - a) * x[i]!; q = a * q + (1 - a) * p; y[i] = q; }
  return y;
}
/** Scale a call so its loud moments (99.5th percentile) sit at `peak`: calls of every kind are made equally loud, and the game sets how loud a bird is by distance. */
function level(x: Float32Array, peak: number): Float32Array {
  const a = Float32Array.from(x, Math.abs).sort(), p = a[Math.floor(a.length * 0.995)] ?? 1;
  const g = peak / Math.max(p, 1e-6);
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * g;
  return x;
}
function noise(n: number, r: Rnd): Float32Array { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = gauss(r); return y; }
const add = (dst: Float32Array, src: Float32Array, at: number, g = 1): void => { const o = Math.round(at * SR); for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i] = (dst[o + i] ?? 0) + src[i]! * g; };
/** Raised-cosine pulses at a rate (0 between them): a rattle or a buzz. */
const pulseAM = (t: number, rate: number, duty: number): number => { const u = (t * rate) % 1; return u < duty ? 0.5 - 0.5 * Math.cos((TAU * u) / duty) : 0; };

// ---- the units ------------------------------------------------------------------------------------------------

/** The cheep: about 160 ms, three linked sweeps (up, down, up-and-back), the first loudest, 2.1 to 3.7 kHz. */
export function cheep(r: Rnd, pitch = 1): Float32Array {
  const d = U(r, 0.13, 0.2), k = pitch * U(r, 0.94, 1.06);
  const c: Contour = [[0, 2200 * k], [0.3 * d, 3600 * k * U(r, 0.96, 1.04)], [0.58 * d, 2400 * k], [0.8 * d, 2900 * k * U(r, 0.95, 1.05)], [d, 2150 * k]];
  return tone(d, c, { amp: [[0, 1], [0.35 * d, 1], [0.6 * d, 0.55], [d, 0.4]], h2: 0.22, h3: 0.07 }, r);
}
/** A soft contact chirp: shorter and relaxed, a warbling pitch, 1.5 to 6 kHz. */
export function social(r: Rnd, pitch = 1): Float32Array {
  const d = U(r, 0.07, 0.15), k = pitch * U(r, 0.8, 1.25), top = U(r, 3200, 5200) * k;
  const c: Contour = [[0, U(r, 1900, 2600) * k], [0.4 * d, top], [d, U(r, 2200, 3200) * k]];
  return tone(d, c, { vibHz: U(r, 28, 48), vibDepth: U(r, 0.02, 0.05), h2: 0.18, h3: 0.05, amp: [[0, 0.8], [0.4 * d, 1], [d, 0.5]] }, r);
}
/** The eating chirp: a two-part chirp of about 180 ms, a dominant downsweep and then a minor up and down, with clear overtones. */
export function eating(r: Rnd, pitch = 1): Float32Array {
  const k = pitch * U(r, 0.93, 1.08), d = U(r, 0.15, 0.21);
  const c: Contour = [[0, 4300 * k], [0.4 * d, 2300 * k], [0.55 * d, 2000 * k], [0.78 * d, 2900 * k * U(r, 0.95, 1.05)], [d, 2300 * k]];
  return tone(d, c, { amp: [[0, 1], [0.45 * d, 0.9], [0.6 * d, 0.35], [d, 0.3]], h2: 0.5, h3: 0.25 }, r);
}
/** One rattle syllable, as measured on real house sparrow scolds and alarms: 35 to 55 ms, a rough harmonic stack (f0 about 1.1 to 1.7 kHz, rising then falling a little) mixed with noise,
 * its energy 2 to 7 kHz (peak 3 to 5 kHz, down 15 to 20 dB by 8 kHz, nothing below 1.5 kHz), loudest early and fading. */
function syllable(r: Rnd, f0: number, dur: number, rough = 0.5): Float32Array {
  const n = Math.round(dur * SR), y = new Float32Array(n), nz = noise(n, r);
  const nh = Math.floor(8000 / f0), ph = Array.from({ length: nh }, () => r() * TAU), wob = r() * TAU;
  const peak = U(r, 3200, 4800), up = U(r, 0.08, 0.2), top = U(r, 0.25, 0.4);
  let base = 0;
  const amp = (f: number): number => { const o = Math.log2(f / peak); return Math.exp(-(o * o) / 0.9) * (f < 1500 ? Math.max(0, (f - 900) / 600) : 1) * (f > 5800 ? Math.exp(-(f - 5800) / 650) : 1); };
  const ha = Array.from({ length: nh }, (_, i) => amp((i + 1) * f0) * (0.6 + 0.8 * r()));
  for (let i = 0; i < n; i++) {
    const t = i / SR, u = t / dur;
    const bend = 1 + up * (u < top ? u / top : 1 - 0.8 * ((u - top) / (1 - top))) + 0.02 * Math.sin(TAU * 60 * t + wob);
    base += (TAU * f0 * bend) / SR;
    let v = 0;
    for (let h = 0; h < nh; h++) v += ha[h]! * Math.sin((h + 1) * base + ph[h]!) * (1 - rough * 0.8 * (0.5 + 0.5 * Math.sin(TAU * (240 + 40 * h) * t + ph[h]!)));
    y[i] = v;
  }
  const hiss = bandpass(bandpass(nz, peak, 1.4), peak * 0.9, 1.4);
  const rise = 0.004 + 0.004 * r();
  for (let i = 0; i < n; i++) { const t = i / SR; y[i] = (y[i]! * 0.45 + hiss[i]! * rough * 0.9) * Math.min(1, t / rise) * Math.exp(-2.2 * (t / dur)) * Math.min(1, (dur - t) / 0.006); }
  return y;
}
/** A run of syllables at a rate (per second) with irregular spacing and uneven loudness (measured: spacing and level each vary by about a third). */
function rattle(r: Rnd, count: number, rate: number, f0: number, rough: number, drift = 0): Float32Array {
  const iv = Array.from({ length: count }, (_, i) => (1 / (rate * (1 + drift * (i / Math.max(1, count - 1) - 0.5)))) * U(r, 0.75, 1.25));
  const total = iv.reduce((a, b) => a + b, 0) + 0.1, y = new Float32Array(Math.round(total * SR));
  let t = 0;
  for (let i = 0; i < count; i++) {
    const d = U(r, 0.035, 0.055), lv = U(r, 0.5, 1.1);
    add(y, syllable(r, f0 * U(r, 0.92, 1.1), d, rough), t, lv);
    t += iv[i]!;
  }
  return y;
}
/** The scold (chur): a long, dense rattle, one to three seconds of 12 to 16 syllables a second, sometimes drifting faster or slower. */
export function chur(r: Rnd, pitch = 1): Float32Array {
  const secs = U(r, 1, 3), rate = U(r, 12, 16);
  return lowpass(rattle(r, Math.round(secs * rate), rate, 1150 * pitch * U(r, 0.92, 1.1), U(r, 0.55, 0.8), U(r, -0.3, 0.3)), 8500);
}
/** The chatter: shorter runs, a little higher and cleaner, between half a second and a second and a half, the female's scold at a rival. */
export function chatter(r: Rnd, pitch = 1): Float32Array {
  const secs = U(r, 0.5, 1.5), rate = U(r, 12, 17);
  return lowpass(rattle(r, Math.max(4, Math.round(secs * rate)), rate, 1500 * pitch * U(r, 0.9, 1.1), U(r, 0.4, 0.65), U(r, -0.25, 0.25)), 8500);
}
/** The alarm: either a short rattle (4 to 10 syllables at 17 to 21 a second, 0.2 to 0.45 s) or the long rough "tzeew" (a hook down from 4.5 kHz to a held 3.3 kHz, falling at the end, with a noisy overtone stack). */
export function alarm(r: Rnd, pitch = 1): Float32Array {
  if (r() < 0.65) return lowpass(rattle(r, 4 + Math.floor(r() * 7), U(r, 17, 21), 1350 * pitch * U(r, 0.9, 1.1), U(r, 0.45, 0.7)), 8500);
  const d = U(r, 0.18, 0.3), k = pitch * U(r, 0.93, 1.07), n = Math.round(d * SR), y = new Float32Array(n);
  const c: Contour = [[0, 4600 * k], [0.12 * d, 3500 * k], [0.7 * d, 3300 * k], [d, 2500 * k]], nz = bandpass(bandpass(noise(n, r), 4800 * k, 1.5), 4800 * k, 1.5);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; ph += (TAU * contourAt(c, t)) / SR;
    const ru = 1 - 0.55 * (0.5 + 0.5 * Math.sin(TAU * (150 + 60 * Math.sin(TAU * 9 * t)) * t));
    y[i] = (ru * Math.sin(ph + 0.25 * Math.sin(TAU * 310 * t)) + 0.3 * Math.sin(2 * ph + 1) * ru + 0.1 * Math.sin(3 * ph + 2) * ru + 0.12 * nz[i]! * 4) * Math.min(1, t / 0.006) * Math.min(1, (d - t) / 0.03);
  }
  return lowpass(y, 7500);
}
/** The juvenile begging call: a repetitive, buzzy cheep that speeds up and gets louder (urgency). */
export function begging(r: Rnd, pitch = 1, urgency = 0.5): Float32Array {
  const n = 5 + Math.floor(r() * 6), k = pitch * U(r, 0.92, 1.08), rate = 3.5 + 4 * urgency + U(r, -0.3, 0.3), y = new Float32Array(Math.round(((n + 1) / rate + 0.1) * SR));
  for (let i = 0; i < n; i++) {
    const d = U(r, 0.06, 0.1), f = 3000 * k * (1 + 0.05 * urgency);
    add(y, tone(d, [[0, f * 0.92], [0.4 * d, f * 1.08], [d, f * 0.9]], { rough: 0.05 + 0.05 * urgency, h2: 0.45, h3: 0.25, amp: [[0, 0.8], [0.3 * d, 1], [d, 0.6]] }, r), i / (rate * (1 + 0.04 * i * urgency)), (0.55 + 0.45 * (i / n)) * (0.7 + 0.5 * urgency));
  }
  return y;
}

/** Every call at the same loudness (peak 0.22, as the other birds'), the scold and the alarm a little stronger. */
export function makeCall(kind: SparrowCall, r: Rnd, pitch = 1, urgency = 0.5): Float32Array {
  return level(rawCall(kind, r, pitch, urgency), kind === 'chur' || kind === 'alarm' ? 0.3 : 0.22);
}
function rawCall(kind: SparrowCall, r: Rnd, pitch: number, urgency: number): Float32Array {
  switch (kind) {
    case 'cheep': return cheep(r, pitch);
    case 'social': return social(r, pitch);
    case 'eating': return eating(r, pitch);
    case 'chur': return chur(r, pitch);
    case 'chatter': return chatter(r, pitch);
    case 'alarm': return alarm(r, pitch);
    case 'begging': return begging(r, pitch, urgency);
  }
}

// ---- behaviour ------------------------------------------------------------------------------------------------

export interface SparrowEvent { at: number; kind: SparrowCall; samples: Float32Array }
/** A song bout, timed as measured on real recordings (XC1103781, 1088280, 239375, 1138674): a single bird repeats the cheep at its own steady tempo (0.4 to 0.9 s; spacing varies by only 13 to 19 %,
 * no drift), the loudness ramps slowly up and down (note to note about 15 %), a fifth of the cheeps are followed by a quick second cheep 0.09 to 0.16 s later, and a run of 5 to 14 ends in a pause of 1.5 to 4 s.
 * One bird in four sings in pairs instead: two cheeps 0.1 to 0.16 s apart, then an irregular pause of 0.4 to 3 s. */
export function songBout(seed: number, n = 16, pitch = 1): SparrowEvent[] {
  const r = mulberry32(seed), out: SparrowEvent[] = [], pairs = r() < 0.25, tempo = U(r, 0.4, 0.9), doublet = U(r, 0.1, 0.25);
  let t = 0, run = 0, runLen = 5 + Math.floor(r() * 10), ramp = r() * TAU;
  const cheepAt = (at: number, g: number): void => { out.push({ at, kind: 'cheep', samples: level(cheep(r, pitch * (1 + 0.015 * gauss(r))), 0.22 * g) }); };
  while (out.length < n) {
    const g = Math.max(0.4, 1 + 0.25 * Math.sin(ramp) + 0.12 * gauss(r)); ramp += 0.35;
    if (pairs) {
      cheepAt(t, g); cheepAt(t + U(r, 0.1, 0.16), g * U(r, 0.8, 1));
      t += U(r, 0.4, 3);
      continue;
    }
    cheepAt(t, g);
    if (r() < doublet) cheepAt(t + U(r, 0.09, 0.16), g * U(r, 0.7, 0.95));
    run++;
    if (run >= runLen) { run = 0; runLen = 5 + Math.floor(r() * 10); t += U(r, 1.5, 4); } else t += tempo * (1 + 0.15 * gauss(r));
  }
  return out;
}
/** Contact chatter of a resting or foraging group: short, irregular runs of soft chirps with the odd eating chirp. */
export function contactBout(seed: number, secs = 12, pitch = 1): SparrowEvent[] {
  const r = mulberry32(seed), out: SparrowEvent[] = [];
  let t = U(r, 0, 0.4);
  while (t < secs) {
    const run = 1 + Math.floor(r() * 4);
    for (let i = 0; i < run; i++) {
      const eat = r() < 0.16;
      out.push({ at: t, kind: eat ? 'eating' : 'social', samples: level(eat ? eating(r, pitch) : social(r, pitch * U(r, 0.9, 1.1)), 0.22) });
      t += U(r, 0.11, 0.3);
    }
    t += U(r, 0.5, 2.2);
  }
  return out;
}
/** A quarrel: scolding churs, a chatter, and a few cheeps. */
export function quarrel(seed: number, secs = 8): SparrowEvent[] {
  const r = mulberry32(seed), out: SparrowEvent[] = [];
  let t = 0;
  while (t < secs) {
    const k = r() < 0.5 ? 'chur' : r() < 0.6 ? 'chatter' : 'cheep';
    const s = makeCall(k, r, U(r, 0.92, 1.1));
    out.push({ at: t, kind: k, samples: s });
    t += s.length / SR + U(r, 0.1, 0.6);
  }
  return out;
}
