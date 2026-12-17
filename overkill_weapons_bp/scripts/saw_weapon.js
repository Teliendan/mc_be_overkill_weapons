// Chainsaw effect: plugs into the fuel session loop of fuel_weapons.js as an effect module
// ({ period, onPulse(session) }). One pulse every 2 ticks per user while the weapon is in use with fuel.
// Per pulse: 1 view ray (from the aim origin, see aimOrigin), +1 solid-only view ray when the first hit is not cuttable; on a cut +1 command; while cutting +1 particle; on every 5th pulse 1 capped entity query
// (closest 8, a sphere over the reach cone) + <= 8 line-of-sight rays (hits stop at 4) + 1 entity ray along the view (through blocks) + <= 1 line-of-sight ray for the aimed mob. The reach is vanilla's for the game mode and input (reachFor), read once per pulse. Nothing grows with the world; no per-block memory beyond the one block in the
// sights. The aim and the cut come first and never depend on the cosmetics (a failed particle or sound cannot block a cut).
import {
  PULSE_TICKS, reachFor, QUERY_CAP, QUERY_SCAN, coneRange, coneQuery, EXCLUDED_TYPES, EXCLUDED_FAMILIES, DAMAGE, cuttable, newAim, clearAim, aimAt,
  mobPulse, canHurt, bodyInCone, aimedTarget, aimOrigin,
} from "./saw_rules.js";
import { blockInReach, blockBefore, reachBudget } from "./ray_reach.js";
import * as server from "@minecraft/server";
import { playDef, runDue, okwDef } from "./weapon_sounds.js";

const { world } = server;

// Sounds (owner picks, docs/AUDIO.md): see weapon_sounds.js. A pulse is 2 ticks, so a segment every 5 pulses
// = 0.5 s; the first segment waits for the 1.0 s rev-up (pulse 5 = 0.5 s in, overlapping its tail). While the saw is on a
// cuttable block the segment is `cut` (the engine under load) instead of `run`.
export const SOUNDS = {
  start: okwDef("tel_overkill.chainsaw.start"),
  run: okwDef("tel_overkill.chainsaw.run", { everyPulses: 5, firstPulse: 5 }),
  cut: okwDef("tel_overkill.chainsaw.cut", { everyPulses: 5, firstPulse: 5 }),
  stop: okwDef("tel_overkill.chainsaw.stop"),
};
// Sawdust: custom particle (RP particles/sawdust.json), a short spray of wood bits and a few sparks from the cut point.
// Molang variable.normal = the outward normal of the face being cut (the spray leaves along it).
const PARTICLE_DUST = "tel_overkill:sawdust";
const FACE_NORMAL = {
  Up: [0, 1, 0], Down: [0, -1, 0], East: [1, 0, 0], West: [-1, 0, 0], North: [0, 0, -1], South: [0, 0, 1],
};
// The cut ray sees passable blocks (vines, glow lichen, cobwebs can be cut); when its first hit is not cuttable (tall grass,
// a flower, a torch, fire, or a solid block) the same ray again with solid blocks only finds what is behind it, like the
// flamethrower behind fire. Liquids are skipped by both. maxDistance is a step budget, set by blockInReach.
const RAY_OPTIONS = { maxDistance: 0, includePassableBlocks: true, includeLiquidBlocks: false };
const SOLID_RAY_OPTIONS = { maxDistance: 0, includePassableBlocks: false, includeLiquidBlocks: false };
// Line of sight to a mob (cone and aimed): solid blocks only, said explicitly (tall grass, flowers and water do not block).
const LOS_OPTIONS = { maxDistance: 0, includePassableBlocks: false, includeLiquidBlocks: false };
const QUERY = { location: { x: 0, y: 0, z: 0 }, maxDistance: 0, closest: QUERY_SCAN, excludeTypes: EXCLUDED_TYPES, excludeFamilies: EXCLUDED_FAMILIES };
// Through blocks: passable blocks (tall grass) stop an entity ray even with includePassableBlocks false (MCPE-191405, owner,
// 1.26.65), so blocks are ignored and LOS_OPTIONS decides walls. maxDistance = a generous budget, the hits are cut to the reach.
const AIM_RAY = { maxDistance: 0, excludeTypes: EXCLUDED_TYPES, excludeFamilies: EXCLUDED_FAMILIES, ignoreBlockCollision: true };
const DUST = { x: 0, y: 0, z: 0 };
const AIM = { x: 0, y: 0, z: 0 }; // reused: the ray origin of the current pulse (aimOrigin)

// Tests replace the Molang map factory (the mock server has no MolangVariableMap).
export const hooks = { newMolangMap: () => new server.MolangVariableMap() };

function stateOf(session) {
  return session.fx ?? (session.fx = { pulses: 0, aim: newAim(), started: false, cutting: false });
}

function onStart(session) {
  stateOf(session).started = true;
  playDef(session.player, SOUNDS.start);
}

function onEnd(session) {
  if (session.fx?.started) playDef(session.player, SOUNDS.stop);
}

function onPulse(session) {
  const player = session.player;
  const fx = stateOf(session);
  const n = fx.pulses++;
  const dimension = player.dimension;
  const gameMode = player.getGameMode();
  const reach = reachFor(gameMode, inputMode(player));
  cutBlock(player, dimension, fx, gameMode, reach.block);
  if (mobPulse(n)) hurtMobs(player, dimension, reach.entity);
  const engine = fx.cutting ? SOUNDS.cut : SOUNDS.run;
  if (runDue(engine, n)) playDef(player, engine);
}

// The input mode picks the touch or the pointer reach row; unreadable (a throw) = the pointer row.
function inputMode(player) {
  try { return player.inputInfo.lastInputModeUsed; } catch { return undefined; }
}

// ---- blocks ----
const canCut = (block, gameMode) => cuttable({ typeId: block.typeId, isLiquid: block.isLiquid, gameMode, hasTag: (tag) => block.hasTag(tag) });

// The cuttable block in the sights, or undefined: at most 2 block rays. Nothing in reach for the passable-inclusive ray means
// nothing for the solid-only one either (it stops at a subset of the same cells), so the second ray is skipped then.
function cutTarget(dimension, origin, dir, reach, gameMode) {
  const first = blockInReach(dimension, origin, dir, reach, RAY_OPTIONS);
  if (!first) return undefined;
  if (canCut(first.block, gameMode)) return first;
  const behind = blockInReach(dimension, origin, dir, reach, SOLID_RAY_OPTIONS);
  return behind && canCut(behind.block, gameMode) ? behind : undefined;
}

function cutBlock(player, dimension, fx, gameMode, reach) {
  const hit = cutTarget(dimension, aimOrigin(player, AIM), player.getViewDirection(), reach, gameMode);
  const block = hit?.block;
  if (!block) {
    clearAim(fx.aim);
    fx.cutting = false;
    return;
  }
  fx.cutting = true;
  const { x, y, z } = block;
  if (aimAt(fx.aim, x, y, z)) dimension.runCommand(`setblock ${x} ${y} ${z} air destroy`);
  // cosmetics last and guarded: a failure here must never block a cut
  try {
    // faceLocation is relative to the block's corner, not a world position
    const at = hit.faceLocation;
    DUST.x = x + (at ? at.x : 0.5);
    DUST.y = y + (at ? at.y : 0.5);
    DUST.z = z + (at ? at.z : 0.5);
    const normal = FACE_NORMAL[hit.face] ?? FACE_NORMAL.Up;
    const variables = hooks.newMolangMap();
    variables.setVector3("variable.normal", { x: normal[0], y: normal[1], z: normal[2] });
    dimension.spawnParticle(PARTICLE_DUST, DUST, variables);
  } catch (error) { console.error(`overkill saw cosmetics failed: ${error}`); }
}

// ---- mobs ----
function hurtMobs(player, dimension, reach) {
  const eye = aimOrigin(player, AIM);
  const dir = player.getViewDirection();
  const range = coneRange(reach);
  coneQuery(eye, dir, range, QUERY);
  const pvp = world.gameRules.pvp;
  const hurt = [];
  for (const entity of dimension.getEntities(QUERY)) {
    if (hurt.length >= QUERY_CAP) break;
    if (entity.id === player.id || !entity.isValid || !canHurt(entity.typeId, pvp)) continue;
    const body = bodyInCone(eye, dir, entity.location, entity.getHeadLocation(), range);
    if (!body) continue;
    const dx = body.x - eye.x;
    const dy = body.y - eye.y;
    const dz = body.z - eye.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 0.3 && blockInReach(dimension, eye, { x: dx / dist, y: dy / dist, z: dz / dist }, dist, LOS_OPTIONS)) continue; // a solid block is in the way
    hit(player, entity, hurt);
  }
  if (hurt.length >= QUERY_CAP) return;
  AIM_RAY.maxDistance = reachBudget(reach);
  const aimed = aimedTarget(dimension.getEntitiesFromRay(eye, dir, AIM_RAY), player.id, hurt, pvp, reach);
  if (aimed && !blockBefore(dimension, eye, dir, aimed.distance, LOS_OPTIONS)) hit(player, aimed.entity, hurt); // a solid block in front of the hitbox
}

function hit(player, entity, hurt) {
  hurt.push(entity.id);
  entity.applyDamage(DAMAGE, { cause: "entityAttack", damagingEntity: player });
}

export const saw = { period: PULSE_TICKS, onStart, onPulse, onEnd };
