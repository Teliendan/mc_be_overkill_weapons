# Weapon prices

Read before pricing a new weapon or changing a recipe. Goal (owner): a stronger weapon costs more, and its materials still make
sense as its construction. The weights below are judgement, not game data: good for comparing, not for exact sums.

## 1. Material points

1 point = 1 Iron Ingot, about 10 s of a mid-game player's effort.

| Material | Points | Why |
|---|---|---|
| Copper Ingot | 0.3 | 2-5 raw copper per ore; plentiful, so a recurring use for it is welcome (owner) |
| Redstone Dust | 0.33 | 4-5 per ore, deep |
| Flint / String / Feather | 0.3 / 0.4 / 0.5 | |
| Amethyst Shard | 1 | once a geode is found; the owner finds geodes hard to find |
| Iron Ingot | 1 | the unit |
| Gold Ingot | 2.5 | |
| Gunpowder | 3, up to 6 without a farm | 1 per creeper on average; annoying to get (owner) |
| Blaze Rod | 5 (Blaze Powder 2.5) | 0.5 per blaze on average, player kills only; needs a fortress |
| Breeze Rod | 12 | 1-2 per breeze, but a Trial Chamber has to be found first (Journeyman Cartographer sells a map); later rods are cheaper |
| Diamond | 10 | 1 per ore, deep |
| Netherite Ingot | 110 | 4 scrap at 25, 4 gold |
| One level-30 enchant | about 40 | 3 levels and 3 lapis |

Check a result with Diamond and Blaze Rod at half and double: the conclusion should survive.

## 2. Vanilla yardsticks

Bedrock numbers (minecraft.wiki; no attack cooldown, one hit per 0.5 s of hurt immunity, no sweep). Damage per second on one
unarmoured target. Enchanted prices are rough.

| Weapon | Price | Damage/s | Hit |
|---|---|---|---|
| Iron Sword | 2 | 14 | 7 |
| Diamond Sword | 20 | 16 | 8 |
| Diamond Sword, one table enchant | 60 | 20-26 | |
| Diamond Sword, Sharpness V and the rest | 240 | 28 | 14 |
| Netherite Sword, the same | 400 | 30 | 15 |
| Bow / with Power V and the rest | 1.5 / 200 | 8.5 / 20 | 6-11 / 15-25 |
| Crossbow / Quick Charge III | 3 | 6.75 / 13.5 | 9 |
| Arrow | 0.2 | | |

**Enchantments:** ours take none (D4, [weapons.md](weapons.md) section 5), so compare with both the one-enchant and the maxed
weapon. Price by the level the weapon really reaches on one target, add for crowds and range, take off for a limited tank and for
no Mending, Unbreaking or Looting. If D4 comes, the weapons start below max and these prices need another look.
TNT is no yardstick: its price is for breaking blocks.

## 3. Our prices

| Item | Price | Damage/s | Targets | Player goes after |
|---|---|---|---|---|
| Grenade | 3.1 each | 43 at the centre, 33 at 1 block, 17 at 3; 0.5 s cooldown | all within 6 | creepers |
| Fuel Can | 4.0 = 60 s of either weapon | | | copper, blazes |
| Flamethrower | 20.8 with its can | 14 + burning | 8 | Nether fortress |
| Chainsaw | 28.4 with its can | 16 | 4, and an axe | fortress, diamonds |
| Railgun | 28.9 = 20 shots | 15, as 30 per 2 s | 10 in a line, 64 blocks | diamonds, geode |
| Grenade Launcher | 32.5, then 3.1 a shot | 29 at the centre, one shot per 1.5 s | all within 6, about 65 blocks | Trial Chambers |
| Charging Station | 53.3, then free shots | | | diamonds, geode |

Decisions (owner):

- **Grenade stays cheap**: it is meant to be used, and Gunpowder is the annoying part. Balance it by fire rate, not by price.
- **Flamethrower: 2 Blaze Rods and a gold trigger, no diamond.** Below the Chainsaw because fire-immune mobs (Blaze, Ghast, Wither Skeleton, Magma
  Cube) ignore it. A Block of Copper is too big and heavy for it.
- **Chainsaw: 2 Diamonds**, the tipped chain. One target as a plain Diamond Sword, stronger in a crowd.
- **Not every weapon needs diamonds**: diamond-level power needs a diamond-level price, and each weapon should send the player
  somewhere else (vanilla Trident, Mace and Bow have none).
- **Fuel Can: 5 Copper Ingots and a Blaze Powder is right**: cheaper per kill than arrows, never free.
- **Grenade Launcher: 2 Breeze Rods, no diamond** ([grenade_launcher.md](grenade_launcher.md)). Near the Chainsaw and the Railgun: every shot costs a
  Grenade. Limited by loading time; the hand cooldown stays 0.5 s.
- **Railgun and Charging Station unchanged**: weaker per second than a Power V bow, bigger single hit and pierce. The station is
  the counterpart of the Enchanting Table; it pays off at the second refill compared with crafting new guns.

## 4. Rules for a recipe

- **Crafting new must cost clearly more than refilling.** A weapon recipe ignores its can's fuel, so a nearly empty can plus the
  other parts is a full tank: those parts (Flamethrower 16.8, Chainsaw 24.4) must stay well above a Fuel Can (4.0).
- Count the parts inside parts (the can, Flint and Steel, Spyglass, Iron Chain).
- Ask for a material that has a visible job in the weapon.
- **The grid is the weapon's side view, muzzle right** (owner): barrel or rails to the right, the mechanism at the rear, a gun's gold
  trigger at the bottom rear (Railgun, Grenade Launcher), empty slots where the weapon has nothing.
- A vanilla tool may be a part when its function explains the weapon: Spyglass (scope), Flint and Steel (igniter), Crossbow (load, then fire).
