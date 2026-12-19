# Grenade Launcher: design

Design accepted by the owner, not built. Labels as in [weapons.md](weapons.md): **[in game]**, **[D]** documented, **[A]** assumed.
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

## 5. Build notes

- Two items, `tel_overkill:grenade_launcher` and `tel_overkill:grenade_launcher_loaded` (same name, not in the Creative menu): the client
  has to see the state for icon and held model.
- `minecraft:shooter` is not used: no documented loaded state for custom items. Script spawns `tel_overkill:grenade_projectile`, sets
  `owner`, calls `EntityProjectileComponent.shoot(velocity)` [D].
- Loading is a hold-use session like the Railgun's charge (`bedrock-items` `hold-use-items.md`).
- The projectile plays the pin sound when it appears; a launched one needs its own sound instead.

Test first, before art and texts:

1. `shoot()` at 1.8: real range, the hit event's `source` is the shooter, the grenade does not hit the shooter.
2. Swapping the item at the clunk while the button is held: does the held press fire it? If so, take the grenade and swap on release.

Look (proposal): short fat barrel, iron and copper, gold trigger, the grenade visible when loaded. Sounds: clunk, launch thump.
