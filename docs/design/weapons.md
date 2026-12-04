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

- **Flamethrower**: 3-block flame cone; burns and damages mobs (fire cause, attacker = user); ignites blocks through
  the vanilla fire-spread roll per tick of exposure, governed by a new world setting (default on).
- **Chainsaw**: vanilla axe reach (5.2 from the eye, section 16); damages mobs (melee cause) and cuts wood-type blocks (axe-destructible blocks with the
  `wood`/`log` tag, containers excluded) one at a time with vanilla drops; no dirt/stone.
- The biggest unknowns (touch long-press, writing durability during use, crafting with a damaged weapon) get a
  throw-away spike (M0) before any real build.

## 2. Shared fuel system

### Items

| Item | Id (proposal) | Components (proposal) |
|---|---|---|
| Fuel can | `okw:fuel_can` ("Fuel Can"; alt "Blaze Fuel Can") | stack 16, `menu_category` items; no use, no `fuel` component (blaze powder is not furnace fuel either) |
| Flamethrower | `okw:flamethrower` | stack 1, `durability` max 600, `use_modifiers` {use_duration 3600, movement_modifier 0.7}, `hand_equipped`, custom component `okw:fuel_weapon`; no `enchantable`, `repairable`, `digger`, `damage` |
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

### Ignition: the vanilla "catch fire" roll (world setting `okw:flamethrower_fire`, toggle, default on)

Owner 2026-12-03: use vanilla fire mechanics. The engine has no "try to ignite" call, so the flame acts as a fresh
(age 0) vanilla fire beside every block it hits and rolls vanilla's spread chance for it, once per tick of exposure:
a pulse every 5 ticks rolls 5 checks (`1 - (1-p)^5`, same odds, a fifth of the cost). No per-block memory.

- Per-check chance `p`: vanilla spread formula `k = (igniteOdds + 40 + difficulty*7) / (age + 30)`, chance
  `(k+1)/100` for an adjacent cell (Java formula from memory and minecraft.wiki "Fire"; Bedrock's exact formula and
  its check rate: section 13 [A]). Rough feel at Normal: planks ~2 %/check (mean ~2.5 s of steady aim), wool
  ~3 % (~1.7 s), grass ~4 % (~1.2 s); a 0.25 s tap lights planks about 1 time in 10. Overall speed is tuned in game
  with one multiplier; the ratios stay vanilla.
- Ignite odds table: a pure `flammability.js` map (vanilla Fire table, id patterns `_log`, `_planks`, `_wool`...),
  tested against `vanilla_item_ids.txt`; 2.8.0 cannot read flammability, so custom blocks count by tags (`wood`/`log`
  -> 5, `leaves` -> 30), else non-flammable.
- Non-flammable surface (D2, owner: same vanilla-based design): vanilla fire cannot spread onto it, so the flame only
  lights it on the infiniburn blocks (netherrack, magma, soul sand/soil -> soul fire), as flint and steel would; plain
  stone never catches.
- Placing fire: `minecraft:fire` in the air cell on the hit face (a flammable plant is replaced); from then on vanilla
  fire burns, spreads and dies by its own rules.
- Flint-and-steel extras (D8, yes): campfires, candles lit; TNT primed on a successful roll. All behind the setting.
- Gating: setting off, Adventure, `doFireTick` false (D1), waterlogged/liquid cell, rain with sky access -> no roll.

## 4. Chainsaw

- Every 2 ticks per user: one ray (`player.getBlockFromViewDirection`, maxDistance 2.5 from the eye ≈ 2 blocks in
  front of the body, passable blocks excluded) finds the target. (Reach 5.2 since section 16.)
- **Cuttable rule** (owner 2026-12-03, superseded the same day: "it should work like an axe, chests too"): every block
  tagged `minecraft:is_axe_item_destructible`, nothing else; vanilla blocks rely on the same runtime tag (owner: "let's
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
  LOS ray each, `applyDamage(6, {cause: entityAttack, damagingEntity: user})`.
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
| Flamethrower tank | 600 = 30 s of spraying | ~60 damage pulses per tank |
| Chainsaw tank | 1200 = 60 s | ~150 blocks at 0.4 s: a few trees per tank with aiming slack |
| Drain | 1 per tick held (Survival/Adventure); none in Creative | Vanilla tools lose no durability in Creative |
| Flamethrower damage | proposal 7 (fire) per 0.5 s + burn 1 HP/s (~15 DPS per target, up to 8) — was 3 | ~7 DPS per target, up to 8 targets in a 3-block cone. Fire charge ~5 + ~5 s burn per shot; Fire Aspect II sword 7 + 8 s burn per click (wiki values recalled, re-read in M2) |
| Chainsaw damage | proposal 8 (melee) per 0.5 s = 16 DPS, up to 4 targets, 2 blocks — was 6 | = iron-axe hit at the hurt-immunity rate (Bedrock axes 4/5/6/7/8 [D, wiki "Axe"]), hands-free and multi-target |
| Cut time | 8 ticks per block | Log: diamond axe 0.4 s, iron 0.5 s, netherite 0.35 s [D, wiki "Axe"] |
| Ignition | thresholds in section 3 | Scaled by vanilla ignite odds |
| Slowdown | `movement_modifier` 0.7 / 0.6 (owner) | Eating 0.35, Miruvor 0.5; no icon, ends on release |
| Reload | 2.0 s hold, 1 can | Crossbow load 1.25 s; a deliberate pause in a fight |

## 6. Performance budget (target: the tablet)

Work does not grow with the world: one session per user, per pulse a fixed number of rays and one capped entity query.
By the rule in `bedrock-scripting` performance.md ("a per-player interval … keep it simple, no jobs") no job is needed;
a counting-mock budget test still pins the caps.

| Per active user | Every tick | Flame pulse (5 t) | Flame damage (10 t) | Chainsaw (2 t / 10 t) |
|---|---|---|---|---|
| Native reads | 2 (slot index, item type) | 3 block rays + <= 1 cell read | 1 `getEntities` (closest 8) + <= 8 LOS rays | 1 ray / 1 query + <= 4 rays |
| Writes | fuel every 20 t | <= 1 fire placement | <= 8 `applyDamage` + `setOnFire` | <= 1 `setblock` per 8 t / <= 4 `applyDamage` |
| Effects | - | 1 `spawnParticle` | - | 1 `spawnParticle` |

- Worst single callback (flamethrower damage pulse): ~22 native calls, all cheap. Pulses are staggered by player index;
  10 users average ~30 calls per tick. The interval exists only while someone holds use.
- Ignition keeps no per-block state: no map, no sweep, no block timers, no saved data.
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
- D2 Non-flammable surfaces: vanilla-based roll (section 3); only infiniburn blocks catch, as with flint and steel.
- D3 Reload: hold use 2 s on an empty tank with a can in the inventory. Refuel crafting removed by the owner
  2026-12-04 (the recipe book hid the build recipe behind the refuel one). Owner 2026-12-04 (M1b check): the sweep
  shows only on the reloading weapon (own category per weapon), the bar does not fill during a reload, and holding use
  with a Fuel Can refills the emptiest hotbar weapon (new route, built M1c). Grindstone merging and crafting-grid
  repair of two damaged copies (owner-verified on the flamethrower, 2026-12-04) stay accepted known limits: a merge
  costs a whole second weapon.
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

**Ignition.** Gating once per pulse: setting `okw:flamethrower_fire` (manifest toggle, default on, treated as on when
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

**The fire formula (source and solidity).** Per check, vanilla fire in an air cell beside a flammable block catches with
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
with the first loop tick): the session stalls (`submerge`: mode "idle", like a tank that ran dry): no drain, no pulses, one
fizz, unwritten drain is written; a stalled reload clears its sweep and consumes nothing. The player must release and press
again after surfacing. Up to 4 ticks of flame can still run before the check notices. The Fuel Can is not a weapon and works
under water.

**Fuel Can: one fill per press (task 7).** The engine re-fires the use while the button is held and a completed native use has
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

**Chainsaw: one reach (owner: the larger of axe mining and sword attack, for both).** `REACH = 5.2` (was 2.5): the block ray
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

**Open (owner check).** Is `getHeadLocation()` (and so the engine's view-ray origin) below the camera while sneaking? Probe:
crouch with the Chainsaw and aim along the floor at the far edge of a log 4-5 blocks away; if the saw cuts a nearer block than
the outlined one, the offset is real (Bedrock sneak-camera reports: MCPE-173338 "camera height does not match sneaking", Won't
Fix 2025; MCPE-167559 crouch aim, fixed 1.19.73). A fix would lift the flame origin by the measured offset while `isSneaking`.
