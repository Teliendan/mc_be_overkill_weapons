// Pure rules for the Flamethrower (no engine API; tested in tests/flame_rules.mjs and tests/ignite_rules.mjs).

// ---- cadence and geometry (owner D9; design weapons.md, Flamethrower) ----
export const PULSE_TICKS = 5; // a pulse every 5 ticks per user
export const DAMAGE_EVERY = 2; // pulses: damage every 10 ticks (the vanilla hurt-immunity window)
export const DAMAGE = 7;
export const BURN_SECONDS = 4;
export const ORIGIN_OFFSET = 0.4; // flame origin: eye + 0.4 x view direction
// Entity query: getEntities measures to an entity's FEET, a standing mob's feet are up to ~1.6 below the aim line, so the
// centre is lowered like the chainsaw's. Worst case in the cone (4 blocks at 25 degrees) is 2.4 from the centre, plus the
// feet-to-body drop the lowering absorbs: radius 3.4 keeps a zombie anywhere in the cone, point blank to 4 blocks.
export const QUERY_AHEAD = 2.0; // entity query centre: origin + dir x 2.0 ...
export const QUERY_DROP = 0.8; // ... lowered by this much
export const QUERY_RADIUS = 3.4;
export const QUERY_CAP = 8; // `closest`
export const CONE_DEGREES = 25;
export const CONE_COS = Math.cos((CONE_DEGREES * Math.PI) / 180);
export const MAX_RANGE = 4; // blocks from the origin: reach of the flame for mobs and blocks (owner D1)
export const POINT_BLANK = 0.8; // closer than this the angle is ignored (a big mob right at the muzzle)
export const RAY_DEGREES = 8;
export const RAY_RANGE = 4;
// A ray that hits fire continues to the block behind it: one extra solid-only ray from the same origin and direction
// (plants behind a fire are skipped by it; a plant in FRONT of the fire still stops the first ray and rolls as usual).
export const FIRE_BLOCKS = ["minecraft:fire", "minecraft:soul_fire"];
export const isFireBlock = (typeId) => FIRE_BLOCKS.includes(typeId);
// Never place fire (or light/prime an extra) in a cell whose centre is closer than this to the user's body, measured to
// the nearest point of the vertical segment feet..head (the cell centre against a body line, not a point), so the user does
// not set the block next to themselves on fire.
export const MIN_FIRE_DISTANCE = 1.5;
export function tooCloseToBody(cell, feet, head, min = MIN_FIRE_DISTANCE) {
  const cx = cell.x + 0.5;
  const cy = cell.y + 0.5;
  const cz = cell.z + 0.5;
  const top = Math.max(feet.y, head.y);
  const py = Math.min(Math.max(cy, Math.min(feet.y, head.y)), top);
  const dx = cx - feet.x;
  const dy = cy - py;
  const dz = cz - feet.z;
  return dx * dx + dy * dy + dz * dz < min * min;
}
// Visible jet (particle): its reach in blocks, shortened to the first solid block the centre ray meets.
export const JET_REACH = MAX_RANGE;
export const JET_MIN_REACH = 0.5;
export function jetReach(hitDistance) {
  if (hitDistance === undefined || !(hitDistance < JET_REACH)) return JET_REACH;
  return Math.max(JET_MIN_REACH, hitDistance);
}
// Cosmetic jet nozzle: where the weapon's muzzle sits relative to the eye (right, down, forward in the view frame). The
// jet spawns there and is aimed at the point the centre ray reaches, so it converges on the same target. Damage, ignition
// and sounds keep using the centre ray; this is particle placement only.
export const NOZZLE_RIGHT = 0.35;
export const NOZZLE_DOWN = 0.3;
export const NOZZLE_FORWARD = 0.5;
// The particle (RP particles/flame_jet.json) flies `variable.reach` and then up to 0.64 further (lifetime reach / 16 + up to
// 0.04 s at 16 blocks/s), ending as a 0.6 sprite: its visible tip lay 0.3-0.9 past the point where damage, ignition and
// melting stop, so the flame looked longer than it reaches (owner, 1.26.65). The flight is shortened by JET_TIP so the
// average tip lands on the centre ray's end point.
export const JET_TIP = 0.5;
// jetShot(head, dir, origin, hitDistance, out): out = { x, y, z (nozzle), dx, dy, dz (unit direction), reach }. `origin` and
// `dir` are the centre ray; hitDistance is its first-solid-block distance (undefined = none). Writes into `out`, no allocation.
export function jetShot(head, dir, origin, hitDistance, out) {
  // right = normalize(cross(dir, worldUp)); looking straight up or down has no yaw: any horizontal right will do
  let rx = -dir.z;
  let rz = dir.x;
  const horizontal = Math.hypot(rx, rz);
  if (horizontal < 1e-4) { rx = 1; rz = 0; } else { rx /= horizontal; rz /= horizontal; }
  // view up = cross(right, dir); the muzzle sits DOWN that axis, so it follows the view like a held item
  const ux = -rz * dir.y;
  const uy = rz * dir.x - rx * dir.z;
  const uz = rx * dir.y;
  out.x = head.x + rx * NOZZLE_RIGHT - ux * NOZZLE_DOWN + dir.x * NOZZLE_FORWARD;
  out.y = head.y - uy * NOZZLE_DOWN + dir.y * NOZZLE_FORWARD;
  out.z = head.z + rz * NOZZLE_RIGHT - uz * NOZZLE_DOWN + dir.z * NOZZLE_FORWARD;
  const range = hitDistance === undefined || !(hitDistance < JET_REACH) ? JET_REACH : hitDistance;
  const ex = origin.x + dir.x * range - out.x;
  const ey = origin.y + dir.y * range - out.y;
  const ez = origin.z + dir.z * range - out.z;
  const length = Math.hypot(ex, ey, ez);
  if (length < 1e-6) { out.dx = dir.x; out.dy = dir.y; out.dz = dir.z; } else { out.dx = ex / length; out.dy = ey / length; out.dz = ez / length; }
  out.reach = Math.max(JET_MIN_REACH, jetReach(length) - JET_TIP);
  return out;
}
export const RAY_SPIN = Math.PI / 3; // the two side rays rotate 60 degrees per pulse
// Entities the flame never touches. Projectiles go by family (owner 2026-12-10): every vanilla projectile, our grenade and
// other add-ons' projectiles (Frostbite's ice ball too) carry the family `projectile`; no id list to keep up to date. Items,
// xp orbs and the firework rocket have no family, so they stay by id.
export const EXCLUDED_FAMILIES = ["projectile"];
export const EXCLUDED_TYPES = ["minecraft:item", "minecraft:xp_orb", "minecraft:firework_rocket"];

export const damagePulse = (pulseNumber) => pulseNumber % DAMAGE_EVERY === 0; // the first pulse hurts at once

// Players are hit by design (D7), but not while the pvp gamerule is off.
export function canHurt(typeId, pvp) {
  return !(typeId === "minecraft:player" && pvp === false);
}

// Is `point` inside the flame cone? `dir` must be unit length.
export function inCone(origin, dir, point) {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const dz = point.z - origin.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist > MAX_RANGE) return false;
  if (dist < POINT_BLANK) return true;
  return (dx * dir.x + dy * dir.y + dz * dir.z) / dist >= CONE_COS;
}

// A creature counts when any of its feet, middle or head is inside the cone (a zombie in melee range stands below the
// aim line). Returns that point (for the line-of-sight ray) or undefined.
export function bodyInCone(origin, dir, feet, head) {
  const mid = { x: feet.x, y: (feet.y + head.y) / 2, z: feet.z };
  if (inCone(origin, dir, mid)) return mid;
  if (inCone(origin, dir, head)) return head;
  const low = { x: feet.x, y: feet.y + 0.2, z: feet.z };
  return inCone(origin, dir, low) ? low : undefined;
}

// ---- the three block rays: the centre and two opposite side rays that spin pulse by pulse ----
const SIDE_SIN = Math.sin((RAY_DEGREES * Math.PI) / 180);
const SIDE_COS = Math.cos((RAY_DEGREES * Math.PI) / 180);
export function flameRays(dir, pulseNumber) {
  // u, v: any basis perpendicular to dir
  let ux = dir.z;
  let uz = -dir.x;
  let len = Math.sqrt(ux * ux + uz * uz);
  if (len < 1e-6) { ux = 1; uz = 0; len = 1; } // looking straight up or down
  ux /= len;
  uz /= len;
  // v = dir x u
  const vx = dir.y * uz;
  const vy = dir.z * ux - dir.x * uz;
  const vz = -dir.y * ux;
  const phase = pulseNumber * RAY_SPIN;
  const c = Math.cos(phase);
  const s = Math.sin(phase);
  const sideA = { x: dir.x * SIDE_COS + (ux * c + vx * s) * SIDE_SIN, y: dir.y * SIDE_COS + vy * s * SIDE_SIN, z: dir.z * SIDE_COS + (uz * c + vz * s) * SIDE_SIN };
  const sideB = { x: dir.x * SIDE_COS - (ux * c + vx * s) * SIDE_SIN, y: dir.y * SIDE_COS - vy * s * SIDE_SIN, z: dir.z * SIDE_COS - (uz * c + vz * s) * SIDE_SIN };
  return [dir, sideA, sideB];
}

// ---- ignition: real fire like flint and steel (owner 2026-12-06, design weapons.md, Ignition; D2 reversed) ----
// A stream of burning fuel splashes and keeps burning where it lands: every ray hit (any block, vanilla or from any add-on,
// any face) has the same chance per pulse to put a real `minecraft:fire` into the cell on the hit face. There is no
// flammability table: the engine's own fire rules then burn, spread or put the fire out (custom blocks by their
// `minecraft:flammable`), so the placed fire is the flammability oracle. Difficulty is not used: flint and steel ignores it,
// and the engine's own spread already reads it.
// IGNITE_CHANCE (owner 2026-12-06, 0.25 "catches a lot, probably because many blocks are hit"): one block in the sights
// lights after 1 / 0.15 = 6.7 pulses = 1.7 s on average (48 % within 1 s, 73 % within 2 s); a wall where the spinning side
// rays land on two or three blocks, each with its own chance, lights after 0.9 / 0.65 s (28 / 39 % per pulse); one tap (a
// single pulse) lights a block about 1 time in 7.
export const IGNITE_CHANCE = 0.15;
export const rollIgnite = (rng) => rng() < IGNITE_CHANCE;
export const FIRE = "minecraft:fire";
export const SOUL_FIRE = "minecraft:soul_fire";
// No block is ever replaced (owner 2026-12-06: no plant list): a hit on grass, a flower or another add-on's plant puts the
// fire into the cell the ray came through, and the engine burns the plant from there (owner-verified on Lothlorien flowers
// and elven rope, 1.26.65).
// Soul fire: flint and steel on the top of soul sand or soul soil gives soul fire. By id: vanilla's
// `minecraft:soul_fire_base_blocks` is an item tag in the recipe files (soul torch, soul campfire), not a known block tag.
// Netherrack and magma get plain fire; the engine keeps fire burning on them.
const SOUL_FIRE_BASES = ["minecraft:soul_sand", "minecraft:soul_soil"];
export const fireFor = (typeId, face) => (face === "Up" && SOUL_FIRE_BASES.includes(typeId) ? SOUL_FIRE : FIRE);
const CANDLE = /^minecraft:(?:[a-z_]+_)?candle(?:_cake)?$/;
// What a hit does: "tnt" | "campfire" | "candle" (flint-and-steel extras: plain fire does not light or prime them) or
// "surface" (any other block: fire in the cell on the hit face).
export function hitKind(typeId) {
  if (typeId === "minecraft:tnt") return "tnt";
  if (typeId === "minecraft:campfire" || typeId === "minecraft:soul_campfire") return "campfire";
  if (CANDLE.test(typeId)) return "candle";
  return "surface";
}
// Which hit faces take fire: every face. The engine drops a side fire with nothing to burn at once (owner-verified
// 2026-12-06, 1.26.65: no fire on a stone wall) and keeps one beside a flammable block, so no guard is needed; one would be
// this line (e.g. `face === "Up"`).
export const faceTakesFire = (face) => face !== undefined;
// Extras (unlit campfire, unlit candle, TNT) react on the first pulse a ray touches them: no roll (owner, 2026-12-04).
export const INSTANT_KINDS = ["campfire", "candle", "tnt"];
export const needsRoll = (kind) => !INSTANT_KINDS.includes(kind);

// Gating shared by ignition and melting: the pack setting on (unset = on) and no world changes in Adventure or Spectator.
export function blocksAllowed({ setting, gameMode }) {
  return setting !== false && gameMode !== "Adventure" && gameMode !== "Spectator";
}
// Ignition also needs fire spread on (owner D1).
export function fireAllowed({ setting, gameMode, doFireTick }) {
  return blocksAllowed({ setting, gameMode }) && doFireTick !== false;
}
// Melting is heat, not fire spread: the mod setting and game mode only, never doFireTick (owner 2026-12-04).
export const meltAllowed = blocksAllowed;
// Per cell: not liquid or waterlogged, and no rain falling on it.
export function cellAllowsFire({ liquid, waterlogged, raining, skyAccess }) {
  return !liquid && !waterlogged && !(raining && skyAccess);
}
// The face cell must be air: fire never replaces a block.
export const cellTakesFire = (cellTypeId) => cellTypeId === "minecraft:air";

// ---- melting (owner 2026-12-04) ----
// The block the centre ray hits (no minimum distance) melts after steady aim: the chainsaw's timer (saw_rules.js aimAt)
// with this weapon's 5-tick pulse. The saw's 0.3 s (6 ticks) rounds to the pulse grid: first pulse sees the block (tick 0),
// the second (tick 5, 0.25 s) melts it. Packed and blue ice never melt (vanilla heat does not melt them); nor do the 26.70 Brittle Ice, Snow Bricks and Packed Ice Bricks sets. A wet sponge
// dries the same way (below).
export const MELT_TICKS = 5;
export const MELT_SOUND = { id: "random.fizz" };
export const NETHER = "minecraft:nether";
const MELT_TO_WATER = ["minecraft:ice", "minecraft:frosted_ice"]; // water source; air in the Nether (water evaporates there)
const MELT_TO_AIR = ["minecraft:snow_layer", "minecraft:snow", "minecraft:powder_snow"];
// A wet sponge dries into a sponge (owner 2026-12-05), in every dimension, on the same timer, gate and fizz. Vanilla Bedrock
// dries a wet sponge in the Nether with a puff of steam and random.fizz (minecraft.wiki "Sponge", read 2026-12-05); the
// steam particle's id is not documented, the puff below is vanilla's water-evaporation puff (the bucket in the Nether).
export const WET_SPONGE = "minecraft:wet_sponge";
export const SPONGE = "minecraft:sponge";
export const DRY_PUFF = "minecraft:water_evaporation_bucket_emitter";
// The type a melting block becomes, or undefined when it does not melt.
export function meltResult(typeId, dimensionId) {
  if (typeId === WET_SPONGE) return SPONGE;
  if (MELT_TO_AIR.includes(typeId)) return "minecraft:air";
  if (MELT_TO_WATER.includes(typeId)) return dimensionId === NETHER ? "minecraft:air" : "minecraft:water";
  return undefined;
}
// Icicles (26.70, owner D1 2026-12-10): vanilla heat breaks every icicle segment except its base. The block the centre ray
// hits breaks like a player break (drops the segment; the engine lets the segments below a hanging one fall) unless it is
// the base: the neighbour toward its attachment (above when `hanging`, below when standing) is not an icicle. A one-segment
// icicle is its own base and never melts, as in vanilla. The `hanging` state's meaning (true = attached above) is taken from
// pointed dripstone; only documented, not yet seen in game (26.70).
export const ICICLE = "minecraft:icicle";
export const attachmentSide = (hanging) => (hanging ? "above" : "below");
export const icicleMelts = (neighbourTypeId) => neighbourTypeId === ICICLE;
// The particle a melt shows at the block, or undefined (ice and snow: the fizz only).
export const meltPuff = (typeId) => (typeId === WET_SPONGE ? DRY_PUFF : undefined);

// ---- creepers (owner 2026-12-05): the flame primes a creeper like flint and steel ----
// Vanilla creeper.json (1.26.65): minecraft:interact with flint_and_steel in hand, filter "has_component minecraft:explode
// != true", fires `minecraft:start_exploding_forced` on the creeper (adds minecraft:forced_exploding, or
// forced_charged_exploding when charged: explode power 3/6, fuse_length 1.5 s, fuse_lit, and it removes the target sensor
// and on_target_escape, so the fuse never stops). Script fires the same event (entity.triggerEvent) from the mob path.
// Not gated by the fire setting, doFireTick or the game mode: like the damage it is an attack on a mob; the explosion's
// block damage follows mobGriefing by itself (destroy_affected_by_griefing).
// Creepers are recognised by the entity family `creeper` (vanilla creeper.json type_family creeper, monster, mob), not by
// id, so another add-on's creeper counts too (owner rule 2026-12-05: tags and families). One native `entity.matches` per
// hurt mob. A creeper-family mob without vanilla's event makes triggerEvent throw (2.8.0 typings: "If the event is not
// defined in the definition of the entity, an error will be thrown"), so the glue catches it: such a mob is hurt and
// burnt only.
export const CREEPER_FAMILY = "creeper";
export const CREEPER_QUERY = { families: [CREEPER_FAMILY] };
export const CREEPER_PRIME_EVENT = "minecraft:start_exploding_forced";
export const CREEPER_FUSE_TICKS = 30; // fuse_length 1.5 s
// A primed creeper is remembered by entity id for its fuse plus a margin (after that it has exploded or died), so it is not
// primed again on every pulse. The memory holds only creepers primed in the last 2 s: pruned on each new priming.
export const PRIME_MEMORY_TICKS = CREEPER_FUSE_TICKS + 10;
// primeOnce(primed, id, tick): true when the creeper should be primed now (and records it), false while it is remembered.
// `primed` is a Map id -> tick the memory ends.
export function primeOnce(primed, id, tick) {
  const until = primed.get(id);
  if (until !== undefined && tick < until) return false;
  for (const [key, end] of primed) if (end <= tick) primed.delete(key);
  primed.set(id, tick + PRIME_MEMORY_TICKS);
  return true;
}


// ---- projectiles (owner 2026-12-13): the flame burns what fire logically destroys ----
// Snowballs, ice balls (26.70 Frostbite) and llama spit melt or boil away (steam + fizz); arrows burn up (smoke), in flight or
// stuck in a block: vanilla fire leaves an arrow alone, but lava destroys it (arrow.json hurt_on_condition in_lava), and a
// jet that burns an arrow in the air must burn the same arrow lying in the ground (owner 2026-12-13). Another add-on's arrow
// counts when it has the `arrow` family (vanilla arrow.json: projectile, arrow). Left alone: glass (potions, XP bottle),
// pearls, tridents, wind charges, shulker bullets, fireballs and skulls, eggs and fishing hooks (owner 2026-12-13). Our own
// grenade goes off in the jet (main.js registers it with flame_weapon.js burnHandlers). Not gated by the fire setting or the
// game mode: like the damage it changes no block.
export const PROJECTILE_FAMILY = "projectile";
export const ARROW_QUERY = { families: ["arrow"] };
export const SMOKE_PUFF = "minecraft:basic_smoke_particle";
const BURN_KINDS = {
  "minecraft:snowball": "steam", "minecraft:ice_ball": "steam", "minecraft:llama_spit": "steam", "minecraft:arrow": "smoke",
};
// "steam", "smoke" or undefined (not burnt, or not known by id: the glue then asks for the `arrow` family).
export const burnKind = (typeId) => BURN_KINDS[typeId];
export const burnPuff = (kind) => (kind === "steam" ? DRY_PUFF : SMOKE_PUFF);
// A projectile can cross the whole 4-block flame between two pulses (snowball 1.5 blocks a tick, a player's crossbow arrow
// 3.15: vanilla arrow.json power), so the burn check runs every tick and tests the stretch each projectile flies before the
// next one: from its position to position + velocity. The query catches anything that can reach the cone within a tick: the
// cone lies within 2.7 blocks of its middle (origin + dir x 2; tip edge sqrt(2^2 + (4 sin 25)^2)), plus the fastest flight.
export const MAX_PROJECTILE_SPEED = 3.5;
export const BURN_QUERY_AHEAD = MAX_RANGE / 2;
export const BURN_QUERY_RADIUS = 2.7 + MAX_PROJECTILE_SPEED;
export const BURN_CAP = 8; // `closest`
// Vanilla projectiles the flame leaves alone are left out of the query itself, so they never fill the cap ahead of something
// that burns (a thrown trident lies in the ground until picked up). Another add-on's projectile that does not burn still
// counts toward the cap: a limit.
export const NOT_BURNT = [
  "minecraft:thrown_trident", "minecraft:ender_pearl", "minecraft:egg", "minecraft:splash_potion", "minecraft:lingering_potion",
  "minecraft:xp_bottle", "minecraft:wind_charge_projectile", "minecraft:breeze_wind_charge_projectile", "minecraft:shulker_bullet",
  "minecraft:fireball", "minecraft:small_fireball", "minecraft:dragon_fireball", "minecraft:wither_skull",
  "minecraft:wither_skull_dangerous", "minecraft:fishing_hook",
];
const PATH_STEP = 0.25; // sample spacing: the cone is 0.4 blocks across at 0.8 from the origin, the closest it is angle-tested
const PATH_SAMPLES = 16;
// The first point of the stretch `at` -> `at + velocity` inside the flame cone, or undefined. A stuck arrow (no velocity)
// is tested where it lies.
export function pathInCone(origin, dir, at, velocity) {
  const length = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y + velocity.z * velocity.z);
  const steps = Math.min(PATH_SAMPLES, Math.ceil(length / PATH_STEP));
  for (let i = 0; i <= steps; i++) {
    const s = steps ? i / steps : 0;
    const point = { x: at.x + velocity.x * s, y: at.y + velocity.y * s, z: at.z + velocity.z * s };
    if (inCone(origin, dir, point)) return point;
  }
  return undefined;
}
// Line of sight to a projectile: a solid block hit at least this much before it hides it. A projectile behind a full block is
// always more than a block past the face the ray hits, while an arrow stuck in a block sits on (or just in) the face it hit.
// Thin blocks (panes, fences, slabs) can let the flame reach past them: a limit.
export const SIGHT_MARGIN = 0.6;
export const hiddenBehind = (hitDistance, distance) => hitDistance < distance - SIGHT_MARGIN;
