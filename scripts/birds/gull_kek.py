#!/usr/bin/env python3
"""The gull's kek: a run of three to five short separate bursts, about 0.1 s each and five a second (the owner's first recording, alarm_OWN1).
Each burst is modelled as a note of its own (gull_resynth), in the same form as gull_library's notes, and the real runs' timing is kept for the rhythm.
usage: python3 -I scripts/birds/gull_kek.py OWN1.wav OUT.pkl      (OUT is a scratch file, derived from the owner's recording: not for the repository)
Found by listening with the owner: the earlier kek (group A) was a yow; the burst runs sit in the first recording only; a 0.04 s burst that ended the first run was another bird's trill."""
import os, pickle, sys, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_resynth as G

# (start, length) in seconds of every burst, by run, measured in the recording (band 0.7 to 4.5 kHz, a rise of 18 dB over the floor; the 52.8 s run, shorter and faster, is a different call)
RUNS = [[(10.321, 0.104), (10.552, 0.1), (10.764, 0.092), (10.943, 0.088)], [(30.383, 0.112), (30.598, 0.096), (30.786, 0.096), (30.966, 0.092)],
        [(33.915, 0.108), (34.114, 0.104), (34.302, 0.096), (34.47, 0.096), (34.629, 0.092)], [(37.738, 0.1), (37.958, 0.092), (38.157, 0.088), (38.341, 0.088)],
        [(39.969, 0.124), (40.149, 0.108), (40.324, 0.104)], [(44.575, 0.112), (44.798, 0.1), (45.153, 0.108)],
        [(56.791, 0.108), (57.022, 0.096), (57.218, 0.092)], [(60.746, 0.104), (60.922, 0.092), (61.109, 0.08)]]

if __name__ == '__main__':
    rec, out = sys.argv[1:3]
    notes, tones = [], []
    tmp = tempfile.mkdtemp()
    for ti, run in enumerate(RUNS):
        for bi, (s, d) in enumerate(run):
            a, b = s - 0.01, s + d + 0.01
            sc, P = G.main(rec, max(a - 0.03, 0), b + 0.05, a, b, os.path.join(tmp, 'n_%02d_%02d' % (ti, bi)), return_params=True)
            rc = P.pop('recipe')
            notes.append({'rid': 'kek_OWN1', 'kind': 'kek', 'train': ti, 'idx': bi, 'ntrain': len(run), 'start': float(s), 'end': float(s + d), 'dur': float(d), 'score': float(sc),
                          'f0med': float(np.median(P['f0_hz'])), 'good': True, 'tone_rms': float(P['tone_rms']), 'cluster': None, 'recipe': {k: np.asarray(v) for k, v in rc.items()}})
            tones.append(P['tone_rms'])
    med = float(np.median(tones))
    for n in notes:
        n['tone_db'] = float(20 * np.log10(max(n.pop('tone_rms'), 1e-9) / med))
    pickle.dump({'notes': notes, 'runs': [[float(s) for s, _ in r] for r in RUNS]}, open(out, 'wb'))
    print('%d kek bursts in %d runs, look median %.3f min %.3f' % (len(notes), len(RUNS), np.median([n['score'] for n in notes]), min(n['score'] for n in notes)))
