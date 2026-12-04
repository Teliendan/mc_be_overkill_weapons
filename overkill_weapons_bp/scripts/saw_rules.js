// Pure rules for the Chainsaw (no engine API; tested in tests/saw_rules.mjs). Design: docs/design/weapons.md, sections 4 and 14.
import { EXCLUDED_TYPES, canHurt } from "./flame_rules.js";

export { EXCLUDED_TYPES, canHurt };

// ---- cadence and geometry (owner D9) ----
export const PULSE_TICKS = 2; // one block ray every 2 ticks
// One cut time for every cuttable block, no per-block list: 6 ticks (0.3 s) of steady aim in total, counted from the
// pulse that first sees the block (that pulse is tick 0, so with a pulse every 2 ticks the cut lands on the 4th pulse).
export const CUT_TICKS = 6;
// One reach for blocks and mobs (owner 2026-12-04): the larger of vanilla's axe-mining and sword-attack reach. Bedrock
// survival with keyboard, mouse or controller: blocks 5.2, entities about 3 (minecraft.wiki "Interaction range"; touch:
// blocks 6.2). Measured like vanilla, from the eye along the view: to the hit point of the block, to the mob's hitbox.
export const REACH = 5.2;
export const MOB_EVERY = 5; // pulses: mobs every 10 ticks
export const DAMAGE = 8;
// Mobs, two ways per mob pulse (a mob found by both is hurt once, at most QUERY_CAP in all):
// 1. aimed: the engine's entity ray along the view up to REACH (vanilla targeting: crosshair to hitbox, stops at solid
//    blocks), one native call however far;
// 2. close: a small cone around the user, for a mob in melee range that stands below the aim line.
export const QUERY_AHEAD = 1.2; // close query centre: eye + dir x 1.2, lowered by QUERY_DROP
export const QUERY_DROP = 0.8; // the engine measures to an entity's feet, a standing mob's feet are 1.6 below the eye
export const QUERY_RADIUS = 1.7;
export const QUERY_CAP = 4; // `closest`, and the most mobs hurt per mob pulse
export const CONE_DEGREES = 30;
export const CONE_COS = Math.cos((CONE_DEGREES * Math.PI) / 180);
export const MAX_RANGE = 2.2; // close cone: blocks from the eye
export const POINT_BLANK = 0.8; // closer than this the angle is ignored
export const CUT_TAG = "minecraft:is_axe_item_destructible"; // the runtime tag vanilla axes read; no deny list

// ---- what can be cut ----
// `hasTag` is the block's runtime tag test. Liquids and air never; Adventure never (vanilla Adventure cannot break blocks).
export function cuttable({ typeId, isLiquid, gameMode, hasTag }) {
  if (gameMode === "Adventure" || isLiquid || typeId === "minecraft:air") return false;
  return hasTag(CUT_TAG) === true;
}

// ---- the cut timer ----
export const newAim = () => ({ x: NaN, y: NaN, z: NaN, ticks: 0 });
export function clearAim(aim) {
  aim.x = aim.y = aim.z = NaN;
  aim.ticks = 0;
}
// One pulse on a cuttable block at (x, y, z): returns true when the block is to be cut now. Aiming at another block
// restarts the count; the pulse that first sees a block is tick 0 and each later pulse on it adds PULSE_TICKS, so the
// cut comes CUT_TICKS ticks after that first pulse. `step` (ticks per pulse) and `needed` default to the saw's; the
// flamethrower's melting reuses this timer with its own pulse length and time.
export function aimAt(aim, x, y, z, step = PULSE_TICKS, needed = CUT_TICKS) {
  if (aim.x !== x || aim.y !== y || aim.z !== z) {
    aim.x = x; aim.y = y; aim.z = z; aim.ticks = 0;
    return false;
  }
  aim.ticks += step;
  if (aim.ticks < needed) return false;
  clearAim(aim); // the next block (or this one, if the cut failed) starts over
  return true;
}

export const mobPulse = (pulseNumber) => pulseNumber % MOB_EVERY === 0; // the first pulse hurts at once

// ---- mob cone ----
// Is `point` inside the saw's cone from the eye? `dir` must be unit length.
export function inCone(origin, dir, point) {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const dz = point.z - origin.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist > MAX_RANGE) return false;
  if (dist < POINT_BLANK) return true;
  return (dx * dir.x + dy * dir.y + dz * dir.z) / dist >= CONE_COS;
}

// A creature counts when its feet (+0.2), middle or head is inside the cone (a zombie in melee range stands below the
// aim line). Returns that point (for the line-of-sight ray) or undefined.
export function bodyInCone(origin, dir, feet, head) {
  const mid = { x: feet.x, y: (feet.y + head.y) / 2, z: feet.z };
  if (inCone(origin, dir, mid)) return mid;
  if (inCone(origin, dir, head)) return head;
  const low = { x: feet.x, y: feet.y + 0.2, z: feet.z };
  return inCone(origin, dir, low) ? low : undefined;
}

// The aimed mob: the first hit of the entity ray that may be hurt and is not already hurt this pulse (`hurt`: ids).
// `hits` are the engine's EntityRaycastHit list ({ entity, distance }), nearest first.
export function aimedTarget(hits, userId, hurt, pvp) {
  for (const { entity } of hits) {
    if (entity.id === userId || !entity.isValid || !canHurt(entity.typeId, pvp)) continue;
    return hurt.includes(entity.id) ? undefined : entity; // the crosshair's mob was hit by the cone already
  }
  return undefined;
}
