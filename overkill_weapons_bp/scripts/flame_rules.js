// Pure rules for the Flamethrower (no engine API; tested in tests/flame_rules.mjs and tests/ignite_rules.mjs).

// ---- cadence and geometry (owner D9; design weapons.md section 3) ----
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
// Entities the flame never touches (items, orbs, projectiles, our grenade).
export const EXCLUDED_TYPES = [
  "minecraft:item", "minecraft:xp_orb", "okw:grenade_projectile",
  "minecraft:arrow", "minecraft:snowball", "minecraft:egg", "minecraft:thrown_trident", "minecraft:ender_pearl",
  "minecraft:fireball", "minecraft:small_fireball", "minecraft:dragon_fireball", "minecraft:wither_skull",
  "minecraft:wither_skull_dangerous", "minecraft:xp_bottle", "minecraft:splash_potion", "minecraft:lingering_potion",
  "minecraft:fishing_hook", "minecraft:wind_charge_projectile", "minecraft:breeze_wind_charge_projectile",
  "minecraft:llama_spit", "minecraft:shulker_bullet", "minecraft:firework_rocket",
];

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

// ---- ignition: the vanilla "catch fire" roll (milestone 3) ----
// Vanilla fire in an air cell next to a flammable block: spread factor k = floor((igniteOdds + 40 + 7 x difficulty) / (age + 30)),
// the cell catches with chance (k + 1) / 100 per check. A flame acts as a fresh fire (age 0). Source: minecraft.wiki
// "Fire" (ignite odds table, difficulty 0-3) and the Java FireBlock formula from memory; Bedrock's exact formula and
// check rate are not documented (design weapons.md, "Ignition formula").
export const SPEED = 1.0; // the one tuning constant: multiplies the per-check chance
export const CHECKS_PER_PULSE = 5; // 5 ticks of exposure per pulse
export const DIFFICULTY_VALUE = { Peaceful: 0, Easy: 1, Normal: 2, Hard: 3 };

export function checkChance(odds, difficulty = 2, speed = SPEED) {
  const k = Math.floor((odds + 40 + 7 * difficulty) / 30);
  return Math.min(1, ((k + 1) / 100) * speed);
}
// One pulse = 5 checks.
export function pulseChance(odds, difficulty = 2, speed = SPEED) {
  return 1 - Math.pow(1 - checkChance(odds, difficulty, speed), CHECKS_PER_PULSE);
}
export function rollIgnite(odds, difficulty, rng) {
  return rng() < pulseChance(odds, difficulty);
}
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
// The air-or-plant cell test for a flammable hit: where does the fire go?
export function fireTargetKind(cellTypeId, isPlantCell) {
  if (cellTypeId === "minecraft:air") return "place";
  return isPlantCell ? "replace" : "none";
}

// ---- melting (owner 2026-12-04) ----
// The block the centre ray hits (no minimum distance) melts after steady aim: the chainsaw's timer (saw_rules.js aimAt)
// with this weapon's 5-tick pulse. The saw's 0.3 s (6 ticks) rounds to the pulse grid: first pulse sees the block (tick 0),
// the second (tick 5, 0.25 s) melts it. Packed and blue ice never melt (vanilla heat does not melt them).
export const MELT_TICKS = 5;
export const MELT_SOUND = { id: "random.fizz" };
export const NETHER = "minecraft:nether";
const MELT_TO_WATER = ["minecraft:ice", "minecraft:frosted_ice"]; // water source; air in the Nether (water evaporates there)
const MELT_TO_AIR = ["minecraft:snow_layer", "minecraft:snow", "minecraft:powder_snow"];
// The type a melting block becomes, or undefined when it does not melt.
export function meltResult(typeId, dimensionId) {
  if (MELT_TO_AIR.includes(typeId)) return "minecraft:air";
  if (MELT_TO_WATER.includes(typeId)) return dimensionId === NETHER ? "minecraft:air" : "minecraft:water";
  return undefined;
}
