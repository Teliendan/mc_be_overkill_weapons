// Pure rules for the Chainsaw (no engine API; tested in tests/saw_rules.mjs). Design: docs/design/weapons.md, sections 4 and 14.
import { EXCLUDED_TYPES, canHurt } from "./flame_rules.js";

export { EXCLUDED_TYPES, canHurt };

// ---- cadence and geometry (owner D9) ----
export const PULSE_TICKS = 2; // one block ray every 2 ticks
// One cut time for every cuttable block, no per-block list: 6 ticks (0.3 s) of steady aim in total, counted from the
// pulse that first sees the block (that pulse is tick 0, so with a pulse every 2 ticks the cut lands on the 4th pulse).
export const CUT_TICKS = 6;
// Reach = vanilla's per game mode and input (owner 2026-12-05: shorter mob hits, longer wood cutting): blocks like an axe,
// mobs like a sword. Source: minecraft.wiki "Interaction range", Bedrock table, read 2026-12-05 (game 1.26.65; documented,
// not measured): keyboard, mouse or controller: blocks 5.2 in every mode, entities 2.9 (Creative 5.6); touch: blocks 6.2
// (Creative 11.5), entities 2.9 (Creative 7). "other" = Survival and Adventure. Measured like vanilla, from the camera
// (aimOrigin) along the view: to the hit face of the block, to the mob's hitbox (EntityRaycastHit.distance).
// (Owner, 1.26.65, the old single 5.2: past a Survival sword on mobs, a few pixels short of a Creative sword.)
export const VANILLA_REACH = Object.freeze({
  pointer: Object.freeze({ other: Object.freeze({ block: 5.2, entity: 2.9 }), creative: Object.freeze({ block: 5.2, entity: 5.6 }) }),
  touch: Object.freeze({ other: Object.freeze({ block: 6.2, entity: 2.9 }), creative: Object.freeze({ block: 11.5, entity: 7 }) }),
});
// `gameMode`: player.getGameMode(); `inputMode`: player.inputInfo.lastInputModeUsed (2.8.0: Touch, KeyboardAndMouse, Gamepad,
// MotionController), undefined when unreadable. Only Touch has its own row; the rest (VR included) use the pointer row.
// Returns a shared frozen { block, entity }: nothing allocated per pulse.
export function reachFor(gameMode, inputMode) {
  const row = inputMode === "Touch" ? VANILLA_REACH.touch : VANILLA_REACH.pointer;
  return gameMode === "Creative" ? row.creative : row.other;
}
// Where the aim starts: the head location, which is the camera position, also while sneaking (owner 2026-12-05, 1.26.65: the
// first-person camera lowers with the head; a lift to the standing eye put the flame above the weapon). Kept as a helper so
// every aim call site shares one origin.
export function aimOrigin(player, out) {
  const head = player.getHeadLocation();
  out.x = head.x;
  out.y = head.y;
  out.z = head.z;
  return out;
}
// Block rays measured as a distance (reachBudget, hitDistance, blockInReach): ray_reach.js
export const MOB_EVERY = 5; // pulses: mobs every 10 ticks
export const DAMAGE = 8;
// Mobs, two ways per mob pulse (a mob found by both is hurt once, at most QUERY_CAP in all):
// 1. aimed: the engine's entity ray along the view up to the entity reach (reachFor; vanilla targeting: crosshair to
//    hitbox, stops at solid blocks), one native call however far. It is cast through blocks (ignoreBlockCollision:
//    passable blocks such as tall grass stop it otherwise, MCPE-191405, owner 2026-12-05) and the first eligible hit
//    gets one solid-only block ray up to its distance: a solid block before it blocks the hit (all later hits lie on the
//    same line, behind it, so one check decides the whole list);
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
// Leaves (owner 2026-12-05: cut like a hand or an axe breaks them). `minecraft:leaves` is vanilla's leaves tag: the
// 1.26.50+ vanilla tree features replace `query.any_tag('minecraft:leaves')` where the old ones listed every leaf id
// (reference/vanilla/current, 26.50 changelog), so every vanilla leaf carries it (oak to pale oak, azalea, flowering
// azalea, mangrove, cherry) and so do custom leaves that follow vanilla (Lothlorien mallorn). Leaf litter is not tagged.
export const LEAVES_TAG = "minecraft:leaves";
// Cobwebs (owner 2026-12-05: cut, dropping string as with a sword): `minecraft:is_sword_item_destructible`, the tag of
// blocks a sword breaks fast. minecraft.wiki "Block tag (Bedrock Edition)" (read 2026-12-05, documented, no game version
// given): its only vanilla member is `minecraft:web` (`is_shears_item_destructible` too, same single member). Other add-ons'
// cobwebs count when they carry it. Vines and glow lichen need no tag of their own: the same page lists both under the axe
// tag, so the cut ray only had to see passable blocks (saw_weapon.js cutTarget).
export const SWORD_TAG = "minecraft:is_sword_item_destructible";
// Blocks are recognised by tags (owner 2026-12-05: "Careful with item lists! These would now work with other mods!").
export const CUT_TAGS = Object.freeze([CUT_TAG, LEAVES_TAG, SWORD_TAG]);
// Extra cuttable block ids beyond the tags: only for blocks no tag identifies. The hanging vines carry no tag at all
// (block-tag audit 2026-12-06, 1.26.65: .claude/skills/bedrock-lookup/reference/block_tags.json); the owner accepted
// naming them as the one exception to the tags rule (2026-12-06), so other add-ons' hanging vines are not cut.
export const EXTRA_CUT_IDS = new Set([
  "minecraft:weeping_vines", "minecraft:twisting_vines",
  "minecraft:cave_vines", "minecraft:cave_vines_body_with_berries", "minecraft:cave_vines_head_with_berries",
]);

// ---- what can be cut ----
// `hasTag` is the block's runtime tag test. Liquids and air never; Adventure never (vanilla Adventure cannot break blocks).
export function cuttable({ typeId, isLiquid, gameMode, hasTag }) {
  if (gameMode === "Adventure" || isLiquid || typeId === "minecraft:air") return false;
  return EXTRA_CUT_IDS.has(typeId) || CUT_TAGS.some((tag) => hasTag(tag) === true);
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
// `hits` are the engine's EntityRaycastHit list ({ entity, distance }), nearest first; a hit farther than `reach`
// (Euclidean, from the ray origin to the hitbox) ends the search: the ray is cast with a step budget, see blockInReach.
// The ray starts inside the user's own hitbox and the list can include the user (another add-on's note), so it is skipped.
// Returns that hit ({ entity, distance }: the caller checks the line of sight up to `distance`) or undefined.
export function aimedTarget(hits, userId, hurt, pvp, reach = Infinity) {
  for (const hit of hits) {
    const { entity, distance } = hit;
    if (distance > reach) break;
    if (entity.id === userId || !entity.isValid || !canHurt(entity.typeId, pvp)) continue;
    return hurt.includes(entity.id) ? undefined : hit; // the crosshair's mob was hit by the cone already
  }
  return undefined;
}
