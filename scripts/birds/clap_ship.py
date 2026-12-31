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


# trains the owner heard and rejected (poor source: two had spurious musical tones, one was dirty): their start times in XC923743, seconds
EXCLUDE = {'923743': (128.955, 108.739, 15.341)}
TRAIN = dict(min_claps=3, max_claps=13, min_snr=20, min_look=0.5, min_low_r=0.35, max_len=2.3)


def main(root, out):
    """Each note is one whole real train of claps, in its real order and timing (strangers' claps strung together sound like static)."""
    voices, notes = [], []
    for vid, (rid, (min_snr, cap)) in enumerate(SOURCES.items()):
        evs = pickle.load(open(os.path.join(root, rid, 'events.pkl'), 'rb'))
        # loudness: the recording's median clap peaks at 0.2 (distance is the game's to add)
        peaks = [np.abs(M.synth(M.dequant(M.quant(e['E'], e['peak_db'])), 1, modes=e['modes'], padf=e['padf'])).max() for e in evs if e['snr'] >= min_snr and e['modes']]
        shift = 20 * np.log10(0.2 / np.median(peaks))
        by = {}
        for e in evs: by.setdefault(e['train'], []).append(e)
        trains = []
        for t in by.values():
            # cut the train at any clap that is not clean, and keep the clean runs of three or more
            runs, cur = [], []
            for e in t:
                if e['snr'] >= TRAIN['min_snr'] and e['look'] >= TRAIN['min_look'] and DUR[0] <= e['dur'] <= DUR[1] and e['modes']: cur.append(e)
                else: runs.append(cur); cur = []
            runs.append(cur)
            for r in runs:
                if not (TRAIN['min_claps'] <= len(r) <= TRAIN['max_claps']): continue
                if np.median([e['low_r'] for e in r]) < TRAIN['min_low_r']: continue
                if r[-1]['t'] + r[-1]['dur'] - (r[0]['t'] - r[0]['pad']) > TRAIN['max_len']: continue
                if any(abs(r[0]['t'] - x) < 0.02 for x in EXCLUDE.get(rid, ())): continue
                trains.append(r)
        trains = sorted(trains, key=lambda t: -np.median([e['look'] for e in t]))[:cap]
        if not trains: print('no trains from', rid); continue
        vi_ = len(voices); voices.append((0, vi_, [], rid))
        for t in trains:
            t0 = t[0]['t'] - t[0]['pad']
            # every train at the same peak (0.25): they differed by up to 12 dB, and the loud ones clipped in the game; the planner's own level walk gives the variety
            parts = []
            for e in t:
                q0 = M.quant(np.asarray(e['E']), e['peak_db']); y = M.synth(M.dequant(q0), 1, modes=e['modes'], padf=e['padf']); o = int(round((e['t'] - e['pad'] - t0) * M.SR)); parts.append((o, y))
            tr = np.zeros(max(o + len(y) for o, y in parts)); 
            for o, y in parts: tr[o:o + len(y)] += y
            sh = 20 * np.log10(0.25 / np.abs(tr).max()); blob = bytearray([len(t)]); end = 0
            for e in t:
                E = np.asarray(e['E']) + sh; q = M.quant(E, E.max())
                modes = [(f, A * 10 ** (sh / 20), tau, ph) for f, A, tau, ph in e['modes']]
                off = int(round((e['t'] - e['pad'] - t0) * M.SR / M.HOP))
                blob += vi(off) + pack(q, modes, e['padf']); end = max(end, off * M.HOP + (q.shape[1] + 1) * M.HOP)
            notes.append((vi_, t, bytes(blob), int(end * 1000 / M.SR)))
    hdr = b'GULL' + bytes([1, len(voices)])
    for kind, vid, rh, _ in voices:
        hdr += bytes([kind, vid, len(rh)])
        for s_ in rh: hdr += bytes([len(s_)]) + bytes(s_)
    body = hdr + struct.pack('<H', len(notes))
    for vid, t, blob, d in notes:
        body += struct.pack('<BBBHHbBH', vid, 3, 0, max(d, 1), 500, 0, 8, len(blob)) + blob
    gz = gzip.compress(body, 9); open(out, 'wb').write(gz)
    print('claps: %d voices, %d whole trains (%d claps; %.1f s median), %d B gzipped' % (len(voices), len(notes), sum(len(t) for _, t, _, _ in notes), np.median([d for *_, d in notes]) / 1000, len(gz)))
    json.dump({str(v[1]): v[3] for v in voices}, open(out + '.credits.json', 'w'))
    for vid, t, blob, d in notes: print('  train of %d claps, %d ms, claps at %s' % (len(t), d, [round(e['t'] - t[0]['t'], 2) for e in t]))


if __name__ == '__main__':
    main(*sys.argv[1:3])
