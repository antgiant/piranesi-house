// The shipped gull library (public/gull.bin.gz, made by scripts/birds/gull_ship.py): a few dozen real-measured notes and the rhythms of real trains of calls.
import { decodeNote } from './note';

/** What kind of call a voice makes. */
export const KINDS = ['long', 'yow', 'kek', 'mew', 'beg', 'flight', 'alarm'] as const;
/** A kind of call: a gull's (KINDS) or another species' own (its kind list is given to parseLibrary). */
export type CallKind = string;

export interface LibNote {
  voice: number;
  /** For a long call: 0 opening, 1 middle, 2 ending note. 3 for notes of any other call. */
  cls: number;
  sub: number;
  dur: number; f0: number; toneDb: number;
  level: number;
  /** What the species' synthesiser rebuilds the note from (a gull recipe, a source-filter note, ...). */
  recipe: unknown;
}
export interface LibVoice { kind: CallKind; id: number; /** Real gaps between note starts, in seconds, one array per recorded train or bout. */ rhythms: number[][] }
export interface GullLibrary { voices: LibVoice[]; notes: LibNote[] }

/** How to decode one note's bytes (and its level byte) into what the species' synthesiser takes. Gull recipes by default. */
export type NoteDecoder = (blob: Uint8Array, level: number) => unknown;

/** Parse the file's bytes (already gunzipped), with the species' own call kinds and note decoder. */
export function parseLibrary(raw: Uint8Array, kinds: readonly string[] = KINDS, decode: NoteDecoder = decodeNote): GullLibrary {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (String.fromCharCode(raw[0] ?? 0, raw[1] ?? 0, raw[2] ?? 0, raw[3] ?? 0) !== 'GULL' || raw[4] !== 1) throw new Error('not a gull library');
  let o = 5;
  const nv = dv.getUint8(o++);
  const voices: LibVoice[] = [];
  for (let i = 0; i < nv; i++) {
    const kind = kinds[dv.getUint8(o++)] ?? 'mew', id = dv.getUint8(o++), ns = dv.getUint8(o++);
    const rhythms: number[][] = [];
    for (let s = 0; s < ns; s++) {
      const len = dv.getUint8(o++);
      const g: number[] = [];
      for (let k = 0; k < len; k++) g.push(dv.getUint8(o++) / 100);
      rhythms.push(g);
    }
    voices.push({ kind, id, rhythms });
  }
  const nn = dv.getUint16(o, true); o += 2;
  const notes: LibNote[] = [];
  for (let i = 0; i < nn; i++) {
    const voice = dv.getUint8(o), cls = dv.getUint8(o + 1), sub = dv.getUint8(o + 2);
    const dur = dv.getUint16(o + 3, true) / 1000, f0 = dv.getUint16(o + 5, true), toneDb = dv.getInt8(o + 7) / 2, level = dv.getUint8(o + 8), len = dv.getUint16(o + 9, true);
    o += 11;
    notes.push({ voice, cls, sub, dur, f0, toneDb, level, recipe: decode(raw.subarray(o, o + len), level) });
    o += len;
  }
  return { voices, notes };
}

/** Fetch and unpack the library in the browser (gzip is undone by DecompressionStream). */
export async function loadLibrary(url: string, kinds: readonly string[] = KINDS, decode: NoteDecoder = decodeNote): Promise<GullLibrary> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`gull library: ${res.status}`);
  const stream = res.body?.pipeThrough(new DecompressionStream('gzip'));
  const buf = stream ? await new Response(stream).arrayBuffer() : await res.arrayBuffer();
  return parseLibrary(new Uint8Array(buf), kinds, decode);
}
