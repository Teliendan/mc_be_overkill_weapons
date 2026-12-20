# Fuel weapons: Fuel Can, Chainsaw, shared rules

The Flamethrower: [flamethrower.md](flamethrower.md).

Accepted by the owner. Game and API: `reference/vanilla-pin.json`, manifest (`@minecraft/server` 2.12.0, items 1.26.70). Labels:
**[in game]** seen by the owner, **[D]** documented, **[A]** assumed. Held models [HELD_WEAPONS.md](../HELD_WEAPONS.md), sounds
[AUDIO.md](../AUDIO.md), open work [TODO.md](../TODO.md).

## 1. Fuel (both weapons)

| Item | Id | Components |
|---|---|---|
| Fuel Can | `tel_overkill:fuel_can` | stack 1, `durability` 1200 = fuel, `use_modifiers` {3600 s, movement 0.5}, custom `tel_overkill:fuel_can` |
| Flamethrower | `tel_overkill:flamethrower` | same, tank 1200, movement 0.7, `hand_equipped`, custom `tel_overkill:fuel_weapon` |
| Chainsaw | `tel_overkill:chainsaw` | as the Flamethrower, movement 0.6 |

- A durability bar is a tank: 1 point = 1 tick of use, `damage == max` is empty and the item stays. One can fills one tank (60 s).
- `use_duration` 3600 s so the use never completes (the engine reports it as 72000, like bow and spear) [in game]. Pose, slowdown and the
  release event are native. No `enchantable` (open, section 5), no `repairable`, no `digger`, no `cooldown` (categories are per item type:
  every Flamethrower in the hotbar swept). Both custom components zero `onBeforeDurabilityDamage`: a punch costs 2 durability [in game]
  and would break an empty weapon.
- Recipes (owner): in the recipe JSON, all unlocked by `minecraft:blaze_powder`; a crafted weapon is full. Prices: [pricing.md](pricing.md). No refuel recipes: the recipe book shows one entry per result item, so a weapon + can recipe hid the weapon's own.
- Session loop (`fuel_weapons.js` glue, `fuel_rules.js` rules): `itemStartUse` opens a session `{player, slot, mode, damage, ...}`; one
  `runInterval(1)` runs only while one exists. Modes `fire`, `reload`, `pour`, `dry`, `idle` (ran out, or a pour ended: nothing until
  release). Per tick: slot and held type unchanged (else close), drain 1 (never in Creative, which also fires on an empty tank), the
  effect pulse. The tank is written every 20 ticks and at the end (a write does not interrupt the use [in game]); a closed session's last
  write is what a dropped item carries (up to 1 s of fuel too much, accepted). Close on stop/release, slot change, Q, death, dimension
  change, leave.
- Empty tank without a can: `beforeEvents.itemUse` cancels the use with `random.click` (one per 10 ticks). Running dry: `random.fizz`, `idle`.
- Effect hook: `EFFECTS = { weaponId: module }`, `{ period, init?, onStart?, onPulse, onTick?, onEnd? }`; a module that throws is logged.
- **Pouring** (owner): `POUR_PER_TICK` 30, both bars written together every 5 ticks (both slots read first, so a Q-dropped item carries the last consistent transfer). *Can pour*: hold the can; target = the emptiest hotbar weapon, locked; ends when full (`fire.ignite` + smoke), when the can is dry (removed with `random.break`) or on release; also under water. *Reload* (main route): hold an empty weapon with cans in the inventory, emptiest can first. Why the use never completes: a completed native use is re-fired while held and needed a guessed latch gap; now the session idles after a pour until release (slowdown stays while holding on). Sound: [AUDIO.md](../AUDIO.md).

## 2. Chainsaw (`saw_weapon.js`, `saw_rules.js`)

- Pulse every 2 ticks. **Cuttable** = not Adventure, not air/liquid, and a runtime tag in `CUT_TAGS` (`minecraft:is_axe_item_destructible`:
  wood, chests, vines, glow lichen; `minecraft:leaves`; `minecraft:is_sword_item_destructible`: cobwebs) or an id in `EXTRA_CUT_IDS`
  (weeping, twisting, cave vines: no tag carries them). Owner: tags, not lists, so other add-ons' blocks follow. Grass, ferns, flowers,
  leaf litter are not cut.
- **Cut**: `CUT_TICKS` 6 of steady aim at one block (another cell or none resets), then `setblock x y z air destroy`: native drops, particles,
  sound, custom `onBreak`. One time for every block (no hardness API). Sawdust `tel_overkill:sawdust` along the face normal. Cut ray: passable
  blocks included, liquids skipped; when the first hit is not cuttable one solid-only ray finds the block behind it.
- **Mobs** every 10 ticks, 8 damage `entityAttack` naming the user, at most 4 hurt, a mob found twice hurt once: (1) *aimed*:
  `getEntitiesFromRay` along the view up to the entity reach with `ignoreBlockCollision` (passable blocks such as tall grass stop entity
  rays, MCPE-191405), the first hit gets one solid-only block ray that decides the wall for the whole line; (2) *cone* over the whole sword
  reach (owner: a line of mobs is hit together): 30 degrees, `coneRange(reach)` = reach + 0.3, one sphere query halfway along it
  (lowered 0.8, radius 0.65 x range + 1.2, `QUERY_SCAN` 8 `closest`), sight as the Flamethrower.
- **Reach = vanilla per game mode and input** (owner: blocks like an axe, mobs like a sword), `reachFor(gameMode, inputMode)`; Bedrock
  table from minecraft.wiki "Interaction range" [D]:

  | Input | Blocks (Surv., Adv.) | Blocks (Creative) | Mobs (Surv., Adv.) | Mobs (Creative) |
  |---|---|---|---|---|
  | Keyboard and mouse, gamepad, VR | 5.2 | 5.2 | 2.9 | 5.6 |
  | Touch | 6.2 | 11.5 | 2.9 | 7 |

  One 5.2 for both hit mobs past a Survival sword (owner). Left click is a plain fist; no item tag `minecraft:is_axe` (native stripping
  would collide with hold-use).
- **Recipe** `II ` / `KHH` / ` DD` (I iron ingot, K fuel can, H iron chain, D diamond): side view, bar right ([pricing.md](pricing.md)
  section 4). The top handle over the can (the motor) reaching the bar, the chain on top of the bar, diamond teeth along its cutting
  edge below; nothing under the motor (a rear grip there read as a foot, owner).

## 3. Shared rules

- **Block rays and reach: a distance, not a step budget** [in game: from a flat log wall's corner the Chainsaw cleared a taxicab diamond,
  an axe a near-square]. Block-ray `maxDistance` is a voxel-step budget (MCPE-237014, floored: MCPE-183984), so a diagonal stops short.
  `ray_reach.js` `blockInReach(dimension, origin, dir, reach, options)` casts with `ceil(reach x sqrt 3) + 1`, computes the exact distance to
  the hit face's plane (`hitDistance` from `hit.face`, not `faceLocation`: wrong from the far side at negative coordinates, MCPE-223452, and
  offset on side faces, MCPE-227192), and keeps hits within `reach`. Every distance ray uses it (saw, flame, jet, sight, grenade
  `blockBefore`); only the sawdust reads `faceLocation`. The aimed entity ray gets the same budget and is cut at `EntityRaycastHit.distance`.
  Sneaking: the head location is the aim origin as is; a lift to the standing eye put the flame above the weapon.
- **Under water** (owner): head under water = the block at `getHeadLocation()` is water or waterlogged. A use is refused (Creative too) with
  the in-ear `tel_overkill.weapon.water_fizz.self`. During a use the loop checks every 5 ticks, closes the session without the stop sound and ends
  the use by a **hotbar blink**: `selectedSlotIndex` to an empty slot (else another fuel weapon, else the neighbour) and `BLINK_TICKS` 1 later
  back. No script call ends an item use (`setItem`, `startItemCooldown` do not); a write of the selected slot does [in game]. The flicker is
  a wiki limitation (`dive_flicker`). Up to 4 ticks of flame run first. The Fuel Can is not blocked.
- **Sounds** ([AUDIO.md](../AUDIO.md)): the API cannot loop or stop a sound: start once, a 0.6 s run segment every 0.5 s (the Chainsaw plays
  `cut` instead of `run` with a cuttable block in sight), stop on release. A sound at a fixed point stays there [in game]: the user hears an
  `is3D: false` twin `<id>.self`, others within 24 blocks the 3D id at the user's head (`weapon_sounds.js` `playDef`).

## 4. Numbers and budget

| Quantity | Value | Reasoning |
|---|---|---|
| Tank / can | 1200 = 60 s (owner) | ~120 flame damage pulses; ~150 cuts |
| Drain | 1 per tick; none in Creative | vanilla tools lose no durability in Creative |
| Pour | 30 per tick: full tank 2 s | crossbow load 1.25 s |
| Flamethrower | 7 fire per 0.5 s + 4 s burning, <= 8 targets, 4 blocks (owner) | Fire Aspect II sword: 7 + 8 s per click |
| Chainsaw | 8 per 0.5 s, <= 4 targets (owner) | a netherite axe hit at the hurt-immunity rate, hands-free |
| Cut time | 6 ticks per block | log: diamond axe 0.4 s, netherite 0.35 s |
| Ignition | 15 % per hit block per pulse | flint and steel: instant |
| Slowdown | 0.7 / 0.6 / 0.5 (can) | eating 0.35 |

Target: the tablet. One session per user, a fixed number of rays and one capped query per pulse, no per-block state, no saved data; counting-mock tests pin the caps (`flame_budget.mjs`, `saw_budget.mjs`): Flamethrower pulse <= 3 rays + 3 behind fire + 1 jet, damage pulse + 1 query + <= 8 sight rays, projectile query every tick; Chainsaw pulse <= 2 rays, mob pulse + 1 query + <= 8 sight rays + 1 entity ray + <= 1 wall ray.

## 5. Open: enchantments (D4)

Owner wants Looting, Sharpness, Fire Aspect, not Unbreaking, Knockback, Mending; deferred ("they look already quite powerful"). Only slot
`sword` offers all three. Proposal [A]: `minecraft:enchantable` slot `sword`; script damage gets no native effects, so read
`ItemEnchantableComponent` at session start and apply Sharpness/Smite/Bane per hit, Fire Aspect as longer burning, Looting natively if a kill
by `applyDamage` naming the player counts it; unwanted enchantments moved onto books on `playerInventoryItemChange`. Mending must not
refuel from XP. Until decided: no `enchantable`.

## 6. Other owner decisions

- `doFireTick` false: no fire placed, mobs still burn. Cobweb burning and food cooking declined.
- Arm pose: the normal held-item arm, the attachable tilts to the view ([HELD_WEAPONS.md](../HELD_WEAPONS.md)). Touch must behave like PC
  (built with the bow's settings; no touch device to check).
- A weapon recipe takes a nearly empty can for a full weapon (known limit). Names: Fuel Can, Flamethrower, Chainsaw.

## 7. Known limitations

- Wiki records: `dive_flicker` (both weapons), `tel_overkill:fuel_can/recipe_ignores_fuel`.
- Two damaged weapons merge in the grindstone or grid (refuel without a can; costs a weapon) [in game]; two partial Fuel Cans combine the
  same way with the vanilla 5 % bonus (owner kept it).
- The chain spins and the weapon tilts whenever use is held, also on an empty tank (the client cannot know).
- One cut time for every block; a script break fires no `playerBreakBlock`, so other packs' break hooks do not see it (custom `onBreak` does).
- A creeper already swelling may get its fuse restarted once [A]. Armour stands, boats, minecarts are hit like mobs.
- Projectiles: thin blocks (panes, fences, slabs) do not hide a projectile from the flame; more than 8 foreign non-burning projectiles
  near the jet's middle fill the query cap. A grenade set off in the jet hurts its user like any blast within 6 blocks (owner accepted).

## 8. Tests

`.\mods suites overkill_weapons`: `fuel`, `flame`, `ignite`, `saw` (fuel weapons), `impact`, `blast`, `budget`, `blocks` (grenade). `tests/reach_shape.mjs`: old `maxDistance` gives the taxicab diamond, `blockInReach` the Euclidean shape.
