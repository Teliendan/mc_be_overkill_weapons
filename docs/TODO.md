# Overkill Weapons status

Release blockers: none known. No open build work except the owner's deferred enchantment decision.

## Open in-game checks (only the game can settle them)

| Check | How | Why open |
|---|---|---|
| Grenade on 1.26.70 (owner will test again) | Throw: arc, contact with a mob, dispenser launch, one blast | The entity moved to format 1.26.70; `multiple_targets`, `impact_damage`, `should_bounce` are not set, so defaults changed unseen ([FLIGHT.md](FLIGHT.md)) |
| Tablet performance | Diag build on the weakest device, two users, Flamethrower jet beside a Chainsaw cutting; no hitch from the particles. `mods.json` has no `diag` entry for this mod yet | Never measured |
| Touch use vs mining | Long-press use of the weapons on a touch device | No touch device yet |
| Multiplayer sounds | A second player hears the weapon sounds at the user's head (3D ids), not the user's `.self` twins ([AUDIO.md](AUDIO.md)) | One player only so far |
| Not yet seen | Grenade going off in the jet; Frostbite ice balls and llama spit burning; fire-immune mobs ignoring the flame; leaves, cobwebs, vines dropping what a bare hand gets; the wet-sponge steam puff; the pour sound at definition volume 2.0 | Offline or by-ear only |
| Weapons Manual | Layout, tapping the tabs and scrolling on the tablet | Everything else seen in game on PC ([MANUAL.md](MANUAL.md)) |
| Grenade Launcher | Switch at the click (no shot while still held), loading motion, sounds, icon green, range: [grenade_launcher.md](design/grenade_launcher.md) section 8 | Core confirmed in game; second pass not seen |
| Charging Station note block | Place a note block on top: iron xylophone | Not heard yet ([railgun.md](design/railgun.md)) |

## Known issues and limits

- Under water the hotbar selection flickers (the use is ended by a slot blink); a weapon recipe ignores the can's fuel; a torch or button on
  the Charging Station's gun face overlaps the gun ([weapons.md](design/weapons.md), [railgun.md](design/railgun.md)).
- The chain spins and the weapon tilts on an empty tank (the client cannot know).

## Later

- Enchantments (D4): owner deferred ("they look already quite powerful"); proposal in [weapons.md](design/weapons.md) section 5.
- An underwater weapon; a custom grenade throw sound ([FLIGHT.md](FLIGHT.md)).
