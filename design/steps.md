# Footsteps

The visitor is barefoot: the book gives a castaway in ragged clothes who makes coverings of cloth for his cold feet and means to make shoes of fish leather; shoes come only later, as a gift, and
the game leaves that out. So a step is the foot itself (`src/audio/steps.ts`).

## What a step is (research and recordings; version 3)
Version 1 and 2 made a heel and then a toe: two small clacks a tenth of a second apart, a low sine thud and a patter of bright noise. It sounded like a heeled shoe, or
like something exploding in a shoe. The research and the recordings say it is something else:
* The physical models of walking sound (Cook's physically informed stochastic models, and Nordahl, Serafin, Turchet and Fontana's work on real-time footstep synthesis, which
  extracts the **ground reaction force** and uses it to excite the floor) treat a step as one exciter driving a resonator: an impact as the foot lands, then a **rolling contact**
  (a friction noise that lasts as long as the force does), with the roughness of the surface a noise, and for loose ground (gravel, snow) a crowd of small collisions.
  The force of a walking step has two humps over about 0.6 s, but only the first is an impact; the push-off is a soft friction, not a tap. Barefoot walking has a heel-strike
  transient that is, if anything, more marked than in shoes. (Cook; Nordahl et al., Presence 2009 and IEEE TVCG 2011; Turchet et al., DAFx 2010; Logan, Li and Pastore on what listeners
  hear in a footstep: where the spectrum's centre lies and how much high-frequency energy there is.)
* In ten recordings of bare feet, the average step (`scripts/audition/stepspec.py` aligns every isolated step and averages the spectrograms; `stepenv.py` gives its three-band
  envelope) is: **one** click a few milliseconds wide, broad all the way up to 10 kHz; a low body under about 500 Hz that falls 15 dB in 40 ms; the mid and high frequencies down 20 dB
  in 20 ms; and then only the room. **No second tap.** Crest factors (peak over the rms of the step) are 19-29 dB.

So a step is now: a broad click (3-8 kHz, 2-3 ms), a low body (noise through a low-pass at 350-600 Hz, 20-30 ms), a faint thud, a short mid slap, and a faint rolling noise that swells over
30-60 ms and fades over 50-100 ms. The left foot and the right take turns, a hand's breadth either side of the middle, with a body a few per cent different in pitch and one landing a little
harder; the interval between steps wanders by a few per cent (a person's steps are never evenly spaced). The surfaces:
* **marble** (dry stone): as above, with the click and the slap sharp.
* **wet**: the click is smothered (about 10 dB less), the slap dull and longer, more rolling, and the foot leaves a small wet sound and sometimes a bubble.
* **shallow**: no thud, a broad splash that peaks near 1 kHz and falls over a fifth of a second or more, a low slosh and several bubbles.
* **rubble**: a soft thud and a crowd of 16-30 sharp grains over a third of a second.
* **snow**: a muffled low body and a soft crunch of small grains.

## Measured (eleven recordings; measurement only, never shipped)
Freesound 565609 (bare feet on wood), 766931 (gravel), 272086 (ceramic tile), 608369 (a bathroom, walking), 272287 (concrete, running), 273102 (paving slabs on earth, running), 272541 (linoleum, running),
221764 (wading a puddle), 398345 (wading, calf-deep), 627004 (a creek), 116750 (a flooded mine). `scripts/audition/steps.py` measures a recording and a render alike, including the average
spectrum of one footfall (the first 60 ms after each).
* **Hard floors** (tile, ceramic, concrete, paving; wood is the odd one out with a floor boom): one footfall is a smile: about +6 to +8 dB at 62-125 Hz, flat from 500 Hz to 2 kHz, +3 to +5 dB at 4-8 kHz;
  it falls 20 dB in 20-50 ms; centroid 2-3 kHz per step; noisy (flatness 0.4-0.5), not a tone. Wood is 14 dB up at 62-250 Hz (the floor), and 4 dB up at 2-4 kHz.
* **Gravel:** per-step centroid 3.4 kHz, flatness 0.55, 200 ms to fall 20 dB, 19 dB spread between steps, 125 Hz 18-24 dB under 1 kHz.
* **Water** (puddle, calf-deep, creek, mine): little or no thud (62-125 Hz is 8-19 dB down; deeper is lower), most energy 500 Hz-2 kHz (strongest 560-870 Hz), falling above (4 kHz 0 to -10 dB, 8 kHz
  -3 to -14); a footfall takes 190-350 ms to fall 20 dB (a puddle is quickest and brightest at 2.6 kHz, the mine slowest and darkest at 1.0 kHz). Steps 0.16-0.19 s apart in wading.
* **Snow** (Freesound 417647, a walk in snow and then on wet ground, in boots, so only the snow is taken): one footfall is muffled: 62-500 Hz 2-5 dB over 1 kHz, 2 kHz 6 dB under, 4 and 8 kHz 13-14 dB under; per-step centroid 500 Hz, falls 20 dB in 12 ms (no ring), and it is tonal at the bottom (a soft thud). The wet ground that follows is brighter (+8 dB at 62 Hz, flat to 2 kHz, -2 above) and falls in 24 ms.
  The game gains a `snow` surface: when snow is falling in the open halls (the same condition the narrator uses for "snow lies"); lying snow that outlasts the fall is not modelled (nothing keeps a store of snow).
* **Rooms:** the bathroom's steps fall away within 50 ms (a reverberation time of about 0.3 s); the flooded mine falls 20 dB in 0.4 s and then has a long tail (a fit gives about 5 s, but it is two
  slopes and the drips in it make it a poor measure). Both are for the echo work.
Renders now (one footfall, dB re 1 kHz at 62 / 125 / 250 / 500 / 2k / 4k / 8k Hz): marble -2 / +3 / -6 / -3 / 0 / 0 / 0 (hard floors: +6 / +8 / +3 / -1 / +1 / +3.5 / +5); shallow water -26 / -17 / -10 / 0 / 0 / -6 / -12
(wading: -11 / -9 / -8 / 0 / -2 / -5.5 / -9); rubble centroid 2.7 kHz, flatness 0.30, 125 Hz 26 dB under 1 kHz. Close to within about 5 dB; stone's 62-250 Hz is the largest gap.

## Not yet
* Marble or stone recordings proper (the hard floors measured are tile, ceramic, concrete and paving), and bare feet on wet stone.
* The room: steps, drips and voice should share a room response made from the hall's size (echo), with early reflections off the walls.
* Knitted foot-coverings (a duller, softer step), and the slap changing with pace (running).

## Trial surfaces: gravel, barnacle, kelp (owner: "as close to real walking sounds as possible"; step 1 of the sound list)
Not yet chosen by the director for any hall (`Surface` has them; `director.ts` still picks only marble, wet, shallow, rubble, snow). Built to check that the sounds can be made, then judged by ear on a review page.
* **Recordings measured** (Freesound, comparison only, never shipped; fetched politely, honouring 429 and Retry-After): pea gravel 676373 (CC0), sand, pebbles and rocks 710859 (CC0), pebbles walk 523388 (CC0), bare feet on pebbles 536291 (CC BY), crushed shell 99579 (CC BY), walking on mussels and muddy stone 848232 (CC BY), walking on seaweed 126595 (CC BY), the crackle of barnacles 559912 and 559922 (CC BY; no steps), shell beach 141509 (CC BY).
* **Gravel:** the old `rubble` was already close to pea gravel (whole-file centroid 2.85 kHz both, flatness 0.33 against 0.32), but too bright and thin below 500 Hz. `gravel`: a soft thud, a low body, the pile shifting (500 Hz to 1.6 kHz, 0.1 to 0.2 s), and 26 to 48 grains over 0.36 s; one footfall -26 / -15 / -8.5 / -2.4 / 0 / -3 / -4 / -10 dB at 62 Hz to 8 kHz octaves (pea gravel: -25.5 / -19 / -10 / -3 / 0 / -3.6 / -7.6 / -8).
* **Barnacle:** no recording of walking on barnacles was found. Built from a hard rock footfall, the crush of shell underfoot (crushed shell and mussels), and dense 1.5 to 6 kHz ticks, 1.5 to 4 ms each, the texture of the barnacle recordings.
* **Kelp:** wet seaweed: a soft low body, a wet slap, the slide on slime that fades over a fifth of a second, a few bladder pops and squelches; whole-file octaves -1.9 / 1.7 / -2.7 / 1.2 / 0 / -3.9 / -3.6 / -7.9 against the recording -1.8 / -7.5 / -6.4 / -2.8 / 0 / -1.9 / -0.8 / -9.2.

### Restructure and barefoot (after the owner's notes)
* `steps.ts` is now one footfall builder (`build`) fed by a `GROUNDS` table of layers (kind, timing, pitch, ring, level ranges), the shared `impact` layers for hard floors, and a `Walker` (weight now; tiredness or unease could scale the same way later). The structure follows Cook's physically informed stochastic models and the Aalborg group's (a foot impact kept apart from the ground's grain statistics). Adding a surface means measuring it and adding a row. Refactor checked: every surface's footfall spectrum within a few dB of before.
* **Most recordings are of people in shoes or boots**, whose start is harsher and sharper and whose end is more abrupt than a bare sole's. Grounds measured from shod recordings (gravel, barnacle, kelp, snow, rubble) are softened for the bare foot (`BAREFOOT` in `steps.ts`): no instant onset (at least 4 ms), grains and ticks ring 30% longer, content above 2.5 kHz dulled by 20%, the click quieter. These four numbers are a first guess from the rule, not measured; marble and wet came from bare feet. Better: recordings of bare feet on these grounds (the pebbles one, 536291, is bare but on decorative pebbles).
* The pitched sine thud was taken out of gravel (it sounded like a diving board); kelp still has a quiet one.

### How hard the foot lands (owner: "they sound like walking in place, almost stomping")
Research (web search, not read in full; treat the numbers as ranges):
* Vertical ground force: walking peaks at about 1.0 to 1.5 times body weight across speeds, running about 2.0 to 2.9 (pubmed 2782094); at the same effort, 565 to 581 N walking against 844 N running, and the loading rate (how fast the force builds) 5700 to 6500 N/s walking against 8200 running (pubmed 27003452). Running has a sharper impact peak at touchdown in rear-foot strikers; the walk/run change shortens the stance and reshapes the force curve (pubmed 11415629).
* Footfall sound against gait: no measured sound-level-by-speed data turned up. A footstep-detection patent (US 7894305) reports soft walking 7.5 dB and stealthy walking 12.5 dB below regular walking in the floor's vibration, with the high-frequency sound only weakly dependent on style (speed held fixed). Turchet's 2016 synthesizer (Applied Acoustics) models walking, running and sliding steps by driving the model with different ground reaction forces.
* Measured here (our renders against the walking recordings, impact over the following roll, per step): not clearly different (real 6 to 16 dB median, ours 9.5 to 14.5), but real walkers vary more from step to step (level spread 4 to 8 dB against our 3 to 4), and real steps span a wider range of impact-over-roll (p10 to p90 8 to 18 dB against 7 to 12 for ours).
* So `Walker.effort` (0 gentle, 1 firm; default 0.5 until judged by ear): a gentler step is up to 8 dB quieter all through, its sharp start (anything under 40 ms and 30 ms of ring) a further 4 dB quieter with an attack up to 12 ms, and the step-to-step spread wider by up to 4 dB. Pace (steps a second) is the game's, not the plan's: the engine plays a step when the visitor moves.

### Papers read (full text, 2026-12-31) and what they changed
Read in full: Cook, "Modeling Bill's Gait" (AES 22nd conf., 2002); Serafin, Turchet and Nordahl, "Extraction of ground reaction forces for real-time synthesis of walking sounds" (Audio Mostly 2009); Turchet, Nordahl, Serafin, Berrezag, Dimitrov and Hayward, audio-haptic walking on different grounds (MMSP 2010); Nordahl, Serafin and Turchet, "Sound synthesis and evaluation of interactive footsteps for virtual reality applications" (IEEE VR 2010); Turchet, "What do your footsteps sound like?" (interactive footstep sound adjustment). Not read: Farnell ("Marching onwards", Designing Sound) and Fontana and Bresin (2003; it exists, cited in Nordahl 2010 as "crushing, walking and running by crumpling sounds", Proc. Colloquium on Musical Informatics) could not be fetched.
* **A step is an envelope that drives a stochastic grain model.** Cook: the average envelope of the footsteps of a recording, stored as 6 to 10 breakpoints (8 matches heel and toe landing and lift) with a deviation at each, drives PhISEM: a Poisson collision decision per sample (density N), each collision adds energy to an exponentially decaying noise state, shaped by a 2nd-order resonance found by LPC. Heel and toe events matter for how listeners judge identity, age and sex (Li, Logan and Pastore 1991). Cook's gravel (shaken, not walked): large 1.5 cm stones resonance 6.5 kHz, r 0.93, N about 23; small 3 mm stones 12.7 kHz, r 0.84, N about 1070.
* **The "ground reaction force" is the amplitude envelope of a real footstep** (Serafin 2009; envelope follower, rise coefficient 0.8, fall 0.995 at 22 kHz). It drives the impact force of the solid-surface model and the stochastic energy of the grain model. Good results on gravel and wood; the authors say the shoe contributes much of the sound, and that attempts to subtract it failed.
* **Aggregate grounds** (Nordahl 2010): each sub-event of a recorded ground (e.g. dry leaves: long low and high granular sounds plus sparse crunches) is modelled by its own stochastic model with its own density, duration, frequency and object count, weighted as in the recording; the overall level matters a great deal for realism and recognition.
* **Listeners** (Turchet): classify solid, aggregate, liquid and hybrid grounds accurately, hardness of the sole too; heavier or larger walkers sound lower, lighter ones brighter; a walker's emotional state is heard from intensity and from pace and pace irregularity; sound of a more compliant ground makes people walk slower and feel more effort.
* **Measured here** (median envelope of 6 real walking recordings, aligned on the footfall): one dominant peak, 12 to 15 dB down within 25 to 80 ms, smooth decay to about -20 dB by 300 ms, NO toe push-off near the heel's level. My first force curve (push-off as loud as the heel) contradicted that and was refitted (`grf` in `steps.ts`). Caveat: those recordings are shod.
* **First effort ladder was rejected** by the owner ("the same, only at different volumes"): effort only changed level. Now it changes the force curve over the step, which times and weights the grains and the slime slide.

### Calibration on bare-foot recordings (owner: "find some soft step recordings")
Freesound, fetched politely: a studio series by SpliceSound (CC0): wood and tile, female and male, flat-footed, on toes, slow, medium, running; wet tile; sand 729405 (CC BY) and 528786 (BY-NC); artificial grass 822737 (CC BY); dry leaves 392007; wet shower 51147/51148; ceramic 530579; laminate 538596; wood 635054. All comparison only, never shipped. Measured with the same tool on bare, shod and rendered steps (isolated footfalls >= 0.3 s apart, median envelope aligned on the footfall):
* Pace: slow 0.70 to 0.73 s a step, medium 0.45 to 0.50, fast 0.37 to 0.54.
* Onset (10 to 90 % of the heel peak): sand, grass and gravel 0 to 5 ms; wood 14 to 18 ms (flat-footed, female), tile 4 to 6; wet tile 19.
* Fall: -12 dB after 15 to 90 ms; on hard floors -20 dB within 8 to 116 ms; on sand and grass a bed holds near -10 to -17 dB.
* Toe event: 100 to 190 ms after the heel, -7 to -19 dB (sand 190 ms at -7, grass 102 at -11, wood slow 154 at -19, tile 104 at -28 on wet tile).
* The old trial steps: onset 12 to 30 ms and a bed 10 dB too quiet (gravel firm -31 dB against -18). The envelope in `grf` is now a brief heel spike, a sustained bed and a toe event; loose grounds also get a `heel` tick layer; the barefoot rule no longer forces a slow onset (it only rounds the heel on hard floors). Now gravel onset 4 to 5 ms, bed -17 to -20 dB; kelp bed -24 to -27 (seaweed -24); barnacle gentle -20 (crushed shell -21), barnacle firm still too thin (-51).
* The calibration script is `an.py` in the session scratchpad (not in the repo); its measures are the ones in this note.

### Owner's verdicts on the reference clips, and what they changed
* Artificial grass 822737 (BY): "a great stand-in for bare feet on gravel" -> the barefoot gravel reference. Tile medium 197402 (CC0): "really captures the slap of a foot on tile" -> the bare-foot tile reference. Pea gravel 676373: "great gravel walking sound" (shod, kept as the real gravel walk).
* Dropped from calibration: sand 729405 (too much background), the female wood series (148788 to 148797: heard as leather shoes and trousers, probably mislabelled), pebbles walk 523388 ("scuffling and turning", not walking; earlier envelope fits used it, so the envelope numbers above are slightly contaminated and were later refit on the barefoot set). Wet tile 338106 sounds like a light stomp on a mopped floor; real seaweed 126595 sounds "like a thin layer of gravel with a bit of water thrown in", like the wet tile.
* Changes: new candidate surface `tile` (bright, very brief slap: onset 6 ms, -20 dB in 8 ms, spectrum rising above 4 kHz but still 6 dB under the recording at 2 to 4 kHz and 5 dB under above 8 kHz); the game's `marble` is low and thudding by comparison (energy 125 Hz to 1 kHz about +8 dB, little above 2 kHz, 34 ms to fall 20 dB), left unchanged until the owner chooses; gravel brighter (grains to 5.5 kHz), body halved, toe event earlier (100 to 150 ms); kelp gets a thin grit layer and a squeezed-out water film. Gravel bed -18 dB against the grass -17; onset 5 ms against 0.

## Calibration round 2 (owner's verdicts on the calibration page)

- **Tile ring.** The owner heard the ring after the slap die away too fast. Measured the owner's tile clip: level against the peak is about -16 dB at 4 ms, -26 at 50 ms, -31 at 100, -42 at 200, -47 at 300. Ours was -100 dB by 100 ms. Added three broadband "room" layers (tau 70 to 95 ms, quiet) so the tail matches (-13 / -24 / -29 / -40 / -50).
- **Stone floors now use the tile sound** (`director.ts`, the surface for plain stone is `'tile'`; `'marble'` stays in the table, no hall chooses it).
- **Gravel groaned.** "A truck bed creaking": the 300 to 650 Hz lowpass body and the slow "pile shifting" swell rang for a quarter of a second like a resonant panel. Removed both. Now: a heel tick, a short low thump (150 to 320 Hz, 10 ms), and unpitched stone clicks with a low Q.
- **Kelp was wrong in kind.** The first kelp used ticks, pops and bubbles: that is water dropping into water, not legs in water. Measured 10 wading recordings (knee-deep rivers, shallows, beach, waders). A wading step is a soft broad swell: rises over 50 to 100 ms, falls only 7 to 14 dB over 300 ms, energy 125 Hz to 5 kHz centred 500 Hz to 2 kHz, no clicks. Rebuilt kelp from four swells: push, low slosh, finer wash, and the foot and weed pulling out. Shod-source softening no longer applies to kelp.
- **Audibility over house noise** (measured in game against the hall ambience renders): in a quiet wet hall every ground is 6 to 27 dB over the ambience in its best band; with a tide draining down the stair gravel and the wet floor are masked and marble/kelp marginal; the tile slap stays clear. Open: whether to add a gentle "you hear your own steps" lift under loud ambience.

## Round 2 reverted (owner's verdict)

The round-2 recipes were tuned to envelope tails only and not listened to, and all three got worse: the tile ring rang at the wrong frequencies, the gravel lost its walking sound (the grains, widened to low Q, became plain noise bursts, and what was left was a thump), the kelp swells sounded like a shaken fence or heavy objects in another room. `steps.ts` is back to the version of 652ff71. Stone floors still use the `tile` ground (without the ring layers). Lesson: matching a level-against-time curve is not enough; match the spectrum of each part (heel, tail, grains) too, and look at one sound at a time before pushing. The "shallows" wading clip is muffled and distorted at the source, so it is no reference.

## Foot model for tile (from the owner's bare-foot clip, 18 steps)

A step is thump (heel), a big slap (the front of the foot coming down), then a quick spray of small toe slaps. Measured spreads, and what ties them together:
- Slap level varies 15 dB (p10 -20, p90 -5; sd 7). The landing "flatness" ties together slap level, rise time (0.6 to 4.5 ms; r -0.84 with level), number of toe hits (1 to 9; r -0.49) and their spread (8 to 31 ms; r -0.45). A dead-flat landing: loud, sharp, 1 to 2 toe hits close behind. An angled one: quieter, rounder, up to nine soft toe hits.
- The heel is independent: it sounds 50 to 105 ms before the slap (median 72, sd 22; the loading response of gait is about 10% of a 1.1 s stride) and its level against the slap varies by 9 dB with no link to flatness.
- `tileFoot(r)` in `steps.ts` draws `flat`, `lead` and the heel level per step and builds the layers from them. Grounds may now be a function of the random draw. Reusable for marble and wet floors.
- Result on 46 rendered steps: slap sd 5.8 dB (7), rise 1.1 to 3.4 ms at p10 to p90 (0.6 to 4.5), heel 71 ms before (71), heel spread sd 24 ms (22).

## Tile adopted for stone floors

After a long calibration against one bare-foot tile clip (foot model: flat or angled landing, independent heel lead and level; needle-thin slap with measured rise and fall; warm settling body; bright air; pitched ring), the owner judged the slap close enough to live with ("the game version is close enough"). Stone floors now play `tile`. Known gaps: the slap can still read slightly fibrous, and the tail has no grain. A component-swap listening page (real and game steps spliced at the heel, the first 3 ms and after 40 ms) was built to find which part if it is revisited. `marble` stays in the table, unused. Next ideas if revisited: automatic fitting against a spectral loss; more than one tile recording; listening in a hall's reverb; reuse the foot model for wood, marble and wet floors.
