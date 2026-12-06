# Grenade blast

Final design, accepted by the owner on 2026-10-26 (Bedrock 1.26.52, Script API 2.8.0).
Commits: grenade `a723775` (scripted damage) and the cleanup commit after it.

## Design

Goal (owner): the thrower is the attacker for **every** add-on, including other developers'
packs, and for vanilla mechanics such as XP and mob retaliation. A workaround inside one
consumer pack is not enough.

1. On the first hit event, copy the event location, dimension and `source` (the thrower).
   Block hits are traced along `hitVector` onto the struck face plane, then moved 0.05
   blocks outside it. Later hit events for the same grenade are ignored.
2. Next tick: stop the grenade and teleport it to that point.
3. Three ticks later (the client draws the projectile behind its real position; exploding
   at once looked like a mid-air blast): spawn the green poof, then:
   - `damageAround()` damages every entity within 6 blocks except items, XP orbs and
     grenades (owner: items on the ground survive). Vanilla falloff:
     `impact = (1 - distance / 6) * exposure`, `damage = (impact^2 + impact) / 2 * 7 * 6 + 1`
     (43 at the centre). Exposure is the share of three rays (feet, middle, head) that no
     solid block stops; vanilla samples a grid over the collision box. Each ray is a step-limited
     block ray judged by its exact distance (`ray_reach.js` `blockBefore`: a plain `maxDistance` stops short on
     diagonals, Mojira MCPE-237014 and MCPE-183984; `faceLocation` is wrong at negative coordinates, MCPE-223452;
     commit `0e3798f`, owner-verified 1.26.65, 2026-12-05).
   - Each hit is `applyDamage(amount, { cause: entityExplosion, damagingEntity })` naming the
     thrower; the thrower's own damage carries no attacker. A dispenser grenade, or one whose
     thrower has left, names the grenade; with both gone there is no attacker.
   - `triggerEvent("okw:detonate")` adds `minecraft:explode` (power 2 since 0.10.1, was 3; `damage_scaling` 0, no
     block breaking or fire, underwater-proof, fuse 0): sound, particles and knockback. The
     engine then removes the grenade.

4. Budget (owner decision 2026-11-21, performance audit G1): the entities in range are queried once,
   sorted closest first and handled at most 16 per step (about 48 raycasts). The first step runs in the
   three-tick callback itself, so a normal fight behaves as before; a packed farm's far mobs are hit one or
   two ticks later by a `system.runJob`, and `okw:detonate` fires after the last step (the grenade stays valid
   as the fallback attacker). Entities that died meanwhile are skipped; the attacker is re-resolved per step.
   Worst single call on 200 mobs: 600 raycasts / 200 damage calls before, 48 / 16 after (counting mock).
   Owner accepted it without a game check on 2026-11-21 (Bedrock 1.26.63).

## Block damage setting

Owner decisions 2026-11-30; accepted in game by the owner the same day (Bedrock 1.26.65). Commit: grenade `ef2541d`.

- World pack setting `okw:block_damage` (toggle "Grenade explosions break blocks", default off). The BP
  manifest moved to format 3 for it (`bedrock-modding` reference 24). Read through `world.getPackSettings()`
  at each detonation; anything but `true` keeps the default.
- Off: `okw:detonate` (power 2 since 0.10.1, no blocks).
- On: `okw:detonate_blocks` adds `okw:exploding_blocks`: power 2, `breaks_blocks`, `damage_scaling` 0, no fire;
  `allow_underwater` and `destroy_affected_by_griefing` left at their defaults (false), as vanilla TNT.
  The scripted damage is unchanged (still 6 blocks).
- Power 2: weaker and shorter than TNT (4) and creeper (3), stronger than a
  ghast fireball (1). Estimated from the vanilla ray rule, not measured: dirt/sand craters about 3 wide and
  1-2 deep, one layer of planks near the impact, at most the 1-3 stone blocks touching it, nothing from
  obsidian. The game check matched this. Power 1.5 (no stone at all, barely a dent) and power 3 capped by `max_resistance` (creeper-size
  craters) were rejected.
- One explosion, not a second block-only blast (owner: keep it simple). Until 0.10.1 the harmless blast was
  power 3, so knockback reached 6 blocks with the setting off and 4 with it on. Owner 2026-12-06: the push must
  not change with the setting, and 4 blocks is enough: both blasts are now power 2 (knockback 4), while the
  scripted damage still reaches 6.
- Water (owner: match TNT): if the blast centre's block is liquid or waterlogged, the script triggers the
  harmless underwater-proof `okw:detonate` instead, so underwater fights behave exactly as with the setting off.
- Mob griefing ignored, like TNT (`destroy_affected_by_griefing` false).
- Game check (owner, 2026-11-30, 1.26.65): the setting appears and the pack stays in the list; blocks break
  as estimated; nothing breaks underwater, and underwater blasts still kill fish; items on the ground survive;
  only some broken blocks drop (explosion decay). Owner: acceptable either way.

Tests: `tests/block_damage.mjs`, `tests/impact_timing.mjs`, `tests/blast_damage.mjs`, `tests/blast_budget.mjs`.

## What worked and what did not (do not repeat)

All in game on 1.26.52, 2026-10-25/26, read with a temporary probe that logged the
`damageSource` of every explosion hit (removed after the test).

| Route | Attacker other packs see | Result |
| --- | --- | --- |
| `createExplosion`, source = thrower (original build) | thrower | **damages no mobs at all**; thrower not hurt either |
| `createExplosion`, source = grenade | `okw:grenade_projectile`, no projectile | damage OK, thrower hurt, no credit |
| Native `minecraft:explode` on the grenade (vanilla fireball pattern: an event adds the group, fuse 0) | `okw:grenade_projectile`, no projectile | same as above: the engine does not resolve a projectile's owner for explosions |
| Harmless native explosion + script `applyDamage` naming the thrower | thrower | **works** (owner accepted) |

- `ExplosionOptions` has only `source`; there is no separate attacker field.
- A consumer-side lookup (Lothlorien read the grenade's `minecraft:projectile` owner) was a
  stopgap; it was removed once the blast itself named the thrower.
- The 2026-10-25 report "nearby blazes and skeletons hardly take damage" was the
  player-sourced blast, not exposure shielding at the block face.
- The 0.05-block face offset and the `hitVector` trace stay: a blast origin exactly on a solid
  surface, and hit locations short of the face on steep falls, both looked wrong.

## Limits

- Exposure is approximated by three rays, not vanilla's grid, so partial cover is coarser.
- Nothing persists an impact: a grenade unloaded in the 3-tick window may not explode. Closed as unreachable (owner, 2026-11-22): the thrower keeps the area loaded and the blast follows the impact by about 4 ticks; not a wiki limitation.
