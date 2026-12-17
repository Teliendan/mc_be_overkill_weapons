# Flamethrower (`flame_weapon.js`, `flame_rules.js`)

Fuel, session loop, pouring, under-water stop, block-ray reach and numbers: [weapons.md](weapons.md). Labels as there: **[in game]**, **[D]**, **[A]**.


- Pulse every 5 ticks. Aim origin = `getHeadLocation()` (the camera, also sneaking [in game]); flame origin = head + 0.4 x view.
- **Mobs** every second pulse (10 ticks = the vanilla hurt-immunity window): `getEntities` at origin + 2.0 x view lowered 0.8 (the engine
  measures to the feet), radius 3.4, `closest` 8, excluding items, XP orbs, fireworks, family `projectile`. A mob counts when its feet
  (+0.2), middle or head is within 25 degrees and 4 blocks (closer than 0.8: angle ignored) with one solid-only line-of-sight ray.
  `applyDamage(7, {cause: fire, damagingEntity: user})` + `setOnFire(4, true)` (owner D9: about 15 DPS with burning). Kill credit goes to
  the user. Players only while `pvp` is not false; the user is skipped.
- **Block rays**: a centre ray plus two at 8 degrees rotating 60 degrees per pulse, reach 4, passable blocks included, liquids skipped
  (water left by a melt stopped the next ray). A ray that hits fire is cast again solid-only so a burning cell does not shield what is behind.
- **Jet** `tel_overkill:flame_jet`: once per pulse from a cosmetic nozzle (0.35 right, 0.3 down, 0.5 forward of the eye) to the centre ray's end,
  shortened by `JET_TIP` 0.5. Logic first; particles and sounds in a `try`.
- **Ignition = real fire like flint and steel** (owner reversed an earlier burn table): the engine decides what burns, spreads and dies
  by each block's `minecraft:flammable`, so add-on blocks work without a list (the API cannot read flammability). Each distinct block hit
  rolls `IGNITE_CHANCE` 0.15 per pulse (owner lowered it from 0.25 after testing). Kinds by id string: `tnt`, `campfire`, `candle` (extras:
  lit or primed at once, no roll, D8), `surface` (everything else). A surface hit puts `minecraft:fire` into the cell the ray came through
  (the hit block is never replaced); soul fire on top of soul sand and soul soil. One placement per pulse. Gates: setting
  `tel_overkill:flamethrower_fire` (default on), not Adventure/Spectator, `doFireTick` not false (D1), the cell is air, not liquid, not waterlogged, no
  rain on it, not within 1.5 of the user (`tooCloseToBody`). [in game]: a stone wall's side fire vanishes, a stone floor burns out,
  Lothlorien flowers and elven rope catch, soul sand gives soul fire, netherrack keeps burning; fire in an obsidian frame lights a Nether
  portal natively.
- Rain: the stable API has no weather read; the script tracks `weatherChange` per dimension and reads sky access with `getTopmostBlock`
  only while it rains. Rain already falling at world load counts as clear.
- **Melting** (owner): the block the centre ray hits melts after `MELT_TICKS` 5 in the sights (restart on a new cell): `ice`, `frosted_ice` ->
  water (air in the Nether); `snow_layer`, `snow`, `powder_snow` -> air; packed and blue ice never (nor Brittle Ice, Snow Bricks, Packed Ice
  Bricks, Ice Crystal: vanilla says they do not melt). Icicles: the hit segment breaks (`setblock ... air destroy`) unless it is the base
  (neighbour toward its attachment is not an icicle); a lone icicle never breaks. A wet sponge dries on the same timer with a steam puff.
  Gated by the setting and game mode, not `doFireTick`.
- **Creepers** (owner: "prime him, not explode instantly"): a creeper hurt by the flame gets `minecraft:start_exploding_forced` (the flint
  and steel event, 1.5 s fuse) once per fuse; not gated. The flame kills one in about 1 s, a short burst lets it explode. A creeper
  without the event is only hurt.
- **Projectiles** (owner): burnt in the jet and removed: `snowball`, `ice_ball`, `llama_spit` (steam), `arrow` and family `arrow` (smoke),
  arrows stuck in a block too (a flying arrow burning but not the same one in the ground would look like a bug). The grenade goes off
  where it is (`burnHandlers` in `main.js`). Left alone: eggs, hooks, potions, XP bottles, pearls, tridents, wind charges, shulker bullets,
  fireballs, skulls. Checked every tick (a snowball flies 1.5 blocks a tick, a crossbow arrow 3.15): one query (family `projectile`,
  origin + 2 x view, radius 2.7 + 3.5, `closest` 8); each projectile's stretch `location` -> `location + velocity` is sampled every 0.25
  blocks (<= 16) against the cone, then one solid-only sight ray (hidden only when the hit is more than `SIGHT_MARGIN` 0.6 before it).
