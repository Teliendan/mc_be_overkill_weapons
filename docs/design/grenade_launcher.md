# Grenade Launcher: design

Design accepted by the owner; built, not yet seen in game ([TODO.md](../TODO.md)). Labels as in [weapons.md](weapons.md): **[in game]**, **[D]** documented, **[A]** assumed.
Range numbers come from a flight model (drag 0.99 per tick [A]), never measured: tune in game.

## 1. Role

Puts the Grenade's blast where an arm cannot throw it. Hand throwing stays the faster, short and risky way (its 0.5 s cooldown stays,
owner); the Railgun stays the exact weapon that needs no ammo.

| | By hand | Launcher | Bow, fully drawn |
|---|---|---|---|
| One shot per | 0.5 s | 1.5 s (1 s loading + 0.5 s recoil) | about 1 s |
| Range, level aim | 15 blocks | 30 | 26 |
| Range, best angle | 25 | 65 | 120 |
| Damage/s at the blast centre | 86 on paper | 29 | 8.5 |

## 2. Loading and firing (owner: single shot, load first, fire with the next use)

- **Empty, hold use 1 s** (slowed): the launcher closes with a clunk and one Grenade leaves the inventory, earliest slot first.
  Released early: nothing loaded, nothing spent. Held on after the clunk: nothing, it never fires in the same press.
- **Loaded, press use**: fires at once, then 0.5 s recoil pause, one cooldown category for all launchers, so a row of loaded
  launchers is no faster than throwing by hand.
- The loaded state survives slot switch, drop and storage; icon and held model show the grenade.
- No Grenade in the inventory: click, no loading. Creative loads the same way and spends nothing.
- Head under water: firing refused with the fizz, like the other weapons (water would stop the grenade inside its own blast) [A].
- No safety distance: a shot at the feet hurts the shooter. No wear, no enchantments (owner).

## 3. Flight and blast

- Same grenade and blast as by hand ([FLIGHT.md](../FLIGHT.md), [BLAST.md](../BLAST.md)), the shooter is the attacker.
- Speed 1.8 blocks per tick, 6 degrees above the crosshair: on the crosshair at 20 blocks, about 2.5 low at 30, 6 low at 40.
- Why not an arrow's 3.0: 2.4 was too fast to see (FLIGHT.md), and beyond 64 blocks (simulation distance 4) a grenade can leave the
  ticking area. Next value to try: 2.5 (about 39 level, 110 at best).

## 4. Recipe, unlocked by a Breeze Rod

| Pattern | Key |
|---|---|
| `III` / `CRR` / `G  ` | I iron ingot, C crossbow, R breeze rod, G gold ingot |

Side view, muzzle right: the barrel on top, under it the crossbow (the vanilla weapon that is loaded first and fired later) and the
wind that drives the grenade, the gold trigger at the rear as on the Railgun. Price 32.5: [pricing.md](pricing.md).
Rejected by the owner: tripwire hook (no other weapon has one), a block of metal (too much). Piston: replaced by the crossbow.

## 5. Build (`launcher_rules.js` rules, `launcher.js` glue)

- Two items carry the state the client draws: `tel_overkill:grenade_launcher` (Creative menu, recipe) and `tel_overkill:grenade_launcher_loaded`
  (menu `none`, `display_name` = the launcher's key). Both: stack 1, `hand_equipped`, `use_modifiers` 3600 s (movement 0.35 loading, 1.0 loaded),
  `minecraft:cooldown` category `tel_overkill:grenade_launcher` with duration 0 (only the script starts it). No durability, `enchantable`, `repairable`.
  A swap keeps the custom name.
- **Loading**: `itemStartUse` on the empty one opens a session (slot) and plays start and middle (10 ticks) by timeouts; no per-tick work.
  At `LOAD_TICKS`, if the session is still open (no release or stop) and the same slot is selected with the empty launcher in it: take one
  Grenade from the earliest stack (none left: click), write the loaded item at once with the button still down, play the click. Writing it
  at the release showed the empty sprite for a moment and a late icon [in game, owner].
- **Latch**: with the button held, the engine restarts the use on the new item [in game, after a shot]. The first `itemStartUse` of the
  loaded launcher within `LATCH_TICKS` after loading is swallowed until its release; with no restart the latch lapses, so the next press fires.
- **Firing**: `itemStartUse` on the loaded one: write the empty item, `startItemCooldown(category, RECOIL_TICKS)`, sound, then
  `spawnEntity(projectile, muzzle, { spawnEvent: "tel_overkill:launched" })`, `owner = player`, `shoot(velocity, { uncertainty: 0 })` [D].
  `main.js` takes the attacker from the hit event's `source`, else from the projectile's `owner`.
- Refusals in `beforeEvents.itemUse`: empty launcher without a Grenade (not Creative) -> click; loaded under water -> fizz; during the recoil -> silent.
- Per loading user: two timeouts, three sounds. Per shot: one spawn, one slot write, one sound. Nothing grows with the world.

## 6. Art and sound

- `tools/make_launcher.py` (regen row `make_launcher`): side view like the other guns, Railgun grip cell and line so its pose fits. Short fat iron
  barrel, copper band and muzzle ring, gunmetal breech with a side window (dark empty, the olive Grenade loaded; in the 16 px icon a brighter green so it reads), leaf sight, breeze-blue gas
  tube under the barrel, wooden grip, gold trigger. Icons empty/loaded 16x16, held 32x32. PBR: iron, copper, gunmetal, gold, wood, breeze rod,
  the Grenade's paint (`tools/pbr_spec.json`).
- Sounds: breech open (iron trapdoor), Grenade in (vault insert), latch (click), shot (wind charge burst), vanilla files under mod ids ([AUDIO.md](../AUDIO.md)). The launched grenade has no pin sound
  ([FLIGHT.md](../FLIGHT.md)). Fired with no arm swing: the sound and the grenade leaving are the feedback.

## 7. Vanilla parity (counterpart: Crossbow)

Kept from the crossbow: load by holding, stays loaded in storage, slowed while loading, ammo from the inventory, Creative needs none.
Left out on purpose: enchantments (Quick Charge, Multishot, Piercing: owner, no enchantments), durability and repair, offhand ammo, firework
ammo, mob use (Pillagers), dispenser use of the launcher (dispensers fire Grenades already), fuel. No rarity colour (the other weapons have none).

## 8. In game

Confirmed by the owner: loading and firing, kills with XP and player-kill drops, friendly fire, the block damage setting, the loaded
launcher dropped and picked up, holding after a shot loads again (accepted). Range: not judged yet (speed 1.8, about 30 blocks level).

Open: the switch at the click with the button still down (the latch: no shot until the button is let go), the loading motion, the new
sounds, the greener Grenade in the loaded icon.

Tests: suite `launcher` (`tests/launcher_rules.mjs`, `tests/launcher_glue.mjs`); `tests/blast_damage.mjs` covers the owner fallback.
