// Flamethrower and Chainsaw fuel (M1): the durability bar is the tank, 1 point per tick of use.
// Rules are pure (fuel_rules.js); this file is the engine glue. Verified in game (M0 probe, 1.26.65): a write-back
// through the remembered slot every 20 ticks does not interrupt the use; a slot switch or Q ends it (itemStopUse).
import { world, system } from "@minecraft/server";
import {
  WEAPON_IDS, FUEL_CAN, RELOAD_TICKS, REFUEL_TICKS, HOTBAR_SLOTS, RELOAD_CATEGORY, CAN_CATEGORY,
  openSession, refuseReason, tick as stepSession, needsFinalWrite, pickRefuelTarget, refuelStillValid,
  isWaterBlock, submerge, waterCheckDue, newLatch, latchOnComplete, latchBlocks,
} from "./fuel_rules.js";
import { flamethrower } from "./flame_weapon.js";
import { saw } from "./saw_weapon.js";

// Per-weapon effect hook: weapon id -> { period, onPulse(session), init?(), onStart?(session), onEnd?(session) } (init runs
// once at load). onStart runs when a session opens in mode "fire", onEnd when it closes. While a session is in mode "fire"
// (in use, with fuel, head not under water) onPulse runs every `period` ticks, staggered per player by session.phase;
// `session.fx` is the effect's own scratch state. Sounds: see weapon_sounds.js.
const EFFECTS = { "okw:flamethrower": flamethrower, "okw:chainsaw": saw };
let nextPhase = 0;
for (const effect of Object.values(EFFECTS)) effect.init?.();

// Placeholder sounds, all vanilla ids (final audio comes with the art).
const SOUND_RELOAD_START = "bucket.fill_lava";
const SOUND_RELOAD_DONE = "fire.ignite";
const SOUND_EMPTY_CLICK = "random.click";
const SOUND_SPUTTER = "random.fizz"; // ran dry mid-hold
const SOUND_WATER = "okw.weapon.water_fizz.self"; // the user's is3D:false twin (docs/AUDIO.md); a use refused or stalled with the head under water (owner pick F-fizz-1)
// Done signal: a short vanilla puff at hand height.
const PARTICLE_DONE = "minecraft:basic_smoke_particle";
// A refused press repeats while the button is held: click at most this often per player.
const CLICK_GAP_TICKS = 10;

const sessions = new Map(); // player id -> session (at most one per player)
const refuels = new Map(); // player id -> { slot, type } the Fuel Can is filling (set at use start, no tick work)
const lastClick = new Map(); // player id -> tick
const latches = new Map(); // player id -> Fuel Can latch, one fill per press (fuel_rules.js)
let interval;

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent("okw:fuel_weapon", {
    // Punching must never wear or break the weapon (the engine would take 2 durability per hit).
    onBeforeDurabilityDamage(event) { event.durabilityDamage = 0; },
  });
  // Fuel Can: native use_duration 2.0; the engine cancels on release, slot switch and item loss, completion arrives here.
  itemComponentRegistry.registerCustomComponent("okw:fuel_can", {
    onCompleteUse(event) { completeRefuel(event.source); },
  });
});

const isWeapon = (stack) => WEAPON_IDS.includes(stack?.typeId);
const containerOf = (player) => player.getComponent("minecraft:inventory")?.container;
const isCreative = (player) => player.getGameMode() === "Creative";

function play(player, sound) {
  try { player.playSound(sound); } catch { /* player gone */ }
}

// Head under water: the block at head height is water or waterlogged.
function headUnderwater(player) {
  try {
    const block = player.dimension.getBlock(player.getHeadLocation());
    return !!block && isWaterBlock(block.typeId, block.isWaterlogged);
  } catch { return false; }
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

// Vanilla sweep on the item icon: one cooldown category per item (owner-verified M1b: it does not interrupt the hold;
// ticks 0 clears it at once).
function setSweep(player, category, ticks) {
  try { player.startItemCooldown(category, ticks); } catch { /* player gone */ }
}

function puff(player) {
  try {
    const at = player.location;
    player.dimension.spawnParticle(PARTICLE_DONE, { x: at.x, y: at.y + 1, z: at.z });
  } catch { /* player gone */ }
}

// A cancelled reload only clears the sweep: the bar was never written, so the tank is still empty (nothing leaks if the
// weapon is dropped mid-reload).
function endSession(session, write) {
  sessions.delete(session.player.id);
  runEffect(session, "onEnd");
  if (session.mode === "reload") setSweep(session.player, RELOAD_CATEGORY[session.type], 0);
  else if (write && needsFinalWrite(session)) writeTank(session);
  if (!sessions.size && interval !== undefined) {
    system.clearRun(interval);
    interval = undefined;
  }
}

function finishReload(session) {
  const container = containerOf(session.player);
  const canSlot = session.creative ? -1 : findCan(container);
  if (!session.creative && canSlot < 0) { // the can left the inventory during the hold
    setSweep(session.player, RELOAD_CATEGORY[session.type], 0);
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

// ---- Fuel Can: hold use 2 s (native use_duration), fills the emptiest hotbar weapon ----

function refuelTargetOf(container) {
  const weapons = [];
  for (let slot = 0; slot < HOTBAR_SLOTS; slot++) {
    const stack = container.getItem(slot);
    const tank = isWeapon(stack) ? tankOf(stack) : undefined;
    if (tank) weapons.push({ slot, ...tank });
  }
  const slot = pickRefuelTarget(weapons);
  return slot < 0 ? undefined : { slot, type: container.getItem(slot).typeId };
}

// onCompleteUse: re-check the remembered target (same weapon type, still not full) and the can in the main hand;
// otherwise do nothing and keep the can. The engine cancels the use on release, slot switch, item loss and death.
function completeRefuel(player) {
  let latch = latches.get(player.id);
  if (!latch) latches.set(player.id, (latch = newLatch()));
  latchOnComplete(latch, system.currentTick, player.selectedSlotIndex); // a held button must not start the next fill
  const target = refuels.get(player.id);
  const container = containerOf(player);
  if (!target || !container) return;
  const canSlot = player.selectedSlotIndex;
  const cans = container.getItem(canSlot);
  const weapon = container.getItem(target.slot);
  if (cans?.typeId !== FUEL_CAN || !isWeapon(weapon) || !refuelStillValid(target, { typeId: weapon.typeId, damage: tankOf(weapon)?.damage ?? 0 })) return;
  weapon.getComponent("minecraft:durability").damage = 0;
  container.setItem(target.slot, weapon);
  if (!isCreative(player)) {
    if (cans.amount > 1) { cans.amount--; container.setItem(canSlot, cans); } else container.setItem(canSlot, undefined);
  }
  play(player, SOUND_RELOAD_DONE);
  puff(player);
}

// An effect that throws must not stop the other sessions: log it (Content Log) and go on.
function runEffect(session, hook) {
  const effect = EFFECTS[session.type];
  if (!effect?.[hook]) return;
  try { effect[hook](session); } catch (error) { console.error(`okw effect ${hook} failed: ${error}`); }
}

function onTick() {
  for (const session of [...sessions.values()]) {
    const player = session.player;
    if (!player.isValid) { endSession(session, false); continue; }
    if (player.selectedSlotIndex !== session.slot) { endSession(session, true); continue; }
    if (containerOf(player)?.getItem(session.slot)?.typeId !== session.type) { endSession(session, false); continue; }
    if (session.mode !== "idle" && waterCheckDue(session.held) && headUnderwater(player)) {
      // head under water: stall like a dry tank (no drain, no effect) until the player releases and presses again
      for (const action of submerge(session)) {
        if (action === "fizz") play(player, SOUND_WATER);
        else if (action === "write") writeTank(session);
        else if (action === "clearSweep") setSweep(player, RELOAD_CATEGORY[session.type], 0);
      }
      continue;
    }
    for (const action of stepSession(session)) {
      if (action === "write") writeTank(session);
      else if (action === "sputter") play(player, SOUND_SPUTTER);
      else if (action === "reloaded") finishReload(session);
    }
    const effect = EFFECTS[session.type];
    if (effect && session.mode === "fire" && (session.held + session.phase) % effect.period === 0) runEffect(session, "onPulse");
  }
}

world.afterEvents.itemStartUse.subscribe(({ source: player, itemStack }) => {
  if (itemStack?.typeId === FUEL_CAN) {
    const container = containerOf(player);
    const target = container && refuelTargetOf(container);
    if (!target) return;
    // Kept after a cancel on purpose: a completion only follows a full hold, which always starts by overwriting this.
    refuels.set(player.id, target);
    play(player, SOUND_RELOAD_START);
    setSweep(player, CAN_CATEGORY, REFUEL_TICKS);
    return;
  }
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
  const effect = EFFECTS[session.type];
  session.phase = effect ? nextPhase++ % effect.period : 0; // staggers the pulses of several users
  sessions.set(player.id, session);
  if (session.mode === "reload") { play(player, SOUND_RELOAD_START); setSweep(player, RELOAD_CATEGORY[session.type], RELOAD_TICKS); }
  else if (session.mode === "dry") play(player, SOUND_EMPTY_CLICK);
  if (session.mode === "fire") runEffect(session, "onStart");
  if (interval === undefined) interval = system.runInterval(onTick, 1);
});

// A weapon that cannot work does nothing: refuse the use (read-only callback), click (empty tank) or fizz (head under
// water) one tick later.
world.beforeEvents.itemUse.subscribe((event) => {
  const player = event.source;
  if (event.itemStack?.typeId === FUEL_CAN) {
    const latch = latches.get(player.id);
    if (latch && latchBlocks(latch, system.currentTick, player.selectedSlotIndex)) { // same press as a completed fill
      event.cancel = true;
      return;
    }
    // nothing in the hotbar needs fuel: refuse, same rate-limited click
    const container = containerOf(player);
    if (!container || refuelTargetOf(container)) return;
    event.cancel = true;
    clickLater(player, SOUND_EMPTY_CLICK);
    return;
  }
  if (!isWeapon(event.itemStack)) return;
  const tank = tankOf(event.itemStack);
  const container = containerOf(player);
  if (!tank || !container) return;
  const creative = isCreative(player);
  const reason = refuseReason({ ...tank, creative, hasCan: tank.damage >= tank.max && findCan(container) >= 0, submerged: headUnderwater(player) });
  if (!reason) return;
  event.cancel = true;
  clickLater(player, reason === "water" ? SOUND_WATER : SOUND_EMPTY_CLICK);
});

function clickLater(player, sound) {
  const now = system.currentTick;
  if (now - (lastClick.get(player.id) ?? -CLICK_GAP_TICKS) < CLICK_GAP_TICKS) return;
  lastClick.set(player.id, now);
  system.run(() => play(player, sound));
}

const closeFor = (player) => {
  const session = sessions.get(player.id);
  if (session) endSession(session, true);
  else if (refuels.has(player.id)) setSweep(player, CAN_CATEGORY, 0); // can released early: clear its sweep
};
world.afterEvents.itemStopUse.subscribe(({ source }) => closeFor(source));
world.afterEvents.itemReleaseUse.subscribe(({ source }) => closeFor(source));
// A slot change ends the press that a Fuel Can latch belongs to.
world.afterEvents.playerHotbarSelectedSlotChange.subscribe(({ player }) => {
  const latch = latches.get(player.id);
  if (latch) latch.on = false;
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
  const session = sessions.get(deadEntity.id);
  if (session) endSession(session, false);
}, { entityTypes: ["minecraft:player"] });
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  const session = sessions.get(playerId);
  if (session) endSession(session, false);
  lastClick.delete(playerId);
  refuels.delete(playerId);
  latches.delete(playerId);
});
