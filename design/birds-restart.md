# Birds, starting again (notes to myself)

**State.** All bird *sound* code was removed (commit after 56b7425). Left alone: which birds are where and when (`src/sim/light.ts`, `src/sim/seasons.ts`, `src/world/hall.ts` bird halls, `speciesFor` and the scene `birds` field), the narration (`narrator.ts`, `nature.ts`), the Settings toggle for birds, and tests for those.
`AudioEngine.bird()` in `src/audio/engine.ts` is an empty stub that only counts a call: a new voice has one place to go. Size budget is back to 170 KB JS / 230 KB total / 150 KB any file (gzipped); now 134 KB JS.
The removed code is all in git: `git show 56b7425:src/audio/birdsynth.ts` (and birdsong.ts, birdcalls.ts, birdlib.ts, colonybed.ts, scripts/birds/*). Read it for ideas; do not restore it wholesale.
The owner chose synthesis only (no shipped audio). Almost every usable recording is CC BY-NC-SA, Macaulay is © Cornell: measure from recordings, keep none in the repository.

## What the owner needs to hear
A colony that sounds like XC599932 (the Robin Hood's Bay dawn colony) and a flock like ML278198681 and ML547765491 (Venetian Shores Park): many individual birds, a bed of far ones, the real MIX of call kinds, each call real-looking on a spectrogram next to the original. The owner judges by ear AND by spectrogram, and was repeatedly sent sounds that were visibly wrong. Never send a sound that has not been compared, call by call, with the real one.

## Process lessons (the expensive ones)
1. **Judge against the real call, every call, before sending anything.** Make a contact sheet of ALL calls (real above, synth below), never a hand-picked few. A look score (correlation of the blurred spectrograms, 150 Hz to 6 kHz) matched the eye: 0.82 to 0.96 good, under 0.75 visibly wrong. Only 7 of 32 clean calls passed with the old synthesis.
2. Round-trip checks (analyse my own synthesis with my own analyser) and band-average spectra said "the same" when the spectrograms were not. They cannot find a wrong pitch track, a missing step, a noise haze or a smooth line that should be rough.
3. The pitch tracker (harmonic-sum Viterbi) chooses an octave, a harmonic or a subharmonic wrongly on many calls (a bird with an alternating-period voice has a weak line half-way). Check every contour against the spectrogram, restrict the range per recording.
4. A median over calls is not a bird: fifty copies of one voice sound like five birds. Each call must be a real individual's; a colony is many individuals. Also keep real calls in their own time (apex alignment stretched an onset into a swoop).
5. Things I added that were wrong: harmonic flutter and pitch jitter (a vibrating plate), a long tail (a held tone), a pure arch for the chick call (a drill), synthetic rustle/wing noise (a broom), a smooth fade (cut short), low-frequency noise (a hoarse low gull), fixed spectrum through the call.
6. Long background jobs died when the shell ended unless started detached; keep a "done" marker file. A stop hook insists on commit and push (the branch is `claude/house-plan`; `main` only when the owner says "push live"). `scripts/birds/library.json` was too big for the commit hook.

## What was measured (own words; trust the numbers, not the code)
- **Real calls**: hold their level to near the end (-2 to -4 dB through the body), fall about 15 dB in the last tenth of a second and stop (about -26 dB at 0.8 of the call, -43 at 0.9). Onset about -6 dB. Harmonic lines are smooth (real vibrato is slow, 6 to 13 a second, and small); many calls are two notes with an abrupt pitch step; some are noise-dominated (squeals); some have a second, non-harmonic ridge near 1.4 to 1.5 times the pitch (about half of gull calls, 9 to 11 dB down, for a fifth to a quarter of the call).
- **Gull call kinds** (Xeno-canto type tags, 532 recordings read; no open labelled dataset exists): alarm 0.10 s, about 860 Hz, rough; flight 0.16 s, about 790 Hz; long call 0.19 s, 1270 Hz, clean; plain call 0.20 s, 1120 Hz; begging 0.20 s, 1370 Hz, rough and pulsed about 45 a second. A colony's calls by nearest neighbour: about a third flight-like low rough calls, a fifth alarm, a third mews and long-call notes, 10 to 30% begging where there are young. Winter flock: long trains of 10 to 25 "kek" pulses at about six a second, fundamental 1.7 to 1.9 kHz. Choking: trains of 5 to 12 pulses at 3 to 5.5 a second, each 0.085 s, near 650 Hz. Thin high call of the young: 3.3 to 4.7 kHz pure tone, 0.1 to 0.8 s (a screen grab of four chick calls from ML165926 shows thin rising-then-falling arches, 0.3 to 0.5 s).
- **Colony** statistics (20 ms envelope of 0.8 to 6 kHz): 90 to 220 call starts a minute, in a call 50 to 75% of the time, level moving 4 to 10 dB; a feeding flock is bursty (36 gaps over a second in 100, none over six, 50 dB level swing, median pitch 1.67 kHz against 1.27 in a colony, much brighter). Long-term spectrum has far more 200 to 800 Hz than single calls give (mostly the recording's background, wind, many far birds).
- **Albatross** (Laysan): claps are single, slow, 0.33 to 0.45 s apart in runs of seven to eleven, a longer gap now and then, two seconds or more between runs; the apparent claps 0.1 s apart are the pulses of a whirr (pulsed or tonal, 1 s). Each greeting should differ.
- **Sparrow** chirps overlap and answer; no clicks; a pure whistle or a block of noise is wrong. **Rook** was judged decent. **Owl** (barn): a harmonic ridge at 1.7 to 2.2 kHz, 1 to 1.3 s with noise.
- The room echo (`src/audio/room.ts`) turns a pure tone into a long steady whistle-like tail; audition clips used a 4 s hall.

## Where the recordings are (not in the repository: licences)
- Scratchpad `/tmp/claude-0/-home-user-piranesi-house/f7f8e8d9-11bf-5c49-886c-446dd7505cb2/scratchpad/`: `lib/` (many species, Xeno-canto, by group: `gull/ g_alarm/ g_flight/ g_long/ g_song/ g_plain/ beg/ m_duet/ m_domination/ m_mobbing/ m_short/ rook/ sparrow/ blackbird/ buzzard/ owl/ albatross*/ colonyrec/ ind/`), `birds/colony/` (colony and flock recordings: XC599932 599934 1086854 861758 486846 845872 400551), `user/` (the owner's Macaulay screen recordings as wav), `lib/mac/` the four clean alarm calls cut (m1 to m4), `lib/f5`, `lib/f6` the two flocks. Metadata of 1,731 Larus recordings with their type tags: `gull_meta.json`, `larus_meta.json`.
- The owner's originals: `/root/.claude/uploads/f7f8e8d9-11bf-5c49-886c-446dd7505cb2/*ScreenRecording*.m4a`. The four clean alarm calls (ML165926 is the third, with chicks in the background; the first is ML165927; fourth ML165931), a feeding flock (ML278198681), a winter flock (ML547765491): the spoken notes at the end (read with faster-whisper in the scratchpad venv, small.en) give place, time, microphone (Sennheiser MKH 416-T), recorder (Microtrack 2), distance (1 m).
- Python venv with numpy, scipy, matplotlib, faster-whisper: `.../scratchpad/venv`. Render the real engine offline: `scripts/audition/render.mjs`. Spectrogram montage: it was `scripts/birds/spec.py` (in git history).

## Second attempt, step 1: one call matched (offline prototype, `scripts/birds/gull_resynth.py`)
Approach (from the owner's brief): behaviour drives a parametric source plus noise synth; recordings are targets, never playback.
- Target: the alarm call at about 9.0 s in the clean recording m2 (0.5 s, f0 1.25 kHz falling to 0.9 kHz, a quick flick down at the very end).
- Measured per frame from the spectrogram: f0 by harmonic-sum salience (h1 to h4), eight harmonic amplitudes, a second non-harmonic ridge at 1.5 times f0 (present about a seventh to a quarter of the call), noise left over after masking the lines.
- Look score: harmonics alone 0.83; plus residual noise and second voice 0.96; after fixing a time shift (scipy `stft` already returns window-centre times) 0.98 with every frame's tracks kept.
- Reduced to curves: pitch on 12 knots and harmonics as rank-2 log amplitude through the same knots keep 0.95 or better on three different calls of m2 (0.957, 0.957, 0.954). With 8 knots it falls to 0.92: the onset and the end flick need knots of their own.
- Pitfalls found: (a) the onset is noise, so f0 there is unreliable: hold the first clean value; (b) track the last 20 frames on the peak itself or the end flick is lost; (c) noise scaled to the measured residual was too hazy (0.4 of it scored best); (d) the single-peak f0 tracker failed on call c, harmonic-sum salience did not.
- Owner's ear (round 1): noise overpowered the clear "halftone" lines in the onset. Those lines (about 650, 1850, 3100, 4300 Hz) are odd multiples of f0/2: a period-doubled second voice, not a ridge at 1.5 f0 with its own multiples. Modelled as lines at 0.5, 1.5 ... 5.5 times f0, and the onset noise (first 70 ms) halved: the lines now show as in the real call. The look score falls slightly (0.957 to 0.952) because it does not reward them; trust the picture.
- Not yet done: judged again by the owner's ear; onset is softer than the real 5 ms attack; noise bed is a little smeared; only one recording (one bird) and one call kind; no VoiceProfile, no behaviour, no TypeScript port, nothing in the engine.

## Second attempt, step 2: the same model on three more recordings (m1, m3, m4; 108 isolated alarm calls)
Run with `scripts/birds/gull_batch.py REC.wav OUTDIR` (finds the calls, runs `gull_resynth.py` on each, prints a table). Look scores:
m3 37 calls, median 0.961, all 0.91 or more; m1 23 calls, median 0.907, none under 0.86; m4 48 calls, median 0.895, four under 0.75
(two are another call kind, see below). Together: 72 of 108 at 0.9 or more, 32 at 0.75 to 0.9, 4 under 0.75. The owner has judged the
first m2 call (and the version with the halftone lines) by ear: "excellent reproductions, can barely tell them apart".
- **The owner's steer:** individual gulls sound very similar, so do not spend effort on per-bird voice variation for gulls (it is for
  later species). A mix of call types and call variants should be enough for gulls.
- **Bugs that were not the model:** (a) `para()` (parabolic peak) blew up to 1e36 on a flat peak: clamp it; (b) the call detector
  converted envelope indices with 5 ms instead of the real hop (220 samples = 4.99 ms): 0.1 s drift at 46 s, so late calls were cut
  in the wrong place and scored 0.6 to 0.7. Always check the time axis before blaming the synthesis.
- **Model changes that mattered:** pitch tracked by Viterbi over the harmonic-sum salience with a small gliding cost and a flat jump
  cost, so a two-note call's pitch step is followed (single-peak tracking cannot jump); steps kept as two neighbouring knots and
  smoothing never crosses one; knots chosen where the curve is worst until it is within 1.2% (8 to 14 for a simple call, 20 to 38
  for steps or a wave, 36 knots for five vibrato-like cycles); noise estimated as 1.2 times the band median so stray lines cannot
  inflate it.
- **Call types seen:** a single falling note (m3, most of m4); two notes with an abrupt pitch step (most of m1, a third of m4); trains
  of short rising-falling pulses (m1); a wave (about five slow cycles of pitch, m1); and a dense, squealing call with a pitch below
  750 Hz (end of m4, not handled: calls 45 and 47 of m4, 0.64 and 0.67).
- **Known flaws:** after a pitch step the synthesis switches about 35 ms earlier than the real call in at least one m1 call (not yet
  explained: the step tracker reads the change in the frame before the picture shows it); a patch of noise haze at the second note
  of some two-note calls where the real has a shorter burst; less onset noise scores lower (0.5 of the measured level is kept), even
  though the owner liked the clear halftone lines.
- **Not done:** the other call kinds (long call, mew, choking train, begging), the order and spacing of calls in a series, the
  procedural grammar that produces these curves from a call kind and a mood (so far each call is analysed from a recording,
  not generated), the TypeScript port and the engine.

## Second attempt, step 3: the rasp, the pop and the closing click (owner's ear, round 2)
Owner on m3_9 (and the others): the biggest audible difference is the start and the end. The real call has a noisy rasp (throat) and
then an immediate pop to full level on the lines; at the end the tone stops suddenly as the pitch dives, and a quick closing sound
follows. The synth blurred all of that together and so sounded gentler and less abrasive.
- **Why:** loudness and noise were measured through a 23 ms window and smoothed, so a 2 ms pop became a 30 ms ramp and the click had no
  place to live. The harmonics also stopped at 8 kHz; the real lines go past 9 kHz (the 6 to 12 kHz band was about 9 dB too quiet).
- **What the real call does (m3_9, 14.19 to 14.46 s):** rasp 14.19 to 14.23 (low, pulsed noise, tone 10 dB down); at 14.231 the line level
  jumps about 11 dB in 2 ms (with a dip just before it); full level to 14.37; the level collapses around 14.395 as the pitch dives from
  1.4 to 0.9 kHz; a short broadband click at about 14.445; finished by 14.46.
- **Fix:** a second, fine analysis (5.8 ms window, 0.7 ms hop): a gain (real line level over synth line level) stored as a few dB
  knots (5 to 36 per call), and the noise bed per fine frame (24 bands, 250 Hz to 12 kHz, low-percentile estimate, lines masked, mask
  widened while the pitch moves but never wider than the gap between halftone lines). Harmonics to 12 kHz, halftone lines to 9.5 times f0.
  Units are now true amplitudes: the old tone scale was wrong by a constant that the final level match hid, and the old noise factor
  of 0.4 was partly compensating for it. The final level correction is now 0.94 to 1.08 on every call.
- **Fine measure (1 ms level contours against the real call, m3_9, 14.185 to 14.47 s):** RMS error in the f0 line band 16.3 dB before,
  3.4 dB after; 2 to 4 kHz 20.1 to 4.7 dB; 6 to 12 kHz 12.8 to 6.5 dB. The line reaches -24 dB 26.5 ms after the start in the real call.
- **The look score falls** (m3 median 0.961 to 0.916, m1 0.907 to 0.843, m4 0.895 to 0.861) because it blurs 23 ms, cannot see a 2 ms pop,
  and punishes noise whose random detail cannot match the real. Trust the 1 ms contours and the 5.8 ms spectrograms for this; do not
  tune the look score back up. (`scripts/birds/gull_resynth.py` prints both; the fine plot was a scratch script.)
- **Mistakes on the way:** a noise estimate taken near the lines was inflated by halftone lines (tone too quiet in the rasp of m2);
  a mask that grew with harmonic number covered the whole spectrum where halftone lines are only half an f0 apart (a hole above 8 kHz);
  and line smear during the end dive read as a false click. Always check the original (m2) call after changing the noise.
- **Still different on m3_9:** the first 50 ms after the pop is about 5 dB brighter above 6 kHz in the real call; from 14.32 to 14.39 the
  line band is about 2 dB too loud. m2: the f0 line in its rasp is 5 to 8 dB too quiet and a faint haze trails 25 ms after the end.

## Second attempt, step 4: m1_16, the two-note call (the owner approved m3_9 and the m2 call as "perfect")
- **Pitch step 50 ms early (the long-standing m1 flaw, found).** Where the old note is fading and the new one is not yet there, the old
  and the new pitch score alike and the Viterbi path jumps at the earliest tie. The fine window shows the truth (the new line rises from
  0.01 to 0.06 within 12 ms at 32.308 s; the tracker said 32.254). Fix: after the Viterbi, put each step where the lines of the new pitch
  overtake the old at 0.7 ms resolution. **Only for a real step**: steady pitch on both sides (peak-to-peak under 3% over 6 frames,
  sampled 3 to 14 frames away from the jump). The first version applied it to every large jump and flattened a real glide (m4 call 35:
  a 1550 to 1100 Hz glide became two plateaus; mean score fell 0.015). A glide is not a step.
- **Onset sweep.** Real onsets can sweep: m1_16 rises from about 1030 to 1250 Hz over 31.845 to 31.885 s, then drops to the body pitch
  1076 Hz at 31.897 s. The 23 ms window cannot see that and the 5.8 ms one cannot resolve the lines: the first 55 ms are tracked on an
  11.6 ms window (smooth path, no jumps) instead of holding the first value. Neutral to slightly positive on the scores (+0.003).
- **Noise floor 10 dB too high between the lines (the big one).** The 5.8 ms window leaks energy from strong lines into the gaps, and that
  was counted as noise: red all over the body in the synth minus real plot. In the steady body the long window's estimate is now a ceiling
  on the fine one; the fine estimate stays for the onset rasp (first 70 ms) and the end (last 50 ms). Raised every score: m1_16 0.884 to
  0.929, m3_9 0.913 to 0.967, m2 first call 0.922 to 0.964. (So most of the "look score falls" in step 3 was this haze, not the fine events.)
- **Totals (108 calls of m1, m3, m4):** m3 median 0.964 (36 of 37 at 0.9 or more), m1 0.897 (11 of 23), m4 0.907 (29 of 48); 76 of 108 at 0.9
  or more, 2 under 0.75 (the dense squealing calls). No failures; final level correction 0.45 to 1.35 (the extremes are the squeals).
- **Still different on m1_16:** the onset sweep is a few crisp lines in the real call and a hazier fan in the synth; the first line
  in the second note dips 15 dB mid-note in the real call and stays level in the synth (the rank-3 shape cannot do a single line's own
  dynamics); the step itself is a 3 ms glide in the synth and an instant change in the real.
- **Biphonation in some m4 calls** (m4 call 35, 40.47 to 40.60 s): two independent voices, a line at 1550 Hz and another at 2200 Hz
  with their sum (3750 Hz) and 2 times the higher one: not a harmonic series. The model fakes it with harmonics of one pitch plus
  the halftone lines; a true two-source model is needed if it is audible.

## Second attempt, step 5: m4_28 (notes 1 and 3 match; note 2 is the question)
- m4_28 (32.77 to 33.23 s): a swoop, note 1 at 1500 Hz, a step to note 2 (32.90 to 32.98, lines at 1450, 2150, 3600, 4300, 5800, 6450,
  7200 Hz), a step back to a falling note 3 (1450 to 1100 Hz), the end dive and a closing burst. Pop, start peak and closing burst are right at
  0.7 ms resolution. Look score 0.919.
- **Note 2 is a pitch-range question.** The lines are the 2nd, 3rd, 5th, 6th, 8th, 9th and 10th of about 718 Hz, below the old search floor of 750 Hz,
  so the tracker followed the 2nd harmonic (1450 Hz). With `CAND_LO=500 NHARM=6` the tracker finds 718 Hz by itself. But a note-2 reading of
  "f0 = 2150 with a faint second voice at 1450 Hz and its sums" (3600 = 1450 + 2150, 4300 = 2 x 2150) fits as well: the two readings are the same
  lines. Which one sounds right is for the ear.
- **Harmonic shape is now fitted per steady stretch** (between pitch steps), not once per call: after an octave step "harmonic k" is another
  frequency. Neutral on the scores (m1 0.898, m3 0.964, m4 0.907), more honest; kept.
- **Pitch-range options** (`CAND_LO`, `NHARM` environment variables; the defaults 750 and 4 are the old behaviour): CAND_LO=500 NHARM=6 over all
  108 calls: m1 median 0.911 (15 of 23 at 0.9 or more, was 11), m3 0.962 (37 of 37), m4 0.904 (26 of 48, was 30). A wash on the totals (78 against
  77): left off by default. Calls with an octave-below note (m4_28, m4_35 note 2) are the ones it is for.
- **Still wrong in m4_28 note 2** with either setting: the 1.1 to 1.8 kHz band is about 25 dB too loud in the synth (real -55 dB, synth -28 dB);
  probably the halftone second voice firing in that note (its 1.5 x f0 test finds something near 1077 Hz). Not yet checked.

## Rebuilding the working files after a lost container (learned the hard way, Dec 2026)
A new cloud container keeps the repository and nothing else: no scratchpad, no recordings, no Python packages. What to do:
- **The owner's originals** are the six screen recordings `ScreenRecording_11-14-2026_22-09-22_1.mp4`, `22-13-44`, `22-15-49`, `22-18-49`, `22-29-00`, `22-38-49` (the owner re-attaches them; they are not in the repository, licences). Each has audio (AAC 44.1 kHz stereo).
  Extract: `ffmpeg -i X.mp4 -vn -ac 1 -ar 44100 rN.wav`. The first four are the clean alarm-call series (an intro, the calls, then the owner's spoken notes at the end), the fifth the feeding flock, the sixth the winter flock.
- **Cut the call series** (leave out the intro and the speech): r1 from 7 s for 62 s, r2 from 8 s for 71 s, r3 from 3 s for 110 s, r4 from 4 s for 52 s. `gull_batch.py` on these gave medians 0.906, 0.871, 0.964, 0.908 (c1 to c4), no failures, the same as before the move.
- **Python:** `python3 -m venv venv; venv/bin/pip install numpy scipy matplotlib` (needs nothing else). Run scripts with `-I`.
- **Other recordings (could not be fetched in this container):** Xeno-canto's API (v3) needs an account key and its website is behind a bot check (do not try to get round it);
  Wikimedia Commons has about 20 usable gull files (Xeno-canto uploads among them, e.g. XC436943 begging, XC707075 flight call, XC488995 colony; Ring-billed XC75111; Larus fuscus and L. marinus
  clips; a 183 s herring-gull recording `W1CDR0001420`), but its file server rate-limited this container's shared address ("wait 603 s", four times, no file delivered). A polite fetcher
  (one request at a time, a 6 s pause, honour `retry-after`, an identifying User-Agent) worked for the API queries but not for the downloads. Retry from another day or another address.
- **The owner's server** (`Server:AI`, `D:\AI`) has no gull files; its system Python has numpy, scipy and matplotlib. The recordings were never on it.

## What the six recordings are (read from the owner's spoken notes, Dec 2026) and the kinds of call in them
All six are Herring Gull, recorded by the same hand: Microtrack 2 recorder, Sennheiser MKH 416T microphone. Speech-to-text (faster-whisper small.en, run on 16 kHz samples; the first pass
garbled the species and missed file 4, a second pass on the intro and the end with a prompt and no speech filter read everything):
- File 1 (22:09): ML165927, 16 June 2011 3:05 pm, Appledore Island, Maine, 70 F, **"Yow and kek-kek alarm call"**, one individual, marine shoreline, 1 m.
- File 2 (22:13): catalog number not heard, 15 June 2011 2:35 pm, 70 F, **"Swoop and soar alarm call"**, one individual, 2 to 10 m.
- File 3 (22:15): ML165926 (heard as 1-5-9-2-6), 16 June 2011 2:54 pm, 70 F, **"Yow and kek-kek alarm calls"**, one individual, 1 m.
- File 4 (22:18): ML165931, 20 June 2011 10:58 am, Smuttynose Island, Maine, 70 F, **"Yow alarm call"**, one individual, 1 m.
- File 5 (22:29): 6 Nov 2020, Venetian Shores Park, Lindenhurst, New York, 65 F, started about 12:44 pm (the feeding flock). File 6 (22:38): 10 Feb 2023, same park, 60 F, about 12:55 pm (the winter flock).
- **Four kinds of call found by measuring the 129 isolated calls of files 1 to 4** (`gull_measure.py`; k-means on log duration, log median pitch, slope, range, parts, turns, second-voice share; the owner is
  to name them by ear): **A** short falling note, 54 calls (0.26 s, 1350 Hz, slope -0.18: all of file 2's 11 clean calls and 41 of file 3's 45); **B** falling "yow", 36 (0.42 s, 2 to 3 parts, slope -0.35; 33 from
  file 4); **C** the same with a two-voice middle part, 12 (all file 4); **D** long steady "yow", 27 (0.6 s, 1070 Hz, flat to rising, a wavy end; 26 from file 1). Typical synth scores: A 0.966, D 0.912, B 0.868, C 0.845.
  Open: "swoop and soar" (file 2) fell into A, so either the measurements cannot separate it or it is that falling note.

## Xeno-canto works now (owner supplied an API key); the long call, first pass
- **How:** API v3 only (`https://xeno-canto.org/api/3/recordings?query=...&key=KEY&per_page=500&page=N`, one request about every 1.2 s). The key is the owner's and lives only in a private file in the
  scratchpad: never in the repository, a note or a log (it was pasted in chat once: the owner may wish to regenerate it). Query tags: `gen:Larus sp:argentatus type:"long call" q:A`; the `type` filter is loose (it matches
  other words in the label), so filter the returned `type` field yourself. The download link in each record (`https://xeno-canto.org/ID/download`) worked without the key (a stereo WAV).
- **Catalogue read:** 3,240 records (Larus q A and B, black-headed gull, Leucophaeus q A). Herring-gull group labels: call 1,576, flight call 835, song 340 (in gulls usually the long call), alarm call 259, nocturnal flight call 197,
  begging call 93, long call 89, duet 32, short call 9, mew call 3, domination 8. No "choking" or "kek" label at all. The `also` field (background species) and `length` are how to find clean ones.
- **Downloaded (scratchpad, not the repository; licences CC BY-NC-SA / BY-NC-ND):** 8 long call, 4 begging, 6 plain call (4 of them American Herring Gull, the owner's bird), 4 alarm, 4 flight call (2 American).
- **Long call, first pass:** XC330973 (a herring gull, France) is clean: a train of notes about 0.2 s long every 0.34 s, each a rise then a hooked fall. The existing note model rebuilt 14 notes at a median look score of 0.864 (0.825 to 0.896), no failures;
  the rebuilt train placed at the real note times looks like the real one in shape. **Problem:** the note finder (`find_calls` with train settings: min_dur 0.06, max_dur 0.6, min_gap 0.02, bridge 0.012) missed three or four quiet notes
  (2.1 to 2.85 s) and lower thresholds fail because a steady background (lines at about 1.2, 2.5, 3.5 kHz) joins everything into one long segment. Needs an onset-based finder that ignores the constant background
  (for example subtract a slow running minimum from the envelope, or use spectral flux).
- **Next:** onset-based note finder; a long-call grammar (note count, period, a first slower part, notes getting shorter?, a final slower part); then the other kinds.

## Long call, second pass: trains of notes (note finder, `gull_train.py`, what a train looks like)
- **Onset-based note finder** (`gull_batch.find_notes`): a note is where the 0.9 to 8 kHz level stands 10 dB above its own local floor (running minimum over 0.5 s, smoothed), notes closer than 12 ms merged, each trimmed to within 20 dB of its peak. It
  finds the notes the level-threshold finder missed and is not fooled by a steady hum (XC330973: 22 notes in a regular train, none missing).
- **`gull_train.py REC OUT [min_notes]`** finds the notes, groups them into trains (a gap over 0.7 s ends one), rebuilds each note with the model (0.7 s window pads of 0.03 s before and 0.05 s after) and writes `trains.json`.
  Six long-call recordings (XC330973, XC412742, XC412743, XC327084, XC412745, XC1173241): 134 notes, median look 0.76 to 0.87 per recording, 7 notes failed.
- **What a long-call train looks like (first pass, noisy):** the gap between notes is steady at 0.30 to 0.35 s through the middle of the train (every recording) and slows to 0.4 to 0.6 s over the last notes; a note is about 0.2 to 0.3 s long; median pitch 1.1 to 1.3 kHz, each note a rise then a hooked fall.
  Trains of 14 to 32 notes (5 to 11 s). In two recordings (XC412742, XC412743) the first notes are shorter, lower (800 to 980 Hz) and 20 dB quieter, building up; in the others the train starts at full level.
  Some very short, very quiet "notes" at the ends of trains are false detections or failed fits (levels about -60 dB): filter notes by length (over 0.12 s), level (within 15 dB of the train median) and score (over 0.7) before taking statistics.
- **A rebuilt train** (every note rebuilt and placed at its real time) matches the real one in note times, shapes and gaps (XC330973 and XC412743 sent to the owner).
- **Not yet:** clean the statistics (the filter above), fit a grammar (opening notes, steady middle, slowing end, with spread between trains), the same for begging and mews, and synthesise a train from the grammar alone rather than from measured notes.

## Overnight collection (owner asked for every call kind to review): what was built and what it showed
- **"Choppy and robotic at the end" (owner, on the rebuilt long calls) was digital silence.** Real recordings are never silent between notes (a floor of -35 to -40 dB: room, wind, distance); notes rebuilt one by one and placed in empty
  space start and stop against black. Fix: a continuous background under the whole call, noise shaped like the recording's own quietest stretches (`gull_render.bed_psd` / `bed_noise`). First version took "everything outside the notes", which
  for begging and flight recordings included call tails and made steady tonal bands in the bed; now the quietest 20% of 0.1 s blocks outside the notes. Checked by picture and by the 4 ms level between notes; not yet by ear.
- **A note is now a recipe** (`gull_resynth.synth_recipe`, `load_recipe`): pitch track, harmonic amplitudes, second voice, level knots, noise envelope and timing; rebuilding from the recipe alone matches the pipeline output to 1.3 steps of 16-bit audio.
  `gull_train.py` writes one `recipe.npz` per note (`--calls` mode for whole isolated calls: the owner's yow and kek-kek series).
- **Library and generator** (`gull_library.py`, `gull_generate.py`): 1,006 notes (673 with look score 0.7 or more, not too long or quiet) from 30 recordings (26 Xeno-canto, the owner's 4 Macaulay series). A new call: long call = timing of a real train of that bird (gaps smoothed over 5 notes, jittered 5%, so the slowing at the end
  is kept), notes drawn by class (opening, middle, ending) from that bird's own notes; other kinds = a bout of 6 to 17 consecutive real notes with their gaps (capped at 2.5 s, jittered 8%), notes re-drawn; each note gets a small pitch change (1.2%) and level change (1 dB); all on that recording's background.
  Not yet: invent a pitch contour, change note length, mix birds, learn timing statistics across birds (the grammar is "copy a real bird's rhythm with jitter").
- **Where it is weak:** flight and mew recordings are flocks (overlapping birds, wind): notes are rough blocks; 6 recordings scored 0.5 to 0.64 and gave few usable notes (alarm_XC518969, beg_XC677717, flight_XC1025218, flight_XC1184281, mew_XC1036311, long_XC553702).
  The note finder splits multi-part calls (yow) into pieces: use the call finder (`--calls`) for those.
- **The review page** (private artifact "Gull call review", 19 recordings, each: real excerpt, rebuilt, two new calls, with spectrograms) is the thing to listen to. Source clips are Xeno-canto (CC BY-NC-SA / BY-NC-ND) and Macaulay: private review only.
- **To redo after a lost container:** re-attach the six screen recordings; Xeno-canto via API v3 with the owner's key (environment secret preferred); then `gull_train.py` per recording, `gull_library.py`, `gull_generate.py`.

## Flocks, solos and what it would cost to ship (owner: "these might be good enough")
- **`gull_flock.py`:** individual birds (place, moving or not, role adult or chick, one recording of each call kind as its voice), a colony arousal that wanders and has bursts (6 s decay), excitement that a call gives to the birds near it
  (2.5 s decay), calls as short bouts from the generator (mew 1 to 4 notes, flight 2 to 6, alarm 2 to 7, begging 2 to 5, long call whole), then the environment: level 1/(1+d/6), a closing low-pass (14 kHz over 1+d/40), Doppler for a moving bird,
  equal-power pan with up to 0.6 ms between the ears; birds over 60 m summed and smeared with a 1.2 s noise tail; a bed from a real recording's quiet stretches. Four flocks (two on the wing, two nesting colonies) and eight solos written to a review page.
- **Density check against the owner's measurement of XC599932 (90 to 220 call starts a minute):** audible (near and mid) birds gave 231 a minute in the busy colony, 104 in the calm one, 99 in a flying flock. Someone is calling about 100% of the time against a real 50 to 75%: a little too dense.
- **Size of shipping it (measured with `gull_pack.py` on 80 random good notes; the decode is checked against the uncompressed synthesis, "look" = blurred spectrogram correlation):**
  level 1: 3.1 KB a note gzipped, look 0.997; level 2: 1.66 KB, look 0.993; level 3: 0.71 KB, look 0.967 (worst 0.893), level within 0.5 dB. The uncompressed recipe is 79 KB a note, so the library as it is (673 good notes) is 53 MB: not shippable.
  Budget (`check-budget.mjs`, gzipped): JS 170 KB, total 230 KB, one file 150 KB. Now JS 134.3 KB, total 172.2 KB: headroom 35.7 KB of JS, 57.8 KB overall.
  For comparison, the bird code removed earlier cost about 14 KB of gzipped source plus a 40 KB library for ten voices of two calls.
  At level 3: 40 notes = 28 KB, 60 = 43 KB, 80 = 57 KB (all of the headroom). Code to write (decoder, additive and noise synthesis with an FFT, grammar, flock simulation, placement): estimated 12 to 18 KB gzipped, NOT yet written.
  Ways to shrink further, not measured: share one noise envelope per recording instead of one per note (the noise envelope is the largest part), keep only recipes at the centre of each cluster of notes (prototypes with jitter), store the harmonic shape as low-rank factors.
- **Not done:** a TypeScript port; a JS speed check (a note synthesised on demand against pre-rendered); per-kind selection of the best 40 to 60 notes; ear-checking the flocks (only checked by density, spectrograms and stereo placement).

## Owner feedback on the flocks: beach flocks have far more begging and yow; the rapid-fire calls sound artificial
- **Mix.** A beach flock is mostly begging and yow. `gull_flock.py` now has a beach mode and per-mode call weights (beach: begging 0.30, yow 0.28, mew 0.20, kek 0.10, long 0.05, flight 0.05, alarm 0.02; excitement multiplies yow, begging, alarm, long); about a third of the birds you can hear are juveniles
  that beg (62% of their calls). **Yow and kek are separate kinds** taken from the owner's recordings by the groups found from their measurements (cluster 0, 1, 2 = yow: OWN1 18 notes, OWN4 44, OWN3 5; cluster 3 = kek: OWN3 41, OWN2 11): `gull_library.py` takes an optional CLUSTERS.json and writes `cluster` and `tone_db` on each note.
  First beach flock: 570 calls, 229 begging, 154 yow.
- **Rapid-fire runs sounded artificial because each note was drawn at random and pitch, level and timing each jumped on their own.** Real runs are smooth. Now each note is drawn with weights by closeness to the previous one (length, pitch, loudness), pitch and level drift as a slow autoregressive wobble plus a per-performance offset, timing wobble is autoregressive. Measured step between neighbouring notes (pitch / length / level):
  mew real 6.2% / 28% / 1.8 dB, old method 11.5% / 36% / 3.3 dB, new 6.9% / 23% / 2.1 dB; kek real 6.3% / 11% / 1.4 dB, old 6.8% / 10% / 2.1 dB, new 4.9% / 8% / 1.3 dB (slightly too smooth); the flight-call recording is a flock of overlapping birds, so its "real" jumps (15% / 54% / 11.9 dB) are not one bird's and the new method is deliberately smoother than it.
  `gull_generate.plan/render` take `smooth=False` for the old behaviour (before-and-after clips on the review page).
- **No reverb** in the flock mix (the far-bird noise tail rang like a spring reverb); `mix(..., reverb=True)` brings it back.

## Ideas for the second attempt
- Start from ONE clean bird and one call type and make the spectrogram match (look score above 0.9), then widen. Use the four clean recordings (m1 to m4) as the test set from the start.
- Model what the real calls show: a call as a few notes, each with a pitch contour that may step, a loudness contour that holds then drops, a rough or clean voice (a noise-dominated squeal needs a noise source, not harmonics plus noise), an optional second voice, no added flutter.
- Or granular/resynthesis from the recorded call itself (pitch contour and spectral envelope taken directly from the spectrogram frame by frame, not through 12 or 24 numbers) if that is allowed within "synthesis only".
- Then the colony: individuals, a far bed, the measured mix, bursts, chains of calls set off by neighbours, wing sounds (not yet measured).

## Step 6: gulls are live in the game (owner: "good enough, push it live")

- **Wind and handling noise.** The library refuses notes with more than 10% of their energy below 500 Hz, a noise-to-tone ratio above 2.0, or more than 35% at 500 to 900 Hz. Calls are high-passed at 450 Hz (in the game, in `GullVoice.play`). The flying-flock "call" the owner heard was wind on a microphone; 41 of 75 notes of one recording were rumble.
- **What ships.** `public/gull.bin.gz`, made by `scripts/birds/gull_ship.py`: 91 notes of 11 voices (long calls by opening/middle/ending class, yow, kek, mew, begging, flight, alarm) and the real gap sequences of the trains they came from. Each note is stored at the smallest compression level that keeps its look within 0.975 of the uncompressed recipe (levels 2 to 4). About 110 KB gzipped. The owner lifted the size cap for quality, so `check-budget.mjs` total went 230 to 300 KB (JS grew only 4.5 KB, to 138.9 of 170).
- **Port.** `src/audio/gull/`: `note.ts` (decode and synthesise, a port of `gull_pack.decode` and `gull_resynth.synth_recipe`; against the Python rebuild the level is within 0.45 dB and the waveform correlates 0.98 at the median, the rest being the noise draw), `library.ts` (file reader), `voice.ts` (behaviour: kind by situation, notes by class and closeness, real rhythms, slow drift; playback with a 450 Hz high-pass and Doppler through the engine's own voice panners), `dsp.ts`.
- **Engine.** `AudioEngine.bird` plays gulls (the other species stay silent until their turn); the library is fetched when the audio starts and notes are rebuilt a few at a time while idle (about 40 ms each). Nesting and feeding colonies still set one another off. Situations: soaring and feeding use the flying mix, shore the beach mix (more begging and yow), nesting the colony mix, chick the juvenile mix.
- **Heard in the hall.** `scripts/audition/with-gulls.mjs` renders the real engine offline with the hall's sounds (stems: ambience, one gull wav, or `game` for the engine's own gulls).
- **Credits and licences.** The recordings (Xeno-canto CC BY-NC-SA / BY-NC-ND; Macaulay Library) are measured, not copied; no audio is in the repository. If the owner wants a credits line for the Xeno-canto recordists in the game, the voices' source ids are listed by `gull_ship.py` (`CREDITS.json` argument).
- **Next: the remaining animals** (rooks, sparrows, blackbird, owl, albatross, buzzard, chicks). Same method per species: find recordings, measure notes and rhythm, ship a small library, write a behaviour.

## Step 7: the rook (second species)

- **Why a second model.** The gull model (tonal lines plus a noise envelope) fitted a rook's caw badly (look 0.5 to 0.8). A rook's call is harsh and pulsed, so it has a source-filter model, `scripts/birds/bird_sf.py`: a pitch track (pulse rate), periodicity strength and the highest periodic frequency per frame, and a 24-band envelope; a jittered pulse train below the periodic cut-off and white noise above it are shaped to the envelope frame by frame. Look 0.91 to 0.97, level within 3 dB (on single caws). Lessons: bands narrower than one FFT bin (the lowest ones) carry no measurement and must be left out of the shaping; the inverse STFT needs padding at both ends or its edges blow up.
- **Data.** 24 Xeno-canto recordings of Corvus frugilegus (call, flight, alarm, begging), 1,300 calls found and modelled (`bird_train.py`), the best 68 in 9 voices packed by `bird_ship.py` into `public/rook.bin.gz` (71 KB). Same file layout as the gull library; the note blob differs.
- **Port.** `src/audio/gull/sf.ts` (against Python: look 0.987, level within 0.43 dB). Library and voice classes are now species-generic; the engine holds a table of species voices (`VOICES` in `engine.ts`) with file, kinds, mix and gain. The rook calls in the `noisy` scenes and in `sheltering`; a rookery is a colony (near and far birds, neighbours taking calls up).
- **Size.** Total budget raised to 400 KB gzipped. Each species is about 70 to 110 KB; later ones should load on demand rather than at audio start.
- Not yet heard by the owner when committed; if it is wrong in the game, set the rook's `gain` or remove its entry from `VOICES`.

## Step 8: the rook was not good enough (owner feedback)

- **Verdict.** The band-envelope rook "blurred a lot of texture that matters"; some sources were also low quality. The rook is switched off in the game (`VOICES` in `engine.ts`) until a better one is chosen.
- **Why my score missed it.** The look score blurs the spectrograms. `bird_sf.texture()` is the unblurred measure (log spectrogram correlation and mean dB difference over the loud frames): the band model scores 0.83 to 0.92, a peaks-plus-floor model 0.90 to 0.96, and the full fine magnitudes 0.975 to 0.99.
- **What fixed it.** (1) Keep the fine magnitudes (116 bins to 10 kHz, 86 Hz and 2.9 ms), not 24 band sums; (2) rebuild by forcing the magnitudes on a pulse-and-noise excitation and then 30 rounds of Griffin and Lim to make the spectrogram consistent; (3) choose sources by signal to noise and clean-note count, not by quality letter (`bird_train.py` output; best: caw 944398, 1027532, 674819; flight 546941, 469535; alarm 613580, 1019136; begging 143994, 497134).
- **Cost per note (gzipped).** Band 1 KB; peaks-plus-floor about 3.3 KB; full about 7.8 KB. Owner to say which is the lowest that is good enough (comparison page).

## Step 9: the rook is one call (owner), rebuilt with the fine model

- **Owner:** a rook has pretty much one kind of call, with small variations in pitch and texture; recordings 666097 and 647763 are good. The rook is now one kind (`caw`) from six birds (those two plus the four cleanest caws, 31 notes), played one to three at a time.
- **Model.** Fine magnitudes (93 bins to 8 kHz, 4 dB steps, 2.9 ms frames) forced on a pulse-and-noise excitation, then 24 rounds of Griffin and Lim (`bird_sf.py`, `sf.ts`). Unblurred texture score against the real notes 0.97 to 0.99 before packing, 0.975 median after. About 6.3 KB a note, 197 KB gzipped. Every note is normalised to the gulls' loudness (99.5th-percentile peak 0.22); recordings differ a lot in level.
- **Loading.** A species' notes are fetched the first time one of its calls is wanted, so `rook.bin.gz` (and the gulls') costs nothing until needed. `check-budget.mjs` counts `*.bin.gz` separately (700 KB, 300 KB a file).
- **The render harness was lying about levels** (and so were my calibrations of the gulls and rooks). `with-gulls.mjs` let the engine's real teardown timers fire while the offline context rendered, so voices were disconnected before they sounded and only the first seconds were audible. It now stops the timers and uses equal-power panners. Re-measured with all 40 s sounding: the gull gain went from 5 to 0.7 and the rook's is 1 (colony loud moments 8 to 12 dB over the hall's own sounds). Earlier gull levels on main were about 15 dB too loud.

## Step 10: the sparrow, synthesised from the owner's brief

- **Owner:** build the house sparrow from a written description (no recordings) and compare it with real ones afterwards. The brief: one core song unit (the cheep, ~160 ms, 3 linked sweeps, 2.2 to 3.6 kHz) plus social chirps, eating chirp, scold (chur), chatter, alarm (quer, ~21 pulses/s, ~4 kHz) and juvenile begging.
- `src/audio/sparrow/synth.ts` makes each unit from sine plus light harmonics on pitch contours, band-passed noise and pulse trains, every call levelled to the same peak, and has song, contact and quarrel bout planners. Not wired into the engine yet: waiting for the owner's comparison with real recordings.
- **Owner: the first scold, chatter and alarm "are not bird call sounding".** Measured real recordings (XC744180, 843477, 578626, 636549, 1075299; downloaded to scratch, not kept): all three are runs of 35 to 55 ms rough harmonic syllables (f0 about 1.1 to 1.7 kHz, a small rise and fall, noisy), 12 to 17 a second (alarm rattle 17 to 21), energy 2 to 7 kHz (peak 3 to 5 kHz, -15 to -20 dB at 8 kHz), pulse spacing and level each varying by about a third. Scold runs 1 to 3 s, chatter 0.5 to 1.5 s, alarm 4 to 10 syllables or a long rough "tzeew" (hook down from 4.5 kHz to a held 3.3 kHz). Rebuilt on that; band levels now within a few dB of the measured profile.
- **Owner: song bout timing felt off; otherwise good enough.** Measured real song (XC1103781, 1088280, 239375, 1138674): one bird repeats at a steady 0.4 to 0.9 s with only 13 to 19 % spacing variation (no drift), loudness swells slowly, about a fifth of cheeps get a quick second cheep 0.09 to 0.16 s later, runs of 5 to 14 end in a 1.5 to 4 s pause; some birds sing in pairs with irregular 0.4 to 3 s pauses. `songBout` now does that.
- **Wired in (owner: "wire them in and continue").** `src/audio/sparrow/voice.ts`: `SparrowVoice` has the same `call()` shape as the sampled voices (`CallVoice`), builds its calls on demand (a pool of ten per kind, replayed at each bird's own pitch, song bouts planned fresh), so it needs no file and no loading. Mixes: foraging (social, eating, a little song), murmuration (more chatter, scolds, alarm; neighbours take calls up like the colonies), sheltering (social and song). Gain 0.7; in the hall harness the loud moments sit about 15 dB over the ambience, like the gulls and rooks. The 'chick' and 'sparrow' begging call are not used yet.
- **Rook: the one call in every length (owner: the Gemini chat's six call types are one call told apart by length; whisper would be inaudible anyway).** The library now has the caw from 0.07 s (clipped) to 0.9 s (drawn out): 58 notes from 8 birds (350 KB; per-file budget raised to 400 KB), adding flight_469535 and alarm_1055738 and extra short/long notes from the others. `planCall` takes an `arousal` (0 calm to 1 alarmed): the bird is chosen by who has notes near the wanted length, calm = mostly single mid-length caws with the odd long one (18 %), stirred = bursts of up to five clipped caws closer together. The engine draws arousal for rooks (mostly low, a few alarmed, and a call taken up by neighbours is more urgent). Gulls pass no arousal, so their planning is unchanged. Dry means: calm 600 ms, mild 500, stirred 190. Level unchanged.

## Step 11: the blackbird, song and alarm (owner: "dawn song has way more variation than the others")

- **Song model** (new, `scripts/birds/bird_tracks.py` and `src/audio/gull/tracks.ts`): sinusoidal tracks. A strophe is a set of partial tracks (frequency and level curves), found by peak-picking a 5.8 ms spectrum every 0.7 ms and joining peaks by predicted frequency; rebuilt as a sum of sinusoids. Neither the gull's tonal-lines model (built for gull pitches and steps) nor the rook's fine model (needed for rough texture) fit blackbird flute notes with fast sweeps. Scored on the bins where the bird sings (the background is not song): r 0.92 to 0.95, 2 to 3 dB; after packing (every second frame, 0.3 % frequency steps, tracks 40 dB under the loudest dropped) r about 0.92, about 3 KB a second. TS port matches the Python (r 0.96 to 1.0).
- **Variation.** Each strophe is cut at its own silences into motifs (`blackbird_train.py`), tagged opening, middle or ending (the high twitter). 9 birds, 241 motifs, 95 s. The game builds a strophe from one bird's motifs in order, with real silences between them (`afterEnd` gaps), so strophes do not repeat. `planCall` gained per-species `ordered`, `afterEnd` and `bout` options (gulls unchanged).
- **Alarm** is the rook's fine model per note (look 0.97 to 0.99), 25 notes from 5 birds; a train of 6 to 20 at the real pace.
- **File** `public/blackbird.bin.gz`, 366 KB, loaded when a sheltering scene needs it; level byte 9 = tracks, 2 = fine model. Gain 2.5: loud moments about 15 to 17 dB over the quiet hall's ambience.
- **Season unchanged:** `speciesFor` still leaves the blackbird out of season (existing tests); the alarm all year is a question for the owner.
- **Harness lesson:** the sheltering scene picks sparrows and rooks as well, so the harness forces every call to the species under test.
- **Alarm redone (owner: the song is great; use it as the model for the alarm; the other alarm recordings sounded like the same call quieter or farther away; XC1193368).** The alarm is now one clean recording (XC1193368, Ireland, SNR 53 dB, dusk): trains of 3 to 8 "chink" notes (80 to 160 ms: a rising hook to a 3.3 kHz tone with harmonics at 6.6 and 10 kHz and a click at the start), modelled with the song's tracks model (r 0.87 on the singing bins; the recording's own echo is not kept), 69 notes, 70 KB. The fine-model alarm from five weaker recordings is gone. `blackbird_train.py ... alarm` cuts trains and notes; `blackbird_ship.py` takes the alarm folder as its third argument. Alarm gaps count from the end of the previous note like the song's. File now 343 KB.

## Step 12: the owl (the book's "pale owl" taken as a barn owl), and the blackbird's alarm all year

- **Blackbird alarm all year (owner).** `speciesFor` no longer drops the blackbird out of season; the engine's `songSeason` (from the scene's `songbirds`) removes the song from its mix, leaving only the alarm. Tests updated.
- **Owl.** The canon says "a living pale owl" (B-011); a Western barn owl (Tyto alba) is the pale British owl, and the owner confirmed Xeno-canto holds English recordings of it. First build used birds from six countries; rebuilt from **English recordings only**, the owner's picks first (XC1183822, 1106615, 1098022), 16 screeches from 16 birds (also 898209, 1089291, 1182233, 1019496, 1053321, 1054165, 1089078, 1002263, 756027, 894330, 941349, 943097, 980268), 302 KB, packed vs unpacked texture 0.972. Dropped after the owner heard the dry page: XC1070597 (two birds interacting in a tree hole, mic against them, scored well but sounded wrong), XC898206 and XC1180519 (very faint; the rebuild was hiss). A high look score does not catch this: check the source type and peak level too. XC1183822 peaks at 1.0 but only 0.16% of samples (runs of 4 at most) are at the limit, so it is kept (`CLIP=1.01` when training it). The voice is the screech: 1 to 2 s of harsh broadband sound, strongest near 2 kHz. Same fine model as the rooks (`bird_train.py` with `MAX_DUR=2.6 BRIDGE=0.12`; `bird_ship.py owl` with `DUR_MAX=1.9`, because a note's length field is 16 bits). 12 Griffin-Lim rounds when played. One screech per call; the scene rule keeps the owl out of the warm months, and in roosting scenes it calls one time in eight. The tawny owl's twit-twoo is not in the book. Gain 1.6 (the owner heard it drowned by ambience at 0.7; loud screeches now about 22 dB over the quiet hall's ambience).
- Harness: `SPECIES=owl` forces the owl season; `check-budget` voice total 1.2 MB.

- **Owl, final (owner):** only XC1098022 (Hessay, York; one clean screech, 1.4 s, the one the owner judged would cut through the hall noise best). The owl is rare, one bird is enough. File about 20 KB. Gain 1.6: the loud moments are about 25 dB over the quiet hall's ambience.
- **Albatross plan (owner agreed):** two birds only ("alone of their kind"), from the royal / wandering recordings (XC34744-34747 southern royal pair at the nest, 424833 northern royal bill popping colony, 623841/623847 wandering pair at the nest, 883164), nest greeting plus bill clapping; black-browed only if the set is too thin.

## Step 13: the albatross pair at the nest: bill clapping (the vocal greeting was built, then dropped)

- Two birds only in the game ("alone of their kind"), owner agreed. The great albatrosses suit the book's pink feet and flecked black wings, head at breastbone height; the black-browed is smaller with grey feet. Xeno-canto has very few clean great-albatross calls (royal and wandering pairs at the nest: XC34745-34747, 623841, 623847).
- **Vocal greeting built, then dropped (owner):** a clacking whirr of pulses, 53 notes with the fine model, 313 KB. The owner judged that in real life it would not be audible over the House, and asked for the bill clapping alone, which carries. The files (`bird_train.py` + `bird_ship.py albatross`) are gone from the plan; the recordings above stay as a possible later chick/shriek source. Notes from that attempt: gain had to be 3x to reach 19 dB over the quiet hall.
- **Bill clapping (owner: other species may have better recordings, the bill shape is similar).** True: Laysan (hundreds of A recordings of pairs dancing), black-footed, Buller's, northern royal (bill popping colony). Used: northern royal XC923743 (a great albatross with the big bill; 68 claps), Laysan XC209430 (alarm clacks, 15), XC730152 (courtship, 7), Buller's XC926277 (10). Calls mixed in many others, so those were not used. Buller's trains are long smeared rattles; XC923743 has the cleanest clacks of a great albatross.
- **Model (new): band-envelope noise, `scripts/birds/clap_model.py`.** The first try (a decaying noise per band) was wrong: a Buller's clap is a burst of pulses 8 ms apart, a Laysan clap a 6 ms click, and the detector fired on wind. Now a clap is the level of each of 20 log bands (600 Hz to 16 kHz) every 2 ms with the room's noise subtracted (3 dB steps), rebuilt as band-passed noise (Python `clap_model.synth`, TypeScript `src/audio/gull/claps.ts`). Selection: SNR >= 24-30 dB, look >= 0.70, 6 to 140 ms, broadband (>= 60% of bands within 30 dB of the loudest, which keeps out calls and the terns in the same recording). 45 claps, 10 KB (`public/albatross.bin.gz`, level byte 8), per-clap look median 0.80. The rhythm of each real train (the silence after each clap, 3 to 9 claps) is the afterEnd gap list, as for the blackbird alarm; a call is 3 to 9 claps (`bout clap [3,9]`).
- **Hollow thump (owner, on XC923743):** the first clap model started at 600 Hz and ended each clap with its high-frequency click, so it lost the hollow body: a resonance below 1 kHz (strongest near 750 Hz, +16 dB over the background, with more at 300-600 Hz) that rings 50-100 ms after the click. Fixed three ways: 28 bands from 60 Hz (was 20 from 600 Hz), the event follows the low bands while they stay 9 dB over their floor (up to 120 ms), and the engine highpass for this voice is 50 Hz (was 300). 102 claps, 48 KB, look median 0.71 (the low bands are noisier to compare, so the cut-off is 0.55).
- **Metallic, not wooden (owner, second note on XC923743):** narrow noise bands ring like metal. The body below 1.4 kHz is now a few damped tones measured from each real clap (frequency refined from the analytic phase, level, decay time, phase; up to 5; only tones that die away within 60 ms, since a slower 'mode' was background hum), and only the click above 1.4 kHz is band noise (`clap_model.extract_modes`, `claps.ts`). Claps are kept only where the tones rebuild the real low band as a waveform (correlation over the 4-60 ms after the click >= 0.5, `MIN_LOW_R`; best fits reach 0.89); the Laysan clicks have no body and are exempt. 45 claps, 10 KB (34 from the northern royal, 5 Laysan, 5 Buller's, 1 Laysan courtship). Gain 12 (the tonal body is narrower, so it needs more level to stand over the hall's rumble): thump band about 6 dB and click about 21 dB over the loudest ambience of the quiet hall; peaks 0.75.
- Level (earlier, noise model): claps are brief, so a 20 ms average underrates them. Measured on 3 ms windows in the quiet hall the loudest claps were 12 dB over the loudest ambience at gain 3; gain 7 now: claps peak about 0.65 in the halls, the thump band reaches about 10 dB over the loudest low-frequency ambience in the quiet hall (the hall's own rumble is high there), the click band about 19 dB.
- Not yet: the albatross chick, a shriek.

- **Albatross final (owner):** as with the owl, only XC923743 (northern royal albatross, a great albatross): 34 claps, 14 real rhythms, 7 KB (`public/albatross.bin.gz`, `SOURCES` in `clap_ship.py`). Gain 12; in the halls the thump band reaches about 10 dB and the click about 18 dB over the loudest ambience of the quiet hall.

- **Machine-gun trains (owner: the rebuilt real train sounded right, the game's eight trains did not).** The game's trains played the same clap five times running. Cause: the planner follows pitch (`Math.log(n.f0)`), and the clap notes had been stored with pitch 0, so every distance was NaN, every weight NaN, and `weighted` falls back to the last note of the list (note 33, then 32, 31, 30 once I excluded repeats). Fixed twice: each clap now carries a pitch (its strongest body tone, 1500 Hz for a click), and a new planner option `varied` (albatross only) never reuses one of the last three notes and follows the last note's character less closely. Tests: every clap has a pitch; no clap twice in a row or three times in three; 25 of 30 trains differ. Any future library: store a real `f0` (>0) for every note. The loudness changed with the variety: the loud claps the planner now reaches peaked at 1.03 at gain 12, so gain 4 (peaks 0.7 and 0.5, the thump about 10 dB over the loudest ambience in the quiet hall).

- **Static (owner, after the varied-claps fix): the real fix is whole trains.** Even with a pitch and no repeats, singles from 34 different moments strung together at ten a second are a hail of unrelated click noise. The rebuilt real train (which the owner said sounded right) is a real order and timing. So now a note is one whole real train: 11 trains (50 claps, 3 to 13 claps, 0.2 to 1.4 s) of XC923743, cut at any unclean clap and keeping clean runs of three or more (snr >= 20, look >= 0.5, tonal body present, thump waveform r median >= 0.35), 9.7 KB; the clap blob is unchanged, a train is the clap count then each clap's start frame and bytes (`clap_ship.main`, `claps.ts decodeClaps/synthClaps`). A call is one train (`bout clap [1,1]`); the `varied` planner option stays (unused). Gain 4: peaks 0.5 and 0.8. Lesson: build from sequences that exist, not from parts that are shuffled, whenever the ear can tell (here the timing and level of neighbouring claps).

- **Albatross, A/B verdict (owner):** trains 7, 10 and 11 of the 11 had poor source material; 10 and 11 had extra musical notes that should not be there (spurious tones picked up by the mode extraction), 7 was dirty; the rest 'did great'. Excluded by start time in XC923743 (`EXCLUDE` in `clap_ship.py`: 128.955, 108.739, 15.341 s): 8 trains, 38 claps, 6.8 KB. Every train is now normalised to the same peak (0.25): they had differed by up to 12 dB and loud ones clipped at the game gain. Gain 8: peaks 0.63 (quiet hall) and 0.43, thump about 10 dB over the quiet hall's loudest ambience. Process lesson: when the owner reports a sound problem I cannot hear, make an A/B page of the pieces and ask which ones; measuring that TS == Python (r 0.97) ruled out the synth.

## Step 14: the buzzard

- **The book's buzzard taken as the common buzzard** (*Buteo buteo*, the English one); its voice is the mew (a plaintive, nasal slide down from about 2-3 kHz, 0.5-1.8 s). It appears only in the `hunted` scene (about one hour in 400 in a hall with perches, by day), which is where the narration has it circling and the small birds still.
- **Source:** the owner listened to 15 candidates (the best mew of each English quality A/B recording). Dropped: XC1103952 (low quality), XC1134085, XC921621, XC956848 (background noise), XC623611 (no call). Kept, all liked by the owner: XC1001752, 1001764, 1001777, 1135622, 1153223, 518961, 591195, 591196, 591199, 955960. Two well-spread mews from each (`bird_ship.py buzzard`, `DUR_MAX=1.9`, fine model, as the rooks and owl; trained with `bird_train.py ... mew 700 6500 500 3500`, `MAX_DUR=2.0 BRIDGE=0.10`): 10 voices (birds), 20 notes, 203 KB. `public/buzzard.bin.gz`; voices total 1007 KB of 1200.
- **Engine:** `buzzard` voice (`gain 2.5`, highpass 500, one mew a call, 12 Griffin-Lim rounds). In the hall harness (`SPECIES=buzzard ... hunted`) the loudest mews are about 15-20 dB over the quiet hall's ambience; peaks 0.28 and 0.36.
- **Process:** this time I built the review page first (owner picked by ear), and the page's own gain bug from the albatross (a gain passed in the wrong argument slot) is avoided by naming the argument.

## Step 15: the animals are finished (owner's decision)

- Every living animal that has a voice in the book has one: albatross pair (bill clapping), herring gull, rook (crows share it), sparrow, blackbird, owl, buzzard. The generic gull/sparrow `chick` slot stays silent (owner: leave it off; the gull's begging calls cover the nesting halls).
- **Sea life stays silent (owner).** Fish, shellfish, lobsters, starfish and octopuses were considered and judged not audible over the surf and the House's water and drips (the same reason the albatross voice was dropped). If it is ever wanted: only a faint close-range texture (barnacle crackle, a fish rising) in lower halls on a calm dry day at low tide, with the tide and water sounds checked first.

## Step 16: song by the hour (the list, item 2)

- `season.songLevel` (set in `light.ts` from the sun's phase; 0 out of song season): dawn 2.2, dusk 1.6, day 0.7, night 0.15 (`SONG_BY_PHASE` in `seasons.ts`). The engine multiplies the `song` weight of the mix by it (blackbird and sparrow both have a `song` kind), so song is the bulk of a dawn or dusk call and a minor part of the day's. Alarm and the other kinds are unchanged. The numbers are my choice (real song does peak at dawn, with a smaller evening peak); the book has no dawn chorus, so this only reshapes the few places the little birds already sing (the rain-sheltering halls and the foraging halls). Change `SONG_BY_PHASE` to taste.

## Step 17: sparrow accepted; gull groups closed

- **Sparrow (owner, after the review page):** the chatter and chur are "not great, but mixed in with other calls they are good enough"; "I can live with your sparrow calls". Accepted as built. The begging call stays unused (the generic chick slot is off).
- **Gull groups A to D, and the kek (owner, by ear; done in Step 18).** The gull has many call kinds; it is the *rooks* that are one call differentiated by duration. A, B, C and D are all yows. What the owner calls the kek is something else: runs of separate short bursts (about 0.1 s each, five a second, three to five in a row) that sit in the owner's first recording only.

## Step 18: the kek rebuilt from the real bursts, and the yow from every smooth call

- **What went wrong first:** the old `kek` was group A (short falling notes), which are yows. I then tried the first 60 ms of group D calls (a tick ladder at the start, not the kek), then whole calls made of bursts (the owner: "still a mix of kek and yow"; only the start of the D clip has kek). The kek is runs of separate bursts that my note-finder had merged into single 0.6 s "calls" and filed with the yows.
- **Method:** found the runs by an envelope detector in the first recording (0.7 to 4.5 kHz, a rise of 18 dB over the floor, bursts 0.03 to 0.13 s, runs of three or more within 0.45 s): nine runs; the owner removed run 7 (52.8 s, bursts 0.04 to 0.07 s and 0.06 s apart, a different call) and the 0.04 s burst that ended run 1 (another bird's trill; any burst under 0.07 s is out). Left: 29 bursts in 8 runs (look median 0.92, min 0.77), each its own note (`scripts/birds/gull_kek.py`, `RUNS` holds the measured times; its output is a scratch pickle, derived from the owner's recording, not for the repository).
- **Library (`gull_ship.py`, `KEK_LIB=...pkl`):** `kek` = the 29 bursts, rhythm = the real gaps of each run (about 0.2 s), `BOUT kek [3, 5]`; `yow` = 29 smooth calls from all four groups (A: OWN3 cluster 3, B and C: OWN4, D: OWN1), the burst calls (`BURST_CALLS`) kept out. 120 notes, 123 KB (was 91 notes, 110 KB). Rebuilding the shipped file from the old plan reproduced it byte for byte in content, so nothing else changed.
- **Owner's verdict on the reproductions:** sounded good, except that a couple end in a muffled thump that "will get lost in the game". Accepted; if it is heard in the halls, it is the model's tail gate (`ce + 0.03` in `gull_resynth.synth_recipe`).
- Tests: kek notes 0.06 to 0.15 s, calls of 3 to 5 with gaps 0.1 to 0.45 s; yows over 0.12 s. In the nesting halls the peaks are 0.49 and 0.52, no clipping.
