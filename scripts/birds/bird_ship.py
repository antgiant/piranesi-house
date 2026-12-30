#!/usr/bin/env python3
"""Pack the best notes of a harsh-voiced species (analysed by bird_train.py) into one small file for the game (what src/audio/species/ reads).
usage: python3 -I scripts/birds/bird_ship.py SPECIES TRN_ROOT OUT.bin.gz  (SPECIES must be in PLANS below)
File layout: the same as the gull library (gull_ship.py), with the note blob below instead of a gull recipe, and the note's 'level' byte holding the model (1 = source-filter).
Note blob (little-endian): n u32, nfr u16, dec u8, emax f32; f0 f16 x (nfr/dec); h u8 (x/255); fc u8 (x 40 Hz); E u8 x 24 x ceil(nfr/dec) (1.5 dB steps below emax, 0 = silent).
"""
import gzip, os, pickle, struct, sys, glob, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird_sf as B

DEC, STEP, RANGE = 3, 1.5, 90.0
PLANS = {   # species: (kinds in the game's order, per kind: (list of trn prefixes to draw from, recordings used, notes per recording))
    'rook': (['call', 'flight', 'alarm', 'begging'], {'call': (3, 9), 'flight': (2, 7), 'alarm': (2, 7), 'begging': (2, 7)}),
}


def encode(A):
    nfr = A['E'].shape[1]
    k = -(-nfr // DEC)
    E = A['E'][:, ::DEC]
    emax = float(E.max()) + 1e-12
    q = np.clip(np.round(RANGE / STEP + 20 * np.log10(np.maximum(E, 1e-12) / emax) / STEP) + 1, 1, 255).astype(np.uint8)
    q[E < emax * 10 ** (-RANGE / 20)] = 0
    f0 = np.asarray(A['f0'])[::DEC].astype(np.float16)
    h = np.round(np.clip(np.asarray(A['h'])[::DEC], 0, 1) * 255).astype(np.uint8)
    fc = np.clip(np.round(np.asarray(A['fc'])[::DEC] / 40), 0, 255).astype(np.uint8)
    return struct.pack('<IHBf', A['n'], nfr, DEC, emax) + f0.tobytes() + h.tobytes() + fc.tobytes() + q.tobytes()


def decode(blob):
    n, nfr, dec, emax = struct.unpack('<IHBf', blob[:11])
    k = -(-nfr // dec); o = 11
    f0 = np.frombuffer(blob, np.float16, k, o).astype(float); o += 2 * k
    h = np.frombuffer(blob, np.uint8, k, o) / 255.0; o += k
    fc = np.frombuffer(blob, np.uint8, k, o) * 40.0; o += k
    q = np.frombuffer(blob, np.uint8, 24 * k, o).reshape(24, k).astype(float)
    E = np.where(q == 0, 0.0, emax * 10 ** (((q - 1) * STEP - RANGE) / 20))
    x = np.arange(nfr) / dec
    up = lambda v: np.interp(x, np.arange(k), v)
    Eu = np.zeros((24, nfr))
    for b in range(24):
        db = np.where(E[b] > 0, 20 * np.log10(np.maximum(E[b], 1e-12)), -240.0)
        Eu[b] = 10 ** (np.interp(x, np.arange(k), db) / 20); Eu[b][Eu[b] < 1e-11] = 0
    return {'f0': up(f0), 'h': up(h), 'fc': up(fc), 'E': Eu, 'n': n, 'hop': B.HOP}


def spectral_centroid(A):
    E = A['E']; w = E.mean(1)
    return float((w * B.CENT).sum() / (w.sum() + 1e-12))


def main(species, root, out):
    kinds, plan = PLANS[species]
    notes_by = {}
    for d in sorted(glob.glob(root + '/*/notes.pkl')):
        for n in pickle.load(open(d, 'rb')):
            notes_by.setdefault((n['kind'], d.split('/')[-2]), []).append(n)
    voices, notes, rng = [], [], np.random.default_rng(4)
    for kind in kinds:
        if kind not in plan: continue
        nrec, nper = plan[kind]
        cands = []
        for (k, rid), ns in notes_by.items():
            if k != kind: continue
            good = [n for n in ns if n['look'] >= 0.88 and n['snr'] >= 12 and 0.07 <= n['dur'] <= 0.9]
            cands.append((rid, ns, good))
        cands.sort(key=lambda c: -len(c[2]))
        for rid, ns, good in cands[:nrec]:
            if len(good) < 4: continue
            # rhythm: the gaps between consecutive calls, in bouts (a gap over 2.5 s ends one)
            ns_s = sorted(ns, key=lambda n: n['start']); bouts, cur = [], [ns_s[0]]
            for a, b in zip(ns_s[:-1], ns_s[1:]):
                if b['start'] - a['start'] > 2.5: bouts.append(cur); cur = []
                cur.append(b)
            bouts.append(cur)
            rh = [[int(min(max((b['start'] - a['start']) * 100, 5), 250)) for a, b in zip(bt[:-1], bt[1:])] for bt in bouts if len(bt) >= 4][:3]
            # a spread of notes: farthest point in (length, pitch, colour), starting from the best-looking
            feat = lambda n: np.array([np.log(n['dur']) / 0.5, np.log(np.median(n['A']['f0'])) / 0.25, np.log(spectral_centroid(n['A'])) / 0.4])
            pool = sorted(good, key=lambda n: -n['look']); pick = [pool[0]]
            while len(pick) < min(nper, len(pool)):
                rest = [n for n in pool if n not in pick]
                pick.append(max(rest, key=lambda n: min(np.linalg.norm(feat(n) - feat(p)) for p in pick) + 2 * n['look']))
            vid = len(voices); voices.append((kinds.index(kind), vid, rh, rid))
            for n in pick: notes.append((vid, n))
    # one loudness for all voices of a kind: scale each note so its rms matches the median of its kind, stored in the note's own gain via emax
    body = b'GULL' + bytes([1, len(voices)])
    for kind, vid, rh, _ in voices:
        body += bytes([kind, vid, len(rh)])
        for s in rh: body += bytes([len(s)]) + bytes(s)
    body += struct.pack('<H', len(notes))
    blobs, scores = [], []
    peak = {}                                                    # every voice at the same loudness as the gulls: median 99.5th-percentile peak 0.22
    for vid, n in notes:
        peak.setdefault(vid, []).append(np.percentile(np.abs(B.synth(n['A'])), 99.5))
    for vid, n in notes:
        n['A'] = dict(n['A']); n['A']['E'] = n['A']['E'] * (0.22 / (np.median(peak[vid]) + 1e-9))
    for vid, n in notes:
        A = n['A']; blob = encode(A); blobs.append(blob)
        scores.append(B.look(B.synth(A), B.synth(decode(blob))))
        body += struct.pack('<BBBHHbBH', vid, 3, 0, int(n['dur'] * 1000), int(np.median(A['f0'])), 0, 1, len(blob)) + blob
    z = gzip.compress(body, 9)
    open(out, 'wb').write(z)
    print('%s: %d voices, %d notes, raw %d B, gzipped %d B (%.0f B a note); packed vs unpacked look: median %.3f min %.3f' % (species, len(voices), len(notes), len(body), len(z), len(z) / max(1, len(notes)), np.median(scores), np.min(scores)))
    json.dump({str(v[1]): v[3] for v in voices}, open(out + '.credits.json', 'w'))


if __name__ == '__main__':
    main(*sys.argv[1:4])
