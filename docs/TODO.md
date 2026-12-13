# Backlog

Grenade: no open items (flight and blast accepted, [flight](FLIGHT.md), [blast](BLAST.md)).
Flamethrower, Chainsaw and Fuel Can: accepted by the owner 2026-12-06 (commit `0e3798f`; final design
[design/weapons.md](design/weapons.md)). Milestones M0-M4, the art, the sounds and the held models are done; history in git.

## Open

- [ ] Railgun and Charging Station ([design/railgun.md](design/railgun.md)): built 2026-12-10, game-tested twice by the
  owner 2026-12-13 (four rounds; art, aim, station display and sounds settled); open: the sparkles next to the beam and
  the item frame sounds in game, then acceptance and scratch cleanup. Brand kit: `overkill_weapons` is missing from the player-readme `kit.json` (check_readme fails).
- [ ] M5 tablet performance check (owner 2026-12-06: after the 0.10.0 release): DIAG build on the weakest device (a friend's tablet), two users holding the weapons,
  Flamethrower jet next to a Chainsaw cutting; expect no hitch and no frame drop from the particles. The mod needs a `diag`
  entry in `mods.json` first. Also try touch use vs mining there (design section 10).
- [ ] Multiplayer sound check with the owner's friend: the second player hears the weapon sounds at the user's head
  (3D ids), never the user's in-ear `.self` twins (docs/AUDIO.md).
- [x] M6 release texts: README and wiki summaries for the Flamethrower, Chainsaw and Fuel Can (2026-12-06, for 0.10.0)
- [ ] Owner decision: enchantments (D4, design section 8). Until decided the weapons are not enchantable.
  Owner 2026-12-06: skipped for now ("they look already quite powerful").
- [x] Two partial Fuel Cans combine in the grid or grindstone with the vanilla 5 % bonus: owner tried it (2026-12-06), kept
- [ ] Brand repo: refresh the Overkill Weapon Pack wiki pages after commit `0e3798f` (and this cleanup).
