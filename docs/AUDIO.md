# Weapon sounds

Owner picks 2026-12-04 (listening page with a game simulation, Bedrock 1.26.65), commit `7610cbb`; in-ear playback
`370e424`, pour sound `0e3798f`; accepted in game with the weapons 2026-12-06. Shipped files are the exact audition Ogg bytes (mono 48 kHz Vorbis), in `overkill_weapons_rp/sounds/okw/`, ids in
`overkill_weapons_rp/sounds/sound_definitions.json` (category `player`, distance 4-24).

| Id | File | Take | Source |
| --- | --- | --- | --- |
| `okw.chainsaw.start` | `chainsaw_start.ogg` (1.0 s) | C-start-1 | MOSS seed 200, window 0.03-1.03 s |
| `okw.chainsaw.run` | `chainsaw_run.ogg` (0.6 s segment) | C-run-2 | MOSS seed 101, window 4.30-4.90 s |
| `okw.chainsaw.cut` | `chainsaw_cut.ogg` (0.6 s segment) | C-cut-3 | MOSS seed 102, window 6.90-7.50 s |
| `okw.chainsaw.stop` | `chainsaw_stop.ogg` (1.0 s) | C-stop-1 | MOSS seed 200, window 4.00-5.00 s |
| `okw.flamethrower.start` | `flame_start.ogg` (0.7 s) | F-start-2 | MOSS seed 201, window 0.85-1.55 s |
| `okw.flamethrower.run` | `flame_run.ogg` (0.6 s segment) | F-run-4 | MOSS seed 103, window 5.60-6.20 s |
| `okw.flamethrower.stop` | `flame_stop.ogg` (0.6 s) | F-stop-2 | MOSS seed 201, window 3.63-4.23 s |
| `okw.weapon.water_fizz` | `water_fizz.ogg` (0.35 s) | F-fizz-1 | MOSS seed 200, window 2.94-3.29 s |

Generator: MOSS-SoundEffect v2.0 (Apache-2.0 weights; workspace `docs/local-audio.md`), 50 steps; long takes 9 s
(`--seed 100 --count 4`), short takes 5 s (`--seed 200 --count 3`). Prompts:
- chainsaw_run: "A small petrol two-stroke chainsaw running at steady high throttle in open air, constant buzzing engine with
  high chain whine, no starting, no cutting, continuous steady loop-like sound"
- chainsaw_cut: "A petrol chainsaw cutting through a wooden log, engine strained and lower under load, chain chattering and
  ripping wood, continuous steady cutting"
- flame_run: "A handheld fuel flamethrower continuously spraying a steady roaring jet of fire, loud constant whooshing roar
  with soft crackling, no ignition no ending"
- chainsaw_start: "A small petrol chainsaw engine revving up from idle to high running speed, quick throttle squeeze, no
  starter cord, then holding at full rev"
- chainsaw_stop: "A petrol chainsaw engine at full revs dropping to idle, throttle released, rev-down, then the engine
  sputters and stops"
- flame_start: "A flamethrower igniting, a sharp whoomph ignition and a rushing whoosh of fire starting up"
- flame_stop: "A flamethrower jet cutting off, the roar quickly dying into a short hiss and a few crackles"
- fizz_water: "A short wet sputter and fizz of a flame being extinguished by water, quick hissing steam burst"

Processing: 50 Hz high-pass, DC removal; run segments = the 0.6 s window with the steadiest simulated overlap-add at
0.5 s spacing, 0.1 s sin/cos fades, RMS -20 dBFS, peak cap -6 dBFS; one-shots onset-trimmed (stop and fizz: the last
part ending at the natural tail). ffmpeg libvorbis q5, bitexact. Tools: `tools/sound_candidates/` (`run_moss.ps1` the
MOSS runs, `process.py` the cutting and segment choice, `build_page.py` the audition page with a Web Audio game simulation;
they work in `temp/overkill_weapons/sounds/`). The raw takes and the 42 candidates were deleted on acceptance
(2026-12-06); the same seeds and prompts regenerate them.

Playback (`scripts/weapon_sounds.js`): script cannot loop or stop a sound (2.8.0). Start plays on use, a run segment every
0.5 s (Chainsaw from 0.5 s, over the rev-up tail; `cut` instead of `run` while a cuttable block is in the sights;
Flamethrower from 0.5 s), stop on release; the last segment dies out within 0.6 s. The fizz plays for the user when a
use is refused under water, or when the head goes under water during a use: that ends the use with the fizz as its only
sound (no stop sound). Running dry keeps vanilla `random.fizz`.

In-ear for the user, 3D for others (owner-verified for the user 2026-12-04, 1.26.65): a sound played with
`dimension.playSound(id, at)` or `player.playSound(id)` without a location is a 3D sound at one fixed point, so a walking
user left the segments behind. Every mod sound therefore has an `is3D: false` twin `<id>.self` in
`sound_definitions.json` (same files and category; entries `{ "name": ..., "is3D": false }`, no `stream`, the run
segments overlap). `playDef(player, def)` plays `def.selfId` to the user with no location (a vanilla def such as
`random.fizz` has none and plays its plain id) and sends every other player within 24 blocks
(`dimension.getPlayers({ location: head, maxDistance: 24 })`, one query per sound) the 3D id at the user's head. A
`.self` id is never sent to others (it would play at full level everywhere). `tests/saw_rules.mjs` checks that every
`.self` id has an `is3D: false` entry set and a base id. Open: the multiplayer check with a second player (TODO.md).

## Pouring (2026-12-05/06, Bedrock 1.26.65)

A pour start (Fuel Can or reload) plays `okw.fuel.pour` through `playDef`: the user hears `okw.fuel.pour.self`
(is3D:false), players within 24 blocks the 3D id at the user's head. Both use vanilla's lava-bucket files
(`sounds/bucket/fill_lava1-3`, vanilla `bucket.fill_lava`: category `bucket`, volume 1.0) at volume 2.0, category
`player`, distance 4-24. Why: the plain `player.playSound("bucket.fill_lava")` was "kind of quiet" (owner 2026-12-06; a 3D
sound at a fixed point, clip about -23 dBFS RMS). Whether a definition volume above 1.0 makes an is3D:false sound louder
(rather than only carrying a 3D one further) is not documented [U]. Fallback if still quiet: a louder baked clip from a
licensed source (the vanilla `.fsb` files are not decodable).
Vanilla sounds played to the user only (`player.playSound`): `fire.ignite` plus a smoke puff when a pour fills the tank,
and `random.break` when a Fuel Can poured dry is removed: vanilla's sound of a tool breaking at the end of its durability
(category `player`, subtitle `subtitles.entity.item.break`), since the can's fuel is its durability bar.

## Grenade pin (owner accepted in game 2026-12-05, Bedrock 1.26.65, commit `cbcee9c`)

Owner tried it "to see if it is fun" and kept it ("Good, I like it"). `okw.grenade.pin` = `sounds/okw/grenade_pin.ogg` (0.39 s, a click then
a ping 0.13 s later), category `player`, distance 2-12. Played natively by the client entity, no script: `sound_effects`
`pin` in `grenade_projectile.entity.json`, fired on entry of the trail controller's only state, so it sounds once where the
grenade leaves the hand (a 3D sound at a fixed point; it is short, so the fixed point does not matter). No `.self` twin
(it never goes through `playDef`; `tests/saw_rules.mjs` exempts it). A player who comes within render range of a grenade
already in flight hears it there (rare, harmless).
Take: `pin_spoon_s302` (picked by measurement: two clean transients, short; accepted by ear in game). MOSS-SoundEffect v2.0, 50 steps, 3 s,
`--seed 300 --count 4`, prompts:
- pin: "A hand grenade safety pin pulled out of its ring, one short close metallic click and a thin steel pin sliding free,
  small and crisp, no explosion"
- spoon: "A hand grenade safety lever springing off, one short bright metallic ping of a light steel spoon flipping away,
  no explosion"
- pin_spoon: "A hand grenade pin pulled with a crisp metallic click, then the safety lever springs off with a bright
  metallic ping, close and small, no explosion"
Processing: 50 Hz high-pass, onset-trimmed 20 ms before the first frame above peak-30 dB, cut where it stays below
peak-45 dB (cap 1 s), 20 ms fade-out, peak -6 dBFS (active RMS -33, quieter than everyday action sounds at about -24:
level accepted as is). The other 11 takes were deleted on acceptance; regenerate them with the same seeds and prompts.

## Railgun and Charging Station (synthesized, 2026-12-13, take pick pending)

Round 1 (MOSS-SoundEffect, 31 takes) rejected by the owner 2026-12-13: "too much static noise", "sounds often more like
error than like gun", and the actions did not match ("static, futuristic beep sound, humming"). The owner asked to
describe the sounds first and keep one palette: humming when charging, a different (deeper) hum when charged, a quick
"energy lowering" on cancel, a shot, similar mechanical sounds for putting in and taking out.

Round 2: `tools/make_rail_sounds.py`, numpy synthesis from one voice (docstring: the sound list), no sampled audio,
three palettes (warm, electric, heavy). Roots stay at 84-112 Hz with a quiet sub-octave: a tablet speaker plays nothing
near 50 Hz (the first try at 56 Hz put 98 % of the hum's energy below 150 Hz). Roots are multiples of 4 Hz, so the root
and its sub-octave repeat every 0.5 s and the 0.6 s hum and charge clips crossfade (0.1 s, linear) without a seam; the
overlap-add of eight hum copies matched the continuous tone to 4e-5.

Round 3 (owner, same day): "generally good", the heavy palette (84 Hz root, saw tone) for the gun, the metallic shot
liked; the ready sound "too metallic: announced by the gun more than a mechanical sound" (three new takes from the gun's
own voice: chord, surge, pulses); the in/out sounds get their own palette, "simple put in / take out sounds of an item
inserted into the machine" (three pairs, no hum, no ringing: slot, clamp, socket). Warm and electric dropped. Take 1 of
ready and of the pair shipped provisionally; seeds of take 1 equal round 2's heavy ones, so the shot is the one heard.
Levels: the hum near -20 dBFS RMS, the shot peak -3 dBFS, station sounds peak -6/-8 dBFS. `--audition` writes every
take and `temp/overkill_weapons/rail_sounds/audition.html` (game simulation: charge clips every 0.5 s, ready at 2 s,
hum clips, shot or cancel; the station cycle); the default mode ships `PICKS` into `sounds/okw/` (11 files), `--check`
is the regen row.
