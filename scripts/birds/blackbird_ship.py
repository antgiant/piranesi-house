#!/usr/bin/env python3
"""Choose the blackbird motifs that ship and write public/blackbird.bin.gz (what src/audio/gull/ reads, same 'GULL' layout as the other species).
usage: python3 -I scripts/birds/blackbird_ship.py TRN_ROOT OUT.bin.gz [ALARM_ROOT]   (ALARM_ROOT: folders call_ID/notes.pkl from bird_train.py; the alarm notes use the rook's fine model, level byte 2)
One voice per recorded bird (a dawn singer). Notes are song motifs: cls 0 opening, 1 middle, 2 ending (the high twitter), level byte 9 = sinusoidal tracks (bird_tracks.pack, D=2).
A voice's rhythms are its real strophes: the silence after each motif, in 10 ms units (the planner puts the next motif that long after this one ends).
Every strophe is scaled to the loudness of the other birds' (99.5th-percentile peak 0.22), keeping the loudness of its parts relative to each other."""
import gzip, json, os, pickle, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird_tracks as T
import bird_sf as B
import bird_ship as RS

T.D = 2
MIN_LOOK, MIN_DUR = 0.88, 0.06


def main(root, out, alarm_root=None, max_bytes=275000):
    voices, notes, credits = [], [], {}
    for d in sorted(os.listdir(root)):
        pk = os.path.join(root, d, 'strophes.pkl')
        if not os.path.exists(pk): continue
        S = [s for s in pickle.load(open(pk, 'rb')) if s['look'] >= MIN_LOOK]
        if not S: continue
        vid = len(voices); rhythms = []
        for s in S:
            ms = [m for m in s['motifs'] if m['t1'] - m['t0'] >= MIN_DUR]
            if len(ms) < 2: continue
            # scale the strophe to the common loudness, measured on the rebuilt sound
            y = np.concatenate([np.zeros(0)] + [T.synth(m['A']) for m in ms])
            k = 0.22 / (np.percentile(np.abs(y), 99.5) + 1e-9)
            for m in ms:
                for tr in m['A']['tracks']: tr['a'] = list(np.array(tr['a']) * k)
            for j, m in enumerate(ms):
                allf = [(max(t['a']), np.median(t['f'])) for t in m['A']['tracks']]
                f0 = int(max(allf)[1]) if allf else 0
                notes.append({'vid': vid, 'cls': m['cls'], 'dur': m['t1'] - m['t0'], 'f0': f0, 'A': m['A'], 'look': s['look']})
            rhythms.append([int(min(max(m['gap_after'] if m['gap_after'] is not None else 0.0, 0.0) * 100, 250)) for m in ms[:-1]])
        voices.append((0, vid, [r for r in rhythms if len(r) >= 2][:6], d))
    nsong = len(voices)
    alarm = []
    if alarm_root:
        for d in sorted(os.listdir(alarm_root)):
            pk = os.path.join(alarm_root, d, 'notes.pkl')
            if not os.path.exists(pk): continue
            ns = pickle.load(open(pk, 'rb'))
            good = [n for n in ns if n['look'] >= 0.93 and n['snr'] >= 15 and 0.07 <= n['dur'] <= 0.6 and 'M' in n['A']]
            if len(good) < 3: continue
            ns_s = sorted(ns, key=lambda n: n['start']); bouts, cur = [], [ns_s[0]]
            for a, b in zip(ns_s[:-1], ns_s[1:]):
                if b['start'] - a['start'] > 1.5: bouts.append(cur); cur = []
                cur.append(b)
            bouts.append(cur)
            rh = [[int(min(max((b['start'] - a['start']) * 100, 5), 250)) for a, b in zip(bt[:-1], bt[1:])][:40] for bt in bouts if len(bt) >= 4][:3]
            want = 5
            feat = lambda n: np.array([np.log(n['dur']) / 0.5, np.log(np.median(n['A']['f0'])) / 0.25, np.log(RS.spectral_centroid(n['A'])) / 0.4])
            pool = sorted(good, key=lambda n: -n['look']); pick = [pool[0]]
            while len(pick) < min(want, len(pool)):
                rest = [n for n in pool if n not in pick]
                pick.append(max(rest, key=lambda n: min(np.linalg.norm(feat(n) - feat(p)) for p in pick) + 2 * n['look']))
            vid = len(voices); voices.append((1, vid, rh, d))
            for n in pick: alarm.append((vid, n))
    def blob(n): return T.pack(n['A'], 3)
    # trim to the size budget: drop the worst-scoring notes until it fits (keeping at least a few of each class per voice)
    while True:
        body = b''.join(blob(n) for n in notes)
        z = len(gzip.compress(body, 9))
        if z <= max_bytes: break
        cand = sorted([i for i, n in enumerate(notes) if sum(1 for q in notes if q['vid'] == n['vid'] and q['cls'] == n['cls']) > 4], key=lambda i: notes[i]['look'])
        if not cand: break
        for i in sorted(cand[:max(3, len(cand) // 25)], reverse=True): del notes[i]
    hdr = b'GULL' + bytes([1, len(voices)])
    for kind, vid, rh, _ in voices:
        hdr += bytes([kind, vid, len(rh)])
        for s_ in rh: hdr += bytes([len(s_)]) + bytes(s_)
    out_b = hdr + struct.pack('<H', len(notes) + len(alarm))
    for n in notes:
        b = blob(n); out_b += struct.pack('<BBBHHbBH', n['vid'], n['cls'], 0, int(n['dur'] * 1000), n['f0'], 0, 9, len(b)) + b
    if alarm:
        B.GL = 12                                                  # loudness on the consistent rebuild, as for the rook
        pk = [np.percentile(np.abs(B.synth(n['A'])), 99.5) for _, n in alarm]
        for (vid, n), p in zip(alarm, pk):
            A = dict(n['A']); A['M'] = A['M'] * (0.22 / (p + 1e-9)); b = RS.encode(A)
            out_b += struct.pack('<BBBHHbBH', vid, 3, 0, int(n['dur'] * 1000), int(np.median(A['f0'])), 0, 2, len(b)) + b
    gz = gzip.compress(out_b, 9); open(out, 'wb').write(gz)
    by = {c: sum(1 for n in notes if n['cls'] == c) for c in (0, 1, 2)}
    print('blackbird: %d alarm notes; song: %d voices, %d motifs (open %d mid %d end %d), %.0f s, gzipped %d B' % (len(alarm), nsong, len(notes), by[0], by[1], by[2], sum(n['dur'] for n in notes), len(gz)))
    json.dump({str(v[1]): v[3] for v in voices}, open(out + '.credits.json', 'w'))


if __name__ == '__main__':
    main(*sys.argv[1:4])
