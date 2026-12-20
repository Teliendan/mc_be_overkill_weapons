# Weapon sounds

Owner picks (listening page with a game simulation), accepted [in game] with the weapons. Shipped files are the audition Ogg bytes
(mono 48 kHz Vorbis) in `overkill_weapons_rp/sounds/tel/overkill/`; ids in `overkill_weapons_rp/sounds/sound_definitions.json` (category
`player`, distance 4-24). Playback rule and the `.self` twins: [weapons.md](design/weapons.md) "Shared rules"; engine facts:
`bedrock-modding` 19-ambient-audio, workspace `docs/local-audio.md` (MOSS, loop segments, crossfade).

## Fuel weapons (MOSS-SoundEffect v2.0, 50 steps; long takes 9 s `--seed 100 --count 4`, short 5 s `--seed 200 --count 3`)

| Id | File | Take | Source |
| --- | --- | --- | --- |
| `tel_overkill.chainsaw.start` | `chainsaw_start.ogg` 1.0 s | C-start-1 | seed 200, 0.03-1.03 s |
| `tel_overkill.chainsaw.run` | `chainsaw_run.ogg` 0.6 s | C-run-2 | seed 101, 4.30-4.90 s |
| `tel_overkill.chainsaw.cut` | `chainsaw_cut.ogg` 0.6 s | C-cut-3 | seed 102, 6.90-7.50 s |
| `tel_overkill.chainsaw.stop` | `chainsaw_stop.ogg` 1.0 s | C-stop-1 | seed 200, 4.00-5.00 s |
| `tel_overkill.flamethrower.start` | `flame_start.ogg` 0.7 s | F-start-2 | seed 201, 0.85-1.55 s |
| `tel_overkill.flamethrower.run` | `flame_run.ogg` 0.6 s | F-run-4 | seed 103, 5.60-6.20 s |
| `tel_overkill.flamethrower.stop` | `flame_stop.ogg` 0.6 s | F-stop-2 | seed 201, 3.63-4.23 s |
| `tel_overkill.weapon.water_fizz` | `water_fizz.ogg` 0.35 s | F-fizz-1 | seed 200, 2.94-3.29 s |

Prompts:
- chainsaw_run: "A small petrol two-stroke chainsaw running at steady high throttle in open air, constant buzzing engine with high chain whine, no starting, no cutting, continuous steady loop-like sound"
- chainsaw_cut: "A petrol chainsaw cutting through a wooden log, engine strained and lower under load, chain chattering and ripping wood, continuous steady cutting"
- flame_run: "A handheld fuel flamethrower continuously spraying a steady roaring jet of fire, loud constant whooshing roar with soft crackling, no ignition no ending"
- chainsaw_start: "A small petrol chainsaw engine revving up from idle to high running speed, quick throttle squeeze, no starter cord, then holding at full rev"
- chainsaw_stop: "A petrol chainsaw engine at full revs dropping to idle, throttle released, rev-down, then the engine sputters and stops"
- flame_start: "A flamethrower igniting, a sharp whoomph ignition and a rushing whoosh of fire starting up"
- flame_stop: "A flamethrower jet cutting off, the roar quickly dying into a short hiss and a few crackles"
- fizz_water: "A short wet sputter and fizz of a flame being extinguished by water, quick hissing steam burst"

Processing: 50 Hz high-pass, DC removal; run segments = the 0.6 s window with the steadiest simulated overlap-add at 0.5 s spacing, 0.1 s
sin/cos fades, RMS -20 dBFS, peak cap -6 dBFS; one-shots onset-trimmed (stop and fizz keep the natural tail); ffmpeg libvorbis q5, bitexact.
Tools `tools/sound_candidates/` (`run_moss.ps1`, `process.py`, `build_page.py` audition page), working in `temp/overkill_weapons/sounds/`.
Raw takes are not kept: the same seeds and prompts regenerate them.

Playback (`scripts/weapon_sounds.js`): start on use, a run segment every 0.5 s (Chainsaw from 0.5 s over the rev-up tail; `cut` while a
cuttable block is in sight), stop on release; the last segment dies within 0.6 s. The fizz plays when a use is refused under water or the
head goes under water during one (no stop sound then). Running dry keeps vanilla `random.fizz`. `playDef(player, def)` sends the user the
`.self` twin (is3D:false; a vanilla def without one plays its plain id) and others within 24 blocks the 3D id at the user's head; a `.self` id
never goes to others. `tests/saw_rules.mjs` checks every `.self` id has an `is3D: false` entry and a base id.

## Pouring

A pour start plays `tel_overkill.fuel.pour` through `playDef`, using vanilla's lava-bucket files (`sounds/bucket/fill_lava1-3`) at definition volume 2.0,
category `player`, distance 4-24: the plain `bucket.fill_lava` was "kind of quiet" (owner; a 3D sound at a fixed point). Whether volume above 1.0
makes an `is3D:false` sound louder is undocumented (open check). Fallback: a louder baked clip from a licensed source (vanilla `.fsb` is not
decodable). Played to the user only: `fire.ignite` + smoke when a pour fills the tank; `random.break` when a Fuel Can poured dry is removed.

## Grenade pin

`tel_overkill.grenade.pin` = `grenade_pin.ogg` (0.39 s: a click, a ping 0.13 s later), category `player`, distance 2-12; owner kept it [in game]. Played
by the client entity, no script: `sound_effects` `pin` in `grenade_projectile.entity.json`, on entry of the trail controller's only state.
No `.self` twin (`tests/saw_rules.mjs` exempts it). A player entering render range of a flying grenade hears it there (harmless). Take
`pin_spoon_s302` (two clean transients): MOSS 3 s, `--seed 300 --count 4`, prompt: "A hand grenade pin pulled with a crisp metallic click,
then the safety lever springs off with a bright metallic ping, close and small, no explosion". Processing: 50 Hz high-pass, onset trim 20 ms
before the first frame above peak-30 dB, cut below peak-45 dB (cap 1 s), 20 ms fade-out, peak -6 dBFS (quiet, accepted).

## Railgun and Charging Station (synthesized)

`tools/make_rail_sounds.py` (regen row `make_rail_sounds`), one voice (the gun's coil: a low hum with a whine above it, coil steel for latches
and rings), almost no noise, no sampled audio: `railgun_charge_0..3`, `ready`, `hum`, `shot` (seed 3003), `cancel`, `station_full`;
`tel_overkill.station.insert/remove` play the vanilla item frame add/remove item files. Id table: [railgun.md](design/railgun.md) section 6.

- Rejected: MOSS for the railgun ("too much static", "more like an error than a gun", the actions did not go together); our own in/out takes
  (slot, clamp, socket) "sound like some tube": vanilla item frame sounds are "more natural for players".
- Owner picks: the heavy palette (84 Hz root, saw tone), the metallic shot, the ready chord (not surge or pulses).
- Trap: roots 84-112 Hz with a quiet sub-octave: a tablet speaker plays nothing near 50 Hz (a 56 Hz root put 98 % of the hum below 150 Hz).
  Roots are multiples of 4 Hz so root and sub-octave repeat every 0.5 s and the 0.6 s clips crossfade (0.1 s linear) without a seam.
- Levels: hum about -20 dBFS RMS, shot peak -3, station full peak -8.

## Grenade Launcher (vanilla files under mod ids)

`tel_overkill.launcher.load_start` / `load_middle` / `loaded` = vanilla iron trapdoor `open1-4` (pitch 1.4, volume 0.6: the breech opens), vault
`insert` (pitch 0.9: the Grenade goes in), `random/click` (pitch 1.3: it latches) at the press, 0.5 s and 1 s. The crossbow's loading sounds were
tried and sounded wrong for a gun with no string (owner); `tel_overkill.launcher.fire` = vanilla wind charge `wind_burst1-3` at pitch 0.8 (the Breeze Rod's gust). Each has its `.self` twin; distance 4-24.
Empty launcher without a Grenade: `random.click`; firing under water: the shared fizz. Not heard in game yet.
