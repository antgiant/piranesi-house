#!/usr/bin/env python3
"""Choose the blackbird motifs that ship and write public/blackbird.bin.gz (what src/audio/gull/ reads, same 'GULL' layout as the other species).
usage: python3 -I scripts/birds/blackbird_ship.py TRN_ROOT OUT.bin.gz [ALARM_ROOT]   (ALARM_ROOT: folders with strophes.pkl made with blackbird_train.py ... alarm: each train of notes is a unit, each note a motif; same tracks model, level byte 9)
One voice per recorded bird (a dawn singer). Notes are song motifs: cls 0 opening, 1 middle, 2 ending (the high twitter), level byte 9 = sinusoidal tracks (bird_tracks.pack, D=2).
A voice's rhythms are its real strophes: the silence after each motif, in 10 ms units (the planner puts the next motif that long after this one ends).
Every strophe is scaled to the loudness of the other birds' (99.5th-percentile peak 0.22), keeping the loudness of its parts relative to each other."""
import gzip, json, os, pickle, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird_tracks as T

T.D = 2
MIN_LOOK, MIN_DUR = 0.88, 0.06


def collect(root, kind, voices, notes, min_look, min_dur, max_rh):
    """one voice per recording folder (strophes.pkl): its units' motifs as notes, scaled strophe by strophe to the common loudness; its rhythms are the real silences after each motif"""
    for d in sorted(os.listdir(root)):
        pk = os.path.join(root, d, 'strophes.pkl')
        if not os.path.exists(pk): continue
        S = [s for s in pickle.load(open(pk, 'rb')) if s['look'] >= min_look]
        if not S: continue
        vid = len(voices); rhythms = []
        for s in S:
            ms = [m for m in s['motifs'] if m['t1'] - m['t0'] >= min_dur]
            if len(ms) < 2: continue
            y = np.concatenate([T.synth(m['A']) for m in ms])
            k = 0.22 / (np.percentile(np.abs(y), 99.5) + 1e-9)
            for m in ms:
                for tr in m['A']['tracks']: tr['a'] = list(np.array(tr['a']) * k)
            for m in ms:
                allf = [(max(t['a']), np.median(t['f'])) for t in m['A']['tracks']]
                notes.append({'vid': vid, 'cls': m['cls'], 'dur': m['t1'] - m['t0'], 'f0': int(max(allf)[1]) if allf else 0, 'A': m['A'], 'look': s['look']})
            rhythms.append([int(min(max(m['gap_after'] if m['gap_after'] is not None else 0.0, 0.0) * 100, 250)) for m in ms[:-1]])
        voices.append((kind, vid, [r for r in rhythms if len(r) >= 2][:max_rh], d))


def blob(n): return T.pack(n['A'], 3)


def main(root, out, alarm_root=None, max_bytes=275000):
    voices, notes = [], []
    collect(root, 0, voices, notes, MIN_LOOK, MIN_DUR, 6)
    nsong = len(voices); n_song_notes = len(notes)
    if alarm_root:
        collect(alarm_root, 1, voices, notes, 0.8, 0.04, 14)
        # an alarm note is short (a few merged ones are longer: dropped); keep the best-scoring that fit 70 KB, at least a handful of each position
        alarm = [n for n in notes[n_song_notes:] if n['dur'] <= 0.4]
        while len(gzip.compress(b''.join(blob(n) for n in alarm), 9)) > 70000:
            alarm.remove(min((n for n in alarm if sum(1 for q in alarm if q['cls'] == n['cls']) > 8), key=lambda n: n['look']))
        notes[n_song_notes:] = alarm
    # trim the song to the size budget: drop the worst-scoring motifs until it fits (keeping at least a few of each class per voice)
    while True:
        z = len(gzip.compress(b''.join(blob(n) for n in notes[:n_song_notes]), 9))
        if z <= max_bytes: break
        cand = sorted([i for i, n in enumerate(notes[:n_song_notes]) if sum(1 for q in notes[:n_song_notes] if q['vid'] == n['vid'] and q['cls'] == n['cls']) > 4], key=lambda i: notes[i]['look'])
        if not cand: break
        for i in sorted(cand[:max(3, len(cand) // 25)], reverse=True): del notes[i]; n_song_notes -= 1
    hdr = b'GULL' + bytes([1, len(voices)])
    for kind, vid, rh, _ in voices:
        hdr += bytes([kind, vid, len(rh)])
        for s_ in rh: hdr += bytes([len(s_)]) + bytes(s_)
    out_b = hdr + struct.pack('<H', len(notes))
    for n in notes:
        b = blob(n); out_b += struct.pack('<BBBHHbBH', n['vid'], n['cls'], 0, int(n['dur'] * 1000), n['f0'], 0, 9, len(b)) + b
    gz = gzip.compress(out_b, 9); open(out, 'wb').write(gz)
    by = {c: sum(1 for n in notes[:n_song_notes] if n['cls'] == c) for c in (0, 1, 2)}
    print('blackbird: %d alarm notes in %d voice(s); song: %d voices, %d motifs (open %d mid %d end %d), gzipped %d B' % (len(notes) - n_song_notes, len(voices) - nsong, nsong, n_song_notes, by[0], by[1], by[2], len(gz)))
    json.dump({str(v[1]): v[3] for v in voices}, open(out + '.credits.json', 'w'))


if __name__ == '__main__':
    main(*sys.argv[1:4])
