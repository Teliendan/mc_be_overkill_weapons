// Railgun (design docs/design/railgun.md): hold to charge 2 s (zoom, native slowdown), release to fire a hitscan beam that
// pierces every mob on the line. Rules are pure (rail_rules.js); this file is the engine glue. The gun's durability bar is
// its charge (20 shots); the Charging Station refills it (station.js).
// Per charging user per tick: slot index + item type; the head block every 5 ticks; one sound or particle now and then.
// Per shot: 1 block ray, 1 entity ray, <= 10 damage + fireball removals, <= 13 particles, 1 sound, 1 item write.
import * as server from "@minecraft/server";
import {
  RAILGUN, ZOOM_FOV, ZOOM_SECONDS, RANGE, DAMAGE, EXCLUDED_TYPES, PROJECTILE_FAMILY,
  refuseReason, openCharge, chargeTick, releaseAction, afterShot, sortHits, beamSegment,
} from "./rail_rules.js";
import { isWaterBlock, blinkSlot, BLINK_TICKS, HOTBAR_SLOTS } from "./fuel_rules.js";
import { blockInReach, reachBudget, hitDistance } from "./ray_reach.js";
import { okwDef, playDef } from "./weapon_sounds.js";

const { world, system } = server;

// Sounds (placeholders from vanilla files under mod ids, docs/design/railgun.md section 7); each has its `.self` twin.
export const SOUNDS = {
  charge: [0, 1, 2, 3].map((k) => okwDef(`tel_overkill.railgun.charge_${k}`)), // CHARGE_SEGMENTS spin-up clips
  ready: okwDef("tel_overkill.railgun.ready"),
  hum: okwDef("tel_overkill.railgun.hum"),
  shot: okwDef("tel_overkill.railgun.shot"),
  cancel: okwDef("tel_overkill.railgun.cancel"),
};
const SOUND_EMPTY_CLICK = "random.click";
const SOUND_WATER = "tel_overkill.weapon.water_fizz.self"; // the shared under-water refusal (docs/AUDIO.md)
const CLICK_GAP_TICKS = 10; // a refused press repeats while the button is held

// Particles (RP particles/rail_*.json). Molang: variable.direction (unit), variable.length, variable.count.
const PARTICLE_BEAM = "tel_overkill:rail_beam";
const PARTICLE_SPARKS = "tel_overkill:rail_sparks";
const PARTICLE_IMPACT = "tel_overkill:rail_impact";
const PARTICLE_READY = "tel_overkill:rail_ready";

// The zoom is an FOV override that outlives the script (a reload mid-charge): a player marker says one is set.
const ZOOM_PROPERTY = "tel_overkill:rail_zoom";

// The wall: solid blocks only, passable blocks and liquids skipped (grass, flowers, water and lava surfaces do not stop the
// beam). maxDistance is the step budget set by blockInReach.
const WALL_RAY = { maxDistance: 0, includePassableBlocks: false, includeLiquidBlocks: false };
// Through blocks (passable blocks stop entity rays: MCPE-191405); the wall ray decides where the beam ends.
const ENTITY_RAY = { maxDistance: reachBudget(RANGE), excludeTypes: EXCLUDED_TYPES, ignoreBlockCollision: true };
const PROJECTILE_QUERY = { families: [PROJECTILE_FAMILY] };
const SEGMENT = {};

// Tests replace the Molang map factory (the mock server's map is fine too, but the flame tests' fake records `v`).
export const hooks = { newMolangMap: () => new server.MolangVariableMap() };

const sessions = new Map(); // player id -> charge session
const lastClick = new Map(); // player id -> tick
let interval;

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent("tel_overkill:railgun", {
    // A punch must never cost a shot (the engine takes 2 durability per hit with an item that has no damage component).
    onBeforeDurabilityDamage(event) { event.durabilityDamage = 0; },
  });
});

const containerOf = (player) => player.getComponent("minecraft:inventory")?.container;
const isCreative = (player) => player.getGameMode() === "Creative";

function chargeOf(stack) {
  const durability = stack?.getComponent("minecraft:durability");
  return durability ? { damage: durability.damage, max: durability.maxDurability } : undefined;
}

function headUnderwater(player) {
  try {
    const block = player.dimension.getBlock(player.getHeadLocation());
    return !!block && isWaterBlock(block.typeId, block.isWaterlogged);
  } catch { return false; }
}

function play(player, sound) {
  try { player.playSound(sound); } catch { /* player gone */ }
}

function clickLater(player, sound) {
  const now = system.currentTick;
  if (now - (lastClick.get(player.id) ?? -CLICK_GAP_TICKS) < CLICK_GAP_TICKS) return;
  lastClick.set(player.id, now);
  system.run(() => play(player, sound));
}

// ---- zoom ----
function zoomIn(player) {
  try {
    player.setDynamicProperty(ZOOM_PROPERTY, true);
    // EaseOptions.easeType is the EasingType enum; its Linear member serializes as "Linear" (custom-bow-polish.md).
    player.camera.setFov({ fov: ZOOM_FOV, easeOptions: { easeTime: ZOOM_SECONDS, easeType: "Linear" } });
  } catch (error) { console.warn(`overkill railgun zoom failed: ${error}`); }
}

function zoomOut(player) {
  try {
    if (!player.getDynamicProperty(ZOOM_PROPERTY)) return;
    player.camera.setFov(); // no FOV = clear the override, back to the player's own setting
    player.setDynamicProperty(ZOOM_PROPERTY, undefined);
  } catch { /* gone or camera unavailable; the marker stays for the next spawn */ }
}

// ---- sessions ----
function close(session) {
  sessions.delete(session.player.id);
  zoomOut(session.player);
  if (!sessions.size && interval !== undefined) {
    system.clearRun(interval);
    interval = undefined;
  }
}

// End the item use itself (slowdown, pose) when the script stops a charge: a hotbar blink (fuel_rules.js blinkSlot).
function endUse(player, slot) {
  const container = containerOf(player);
  if (!container) return;
  const hotbar = [];
  for (let i = 0; i < HOTBAR_SLOTS; i++) hotbar.push(container.getItem(i)?.typeId);
  const other = blinkSlot(hotbar, slot);
  try { player.selectedSlotIndex = other; } catch { return; }
  system.runTimeout(() => {
    try { if (player.isValid && player.selectedSlotIndex === other) player.selectedSlotIndex = slot; } catch { /* gone */ }
  }, BLINK_TICKS);
}

function onTick() {
  for (const session of [...sessions.values()]) {
    const player = session.player;
    if (!player.isValid) { sessions.delete(player.id); continue; }
    if (player.selectedSlotIndex !== session.slot || containerOf(player)?.getItem(session.slot)?.typeId !== RAILGUN) {
      cancel(session); // the stop event closes it too; whichever comes first
      continue;
    }
    for (const action of chargeTick(session)) {
      if (action === "waterCheck" && headUnderwater(player)) {
        close(session);
        play(player, SOUND_WATER);
        lastClick.set(player.id, system.currentTick); // a refusal right after stays silent
        endUse(player, session.slot);
        break;
      } else if (action === "ready") {
        playDef(player, SOUNDS.ready);
        sparks(player);
      } else if (action === "charge") playDef(player, SOUNDS.charge[session.segment]);
      else if (action === "hum") playDef(player, SOUNDS.hum);
      else if (action === "spark") sparks(player);
    }
  }
}

function sparks(player) {
  try {
    const eye = player.getHeadLocation();
    beamSegment(eye, player.getViewDirection(), 1, SEGMENT);
    player.dimension.spawnParticle(PARTICLE_READY, { x: SEGMENT.x, y: SEGMENT.y, z: SEGMENT.z });
  } catch { /* cosmetic only */ }
}

function cancel(session) {
  if (!sessions.has(session.player.id)) return;
  close(session);
  playDef(session.player, SOUNDS.cancel);
}

// ---- the shot ----
function fire(session) {
  const player = session.player;
  const dimension = player.dimension;
  const eye = player.getHeadLocation();
  const dir = player.getViewDirection();
  const wallHit = blockInReach(dimension, eye, dir, RANGE, WALL_RAY);
  const wall = wallHit ? hitDistance(wallHit, eye, dir) : RANGE;
  const hits = dimension.getEntitiesFromRay(eye, dir, ENTITY_RAY);
  const { targets, fireballs } = sortHits(hits, {
    shooterId: player.id,
    wall,
    pvp: world.gameRules.pvp,
    isProjectile: (entity) => { try { return entity.matches(PROJECTILE_QUERY); } catch { return true; } },
  });
  const impacts = [];
  for (const { entity, distance } of targets) {
    try {
      if (!entity.isValid) continue;
      entity.applyDamage(DAMAGE, { cause: "entityAttack", damagingEntity: player });
      impacts.push(distance);
    } catch { /* died or unloaded meanwhile */ }
  }
  for (const { entity, distance } of fireballs) {
    try {
      if (!entity.isValid) continue;
      entity.remove();
      impacts.push(distance);
    } catch { /* already gone */ }
  }
  spendCharge(session);
  // cosmetics last and guarded: a failed particle or sound never undoes the shot
  try { beam(dimension, eye, dir, wall, !!wallHit, impacts); } catch (error) { console.error(`overkill railgun beam failed: ${error}`); }
  playDef(player, SOUNDS.shot);
}

function spendCharge(session) {
  if (session.creative) return;
  const container = containerOf(session.player);
  const stack = container?.getItem(session.slot);
  if (stack?.typeId !== RAILGUN) return;
  const charge = chargeOf(stack);
  if (!charge) return;
  stack.getComponent("minecraft:durability").damage = afterShot({ ...charge, creative: false });
  container.setItem(session.slot, stack);
}

function beam(dimension, eye, dir, length, hitBlock, impacts) {
  const seg = beamSegment(eye, dir, length, SEGMENT);
  const direction = { x: seg.dx, y: seg.dy, z: seg.dz };
  const core = hooks.newMolangMap();
  core.setVector3("variable.direction", direction);
  core.setFloat("variable.length", seg.length);
  dimension.spawnParticle(PARTICLE_BEAM, { x: seg.mx, y: seg.my, z: seg.mz }, core);
  const sparkle = hooks.newMolangMap();
  sparkle.setVector3("variable.direction", direction);
  sparkle.setFloat("variable.length", seg.length);
  sparkle.setFloat("variable.count", seg.sparks);
  dimension.spawnParticle(PARTICLE_SPARKS, { x: seg.x, y: seg.y, z: seg.z }, sparkle);
  if (hitBlock) impacts.push(length);
  for (const distance of impacts) {
    dimension.spawnParticle(PARTICLE_IMPACT, { x: eye.x + dir.x * distance, y: eye.y + dir.y * distance, z: eye.z + dir.z * distance });
  }
}

// ---- events ----
world.afterEvents.itemStartUse.subscribe(({ source: player, itemStack }) => {
  if (itemStack?.typeId !== RAILGUN) return;
  const charge = chargeOf(itemStack);
  if (!charge) return;
  const old = sessions.get(player.id);
  if (old) close(old);
  const session = openCharge({ ...charge, creative: isCreative(player) });
  session.player = player;
  session.slot = player.selectedSlotIndex;
  sessions.set(player.id, session);
  if (interval === undefined) interval = system.runInterval(onTick, 1);
  zoomIn(player);
  playDef(player, SOUNDS.charge[0]);
});

// An empty gun or a head under water: refuse the use (read-only callback), click or fizz one tick later.
world.beforeEvents.itemUse.subscribe((event) => {
  if (event.itemStack?.typeId !== RAILGUN) return;
  const player = event.source;
  const charge = chargeOf(event.itemStack);
  if (!charge) return;
  const reason = refuseReason({ ...charge, creative: isCreative(player), submerged: headUnderwater(player) });
  if (!reason) return;
  event.cancel = true;
  clickLater(player, reason === "water" ? SOUND_WATER : SOUND_EMPTY_CLICK);
});

// Release fires (or cancels an incomplete charge). A slot switch or Q fires only itemStopUse; a release fires both, order
// not documented, so a stop waits one tick for the release before it cancels.
world.afterEvents.itemReleaseUse.subscribe(({ source }) => {
  const session = sessions.get(source.id);
  if (!session) return;
  if (releaseAction(session) === "fire") {
    close(session);
    fire(session);
  } else cancel(session);
});
world.afterEvents.itemStopUse.subscribe(({ source }) => {
  const session = sessions.get(source.id);
  if (!session) return;
  system.run(() => { if (sessions.get(source.id) === session) cancel(session); });
});

const quietClose = (player) => {
  const session = sessions.get(player.id);
  if (session) close(session);
  else zoomOut(player);
};
world.afterEvents.entityDie.subscribe(({ deadEntity }) => quietClose(deadEntity), { entityTypes: ["minecraft:player"] });
world.afterEvents.playerDimensionChange.subscribe(({ player }) => quietClose(player));
world.afterEvents.playerSpawn.subscribe(({ player }) => quietClose(player));
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  sessions.delete(playerId);
  lastClick.delete(playerId);
  if (!sessions.size && interval !== undefined) { system.clearRun(interval); interval = undefined; }
});
// A script reload can interrupt a charge without a release: clear leftover zoom overrides.
world.afterEvents.worldLoad.subscribe(() => { for (const player of world.getAllPlayers()) zoomOut(player); });

