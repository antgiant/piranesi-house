#!/usr/bin/env python3
"""A compact encoding of a note recipe (what would ship in the game), and a test of how much it costs in sound.
Levels: 1 fine, 2 medium, 3 small. Quantised in dB (uint8), time-decimated, bands decimated at level 3; decoding interpolates back.
usage: python3 -I scripts/birds/gull_pack.py LIB.pkl [n_notes]   (prints bytes per note and the fidelity of each level)"""
import gzip, pickle, struct, sys, os
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.signal import stft
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_resynth as G

LV = {1: dict(dt=2, sh=0.5, de=4, se=0.5, nb=24), 2: dict(dt=3, sh=1.0, de=8, se=1.0, nb=24), 3: dict(dt=6, sh=1.5, de=16, se=1.5, nb=12),
      4: dict(dt=8, sh=2.0, de=24, se=2.0, nb=8), 5: dict(dt=10, sh=2.5, de=32, se=2.5, nb=6)}
HR, ER = 100.0, 110.0                                          # dB range stored for harmonics and noise
EDGES = np.geomspace(250, 12000, 25)
CENT = np.sqrt(EDGES[:-1] * EDGES[1:])


def q(a, step, rng_db):
    db = 20 * np.log10(np.maximum(a, 1e-12))
    c = np.clip(np.round((db + rng_db) / step) + 1, 1, 255).astype(np.uint8)
    c[a <= 0] = 0
    return c


def dq(c, step, rng_db):
    c = c.astype(float)
    return np.where(c == 0, 0.0, 10 ** (((c - 1) * step - rng_db) / 20))


def interp_rows(a, n, dec):                                    # a: rows x ceil(n/dec) coded values (amplitude) -> rows x n, linear in dB
    src = np.arange(a.shape[1]) * dec
    out = np.zeros((a.shape[0], n))
    for r in range(a.shape[0]):
        db = np.where(a[r] > 0, 20 * np.log10(np.maximum(a[r], 1e-12)), -240.0)
        out[r] = 10 ** (np.interp(np.arange(n), src, db) / 20)
        out[r][out[r] < 1e-11] = 0
    return out


def encode(R, lv):
    p = LV[lv]
    T, F = len(R['t']), np.asarray(R['E2']).shape[1]
    H, RH, E2 = (np.asarray(R[k], float) for k in ('H', 'RH', 'E2'))
    hm, em = max(H.max(), RH.max(), 1e-12), max(E2.max(), 1e-12)
    gt, gd = np.asarray(R['gain_t'], float), np.asarray(R['gain_db'], float)
    head = struct.pack('<IIIffffffffH', T, F, int(R['n']), R['cs'], R['ce'], R['lvl'], R['gain_on'], R['gain_off'], hm, em, 0.0, len(gt))
    blob = head + np.asarray(R['f0s'])[::p['dt']].astype(np.float16).tobytes()
    blob += q(H[:, ::p['dt']] / hm, p['sh'], HR).tobytes() + q(RH[:, ::p['dt']] / hm, p['sh'], HR).tobytes()
    blob += q(E2[::(24 // p['nb']), ::p['de']] / em, p['se'], ER).tobytes()
    blob += gt.astype(np.float16).tobytes() + gd.astype(np.float16).tobytes()
    return blob


def decode(blob, lv, K=12, NS=10):
    p = LV[lv]
    T, F, n, cs, ce, lvl, gon, goff, hm, em, _, ng = struct.unpack('<IIIffffffffH', blob[:46])
    o = 46
    nt, nf = -(-T // p['dt']), -(-F // p['de'])
    f0 = np.frombuffer(blob, np.float16, nt, o).astype(float); o += 2 * nt
    h = np.frombuffer(blob, np.uint8, K * nt, o).reshape(K, nt); o += K * nt
    rh = np.frombuffer(blob, np.uint8, NS * nt, o).reshape(NS, nt); o += NS * nt
    nb = p['nb']
    e = np.frombuffer(blob, np.uint8, nb * nf, o).reshape(nb, nf); o += nb * nf
    gt = np.frombuffer(blob, np.float16, ng, o).astype(float); o += 2 * ng
    gd = np.frombuffer(blob, np.float16, ng, o).astype(float)
    E = interp_rows(dq(e, p['se'], ER), F, p['de']) * em
    if nb != 24:                                               # bands: back from every second to all, linear in the band index
        idx = np.arange(0, 24, 24 // nb)
        E = np.stack([np.interp(np.arange(24), idx, E[:, j]) for j in range(F)], axis=1)
    return {'sr': 44100, 'n': n, 'cs': cs, 'ce': ce, 'lvl': lvl, 't': (512 + 128 * np.arange(T)) / 44100.0,
            'f0s': np.interp(np.arange(T), np.arange(nt) * p['dt'], f0),
            'H': interp_rows(dq(h, p['sh'], HR), T, p['dt']) * hm, 'RH': interp_rows(dq(rh, p['sh'], HR), T, p['dt']) * hm,
            'gain_t': gt, 'gain_db': gd, 'gain_on': goff * 0 + gon, 'gain_off': goff, 'cent': CENT, 'E2': E}


def look(a, b):
    n = min(len(a), len(b))
    Z = []
    for s in (a[:n], b[:n]):
        f, t, z = stft(s, 44100, window='hann', nperseg=1024, noverlap=896, boundary=None, padded=False)
        Z.append(20 * np.log10(np.abs(z[int(150 / f[1]):int(6000 / f[1])]) + 1e-9))
    top = Z[0].max()
    A, B = (gaussian_filter(np.maximum(v, top - 70), (1.5, 3)) for v in Z)
    return float(np.corrcoef(A.ravel(), B.ravel())[0, 1])


if __name__ == '__main__':
    lib = pickle.load(open(sys.argv[1], 'rb'))
    m = int(sys.argv[2]) if len(sys.argv) > 2 else 80
    good = [n for n in lib['notes'] if n['good']]
    rng = np.random.default_rng(3)
    pick = [good[i] for i in rng.choice(len(good), min(m, len(good)), replace=False)]
    for lv in (3, 4, 5):
        blobs = [encode(n['recipe'], lv) for n in pick]
        one = np.mean([len(gzip.compress(b, 9)) for b in blobs])
        allgz = len(gzip.compress(b''.join(blobs), 9))
        sc, db = [], []
        for n, b in zip(pick[:30], blobs[:30]):
            a = G.synth_recipe(n['recipe']); c = G.synth_recipe(decode(b, lv))
            sc.append(look(a, c)); db.append(20 * np.log10((np.sqrt(np.mean(c ** 2)) + 1e-12) / (np.sqrt(np.mean(a ** 2)) + 1e-12)))
        print('level %d: raw %5.0f B/note, gzip alone %5.0f B/note, gzip of %d together %5.0f B/note | sound match to uncompressed: look %.3f (min %.3f), level %+.1f dB' % (
            lv, np.mean([len(b) for b in blobs]), one, len(pick), allgz / len(pick), np.mean(sc), np.min(sc), np.mean(db)))
