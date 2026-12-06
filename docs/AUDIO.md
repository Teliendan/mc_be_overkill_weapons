# Weapon sounds

Owner picks 2026-12-04 (listening page with a game simulation, Bedrock 1.26.65); not yet heard in game.
Shipped files are the exact audition Ogg bytes (mono 48 kHz Vorbis), in `overkill_weapons_rp/sounds/okw/`, ids in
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
part ending at the natural tail). ffmpeg libvorbis q5, bitexact. Candidate scripts and all 42 candidates: scratch
`temp/overkill_weapons/sounds/` (delete after acceptance; this table keeps the provenance).

Playback (`scripts/weapon_sounds.js`): script cannot loop or stop a sound. Start plays on use, a run segment every
0.5 s (Chainsaw from 0.5 s, over the rev-up tail; `cut` instead of `run` while a cuttable block is in the sights;
Flamethrower from 0.5 s), stop on release; the last segment dies out within 0.6 s. The fizz plays for the user when a
use is refused under water, or when the head goes under water during a use: that ends the use with the fizz as its only
sound (no stop sound, 2026-12-05); running dry keeps vanilla `random.fizz`. Not judged in game yet: levels against
vanilla, the seam between segments, and the 24-block reach.

Playback position (2026-12-04, UNVERIFIED in game): owner heard the sound stronger in some directions, and walking forward left
it behind and fading (walking backward was fine), because `dimension.playSound(id, at)` put each 0.6 s segment at a fixed world
point. A first fix, `player.playSound(id, options)` with no location, changed nothing (owner, 1.26.65, 2026-12-04): per
`PlayerSoundOptions.location` ("if not specified, the sound is played near a player") it is still a 3D sound at a fixed point.
Now every mod sound has an `is3D: false` twin `<id>.self` in `sound_definitions.json` (same files, same category; each entry
an object `{ "name": ..., "is3D": false }`, non-directional stereo at the listener; no `stream`, the run segments overlap).
`playDef(player, def)` plays `def.selfId` (`okwDef(id)` builds `<id>.self`; a vanilla def such as `random.fizz` has none and
plays its plain id) to the user with no location, and sends every other player within 24 blocks
(`dimension.getPlayers({ location: head, maxDistance: 24 })`, one query per sound, at most one per 0.5 s per user) the 3D id:
`other.playSound(id, { ...options, location: head })`. A `.self` id is never sent to others (it would play at full level
everywhere). The water fizz for the user (`fuel_weapons.js` SOUND_WATER) is `okw.weapon.water_fizz.self`; the pour start is
`okw.fuel.pour` (below); vanilla clicks and the other pouring sounds are unchanged. `tests/saw_rules.mjs` checks that every `.self` id has an `is3D: false` entry set and a base id.

## Pouring (2026-12-05, Bedrock 1.26.65)

A pour start (Fuel Can or reload) plays `okw.fuel.pour` through `playDef`: the user hears `okw.fuel.pour.self` (is3D:false),
players within 24 blocks the 3D id at the user's head. Both use vanilla's lava-bucket files (`sounds/bucket/fill_lava1-3`,
the `bucket.fill_lava` entries in the vanilla 1.26.x `sound_definitions.json`: category `bucket`, volume 1.0) at volume 2.0,
category `player`, distance 4-24 like the other weapon sounds. History: owner tested pouring 2026-12-06 (works) and found
the plain `player.playSound("bucket.fill_lava")` "kind of quiet" (a 3D sound at a fixed point, clip about -23 dBFS RMS /
-5 peak, bedrock-mobs `sounds.md`); raised then. Whether a definition volume above 1.0 makes an is3D:false sound louder,
rather than only carrying a 3D one further, is not documented (vanilla uses 1.3-10 on 3D sounds): owner ear check pending.
Fallback if it is still quiet: a louder baked clip (needs a licensed source, the vanilla `.fsb` files are not decodable).
Still vanilla placeholders played to the user only with `player.playSound`: `fire.ignite` plus a smoke puff when a pour
fills the tank, and `random.break` when a Fuel Can poured dry is removed (not reported as quiet). `random.break` is vanilla's sound of a tool breaking at the end of its durability (category `player`, subtitle
`subtitles.entity.item.break` in the 1.26.0 `sound_definitions.json`): the can's fuel is its durability bar, so a can
that runs dry ends the way a worn-out tool does. The cooldown sweeps are gone (design section 19).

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
