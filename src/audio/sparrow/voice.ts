// The sparrow's voice in the game: its calls (synth.ts) chosen by situation and played with the same call/play shape as the sampled birds' voices, so the engine treats them alike.
import { makeCall, songBout, SPARROW_SR, type SparrowCall } from './synth';

/** What the engine needs of any bird voice. */
export interface CallVoice {
  call(mix: Record<string, number>, t: number, loud: number, out: AudioNode, rnd: () => number, doppler?: ((t: number) => number) | null, kind?: string, arousal?: number): number;
}

/** What a sparrow does in each bird scene: the chorus of a group is mostly contact chirps with scolds and chatter in it; a bird on its own sings. */
export const SPARROW_MIX: Record<string, Record<string, number>> = {
  foraging: { social: 5, eating: 3, song: 1.2, chatter: 0.5, chur: 0.2, alarm: 0.1 },
  murmuration: { social: 4, song: 2, eating: 1, chatter: 2, chur: 1.5, alarm: 0.6 },
  sheltering: { social: 3, song: 3, eating: 1, chur: 0.5 },
};
const POOL = 10;

export class SparrowVoice implements CallVoice {
  private pool = new Map<string, AudioBuffer[]>();
  constructor(private ctx: BaseAudioContext, private highpass = 900) {}

  private pick(mix: Record<string, number>, rnd: () => number): string {
    let tot = 0;
    for (const k in mix) tot += mix[k] ?? 0;
    let u = rnd() * tot;
    for (const k in mix) { u -= mix[k] ?? 0; if (u <= 0) return k; }
    return 'social';
  }
  /** One of up to POOL prepared versions of a call kind (made on demand from the voice's own random stream, so no two birds repeat exactly, and replayed at slightly different pitches). */
  private buffer(kind: string, rnd: () => number): AudioBuffer {
    const list = this.pool.get(kind) ?? [];
    this.pool.set(kind, list);
    if (list.length < POOL) {
      const seed = Math.floor(rnd() * 1e9);
      const r = ((): (() => number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
      const pcm = makeCall(kind as SparrowCall, r, 1, rnd());
      const b = this.ctx.createBuffer(1, pcm.length, SPARROW_SR);
      b.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
      list.push(b);
      return b;
    }
    return list[Math.floor(rnd() * list.length)] as AudioBuffer;
  }

  call(mix: Record<string, number>, t: number, loud: number, out: AudioNode, rnd: () => number, doppler?: ((t: number) => number) | null): number {
    const ctx = this.ctx, kind = this.pick(mix, rnd);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = this.highpass; hp.Q.value = 0.707;
    const bus = ctx.createGain(); bus.gain.value = loud;
    hp.connect(bus).connect(out);
    const pitch = 0.88 + 0.24 * rnd();                                  // this bird's voice
    const parts: { at: number; buf: AudioBuffer; g: number }[] = [];
    if (kind === 'song') {
      const n = 3 + Math.floor(rnd() * 6);
      for (const e of songBout(Math.floor(rnd() * 1e9), n, 1)) {
        const b = ctx.createBuffer(1, e.samples.length, SPARROW_SR); b.copyToChannel(e.samples as Float32Array<ArrayBuffer>, 0); parts.push({ at: e.at, buf: b, g: 1 });
      }
    } else if (kind === 'social') {
      for (let i = 0, run = 1 + Math.floor(rnd() * 4), at = 0; i < run; i++) { parts.push({ at, buf: this.buffer('social', rnd), g: 0.8 + 0.3 * rnd() }); at += 0.11 + 0.19 * rnd(); }
    } else parts.push({ at: 0, buf: this.buffer(kind, rnd), g: 1 });
    let end = 0, last: AudioBufferSourceNode | null = null;
    for (const p of parts) {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = p.buf; src.playbackRate.value = pitch * (doppler?.(t + p.at) ?? 1); g.gain.value = p.g;
      src.connect(g).connect(hp); src.start(t + p.at);
      end = Math.max(end, p.at + p.buf.duration); last = src;
    }
    if (last) last.onended = () => { hp.disconnect(); bus.disconnect(); };
    return end;
  }
}
