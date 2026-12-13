// Pure Railgun rules (no engine API; tested in tests/rail_rules.mjs). Design: docs/design/railgun.md.
// The gun's durability bar is its charge: 1 point = 1 shot, damage === max is empty (the item never breaks).

export const RAILGUN = "okw:railgun";
// Hold to charge: the shot is ready after CHARGE_TICKS (2 s); released earlier = no shot, nothing spent.
export const CHARGE_TICKS = 40;
// Script zoom while charging (Lothlorien bow: 60 over 0.6 s, owner "zooms well" 2026-12-09): absolute FOV, eased linearly
// across the whole charge, cleared with setFov() (no argument = the player's own FOV) when the hold ends.
export const ZOOM_FOV = 50;
export const ZOOM_SECONDS = CHARGE_TICKS / 20;
// Charging: the spin-up sound is CHARGE_SEGMENTS clips, the next one every CHARGE_STEP ticks (0.6 s clips with 0.1 s
// crossfades; script cannot stop a sound, so an early release leaves at most one clip, not the whole 2 s rise).
export const CHARGE_STEP = 10;
export const CHARGE_SEGMENTS = CHARGE_TICKS / CHARGE_STEP;
// Charged: a hum every HUM_EVERY ticks (0.6 s clips) and muzzle sparks every SPARK_EVERY ticks while the button stays held.
export const HUM_EVERY = 10;
export const SPARK_EVERY = 10;
// The head block is read this often during a charge (as the fuel weapons, fuel_rules.js WATER_CHECK_EVERY).
export const WATER_CHECK_EVERY = 5;

// The shot: a hitscan line from the eye, stopped by the first solid block, through every entity before it.
export const RANGE = 64;
export const DAMAGE = 30;
export const TARGET_CAP = 10;
// Destroyed by the beam (owner 5a), not counted to the cap, not stopping it.
export const FIREBALLS = ["minecraft:fireball", "minecraft:small_fireball"];
// Never touched: items, orbs, rockets by id; every other projectile by family (vanilla ones, our grenade, other add-ons'),
// which the glue asks with entity.matches (FIREBALLS are projectiles too and are checked first).
export const EXCLUDED_TYPES = ["minecraft:item", "minecraft:xp_orb", "minecraft:firework_rocket"];
export const PROJECTILE_FAMILY = "projectile";

// Cosmetic muzzle: right, down and forward of the eye in the view frame (the beam starts there and ends where the eye ray ends).
// The first-person muzzle sits right of the crosshair at its height while charging (owner 2026-12-13: the line at the
// crosshair's height, space between the nozzle and the crosshair; held pose from tools/held_fp/rail_fp.py, about 5 deg
// right in game): the beam starts there, 1.2 blocks ahead of the eye.
export const MUZZLE_RIGHT = 0.105;
export const MUZZLE_DOWN = 0;
export const MUZZLE_FORWARD = 1.2;
// Sparkle particles along the beam: about one per SPARK_SPACING blocks, at most SPARK_MAX (the emitter reads the count).
export const SPARK_SPACING = 2;
export const SPARK_MAX = 32;

// Why a use is refused up front: "water" (head under water, Creative too), "empty" (no charge left, outside Creative), or
// undefined when the charge may start.
export function refuseReason({ damage, max, creative, submerged }) {
  if (submerged) return "water";
  return damage >= max && !creative ? "empty" : undefined;
}

export function openCharge({ damage, max, creative }) {
  return { damage, max, creative, held: 0, ready: false, segment: 0 };
}

// One tick of a held charge. Returns the actions for the glue: "waterCheck" (read the head block now), "charge" (play
// spin-up clip `session.segment`; clip 0 plays on the start of the use), "ready" (the moment the charge completes: latch
// and sparks), then while held charged "hum" and "spark" on their own rhythms.
export function chargeTick(session) {
  const actions = [];
  session.held++;
  if (session.held % WATER_CHECK_EVERY === 0) actions.push("waterCheck");
  if (!session.ready) {
    if (session.held >= CHARGE_TICKS) {
      session.ready = true;
      actions.push("ready");
    } else if (session.held % CHARGE_STEP === 0) {
      session.segment = session.held / CHARGE_STEP;
      actions.push("charge");
    }
    return actions;
  }
  const since = session.held - CHARGE_TICKS;
  if (since > 0 && since % HUM_EVERY === 0) actions.push("hum");
  if (since > 0 && since % SPARK_EVERY === 0) actions.push("spark");
  return actions;
}

// The button was released: "fire" when charged, else "cancel" (no shot, nothing spent).
export const releaseAction = (session) => (session.ready ? "fire" : "cancel");

// The charge left after a shot: Creative spends nothing.
export function afterShot({ damage, max, creative }) {
  return creative ? damage : Math.min(damage + 1, max);
}

// Players are hit only while the pvp gamerule is not false; the shooter never.
export function canHurt(typeId, pvp) {
  return !(typeId === "minecraft:player" && pvp === false);
}

// What the beam does to the entity-ray hits. `hits`: [{ entity, distance }] in any order (entity: { id, typeId });
// `wall`: the distance to the first solid block (RANGE when none); `isProjectile(entity)` says whether an entity is of the
// projectile family. Returns { targets, fireballs } closest first, as the { entity, distance } hits: entities to hurt (at
// most TARGET_CAP) and fireballs to destroy, both only before the wall and within RANGE.
export function sortHits(hits, { shooterId, wall, pvp, isProjectile }) {
  const targets = [];
  const fireballs = [];
  const limit = Math.min(wall, RANGE);
  const sorted = [...hits].sort((a, b) => a.distance - b.distance);
  for (const hit of sorted) {
    const { entity, distance } = hit;
    if (!(distance <= limit)) break;
    if (entity.id === shooterId) continue;
    const type = entity.typeId;
    if (FIREBALLS.includes(type)) { fireballs.push(hit); continue; }
    if (EXCLUDED_TYPES.includes(type) || targets.length >= TARGET_CAP) continue;
    if (!canHurt(type, pvp) || isProjectile(entity)) continue;
    targets.push(hit);
  }
  return { targets, fireballs };
}

// The beam's visible segment: from the muzzle (right/down/forward of the eye, following the view) to the end of the eye
// ray at `length`. Writes into `out` = { x, y, z (muzzle), dx, dy, dz (unit), length, mx, my, mz (midpoint), sparks }.
export function beamSegment(eye, dir, length, out) {
  // right = normalize(cross(dir, worldUp)); straight up or down has no yaw: any horizontal right will do
  let rx = -dir.z;
  let rz = dir.x;
  const horizontal = Math.hypot(rx, rz);
  if (horizontal < 1e-4) { rx = 1; rz = 0; } else { rx /= horizontal; rz /= horizontal; }
  const ux = -rz * dir.y;
  const uy = rz * dir.x - rx * dir.z;
  const uz = rx * dir.y;
  out.x = eye.x + rx * MUZZLE_RIGHT - ux * MUZZLE_DOWN + dir.x * MUZZLE_FORWARD;
  out.y = eye.y - uy * MUZZLE_DOWN + dir.y * MUZZLE_FORWARD;
  out.z = eye.z + rz * MUZZLE_RIGHT - uz * MUZZLE_DOWN + dir.z * MUZZLE_FORWARD;
  const ex = eye.x + dir.x * length - out.x;
  const ey = eye.y + dir.y * length - out.y;
  const ez = eye.z + dir.z * length - out.z;
  const seg = Math.hypot(ex, ey, ez);
  if (seg < 1e-6) { out.dx = dir.x; out.dy = dir.y; out.dz = dir.z; out.length = 0; } else { out.dx = ex / seg; out.dy = ey / seg; out.dz = ez / seg; out.length = seg; }
  out.mx = out.x + out.dx * out.length / 2;
  out.my = out.y + out.dy * out.length / 2;
  out.mz = out.z + out.dz * out.length / 2;
  out.sparks = Math.min(SPARK_MAX, Math.max(1, Math.round(out.length / SPARK_SPACING)));
  return out;
}
