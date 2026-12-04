// Chainsaw effect (milestone 4): plugs into the fuel session loop of fuel_weapons.js as an effect module
// ({ period, onPulse(session) }). One pulse every 2 ticks per user while the weapon is in use with fuel.
// Per pulse: 1 view ray; on a cut +1 command; on every 5th pulse 1 capped entity query (closest 4) + <= 4 line-of-sight
// rays. Nothing grows with the world; no per-block memory beyond the one block in the sights.
import {
  PULSE_TICKS, REACH, QUERY_AHEAD, QUERY_DROP, QUERY_RADIUS, QUERY_CAP, EXCLUDED_TYPES, DAMAGE, cuttable, newAim, clearAim, aimAt,
  mobPulse, canHurt, bodyInCone,
} from "./saw_rules.js";
import { world } from "@minecraft/server";

// Placeholder feedback, all vanilla ids (sound ids from the vanilla sound_definitions: mob.bee.loop sits in the versioned
// vanilla_1.14 pack, dig.wood in the base pack; particle basic_crit_particle from the vanilla particles).
const SOUND_ENGINE = "mob.bee.loop";
const SOUND_CUT = "dig.wood";
const PARTICLE_DUST = "minecraft:basic_crit_particle";
const ENGINE_SOUND_EVERY = 3; // pulses between engine segments (0.3 s), always while the saw runs
const CUT_SOUND_EVERY = 2; // pulses between cutting sounds while sawing
const ENGINE_OPTIONS = { pitch: 0.5, volume: 0.6 };
const CUT_OPTIONS = { pitch: 1.4, volume: 0.6 };
const RAY_OPTIONS = { maxDistance: REACH, includePassableBlocks: false };
const QUERY = { location: { x: 0, y: 0, z: 0 }, maxDistance: QUERY_RADIUS, closest: QUERY_CAP, excludeTypes: EXCLUDED_TYPES };
const DUST = { x: 0, y: 0, z: 0 };

function stateOf(session) {
  return session.fx ?? (session.fx = { pulses: 0, aim: newAim() });
}

function onPulse(session) {
  const player = session.player;
  const fx = stateOf(session);
  const n = fx.pulses++;
  const dimension = player.dimension;
  if (n % ENGINE_SOUND_EVERY === 0) dimension.playSound(SOUND_ENGINE, player.getHeadLocation(), ENGINE_OPTIONS);
  cutBlock(player, dimension, fx, n);
  if (mobPulse(n)) hurtMobs(player, dimension);
}

// ---- blocks ----
function cutBlock(player, dimension, fx, n) {
  const hit = player.getBlockFromViewDirection(RAY_OPTIONS);
  const block = hit?.block;
  if (!block || !cuttable({ typeId: block.typeId, isLiquid: block.isLiquid, gameMode: player.getGameMode(), hasTag: (tag) => block.hasTag(tag) })) {
    clearAim(fx.aim);
    return;
  }
  const { x, y, z } = block;
  DUST.x = x + 0.5; DUST.y = y + 0.5; DUST.z = z + 0.5;
  const at = hit.faceLocation;
  if (at) { DUST.x = at.x; DUST.y = at.y; DUST.z = at.z; }
  dimension.spawnParticle(PARTICLE_DUST, DUST);
  if (n % CUT_SOUND_EVERY === 0) dimension.playSound(SOUND_CUT, DUST, CUT_OPTIONS);
  if (aimAt(fx.aim, x, y, z)) dimension.runCommand(`setblock ${x} ${y} ${z} air destroy`);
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
  for (const entity of dimension.getEntities(QUERY)) {
    if (entity.id === player.id || !entity.isValid || !canHurt(entity.typeId, pvp)) continue;
    const body = bodyInCone(eye, dir, entity.location, entity.getHeadLocation());
    if (!body) continue;
    const dx = body.x - eye.x;
    const dy = body.y - eye.y;
    const dz = body.z - eye.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 0.3 && dimension.getBlockFromRay(eye, { x: dx / dist, y: dy / dist, z: dz / dist }, { maxDistance: dist })) continue; // a solid block is in the way
    entity.applyDamage(DAMAGE, { cause: "entityAttack", damagingEntity: player });
  }
}

export const saw = { period: PULSE_TICKS, onPulse };
