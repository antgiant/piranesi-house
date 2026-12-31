#!/usr/bin/env python3
"""Choose the notes that ship in the game and write public/gull.bin.gz (what src/audio/gull/ reads).
usage: python3 -I scripts/birds/gull_ship.py LIB.pkl OUT.bin.gz [CREDITS.json]
Selection: per voice (a recording) and position class (opening, middle, ending notes of a long call; any note otherwise) the notes that differ most from one another
(farthest-point choice in length, pitch and loudness), best scoring first. Each note is stored at the smallest compression level that keeps its sound within look 0.94
of 0.975 of the uncompressed note (see gull_pack.py), so simple notes cost little and complex ones keep their detail. The budget was raised for this (check-budget.mjs).

File layout (little-endian), then gzip:
  'GULL', version u8 = 1
  nVoices u8; per voice: kind u8 (KINDS), id u8, nSeq u8; per sequence: len u8, len x u8 gaps in 10 ms units (capped at 2.5 s)   -- the rhythm of a real train or bout
  nNotes u16; per note: voice u8, class u8 (0 opening, 1 middle, 2 ending, 3 any), sub u8 (0 none, 1 yow, 2 kek), dur u16 (ms), f0med u16 (Hz), tone i8 (dB x 2),
                        level u8, length u16, then the note: level-coded recipe (gull_pack.encode)
KINDS = long 0, yow 1, kek 2, mew 3, beg 4, flight 5, alarm 6"""
import gzip, json, os, pickle, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_pack as P, gull_resynth as G

KINDS = {'long': 0, 'yow': 1, 'kek': 2, 'mew': 3, 'beg': 4, 'flight': 5, 'alarm': 6}
# (kind, recording, {class: how many}, optional filter on the library note)
PLAN = [
    ('long', 'long_XC412743', {0: 3, 1: 6, 2: 4}, None),
    ('long', 'long_XC330973', {0: 2, 1: 5, 2: 3}, None),
    # the yow is the owner's smooth calls, all four measured groups (A short falling, B, C, D); the burst calls are left out of it (they are the kek, below)
    ('yow', 'alarm_OWN4', {3: 12}, lambda n: n.get('cluster') in (0, 1) and not is_burst_call(n)),
    ('yow', 'alarm_OWN1', {3: 7}, lambda n: n.get('cluster') == 2 and not is_burst_call(n)),
    ('yow', 'alarm_OWN3', {3: 10}, lambda n: n.get('cluster') == 3 and not is_burst_call(n)),
    # the kek: a run of short separate bursts, each its own note (gull_kek.py; set KEK_LIB to its output)
    ('kek', 'kek_OWN1', {3: 30}, None),
    ('mew', 'mew_XC112581', {3: 9}, None),
    ('mew', 'mew_XC1150087', {3: 6}, None),
    ('beg', 'beg_XC436943', {3: 7}, None),
    ('beg', 'beg_XC845875', {3: 7}, None),
    ('flight', 'flight_XC636548', {3: 8}, None),
    ('alarm', 'alarm_XC804195', {3: 7}, None),
]


# the owner's calls that are a run of short bursts (found by listening: a kek, not a yow), as (recording, start in s)
BURST_CALLS = [('alarm_OWN1', t) for t in (21.45, 39.78, 51.49, 53.94, 58.32, 34.3)] + [('alarm_OWN4', t) for t in (0.9, 1.88, 2.75, 14.02, 20.24)]


def is_burst_call(n):
    return any(n['rid'] == r and abs(n['start'] - t) < 0.05 for r, t in BURST_CALLS)


def feat(n):
    return np.array([np.log(n['dur']) / 0.45, np.log(n['f0med']) / 0.12, n['tone_db'] / 5.0])


def cls_of(n, long_kind):
    if not long_kind:
        return 3
    return 0 if n['idx'] < 3 else (2 if n['idx'] >= n['ntrain'] - 3 else 1)


def pick(cands, k):
    """k notes that differ most from one another, starting from the best scoring."""
    cands = sorted(cands, key=lambda n: -n['score'])
    out = [cands[0]]
    while len(out) < min(k, len(cands)):
        rest = [c for c in cands if c not in out]
        out.append(max(rest, key=lambda c: min(np.linalg.norm(feat(c) - feat(o)) for o in out) + 0.6 * c['score']))
    return out


def rhythms(lib, rid, kind, rng):
    """A few real gap sequences of this voice, in 10 ms units, to give the shipped call its timing."""
    ns = sorted((n for n in lib['notes'] if n['rid'] == rid), key=lambda n: n['start'])
    trains = {}
    for n in ns:
        trains.setdefault(n['train'], []).append(n)
    seqs = []
    if kind == 'kek':
        runs = {}
        for n in ns:
            runs.setdefault(n['train'], []).append(n)
        return [[int(min(max((b['start'] - a['start']) * 100, 5), 250)) for a, b in zip(r[:-1], r[1:])] for r in runs.values() if len(r) >= 3]      # the real gaps of each real run
    if kind == 'long':
        for t in sorted(trains.values(), key=len, reverse=True)[:2]:
            if len(t) >= 8:
                seqs.append([int(min(max((b['start'] - a['start']) * 100, 5), 250)) for a, b in zip(t[:-1], t[1:])])
    else:
        for _ in range(5):
            L = int(rng.integers(8, 16))
            if len(ns) <= L:
                continue
            i0 = int(rng.integers(0, len(ns) - L))
            w = ns[i0:i0 + L]
            seqs.append([int(min(max((b['start'] - a['start']) * 100, 5), 250)) for a, b in zip(w[:-1], w[1:])])
    return seqs


def main(libp, out, credits=None):
    lib = pickle.load(open(libp, 'rb'))
    if os.environ.get('KEK_LIB'):
        lib['notes'] = lib['notes'] + pickle.load(open(os.environ['KEK_LIB'], 'rb'))['notes']
    rng = np.random.default_rng(5)
    voices, notes, cred = [], [], {}
    for kind, rid, want, filt in PLAN:
        pool = [n for n in lib['notes'] if n['rid'] == rid and n['good'] and (filt is None or filt(n))]
        vid = len(voices)
        voices.append((KINDS[kind], vid, rhythms(lib, rid, kind, rng)))
        cred[vid] = rid
        for c, k in want.items():
            cs = [n for n in pool if cls_of(n, kind == 'long') == c] if kind == 'long' else pool
            if not cs:
                continue
            for n in pick(cs, k):
                notes.append((vid, c, 1 if kind == 'yow' else (2 if kind == 'kek' else 0), n))
    blobs, lv_count = [], {}
    peaks = {}                                                    # every voice at the same loudness: median peak 0.22 (the recordings were made at different gains)
    for vid, c, sub, n in notes:
        peaks.setdefault(vid, []).append(np.percentile(np.abs(G.synth_recipe(n['recipe'])), 99.5))
    norm = {vid: 0.22 / (np.median(v) + 1e-9) for vid, v in peaks.items()}
    for vid, c, sub, n in notes:
        n['recipe'] = dict(n['recipe'])
        n['recipe']['lvl'] = float(n['recipe']['lvl']) * norm[vid]
        a = G.synth_recipe(n['recipe'])
        for lv in (4, 3, 2, 1):                                  # the smallest level that keeps the note's look within 0.975 of the uncompressed one
            b = P.encode(n['recipe'], lv)
            sc = P.look(a, G.synth_recipe(P.decode(b, lv)))
            if sc >= 0.975 or lv == 1:
                break
        blobs.append(bytes([lv]) + b)
        lv_count[lv] = lv_count.get(lv, 0) + 1
    body = b'GULL' + bytes([1, len(voices)])
    for kind, vid, seqs in voices:
        body += bytes([kind, vid, len(seqs)])
        for s in seqs:
            body += bytes([len(s)]) + bytes(s)
    body += struct.pack('<H', len(notes))
    for (vid, c, sub, n), blob in zip(notes, blobs):
        body += struct.pack('<BBBHHbBH', vid, c, sub, int(n['dur'] * 1000), int(n['f0med']), int(np.clip(round(n['tone_db'] * 2), -127, 127)), blob[0], len(blob) - 1) + blob[1:]
    z = gzip.compress(body, 9)
    open(out, 'wb').write(z)
    print('%d voices, %d notes; levels used %s; raw %d B, gzipped %d B (%.0f B a note)' % (len(voices), len(notes), dict(sorted(lv_count.items())), len(body), len(z), len(z) / len(notes)))
    if credits:
        json.dump({str(v): r for v, r in cred.items()}, open(credits, 'w'), indent=1)
    return notes, blobs


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
