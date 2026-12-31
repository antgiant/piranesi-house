#!/usr/bin/env python3
"""Pack the best notes of a harsh-voiced species (analysed by bird_train.py) into one small file for the game (what src/audio/species/ reads).
usage: python3 -I scripts/birds/bird_ship.py SPECIES TRN_ROOT OUT.bin.gz  (SPECIES must be in PLANS below)
File layout: the same as the gull library (gull_ship.py), with the note blob below instead of a gull recipe, and the note's 'level' byte holding the model (2 = fine source-filter).
Note blob (little-endian): n u32, nfr u16, nbin u8, step-x10 u8, mmax f32; then f0 f16, h u8 (x/255), fc u8 (x40 Hz), each every 4th frame; then the fine magnitudes: nbin x nfr u8, each the dB below mmax in `step` dB steps
(+1; 0 = silent), stored frame by frame as the difference from the previous frame (mod 256) so that gzip finds the runs.
"""
import gzip, os, pickle, struct, sys, glob, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird_sf as B

NBIN, STEP, RANGE, DEC = 93, 4.0, 80.0, 4                    # fine bins kept (86 Hz apart, to 8 kHz), dB per step, dB range below the loudest, decimation of the slow tracks
DUR = (0.07, float(os.environ.get('DUR_MAX', 0.9)))                 # which note lengths count as clean (the owl's screech is over a second: DUR_MAX=2.6)
PLANS = {   # species: (kinds in the game's order, per kind: list of (recording, notes wanted) in trn2/ named kind_id; 0 = all the clean ones)
    # (recording, notes wanted, extra short notes under 0.2 s, extra long notes over 0.7 s): one call, but it comes in every length (owner), so the game can use short clipped ones when the colony is stirred and long drawn-out ones when it is calm
    # the barn owl's screech: English birds only, without the tree-hole roost recording XC1070597 (two birds, mic against them) and the faint ones XC898206 and XC1180519, which came out as hiss (the book's owl is in a British house; Western barn owls, Tyto alba), the owner's three picks first
    'owl': (['screech'], {'screech': [('1183822', 1, 0, 0), ('1106615', 1, 0, 0), ('1098022', 1, 0, 0), ('898209', 1, 0, 0), ('1089291', 1, 0, 0), ('1182233', 1, 0, 0), ('1019496', 1, 0, 0), ('1053321', 1, 0, 0), ('1054165', 1, 0, 0), ('1089078', 1, 0, 0), ('1002263', 1, 0, 0), ('756027', 1, 0, 0), ('894330', 1, 0, 0), ('941349', 1, 0, 0), ('943097', 1, 0, 0), ('980268', 1, 0, 0)]}),
    'rook': (['caw'], {'caw': [('call_666097', 0, 0, 0), ('call_647763', 0, 0, 0), ('call_944398', 5, 3, 2), ('call_1027532', 5, 3, 0), ('call_674819', 5, 0, 1), ('call_667310', 5, 0, 1), ('flight_469535', 4, 4, 2), ('alarm_1055738', 3, 4, 0)]}),
}


def encode(A):
    M = A['M'][:NBIN]
    nfr = M.shape[1]
    mmax = float(M.max()) + 1e-12
    q = np.clip(np.round(20 * np.log10(np.maximum(M, 1e-12) / mmax) / STEP) + int(RANGE / STEP) + 1, 1, 255).astype(np.uint8)
    q[M < mmax * 10 ** (-RANGE / 20)] = 0
    d = np.diff(q.astype(int), axis=1, prepend=0) % 256
    f0 = np.asarray(A['f0'])[::DEC].astype(np.float16)
    h = np.round(np.clip(np.asarray(A['h'])[::DEC], 0, 1) * 255).astype(np.uint8)
    fc = np.clip(np.round(np.asarray(A['fc'])[::DEC] / 40), 0, 255).astype(np.uint8)
    return struct.pack('<IHBBf', A['n'], nfr, NBIN, int(STEP * 10), mmax) + f0.tobytes() + h.tobytes() + fc.tobytes() + d.T.astype(np.uint8).tobytes()


def decode(blob):
    n, nfr, nbin, st, mmax = struct.unpack('<IHBBf', blob[:12])
    step = st / 10; k = -(-nfr // DEC); o = 12
    f0 = np.frombuffer(blob, np.float16, k, o).astype(float); o += 2 * k
    h = np.frombuffer(blob, np.uint8, k, o) / 255.0; o += k
    fc = np.frombuffer(blob, np.uint8, k, o) * 40.0; o += k
    d = np.frombuffer(blob, np.uint8, nbin * nfr, o).reshape(nfr, nbin).T.astype(int)
    q = np.cumsum(d, axis=1) % 256
    M = np.where(q == 0, 0.0, mmax * 10 ** (((q - 1) * step - RANGE) / 20))
    up = lambda v: np.interp(np.arange(nfr) / DEC, np.arange(k), v)
    return {'f0': up(f0), 'h': up(h), 'fc': up(fc), 'M': M, 'E': np.zeros((24, nfr)), 'n': n, 'hop': B.HOP}


def spectral_centroid(A):
    E = A['E']; w = E.mean(1)
    return float((w * B.CENT).sum() / (w.sum() + 1e-12))


def main(species, root, out):
    kinds, plan = PLANS[species]
    voices, notes = [], []
    for kind in kinds:
        for rid, want, xs, xl in plan[kind]:
            ns = pickle.load(open('%s/%s/notes.pkl' % (root, rid), 'rb'))
            good = [n for n in ns if n['look'] >= 0.9 and n['snr'] >= 15 and DUR[0] <= n['dur'] <= DUR[1] and 'M' in n['A']]
            if not good: continue
            # rhythm: the gaps between consecutive calls, in bouts (a gap over 2.5 s ends one)
            ns_s = sorted(ns, key=lambda n: n['start']); bouts, cur = [], [ns_s[0]]
            for a, b in zip(ns_s[:-1], ns_s[1:]):
                if b['start'] - a['start'] > 2.5: bouts.append(cur); cur = []
                cur.append(b)
            bouts.append(cur)
            rh = [[int(min(max((b['start'] - a['start']) * 100, 5), 250)) for a, b in zip(bt[:-1], bt[1:])] for bt in bouts if len(bt) >= 3][:3]
            if want and len(good) > want:
                # a spread of notes: farthest point in (length, pitch, colour), starting from the best-looking
                feat = lambda n: np.array([np.log(n['dur']) / 0.5, np.log(np.median(n['A']['f0'])) / 0.25, np.log(spectral_centroid(n['A'])) / 0.4])
                pool = sorted(good, key=lambda n: -n['look']); pick = [pool[0]]
                while len(pick) < want:
                    rest = [n for n in pool if n not in pick]
                    pick.append(max(rest, key=lambda n: min(np.linalg.norm(feat(n) - feat(p)) for p in pick) + 2 * n['look']))
            else:
                pick = good
            more = [n for n in ns if n['look'] >= 0.9 and n['snr'] >= 15 and 'M' in n['A'] and n not in pick]
            pick = pick + sorted([n for n in more if 0.07 <= n['dur'] < 0.2], key=lambda n: -n['look'])[:xs] + sorted([n for n in more if 0.7 < n['dur'] <= 1.4], key=lambda n: -n['look'])[:xl]
            vid = len(voices); voices.append((kinds.index(kind), vid, rh, rid))
            for n in pick: notes.append((vid, n))
    body = b'GULL' + bytes([1, len(voices)])
    for kind, vid, rh, _ in voices:
        body += bytes([kind, vid, len(rh)])
        for s_ in rh: body += bytes([len(s_)]) + bytes(s_)
    body += struct.pack('<H', len(notes))
    B.GL = 12                                                    # loudness is measured on the consistent rebuild (without the rounds the overlaps cancel and the peaks come out several times too low)
    peak = {}                                                    # every note at the loudness of the gulls' (99.5th-percentile peak 0.22): distance is the game's to add, not the recording's
    for i, (vid, n) in enumerate(notes):
        peak[i] = [np.percentile(np.abs(B.synth(n['A'])), 99.5)]
    B.GL = 0                                                     # quick synthesis for the scoring
    sizes = []
    for i, (vid, n) in enumerate(notes):
        n['A'] = dict(n['A']); n['A']['M'] = n['A']['M'] * (0.22 / (np.median(peak[i]) + 1e-9))
        A = n['A']; blob = encode(A)
        sizes.append(B.texture(B.synth(A), B.synth(decode(blob)))[0])
        body += struct.pack('<BBBHHbBH', vid, 3, 0, int(n['dur'] * 1000), int(np.median(A['f0'])), 0, 2, len(blob)) + blob
    z = gzip.compress(body, 9)
    open(out, 'wb').write(z)
    print('%s: %d voices, %d notes, raw %d B, gzipped %d B (%.0f B a note); packed vs unpacked texture: median %.3f min %.3f' % (species, len(voices), len(notes), len(body), len(z), len(z) / max(1, len(notes)), np.median(sizes), np.min(sizes)))
    json.dump({str(v[1]): v[3] for v in voices}, open(out + '.credits.json', 'w'))


if __name__ == '__main__':
    main(*sys.argv[1:4])
