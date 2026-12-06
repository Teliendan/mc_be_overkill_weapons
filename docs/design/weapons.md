# Flamethrower and chainsaw: design draft

Planner draft, 2026-12-03. Tested game 1.26.65 (`reference/vanilla-pin.json`), Script API @minecraft/server 2.8.0,
mod `mods/overkill_weapons` (prefix `okw:`). No pack code written. Evidence labels: **[V]** verified in game (with
source), **[D]** documented (d.ts, Microsoft Learn, vanilla files, Minecraft Wiki), **[A]** assumed / to test in M0.

## 1. Summary

Two hold-to-use weapons sharing one fuel system. Each weapon's durability bar is its tank: drained only while use
is held (also when hitting nothing), never refilled automatically, refilled by crafting weapon + fuel can or by a
held reload action, consuming a full can each time. Hold detection is native (`minecraft:use_modifiers` with a very
long `use_duration`, like the vanilla spear) plus `itemStartUse` / `itemStopUse` / `itemReleaseUse`; a per-tick
loop runs only while at least one player is using a weapon. Slowness while in use is native
(`use_modifiers.movement_modifier`), no effect icon.

- **Flamethrower**: 4-block flame cone; burns and damages mobs (fire cause, attacker = user); puts real fire on any
  surface it hits like flint and steel (one uniform chance per pulse, section 21), governed by a world setting (default on).
- **Chainsaw**: vanilla reach per game mode and input (blocks like an axe, mobs like a sword; section 16); damages mobs (melee cause) and cuts wood-type blocks (axe-destructible blocks with the
  `wood`/`log` tag, containers excluded) one at a time with vanilla drops; no dirt/stone.
- The biggest unknowns (touch long-press, writing durability during use, crafting with a damaged weapon) get a
  throw-away spike (M0) before any real build.

## 2. Shared fuel system

### Items

| Item | Id (proposal) | Components (proposal) |
|---|---|---|
| Fuel can | `okw:fuel_can` ("Fuel Can"; alt "Blaze Fuel Can") | stack 1, `durability` max 1200 (its fuel, section 19), `use_modifiers` {use_duration 3600, movement_modifier 0.5}, custom component `okw:fuel_can`, `menu_category` items; no `fuel` component (blaze powder is not furnace fuel either), no `cooldown` |
| Flamethrower | `okw:flamethrower` | stack 1, `durability` max 1200 (600 until 2026-12-05), `use_modifiers` {use_duration 3600, movement_modifier 0.7}, `hand_equipped`, custom component `okw:fuel_weapon`; no `enchantable`, `repairable`, `digger`, `damage` |
| Chainsaw | `okw:chainsaw` | same shape, durability max 1200, movement_modifier 0.6 |

- Durability unit = 1 tick of use. Fuel = `maxDurability - damage`. Empty bar = `damage == max`; the item stays.
- `use_duration` 3600 s: the use never completes in practice (vanilla bow and spear use 72000). The use cycle is
  native, so the arm pose, slowdown, vibrations and the release event come from the engine.
- Item format: new items at 1.26.50 (Miruvor's format, verified) unless M0 shows `start_using: if_first`
  (default from format 1.26.30) misbehaves on blocks; then set `start_using: "always"`. The grenade stays 1.21.120.

### Session loop (script `fuel_weapons.js` + a pure rules module)

1. `world.afterEvents.itemStartUse` with a weapon typeId: open a session `{player, slot (selectedSlotIndex), kind,
   fuel (read once), startTick, lastWrite}`; start one shared `system.runInterval(…, 1)` if none runs.
2. `world.beforeEvents.itemUse` (read-only) on a weapon with fuel 0, not in Creative: cancel (no slowdown, no
   animation; `system.run` plays an empty click) or start a reload (decision D3).
3. Each tick per session: cheap checks first (player valid, `selectedSlotIndex` unchanged, selected item typeId
   unchanged); then fuel -= 1 (not in Creative); every N ticks the weapon effect (sections 3, 4).
4. Write `damage` back into the remembered slot every 20 ticks and at stop, if M0 shows `setItem` on the held stack
   does not interrupt the use. Otherwise write only at stop (fallback; loss bounded to one burst, section 8).
5. `itemStopUse` / `itemReleaseUse` / slot change / `entityDie` / dimension change / `playerLeave`: close the
   session; write back to the remembered slot index if it still holds that weapon type. Stop the interval when no
   session is left.
6. Fuel reaches 0 mid-use: write `damage = max`, stop the effect, play a sputter; the native use continues harmlessly
   until release.

### Native durability traps

- `ItemCustomComponent.onBeforeDurabilityDamage` exists because the engine damages durability items on a melee hit
  [D, d.ts 2.8.0]. A punch at an empty tank adds one more point and would **break the weapon** (an item breaks only
  when damage exceeds max [D, `bedrock-block-families` wood-interactions.md]). Set `durabilityDamage = 0` for both.
  No `digger`, so left-click mining should not touch durability [A: M0].
- `ItemDurabilityComponent.unbreakable = true` hides the bar [D]; unusable here.
- No `enchantable`: no Mending (would refuel from XP), no Unbreaking; crafting loses nothing but an anvil name (D4).
  No `repairable`: anvils cannot refuel. Grindstone combining two damaged weapons may be possible for custom
  durability items [A: M0]; if it refuels, record a known limit or decide then.

### Refuelling

Superseded 2026-12-05 by gradual pouring (section 19): the Fuel Can has a durability bar of fuel, pours 30 points per
tick, reload pours from the emptiest can, no cooldown sweeps. The bullets below are the M1/M1c history.

- **Crafting**: none. The two refuel recipes (weapon + can -> weapon) were removed by the owner 2026-12-04: the
  recipe book shows one entry per result item, so the build recipe and the refuel recipe hid each other.
- **Reload action** (D3: hold use on an empty tank). With a can anywhere in the inventory, holding use for 2.0 s
  (40 ticks) on an empty weapon consumes one can (Survival/Adventure) and fills the tank; release, slot switch or
  death cancels with nothing consumed. Feedback (owner-checked 2026-12-04, then revised): pour sound at start; a
  `minecraft:cooldown` sweep on the weapon's own icon (categories `okw_reload_flamethrower` / `okw_reload_chainsaw`,
  `duration` 0, `type` `attack`; script `startItemCooldown(category, 40)` at start, `(category, 0)` on cancel; it does
  not interrupt the hold); ignite sound plus a `minecraft:basic_smoke_particle` puff at the end. The bar is NOT
  filled during the reload (owner: confusing next to the sweep, and a Q-dropped weapon kept the partial fill): it is
  written once, full, at completion. No action-bar text (no new strings).
- **Fuel Can refill** (owner-approved 2026-12-04, built M1c). Holding use with a Fuel Can in the main hand for 2.0 s
  fills the emptiest hotbar weapon (slots 0-8; lowest fuel fraction, not full; tie -> lowest slot) and uses one can
  (none in Creative). Mechanism: native `use_duration` 2.0 + custom component `okw:fuel_can` `onCompleteUse`, like the
  Miruvor drink: the engine already ends the use on release, slot switch, item loss and death, so there is no session,
  no interval and no per-tick work; the target slot is remembered at `itemStartUse` and re-checked at completion (same
  weapon type, still not full; otherwise nothing happens and the can is kept). Sweep on the can (category
  `okw_refuel_can`, started at use start, cleared on release). `movement_modifier` 0.5, no `use_animation`. When no
  hotbar weapon needs fuel, `beforeEvents.itemUse` cancels the use and plays the same rate-limited dry click.
  Feedback at completion as for the reload (ignite sound + smoke puff).

## 3. Flamethrower

### Hit model (a pulse every 5 ticks per user, staggered by player)

- Origin: eye + 0.4 x view direction. Water check first: origin block water (head submerged) -> no flame, fizz
  sound and bubbles; fuel still drains (owner: drain while in use).
- **Blocks**: 3 rays per pulse (`dimension.getBlockFromRay`, maxDistance 3, `includePassableBlocks`,
  `includeLiquidBlocks`): centre ray plus two at +-8 degrees on a rotating pattern, so a steady aim sweeps a ~2-block
  patch. A liquid hit stops the ray (no roll). (Superseded by section 16: liquids are see-through.)
- **Entities**: `dimension.getEntities({location: origin + dir*1.5, maxDistance: 1.9, closest: 8, excludeTypes:
  item, xp_orb, okw:grenade_projectile, arrows/other projectiles})`; keep those within 25 degrees of the view and 3.2
  blocks of the origin, skip the user, then one line-of-sight `getBlockFromRay` each (solid blocks stop flames).
  `closest` [D, d.ts `EntityQueryOptions.closest`] caps a packed mob farm natively.
- **Damage** every second pulse (10 ticks = the vanilla hurt-immunity window): `applyDamage(7, {cause: fire,
  damagingEntity: user})` (D9; was 3) then `setOnFire(4, true)` (vanilla burning adds 1 HP/s). Grenade attacker rule: the user is
  named, so XP, kill credit and other packs see the user. Players per D7. Fire-immune mobs (blaze, strider, magma
  cube, wither skeleton, ghast, zombified piglin) and Fire Resistance should ignore fire-cause damage natively
  [A: M2]. In water or rain the hit damage stays; burning is extinguished natively.

### Ignition: real fire like flint and steel (world setting `okw:flamethrower_fire`, toggle, default on)

Owner 2026-12-06 (section 21, D2 reversed): a stream of burning fuel splashes and keeps burning where it lands. The vanilla
"catch fire" roll, its odds table and the infiniburn rule (sections 13, 20) are gone.

- Every distinct block a ray hits (any block, vanilla or from any add-on, any face) rolls one uniform chance per pulse,
  `IGNITE_CHANCE` 0.15 (owner 2026-12-06, was 0.25): one block in the sights lights after 1.7 s on average. No difficulty term.
- Placing fire: `minecraft:fire` in the cell on the hit face (the cell the ray came through). No block is replaced, not
  even grass or flowers (owner 2026-12-06: no plant list); the engine burns a plant from that cell. From then on
  the engine's own fire rules burn, spread or put it out (custom blocks by their `minecraft:flammable`).
- Soul fire: on the top face of soul sand and soul soil, as flint and steel gives. Netherrack and magma get plain fire.
- Flint-and-steel extras (D8): unlit campfires and candles lit, TNT primed, at once (no roll). A Nether portal frame
  lights natively from the general rule (section 17).
- Gating: setting off, Adventure, `doFireTick` false (D1); the cell must be air, not liquid, not
  waterlogged, no rain falling on it (sky access), not beside the user; a waterlogged hit block takes nothing. At most one
  placement per pulse.

## 4. Chainsaw

- Every 2 ticks per user: one ray (`player.getBlockFromViewDirection`, maxDistance 2.5 from the eye ≈ 2 blocks in
  front of the body, passable blocks excluded) finds the target. (Reach 5.2 since section 16; vanilla per mode and input since 2026-12-05, end of section 16.)
- **Cuttable rule** (owner 2026-12-03, superseded the same day: "it should work like an axe, chests too"): every block
  tagged `minecraft:is_axe_item_destructible`, nothing else (plus leaves and cobwebs since 2026-12-05, section 19); vanilla blocks rely on the same runtime tag (owner: "let's
  hope it is not hardcoded"; M0 dumps the tags). Earlier note: the whole wood family, also Lothlorien wood: logs, wood, planks, slabs,
  stairs, buttons, plates, doors, trapdoors, fences, gates, shelves, bamboo...). Pure module, tested: custom blocks by
  tags `minecraft:is_axe_item_destructible` + (`wood` or `log`) — every Mallorn wood block carries both (source
  `lothlorien_bp/blocks`, 2026-12-03); vanilla blocks by the same tags where present, else a closed id list generated from
  the vanilla data (species x shapes, bamboo block/planks/mosaic + bamboo stalk). No deny list. Script breaks use `setblock … destroy`, which fires custom `onBreak` [D, d.ts
  2.8.0], so Mallorn leaf decay follows; Lothlorien hooks on `playerBreakBlock` (gate refresh, support, grass overlay)
  do not see it — M4 checks Mallorn doors, gates and things standing on cut blocks. Runtime tags [V, `bedrock-blocks` support-and-pistons.md, 1.26.52]:
  oak planks = axe tag + `wood`; chest = axe tag + `not_feature_replaceable` (no `wood`). Logs, doors, trapdoors,
  signs, fences, crafting table, bookshelf: dump with `.claude/skills/bedrock-blocks/scripts/tag_inventory.js` in M0 [A].
  Custom wood from other packs counts when it carries the same tags. Scope: D6.
- **Cutting**: aim at the same cuttable block for 8 ticks (0.4 s, diamond axe on a log) -> break it with drops via
  `dimension.runCommand("setblock x y z air destroy")` (native drops, break particles and sound; wood drops need no
  tool) [D]. Alternative with tool-aware loot: `world.getLootTableManager().generateLootFromBlock(block, ironAxe)` +
  `setType air` + `spawnItem` [D, d.ts 2.8.0]. Changing target resets the timer. Sawdust particles every 2 ticks while
  cutting. One block at a time (<= 2.5 writes/s per user). No tree felling (not asked; would be growing work).
- Adventure mode: no cutting (vanilla Adventure cannot break blocks). A script break fires no `playerBreakBlock`, so
  other packs' break hooks do not see it (as with explosions) [D].
- **Mobs** every 10 ticks: `getEntities({location: eye + dir*1.2, maxDistance: 1.3, closest: 4, …})` within 30 degrees,
  LOS ray each (aimed entity ray through blocks plus one LOS ray since section 19), `applyDamage(6, {cause: entityAttack, damagingEntity: user})`.
- Left click: plain fist (no `damage`, no `digger`); `onBeforeDurabilityDamage` -> 0.
- No item tag `minecraft:is_axe`: if it gave native axe actions, use on a log would strip it and collide with hold-use
  (reasoned omission; M0 checks whether the tag does anything on custom items).

## 5. Balance proposal

| Quantity | Proposal | Reasoning vs vanilla |
|---|---|---|
| Fuel can recipe | `"CBC"`, `"CCC"`: 5 copper ingots in a U + 1 blaze powder -> 1 can (owner) | One powder = one tank; copper is cheap, powder is the gate and the unlock; tuned in tests |
| Flamethrower recipe | `"IIF"`, `"CK "`: 2 iron ingots, flint and steel, copper ingot, fuel can | Iron-axe cost plus an igniter; crafted full because the can is inside |
| Chainsaw recipe | `"  H"`, `"IH "`, `"KI "`: 2 `minecraft:iron_chain`, 2 iron ingots, fuel can | ~4.5 iron, above an iron axe (3), below diamond |
| Refuel recipes | none | Removed by the owner 2026-12-04 (recipe book showed one entry per result item) |
| Unlock | `minecraft:blaze_powder` on all recipes | Owner decision |
| Flamethrower tank | 1200 = 60 s of spraying (owner 2026-12-05; was 600) | ~120 damage pulses per tank |
| Chainsaw tank | 1200 = 60 s | ~150 blocks at 0.4 s: a few trees per tank with aiming slack |
| Drain | 1 per tick held (Survival/Adventure); none in Creative | Vanilla tools lose no durability in Creative |
| Flamethrower damage | proposal 7 (fire) per 0.5 s + burn 1 HP/s (~15 DPS per target, up to 8) — was 3 | ~7 DPS per target, up to 8 targets in a 3-block cone. Fire charge ~5 + ~5 s burn per shot; Fire Aspect II sword 7 + 8 s burn per click (wiki values recalled, re-read in M2) |
| Chainsaw damage | proposal 8 (melee) per 0.5 s = 16 DPS, up to 4 targets, 2 blocks — was 6 | = iron-axe hit at the hurt-immunity rate (Bedrock axes 4/5/6/7/8 [D, wiki "Axe"]), hands-free and multi-target |
| Cut time | 8 ticks per block | Log: diamond axe 0.4 s, iron 0.5 s, netherite 0.35 s [D, wiki "Axe"] |
| Ignition | one chance per hit, section 3 | Flint and steel: instant, any surface |
| Slowdown | `movement_modifier` 0.7 / 0.6 (owner) | Eating 0.35, Miruvor 0.5; no icon, ends on release |
| Reload | pour 30 per tick: a full tank in 2.0 s, a partial fill shorter; one full can = one full tank (section 19) | Crossbow load 1.25 s; a deliberate pause in a fight |

## 6. Performance budget (target: the tablet)

Work does not grow with the world: one session per user, per pulse a fixed number of rays and one capped entity query.
By the rule in `bedrock-scripting` performance.md ("a per-player interval … keep it simple, no jobs") no job is needed;
a counting-mock budget test still pins the caps.

| Per active user | Every tick | Flame pulse (5 t) | Flame damage (10 t) | Chainsaw (2 t / 10 t) |
|---|---|---|---|---|
| Native reads | 2 (slot index, item type) | 3 block rays (+ <= 3 behind fire) + <= 3 face-cell reads (one per successful roll) | 1 `getEntities` (closest 8) + <= 8 LOS rays | 1 ray / 1 query + <= 4 rays |
| Writes | fuel every 20 t | <= 1 fire placement | <= 8 `applyDamage` + `setOnFire` | <= 1 `setblock` per 8 t / <= 4 `applyDamage` |
| Effects | - | 1 `spawnParticle` | - | 1 `spawnParticle` |

- Worst single callback (flamethrower damage pulse): ~22 native calls, all cheap. Pulses are staggered by player index;
  10 users average ~30 calls per tick. The interval exists only while someone holds use.
- Ignition keeps no per-block state: no map, no sweep, no block timers, no saved data.
- Ignition (section 21) reads no block tags and keeps no table: the hit's type id is classified by string checks; a cell
  read follows only a successful roll. Obsidian is an ordinary block; a portal frame needs no frame search.
- Creepers (section 18): on a damage pulse <= 1 `triggerEvent` per creeper in the cone (<= 8), once per creeper per fuse;
  a Map of the creepers primed in the last 2 s, pruned when one is added. A wet sponge drying is a melt (+ 1 particle).
- DIAG on the tablet in M5 (the mod needs a `diag` entry in `mods.json` first).

## 7. Feasibility findings

| # | Question | Finding | Label / source |
|---|---|---|---|
| F1 | Hold detection API | `world.afterEvents.itemStartUse`, `itemStopUse` (itemStack undefined on dimension change), `itemReleaseUse`, `itemCompleteUse`; component hooks `onUse`, `onCompleteUse`, `onHitEntity`, `onMineBlock`, `onBeforeDurabilityDamage` | [D] `reference/server-2.8.0.d.ts` |
| F2 | A non-food custom item enters a use cycle | Miruvor (durability + `use_modifiers` + `use_animation: drink` + custom component) fires `onCompleteUse` and shows the bar | [V] Lothlorien TECHNICAL_NOTES, 1.26.52 |
| F3 | Long hold-use weapon precedent | Vanilla spear: `use_duration 72000`, `start_sound`, `kinetic_weapon`; wiki: charged by "holding down on mobile" | [D] `vanilla_1.21.130/items/copper_spear.json`; minecraft.wiki/w/Spear |
| F4 | Touch: the default Touch model mines a block on long-press; does a use-duration item use instead? | No authoritative answer found. Feedback threads report food eaten instead of mining in Crosshair/Classic touch modes (use wins there); nothing for the Touch model. `minecraft:interact_button` shows a touch "Use Item" button (whether holding it holds use is undocumented) | [A]; [D] Learn `minecraft_interact_button`; bug/feedback search 2026-12-03 |
| F5 | `start_using` | Added 1.26.30; `always` / `if_first`; default `if_first` from item format 1.26.30 | [D] Learn `minecraft_use_modifiers`; wiki.bedrock.dev item-format-history |
| F6 | Native slowdown while in use | `use_modifiers.movement_modifier` (<= 1) | [D] Learn; [V] Miruvor 0.5 |
| F7 | Script durability writes | `damage` writable, `maxDurability` read-only; write back through the slot; at `damage == max` the item stays | [V] Miruvor write-back; [D] d.ts; break rule [D] |
| F8 | Write-back while the item is in use | Unknown whether `setItem` on the held stack restarts or cancels the use | [A] M0 |
| F9 | Native durability loss on a melee hit | Exists; cancellable via `onBeforeDurabilityDamage` (`durabilityDamage` writable) | [D] d.ts |
| F10 | Crafting with a damaged weapon ingredient | Unknown; the output is a fresh item | [A] M0 |
| F11 | Sneak on touch | `InputButton.Sneak` is pressed for <= 1 tick on touch; read `player.isSneaking` (posture) instead | [D] d.ts 2.8.0 |
| F12 | Looping sound | 2.8.0: `playSound` has no handle, loop or stop; re-trigger short segments (or `/stopsound`). 2.11.0 (game 1.26.60+): `playSound` returns a `SoundInstance` with `loopCount: -1` and `stop()` | [D] d.ts 2.8.0 / 2.11.0; `bedrock-modding` 19-ambient-audio.md |
| F13 | Fire rules | Bedrock fire uses random ticks; `doFireTick` false freezes fire (no spread, no burn-out); rain extinguishes (20 % + 3 %/age); ignite/burn odds table; burning 1 HP/s | [D] minecraft.wiki/w/Fire, 2026-12-03 |
| F14 | Fire / gamerule API | `world.gameRules.doFireTick`, `.pvp`; `Entity.setOnFire(seconds, useEffects)`, `extinguishFire`; `EntityDamageCause.fire` / `fireTick` | [D] d.ts 2.8.0 |
| F15 | Tool-aware loot | `world.getLootTableManager().generateLootFromBlock(block, tool)` | [D] d.ts 2.8.0 |
| F16 | Entity query cap | `EntityQueryOptions.closest` | [D] d.ts 2.8.0 |
| F17 | Dispensers | An item without `throwable`/`projectile`/`shooter` is dropped by a dispenser as an item; no handling | [D] vanilla dispenser behaviour |
| F18 | Audio generation | The brief says "no audio generator", but `docs/local-audio.md` documents MOSS-SoundEffect (`E:\AI\scripts\moss_sfx.py`) on this machine | [D] workspace docs |

## 8. Reachable edge cases

| Case | Handling |
|---|---|
| Switch hotbar slot mid-use | The per-tick slot check ends the session even if `itemStopUse` is late; fuel goes to the old slot index |
| Drop the weapon (Q) mid-use | Use stops; the dropped stack carries the last write-back (<= 1 s of fuel extra, or one burst in the fallback): accepted, bounded |
| Death / respawn | `entityDie` (filter player) closes the session; the drop carries the last write-back |
| Dimension change | `itemStopUse` without itemStack; write back to the slot |
| Leave the world | `playerLeave` drops the session; the last write-back persists |
| Underwater | No flame, fizz, drain continues; the chainsaw works (vanilla axes do) |
| Rain | Flame works on mobs; no roll on rain-exposed cells |
| Creative | No drain, works on an empty tank |
| Adventure | Hurts mobs; no fire placement, no cutting |
| Spectator | Cannot use items |
| Aim at a door / chest / crafting table | Vanilla uses the block first (as with eating); sneak + use uses the weapon there |
| Two users on one block | Two rolls per tick; faster ignition (intended) |
| Fire-immune mobs | Native immunity to the flame; the chainsaw still hurts them |
| Dispenser | Drops the weapon or can as an item |
| Offhand | Not allowed (no `allow_off_hand`) |
| Armor stands, boats, minecarts | Hit like the grenade does (not excluded); change only if the owner objects |

## 9. Owner decisions (2026-12-03)

- D1 `doFireTick` false: no block ignition (mobs still burn).
- D1b Melting (owner 2026-12-04, options 1a): the flamethrower melts ice and snow. `ice`, `frosted_ice` -> water source
  (air in the Nether, where water evaporates); `snow_layer`, `snow`, `powder_snow` -> air; `packed_ice` and `blue_ice`
  never melt (vanilla heat does not). Heating time like the chainsaw: its `aimAt` timer (one block in the sights, three
  numbers + ticks, restart on a new cell) on the flame's 5-tick pulse, `MELT_TICKS` 5 = seen on pulse 1, melts on pulse 2
  (0.25 s: the saw's 0.3 s rounded to the pulse grid). Target = the block the centre ray hits (the same ray as ignition,
  includePassableBlocks so thin snow layers count; no extra ray, no minimum distance). Gating: melting follows the pack setting
  and game mode like ignition, but not doFireTick (owner 2026-12-04: the mod setting is the "flamethrower destroys or not"
  switch): `blocksAllowed` = setting on + not Adventure/Spectator; `fireAllowed` = that + `doFireTick`. Fizz sound `random.fizz` per melted block. Unverified in game.
- D1c Creepers and wet sponges (owner 2026-12-05, section 18): a creeper the flame hits is primed like flint and steel
  (vanilla `minecraft:start_exploding_forced`), once per fuse, not gated by the setting, `doFireTick` or Adventure; a wet
  sponge in the centre ray's sights dries into a sponge on the melting timer, gate and fizz, plus a steam puff.
- D2 Non-flammable surfaces: ~~vanilla-based roll (section 3); only infiniburn blocks catch, as with flint and steel.~~
  **Reversed by the owner 2026-12-06** ("I like the simplification and agree with every point"): the flame puts real
  fire on any surface like flint and steel, one uniform chance, no flammability table (section 21).
- D3 Reload: hold use 2 s on an empty tank with a can in the inventory. Refuel crafting removed by the owner
  2026-12-04 (the recipe book hid the build recipe behind the refuel one). Owner 2026-12-04 (M1b check): the sweep
  shows only on the reloading weapon (own category per weapon), the bar does not fill during a reload, and holding use
  with a Fuel Can refills the emptiest hotbar weapon (new route, built M1c). Grindstone merging and crafting-grid
  repair of two damaged copies (owner-verified on the flamethrower, 2026-12-04) stay accepted known limits: a merge
  costs a whole second weapon. Owner 2026-12-05: gradual pouring with a fuel bar on the Fuel Can, no sweeps (section 19).
- D4 Enchantments: deferred by the owner (2026-12-03, "I'll think about it"). Wanted: Looting, Sharpness, Fire Aspect;
  unwanted: Unbreaking, Knockback, Mending. Only slot `sword` has all three wanted ones. Open proposal: on
  `playerInventoryItemChange` (includeItems = the weapons) move the unwanted ones onto enchanted books given to the
  player (no lost XP) [A: event fires after the table/anvil; script-made books]. Until decided: no `enchantable`.
- Arm pose (owner 2026-12-03): normal held-item arm; the attachable model is placed to look right. Own player animation
  only if that looks bad.
- Weapon recipes (owner 2026-12-03): section 5 grids accepted.
- D5 Sound: segments now; the owner judges the final design (looped sound with the held models).
- D6 Chainsaw: like an axe, chests too (section 4).
- D7 Players: hit by design; no damage to players while the `pvp` gamerule is off.
- D8 Flint-and-steel extras: yes.
- D9 Damage: accepted: flamethrower 7 (fire) per 0.5 s + burning, chainsaw 8 per 0.5 s; may be tuned later.
- D10 Fuel can: accepted: 5 copper ingots in a U + 1 blaze powder; tank lengths tuned in tests.
- D11 Slowdown: movement_modifier 0.7 (flamethrower), 0.6 (chainsaw).
- D12 Names: Fuel Can, Flamethrower, Chainsaw.
- Touch: must behave like PC (use wins over mining, like the bow); without it the weapons are unusable. The owner has
  no tablet: go with the bow's settings (long use duration, bow-like hold); touch check whenever any touch device is available.

### 9a. Enchantments (proposal)

`minecraft:enchantable` slot `sword` on both (enchanting table offers Sharpness, Smite, Bane of Arthropods, Knockback,
Fire Aspect, Looting, Unbreaking). Script damage gets no native enchantment effects, so the script reads
`ItemEnchantableComponent` once at session start and applies: Sharpness/Smite/Bane as vanilla Bedrock bonuses per hit;
Looting native if a kill by `applyDamage` with `damagingEntity` = player uses the held weapon's Looting [A, M2];
Unbreaking = fuel efficiency (each tick drains with chance 1/(level+1), as vanilla durability); Fire Aspect: chainsaw
sets targets on fire, flamethrower burns longer; Knockback: chainsaw only. Mending must not refuel from XP:
remove it from the weapon at session start or accept it [A: does an anvil allow it on slot `sword`; yes in vanilla].
Efficiency for chainsaw cutting would need slot `axe`, which loses Looting: not taken.

## 10. Build order

**M0 spike** (probe build via `.\mods deploy overkill_weapons --from <dir>` from `git archive HEAD` plus probe files;
never committed to the mod). Probe item with durability 600, `use_modifiers` 3600 s, `interact_button`, custom
component; script logs start/stop/release and slot changes, writes damage every 20 ticks, zeroes durability damage;
a shapeless recipe probe + can stub. Two copies: item format 1.21.120 and 1.26.50. Owner checks:
1. PC: hold right click at the sky, on grass, on stone: one start and one stop each? Does the bar drop every second
   without the arm pose or slowdown restarting?
2. Tablet, default Touch controls: long-press at the sky, on dirt, on a log: use or mine? Same with the "Use Item"
   button, and in Crosshair mode.
3. Switch slot while holding, drop with Q, die while holding: stop events logged?
4. Punch a mob with an empty bar: the probe must not break.
5. Craft probe + can at half a bar: does it match? Grindstone two half-empty probes: allowed?
6. Tag dump (`tag_inventory.js`) for logs, wood, doors, signs, bookshelf, crafting table, campfire.
Exit: `temp/overkill_weapons/m0-report.md`; findings filed to `bedrock-items` / `bedrock-scripting` references.

**M1 fuel + items + recipes.** Fuel can, both weapons (placeholder icons), recipes, session loop, write-back, empty
cancel, reload (D3), Creative rule, placeholder sounds. Suite `fuel` (pure rules + a glue test through the
registration path, `bedrock-scripting` js-traps-and-glue-tests.md). Owner checks: craft all three from blaze powder
unlock; tank drains only while held, also at the sky; empty tank keeps the item; refuel by reload (crafting refuel removed in M1b);
Creative never drains; slot switch / death / Q leave a sane fuel value.

**M2 flamethrower combat.** Cone, LOS, damage cadence, burning, water fizz, stream particle. Suite `flame`. Owner
checks: zombies burn and die with XP; mobs behind a wall are safe; blazes immune; underwater fizzles; players per D7.

**M3 ignition.** Vanilla roll, fire placement, setting `okw:flamethrower_fire` (manifest + catalog key +
wiki `settingBindings`), D1/D2/D8 gating. Suite `ignite` (seeded rolls, vanilla odds table, gating). Owner checks: a tap
on planks lights nothing, 3-4 s does; grass lights within a second; setting off -> no fire; `doFireTick` per D1;
rain; campfire/candle/TNT per D8.

**M4 chainsaw.** Wood rule, cut timer, break with drops, mob hits, sawdust. Suite `saw`. Owner checks: cuts logs,
planks, doors, fences in ~0.4 s each with normal drops; ignores dirt, stone, chests; hurts mobs; Adventure cannot cut.

**M5 budget + DIAG.** Suite `use_budget` (counting mock: 4 users, a 200-mob farm, `closest` passed, per-callback
counts). DIAG on the PC and the tablet with two users. Owner check: no hitch.

**M6 polish and release prep.** Art, sounds, attachables; wiki records, nine locales, `changes/<slug>.md`, README
(`player-readme`); parity rows in `VANILLA_PARITY.md`; design notes `docs/FUEL.md`, `docs/FLAMETHROWER.md`,
`docs/CHAINSAW.md`; tag audit in `TAGS.md`. Version bump is the owner's call at release.

## 11. Art and sound tasks (later; not designed here)

- Icons 16x16: fuel can, flamethrower, chainsaw (`bedrock-art` workflow; refs: bucket, flint and steel, iron axe,
  crossbow); PBR texture sets like the grenade.
- Held models: attachables for both (first and third person, `bedrock-items` attachables.md); hold pose
  (`use_animation`: none vs spear vs bow; the wiki calls "bow" broken in third person) and a muzzle locator for a later
  client-side flame.
- Particles: `okw:flame_stream` (directional via MolangVariableMap), `okw:fuel_smoke` (reload/empty), `okw:sawdust`;
  water fizz from vanilla bubbles.
- Sounds, placeholders first (vanilla ids to confirm in `sound_definitions`): flame segment `fire.fire`, start
  `mob.blaze.shoot`, ignite `fire.ignite`, empty `random.click`, fizz `random.fizz`; chainsaw `mob.bee.loop` at low
  pitch + `dig.wood`; reload `bucket.fill_lava`. Final sounds: MOSS-SoundEffect (`docs/local-audio.md`) or owner audio.
- Pack icon / key art for a three-item pack.

## 12. M0 results (owner, PC, 2026-12-03)

- Hold use: one start + one stop per hold at sky, grass, stone; the bar drains; a write-back via the slot every 20 ticks
  does not interrupt or restart the use (live fuel bar works). No arm pose without `use_animation` (re-test: A `bow`,
  B `crossbow`). Engine reports useDuration 72000 ticks for `use_duration` 3600 (the bow's value).
- Owner 2026-12-04: walking forward made the run/start sound fall behind and fade (positional segments left at the spawn
  point); walking backward was fine; no use restart. First fix (`player.playSound` without a location) changed nothing (owner, 1.26.65, 2026-12-04): that is still a fixed-point
  3D sound. Now the user hears `is3D: false` `<id>.self` twins, others in reach the 3D id at the user's head (docs/AUDIO.md). Unverified in game.
- Slot change and Q drop end the use (`itemStopUse`), the bar keeps the written value.
- Punch with the probe: native durability damage 2 per hit, set to 0 in `onBeforeDurabilityDamage`; the item survives.
- Crafting probe + can (shaped 1x2) with a damaged probe: works, full bar, can consumed. Grindstone merges two damaged
  probes (refuel without a can): accepted as a known limit, it costs a whole second weapon (proposal).
- Tag dump first run invalid: `BlockType` has no `getDefaultPermutation` in 2.8.0, the optional chain hid it. Fixed to
  `BlockPermutation.resolve(id).getTags()`; re-run pending.
- Missing vanilla ids (use these instead): `wooden_button`, `wooden_pressure_plate`, `wooden_door`, `trapdoor`,
  `fence_gate`, `standing_sign`/`wall_sign`, `melon_block`.

## 13. M2 + M3 built (2026-12-04, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Files: `scripts/flame_rules.js` (pure: cone, rays, cadence, pvp, roll, gating), `scripts/flammability.js` (pure: odds
table, block kinds), `scripts/flame_weapon.js` (engine glue), hook in `scripts/fuel_weapons.js`. Suites `flame` and
`ignite` (pure rules, glue through the real registration path, counting-mock budget); every rule was broken once on
purpose and caught (cone angle, cadence, line of sight, pvp, water, user skip, attacker, setting, doFireTick, rain,
formula term, five checks, placement cap, side face, TNT, `closest`, waterlogged hit).

**Effect hook (the Chainsaw plugs in here).** `fuel_weapons.js` holds `EFFECTS = { weaponId: module }`, a module is
`{ period, init?(), onPulse(session), onEnd?(session) }`. `init` runs once when the file loads; `onPulse` runs while the
session mode is "fire" (in use with fuel; Creative never drains) every `period` ticks, staggered per player by
`session.phase` (a counter, so two users never pulse on one tick); `onEnd` runs when the session closes. `session.fx` is
the module's own scratch object, `session.player`/`slot`/`type`/`held` are set. A module that throws is logged (Content
Log) and the loop goes on. A chainsaw with `period: 2` keeps its own 10-tick mob cadence from a counter in `fx`.

**Combat.** Pulse every 5 ticks; damage on the 1st, 3rd, ... pulse (a tap hurts at once). 7 fire damage with the user as
`damagingEntity`, then `setOnFire(4, true)`; players only while `pvp` is not false; query `closest: 8`, radius 1.9 at
origin + 1.5 x view, `excludeTypes` = items, orbs, our grenade and common projectiles; the user is skipped. Cone: a mob
counts when its feet (+0.2), middle or head is within 25 degrees and 4 blocks (3.2 before section 15) (a zombie in melee range stands below
the aim line, the middle alone missed it); closer than 0.8 blocks the angle is ignored; one `getBlockFromRay` (solid
blocks only) to that point decides line of sight. (Superseded by section 15: under water the weapon stalls, no bubbles, no drain; the vanilla flame stream became the
custom `okw:flame_jet`.) Sound `fire.fire` at the origin every 2nd pulse (volume 0.7), id checked in the vanilla
`sound_definitions.json`.
Fire-immune mobs and Fire Resistance rely on native immunity: **untested**.

**Ignition.** (Superseded 2026-12-06 by section 21: one uniform chance, any block, no odds table, no infiniburn rule; the
gating below still holds.) Gating once per pulse: setting `okw:flamethrower_fire` (manifest toggle, default on, treated as on when
unreadable; read every pulse), game mode not Adventure, `doFireTick` not false; then per ray a roll, per cell the water
and rain gate. Rays: centre + two opposite at 8 degrees rotating 60 degrees per pulse, `maxDistance 3`, passable and
liquid included; the ray's hit ends it (a liquid or any non-flammable block gives no roll; a fire block no longer
does, section 15). Two rays on one block roll once. At most one placement per pulse. Placement: the air cell on the hit
face; passable flammable plants (grass, flowers, vines...) are replaced by fire in their own cell; an occupied cell takes
none; a waterlogged hit block never burns. Infiniburn blocks (netherrack, magma; soul sand/soil -> `minecraft:soul_fire`)
light on their top face only; they and the extras use odds 60 (`EXTRA_ODDS`, about 1 s of aim), my choice. Extras
(D8, same setting and gates; rolled in M3, instant since section 15): campfire / soul campfire `extinguished` true -> false, candles and candle
cakes `lit` false -> true (state names [A], untested), TNT -> air + `spawnEntity("minecraft:tnt")` (default fuse [A]).
Custom blocks by tags: `wood`/`log` -> 5, `leaves` -> 30. Rain: **2.8.0 has no weather read** (`Dimension.getWeather`
arrives in the 2.12 beta); the script tracks `weatherChange` per dimension and reads sky access with `getTopmostBlock`
only while it rains. Limit: rain already falling when the world loads counts as clear until the first change.
Difficulty from `world.getDifficulty()` (Peaceful 0 ... Hard 3).

**The fire formula (source and solidity).** (Removed 2026-12-06, section 21; kept as the record of the old design.) Per check, vanilla fire in an air cell beside a flammable block catches with
chance `(k + 1) / 100`, `k = floor((igniteOdds + 40 + 7 x difficulty) / (age + 30))`, the flame is a fresh fire (age 0);
one pulse = 5 checks = `1 - (1 - p)^5`; `SPEED` (1.0, in `flame_rules.js`) multiplies `p`. Odds are the wiki's "Ignite" column
(planks/logs 5, TNT/vines 15, wool/leaves/bookshelf/carpet/one-block flowers 30, grass/hay/two-block flowers 60), the
number fire reads next to a block (Java `getBurnChance` = first value of `registerFlammableBlock`; the second, "Burn",
is the odds of the block being destroyed). Solidity: the wiki's formula text is garbled in the fetched page; the shape
is Java `FireBlock` recalled from memory and agrees with the wiki table and the design's feel numbers; **Bedrock's
exact formula and check rate are not documented** and Bedrock-only table differences (carpets 30, one-block flowers 30,
shelf/straw bed unknown) follow the wiki's Bedrock column. Result on Normal: planks 2 %/check = 9.6 %/pulse = mean
2.6 s of steady aim, wool/leaves 3 % = 1.7 s, grass 4 % = 1.3 s; a tap (one pulse) lights planks 1 time in 10.
Tune with `SPEED` only.

**Known limits.** No chunk-wide effect: fire that is placed then burns, spreads and dies by vanilla rules. Doors,
trapdoors, signs, buttons, chests and nether wood do not catch (vanilla). Hit counting of armour stands, boats and
minecarts as in section 8. Wiki: feature `okw:flamethrower` exists for the setting record only (texts come in M6).

## 14. M4 Chainsaw built (2026-12-04, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Files: `scripts/saw_rules.js` (pure: cuttable rule, cut timer, cone, cadence, numbers), `scripts/saw_weapon.js` (engine glue),
`"okw:chainsaw": saw` in the `EFFECTS` hook of `scripts/fuel_weapons.js`. Suite `saw` (rules, glue through the real
registration path, counting-mock budget). Every rule was broken once on purpose and caught (Adventure, tag rule, air,
timer length, reset on a new target, reset on a lost target, mob first pulse, cone, `closest`, pvp, user skip, line of
sight, attacker, damage, `destroy` mode, period, passable rays, the hook itself). Wiki: features `okw:chainsaw` and
`okw:fuel_can` with obtaining and one behavior record each (full texts in M6).

**Pulse (every 2 ticks, staggered per user).** One `player.getBlockFromViewDirection({ maxDistance: 2.5,
includePassableBlocks: false })`. Cuttable = Adventure not the mode, not a liquid, not air, and the block's runtime tag
`minecraft:is_axe_item_destructible` (no deny list, no id list). The first pulse on a block is tick 0; each
further pulse on the same cell adds 2 ticks; at 6 ticks (8 before section 15) the block is broken with
`dimension.runCommand("setblock x y z air destroy")` (native drops, particles, sound, custom `onBreak`), the timer
restarts. Another cell or no cuttable block resets it (the state is the one block in the sights, three numbers). So a cut
comes 6 ticks after the first pulse that sees the block. **Limit:** one time for every block (no hardness API in
2.8.0); obsidian-like blocks are not axe-tagged anyway, but a chest takes as long as a log.

**Mobs (every 5th pulse = 10 ticks, the first pulse hurts at once).** `getEntities` with `closest: 4`, radius 1.7, centre
at eye + 1.2 x view **lowered by 0.8**. This differs from the design's 1.3 radius at eye height: the engine measures to an
entity's feet and a standing mob's feet are 1.6 below the eye, so a 1.3 radius never found an adjacent zombie (caught by the
budget test). Cone 30 degrees, 2.2 blocks, angle ignored closer than 0.8, feet (+0.2) / middle / head points (as the
Flamethrower), one solid-block `getBlockFromRay` per candidate, user skipped, `excludeTypes` shared with the Flamethrower,
players only while `pvp` is not false. `applyDamage(8, { cause: "entityAttack", damagingEntity: user })`; kills credit the
user and XP follows (engine). Fire-immune and armoured mobs: untested.

**Feedback.** Superseded by section 15 (bee loop removed, custom `okw:sawdust`, the saw stalls under water).

**Budget.** Plain pulse: 1 view ray (+ at most 1 particle, 2 sounds, 1 command on a cut). Mob pulse: + 1 query + at most 4
rays + 4 damage calls. Nothing grows with the world or the crowd.

**Known limits.** Lothlorien hooks on `playerBreakBlock` (gate refresh, support, grass overlay) do not see a script break;
only `onBreak` does (design section 4, owner checks 8 to 10 in the checklist). Cutting a door's one half breaks both halves
with one door drop per vanilla [A, owner check].

## 15. Fixes after the first owner test (2026-12-04, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Owner results that drove it: the chainsaw had no particles and flooded the Content Log with `LocationInUnloadedChunkError ...
(0.0, 0.0, 0.0)` far from spawn while cutting failed there; the flamethrower planks timing was bimodal (a fire block or plant
in front stopped the ray); campfire/candle/TNT took long; holding the Fuel Can refilled the next weapon at once; the flame was
slow and spread. Decisions are the owner's; the constants below are mine unless marked.

**Chainsaw faceLocation (the bug).** `BlockRaycastHit.faceLocation` is relative to the block corner (`bedrock-scripting`
api-traps.md). The old code used it as a world position, so every particle and sound went to 0,0,0; far from spawn that chunk
is unloaded and the throw aborted the pulse before the cut. Now: point = block x/y/z + faceLocation; the aim and the cut run
first; the particle, cut sound and engine sound are cosmetics in a `try` (a failure is logged, never blocks the cut or the mob
hit of the same pulse). The Flamethrower's jet and sound follow the same rule (logic first, cosmetics guarded).

**Chainsaw speed (D4).** `CUT_TICKS = 6`: one time for every cuttable block, counted from the first pulse that sees the block
(tick 0; pulses are every 2 ticks, so the cut lands on the 4th pulse, 0.3 s after first sight; the measured ~0.5 s was 8 ticks
+ the stagger). No per-block list.

**Flame rays pass through fire (task 3).** A ray whose hit is `minecraft:fire` or `minecraft:soul_fire` is cast again from the
same origin and direction with `includePassableBlocks: false` (solid blocks only; liquids still end it): at most one extra ray
per ray, so <= 6 block rays per pulse (+ 1 jet ray). A plant in front of the target still stops the first ray and rolls as
before; a plant behind a fire is skipped by the second ray (accepted). A solid block whose front cell holds the old fire gets
its roll but no placement (occupied cell), as before.

**Extras instant (task 4).** Unlit campfire / soul campfire, unlit candles and candle cakes, and TNT react on the first pulse a
ray touches them (`needsRoll(kind)` is false for `campfire`, `candle`, `tnt`). Rain, waterlogged and the world-setting gates
still apply. Flammable blocks, plants and infiniburn tops still roll.

**Reach 4 and the minimum distance (task 5).** `MAX_RANGE = 4` (mob cone, measured from the origin = eye + 0.4 x view) and
`RAY_RANGE = 4`. Mobs are hit from point blank to 4. Entity query: centre origin + 2.0 x view lowered by 0.8, radius 3.4,
`closest 8` (the engine measures to the FEET; the rules test checks that the feet of a mob up to 1.6 below any cone point stay
inside the sphere). Block rule (`tooCloseToBody`, `MIN_FIRE_DISTANCE = 1.5`, strict `<`): no fire is placed and no extra is lit
or primed in a cell whose centre is closer than 1.5 to the nearest point of the user's vertical body segment (feet =
`player.location`, top = `getHeadLocation()`). For a user standing at a block centre that blocks the cells 1 block in front
and just above the head, and allows cells 2 blocks away. For plants the cell is the plant's own cell; for extras the block
itself.

**Under water, both weapons (task 6).** Head under water = the block at `getHeadLocation()` is `minecraft:water`,
`minecraft:flowing_water` or waterlogged (`isWaterBlock` in `fuel_rules.js`; the Flamethrower's old bubble branch is gone).
Starting a use there is refused in `beforeEvents.itemUse` (Creative too) with `random.fizz` one tick later, rate-limited with
the same 10-tick gap as the empty click. During a use the session loop checks every `WATER_CHECK_EVERY = 5` ticks (starting
with the first loop tick): the use ends (`submerge`, owner 2026-12-05: "going under water should stop the use"): one fizz,
unwritten drain is written, a reload clears its sweep and consumes nothing; the session closes WITHOUT the effect's `onEnd`,
so no stop sound follows (the fizz is the only sound of that moment), and the item use itself is ended by a hotbar blink
(`blinkSlot`: an empty hotbar slot, else another fuel weapon, else the neighbour; `BLINK_TICKS = 2` later the weapon's slot
again, unless the player picked another slot meanwhile), so the chain stops, the tilt drops and the use slowdown ends. No
script call ends a use (`container.setItem` and `startItemCooldown` do not, owner-verified); the blink is UNVERIFIED in game.
The fizz also sets the click gap, so the engine's repeated use attempts of a still-held button are refused silently at first,
then with the rate-limited fizz every 10 ticks. Up to 4 ticks of flame can still run before the check notices. A session
already idle (tank ran dry, reload finished) is not checked. The Fuel Can is not a weapon and works under water.
Fallback if the blink fails in game: gate the attachable's spin/tilt on `!query.is_in_water` (a real query, 92 uses in
vanilla), but it tests the body, not the head, so a wading user would lose the spin while the weapon still works.

**Fuel Can: one fill per press (task 7; superseded 2026-12-05 by section 19, the latch is gone).** The engine re-fires the use while the button is held and a completed native use has
no release event. After `onCompleteUse` a per-player latch (`newLatch`, `latchOnComplete`, `latchBlocks`) swallows every Fuel
Can `itemUse` attempt (cancelled, silent, no click) while attempts keep arriving within `CAN_REPEAT_GAP_TICKS = 8` of the
previous one (each swallowed attempt extends the window); an attempt after a longer gap (a new press), from another slot, or
after any `playerHotbarSelectedSlotChange` clears it and proceeds. **The engine's repeat cadence is unmeasured**: if it is
slower than 8 ticks a held button refills again; a genuine re-press within 8 ticks of the previous attempt is swallowed once.
Owner test list 2 checks both.

**Particles (task 8).** RP `particles/flame_jet.json` (`okw:flame_jet`, `particles_blend`, `textures/particle/okw_flame`, a
16 x 64 flipbook of 4 frames of 16 x 16): spawned once per 5-tick pulse at the muzzle (eye + 0.4 x view, 0.2 below the eye)
with `variable.direction` (unit view vector) and `variable.reach` (4, or the distance to the first solid block on a separate
centre ray when closer, minimum 0.5). Emitter once, active 0.25 s (= the pulse), 160 particles per second, `max_particles 48`,
speed 16 blocks/s, lifetime `reach / 16` (+ up to 0.04), spread +-0.07 per direction component plus a 0.05 emitter jitter,
size 0.14 growing to 0.6 over the life, a slight upward drift (0.8), tint cooling to orange-red, the last 30 % fading out;
about 80 particles alive at the worst. `okw:sawdust` (`particles_alpha`, `okw_sawdust`, 16 x 8: 4 wood chips + 4 sparks picked
by `particle_random_1/2`): an instant burst of 7 per pulse at corner + faceLocation, sprayed along the normal of the cut face
(`variable.normal`) with gravity -7, lifetime 0.25 to 0.5 s, one in five a bright spark. Textures: `tools/make_particles.py`
(original pixel art, deterministic), PBR sets from `tools/pbr_spec.json` (flame like `flame_atlas`; chips like `items/stick`,
sparks like `flame_atlas`). The vanilla `basic_flame_particle`, `basic_bubble_particle` and `basic_crit_particle` stand-ins
are gone. Look, density and speed are NOT seen in game yet; the `uv` Molang expressions of sawdust are [A].

**Sounds (task 9).** `mob.bee.loop` is gone (overlapping long loop copies kept playing after release). `weapon_sounds.js` holds
`playDef` / `runDue`; each weapon module exports a `SOUNDS` table `{ start, run, stop, (cut) }` of `{ id, options, everyPulses }`
and the effect hook has `onStart` (session opens in "fire") and `onEnd` (session closes) next to `onPulse`. Now: Flamethrower
`run` = `fire.fire` every 2 pulses (10 ticks); Chainsaw `run` = `note.bassattack` pitch 0.5 every 3 pulses (6 ticks, a short
note that cannot linger) and `cut` = `dig.wood` every 2 pulses; `start` / `stop` are empty. Wiring the real audio is a table
edit.

**Budget.** Flamethrower pulse: <= 3 + 3 block rays, 1 jet ray, 1 particle, <= 1 sound, <= 2 cell reads, <= 1 placement; every
2nd pulse also 1 query (<= 8) + <= 8 line-of-sight rays. Session loop: 1 `getBlock` every 5 ticks per user. Chainsaw pulse: 1
view ray, <= 1 command, <= 1 particle, <= 2 sounds.

## 16. Reach after the second owner test (2026-12-04, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Owner report: the chainsaw cut a log 2 blocks away only from right under it; the flamethrower "looks like it reaches but
does not": crouched at the edge of the floor, aiming along a row of ice in the floor, 2 blocks melted, the 3rd only when
aimed "safely above the water" (owner confirmed), the 4th never.

**Vanilla reach** (Bedrock survival; minecraft.wiki "Interaction range", read 2026-12-04, [D] community wiki, not measured):
blocks 5.2 with keyboard, mouse or controller (touch 6.2; Creative touch 11.5), entities 2.9 (Creative 5.6, touch 7);
Java for comparison 4.5 / 3. `minecraft:piercing_weapon` defaults `reach {min 0, max 3}` (Microsoft Learn) and the vanilla
spear sets `{2, 4.5}`, creative 7.5 (vanilla 1.26.0 item files). Measured from the eye along the view, to the hit point of
a block and to an entity's hitbox [A for Bedrock: the docs say "along the user's view vector"].

**Chainsaw: one reach (owner: the larger of axe mining and sword attack, for both; superseded 2026-12-05 by vanilla per mode, end of this section).** `REACH = 5.2` (was 2.5): the block ray
`getBlockFromViewDirection` and a new aimed-mob route: on each mob pulse one `player.getEntitiesFromViewDirection({ maxDistance:
5.2, excludeTypes })` (engine ray against hitboxes, stops at solid blocks, so no extra line-of-sight ray); the first eligible
mob on the line is hurt (the user skipped, players only with pvp), and nobody behind it, like a sword. The close cone stays
for melee (30 degrees, 2.2 from the eye, query unchanged: eye + 1.2 x view lowered by 0.8, radius 1.7, `closest: 4`) so a
mob below the aim line still gets hit; a mob found by both is hurt once; at most 4 per mob pulse (the entity ray is skipped
when the cone already hurt 4). Rejected: one big query sphere (radius ~4.6) for 5.2 blocks: `closest: 4` sorts by distance
to the sphere centre, so a crowd beside the user could crowd out the aimed mob, and a 30-degree cone is 2.6 blocks wide at 5
blocks (it would hit mobs well off the crosshair). Budget: mob pulse + 1 native call.

**Flamethrower cause 1, water (fixed).** The block rays had `includeLiquidBlocks: true`: the water source left by the
previous melt became the hit of the ray aimed at the next ice block (`meltResult(water)` is nothing, so the aim reset).
Test `melt_glue.mjs` ("the owner's ice row") reproduces the owner's pattern only when the script's eye sits about 0.35 below
the camera (eye 1.27 vs. camera 1.62): block 2 fails only at its near edge, block 3 melts only when aimed at its far half,
block 4 only at its very far edge. With the eye on the camera the old code melted all four, so the eye offset is the likely
second factor (see "Open").
Rule now: **liquids are see-through for every flame block ray** (`includeLiquidBlocks: false` on the centre, side and
behind-fire rays, as the jet ray already had): one ray, no special case, the effect follows the crosshair and the visible jet
through a water surface. A liquid itself is never a target (no melt, no fire: `cellAllowsFire` refuses a liquid face cell);
ice under a water surface melts (heat passes); an extra (TNT, campfire, candle) reached through water is left alone: its hit
face must not look into a liquid (one `getBlock`, extras only). Rejected: keep liquids and cast a second liquid-free ray on a
liquid hit (same result, one more ray).

**Flamethrower, the 4th block.** In range: crouched at the edge (eye 1.27), the 4th floor block's top face is 2.9-3.4 from
the flame origin (eye + 0.4 x view), within 4. It failed because the ray hit the water of block 3 (above). The 5th block's
near edge is in reach (3.9), its middle is not (4.3). With liquids see-through, the test melts blocks 1-4 from any aim point,
with or without the eye offset.

**Visible jet longer than the effect (fixed).** The jet particle flew `variable.reach` and then up to 0.64 further (lifetime
`reach / 16 + 0.04` at 16 blocks/s), ending as a 0.6 sprite: its tip lay 0.3-0.9 past the end of the effect. `JET_TIP = 0.5`
shortens the flight so the average tip lands on the centre ray's end point (`jetShot`).

**Ignition at range.** No range bug: the side rays and the 4-block reach are as designed; the vanilla odds make it slow on
purpose (planks: 2 % per check, 9.6 % per pulse per ray, a mean of about 2.6 s of steady aim; leaves/wool 14 % per pulse).
Crouched, the eye offset also moves the fire short of the crosshair at grazing angles.

**Sneaking (2026-12-05, owner 1.26.65): the camera lowers with the head.** An earlier diagnosis (camera stays at 1.62 while
sneaking, so `aimOrigin` lifted the origin to `STANDING_EYE`) is WITHDRAWN. With the lift the owner saw the flame start above
the held weapon; without it, at the weapon. `getHeadLocation()` (1.27 above the feet sneaking) is the camera, and `aimOrigin`
returns it unchanged (the helper stays only as the shared origin). The crouch shortfall (Chainsaw ~4 blocks aimed low along the
floor, axe ~6) was the step-budget metric below: a ray aimed low spends steps on the vertical and horizontal axis. Tests:
`saw_glue.mjs` (sneaking floor log within 5.2 of the head is cut, the step-limited mock fails the old budget), `melt_glue.mjs`.

**Reach is a step budget, not a length: the taxicab diamond (2026-12-05, owner test 1.26.65; owner check pending).** Owner
experiment: standing at the outer corner of a large flat wall of logs, cutting everything reachable at eye level. The Chainsaw
cleared a TRIANGLE with a straight 45-degree staircase boundary (|dx| + |dz| = const, a taxicab diamond); a vanilla axe cleared
a nearly square area (long straight edges along both axes, the corner cut by about two steps: a Euclidean limit to each
block's nearest face point). Cause (inferred from the shape; later confirmed by Mojira MCPE-237014: block-ray `maxDistance` is a Manhattan budget, confirmed by Mojang; MCPE-183984: `maxDistance` is floored): `maxDistance` of
`getBlockFromRay` (and of the line-of-sight rays we gave the distance as `maxDistance`) limits the voxel traversal, the
number of cells the ray walks. A diagonal ray enters |dx| + |dy| + |dz| cells, so REACH 5.2 meant about 5 cells along a
diagonal step path (the old mock walked a Euclidean length and could not show this). Fix: one helper, `blockInReach(dimension,
origin, dir, reach, options)` in `ray_reach.js` (shared by the Chainsaw, the Flamethrower and the grenade blast; moved out of `saw_rules.js`): cast with the budget `ceil(reach x sqrt 3) + 1` (covers the worst 3D
diagonal), measure the exact ray distance to the hit face's plane (`hitDistance(hit, origin, dir)`, see below) and keep the hit only when its Euclidean
distance from the origin is within `reach`. Used for every block ray that means a distance: the Chainsaw cut ray (5.2) and
mob line-of-sight rays (`dist`, still "a solid block strictly before the mob"), the Flamethrower centre/side/behind-fire rays
(4), the jet ray (its visible length comes from the same hit distance) and its line-of-sight rays. One native ray per call,
no allocation. The aimed-mob entity ray (`getEntitiesFromRay`) is cast with the same generous budget and `aimedTarget(...,
REACH)` stops at the first hit whose `EntityRaycastHit.distance` (origin to hitbox) exceeds REACH; unknown whether the
engine's entity ray is step-limited too, so this is safe either way. REACH 5.2 and flame range 4 unchanged. The grenade
blast's line-of-sight rays (`main.js`, 3 per mob) use the same budget through `blockBefore` (a solid block strictly before the
mob; owner-verified 1.26.65, 2026-12-05; tests/blast_damage.mjs has a diagonal and a negative-coordinate wall). Tests: the mock's block ray is now an exact voxel traversal limited to `maxDistance` cells
(`world.stepLimited`, default on; the true entry point is the `faceLocation`); `reach_shape.mjs` sweeps a flat wall corner:
the old call gives the diamond (`x + z <= 5`), `blockInReach` gives the Euclidean nearest-point shape (ASCII maps from the
test: `temp/overkill_weapons/reach_shape.txt`), plus a diagonal line-of-sight case. Expected in game when the owner repeats the wall
experiment: the Chainsaw's cleared area is a rounded quarter-disc like the axe's, not a triangle.

**Distance without `faceLocation` (2026-12-05).** `hitDistance` is `t = (plane - origin.axis) / dir.axis` for the axis and side of `hit.face` (nearest box point if the ray is parallel). `faceLocation` has a per-face, per-sign quirk (Mojira MCPE-223452: fractional part of the world point, measured from the far side at negative coordinates, y 0 on the top face; MCPE-227192: side faces offset about 2 px), the likely cause of an orientation dependence in a symmetric corner test. Only cosmetics (sawdust) still read it. Tests: `reach_shape.mjs`, six faces at negative coordinates with the mock's `faceLocation` zeroed (`world.badFaceLocation`).
**Reach per game mode and input: like vanilla (2026-12-05, game 1.26.65; owner check pending).** Owner report: "the sword
is shorter in survival! In creative it is as long as an axe" (the 5.2 for both came from a Creative test); with one 5.2 the
Chainsaw hit mobs farther than a Survival sword and a few pixels short of a Creative sword. Owner lean, decided by the
orchestrator: shorter mob hits, longer wood cutting, i.e. vanilla per mode. `saw_rules.js` `VANILLA_REACH` / `reachFor(gameMode,
inputMode)`, from minecraft.wiki "Interaction range" (Bedrock table, read 2026-12-05, [D] documented, not measured):

| Input | Blocks (Survival, Adventure) | Blocks (Creative) | Mobs (Survival, Adventure) | Mobs (Creative) |
|---|---|---|---|---|
| Keyboard and mouse, gamepad (and VR) | 5.2 | 5.2 | 2.9 | 5.6 |
| Touch | 6.2 | 11.5 | 2.9 | 7 |

The input is `player.inputInfo.lastInputModeUsed` (2.8.0 stable; a throw counts as keyboard/mouse), read once per pulse with
the game mode; the block ray uses `block`, the aimed entity ray `entity` (its step budget and the `aimedTarget` cut follow it).
The close cone (2.2 from the eye) is unchanged and inside every mob reach. Adventure still cuts nothing. Flame range 4
unchanged. The aimed entity ray was re-checked (typings: `distance` = origin to entity bounds; solid blocks stop it, passable
and liquid blocks do not by default): no defect found, and the owner's Survival result (past the sword) shows it hits.
Mojira MCPE-191405 (passable blocks stop entity rays even with `includePassableBlocks: false`) was confirmed by the owner on
2026-12-05 (tall grass blocked the aimed hit) and worked around in section 19. Tests:
`saw_rules.mjs` (the table, shared frozen rows), `saw_glue.mjs` (every mode/input pair: a mob 0.1 inside the reach is hit,
0.15 beyond is not; a block inside is cut, the next is not; the Survival aimed mob at 2.8, not at 3.1). Mutation check: mobs
on the block reach, ignoring the input, ignoring the game mode each fail a test.

## 17. Nether portal (2026-12-05, Bedrock 1.26.65, Script API 2.8.0; owner-verified 2026-12-05)

**Superseded 2026-12-06 (section 21):** the obsidian kind is gone; obsidian is an ordinary block that rolls the one
ignition chance, and its fire lights a frame natively as before. `tests/portal_glue.mjs` keeps the frame test.

**Owner result (2026-12-05, 1.26.65): "Portal ignition works well."** Script-placed fire in a complete obsidian frame lights
the portal natively; the native route below is final and the parked fill route (`temp/flame-portal/`) was deleted.

Owner request: the Flamethrower lights a Nether portal like flint and steel. Obsidian is not flammable, so the ignition path
never put fire into a frame.

**Native route (owner's choice, 2026-12-05).** Obsidian is an extra (`describeBlock` kind `obsidian`, in `INSTANT_KINDS`: no
roll, on the first pulse): `minecraft:fire` goes into the air cell on the hit face, on any face, exactly as for a flammable
block. The engine runs its portal check for fire placed by script [V, owner 2026-12-05], so a complete frame lights by
itself, with vanilla's own frame rules, axis and End rule. Gates: the fire setting, Adventure/Spectator, `doFireTick`; the cell must be air
and not waterlogged (the rays see through water, the fire does not go into it), no rain falling on it (sky access), not
beside the user (`tooCloseToBody`); one placement per pulse. The ray passes through the new fire, finds its cell taken and
places nothing more there.
- No frame check: flint and steel also lights any obsidian face, fire on bare obsidian burns out by vanilla rules, the
  ray-through-fire rule stops repeats on one cell, and a frame search would cost reads and copy engine rules for nothing.
  Bare obsidian (an End platform, an obsidian floor) gets short-lived fires as the flame sweeps it, one per pulse at most.
  Fire in the End is placed too: vanilla fire burns there, a portal never lights.
- Tests: `tests/portal_glue.mjs` (fire in the opening, no roll, no portal placed by script, no cell lit twice, any face,
  the End, crying obsidian ignored, stone/water/waterlogged cell, setting/doFireTick/Adventure/rain/roof/beside the user).
  Dropping the obsidian kind or its no-roll entry fails it.
- The fill fallback (a script frame search plus `fillBlocks` of `minecraft:portal`) is not needed and was deleted with
  `temp/flame-portal/` after the owner's result.

## 18. Creepers and wet sponges (2026-12-05, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Owner picks 2026-12-05: "working as vanilla would be nice (prime him, not explode instantly)" and wet sponges dry like ice
melts. Cobweb burning and food cooking declined (cobwebs a maybe, not now).

- Creeper, source: vanilla `behavior_packs/vanilla/entities/creeper.json` (1.26.65). Its `minecraft:interact` fires
  `minecraft:start_exploding_forced` on itself when a player uses `flint_and_steel` on it and it has no `minecraft:explode`
  yet. The event adds `minecraft:forced_exploding` (`forced_charged_exploding` when charged: power 6): explode power 3,
  `fuse_length` 1.5 s, `fuse_lit`, `destroy_affected_by_griefing`, and it empties the target sensor and on_target_escape, so
  the fuse never stops. The creeper's `fuse` sound (`random.fuse`) comes with the lit fuse; the interact's own `ignite`
  click (`fire.ignite`) is not played (the flame roars over it).
- Built: in `hurtMobs` (cone + line of sight, damage pulses only), after the damage and the burn, a creeper (family
  `creeper` since section 20, so other add-ons' creepers too) is primed with
  `entity.triggerEvent("minecraft:start_exploding_forced")` when `primeOnce` (flame_rules.js) allows it: a module Map
  entity id -> tick + 40 (fuse 30 + margin), shared by all users, cleared on load, pruned on each new priming. A primed
  creeper is not primed again on later pulses or by a second user.
- Gating decision (owner may flip): not gated by the setting `okw:flamethrower_fire`, `doFireTick` or Adventure, like the
  damage path and like vanilla flint and steel (usable in Adventure on a mob, works with mobGriefing off). The explosion's
  block damage follows mobGriefing by itself. Flip: wrap the priming in `blocksAllowed` in `hurtMobs`.
- Play note: the flame kills a creeper (20 health) on its third damage pulse, 1 s, before the 1.5 s fuse ends; a short
  burst lets it explode. Killing a primed creeper stops the explosion, as in vanilla.
- Unknown [U]: vanilla filters out a creeper already swelling on its own (`has_component minecraft:explode`); the script does
  not read that (whether `hasComponent` sees a non-scripting component is unchecked), so such a creeper gets the forced
  group too, which may restart its fuse once.
- Wet sponge: `meltResult("minecraft:wet_sponge")` = `minecraft:sponge` in every dimension: same centre-ray target, timer
  (`MELT_TICKS` 5), gate (`meltAllowed`) and `random.fizz`. Vanilla Bedrock dries a wet sponge in the Nether with a puff of
  steam and `random.fizz` (minecraft.wiki "Sponge", read 2026-12-05; volume/pitch marked [verify] there); the steam's
  particle id is not in the vanilla files, so `minecraft:water_evaporation_bucket_emitter` (vanilla's water-evaporation
  puff) spawns at the block centre [U] how it looks.
- Tests: `flame_glue.mjs` (creeper primed once in three gates, not again during the fuse, one priming for two users,
  memory ends, behind a wall nothing, zombie no event), `melt_glue.mjs` (sponge after the heating time, not before, Nether,
  dry sponge stays, Adventure / setting off nothing, doFireTick irrelevant, one puff), `flame_rules.mjs` (`primeOnce`,
  `meltResult`, `meltPuff`). Mutation check: re-priming every pulse, priming every mob, priming before line of sight,
  an instant sponge, a Nether-only sponge, an ungated melt each fail a test.

## 19. Chainsaw through tall grass, leaves, cobwebs and vines (2026-12-05, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

**Tall grass blocked the aimed mob hit** (owner 2026-12-05, 1.26.65): Mojira MCPE-191405, passable blocks stop
`getEntitiesFromRay` even with `includePassableBlocks: false`. Fix in `saw_weapon.js` `hurtMobs`: the aimed entity ray is cast
with `ignoreBlockCollision: true` (2.8.0 `EntityRaycastOptions`) and the same step budget up to the entity reach (`reachFor`);
`aimedTarget` now returns the first eligible hit `{ entity, distance }`, and one solid-only block ray (`blockBefore`,
`includePassableBlocks: false`, `includeLiquidBlocks: false`) from the camera along the view up to `hit.distance` decides the
wall: a solid block strictly before the hitbox blocks the hit. Cost: at most one extra block ray per mob pulse (every 10 ticks),
and it decides the whole list exactly: every later hit lies on the same line behind the same wall, so the first candidate is
the only one checked. Grass, flowers and water no longer shield a mob; walls, leaves and other solid blocks still do.
- Flamethrower and the Chainsaw's close cone: no grass problem. Their mob path is `getEntities` + `bodyInCone` + block-ray
  line of sight; block rays skip passable blocks and liquids by default (the typings state no default; the Lothlorien ground
  probes rely on it, `bedrock-mobs` guidance.md), and MCPE-191405 is an entity-ray bug. Both `LOS_OPTIONS` now
  say `includePassableBlocks: false, includeLiquidBlocks: false` explicitly. The flame casts no entity ray.
- Tests: `saw_glue.mjs` (tall grass, a flower, water between the user and an aimed mob at 2.8: hit; stone, stone behind grass,
  leaves: not hit; a wall between two mobs on the line), the mock's entity ray stops at passable blocks like the engine;
  `saw_budget.mjs` allows the extra ray. Mutation check: no `ignoreBlockCollision` fails the grass case, no line-of-sight
  ray fails the wall cases.

**Leaves** (owner 2026-12-05: "shouldn't the chainsaw also cut leaves (on trees)? without dropping the block, just destroying
like a hand or an axe"). `cuttable` accepts the block tags `CUT_TAGS` = `minecraft:is_axe_item_destructible` and
`minecraft:leaves`, or an id in `EXTRA_CUT_IDS` (empty: a later owner pick such as cobwebs is one id there). Source of the
leaves tag [D]: the 1.26.50+ vanilla tree features (`reference/vanilla/current/behavior_packs/vanilla_1.26.50/features/*_tree_feature.json`)
replace `query.any_tag('minecraft:leaves')` where the 1.17 features listed every leaf block (26.50 changelog: trees replace
`minecraft:leaves`), so every vanilla leaf carries it: oak, spruce, birch, jungle, acacia, dark oak, mangrove, cherry, pale
oak, azalea, flowering azalea; Lothlorien's mallorn leaves carry it too. Leaf litter is listed beside the tag in those
features, so it is not tagged and is not cut. The hoe tag was rejected (it covers far more than leaves). Same cut timer (6
ticks), same `setblock x y z air destroy`. Drops [D, medium confidence]: minecraft.wiki "Commands/setblock": destroy = "the
old block drops both itself and its contents (as if destroyed by a player)", no tool named, so leaves drop what a bare hand
gets (saplings, sticks, apples by chance), not the leaf block (that needs shears or Silk Touch); not checked in game. Leaves
are solid for block rays (not passable), so the solid-only view ray stops at them and the wood behind a leaf is not cut
first. Tests: `saw_rules.mjs` (every vanilla leaf id with the tag, leaf litter, the bare `leaves` tag, Adventure, the extra-id
list), `saw_glue.mjs` (oak, flowering azalea and pale oak leaves cut after 6 ticks, not the planks behind; leaf litter not).
Mutation check: dropping the leaves tag from `CUT_TAGS` fails both files.

**Cobwebs, vines, hanging plants** (owner 2026-12-05: cobwebs drop string as with a sword; vines and hanging plants; not hoe
blocks, grass, ferns or flowers). Owner rule the same day: "Careful with item lists! These would now work with other mods!":
blocks are recognised by tags, so other add-ons' blocks follow; an id list only where no tag exists.
- Tags [D: minecraft.wiki "Block tag (Bedrock Edition)", read 2026-12-05, no game version or extraction method given; not
  read in game]: `minecraft:web` is the only vanilla member of `minecraft:is_sword_item_destructible` and of
  `minecraft:is_shears_item_destructible` (wool, leaves and plants are not in the shears tag there: shears speed on them is
  hardcoded). `minecraft:vine` and `minecraft:glow_lichen` are in `minecraft:is_axe_item_destructible`. `weeping_vines`,
  `twisting_vines`, `cave_vines`, `cave_vines_body_with_berries`, `cave_vines_head_with_berries`, `hanging_roots` and
  `pale_hanging_moss` are in no tag at all; no vines-only tag exists.
- 2026-12-06: the block-tag audit (`.claude/skills/bedrock-lookup/reference/block_tags.json`, 1.26.65) confirms the cobweb,
  vine, glow lichen and leaves tags, and that weeping, twisting and cave vines carry no tag at all. Owner: "add the three
  vines by list": `EXTRA_CUT_IDS` names the five vanilla ids, the one exception to the tags rule (other add-ons' untagged
  hanging vines are not cut).
- Built: `CUT_TAGS` gains `minecraft:is_sword_item_destructible` (cobwebs, "as with a sword"). Vines and glow lichen are
  cut by the axe tag they already carry; glow lichen comes with it (a vanilla axe breaks it fast, the same rule as wood).
  The weeping, twisting and cave vines are NOT built: no tag identifies them; options for the owner: an in-game tag audit
  (`.claude/skills/bedrock-blocks/scripts/tag_inventory.js` in a DIAG build) to confirm, or an id list in `EXTRA_CUT_IDS`
  (vanilla only, other add-ons' hanging plants would not follow).
- The cut ray sees passable blocks (cobwebs, vines and lichen are passable): `cutTarget` casts with
  `includePassableBlocks: true` (liquids skipped); when that first hit is not cuttable (tall grass, a flower, a torch,
  fire, or a solid block such as stone), the same ray with solid blocks only finds the block behind it, as the
  flamethrower does behind fire. At most 2 block rays per pulse (nothing in reach for the first ray skips the second; a
  cuttable first hit needs no second). Budget: plain pulse <= 2 rays, mob pulse <= 4 + 2 + 1.
- Drops: `setblock … destroy` "as if destroyed by a player" [D]: cobwebs should drop string, vines and glow lichen
  nothing (they need shears), same medium confidence as the leaves.
- Tests: `saw_rules.mjs` (cobweb by the sword tag, another add-on's cobweb, the shears tag alone not, vine and lichen by
  the axe tag, untagged weeping vines not, grass/fern/poppy/wool/torch not), `saw_glue.mjs` (grass, tall grass, a poppy, a
  torch, fire in front of a log: the log is cut, the plant stays, <= 2 rays a pulse; a vine, glow lichen, a cobweb in front
  of a log: cut first; a lone cobweb with one ray a pulse; nothing in reach: one ray). The mock treats cobwebs, glow lichen
  and torches as passable. Mutation check: a solid-only first ray, no second ray, no sword tag each fail a test.

## 19. Gradual pouring (2026-12-05, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Owner decisions 2026-12-05: 60 s of fuel for all three items; pouring is gradual and visible; cans do not stack and are
destroyed when empty; no cooldown sweeps (their categories are per item type, so every Flamethrower in the hotbar swept).

- **Items.** Flamethrower `max_durability` 1200 (was 600), Chainsaw 1200, Fuel Can `durability` 1200 = its fuel, so one
  full can = one full tank of either weapon. Can `max_stack_size` 1 (set explicitly; a durability item stacks to 1 anyway).
  `minecraft:cooldown` removed from all three: it existed only for the sweeps (the Fuel Can latch never used it; the
  Grenade's own cooldown is untouched). The `okw:fuel_can` component now only zeroes durability damage on a punch, like
  `okw:fuel_weapon`. The can recipe's result is a fresh item (damage 0 = full); nothing to change.
- **Rate.** `POUR_PER_TICK` 30 (fuel_rules.js; 1200 / 40 ticks): a full tank in 2 s, a partial fill proportionally
  shorter, the last tick moves only what the tank misses or the can holds.
- **Fuel Can pour** (mode `pour`). Hold use with a can: the target is the emptiest hotbar weapon at the start
  (`pickRefuelTarget`, unchanged) and stays locked even if another weapon becomes emptier. Stops when the weapon is full
  (ignite sound + smoke puff), when the can is empty (the can is removed from its slot with `random.break`), or on
  release / slot switch / Q / death. Releasing keeps what was poured: the weapon keeps it, the can loses it. A partial can
  is never refilled. Nothing in the hotbar needs fuel: the use is refused with the rate-limited click, as before. The can
  is not a weapon: it pours under water. Creative pours without draining the can.
- **Reload** (mode `reload`, the main route). Holding an empty weapon with cans anywhere in the inventory pours into the
  held weapon from the emptiest can first (`pickSourceCan`: highest damage fraction with fuel left, tie -> lowest slot), so
  partial cans get used up. A can that runs dry is removed (`random.break`) and the reload goes on from the next emptiest
  can (decision: continuing is what a player holding the button expects; a weapon needs at most 1200 = 40 ticks whatever
  the number of cans). No can left: the reload ends where it is and the weapon keeps the fuel. Full: ignite + puff. A
  weapon with some fuel fires on the next press (a reload only starts on an empty tank). Under water a reload ends like a
  use (fizz, pending pour written, blink). Creative: fills, takes nothing.
- **Writes.** `POUR_WRITE_EVERY` 5: both bars (weapon and can) are written together every 5 ticks and once when the pour
  ends (full, can empty, release). The fuel moved since the last write is in flight; the glue reads both slots before
  writing either, so the two bars always show the same transfer, and a Q-dropped weapon or can carries only the last write
  (nothing leaks or doubles). Cost: a full pour is 8 writes of 2 items (2 `getItem` + 2 `setItem` per write, 0.4
  `setItem` per tick per pouring player), plus one 36-slot inventory scan at a reload's start and one per can that runs
  dry; no per-tick inventory work. Writes do not interrupt a use (owner-verified for the held weapon; the held can is
  the same mechanism, [U] in game).
- **use_duration and one pour per press.** The can's `use_duration` is 3600 s like the weapons', not 2.0 s. Options
  weighed: (a) 2.0 s native completion fits a full pour exactly, but a completed use is re-fired by the engine while the
  button is held (the latch with an unmeasured repeat gap, section 15), the completion tick and the script's 40th pour
  tick can be off by one, a partial fill ends before the use does (the latch is needed even then), and a reload from
  several cans cannot use it at all; (b) a use that never completes, ended by script: the session goes `idle` after the
  pour and stays so until the engine's release/stop event, so one press is one pour with no timing guess. Chosen (b): the
  latch (`CAN_REPEAT_GAP_TICKS`, `newLatch`...) and the `playerHotbarSelectedSlotChange` subscription are gone. Cost: a
  player who keeps holding after the pour keeps the 0.5 slowdown until release, as after a finished reload; the slot blink
  could end it, not done (it flickers the hotbar).
- **Crafting-grid combining of cans** (owner question 2026-12-05, exploration only): see the hand-over and
  `.claude/skills/bedrock-items/references/hold-use-items.md`; two partial cans combine in the grid like two weapons
  (`minecraft:durability` alone enables it, plus a 5 % bonus); a weapon recipe accepts a partial can and gives a full
  weapon. Both are open owner decisions; the second is kept as a known limitation (owner 2026-12-05; wiki record
  `okw:fuel_can/recipe_ignores_fuel`).
- **Removed.** `RELOAD_TICKS`, `REFUEL_TICKS`, `RELOAD_CATEGORY`, `CAN_CATEGORY`, `CAN_REPEAT_GAP_TICKS`, the latch,
  `refuelStillValid`, `onCompleteUse` on the can, every `startItemCooldown` call.
- Tests: `fuel_rules.mjs` (rate, cadence, both bars per write, partial fill, can dry, release pending, Creative, reload
  from one can to the next and without one, source can choice, reload under water), `fuel_glue.mjs` (pour into the
  emptiest hotbar weapon at the write cadence with 2 setItem per write, target locked, one pour per press, dry can
  destroyed with its sound, release / Q / slot switch keep a consistent transfer, full weapon refused, reload from the
  emptiest can on to the next, release mid-reload, Creative, under water, no cooldown call anywhere). Mutation check
  (`temp/fuel-pour/mutate.py`): rate 40, write every tick, fullest can first, no idle at full, overfill, empty can kept,
  no next can, release losing the pour, a can that never pays, a cooldown call, pouring again after full each fail a test.

## 20. Tags and families, louder pour (2026-12-05/06, Bedrock 1.26.65, Script API 2.8.0; owner check pending)

Owner rule 2026-12-05: identify blocks and mobs by tags or families wherever one exists, so other add-ons' content works.

- **Leaves burn by tag.** (Superseded 2026-12-06 by section 21: `flammability.js` is deleted; leaves burn by the engine's
  own fire rules like every block.) `flammability.js` dropped the `_leaves` name pattern: `describeBlock` reads
  `block.hasTag("minecraft:leaves")` (`LEAVES_TAG`) for a vanilla id that matched nothing else, and `tagOdds` accepts
  `minecraft:leaves` as well as the bare `leaves` for custom blocks; odds 30 either way. Source: the 1.26.50+ vanilla tree
  features replace `query.any_tag('minecraft:leaves')` (35 uses) where older ones listed every leaf id, and the chainsaw
  already cuts by this tag (`saw_rules.js` `CUT_TAGS`). The tag read is cached per type with the rest of the description,
  so it costs one `hasTag` per block type per world load. Leaf litter keeps its own id entry (60).
  [U] the script read of the tag on vanilla leaves is not yet seen in game (same as the chainsaw).
- **Creepers by family.** `flame_rules.js` `CREEPER_QUERY = { families: ["creeper"] }`; `hurtMobs` calls
  `entity.matches(CREEPER_QUERY)` (one native call per hurt mob, at most 8 per damage pulse; cheaper than
  `getComponent("minecraft:type_family").hasTypeFamily`, which is a component read plus a call). Vanilla creeper.json has
  type_family `creeper, monster, mob`. A creeper-family mob from another add-on may lack `minecraft:start_exploding_forced`;
  the 2.8.0 typings say triggerEvent then throws, so the call is wrapped in try/catch and such a mob is only hurt and
  burnt (it is still remembered by `primeOnce`, so it is tried once per 2 s, not every pulse).
- **Fuel recipe.** A weapon recipe takes a Fuel Can by item id and cannot see its fuel, so a nearly empty can gives a
  weapon with a full tank. Owner: keep it, as a known limitation (wiki `okw:fuel_can/recipe_ignores_fuel`).
- **Pour sound.** Owner 2026-12-06: pouring works, "the pour sound is kind of quiet". The pour start is now `okw.fuel.pour`
  through `playDef` (the user hears `okw.fuel.pour.self`, is3D:false; others within 24 hear the 3D id at the head), with
  vanilla's `sounds/bucket/fill_lava1-3` at volume 2.0 (vanilla `bucket.fill_lava`: volume 1.0, category `bucket`);
  `fire.ignite` and `random.break` unchanged. Details and the [U] on volume above 1.0: `docs/AUDIO.md`, Pouring.
- **Open: custom plants (owner question 2026-12-05, research only).** (Decided 2026-12-06 by section 21: every block,
  custom plants included, takes fire in the face cell; custom blocks are never replaced.) Custom blocks without a `wood`/`log`/leaves tag
  never burn directly: Lothlorien's flowers, golden fern, chrysalis, elven rope and leaf carpet (catch 60 / destroy 100,
  collision false) stop the ray, describe as nothing, and shield the block behind them; they burn only when a fire lit
  elsewhere spreads to them natively. Lothlorien's `wood`-tagged doors, trapdoors, buttons and plates (not flammable) get
  a fire beside them at odds 5 that burns out. 2.8.0-2.12 beta cannot read flammability, `isSolid` is beta, vanilla has
  no plant tag. Recommended: an unknown custom passable block (two rays, passable-included vs solid-only, cached per
  type) gets a fixed roll (60) and a real fire in the hit-face air cell, never replacing it; the engine's own
  `minecraft:flammable` then burns it or lets the fire die. Covers other add-ons' plants, no list, no tag, no budget
  change, D2 untouched. Owner picks: also a top-face fire on unknown custom solid blocks (softens D2)? A shared
  `teliendan:*` tag convention is not recommended (our mods only). In-game checks then: elanor from the side and above,
  phial light and a mallorn pressure plate unharmed, hanging elven rope, a flower no longer shielding a log.
- Tests: `ignite_rules.mjs` (no leaf id by name; every vanilla `_leaves` id by its tag; custom `minecraft:leaves` and bare
  `leaves`; a leaf name without the tag never burns; leaf litter 60), `ignite_glue.mjs` (a custom and a vanilla wall with
  the tag catch, an untagged lookalike does not), `flame_rules.mjs` (family query, vanilla creeper.json family and event),
  `flame_glue.mjs` (another add-on's creeper primed, one without the event hurt and burnt with no error, a zombie and a
  creeper-named mob without the family not primed), `flame_budget.mjs` (<= 8 `matches` per damage pulse, bound 53),
  `fuel_glue.mjs` (the user hears `okw.fuel.pour.self`, a nearby player the 3D id at the head). Mutation check: creeper by
  id, triggerEvent unguarded, leaves tag not read on vanilla ids, `tagOdds` without `minecraft:leaves` each fail a test.

## 21. Ignition like flint and steel (2026-12-06, Bedrock 1.26.65, Script API 2.8.0; owner-tested 2026-12-06)

Owner decision 2026-12-06: variant 1, real fire like flint and steel, "I like the simplification and agree with every
point". D2 ("plain stone never catches") is reversed. Fiction: a stream of burning fuel that splashes and keeps burning
where it lands. Supersedes the roll and odds table of sections 3 and 13, the obsidian kind of section 17 and the leaves tag
and the custom-plant question of section 20.

**The rule (`flame_rules.js` `hitKind`, `fireFor`, `cellTakesFire`, `faceTakesFire`; glue `flame_weapon.js`
`igniteBlocks`/`apply`).**
- Each distinct block a ray hits rolls `IGNITE_CHANCE` = 0.15 per pulse (a side ray that hits the same block as the ray
  before rolls with it once); the first success that passes the gates places, then the pulse is done (at most one
  placement). Campfires, candles and TNT do not roll.
- Kinds by type id, string checks only: `tnt`, `campfire` (campfire, soul campfire), `candle` (candles, candle cakes) and
  `surface` (everything else: vanilla or add-on, plants included). A surface hit puts the fire into the cell on the hit
  face, the cell the ray came through; the hit block is never replaced. No block list remains.
- Plants (owner 2026-12-06, second round: "We did this so we could drop the list of blocks... so let's drop the flower and
  grass lists"): the vanilla plant list and its replace-in-own-cell rule are gone; grass and flowers take the fire in front
  of them, like other add-ons' plants, and the engine burns them from there. A plant in the face cell (only reachable
  behind a fire, where the solid-only ray skips it) blocks the fire.
- Soul fire on the Up face of `minecraft:soul_sand` and `minecraft:soul_soil`, by id: vanilla's
  `minecraft:soul_fire_base_blocks` appears only as an item tag in the soul torch and soul campfire recipes, not as a known
  block tag (the runtime tag database is still a placeholder). Netherrack and magma get plain fire.
- Gates unchanged: the setting, Adventure/Spectator, `doFireTick`; the face cell must be air; never into liquid or a
  waterlogged cell; a waterlogged hit block takes nothing; rain with sky access; never in the cell beside the user
  (`tooCloseToBody`); a ray that hits fire looks behind it (`castRay`), so a burning cell is not lit twice.
- Melting is independent: ice in the sights also gets a fire in front and still melts on its timer.

**The chance.** First 0.25 (my choice, ~1 s on one block). Owner 2026-12-06 after the game test: "It catches a lot, probably
because many blocks are hit. We should lower the chance a bit. Maybe 20%? 15%?" Now 0.15: one block in the sights lights
after 6.7 pulses = 1.7 s on average (48 % within 1 s, 73 % within 2 s); on a wall the spinning side rays usually land on one
or two more blocks, each with its own chance: 28 % per pulse for two blocks (0.9 s), 39 % for three (0.65 s); a tap lights
a block about 1 time in 7. Not scaled by difficulty: flint and steel ignores it, and the engine's own spread already reads
it. One constant to tune in game.

**Guard point.** `faceTakesFire(face)` returns true for every face; no guard is needed, because the engine drops a side fire
with nothing to burn by itself [V, below]. A guard would be that one line (`face === "Up"`).

**Deleted.** `flammability.js` (odds table, name patterns, `tagOdds`, `INFINIBURN`, `EXTRA_ODDS`, the type cache, the leaves tag
read, the plant list), `checkChance`, `pulseChance`, `SPEED`, `CHECKS_PER_PULSE`, `DIFFICULTY_VALUE`, the `obsidian`,
`infiniburn` and `plant` kinds, `fireTargetKind`/`isReplacedPlant` (now `cellTakesFire`: air only); the wiki coverage row
for `flammability.js`.

**Budget.** Same rays (3 + <= 3 behind fire + 1 jet); per ray whose roll succeeds <= 1 face-cell read; <= 1 placement. No
`hasTag` any more (the per-type tag read is gone, `flame_budget.mjs` asserts zero). A cell read now follows a success on any
block, not only on flammable ones, so a pulse on stone reads and places where it did nothing before; the worst case is
unchanged.

**Owner game test (2026-12-06, 1.26.65), all [V]:**
- Stone wall: no fire appears: the engine drops a script-placed side fire that has nothing to burn at once.
- Stone floor: the fire burns out by itself.
- Lothlorien flowers and elven rope (custom blocks with `minecraft:flammable`): the fire lands in front of them, and they
  catch and burn.
- Soul sand gives blue soul fire, netherrack keeps burning, the Nether portal lights.
- Campfire, candle and TNT react at once; the water, rain and setting gates work; fire spreads by itself near wood
  (intended).
- Then the chance was lowered to 0.15 and the plant list dropped (both not yet seen in game).

**Tests.** `ignite_rules.mjs` (chance and feel numbers, seeded rate, kinds incl. vanilla plants and add-on ids as surfaces,
soul fire top only, every face, gating, air-only face cell), `ignite_glue.mjs` (stone side, top and bottom face; netherrack
side, obsidian, crying obsidian, an add-on block, planks, a door; failed and edge rolls; one roll per block; grass, a poppy and
an add-on flower kept with the fire in front, from the side and above; a plant in the face cell behind fire blocks it; soul
fire on soul sand and soul soil tops, plain on the side and on netherrack; water, sunk TNT, waterlogged cell and block,
rain/roof/other dimension, beside the user; campfire, soul campfire, candle, candle cake, TNT instant, lit ones untouched;
setting, `doFireTick`, Adventure for stone and TNT; reach 4; through fire, no second fire in a burning cell; ice fire + melt;
one placement per pulse, no cell twice), `portal_glue.mjs` (fire in a frame's opening, rolls like any block, any face, the
End, occupied cells, gates), `melt_glue.mjs` (rolls fail there: melting only), `flame_budget.mjs` (worst case: every roll
succeeds, every face cell burning; <= 4 `getBlock`, no `hasTag`). Mutation check (`temp/overkill_weapons/flame-ignite/mutate.py`):
chance 0.05, chance back to 0.25, top face only, vanilla plants replaced, add-on blocks replaced, a plant in the face cell
replaced, no soul fire, soul fire on every face, several placements per pulse, no liquid/rain gate, fire beside the user,
waterlogged hit block burning, extras rolling, two rays rolling one block twice, `doFireTick` ignored, no look behind fire,
an occupied face cell taking fire, TNT not primed: each fails a test.
