# Backlog

Grenade: no open items (flight and blast accepted, [flight](FLIGHT.md), [blast](BLAST.md)).
Flamethrower, Chainsaw and Fuel Can: accepted by the owner 2026-12-06 (commit `0e3798f`; final design
[design/weapons.md](design/weapons.md)). Milestones M0-M4, the art, the sounds and the held models are done; history in git.

## Open

- [ ] M5 tablet performance check: DIAG build on the weakest device (a friend's tablet), two users holding the weapons,
  Flamethrower jet next to a Chainsaw cutting; expect no hitch and no frame drop from the particles. The mod needs a `diag`
  entry in `mods.json` first. Also try touch use vs mining there (design section 10).
- [ ] Multiplayer sound check with the owner's friend: the second player hears the weapon sounds at the user's head
  (3D ids), never the user's in-ear `.self` twins (docs/AUDIO.md).
- [ ] M6 release texts: README (`player-readme` skill) and the full wiki texts for the Flamethrower, Chainsaw and Fuel
  Can (`player-wiki` skill; today the features carry the obtaining, behaviour and limitation records only).
- [ ] Owner decision: enchantments (D4, design section 8). Until decided the weapons are not enchantable.
- [ ] Owner question (low): two partial Fuel Cans combine in the crafting grid or grindstone with the vanilla 5 % repair
  bonus [D, not tried in game]; keep as a known limitation or block it.
- [ ] Brand repo: refresh the Overkill Weapon Pack wiki pages after commit `0e3798f` (and this cleanup).
