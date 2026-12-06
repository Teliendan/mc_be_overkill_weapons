# Backlog: Flamethrower and Chainsaw

Design: [design/weapons.md](design/weapons.md) (living design; section 9 = owner decisions, section 10 = build order).
Grenade: no open items (flight and blast accepted, [flight](FLIGHT.md), [blast](BLAST.md)).

- [x] M0 spike (owner checks, 2026-12-03; results in design section 12)
- [x] M1 fuel, items, recipes, session loop, reload (suite `fuel`; placeholder icons and sounds); done when committed
- [x] M1b owner check (2026-12-04): refuel recipes removed, reload sweep/puff accepted; sweep per weapon and no bar fill requested
- [ ] M1c owner check: per-weapon sweep, empty bar during reload, Fuel Can refill, crafting-grid repair of two damaged weapons (temp/overkill_weapons/m1c-checklist.md)
- [x] M2 flamethrower combat (cone, damage, burning, water): built 2026-12-04, suite `flame`; owner check pending (temp/overkill_weapons/flamethrower-checks.md)
- [x] M3 ignition (vanilla roll, setting `okw:flamethrower_fire`): built 2026-12-04, suite `ignite`; owner check pending (same checklist); design section 13
- [x] M4 chainsaw (cutting, mob hits): built 2026-12-04, suite `saw`; owner check pending (temp/overkill_weapons/chainsaw-checks.md); design section 14
- [x] M4b/M2b owner-test fixes (2026-12-04): chainsaw faceLocation bug + 6-tick cut, flame rays pass through fire, extras instant, reach 4 + no fire beside the user, no use under water, Fuel Can one fill per press, custom jet and sawdust particles, bee loop removed; design section 15; owner check pending (temp/overkill_weapons/test-list-2.md)
- [x] M4c reach fixes (2026-12-04): chainsaw reach 5.2 for blocks and the aimed mob (vanilla axe reach), flame rays see through water, jet tip on the effect's end; design section 16; owner check pending, incl. the crouch eye-offset probe
- [x] Flame extras (2026-12-05): creepers primed like flint and steel, wet sponges dry; design section 18; owner check pending
- [x] M4d vanilla reach per mode (2026-12-05): chainsaw blocks like an axe, mobs like a sword, per game mode and touch vs keyboard/controller (`reachFor`); end of design section 16; owner check pending
- [x] Chainsaw through tall grass (MCPE-191405 workaround), leaves, cobwebs, vines and glow lichen cut by tags (2026-12-05); design section 19; owner check pending
- [x] Weeping, twisting and cave vines: no tag (audit 2026-12-06), cut by an id list, owner pick (design section 19)
- [x] Nether portal lit by flame fire: owner-verified 2026-12-05 (design section 17)
- [x] Gradual pouring (2026-12-05): 60 s tanks and a 1200 fuel bar on the Fuel Can, 30 per tick with both bars every 5 ticks, reload from the emptiest can on to the next, dry cans destroyed, no sweeps, can use 3600 s (no latch); design section 19; owner check pending (M1c's sweep and Fuel Can items are superseded)
- [x] Tags and families (2026-12-05): leaves burn by `minecraft:leaves`, creepers primed by family; recipe fuel kept as a known limitation; pour sound louder (owner 2026-12-06: too quiet); design section 20; owner check pending
- [x] Ignition like flint and steel (2026-12-06, owner: D2 reversed): any block, any face takes real fire at one chance per pulse (0.15 after the owner's game test, ~1.7 s on one block), no block list (plants take the fire in front of them), soul fire on soul sand tops, extras instant, obsidian an ordinary block, `flammability.js` deleted; owner-tested 2026-12-06 (side fires on stone vanish, stone fires burn out, Lothlorien flowers and rope catch); the 0.15 chance and the dropped plant list not yet seen in game; design section 21
- [ ] Owner decision: crafting-grid combining of two partial Fuel Cans gives a 5 % bonus, and a weapon recipe takes a partial can for a full weapon (design section 19; options in the hand-over)
- [ ] M5 budget suite + DIAG on PC and tablet
- [ ] M6 art, real sounds (wire into the SOUNDS tables, design section 15), attachables, wiki texts, README, parity rows, nine-locale review
