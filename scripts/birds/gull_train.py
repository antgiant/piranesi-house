#!/usr/bin/env python3
"""A train of notes (a long call, begging, mews): find the notes, group them into trains, rebuild each note with the model and
save every note's measurements and the train's timing.   usage: python3 -I scripts/birds/gull_train.py REC.wav OUTDIR [min_notes]
Writes OUTDIR/trains.json: [{'trains': [[note, ...], ...]}], a note = {'start','end','dur','score','f0_t','f0_hz','steps_t','level_db',...},
and per note OUTDIR/n_TT_NN/{real,synth}.wav."""
import json, os, sys
import numpy as np
from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_resynth as G, gull_batch as B

if __name__ == '__main__':
    rec, out = sys.argv[1:3]
    min_notes = int(sys.argv[3]) if len(sys.argv) > 3 else 6
    sr, x = wavfile.read(rec)
    x = x.astype(float) / 32768 if x.dtype == np.int16 else x.astype(float)
    notes = B.find_notes(x, sr)
    trains, cur = [], []
    for a, b in notes:
        if cur and a - cur[-1][1] > 0.7:
            trains.append(cur)
            cur = []
        cur.append((a, b))
    if cur:
        trains.append(cur)
    trains = [t for t in trains if len(t) >= min_notes]
    res = []
    for ti, t in enumerate(trains):
        r = []
        for ni, (a, b) in enumerate(t):
            try:
                sc, P = G.main(rec, max(a - 0.03, 0), b + 0.05, a, b, os.path.join(out, 'n_%02d_%02d' % (ti, ni)), return_params=True)
                P.update(start=float(a), end=float(b), idx=ni, train=ti)
                r.append(P)
            except Exception as ex:
                print('train %d note %d FAILED %r' % (ti, ni, ex))
        res.append(r)
    os.makedirs(out, exist_ok=True)
    json.dump(res, open(os.path.join(out, 'trains.json'), 'w'))
    print('%d trains, notes per train %s, median look %.3f' % (len(res), [len(r) for r in res], np.median([p['score'] for r in res for p in r]) if res else 0))
