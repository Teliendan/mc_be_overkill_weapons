// Flamethrower effect: plugs into the fuel session loop of fuel_weapons.js as an effect module
// ({ period, onPulse(session) }). One pulse every 5 ticks per user while the weapon is in use with fuel.
// Per pulse: <= 3 block rays (+ <= 3 solid-only continuation rays when a ray hits fire) + 1 jet-reach ray; ignition is
// pure string checks on the hit's type id (no tag read, no table), then per ray whose roll succeeds <= 1 face-cell read
// (+ 1 `getTopmostBlock` while it rains), and <= 1 placement per pulse (fire, soul fire, a lit extra or primed TNT: one
// setType/setPermutation, + 1 spawnEntity for TNT); <= 1 melt (the centre ray's hit is reused: no extra ray; one setType,
// one fizz sound, only when a block melts or a wet sponge dries, + 1 steam particle for the sponge) + 1 particle, and on
// every second pulse 1 capped entity query + <= 8 line-of-sight rays + <= 8 family checks (entity.matches) + <= 8 creeper
// primings (one triggerEvent each, once per creeper per fuse: a Map of the creepers primed in the last 2 s, pruned when one
// is added). Nothing grows with the world; no per-block memory (the primed-creeper Map only for the length of a fuse).
// Every tick while firing (not only on pulses: a projectile can cross the flame between two): 1 capped projectile query
// (family `projectile`, <= 8 back), per projectile a pure path test, <= 1 family check (entity.matches) for an unknown id, and
// for each one in the cone 1 line-of-sight ray + 1 remove + 1 particle (+ <= 1 fizz a tick), or our grenade's detonation.
// Under water the session loop stalls the weapon, so no pulse runs there.
import * as server from "@minecraft/server";
import {
  PULSE_TICKS, ORIGIN_OFFSET, QUERY_AHEAD, QUERY_DROP, QUERY_RADIUS, QUERY_CAP, EXCLUDED_TYPES, EXCLUDED_FAMILIES, RAY_RANGE, DAMAGE, BURN_SECONDS,
  damagePulse, canHurt, bodyInCone, flameRays, rollIgnite, fireAllowed, cellAllowsFire, cellTakesFire, hitKind, fireFor,
  faceTakesFire, isFireBlock, tooCloseToBody, needsRoll, jetShot, JET_REACH, meltAllowed, meltResult, meltPuff, MELT_TICKS, ICICLE, attachmentSide, icicleMelts,
  MELT_SOUND, CREEPER_QUERY, CREEPER_PRIME_EVENT, primeOnce,
  PROJECTILE_FAMILY, ARROW_QUERY, BURN_QUERY_AHEAD, BURN_QUERY_RADIUS, BURN_CAP, NOT_BURNT, burnKind, burnPuff, pathInCone, hiddenBehind,
} from "./flame_rules.js";
import { playDef, runDue, okwDef } from "./weapon_sounds.js";
import { newAim, clearAim, aimAt, aimOrigin } from "./saw_rules.js";
import { blockInReach, hitDistance } from "./ray_reach.js"; // the chainsaw's one-block-in-the-sights timer

const { world, system } = server;

export const FIRE_SETTING = "tel_overkill:flamethrower_fire";
// Sounds (owner picks, docs/AUDIO.md): see weapon_sounds.js. A pulse is 5 ticks, so a segment every 2 pulses
// = 0.5 s; the first segment starts at pulse 2 (0.5 s), over the tail of the 0.7 s ignition.
export const SOUNDS = {
  start: okwDef("tel_overkill.flamethrower.start"),
  run: okwDef("tel_overkill.flamethrower.run", { everyPulses: 2, firstPulse: 2 }),
  stop: okwDef("tel_overkill.flamethrower.stop"),
};
// The jet: custom particle (RP particles/flame_jet.json). Molang variables: variable.direction (unit view vector) and
// variable.reach (blocks, shortened to the first solid block on the centre ray). One emitter per pulse.
const PARTICLE_JET = "tel_overkill:flame_jet";
const JET_SHOT = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, reach: 0 }; // reused: nozzle point, aim direction, reach
const JET_DIRECTION = { x: 0, y: 0, z: 1 }; // reused Molang vector
const JET_AT = { x: 0, y: 0, z: 0 }; // reused spawn location
const AIM = { x: 0, y: 0, z: 0 }; // reused: the aim origin of the current pulse (aimOrigin: the head)
const AIR = "minecraft:air";
const FACE_STEP = {
  Up: [0, 1, 0], Down: [0, -1, 0], East: [1, 0, 0], West: [-1, 0, 0], North: [0, 0, -1], South: [0, 0, 1],
};
const QUERY = { location: { x: 0, y: 0, z: 0 }, maxDistance: QUERY_RADIUS, closest: QUERY_CAP, excludeTypes: EXCLUDED_TYPES, excludeFamilies: EXCLUDED_FAMILIES };
const BURN_QUERY = { location: { x: 0, y: 0, z: 0 }, maxDistance: BURN_QUERY_RADIUS, closest: BURN_CAP, families: [PROJECTILE_FAMILY], excludeTypes: NOT_BURNT };
// A projectile type that reacts to the flame its own way: type id -> handler(projectile), called instead of burning it (the
// grenade goes off: main.js). Registered at load.
export const burnHandlers = new Map();
// Liquids are see-through for the flame (owner): a water surface does not end a ray, so the flame reaches the
// block beyond or below it, like the visible jet (JET_RAY_OPTIONS) and the crosshair. No fire is ever placed in a liquid
// (cellAllowsFire); ice under a water surface melts. With liquids included, the water from the previous melt caught the
// ray aimed at the next ice block and nothing melted (owner's ice row, 1.26.65).
const RAY_OPTIONS = { maxDistance: 0, includePassableBlocks: true, includeLiquidBlocks: false };
// Behind a fire block: the same ray again, solid blocks only (fire is passable, plants behind it are skipped).
const SOLID_RAY_OPTIONS = { maxDistance: 0, includePassableBlocks: false, includeLiquidBlocks: false };
// Line of sight to a mob: solid blocks only, said explicitly (block rays skip passable blocks and liquids by default; tall
// grass does not shield a mob. MCPE-191405, grass stopping a ray, is an entity-ray bug: the flame casts no entity ray).
const LOS_OPTIONS = { maxDistance: 0, includePassableBlocks: false, includeLiquidBlocks: false };
const JET_RAY_OPTIONS = { maxDistance: 0, includePassableBlocks: false, includeLiquidBlocks: false };

// Rain per dimension, from the weather event: the stable API has no weather read. Unknown at world load = clear (a limit).
const raining = new Map();
// The event names the dimension as a plain string; key both sides without the namespace so they always match.
const dimKey = (id) => (id.startsWith("minecraft:") ? id.slice(10) : id);
// Creepers primed by any user: entity id -> tick the memory ends (flame_rules.js primeOnce; shared, so a second user does not
// prime the same creeper again).
const primed = new Map();
// Called once when fuel_weapons.js loads (the effect hook's optional init).
function init() {
  raining.clear();
  primed.clear();
  world.afterEvents.weatherChange.subscribe(({ dimension, newWeather }) => {
    raining.set(dimKey(dimension), newWeather !== "Clear");
  });
}

// Tests drive randomness and the Molang map through this hook (the mock server has no MolangVariableMap).
export const hooks = { random: Math.random, newMolangMap: () => new server.MolangVariableMap() };

function stateOf(session) {
  return session.fx ?? (session.fx = { pulses: 0, started: false, aim: newAim() });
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
  const head = aimOrigin(player, AIM); // nozzle, rays and mob cone start at the head
  const dir = player.getViewDirection();
  const origin = { x: head.x + dir.x * ORIGIN_OFFSET, y: head.y + dir.y * ORIGIN_OFFSET, z: head.z + dir.z * ORIGIN_OFFSET };

  // logic first, cosmetics last: a cosmetic failure must never block the damage or the ignition
  if (damagePulse(n)) hurtMobs(player, dimension, origin, dir);
  const gameMode = player.getGameMode();
  const setting = world.getPackSettings()[FIRE_SETTING];
  const fire = fireAllowed({ setting, gameMode, doFireTick: world.gameRules.doFireTick });
  const melt = meltAllowed({ setting, gameMode });
  if (melt) {
    const centre = castRay(dimension, origin, dir); // the centre ray: melting and ignition share it
    meltBlock(player, dimension, centre, fx.aim);
    if (fire) igniteBlocks(dimension, origin, dir, n, player.location, player.getHeadLocation(), centre); // the body test uses the real head
  } else clearAim(fx.aim);
  try {
    if (runDue(SOUNDS.run, n)) playDef(player, SOUNDS.run);
    spawnJet(dimension, head, origin, dir);
  } catch (error) { console.error(`overkill flame cosmetics failed: ${error}`); }
}

// ---- the visible jet ----
// The particle leaves the weapon's nozzle (right, down, forward of the eye) and is aimed at the point the centre ray reaches;
// the centre ray itself (damage, ignition) is untouched. One particle is seen by everybody: in third person the nozzle is
// near the right hand.
function spawnJet(dimension, head, origin, dir) {
  const hit = blockInReach(dimension, origin, dir, JET_REACH, JET_RAY_OPTIONS);
  const distance = hit ? hitDistance(hit, origin, dir) : undefined;
  const variables = hooks.newMolangMap();
  const shot = jetShot(head, dir, origin, distance, JET_SHOT);
  JET_DIRECTION.x = shot.dx; JET_DIRECTION.y = shot.dy; JET_DIRECTION.z = shot.dz;
  variables.setVector3("variable.direction", JET_DIRECTION);
  variables.setFloat("variable.reach", shot.reach);
  JET_AT.x = shot.x; JET_AT.y = shot.y; JET_AT.z = shot.z;
  dimension.spawnParticle(PARTICLE_JET, JET_AT, variables);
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
    if (dist > 0.3 && blockInReach(dimension, origin, { x: dx / dist, y: dy / dist, z: dz / dist }, dist, LOS_OPTIONS)) continue; // a solid block is in the way
    entity.applyDamage(DAMAGE, { cause: "fire", damagingEntity: player });
    if (!entity.isValid) continue;
    entity.setOnFire(BURN_SECONDS, true);
    // a creeper (family `creeper`, any add-on) is primed like flint and steel: it hisses, swells and explodes after its fuse
    // (vanilla's own event); a creeper-family mob without that event throws, and is then only hurt and burnt
    if (entity.matches(CREEPER_QUERY) && primeOnce(primed, entity.id, system.currentTick)) {
      try { entity.triggerEvent(CREEPER_PRIME_EVENT); } catch { /* no vanilla prime event on this mob */ }
    }
  }
}

// ---- projectiles (every tick) ----
function onTick(session) {
  const player = session.player;
  const head = aimOrigin(player, AIM);
  const dir = player.getViewDirection();
  const origin = { x: head.x + dir.x * ORIGIN_OFFSET, y: head.y + dir.y * ORIGIN_OFFSET, z: head.z + dir.z * ORIGIN_OFFSET };
  burnProjectiles(player, player.dimension, origin, dir);
}

function burnProjectiles(player, dimension, origin, dir) {
  const center = BURN_QUERY.location;
  center.x = origin.x + dir.x * BURN_QUERY_AHEAD;
  center.y = origin.y + dir.y * BURN_QUERY_AHEAD;
  center.z = origin.z + dir.z * BURN_QUERY_AHEAD;
  let fizzed = false;
  for (const projectile of dimension.getEntities(BURN_QUERY)) {
    if (!projectile.isValid) continue;
    const typeId = projectile.typeId;
    const handler = burnHandlers.get(typeId);
    const known = handler ? undefined : burnKind(typeId);
    const at = projectile.location;
    const point = pathInCone(origin, dir, at, projectile.getVelocity());
    if (!point || hidden(dimension, origin, point)) continue;
    if (handler) { handler(projectile); continue; }
    const kind = known ?? (projectile.matches(ARROW_QUERY) ? "smoke" : undefined);
    if (!kind) continue;
    const where = { x: at.x, y: at.y, z: at.z };
    projectile.remove();
    try {
      dimension.spawnParticle(burnPuff(kind), where);
      if (kind === "steam" && !fizzed) { fizzed = true; playDef(player, MELT_SOUND); }
    } catch { /* cosmetic only */ }
  }
}

// Is a solid block in the way to `point`? (SIGHT_MARGIN in flame_rules.js: an arrow stuck in a block still counts.)
function hidden(dimension, origin, point) {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const dz = point.z - origin.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.3) return false;
  const ray = { x: dx / dist, y: dy / dist, z: dz / dist };
  const hit = blockInReach(dimension, origin, ray, dist, LOS_OPTIONS);
  return !!hit && hiddenBehind(hitDistance(hit, origin, ray), dist);
}

// ---- blocks ----
// One block ray; a fire block does not end it: look behind it with a solid-only ray from the same origin.
function castRay(dimension, origin, ray) {
  const hit = blockInReach(dimension, origin, ray, RAY_RANGE, RAY_OPTIONS);
  return hit && isFireBlock(hit.block.typeId) ? blockInReach(dimension, origin, ray, RAY_RANGE, SOLID_RAY_OPTIONS) : hit;
}

// Melting: only the block the centre ray hits (includePassableBlocks, so thin snow layers count) and only one block in the
// sights per user (aim = three numbers + a tick count, restart on a new cell). No per-block memory. A wet sponge dries
// the same way (meltResult), with a steam puff.
function meltBlock(player, dimension, hit, aim) {
  const block = hit?.block;
  const typeId = block?.typeId;
  const result = block && meltResult(typeId, dimension.id);
  // An icicle breaks unless it is the base (one state read + one neighbour read, only for the block in the sights).
  const breaks = !result && typeId === ICICLE && !isIcicleBase(block);
  if (!result && !breaks) { clearAim(aim); return; }
  if (!aimAt(aim, block.x, block.y, block.z, PULSE_TICKS, MELT_TICKS)) return;
  if (breaks) {
    // Like a player break: the segment drops as an item and the segments below a hanging one fall natively.
    try { dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`); } catch { clearAim(aim); return; }
  } else block.setType(result);
  playDef(player, MELT_SOUND); // cosmetic: playDef never throws
  const puff = meltPuff(typeId);
  if (puff) {
    try { dimension.spawnParticle(puff, { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 }); } catch { /* cosmetic only */ }
  }
}

// The base segment of an icicle: the neighbour toward its attachment is not an icicle (a lone icicle is its own base).
function isIcicleBase(block) {
  const side = attachmentSide(block.permutation.getState("hanging") === true);
  return !icicleMelts(block[side]()?.typeId);
}

// Ignition (design weapons.md, Ignition): each distinct block a ray hits rolls IGNITE_CHANCE (extras: no roll); the first success that
// passes the gates places, then the pulse is done.
function igniteBlocks(dimension, origin, dir, pulse, feet, head, centre) {
  const rays = flameRays(dir, pulse);
  let lastX = NaN;
  let lastY = NaN;
  let lastZ = NaN;
  for (const ray of rays) {
    const hit = ray === dir ? centre : castRay(dimension, origin, ray); // rays[0] is the centre ray, already cast
    if (!hit) continue;
    const block = hit.block;
    if (block.x === lastX && block.y === lastY && block.z === lastZ) continue; // two rays on one block roll once
    lastX = block.x; lastY = block.y; lastZ = block.z;
    if (block.isWaterlogged) continue; // a wet block takes no fire (its face cell may be dry air)
    const typeId = block.typeId;
    const kind = hitKind(typeId);
    if (needsRoll(kind) && !rollIgnite(hooks.random)) continue; // campfire, candle, TNT: no roll
    if (apply(dimension, block, typeId, hit.face, kind, feet, head)) return; // at most one placement per pulse
  }
}

function skyOpen(dimension, cell) {
  const top = dimension.getTopmostBlock({ x: cell.x, z: cell.z });
  return !top || top.y < cell.y;
}

// Returns true when something changed.
function apply(dimension, block, typeId, face, kind, feet, head) {
  if (kind === "tnt" || kind === "campfire" || kind === "candle") {
    if (tooCloseToBody(block, feet, head)) return false; // the extra itself is the cell: not right next to the user
    if (behindLiquid(dimension, block, face)) return false; // reached through water: heat passes, fire does not
    return kind === "tnt" ? primeTnt(dimension, block) : lightBlock(dimension, block, kind);
  }
  // any other block keeps its cell: the fire goes into the cell the ray came through
  const step = FACE_STEP[face];
  if (!step || !faceTakesFire(face)) return false;
  const cell = dimension.getBlock({ x: block.x + step[0], y: block.y + step[1], z: block.z + step[2] });
  if (!cell || tooCloseToBody(cell, feet, head)) return false; // never a fire in the cell beside the user
  if (!cellTakesFire(cell.typeId)) return false; // the cell must be air
  const rain = raining.get(dimKey(dimension.id)) === true;
  if (!cellAllowsFire({ liquid: cell.isLiquid, waterlogged: cell.isWaterlogged, raining: rain, skyAccess: rain && skyOpen(dimension, cell) })) return false;
  cell.setType(fireFor(typeId, face));
  return true;
}

// The rays see through liquids, so an extra under water can be hit: the cell its hit face looks into must not be a liquid.
function behindLiquid(dimension, block, face) {
  const step = FACE_STEP[face];
  if (!step) return false;
  return dimension.getBlock({ x: block.x + step[0], y: block.y + step[1], z: block.z + step[2] })?.isLiquid === true;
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

export const flamethrower = { period: PULSE_TICKS, init, onStart, onPulse, onTick, onEnd };
