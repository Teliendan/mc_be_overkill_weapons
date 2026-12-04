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
- [ ] M5 budget suite + DIAG on PC and tablet
- [ ] M6 art, real sounds (wire into the SOUNDS tables, design section 15), attachables, wiki texts, README, parity rows, nine-locale review
