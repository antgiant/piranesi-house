// A gull's behaviour: which kind of call, which notes in what order, and when. The notes themselves come from the shipped library (library.ts, note.ts).
// What this takes from the measurements (design/birds-restart.md): a long call's rhythm is a real train's own gaps, opening and ending notes are drawn by
// class; short calls are bouts of notes with real gaps; each note follows the last by closeness in length, pitch and loudness (neighbours in real calls
// are alike); pitch, level and timing drift slowly rather than jittering.
import type { CallKind, GullLibrary, LibNote } from './library';
import { SR, synthNote, type Recipe } from './note';
import { gauss, mulberry32 } from './dsp';

/** The situations that set how often each kind of call is used (the weights are from the flock model in scripts/birds/gull_flock.py). */
export type GullSituation = 'flying' | 'nesting' | 'beach' | 'juvenile';
export const MIX: Record<GullSituation, Record<string, number>> = {
  flying: { yow: 0.25, beg: 0.22, flight: 0.18, kek: 0.12, mew: 0.18, alarm: 0.05 },
  nesting: { yow: 0.20, beg: 0.12, kek: 0.10, mew: 0.30, long: 0.14, alarm: 0.14 },
  beach: { yow: 0.28, beg: 0.30, kek: 0.10, mew: 0.20, long: 0.05, flight: 0.05, alarm: 0.02 },
  juvenile: { beg: 0.62, yow: 0.20, mew: 0.18 },
};
/** How many notes a bout of each short kind has, [lowest, highest]. */
const BOUT: Record<string, [number, number]> = { caw: [1, 3], long: [9, 17], yow: [1, 3], kek: [3, 5], mew: [1, 4], beg: [3, 8], flight: [1, 3], alarm: [2, 5] };

export interface PlannedNote { note: LibNote; at: number; pitch: number; gain: number }
export interface CallPlan { kind: CallKind; notes: PlannedNote[]; duration: number }

const feat = (n: LibNote): [number, number, number] => [Math.log(n.dur) / 0.45, Math.log(n.f0) / 0.12, n.toneDb / 5];
const dist = (a: LibNote, b: LibNote): number => { const p = feat(a), q = feat(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

function weighted<T>(items: T[], w: (t: T) => number, rnd: () => number): T {
  let tot = 0;
  for (const i of items) tot += w(i);
  let r = rnd() * tot;
  for (const i of items) { r -= w(i); if (r <= 0) return i; }
  return items[items.length - 1] as T;
}

/** Choose the kind of the next call for a situation (undefined if the library has none of the wanted kinds). */
export function chooseKind(lib: GullLibrary, mix: Record<string, number>, rnd: () => number): CallKind | undefined {
  const have = new Set(lib.voices.map((v) => v.kind));
  const opts = Object.entries(mix).filter(([k]) => have.has(k));
  if (!opts.length) return undefined;
  return weighted(opts, (o) => o[1], rnd)[0];
}

/** Plan one call of a kind: its notes, when each starts (seconds from the call's start), and how far each is moved in pitch and level. */
export function planCall(lib: GullLibrary, kind: CallKind, rnd: () => number, bout?: [number, number], longKind: string | readonly string[] = 'long', arousal?: number, afterEnd: readonly string[] = [], varied = false): CallPlan | undefined {
  // kinds whose notes are played in order (opening, middle, ending) with their real gaps in order; and kinds whose gaps are the silence after a note ends (not the time between starts)
  const ordered = typeof longKind === 'string' ? kind === longKind : longKind.includes(kind);
  const voices = lib.voices.filter((v) => v.kind === kind);
  if (!voices.length) return undefined;
  // A bird with one call (the rook) says it at every length, and the length follows how stirred the colony is (0 calm .. 1 alarmed): calm, mid-length and sometimes long and drawn out, one or two at a time;
  // stirred, short and clipped, in bursts of up to five, closer together.
  const calm = arousal === undefined ? 0 : Math.min(1, Math.max(0, arousal));
  const longOne = arousal !== undefined && calm < 0.3 && rnd() < 0.18;
  const target = arousal === undefined ? 0 : (longOne ? 0.8 : Math.exp(Math.log(0.55) + (Math.log(0.14) - Math.log(0.55)) * calm)) * Math.exp(0.2 * gauss(rnd));
  const near = (n: LibNote): number => (arousal === undefined ? 1 : Math.exp(-((Math.log(n.dur / target) / 0.45) ** 2) / 2) + 0.03);
  // the bird is chosen by who has notes near the wanted length (a bird with only long caws cannot clip one)
  const voice = arousal === undefined ? voices[Math.floor(rnd() * voices.length)] as (typeof voices)[number] : weighted(voices, (v) => 0.05 + lib.notes.filter((n) => n.voice === v.id).reduce((a, n) => a + near(n), 0), rnd);
  const pool = lib.notes.filter((n) => n.voice === voice.id);
  if (!pool.length) return undefined;
  const [lo, hi] = bout ?? BOUT[kind] ?? [1, 3];
  const rhythm = voice.rhythms.length ? (voice.rhythms[Math.floor(rnd() * voice.rhythms.length)] as number[]) : [];
  let count = arousal === undefined ? Math.round(lo + rnd() * (hi - lo)) : Math.round(1 + calm * 4 * rnd() + (calm > 0.4 ? 1 : 0) * rnd());
  if (ordered && rhythm.length) count = Math.min(rhythm.length + 1, Math.max(lo, count));
  count = Math.max(1, count);
  const plan: PlannedNote[] = [];
  let prev: LibNote | undefined;
  let pitch = 0, level = 0, drift = 0;                             // slow random walks, in log pitch, dB, and seconds of timing
  let at = 0;
  const start = rhythm.length ? Math.floor(rnd() * Math.max(1, rhythm.length - count + 1)) : 0;
  for (let i = 0; i < count; i++) {
    const want = ordered ? (i < 2 ? 0 : i >= count - 2 ? 2 : 1) : 3;
    const cands = pool.filter((n) => n.cls === want);
    const from0 = cands.length ? cands : pool;
    // a bird with few notes would repeat the nearest one (itself) for ever, an identical clap again and again: `varied` never reuses one of the last three, and follows the last note's character less closely
    const fresh = varied ? from0.filter((n) => !plan.slice(-3).some((p) => p.note === n)) : from0;
    const from = fresh.length >= 3 ? fresh : from0;
    const note = prev ? weighted(from, (n) => (Math.exp(-dist(prev as LibNote, n) * (varied ? 0.7 : 1.6)) + (varied ? 0.08 : 0.02)) * near(n), rnd) : arousal === undefined ? from[Math.floor(rnd() * from.length)] as LibNote : weighted(from, near, rnd);
    pitch = 0.8 * pitch + 0.018 * gauss(rnd);
    level = 0.7 * level + 1.2 * gauss(rnd);
    plan.push({ note, at, pitch: Math.exp(pitch), gain: 10 ** (level / 20) });
    // the gap to the next note: a real gap of this voice, kept in order for a long call (it slows toward the end), shuffled a little for the rest
    const g = rhythm.length ? (rhythm[(ordered ? start + i : start + Math.floor(rnd() * rhythm.length)) % rhythm.length] as number) : note.dur + 0.15;
    drift = 0.6 * drift + 0.02 * gauss(rnd);
    at += afterEnd.includes(kind) ? note.dur + g * Math.exp(drift) : Math.max(note.dur * 0.55, g * Math.exp(drift) * (1 - 0.45 * calm));
    prev = note;
  }
  const last = plan[plan.length - 1] as PlannedNote;
  return { kind, notes: plan, duration: last.at + last.note.dur };
}

/** Rebuild one library note as samples. */
export type NoteSynth = (n: LibNote) => Float32Array<ArrayBuffer>;
const gullSynth: NoteSynth = (n) => synthNote(n.recipe as Recipe, { seed: 2 });

/** Holds the library and the rebuilt notes (made the first time each is wanted, then kept), and plays planned calls into a Web Audio graph. */
export class GullVoice {
  private cache = new Map<LibNote, AudioBuffer>();
  private warmQueue: LibNote[];
  private warmTimer: ReturnType<typeof setTimeout> | undefined;
  private seedN = 1;
  /** `mix` gives the kinds' weights for a situation; `synth` rebuilds a note (the gull's by default). */
  constructor(readonly lib: GullLibrary, private ctx: BaseAudioContext, private synth: NoteSynth = gullSynth, private highpass = 450, private opts: { ordered?: readonly string[]; afterEnd?: readonly string[]; bout?: Record<string, [number, number]>; varied?: boolean } = {}) { this.warmQueue = [...lib.notes]; }

  /** Rebuild every note a little at a time while the page is idle, so a call never has to wait for its notes. */
  warmUp(): void {
    if (this.warmTimer !== undefined || !this.warmQueue.length) return;
    const step = (): void => {
      this.warmTimer = undefined;
      const n = this.warmQueue.pop();
      if (n) this.buffer(n);
      if (this.warmQueue.length) this.warmTimer = setTimeout(step, 25);
    };
    this.warmTimer = setTimeout(step, 400);
  }
  stop(): void { if (this.warmTimer !== undefined) clearTimeout(this.warmTimer); this.warmTimer = undefined; }

  buffer(n: LibNote): AudioBuffer {
    let b = this.cache.get(n);
    if (!b) {
      const pcm = this.synth(n);
      b = this.ctx.createBuffer(1, pcm.length, SR);
      b.copyToChannel(pcm, 0);
      this.cache.set(n, b);
    }
    return b;
  }

  /**
   * Play a call starting at time t into `out`, at `loud`. `doppler` (optional) says how much a moving bird's pitch is bent at a given time.
   * Calls are high-passed at 450 Hz (below it, a recording holds wind and handling, not the bird). Returns the call's length in seconds.
   */
  play(plan: CallPlan, t: number, loud: number, out: AudioNode, doppler?: ((t: number) => number) | null): number {
    const ctx = this.ctx;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = this.highpass; hp.Q.value = 0.707;
    const bus = ctx.createGain();
    bus.gain.value = loud;
    hp.connect(bus).connect(out);
    let last: AudioScheduledSourceNode | undefined;
    for (const p of plan.notes) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffer(p.note);
      const when = t + p.at;
      src.playbackRate.value = p.pitch * (doppler?.(when) ?? 1);
      const g = ctx.createGain();
      g.gain.value = p.gain;
      src.connect(g).connect(hp);
      src.start(when);
      last = src;
    }
    if (last) last.onended = () => { hp.disconnect(); bus.disconnect(); };
    return plan.duration;
  }

  /** Plan and play one call of a mix of kinds. Returns its length in seconds (0 if nothing could be made). */
  call(mix: Record<string, number>, t: number, loud: number, out: AudioNode, rnd: () => number, doppler?: ((t: number) => number) | null, kind?: CallKind, arousal?: number): number {
    const k = kind ?? chooseKind(this.lib, mix, rnd);
    const plan = k && planCall(this.lib, k, rnd, this.opts.bout?.[k], this.opts.ordered ?? 'long', arousal, this.opts.afterEnd, this.opts.varied);
    return plan ? this.play(plan, t, loud, out, doppler) : 0;
  }
}

export { mulberry32 };
