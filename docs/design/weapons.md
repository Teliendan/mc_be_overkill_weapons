# Flamethrower, Chainsaw and Fuel Can: final design

Accepted by the owner on 2026-12-06 ("We are done with these two new weapons."). Tested game 1.26.65
(`reference/vanilla-pin.json`), Script API @minecraft/server 2.8.0, item format 1.26.50 (the grenade stays 1.21.120).
Evidence labels: **[V]** seen in game by the owner, **[D]** documented (d.ts, Microsoft Learn, vanilla files, Mojira,
minecraft.wiki), **[A]** assumed, not checked.

Commits (mod repo): M0 probe to M4 build `2a8e516` .. `b539132` (2026-12-03/04: fuel, items, recipes, Flamethrower combat,
Chainsaw cutting); icons `91b509f`; sounds `7610cbb`; `370e424` (held tilt to the view, running chain, in-ear `.self`
sounds, flame jet from the nozzle, melting); `476c2f5` (32x32 held Chainsaw, aimed-mob entity ray, flame rays see through
water); `0e3798f` (reach measured as a distance and vanilla reach per mode, real fire like flint and steel, pouring Fuel
Cans, under-water stop by hotbar blink, leaves/cobwebs/vines). The milestone history (refuel recipes, reload sweeps, the
Fuel Can latch, the vanilla burn table, the plant list, the obsidian kind) is in git; only the reasons it left are kept here.

Related notes: held models [HELD_WEAPONS.md](../HELD_WEAPONS.md), sounds [AUDIO.md](../AUDIO.md), art
[GRAPHICS_TASKS.md](../GRAPHICS_TASKS.md), open work [TODO.md](../TODO.md).

## 1. Fuel

### Items

| Item | Id | Components |
|---|---|---|
| Fuel Can | `okw:fuel_can` | stack 1, `durability` 1200 = its fuel, `use_modifiers` {3600 s, movement 0.5}, custom `okw:fuel_can` |
| Flamethrower | `okw:flamethrower` | stack 1, `durability` 1200 = its tank, `use_modifiers` {3600 s, movement 0.7}, `hand_equipped`, custom `okw:fuel_weapon` |
| Chainsaw | `okw:chainsaw` | as the Flamethrower, movement 0.6 |

- A durability bar is a tank: 1 point = 1 tick of use, fuel = `max - damage`, `damage == max` is empty and the item stays.
  One full can (1200) fills one full tank of either weapon; a tank is 60 s of use.
- `use_duration` 3600 s: the use never completes (vanilla bow and spear use 72000 ticks; the engine reports 3600 s as
  72000 [V, M0]). Pose, slowdown and the release event are native; slowdown has no effect icon.
- No `enchantable` (open owner decision, section 8), no `repairable` (an anvil cannot refuel), no `digger`, no `damage`,
  no `cooldown`. Both custom components zero `onBeforeDurabilityDamage`: a punch costs 2 durability natively [V, M0] and
  would break an empty weapon (an item breaks only when damage exceeds max).
- Recipes (owner D10, weapon grids accepted 2026-12-03), all unlocked by `minecraft:blaze_powder`: Fuel Can `CBC`/`CCC`
  (5 copper ingots in a U + 1 blaze powder); Flamethrower `IIF`/`CK ` (2 iron, flint and steel, copper ingot, Fuel Can);
  Chainsaw `  H`/`IH `/`KI ` (2 `minecraft:iron_chain`, 2 iron, Fuel Can). A crafted weapon is full.
- No refuel recipes (owner 2026-12-04): the recipe book shows one entry per result item, so a weapon + can recipe hid
  the weapon's own recipe.

### Session loop (`fuel_weapons.js` glue, `fuel_rules.js` pure rules)

- `itemStartUse` on a weapon opens a session `{ player, slot, mode, damage, ... }`; one shared `runInterval(1)` runs only
  while a session exists. Modes: `fire` (in use, drains), `reload`, `pour`, `dry`, `idle` (tank ran out, or a pour ended:
  nothing until release).
- Per tick: slot index and held type unchanged (else close), drain 1 (never in Creative, which also fires on an empty
  tank), the effect pulse when due. The tank is written to the remembered slot every 20 ticks and at the end: a write
  does not interrupt the use [V, M0].
- Close on `itemStopUse`, `itemReleaseUse`, slot change, Q, death, dimension change, leave; the last write is what a
  dropped item carries (at most 1 s of fuel too much, accepted).
- Empty tank without a can: `beforeEvents.itemUse` cancels the use (no slowdown) with a `random.click` rate-limited to one
  per 10 ticks. Running dry mid-hold: final write, `random.fizz`, mode `idle`.
- Effect hook: `EFFECTS = { weaponId: module }`, a module is `{ period, init?, onStart?, onPulse, onEnd? }`; `onPulse` runs
  every `period` ticks while in `fire`, staggered per player (`session.phase`); `session.fx` is the module's scratch; a
  module that throws is logged and the loop goes on.

### Pouring (owner 2026-12-05)

- Rate `POUR_PER_TICK` 30: a full tank in 2 s, a partial fill proportionally shorter. Both bars (weapon and can) are
  written together every `POUR_WRITE_EVERY` 5 ticks and when the pour ends; the glue reads both slots before writing
  either, so a Q-dropped weapon or can carries only the last consistent transfer.
- **Fuel Can pour**: hold use with a can; target = the emptiest hotbar weapon at the start (lowest fuel fraction, tie
  lowest slot), locked for the pour. Ends when the weapon is full (`fire.ignite` + smoke puff), the can is dry (the can
  is removed with `random.break`, vanilla's worn-out tool sound), or on release. Nothing needs fuel: refused with the
  click. The can is not a weapon: it pours under water. Creative pours without draining the can.
- **Reload** (the main route): hold an empty weapon with cans anywhere in the inventory; pours from the emptiest can
  first (`pickSourceCan`) and on to the next when one runs dry; no can left ends it where it is. A weapon with some fuel
  fires instead (a reload starts only on an empty tank).
- Why the can's use never completes: a completed native use is re-fired by the engine while the button stays held, so
  a 2 s `use_duration` needed a repeat latch with a guessed gap and could not span several cans. Now the session idles
  after the pour until the engine's release event: one press is one pour, no timing guess. Cost: holding on after a
  pour keeps the slowdown until release.
- Why no cooldown sweeps: `minecraft:cooldown` categories are per item type, so every Flamethrower in the hotbar swept.
- Feedback sounds: pour start `okw.fuel.pour` (vanilla lava-bucket files at volume 2.0, docs/AUDIO.md).

## 2. Flamethrower (`flame_weapon.js` glue, `flame_rules.js` pure rules)

### Pulse and damage

- A pulse every 5 ticks per user. Aim origin = the head (`getHeadLocation()` is the camera, also while sneaking [V]);
  flame origin = head + 0.4 x view.
- **Mobs** on every second pulse (10 ticks = the vanilla hurt-immunity window; the first pulse hurts at once):
  `getEntities` centred at origin + 2.0 x view, lowered 0.8, radius 3.4, `closest: 8`, `excludeTypes` items, XP orbs and
  firework rockets, `excludeFamilies` `projectile` (our grenade, vanilla and other add-ons' projectiles; owner D2, 2026-12-10). A mob counts when its feet (+0.2), middle or head is within 25 degrees and 4 blocks of
  the origin (closer than 0.8 the angle is ignored), with one solid-only block ray of line of sight. The query is lowered
  because the engine measures to an entity's feet: a standing mob's feet are 1.6 below the eye.
- Damage `applyDamage(7, { cause: fire, damagingEntity: user })` then `setOnFire(4, true)` (owner D9): about 15 DPS per
  target with burning. The user is the attacker, so kill credit, XP and other add-ons see the user. Players only while
  the `pvp` gamerule is not false (D7); the user is skipped.
- **Block rays** (ignition and melting): a centre ray plus two at 8 degrees that rotate 60 degrees per pulse, reach 4,
  passable blocks included, liquids skipped (see-through: water left by a melt stopped the next ray; owner-confirmed
  2026-12-04). A ray that hits `fire`/`soul_fire` is cast once more with solid blocks only, so a burning cell does not
  shield what is behind it.
- **Visible jet** `okw:flame_jet` (particle, once per pulse): from a cosmetic nozzle point (0.35 right, 0.3 down, 0.5
  forward of the eye) aimed at the centre ray's end; its flight is shortened by `JET_TIP` 0.5 so the tip lands where the
  effect stops. Logic runs first; particles and sounds are in a `try`.

### Ignition: real fire like flint and steel (owner 2026-12-06, D2 reversed)

Fiction: a stream of burning fuel splashes and keeps burning where it lands.

- Each distinct block a ray hits rolls `IGNITE_CHANCE` 0.15 per pulse (owner lowered it from 0.25 after the game test);
  one block in the sights lights after 1.7 s on average, a tap lights a block about 1 time in 7. Not scaled by difficulty.
- Kinds by type id, string checks only: `tnt`, `campfire` (both), `candle` (candles, candle cakes), and `surface`
  (everything else, vanilla or add-on, plants included). Extras need no roll: an unlit campfire or candle is lit and TNT
  primed on the first pulse (D8).
- A surface hit puts `minecraft:fire` into the cell on the hit face (the cell the ray came through); the hit block is
  never replaced. Soul fire on the Up face of soul sand and soul soil, by id (vanilla's `soul_fire_base_blocks` is only an
  item tag). At most one placement per pulse.
- Gates: the world setting `okw:flamethrower_fire` (toggle, default on; read every pulse), not Adventure or Spectator,
  `doFireTick` not false (D1); the face cell must be air, not liquid, not waterlogged, no rain falling on it (sky
  access), and not beside the user (`tooCloseToBody`: cell centre closer than 1.5 to the feet-to-head segment); a
  waterlogged hit block takes nothing.
- Why real fire instead of a burn table: the engine then decides what burns, spreads and dies by its own rules and each
  block's `minecraft:flammable`, so every add-on's blocks behave right without a list, and 2.8.0 to 2.12 beta cannot read
  flammability anyway. Seen in game 2026-12-06 [V]: a side fire on a stone wall vanishes at once, fire on a stone floor
  burns out, Lothlorien flowers and elven rope catch from the fire in front of them, soul sand gives soul fire,
  netherrack keeps burning, and fire placed by script in an obsidian frame lights a Nether portal natively [V 2026-12-05]
  (no frame search, no special obsidian rule).
- Rain: 2.8.0 has no weather read (`Dimension.getWeather` is in the 2.12 beta). The script tracks `weatherChange` per
  dimension and reads sky access with `getTopmostBlock` only while it rains.

### Melting, creepers, wet sponges

- Melting (owner D1b, 2026-12-04): the block the centre ray hits melts after 5 ticks in the sights (the second pulse;
  one block, three numbers, restart on a new cell): `ice`, `frosted_ice` -> water (air in the Nether); `snow_layer`,
  `snow`, `powder_snow` -> air; packed and blue ice never (nor Brittle Ice, Snow Bricks, Packed Ice Bricks, Ice Crystal: vanilla says they do not melt).
  Icicles (26.70, owner D1 2026-12-10): the hit segment breaks (`setblock ... air destroy`, drops an item; the segments below a
  hanging one fall natively) unless it is the base, i.e. the neighbour toward its attachment (above when `hanging`, below
  otherwise) is not an icicle; a lone icicle never breaks, as in vanilla. 1 state read + 1 neighbour read per melt aim. `random.fizz` per block. Gated by the setting and game mode,
  not by `doFireTick` (owner: the setting is the "flamethrower changes blocks" switch). A wet sponge dries into a sponge
  on the same timer with a `minecraft:water_evaporation_bucket_emitter` puff.
- Creepers (owner 2026-12-05: "prime him, not explode instantly"): a mob of family `creeper` hurt by the flame gets
  `triggerEvent("minecraft:start_exploding_forced")`, vanilla's flint-and-steel event (1.5 s fuse), once per fuse (a Map
  of creepers primed in the last 2 s). Not gated by the setting, `doFireTick` or Adventure, like vanilla flint and steel;
  the blast's block damage follows mobGriefing natively. Another add-on's creeper without the event is only hurt (the
  call is in try/catch). The flame kills a creeper in about 1 s, before the fuse ends; a short burst lets it explode.

### Projectiles (owner 2026-12-13)

- Burnt in the jet: `snowball`, `ice_ball`, `llama_spit` (steam: `water_evaporation_bucket_emitter` + one `random.fizz`
  a tick) and `arrow` plus any projectile of family `arrow` (`basic_smoke_particle`), removed with `remove()`. Arrows stuck
  in a block burn too (owner, option A: vanilla fire leaves arrows alone, lava destroys them via arrow.json
  `hurt_on_condition in_lava`; burning a flying arrow but not the same arrow in the ground would look like a bug). Our
  grenade goes off where it is (`main.js` registers `burnHandlers`: stopped at once, then the landing's blast, the
  thrower credited, a dispensed grenade names itself). Left alone (owner): eggs, fishing hooks, potions, XP bottles,
  pearls, tridents, wind charges, shulker bullets, fireballs, skulls; vanilla ones of these are `excludeTypes` in the query
  so they never fill its cap. Not gated by the setting or the game mode (no block changes).
- Every tick in fire mode, not on pulses (a snowball flies 1.5 blocks a tick, a player's crossbow arrow 3.15: it crosses
  the 4-block flame between two pulses): the effect hook's optional `onTick` (`fuel_weapons.js`). One query: family
  `projectile`, centre origin + 2 x view, radius 2.7 + 3.5 (farthest cone point + fastest flight), `closest` 8. Each
  projectile's stretch `location` -> `location + velocity` is sampled every 0.25 blocks (<= 16 points) against the mob
  cone, so one that would cross it before the next tick burns now. Then one solid-only line-of-sight ray: hidden only
  when the hit is more than 0.6 before the projectile (an arrow stuck in a face is on that face; behind a full block a
  projectile is > 1 past the hit face). An unknown id costs one `matches` (`arrow` family) only when it is in the cone.

## 3. Chainsaw (`saw_weapon.js` glue, `saw_rules.js` pure rules)

- A pulse every 2 ticks per user. **Cuttable** = not Adventure, not air or liquid, and a runtime tag in `CUT_TAGS`:
  `minecraft:is_axe_item_destructible` (wood, chests, vines, glow lichen: "like an axe, chests too", D6),
  `minecraft:leaves`, `minecraft:is_sword_item_destructible` (cobwebs), or an id in `EXTRA_CUT_IDS` (weeping, twisting and
  cave vines: no tag carries them, block-tag audit 2026-12-06; the one exception the owner accepted). Owner rule
  2026-12-05: tags, not item lists, so other add-ons' blocks follow. Leaf litter, grass, ferns and flowers are not cut.
- **Cut**: 6 ticks of steady aim at one block (counted from the pulse that first sees it; another cell or none resets),
  then `dimension.runCommand("setblock x y z air destroy")`: native drops as if broken by a hand, particles, sound and
  custom `onBreak`. One time for every block (no hardness API in 2.8.0). Sawdust particle `okw:sawdust` along the cut
  face's normal.
- **Cut ray**: passable blocks included (vines, cobwebs, lichen are passable), liquids skipped; when the first hit is not
  cuttable (tall grass, a flower, a torch, fire, stone) one solid-only ray finds the block behind it. At most 2 rays.
- **Mobs** every 10 ticks (first pulse at once), 8 damage `entityAttack` naming the user (D9), at most 4 per mob pulse,
  a mob found twice hurt once:
  1. aimed: `dimension.getEntitiesFromRay` along the view up to the entity reach, cast with `ignoreBlockCollision: true`
     because passable blocks such as tall grass stop entity rays (Mojira MCPE-191405, owner-confirmed 2026-12-05); the
     first eligible hit gets one solid-only block ray up to its distance, which decides the wall for the whole line;
  2. cone over the whole sword reach (owner 2026-12-06, 0.10.1: a line or group of mobs within reach is hit together, not
     only the first in the crosshair): 30 degrees, `coneRange(reach)` = the entity reach + 0.3 (body centre vs hitbox),
     one query sphere halfway along it (`coneQuery`, lowered 0.8, radius 0.65 x range + 1.2, `closest: 8`), line of sight
     as the Flamethrower, at most 4 hurt. Until 0.10.0 it was a 2.2-block melee helper for a mob below the aim line.
- **Reach = vanilla per game mode and input** (owner 2026-12-05: blocks like an axe, mobs like a sword), `reachFor(gameMode,
  player.inputInfo.lastInputModeUsed)`, from minecraft.wiki "Interaction range", Bedrock table [D, not measured]:

  | Input | Blocks (Survival, Adventure) | Blocks (Creative) | Mobs (Survival, Adventure) | Mobs (Creative) |
  |---|---|---|---|---|
  | Keyboard and mouse, gamepad, VR | 5.2 | 5.2 | 2.9 | 5.6 |
  | Touch | 6.2 | 11.5 | 2.9 | 7 |

  The single 5.2 for both (`476c2f5`) hit mobs past a Survival sword (owner).
- Left click is a plain fist. No item tag `minecraft:is_axe` (native stripping would collide with hold-use).
- Prior art (survey 2026-12-05): none of six add-ons read (TrueZombieApocalypse, LC Studios Slasher and SCP Dystopia,
  mthines power-tools, Guns-Library, UtilityCraft drill) cuts blocks while use is held or corrects the ray budget.

## 4. Shared rules

### Block rays and reach: a distance, not a step budget

- Owner experiment 2026-12-05 [V]: from the corner of a flat log wall the Chainsaw cleared a taxicab diamond, a vanilla
  axe a near-square. Block-ray `maxDistance` is a voxel-step budget (Manhattan; Mojira MCPE-237014, confirmed by Mojang;
  MCPE-183984: floored to an integer), so a diagonal ray stops short.
- `ray_reach.js` `blockInReach(dimension, origin, dir, reach, options)`: cast with the budget `ceil(reach x sqrt 3) + 1`,
  compute the exact distance to the hit face's plane (`hitDistance`, from `hit.face` and the block, not `faceLocation`,
  which is unreliable: MCPE-223452 measures it from the far side at negative coordinates, MCPE-227192 offsets side faces),
  and keep the hit only within `reach`. Every block ray that means a distance uses it: Chainsaw cut and line of sight,
  Flamethrower rays, jet and line of sight, grenade blast exposure (`blockBefore`). Only the sawdust spray reads
  `faceLocation`. The aimed entity ray gets the same budget and is cut at `EntityRaycastHit.distance`.
- Sneaking: the camera lowers with the head, so the head location is the aim origin as is [V 2026-12-05]; a lift to the
  standing eye put the flame above the weapon.

### Under water (owner 2026-12-05: "going under water should stop the use")

- Head under water = the block at `getHeadLocation()` is water, flowing water or waterlogged. A use is refused there up
  front (Creative too) with the in-ear fizz `okw.weapon.water_fizz.self`, rate-limited like the click.
- During a use the loop checks every 5 ticks: the session closes without the effect's stop sound (the fizz is the only
  sound), pending fuel is written, and the item use is ended by a **hotbar blink**: `selectedSlotIndex` to an empty slot
  (else another fuel weapon, else the neighbour) and, `BLINK_TICKS` 1 later, back to the weapon if the player is still on
  the blink slot. Why: no script call ends an item use (`container.setItem` and `startItemCooldown` do not [V]); a script
  write of the selected slot does, like a player's switch [V 2026-12-05, with 2 ticks and with 1]. The flicker is a wiki
  limitation (`dive_flicker`).
- Up to 4 ticks of flame can run before the check. The Fuel Can is not blocked.

### Sounds (details and provenance: docs/AUDIO.md)

- 2.8.0 cannot loop or stop a sound: start once, a 0.6 s run segment every 0.5 s (the Chainsaw plays `cut` instead of
  `run` while a cuttable block is in its sights), stop on release.
- A sound played at a fixed point stays there [V]: the user hears an `is3D: false` twin `<id>.self`, other players
  within 24 blocks the 3D id at the user's head (`weapon_sounds.js` `playDef`).

## 5. Numbers

| Quantity | Value | Reasoning |
|---|---|---|
| Tank / can | 1200 = 60 s (owner 2026-12-05) | ~120 flame damage pulses; ~150 Chainsaw cuts |
| Drain | 1 per tick held; none in Creative | vanilla tools lose no durability in Creative |
| Pour | 30 per tick: full tank 2 s | crossbow load 1.25 s; a deliberate pause |
| Flamethrower damage | 7 fire per 0.5 s + 4 s burning, up to 8 targets, 4 blocks (D9) | Fire Aspect II sword 7 + 8 s burn per click (wiki values recalled) |
| Chainsaw damage | 8 per 0.5 s, up to 4 targets (D9) | a netherite axe hit (Bedrock axes 4-8) at the hurt-immunity rate, hands-free |
| Cut time | 6 ticks per block | log: diamond axe 0.4 s, netherite 0.35 s |
| Ignition | 15 % per hit block per pulse | flint and steel: instant, any surface |
| Melting | 5 ticks in the sights | the Chainsaw's cut time on the 5-tick pulse grid |
| Slowdown | 0.7 Flamethrower, 0.6 Chainsaw, 0.5 Fuel Can (D11) | eating 0.35 |

## 6. Performance budget (target: the tablet)

Nothing grows with the world: one session per user, per pulse a fixed number of rays and one capped query; no per-block
state, no saved data. By `bedrock-scripting` performance.md a per-player interval needs no job; counting-mock budget
tests pin the caps (`flame_budget.mjs`, `saw_budget.mjs`).

| Per active user | Calls |
|---|---|
| Every tick | slot index + item type; tank write every 20 ticks; head-block read every 5 ticks |
| Flamethrower pulse (5 t) | <= 3 block rays + <= 3 behind fire + 1 jet ray; <= 4 cell reads (+ `getTopmostBlock` in rain); <= 1 placement; <= 1 melt; 1 particle; <= 1 sound |
| Flamethrower damage pulse (10 t) | + 1 query (`closest` 8) + <= 8 line-of-sight rays + <= 8 `matches` + <= 8 damage/burn + <= 8 creeper primings |
| Flamethrower, every tick firing | 1 projectile query (`closest` 8); per projectile in the cone 1 sight ray, <= 1 `matches`, 1 remove + 1 particle (or the grenade's blast); <= 1 fizz |
| Chainsaw pulse (2 t) | <= 2 block rays, <= 1 `setblock` command, <= 1 particle, <= 1 sound |
| Chainsaw mob pulse (10 t) | + 1 entity ray + 1 wall ray + 1 query (`closest` 4) + <= 4 rays + <= 4 damage |
| Pouring | 2 `getItem` + 2 `setItem` every 5 ticks; one 36-slot scan at a reload start and per dry can |

## 7. Owner decisions

- D1 2026-12-03: `doFireTick` false -> no fire placed (mobs still burn).
- D1b 2026-12-04: the Flamethrower melts ice and snow; gated by the setting and game mode, not `doFireTick`.
- D1d 2026-12-10 (26.70): icicle segments other than the base break under the flame; D2b: projectiles are excluded by family.
- D1e 2026-12-13: the jet burns snowballs, ice balls, llama spit and arrows (stuck ones too) and sets off grenades; eggs
  and fishing hooks dropped from the proposal; other projectiles unaffected.
- D1c 2026-12-05: creepers primed like flint and steel, ungated; wet sponges dry. Cobweb burning, food cooking declined.
- D2 2026-12-06 (reversed): real fire on any surface like flint and steel, no flammability table, no plant list; 0.15.
- D3 2026-12-04/05: no refuel recipes; reload by holding an empty weapon; gradual pouring, cans do not stack, a dry can
  breaks, no cooldown sweeps. Grindstone or grid merge of two damaged weapons: accepted known limit (costs a weapon).
- D4 2026-12-03: enchantments deferred ("I'll think about it"); open, section 8.
- D5 2026-12-04: sounds picked on an audition page with a game simulation (docs/AUDIO.md).
- D6 2026-12-03: the Chainsaw cuts like an axe, chests too; 2026-12-05 also leaves, cobwebs, vines; tags over lists;
  2026-12-06 the three hanging vines by id.
- D7 2026-12-03: players are hit, not while `pvp` is off.
- D8 2026-12-03: flint-and-steel extras (campfire, candle, TNT); instant since 2026-12-04.
- D9 2026-12-03: damage 7 fire + burning (Flamethrower), 8 (Chainsaw) per 0.5 s.
- D10 2026-12-03: Fuel Can recipe 5 copper + 1 blaze powder; weapon recipes accepted; 60 s tanks 2026-12-05.
- D11 2026-12-03: slowdown 0.7 / 0.6.
- D12 2026-12-03: names Fuel Can, Flamethrower, Chainsaw.
- Reach 2026-12-05: Chainsaw vanilla per mode and input; Flamethrower 4 blocks (owner, first test).
- Under water 2026-12-05: both weapons stop; the hotbar blink is accepted with its flicker.
- Arm pose 2026-12-03: the normal held-item arm, the attachable tilts to the view (HELD_WEAPONS.md).
- Recipe fuel 2026-12-05: a weapon recipe takes a nearly empty can for a full weapon; kept as a known limitation.
- Touch 2026-12-03: must behave like PC; built with the bow's settings; no touch device to check yet.

## 8. Open: enchantments (D4)

Owner wants Looting, Sharpness, Fire Aspect; not Unbreaking, Knockback, Mending. Only slot `sword` offers all three.
Proposal: `minecraft:enchantable` slot `sword` on both; script damage gets no native enchantment effects, so read
`ItemEnchantableComponent` at session start and apply Sharpness/Smite/Bane per hit, Fire Aspect as longer burning or
burning from the Chainsaw, Looting natively if a kill by `applyDamage` naming the player counts it [A]; move unwanted
enchantments onto books given back on `playerInventoryItemChange` [A]. Mending must not refuel from XP. Until decided:
no `enchantable`.

## 9. Known limitations

- Wiki records: under water the hotbar selection flickers (`dive_flicker`, both weapons); a weapon recipe ignores the
  can's fuel (`okw:fuel_can/recipe_ignores_fuel`).
- Two damaged weapons merge in the grindstone or crafting grid (refuel without a can; costs a weapon) [V M0]. Two partial
  Fuel Cans combine the same way with the vanilla 5 % repair bonus [V, owner 2026-12-06]; the bonus is kept (owner).
- The chain spins and the weapon tilts whenever use is held, also on an empty tank (the client cannot know).
- One cut time for every block (no hardness API); a script break fires no `playerBreakBlock`, so other packs' break hooks
  (Lothlorien gate refresh, support, grass overlay) do not see it; custom `onBreak` does.
- Rain already falling when the world loads counts as clear until the next weather change.
- A creeper already swelling on its own may get its fuse restarted once by the forced event [A].
- Hit counting of armour stands, boats and minecarts as for the grenade (not excluded).
- Projectiles: thin blocks (panes, fences, slabs) do not hide a projectile from the flame (0.6 sight margin); more than 8
  other add-ons' non-burning projectiles packed nearer the jet's middle fill the query's cap. A grenade set off in the jet
  hurts its user like any blast within 6 blocks (owner accepted).
- Touch: long-press use vs mining is unverified; no tablet available.

## 10. Remaining in-game checks (not blocking; the owner accepted the feature)

- Tablet: DIAG performance with two users (TODO M5); touch use vs mining.
- Multiplayer: a second player hears the 3D weapon sounds at the user's head and not the `.self` twins (TODO).
- Projectiles (2026-12-13, mock-tested only): a Skeleton's and a fully drawn bow's arrows burn before they hit; a stuck
  arrow burns (the 0.6 sight margin vs. its real position in the face); a grenade goes off in the air; Frostbite ice balls.
- Not yet seen: fire-immune mobs and Fire Resistance ignore the flame (native [A]); leaves, cobwebs and vines drop what
  a bare hand gets via `setblock ... destroy` [D, medium]; the pour sound's volume 2.0 on an is3D:false sound is louder
  [U]; the wet-sponge steam puff's look.

## 11. Tests

Suites (`.\mods suites overkill_weapons`): `fuel` (session, pouring, reload, under water), `flame` (cone, damage,
melting, creepers, projectiles, jet, budget), `ignite` (chance, kinds, soul fire, gates, portal frame), `saw` (cuttable tags, cut timer,
reach table, aimed entity ray through grass, budget, reach shape); `impact`, `blast`, `budget`, `blocks` are the grenade's. `tests/reach_shape.mjs` sweeps a
log-wall corner: the old `maxDistance` call gives the taxicab diamond, `blockInReach` the Euclidean shape. Each rule was
broken once on purpose during the build and caught by a test (mutation checks, scratch scripts deleted on acceptance).
