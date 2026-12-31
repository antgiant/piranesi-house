"""Pack the measured bill claps of several albatross recordings into one library (same GULL v1 file as the other birds; level byte 8 = band-envelope claps).

  python3 -I clap_ship.py ROOT OUT.bin.gz      (ROOT/<recording>/events.pkl from clap_model.py)

A voice is one recording (one bird or pair): its claps, and the rhythms of its clap trains (the silence after each clap, in 10 ms units)."""
import gzip, json, os, pickle, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clap_model as M

# recording -> (minimum snr in dB, how many claps at most). Only the northern royal XC923743 (a great albatross's bill), the owner's choice; Laysan XC209430 and XC730152 and Buller's XC926277 were tried and dropped.
SOURCES = {'923743': (28, 70)}
MIN_LOOK = 0.60
MIN_LOW_R = 0.50                       # the hollow body must be rebuilt as the real one (waveform correlation over the 4-60 ms after the click); clicks with no body (the Laysan) are exempt
DUR = (0.006, 0.25)
MIN_BREADTH = 0.5                      # a clap is broadband: most bands are within 30 dB of its loudest; a call or a tern's cry is not


def vi(n):
    out = bytearray()
    while True:
        c = n & 0x7f; n >>= 7
        if n: out.append(c | 0x80)
        else: out.append(c); return bytes(out)


def zz(v): return (v << 1) ^ (v >> 63) if v < 0 else v << 1


def pack(q, modes, padf):
    """q: (NB, nf) level codes, modes [(f, A, tau, phase)] -> bytes: the number of modes then each (frequency Hz u16, level code u8 in 0.5 dB from -100 dB, decay u8 in 0.5 ms, phase u8), the click's start frame, nf,
    then for each band from HI0 up the first code and the zigzag deltas."""
    nb, nf = q.shape; b = bytearray([len(modes)])
    for f, A, tau, ph in modes:
        b += struct.pack('<HBBB', int(round(f)), int(np.clip(round((20 * np.log10(A + 1e-9) + 100) / 0.5), 0, 255)), int(np.clip(round(tau / 0.0005), 1, 255)), int(round(ph / (2 * np.pi) * 256)) % 256)
    b += bytes([min(padf, 255)]); b += vi(nf)
    for k in range(M.HI0, nb):
        b += vi(int(q[k, 0]))
        for j in range(1, nf): b += vi(zz(int(q[k, j]) - int(q[k, j - 1])))
    return bytes(b)


def breadth(E):
    return float((E > E.max() - 30).any(axis=1).mean())


def main(root, out):
    voices, notes = [], []
    for vid, (rid, (min_snr, cap)) in enumerate(SOURCES.items()):
        evs = pickle.load(open(os.path.join(root, rid, 'events.pkl'), 'rb'))
        good = [e for e in evs if e['snr'] >= min_snr and (e['low_r'] >= MIN_LOW_R or not e['modes']) and e['look'] >= MIN_LOOK and DUR[0] <= e['dur'] <= DUR[1] and breadth(e['E']) >= MIN_BREADTH]
        good = sorted(good, key=lambda e: -e['look'])[:cap]
        if not good: print('no claps from', rid); continue
        # loudness: every voice's median clap peaks at 0.2 (distance is the game's to add)
        peaks = []
        for e in good:
            y = M.synth(M.dequant(M.quant(e['E'], e['peak_db'])), 1, modes=e['modes'], padf=e['padf']); peaks.append(np.abs(y).max())
        shift = 20 * np.log10(0.2 / np.median(peaks))
        # rhythms: the silence after each clap, in a train of 3 to 9 claps
        by = {}
        for e in evs: by.setdefault(e['train'], []).append(e)
        rh = []
        for tr in by.values():
            if 3 <= len(tr) <= 9:
                rh.append([int(min(max((b['t'] - (a['t'] + a['dur'])) * 100, 2), 250)) for a, b in zip(tr[:-1], tr[1:])])
        rh = sorted(rh, key=lambda r: -len(r))[:14] or [[20, 20, 20]]
        vi_ = len(voices); voices.append((0, vi_, rh, rid))
        for e in good:
            E = np.asarray(e['E']) + shift; q = M.quant(E, E.max())
            e = dict(e); e['modes'] = [(f, A * 10 ** (shift / 20), tau, ph) for f, A, tau, ph in e['modes']]
            notes.append((vi_, e, q, int(e['dur'] * 1000)))
    hdr = b'GULL' + bytes([1, len(voices)])
    for kind, vid, rh, _ in voices:
        hdr += bytes([kind, vid, len(rh)])
        for s_ in rh: hdr += bytes([len(s_)]) + bytes(s_)
    body = hdr + struct.pack('<H', len(notes))
    looks = []
    for vid, e, q, d in notes:
        b = pack(q, e['modes'], e['padf']); f0 = int(max(e['modes'], key=lambda m: m[1])[0]) if e['modes'] else 1500      # the planner follows pitch (its log: never 0)
        body += struct.pack('<BBBHHbBH', vid, 3, 0, max(d, 1), f0, 0, 8, len(b)) + b; looks.append(e['look'])
    gz = gzip.compress(body, 9); open(out, 'wb').write(gz)
    print('claps: %d voices, %d claps (%.0f ms median), %d B gzipped (%d B a clap), look median %.2f' % (len(voices), len(notes), 1000 * np.median([e['dur'] for _, e, _, _ in notes]), len(gz), len(gz) / max(1, len(notes)), np.median(looks)))
    json.dump({str(v[1]): v[3] for v in voices}, open(out + '.credits.json', 'w'))
    for v in voices: print('  voice %d XC%s: %d claps, %d rhythms %s' % (v[1], v[3], sum(1 for n in notes if n[0] == v[1]), len(v[2]), v[2][:2]))


if __name__ == '__main__':
    main(*sys.argv[1:3])
