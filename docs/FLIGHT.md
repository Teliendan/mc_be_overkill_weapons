# Grenade: item and flight

Counterparts: snowball (flight), TNT (blast: [BLAST.md](BLAST.md)). Open check on 1.26.70: [TODO.md](TODO.md).

## Item

- `tel_overkill:grenade`: native `minecraft:throwable` + `minecraft:projectile` (so dispensers work), stack 16, custom cooldown 0.5 s,
  one used per throw in Survival. Recipe: copper nuggets in a plus around gunpowder. No custom launch script.
- Not copied from vanilla: snowball blaze damage, snow crafting, wind-charge door toggling, TNT priming.

## Flight

Owner: drop snowball parity; the grenade flies well past the thrower's feet but slowly enough to watch. No fuse.

- Entity `tel_overkill:grenade_projectile` (not spawnable, family `projectile`, no own family: the exact type id selects it): `power` 1.0,
  `gravity` 0.035, `angle_offset` -10 (10 degrees above the crosshair; vanilla potions -20), `isolated_physics: true`.
- Entity and item formats are 1.26.70. `multiple_targets`, `impact_damage` and `should_bounce` are not set, so they take the
  1.26.70 defaults; flight and contact on 1.26.70 were not seen yet (`bedrock-modding` 07-projectiles asks for a retest after a bump).
- Look (owner): the flying sprite is `textures/tel/overkill/grenade_thrown` (pin, ring and spoon gone), drawn 1.5x (`scripts.scale`), own
  billboard `animation.tel_overkill.grenade_projectile.billboard` = camera rotation minus `query.body_y_rotation`. Pin-pull sound
  `tel_overkill.grenade.pin` on launch ([AUDIO.md](AUDIO.md)), skipped for a launched grenade: the Grenade Launcher spawns it with the event
  `tel_overkill:launched`, which sets the synced bool property `tel_overkill:launched`; the trail controller's first state picks `launched` (trail only) or
  `thrown` (trail and pin) [untested: a property may reach the client a frame late, then the pin plays].
- Trail `tel_overkill:grenade_trail`: a looping emitter started by a one-state animation controller; world-space particles stay behind
  the grenade and the client draws them every frame (smoke flipbook tinted yellow-orange, fading to grey).

## Do not repeat

- Power 2.4 (old build) reached snowball distance but was too fast to see. `isolated_physics` omitted means false at older
  formats: extra drag, range about 11 blocks at any pitch; that is why power 2.4 was needed.
- Vanilla `animation.actor.billboard` shows the edge of a custom projectile (its body turns to the flight yaw).
- A script `spawnParticle` trail costs server time at 20 Hz; the client particle is smooth.
- Range numbers from a tick model were estimates; the power-to-speed mapping of a `throwable` was never measured.

## Limits

- The hidden projectile has no display name (`entity.tel_overkill:grenade_projectile.name` is missing from en_US on purpose): it is only the
  flying grenade, the item has a name, scripts use its exact id. This is the one documented verifier exception
  (`overkill_weapons_bp/verification_exceptions.json`); a new unnamed entity still warns.
- Nothing persists an impact: a grenade unloaded in the 3-tick window may not explode. Unreachable (owner): the thrower keeps the
  area loaded. Not a wiki limitation.
- A deferred idea: a custom throw sound needs an RP sound for the item; a feature request, not a fix.
