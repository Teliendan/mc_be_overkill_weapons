# Railgun and Charging Station: design

Agreed with the owner 2026-12-09 (design conversation, game 1.26.70, Script API @minecraft/server 2.12.0). Build status
and open checks: section 11. Evidence labels as in [weapons.md](weapons.md): **[V]** seen in game by the owner,
**[D]** documented, **[A]** assumed, not checked.

## 1. Role (owner: "an alternative to existing weapons, not a clean upgrade of any")

A long-range, single-line, slow weapon with a limited charge, for the Nether: ghasts, blazes, phantoms, long halls, shots
across lava lakes. Strong where the other weapons are weak, weak where they are strong:

| | Railgun | Bow | Flamethrower / Chainsaw |
|---|---|---|---|
| Range | 64 blocks, instant hit, no arrow drop | long, arrow drop and flight time | 4 blocks / melee reach |
| Targets | every mob on the line | one | a cone / up to 4 |
| Rate | at most 1 shot per 2 s | about 1 per second | continuous |
| Ammo | 20, recharged only at a Charging Station | arrows (Infinity) | 60 s tank, Fuel Cans |
| Close fights | bad: a 2 s charge, slowed | fair | best |

Limits that keep it a sidegrade: the charge time, the slowdown while charging, 20 shots per gun, the station, 30 damage
(the 40+ HP "tanks" need two shots = 4 s), no fire, no block effects, nothing under water.

## 2. Railgun item `okw:railgun`

- Stack 1, `durability` 20 = its charge (1 point = 1 shot, `damage == max` is empty, the item never breaks),
  `use_modifiers` {3600 s, movement 0.35, the bow's draw slowdown}, `hand_equipped`, custom component `okw:railgun`
  zeroing `onBeforeDurabilityDamage` (a punch must not cost a shot), as the fuel weapons (weapons.md section 1).
- No `enchantable` (open D4 for all weapons), no `repairable`. A crafted gun is full (owner, like the Flamethrower).
- Grindstone/grid merge of two damaged guns adds their charge (vanilla durability merge; costs a gun): accepted known
  limit, as for the fuel weapons.

### Shot cycle (owner 2026-12-09)

- **Hold use: charge 2 s** (`CHARGE_TICKS` 40). Slowdown 0.35 (native), zoom by script: `camera.setFov` to 50 eased
  linearly over the 2 s (Lothlorien's bow zoom, owner: "zooms well" [V 2026-12-09]); cleared with `setFov()` on any end.
- The **charge bar** on the held model fills from the back of the gun to the muzzle; the client animates it from
  `query.main_hand_item_use_duration` (no script per tick), 8 segments.
- **Sound while charging**: the spin-up in four 0.6 s clips, the next every 0.5 s (`CHARGE_STEP` 10): script cannot stop
  a sound, so an early release leaves at most one clip under the power-down, not the rest of a 2 s rise.
- **Fully charged**: the ready latch, green spark dots at the muzzle, a hum clip and sparks every 0.5 s while held. Held
  as long as wanted (bow). Spark dots, not plus-shaped stars (owner 2026-12-13: plus signs read as healing).
- **Release when charged**: one shot, 1 charge spent. **Release early, switch slot, Q, death, leave**: no shot, nothing
  spent, a power-down sound (owner decision 2).
- Release = `itemReleaseUse`; a slot switch or Q fires only `itemStopUse` (hold-use-items.md). Both fire on a release in
  one tick, order not documented: a stop closes the session one tick later unless the release fired the shot first.
- **Empty gun**: the use is refused up front (no slowdown, no zoom) with the click, rate-limited like the fuel weapons.
  Creative fires without spending.
- **Head under water**: refused with the fizz (`okw.weapon.water_fizz.self`), Creative too; a charge in progress is
  cancelled the same way the fuel weapons stop (fizz, hotbar blink to end the use; weapons.md "Under water"). Shooting
  from above the water into it works: only the shooter's head counts. An underwater weapon comes later (owner).

## 3. The shot

- **Hitscan line** from the eye along the view, `RANGE` 64 blocks. Solid blocks stop it (one block ray, passable and
  liquid blocks skipped: grass, flowers, water and lava surfaces do not stop it); exact distance via `ray_reach.js`.
- **Pierce**: one entity ray (`ignoreBlockCollision`, budget `reachBudget(64)`), hits closer than the wall count, at most
  `TARGET_CAP` 10 entities hurt per shot.
- **Damage 30** `entityAttack` naming the shooter (kill credit, XP, Looting; owner decision 4, 2026-12-09). One shot kills
  every vanilla mob up to 30 HP (ghast 10, piglin 16, blaze/skeleton/wither skeleton/zombie/phantom 20, vindicator 24,
  witch 26, breeze/guardian 30); 40+ HP mobs (enderman, hoglin, zoglin, piglin brute, iron golem, ravager) need two.
  Armour reduces it natively (full iron: still a kill on 20 HP; full diamond: survives). Bosses: dragon about 7 shots,
  Wither 20.
- Players only while the `pvp` gamerule is not false; the shooter is never hit.
- **Breeze**: hit normally, no deflection (owner); the beam is not a projectile.
- **Fireballs** (owner 5a): a ghast `minecraft:fireball` or blaze `minecraft:small_fireball` on the line is destroyed with
  a puff; it does not stop the beam and does not count to the cap.
- **End crystals** (owner 5c): hurt like any entity, so they explode as when an arrow hits them [A, probe].
- Items, XP orbs and other projectiles (arrows, tridents, pearls, wind charges, the grenade) are ignored.
- No fire, no knockback beyond the native hurt, no block changes.

### Look

- **Beam** `okw:rail_beam`: one long green billboard from the muzzle to the end point, fading over 1.5 s (alpha and
  thickness). Molang `variable.direction` (unit), `variable.length`. Spawned at the segment's midpoint.
- **Sparkles** `okw:rail_sparks`: one emitter at the muzzle, about 1 particle per 2 blocks of beam (cap 32), each placed
  on the beam by parametric motion (one per-particle random fraction of `variable.direction` x `variable.length`), then
  drifting a little and fading. A per-axis random offset scattered them over the beam's bounding box (owner 2026-12-13:
  "all over the place").
- **Impact** `okw:rail_impact`: a short green burst where the beam ends on a block, and on each mob hit.
- Muzzle point: cosmetic, right/down/forward of the eye like the flame nozzle; the logic uses the eye.
- Particle cost per shot: 2 + at most 11 `spawnParticle` calls, all client-side after that.

## 4. Charging Station `okw:charging_station`

- **Shape**: a display stand like an item frame (owner chose this 2026-12-13): a 12 px body against the clicked face
  with a 1 px raised rim round its display face; the gun's real held texture (`railgun_charge_0`, 32x32, through the
  terrain atlas as `okw_railgun_display`) lies flat and diagonal on it as an extruded sprite, one thin cube per run of
  texels in a row (36 cubes), the way an item frame draws an item; model and texture from `tools/make_railgun.py`.
  Every material instance is `alpha_test` (one render method per block).
  Each strip's up face takes its texels mirrored (negative `uv_size`): with plain UVs every strip showed reversed in game
  (owner screenshot 2026-12-13). Collision and selection are a full cube. Placed like a Piston (owner 2026-12-13; it was
  "any face like an item frame" before): `minecraft:facing_direction` from `placement_direction`, the display faces the
  placer; facing up or down, the gun follows the placer's facing (`minecraft:cardinal_direction`).
- **Support**: full on every face (owner 2026-12-09); a torch or button on the gun face overlaps the gun model
  (known limitation, wiki).
- **Insert**: use the empty station while holding a railgun: the gun moves from the hand into the station.
  **Take out**: use a station that holds a gun, with anything in hand (chiseled bookshelf rule): into the hand if it is
  empty, else into the inventory, else dropped on the station. Sneak + use places a block against it (vanilla).
- **Kept**: the gun's charge and custom name (all a railgun carries today; anvil repair cost is lost, harmless). If
  enchantments ever come (D4), the station must keep them too.
- **Charging**: 1 shot per 12 s (`CHARGE_TICKS_PER_SHOT` 240), counted only while the chunk ticks (furnace rule, owner
  decision 1). The block's own `minecraft:tick` (interval 240) exists only in the "charging" permutations (gun in, not
  full), so an empty or full station costs nothing. Timer starts with the insert, stops when full; removing the gun
  loses the partial interval.
- **Display**: the gun on the display face when a gun is in; the charge panel in the free corner below the muzzle shows
  the stored charge in 5 segments (`floor(charge / 4)`, all 5 only at 20; dark segments when empty); a status lamp in the
  free corner above the stock: dark (empty), pulsing green (charging, flipbook `okw_station_lamp`), bright green (full).
  Light 3 charging, 7 full. A chime and a spark puff when it fills. The inventory icon shows it empty, as it is placed.
- **Breaking** (any way: player, explosion, `setblock destroy`) drops the station and the gun with its charge and name.
- Pistons cannot move it (`movement_type` immovable). Any player can take the gun out (like a chest).

### State (permutation budget)

- A block state holds at most 16 values (verifier), so the stored gun is three states: `okw:gun` (bool), `okw:bar` 0..5
  (lit segments, `floor(shots / 4)`, what the model reads) and `okw:rest` 0..3 (`shots % 4`); shots = bar * 4 + rest.
  The unused combinations (no gun with bar/rest set, bar 5 with rest > 0) are never written.
- 48 x `facing_direction` (6) x `cardinal_direction` (4) = 1,152 permutations (the world warning is at 65,536 for all add-on
  blocks; Starstone has about 59,600).
- The custom name lives in a world dynamic property keyed by dimension and position (`okw:station_name:<dim>:<x>,<y>,<z>`),
  written only for a named gun, deleted on take-out and break. A station copied by a structure keeps its charge, not the
  name.

### Lightning charging: dropped (owner 2026-12-10)

Agreed on 2026-12-09 (a rod cable filling connected stations), dropped the next day: "the most complex mechanic for the
least significant stuff. It would only distract players." Kept here so it is not proposed again.

## 5. Recipes (owner 2026-12-09), unlocked by an amethyst shard

| Item | Pattern | Key |
|---|---|---|
| Railgun | `LLS` / `DB ` / `GD ` | L lightning rod, S spyglass, D diamond, B block of redstone, G gold ingot |
| Charging Station | `DLD` / `CAC` / `DBD` | D diamond, L lightning rod, C block of copper, A block of amethyst, B block of redstone |

The empty slot right of the redstone block is the spyglass's view (owner). Costs: gun 2 diamonds, about 8 copper,
1 amethyst shard (in the spyglass), 9 redstone, 1 gold; station 4 diamonds, about 21 copper, 4 amethyst shards, 9 redstone.
Amethyst: a geode is found once and regrows (budding amethyst); the owner found geodes hard to find, so it appears only
inside a spyglass (gun) and one block (station).

## 6. Art (owner: "I need your art help")

Our own design, not modelled on any game's railgun. Palette: gunmetal grey, copper orange (the rails, kept apart from
the green), a touch of gold, two greens (dark "off", bright "on").

- **Gun** (owner picked variant D "scope" of four, 2026-12-13): two long parallel rails, copper on their inner faces, a
  gap between them; a smooth gunmetal housing at the rear under a long slim scope with an amethyst lens; one copper coil
  band round the rails and a copper shroud round the muzzle; a gold trigger.
- **Glowing green** (emissive in Vibrant Visuals via the MERS map; bright saturated pixels otherwise), three groups:
  1. the charge bar along the housing, 8 segments, dark green when off;
  2. the bore: a thin line between the rails, faint always, bright when charged;
  3. the muzzle emitter at the tip.
- Held model: a 32x32 extruded sprite like the Chainsaw (`texture_meshes`), frames `railgun_charge_0..8` (0 = empty bar,
  8 = full, bore bright); the icon is a 16x16 sprite with a dark bar.
- Station: gunmetal and copper body with a copper coil band, a dark display face with a lit rim, the real gun texture,
  the charge panel and the status lamp.
- Generator: `tools/make_railgun.py` (icon, held frames, station texture, particles; review sheet `--sheet`).

## 7. Sounds

Synthesized, one palette for all (owner 2026-12-13, after the MOSS round: "too much static", "more like an error than a
gun", the actions did not go together): every sound comes from one voice, the gun's coil (a low hum with a whine above it,
the steel of the coils for latches and rings), almost no noise. Generator `tools/make_rail_sounds.py`, details and the
audition in docs/AUDIO.md. Each id has its `.self` twin except the station's block sounds.

| Id | Moment | Sound |
|---|---|---|
| `okw.railgun.charge_0..3` | use start, then every 0.5 s while charging | the hum spinning up, rising to twice the root |
| `okw.railgun.ready` | fully charged | a rising three-note chord in the gun's own voice, the hum drops to the deeper charged tone |
| `okw.railgun.hum` | every 0.5 s while held charged | the charged hum, deep and slowly pulsing (0.6 s clip) |
| `okw.railgun.shot` | the shot | snap, falling discharge zap, deep boom, coils ringing out |
| `okw.railgun.cancel` | released early / switched | power-down: the hum falls and dies |
| `okw.station.insert` / `okw.station.remove` | gun in / out | vanilla item frame add / remove item (owner: our takes sounded "like some tube") |
| `okw.station.full` | station full | the hum swelling with two whine notes |

## 8. Numbers

| Quantity | Value | Reasoning |
|---|---|---|
| Charge | 40 ticks (2 s) | twice the bow's full draw |
| Slowdown | 0.35 | the bow's draw |
| Zoom | FOV 50 over 2 s | Lothlorien bow 60 over 0.6 s; a stronger scope |
| Range | 64 blocks | ghasts attack from far; hitscan |
| Damage | 30 per target, up to 10 targets | the vanilla HP gap between 30 and 40 |
| Charge per gun | 20 shots | owner's starting point |
| Station rate | 12 s per shot (240 ticks), 4 min full | owner |

## 9. Performance (target: the tablet)

| When | Calls |
|---|---|
| Charging (per user, per tick) | slot + item type read; head block every 5 ticks; a sound or particle once per 10 ticks |
| Shot | 1 block ray, 1 entity ray, <= 10 damage/remove, <= 13 particles, 1 sound, 1 item write |
| Station | nothing while empty or full; 1 callback per 12 s while charging; interact/break on demand |

Nothing grows with the world; the station tick is engine-scheduled per block and only exists while charging.

## 10. Owner decisions (2026-12-09)

- Role: an alternative to the existing weapons, not an upgrade.
- 1: furnace rule (charges only while loaded). 2: early release = no shot, no ammo. 3: no use with the head under water
  (fizz); a separate underwater weapon later. 4: 30 damage, breeze does not deflect. 5a fireballs destroyed, 5c end crystals pop;
  5b lightning charging agreed, then dropped 2026-12-10.
- Station: any face like an item frame (2026-12-13: placed like a Piston instead); full support, gun-face overlap is a known limitation; take-out by use with
  anything (chiseled bookshelf rule).
- Recipes as section 5 (spyglass instead of a bare shard, no emeralds).

## 11. Build status and checks

Milestones: R0 design (this file); R1 railgun item, charge cycle, zoom; R2 the shot, beam and particles; R3 the station;
R4 art; R5 sounds; R6 wiki, README, release note, locales.

Progress 2026-12-10 (commit `7f519c9`): R0-R4 and R6 built and verified (`mods verify`, suite `rail`: rules and glue tests for the gun
and the station on the mock server; `mods regen` clean). R5 is placeholders. Not yet seen in game. Art is the first
pass, open to the owner's review (`temp/overkill_weapons/review/`), not a variant pick.

Owner's first game test (2026-12-13, Bedrock 1.26.70): the beam lies along the shot and ends where it hits; the held bar
fills in step with the 2 s charge; endermen take the hit; an End Crystal explodes; station insert starts charging; the six
placements and the floor/ceiling facing are right; charging continues after a chunk reload; the Vibrant Visuals glow
shows. Found and fixed the same day: the Content Log error "custom component subscribed to onTick but the block is
missing minecraft:tick" (the tick now lives in its own component, `okw:station_charger`, only in the charging states;
the verifier's pairing check now also follows a component object passed by name); the inventory icon upside down
(block_face defaults to `down`: `minecraft:item_visual` draws it upright, holding a charged gun); the creative tab
(items, not equipment); the glow toned down (owner: "dark green -> light green instead of light green -> white":
held glow tops out at the light green step, emissive about half); the lamp pulses while charging (flipbook); the
muzzle sits just off the crosshair while charging (pose 10.9, 58.1, -120.9 from `tools/held_fp/rail_fp.py`, the beam
starts 1.2 blocks ahead of the eye, just off the view axis).

Second round (owner 2026-12-13): picked gun variant D (scope) and the item-frame station ("mechanism 4") at the gun's
own resolution with the 5-segment panel kept; the station icon now shows it empty; the first-person muzzle moved right to
about 3 deg (pose 9.4, 57.7, -120.9, `rail_fp.py`; "the height is good"); spark particles are dots, not plus signs; the
MOSS sound takes were rejected, replaced by synthesized palettes (section 7), palette 1 shipped provisionally.

Third round (owner 2026-12-13, screenshots): the muzzle sat about 4 deg above the crosshair in game where the model
said 1 deg below (measured offset in `rail_fp.py`); now aimed at the crosshair's height about 5 deg right (pose 14.6,
64.9, -120.3; beam start 0.105 right, 0 down). The station gun showed every strip reversed: up faces now take mirrored
UVs. The station is placed like a Piston. Sounds: the heavy palette for the gun ("I prefer the heavy", the metallic shot
liked); the ready sound "too metallic", now three takes announced by the gun's own voice; the station in/out got its own
plain mechanical palette, three take pairs. Take 1 of each shipped provisionally.

Fourth round (owner 2026-12-13): the aim "perfect now"; the station "shows the weapon perfectly now" (mirrored strip
UVs); ready take "chord is good"; station in/out moved to the vanilla item frame sounds; the beam sparkles now sit on the
beam.

Open: in game, the sparkles next to the beam and the item frame sounds; then the owner's acceptance (scratch cleanup).
