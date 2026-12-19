# Railgun and Charging Station: design

Accepted by the owner. Game and API as in [weapons.md](weapons.md); labels **[in game]**, **[D]** documented, **[A]** assumed. Accepted
and seen working on 1.26.70 [in game]: the 2 s charge with bar and zoom, beam through mobs, endermen, End Crystals exploding, the station
charging across a chunk reload, its placements, the Vibrant Visuals glow, aim, display, sounds, sparkles. Open: [TODO.md](../TODO.md).

## 1. Role (owner: "an alternative to existing weapons, not a clean upgrade of any")

A long-range, single-line, slow weapon with a limited charge, for the Nether (ghasts, blazes, phantoms, shots across lava).

| | Railgun | Bow | Flamethrower / Chainsaw |
|---|---|---|---|
| Range | 64 blocks, instant hit, no drop | long, drop and flight time | 4 blocks / melee reach |
| Targets | every mob on the line | one | a cone / up to 4 |
| Rate | at most 1 shot per 2 s | about 1 per second | continuous |
| Ammo | 20, recharged only at a Charging Station | arrows | 60 s tank, Fuel Cans |
| Close fights | bad: 2 s charge, slowed | fair | best |

Limits that keep it a sidegrade: charge time, slowdown, 20 shots, the station, 30 damage (40+ HP mobs need two shots), no fire, no block
effects, nothing under water.

## 2. Railgun `tel_overkill:railgun` (`railgun.js`, `rail_rules.js`)

- Stack 1, `durability` 20 = charge (1 shot, `damage == max` empty, never breaks), `use_modifiers` {3600 s, movement 0.35 = the bow's
  draw slowdown}, `hand_equipped`, custom `tel_overkill:railgun` zeroing `onBeforeDurabilityDamage`. No `enchantable` (open, D4), no `repairable`.
  A crafted gun is full. Two damaged guns merge in the grindstone/grid (adds charge, costs a gun): accepted, as for the fuel weapons.
- **Hold use: charge** `CHARGE_TICKS` 40 (2 s). Zoom by script: `camera.setFov` 50 eased linearly over 2 s (owner: "zooms well" [in game]),
  cleared with `setFov()` on any end. The charge bar on the held model fills from the client's `query.main_hand_item_use_duration` (8 segments,
  no script per tick). Sound: spin-up in four 0.6 s clips, the next every 0.5 s (script cannot stop a sound; an early release leaves at
  most one clip under the power-down).
- **Fully charged**: ready latch, green spark dots at the muzzle (owner: plus-shaped stars read as healing), a hum clip and sparks every
  0.5 s while held, as long as wanted.
- **Release charged**: one shot, 1 charge. **Release early, slot switch, Q, death, leave**: no shot, nothing spent, power-down sound (owner).
  `itemReleaseUse` fires the shot; a slot switch or Q fires only `itemStopUse`; both fire on a release in one tick, order undocumented:
  a stop closes the session one tick later unless the release fired first.
- **Empty gun**: refused up front (no slowdown, no zoom) with the click. Creative fires without spending.
- **Head under water**: refused with the fizz, Creative too; a charge in progress is cancelled like the fuel weapons (hotbar blink,
  weapons.md "Under water"). Shooting from above the water into it works. An underwater weapon comes later (owner).

## 3. The shot

- **Hitscan** from the eye along the view, `RANGE` 64. Solid blocks stop it (one block ray; grass, flowers, water, lava do not), exact
  distance via `ray_reach.js`. **Pierce**: one entity ray (`ignoreBlockCollision`, budget `reachBudget(64)`), hits closer than the wall
  count, at most `TARGET_CAP` 10.
- **Damage 30** `entityAttack` naming the shooter (kill credit, XP, Looting; owner): kills every vanilla mob up to 30 HP (ghast 10, piglin 16,
  blaze/skeleton/wither skeleton/zombie/phantom 20, vindicator 24, witch 26, breeze/guardian 30); enderman, hoglin, zoglin, piglin brute,
  iron golem, ravager need two. Armour reduces it natively. Players only while `pvp` is not false; the shooter is never hit.
- Breeze: hit normally, no deflection (owner). Fireballs (`minecraft:fireball`, `small_fireball`) on the line are destroyed with a puff, no
  cap count, the beam goes on (owner). End crystals: hurt like any entity, they explode [A]. Items, XP orbs, other projectiles ignored.
  No fire, no knockback beyond the hurt, no block changes.
- **Beam** `tel_overkill:rail_beam`: one green billboard from the muzzle to the end point, fading over 1.5 s, spawned at the midpoint
  (`variable.direction` unit, `variable.length`). **Sparkles** `tel_overkill:rail_sparks`: one emitter, about 1 particle per 2 blocks (cap 32),
  placed by parametric motion along the beam; a per-axis random offset scattered them over the bounding box (owner: "all over the place").
  **Impact** `tel_overkill:rail_impact`: green burst where the beam ends on a block and on each mob hit. The muzzle point is cosmetic; logic uses the
  eye. Cost per shot: 2 + <= 11 `spawnParticle`, 1 block ray, 1 entity ray, <= 10 damage calls, 1 sound.

## 4. Charging Station `tel_overkill:charging_station` (`station.js`, `station_rules.js`)

- **Shape**: a display stand like an item frame (owner): 12 px body against the clicked face, 1 px rim; the gun's real held texture
  (`railgun_charge_0`, 32x32, terrain atlas `tel_overkill:railgun_display`) lies flat and diagonal as an extruded sprite, one cube per run of texels
  (36 cubes). Every material instance is `alpha_test`. Each strip's up face takes mirrored texels (negative `uv_size`): plain UVs showed them
  reversed [in game]. Collision and selection: a full cube. Placed like a Piston: `facing_direction` from `placement_direction`, the display
  faces the placer; up/down, the gun follows the placer (`cardinal_direction`). Model and texture: `tools/make_railgun.py`.
- Support full on every face (a torch or button on the gun face overlaps the model: wiki limitation). Pistons cannot move it. Any player can
  take the gun out. Breaking it any way drops station and gun with charge and name.
- **Insert**: use the empty station holding a railgun. **Take out**: use with anything in hand (chiseled bookshelf rule): into the hand if
  empty, else inventory, else dropped. Sneak + use places a block against it. Kept: charge and custom name (enchantments too, if D4 comes).
- **Charging**: 1 shot per 240 ticks (`TICKS_PER_SHOT`; 4 min full), only while the chunk ticks (furnace rule, owner). The block's own
  `minecraft:tick` (custom component `tel_overkill:station_charger`) exists only in the "charging" permutations (gun in, not full), so an empty or full
  station costs nothing; a block with a custom component that subscribes to `onTick` must carry `minecraft:tick`. `tests/station_rules.mjs`
  checks the block JSON's `interval_range` against `TICKS_PER_SHOT`. Removing the gun loses the partial interval.
- **Display**: charge panel in 5 segments (`floor(charge / 4)`, all 5 only at 20), a status lamp (dark empty, pulsing green charging,
  bright green full; flipbook `tel_overkill:station_lamp`); light 3 charging, 7 full (Vibrant Visuals light: green static). A chime and a spark puff
  when it fills; a note block placed on top plays the iron xylophone (as on the Block of Iron; `block_materials.json`). Inventory icon: `minecraft:item_visual`,
  upright and empty.
- **State**: a block state holds at most 16 values, so the gun is `tel_overkill:gun` (bool), `tel_overkill:bar` 0..5 (`floor(shots / 4)`, what the model
  reads) and `tel_overkill:rest` 0..3 (`shots % 4`); unused combinations are never written. 48 x `facing_direction` x `cardinal_direction` =
  1,152 permutations (the world warning is at 65,536 for all add-on blocks). The custom name lives in a world dynamic property
  `tel_overkill:station_name:<dim>:<x>,<y>,<z>` (saved worlds; `tools/migrate_world.py`), written only for a named gun, deleted on take-out and break; a
  structure copy keeps the charge, not the name.
- **Lightning charging: dropped** (owner: "the most complex mechanic for the least significant stuff"): a rod cable filling stations. Do
  not propose again.

## 5. Recipes (owner), unlocked by an amethyst shard

Prices: [pricing.md](pricing.md).

| Item | Pattern | Key |
|---|---|---|
| Railgun | ` S ` / `BDL` / `GDL` | L lightning rod, S spyglass, D diamond, B redstone block, G gold ingot |
| Charging Station | `DLD` / `CAC` / `DBD` | D diamond, L lightning rod, C copper block, A amethyst block, B redstone block |

The gun's grid is its side view, muzzle right (owner): two parallel rails (a diamond, then a rod), the redstone charge and the gold
trigger at the rear, the spyglass as the scope on top in the middle. Amethyst appears only inside the spyglass (gun) and one block
(station): the owner found geodes hard to find.

## 6. Art and sound

- Our own design, not modelled on any game's railgun. Palette: gunmetal, copper (rails and coil bands), a touch of gold, two greens
  (dark "off", bright "on"). Owner picked variant D "scope" of four: two parallel copper-faced rails, a smooth housing under a slim scope with
  an amethyst lens, a coil band and muzzle shroud, a gold trigger. Glow (Vibrant Visuals MERS), dark to light green, never white: the charge
  bar (8 segments), the bore between the rails (faint, bright when charged), the muzzle. Held: 32x32 extruded sprite (`texture_meshes`),
  frames `railgun_charge_0..8`; icon 16x16. Generator `tools/make_railgun.py` (`--sheet` review).
- Sounds: [AUDIO.md](../AUDIO.md). Ids: `tel_overkill.railgun.charge_0..3` (the hum rising to twice the root), `ready` (rising three-note chord),
  `hum` (charged, 0.6 s clip), `shot` (snap, zap, boom, ringing coils), `cancel` (power-down), `tel_overkill.station.insert/remove` (vanilla item
  frame add/remove item), `tel_overkill.station.full`. Each has a `.self` twin except the station's block sounds. Pose numbers: [HELD_WEAPONS.md](../HELD_WEAPONS.md).

## 7. Numbers

| Quantity | Value | Reasoning |
|---|---|---|
| Charge | 40 ticks | twice the bow's full draw |
| Zoom | FOV 50 over 2 s | Lothlorien bow 60 over 0.6 s; a stronger scope |
| Range | 64 blocks | ghasts attack from far |
| Damage | 30 per target, <= 10 targets | the vanilla HP gap between 30 and 40 |
| Charge per gun | 20 shots | owner's starting point |
| Station | 12 s per shot | owner |

Performance (tablet): charging per user per tick a slot and item read, head block every 5 ticks, a sound or particle every 10 ticks; the
station costs nothing while empty or full and one engine-scheduled callback per 12 s while charging. Nothing grows with the world.
