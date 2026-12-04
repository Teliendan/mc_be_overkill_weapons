// Chainsaw effect (milestone 4): plugs into the fuel session loop of fuel_weapons.js as an effect module
// ({ period, onPulse(session) }). One pulse every 2 ticks per user while the weapon is in use with fuel.
// Per pulse: 1 view ray; on a cut +1 command; while cutting +1 particle; on every 5th pulse 1 capped entity query
// (closest 4) + <= 4 line-of-sight rays + 1 entity ray along the view. Nothing grows with the world; no per-block memory beyond the one block in the
// sights. The aim and the cut come first and never depend on the cosmetics (a failed particle or sound cannot block a cut).
import {
  PULSE_TICKS, REACH, QUERY_AHEAD, QUERY_DROP, QUERY_RADIUS, QUERY_CAP, EXCLUDED_TYPES, DAMAGE, cuttable, newAim, clearAim, aimAt,
  mobPulse, canHurt, bodyInCone, aimedTarget,
} from "./saw_rules.js";
import * as server from "@minecraft/server";
import { playDef, runDue, okwDef } from "./weapon_sounds.js";

const { world } = server;

// Sounds (owner picks 2026-12-04, docs/AUDIO.md): see weapon_sounds.js. A pulse is 2 ticks, so a segment every 5 pulses
// = 0.5 s; the first segment waits for the 1.0 s rev-up (pulse 5 = 0.5 s in, overlapping its tail). While the saw is on a
// cuttable block the segment is `cut` (the engine under load) instead of `run`.
export const SOUNDS = {
  start: okwDef("okw.chainsaw.start"),
  run: okwDef("okw.chainsaw.run", { everyPulses: 5, firstPulse: 5 }),
  cut: okwDef("okw.chainsaw.cut", { everyPulses: 5, firstPulse: 5 }),
  stop: okwDef("okw.chainsaw.stop"),
};
// Sawdust: custom particle (RP particles/sawdust.json), a short spray of wood bits and a few sparks from the cut point.
// Molang variable.normal = the outward normal of the face being cut (the spray leaves along it).
const PARTICLE_DUST = "okw:sawdust";
const FACE_NORMAL = {
  Up: [0, 1, 0], Down: [0, -1, 0], East: [1, 0, 0], West: [-1, 0, 0], North: [0, 0, -1], South: [0, 0, 1],
};
const RAY_OPTIONS = { maxDistance: REACH, includePassableBlocks: false };
const QUERY = { location: { x: 0, y: 0, z: 0 }, maxDistance: QUERY_RADIUS, closest: QUERY_CAP, excludeTypes: EXCLUDED_TYPES };
const AIM_RAY = { maxDistance: REACH, excludeTypes: EXCLUDED_TYPES }; // solid blocks stop it, passable and liquid do not
const DUST = { x: 0, y: 0, z: 0 };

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
  cutBlock(player, dimension, fx, n);
  if (mobPulse(n)) hurtMobs(player, dimension);
  const engine = fx.cutting ? SOUNDS.cut : SOUNDS.run;
  if (runDue(engine, n)) playDef(player, engine);
}

// ---- blocks ----
function cutBlock(player, dimension, fx, n) {
  const hit = player.getBlockFromViewDirection(RAY_OPTIONS);
  const block = hit?.block;
  if (!block || !cuttable({ typeId: block.typeId, isLiquid: block.isLiquid, gameMode: player.getGameMode(), hasTag: (tag) => block.hasTag(tag) })) {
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
  } catch (error) { console.error(`okw saw cosmetics failed: ${error}`); }
}

// ---- mobs ----
function hurtMobs(player, dimension) {
  const eye = player.getHeadLocation();
  const dir = player.getViewDirection();
  const center = QUERY.location;
  center.x = eye.x + dir.x * QUERY_AHEAD;
  center.y = eye.y + dir.y * QUERY_AHEAD - QUERY_DROP;
  center.z = eye.z + dir.z * QUERY_AHEAD;
  const pvp = world.gameRules.pvp;
  const hurt = [];
  for (const entity of dimension.getEntities(QUERY)) {
    if (entity.id === player.id || !entity.isValid || !canHurt(entity.typeId, pvp)) continue;
    const body = bodyInCone(eye, dir, entity.location, entity.getHeadLocation());
    if (!body) continue;
    const dx = body.x - eye.x;
    const dy = body.y - eye.y;
    const dz = body.z - eye.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 0.3 && dimension.getBlockFromRay(eye, { x: dx / dist, y: dy / dist, z: dz / dist }, { maxDistance: dist })) continue; // a solid block is in the way
    hit(player, entity, hurt);
  }
  if (hurt.length >= QUERY_CAP) return;
  const aimed = aimedTarget(player.getEntitiesFromViewDirection(AIM_RAY), player.id, hurt, pvp);
  if (aimed) hit(player, aimed, hurt);
}

function hit(player, entity, hurt) {
  hurt.push(entity.id);
  entity.applyDamage(DAMAGE, { cause: "entityAttack", damagingEntity: player });
}

export const saw = { period: PULSE_TICKS, onStart, onPulse, onEnd };
