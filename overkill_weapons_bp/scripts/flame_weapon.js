// Flamethrower effect (milestones 2 and 3): plugs into the fuel session loop of fuel_weapons.js as an effect module
// ({ period, onPulse(session) }). One pulse every 5 ticks per user while the weapon is in use with fuel.
// Per pulse: <= 3 block rays (+ <= 3 solid-only continuation rays when a ray hits fire) + 1 jet-reach ray + <= 1 cell read
// + <= 1 placement + 1 particle, and on every second pulse 1 capped entity query + <= 8 line-of-sight rays. Nothing grows
// with the world; no per-block memory. Under water the session loop stalls the weapon, so no pulse runs there.
import * as server from "@minecraft/server";
import {
  PULSE_TICKS, ORIGIN_OFFSET, QUERY_AHEAD, QUERY_DROP, QUERY_RADIUS, QUERY_CAP, EXCLUDED_TYPES, RAY_RANGE, DAMAGE, BURN_SECONDS,
  DIFFICULTY_VALUE, damagePulse, canHurt, bodyInCone, flameRays, rollIgnite, fireAllowed, cellAllowsFire, fireTargetKind,
  isFireBlock, tooCloseToBody, needsRoll, jetReach, JET_REACH,
} from "./flame_rules.js";
import { describeBlock, isPlant } from "./flammability.js";
import { playDef, runDue } from "./weapon_sounds.js";

const { world } = server;

export const FIRE_SETTING = "okw:flamethrower_fire";
// Sounds (owner picks 2026-12-04, docs/AUDIO.md): see weapon_sounds.js. A pulse is 5 ticks, so a segment every 2 pulses
// = 0.5 s; the first segment starts at pulse 2 (0.5 s), over the tail of the 0.7 s ignition.
export const SOUNDS = {
  start: { id: "okw.flamethrower.start" },
  run: { id: "okw.flamethrower.run", everyPulses: 2, firstPulse: 2 },
  stop: { id: "okw.flamethrower.stop" },
};
// The jet: custom particle (RP particles/flame_jet.json). Molang variables: variable.direction (unit view vector) and
// variable.reach (blocks, shortened to the first solid block on the centre ray). One emitter per pulse.
const PARTICLE_JET = "okw:flame_jet";
const JET_DROP = 0.2; // the jet leaves a little below the eye (the weapon in the hand)
const FIRE = "minecraft:fire";
const AIR = "minecraft:air";
const FACE_STEP = {
  Up: [0, 1, 0], Down: [0, -1, 0], East: [1, 0, 0], West: [-1, 0, 0], North: [0, 0, -1], South: [0, 0, 1],
};
const QUERY = { location: { x: 0, y: 0, z: 0 }, maxDistance: QUERY_RADIUS, closest: QUERY_CAP, excludeTypes: EXCLUDED_TYPES };
const RAY_OPTIONS = { maxDistance: RAY_RANGE, includePassableBlocks: true, includeLiquidBlocks: true };
// Behind a fire block: the same ray again, solid blocks only (fire is passable, plants behind it are skipped).
const SOLID_RAY_OPTIONS = { maxDistance: RAY_RANGE, includePassableBlocks: false, includeLiquidBlocks: true };
const JET_RAY_OPTIONS = { maxDistance: JET_REACH, includePassableBlocks: false, includeLiquidBlocks: false };

// Rain per dimension, from the weather event: 2.8.0 has no weather read. Unknown at world load = clear (a limit).
const raining = new Map();
// The event names the dimension as a plain string; key both sides without the namespace so they always match.
const dimKey = (id) => (id.startsWith("minecraft:") ? id.slice(10) : id);
// Called once when fuel_weapons.js loads (the effect hook's optional init).
function init() {
  raining.clear();
  world.afterEvents.weatherChange.subscribe(({ dimension, newWeather }) => {
    raining.set(dimKey(dimension), newWeather !== "Clear");
  });
}

// Tests drive randomness and the Molang map through this hook (the mock server has no MolangVariableMap).
export const hooks = { random: Math.random, newMolangMap: () => new server.MolangVariableMap() };

function stateOf(session) {
  return session.fx ?? (session.fx = { pulses: 0, started: false });
}

function onStart(session) {
  stateOf(session).started = true;
  playDef(session.player.dimension, session.player.getHeadLocation(), SOUNDS.start);
}

function onEnd(session) {
  if (session.fx?.started) playDef(session.player.dimension, session.player.getHeadLocation(), SOUNDS.stop);
}

function onPulse(session) {
  const player = session.player;
  const fx = stateOf(session);
  const n = fx.pulses++;
  const dimension = player.dimension;
  const head = player.getHeadLocation();
  const dir = player.getViewDirection();
  const origin = { x: head.x + dir.x * ORIGIN_OFFSET, y: head.y + dir.y * ORIGIN_OFFSET, z: head.z + dir.z * ORIGIN_OFFSET };

  // logic first, cosmetics last: a cosmetic failure must never block the damage or the ignition
  if (damagePulse(n)) hurtMobs(player, dimension, origin, dir);
  const gameMode = player.getGameMode();
  if (fireAllowed({ setting: world.getPackSettings()[FIRE_SETTING], gameMode, doFireTick: world.gameRules.doFireTick })) {
    igniteBlocks(dimension, origin, dir, n, player.location, head);
  }
  try {
    if (runDue(SOUNDS.run, n)) playDef(dimension, origin, SOUNDS.run);
    spawnJet(dimension, origin, dir);
  } catch (error) { console.error(`okw flame cosmetics failed: ${error}`); }
}

// ---- the visible jet ----
function spawnJet(dimension, origin, dir) {
  const hit = dimension.getBlockFromRay(origin, dir, JET_RAY_OPTIONS);
  let distance;
  if (hit) { // the hit point is the block corner + faceLocation (faceLocation is relative to the block)
    const at = hit.faceLocation;
    const px = hit.block.x + (at ? at.x : 0.5);
    const py = hit.block.y + (at ? at.y : 0.5);
    const pz = hit.block.z + (at ? at.z : 0.5);
    distance = Math.hypot(px - origin.x, py - origin.y, pz - origin.z);
  }
  const variables = hooks.newMolangMap();
  variables.setVector3("variable.direction", dir);
  variables.setFloat("variable.reach", jetReach(distance));
  dimension.spawnParticle(PARTICLE_JET, { x: origin.x, y: origin.y - JET_DROP, z: origin.z }, variables);
}

// ---- mobs ----
function hurtMobs(player, dimension, origin, dir) {
  const center = QUERY.location;
  center.x = origin.x + dir.x * QUERY_AHEAD;
  center.y = origin.y + dir.y * QUERY_AHEAD - QUERY_DROP;
  center.z = origin.z + dir.z * QUERY_AHEAD;
  const found = dimension.getEntities(QUERY);
  const pvp = world.gameRules.pvp;
  for (const entity of found) {
    if (entity.id === player.id || !entity.isValid || !canHurt(entity.typeId, pvp)) continue;
    const body = bodyInCone(origin, dir, entity.location, entity.getHeadLocation());
    if (!body) continue;
    const dx = body.x - origin.x;
    const dy = body.y - origin.y;
    const dz = body.z - origin.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 0.3 && dimension.getBlockFromRay(origin, { x: dx / dist, y: dy / dist, z: dz / dist }, { maxDistance: dist })) continue; // a solid block is in the way
    entity.applyDamage(DAMAGE, { cause: "fire", damagingEntity: player });
    if (entity.isValid) entity.setOnFire(BURN_SECONDS, true);
  }
}

// ---- blocks ----
function igniteBlocks(dimension, origin, dir, pulse, feet, head) {
  const rays = flameRays(dir, pulse);
  const difficulty = DIFFICULTY_VALUE[world.getDifficulty()] ?? 2;
  let lastX = NaN;
  let lastY = NaN;
  let lastZ = NaN;
  for (const ray of rays) {
    let hit = dimension.getBlockFromRay(origin, ray, RAY_OPTIONS);
    // a fire block does not end the ray: look behind it with a solid-only ray from the same origin
    if (hit && isFireBlock(hit.block.typeId)) hit = dimension.getBlockFromRay(origin, ray, SOLID_RAY_OPTIONS);
    if (!hit) continue;
    const block = hit.block;
    // includeLiquidBlocks makes a liquid the ray's hit, and no liquid is flammable: the ray ends there without a roll.
    if (block.x === lastX && block.y === lastY && block.z === lastZ) continue; // two rays on one block roll once
    lastX = block.x; lastY = block.y; lastZ = block.z;
    const info = describeBlock(block.typeId, (tag) => block.hasTag(tag));
    if (!info || block.isWaterlogged) continue;
    if (needsRoll(info.kind) && !rollIgnite(info.odds, difficulty, hooks.random)) continue; // campfire, candle, TNT: no roll
    if (apply(dimension, block, hit.face, info, feet, head)) return; // at most one placement per pulse
  }
}

function skyOpen(dimension, cell) {
  const top = dimension.getTopmostBlock({ x: cell.x, z: cell.z });
  return !top || top.y < cell.y;
}

// Returns true when something changed.
function apply(dimension, block, face, info, feet, head) {
  if (info.kind === "tnt" || info.kind === "campfire" || info.kind === "candle") {
    if (tooCloseToBody(block, feet, head)) return false; // the extra itself is the cell: not right next to the user
    return info.kind === "tnt" ? primeTnt(dimension, block) : lightBlock(dimension, block, info.kind);
  }
  if (info.kind === "infiniburn" && face !== "Up") return false;
  let cell = block;
  if (info.kind !== "plant") {
    const step = FACE_STEP[face];
    if (!step) return false;
    cell = dimension.getBlock({ x: block.x + step[0], y: block.y + step[1], z: block.z + step[2] });
    if (!cell) return false;
  }
  if (tooCloseToBody(cell, feet, head)) return false; // never a fire in the cell beside the user
  const target = info.kind === "plant" ? "replace" : fireTargetKind(cell.typeId, isPlant(cell.typeId));
  if (target === "none") return false;
  const rain = raining.get(dimKey(dimension.id)) === true;
  if (!cellAllowsFire({ liquid: cell.isLiquid, waterlogged: cell.isWaterlogged, raining: rain, skyAccess: rain && skyOpen(dimension, cell) })) return false;
  cell.setType(info.kind === "infiniburn" ? info.fire : FIRE);
  return true;
}

// Rain gate for the extras: the block's own cell.
function extraAllowed(dimension, block) {
  const rain = raining.get(dimKey(dimension.id)) === true;
  return cellAllowsFire({ liquid: false, waterlogged: block.isWaterlogged, raining: rain, skyAccess: rain && skyOpen(dimension, block) });
}

function lightBlock(dimension, block, kind) {
  if (!extraAllowed(dimension, block)) return false;
  const permutation = block.permutation;
  const state = kind === "campfire" ? "extinguished" : "lit";
  const unlit = kind === "campfire"; // an extinguished campfire has extinguished=true, an unlit candle lit=false
  if (permutation.getState(state) !== unlit) return false; // already burning
  block.setPermutation(permutation.withState(state, !unlit));
  return true;
}

function primeTnt(dimension, block) {
  if (!extraAllowed(dimension, block)) return false;
  block.setType(AIR);
  dimension.spawnEntity("minecraft:tnt", { x: block.x + 0.5, y: block.y, z: block.z + 0.5 });
  return true;
}

export const flamethrower = { period: PULSE_TICKS, init, onStart, onPulse, onEnd };
