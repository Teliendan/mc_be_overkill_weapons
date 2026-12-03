// Flamethrower and Chainsaw fuel (M1): the durability bar is the tank, 1 point per tick of use.
// Rules are pure (fuel_rules.js); this file is the engine glue. Verified in game (M0 probe, 1.26.65): a write-back
// through the remembered slot every 20 ticks does not interrupt the use; a slot switch or Q ends it (itemStopUse).
import { world, system } from "@minecraft/server";
import { WEAPON_IDS, FUEL_CAN, RELOAD_TICKS, openSession, refuseUse, tick as stepSession, cancelReload, needsFinalWrite } from "./fuel_rules.js";

// Placeholder sounds, all vanilla ids (final audio comes with the art).
const SOUND_RELOAD_START = "bucket.fill_lava";
const SOUND_RELOAD_DONE = "fire.ignite";
const SOUND_EMPTY_CLICK = "random.click";
const SOUND_SPUTTER = "random.fizz";
// Done signal: a short vanilla puff at hand height.
const PARTICLE_DONE = "minecraft:basic_smoke_particle";
// Reload sweep on the hotbar icon (items declare minecraft:cooldown with this category and duration 0).
const RELOAD_COOLDOWN = "okw_reload";
// A refused press repeats while the button is held: click at most this often per player.
const CLICK_GAP_TICKS = 10;

const sessions = new Map(); // player id -> session (at most one per player)
const lastClick = new Map(); // player id -> tick
let interval;

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent("okw:fuel_weapon", {
    // Punching must never wear or break the weapon (the engine would take 2 durability per hit).
    onBeforeDurabilityDamage(event) { event.durabilityDamage = 0; },
  });
});

const isWeapon = (stack) => WEAPON_IDS.includes(stack?.typeId);
const containerOf = (player) => player.getComponent("minecraft:inventory")?.container;
const isCreative = (player) => player.getGameMode() === "Creative";

function play(player, sound) {
  try { player.playSound(sound); } catch { /* player gone */ }
}

function findCan(container) {
  for (let slot = 0; slot < container.size; slot++) {
    if (container.getItem(slot)?.typeId === FUEL_CAN) return slot;
  }
  return -1;
}

function tankOf(stack) {
  const durability = stack.getComponent("minecraft:durability");
  return durability ? { damage: durability.damage, max: durability.maxDurability } : undefined;
}

// Store the tank on the remembered slot if it still holds the same weapon type.
function writeTank(session) {
  const container = containerOf(session.player);
  const stack = container?.getItem(session.slot);
  if (stack?.typeId !== session.type) return;
  stack.getComponent("minecraft:durability").damage = session.damage;
  container.setItem(session.slot, stack);
}

// UNTESTED in game (M1b): may interrupt the hold. To drop the sweep, delete this function, its two callers and the
// "minecraft:cooldown" component of both items.
function setReloadSweep(player, ticks) {
  try { player.startItemCooldown(RELOAD_COOLDOWN, ticks); } catch { /* player gone */ }
}

function puff(player) {
  try {
    const at = player.location;
    player.dimension.spawnParticle(PARTICLE_DONE, { x: at.x, y: at.y + 1, z: at.z });
  } catch { /* player gone */ }
}

// A cancelled reload puts the empty tank back (also on death, leave and slot switch: nothing is ever half-filled).
function endSession(session, write) {
  sessions.delete(session.player.id);
  if (session.mode === "reload") {
    cancelReload(session);
    setReloadSweep(session.player, 0);
    if (needsFinalWrite(session)) { try { writeTank(session); } catch { /* player gone */ } }
  } else if (write && needsFinalWrite(session)) writeTank(session);
  if (!sessions.size && interval !== undefined) {
    system.clearRun(interval);
    interval = undefined;
  }
}

function finishReload(session) {
  const container = containerOf(session.player);
  const canSlot = session.creative ? -1 : findCan(container);
  if (!session.creative && canSlot < 0) { // the can left the inventory during the hold
    session.damage = session.max;
    writeTank(session); // the bar was filling: put it back to empty
    setReloadSweep(session.player, 0);
    play(session.player, SOUND_EMPTY_CLICK);
    return;
  }
  session.damage = 0;
  writeTank(session);
  if (canSlot >= 0) {
    const cans = container.getItem(canSlot);
    if (cans.amount > 1) { cans.amount--; container.setItem(canSlot, cans); } else container.setItem(canSlot, undefined);
  }
  play(session.player, SOUND_RELOAD_DONE);
  puff(session.player);
}

function onTick() {
  for (const session of [...sessions.values()]) {
    const player = session.player;
    if (!player.isValid) { endSession(session, false); continue; }
    if (player.selectedSlotIndex !== session.slot) { endSession(session, true); continue; }
    if (containerOf(player)?.getItem(session.slot)?.typeId !== session.type) { endSession(session, false); continue; }
    for (const action of stepSession(session)) {
      if (action === "write") writeTank(session);
      else if (action === "sputter") play(player, SOUND_SPUTTER);
      else if (action === "reloaded") finishReload(session);
    }
  }
}

world.afterEvents.itemStartUse.subscribe(({ source: player, itemStack }) => {
  if (!isWeapon(itemStack)) return;
  const tank = tankOf(itemStack);
  const container = containerOf(player);
  if (!tank || !container) return;
  const old = sessions.get(player.id);
  if (old) endSession(old, true);
  const creative = isCreative(player);
  const session = openSession({ ...tank, creative, hasCan: tank.damage >= tank.max && findCan(container) >= 0 });
  session.player = player;
  session.slot = player.selectedSlotIndex;
  session.type = itemStack.typeId;
  sessions.set(player.id, session);
  if (session.mode === "reload") { play(player, SOUND_RELOAD_START); setReloadSweep(player, RELOAD_TICKS); }
  else if (session.mode === "dry") play(player, SOUND_EMPTY_CLICK);
  if (interval === undefined) interval = system.runInterval(onTick, 1);
});

// An empty weapon without a can does nothing: refuse the use (read-only callback), click one tick later.
world.beforeEvents.itemUse.subscribe((event) => {
  if (!isWeapon(event.itemStack)) return;
  const player = event.source;
  const tank = tankOf(event.itemStack);
  const container = containerOf(player);
  if (!tank || !container) return;
  const creative = isCreative(player);
  if (!refuseUse({ ...tank, creative, hasCan: tank.damage >= tank.max && findCan(container) >= 0 })) return;
  event.cancel = true;
  const now = system.currentTick;
  if (now - (lastClick.get(player.id) ?? -CLICK_GAP_TICKS) < CLICK_GAP_TICKS) return;
  lastClick.set(player.id, now);
  system.run(() => play(player, SOUND_EMPTY_CLICK));
});

const closeFor = (player) => {
  const session = sessions.get(player.id);
  if (session) endSession(session, true);
};
world.afterEvents.itemStopUse.subscribe(({ source }) => closeFor(source));
world.afterEvents.itemReleaseUse.subscribe(({ source }) => closeFor(source));
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
  const session = sessions.get(deadEntity.id);
  if (session) endSession(session, false);
}, { entityTypes: ["minecraft:player"] });
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  const session = sessions.get(playerId);
  if (session) endSession(session, false);
  lastClick.delete(playerId);
});
