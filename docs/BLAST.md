# Grenade blast

Owner goal: the thrower is the attacker for **every** add-on and for vanilla mechanics (XP, mob retaliation); a workaround inside
one consumer pack is not enough. [in game] 1.26.52; block setting [in game] 1.26.65. Flight: [FLIGHT.md](FLIGHT.md).

## Design (`scripts/main.js`)

1. First hit event: copy location, dimension and `source` (the thrower). Block hits are traced along `hitVector` onto the struck
   face plane, then moved 0.05 blocks outside it (a blast origin exactly on a surface, and hit locations short of the face on
   steep falls, both looked wrong). Later hit events of the same grenade are ignored.
2. Next tick: stop the grenade and teleport it to that point.
3. `IMPACT_SETTLE_TICKS` 3 later (the client draws the projectile behind its real position; an instant blast looked mid-air):
   green poof, then `damageAround()`:
   - Every entity within `DAMAGE_RANGE` 6 except items, XP orbs and grenades (owner: items on the ground survive; vanilla
     destroys them). Vanilla falloff: `impact = (1 - distance / 6) * exposure`, `damage = (impact^2 + impact) / 2 * 7 * 6 + 1` (43 at
     the centre). Exposure = share of three rays (feet, middle, head) no solid block stops, so partial cover is coarser than
     vanilla's grid. Rays use `ray_reach.js` `blockBefore` ([weapons.md](design/weapons.md), "Block rays and reach").
   - `applyDamage(amount, { cause: entityExplosion, damagingEntity })` naming the thrower; the thrower's own damage carries no
     attacker. A dispenser grenade, or one whose thrower left, names the grenade; with both gone there is no attacker.
   - `triggerEvent("tel_overkill:detonate")` adds `minecraft:explode` (power 2, `damage_scaling` 0, no block breaking or fire,
     underwater-proof, fuse 0): sound, particles, knockback about 4 blocks. The engine then removes the grenade.
4. Budget (owner): entities in range are queried once, sorted closest first, at most 16 per step (about 48 rays). The first step runs
   in the callback, so a normal fight behaves as before; a packed farm's far mobs are hit one or two ticks later by a
   `system.runJob`; `tel_overkill:detonate` fires after the last step. Dead entities are skipped, the attacker is re-resolved per step.
   200 mobs: 600 rays / 200 damage calls before, 48 / 16 after (counting mock; owner accepted without a game check).

## Block damage setting

World pack setting `tel_overkill:block_damage` (toggle "Grenade explosions break blocks", default off; manifest format 3, `bedrock-modding`
reference 24), read with `world.getPackSettings()` at each detonation; anything but `true` keeps the default.

- Off: `tel_overkill:detonate`. On: `tel_overkill:detonate_blocks` adds group `tel_overkill:exploding_blocks`: power 2, `breaks_blocks`, `damage_scaling` 0, no fire,
  `allow_underwater` and `destroy_affected_by_griefing` at their defaults (false), as TNT. Scripted damage unchanged (6 blocks).
- Power 2 is between ghast fireball (1) and creeper (3), TNT 4. [in game]: dirt/sand craters about 3 wide and 1-2 deep, one layer of
  planks, at most the 1-3 stone blocks touching it, none underwater; items on the ground survive; only some broken blocks drop.
  Rejected: power 1.5 (barely a dent), power 3 capped by `max_resistance` (creeper-size craters).
- One explosion, not a second block-only blast (owner: simple). Both blasts are power 2, so the push does not change with the
  setting (owner: 4 blocks is enough).
- Water (owner: match TNT): a liquid or waterlogged blast centre triggers the harmless `tel_overkill:detonate`, so underwater fights behave
  as with the setting off. Mob griefing is ignored, like TNT.

## Do not repeat (Script API: `ExplosionOptions` has only `source`, no attacker field)

| Route | Attacker other packs see | Result [in game] |
| --- | --- | --- |
| `createExplosion`, source = thrower | thrower | damages no mobs at all, thrower not hurt |
| `createExplosion`, source = grenade | the grenade entity, no projectile | damage OK, thrower hurt, no credit |
| native `minecraft:explode` on the grenade (event adds the group, fuse 0) | the grenade entity, no projectile | same: the engine does not resolve a projectile's owner for explosions |
| harmless native explosion + script `applyDamage` naming the thrower | thrower | works (kept) |

- A consumer-side owner lookup in Lothlorien was a stopgap, removed once the blast named the thrower.
- "Blazes and skeletons hardly take damage" was this player-sourced blast, not exposure at the block face.

Tests: `tests/block_damage.mjs`, `impact_timing.mjs`, `blast_damage.mjs`, `blast_budget.mjs`.
