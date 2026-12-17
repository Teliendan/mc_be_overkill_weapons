// Flamethrower and Chainsaw fuel: the durability bar is the tank, 1 point per tick of use; the Fuel Can's durability bar is
// its fuel. Rules are pure (fuel_rules.js); this file is the engine glue. [in game, 1.26.65]: a write-back
// through the remembered slot does not interrupt the use; a slot switch or Q ends it (itemStopUse). The head going under
// water ends a weapon's use: the session closes without the effect's stop sound and the glue blinks the selected hotbar
// slot (blinkSlot in fuel_rules.js, owner-verified).
// Pouring (design weapons.md, Pouring): a held Fuel Can pours into the emptiest hotbar weapon, and a held empty weapon
// pours from the inventory's emptiest cans, 30 points per tick, both bars written every 5 ticks. The can's use_duration is
// 3600 s like the weapons': the use never completes, the script ends the pour and the session idles until release, so one
// press is one pour without any repeat latch.
import { world, system } from "@minecraft/server";
import {
  WEAPON_IDS, FUEL_CAN, HOTBAR_SLOTS,
  openSession, openPour, nextCan, refuseReason, tick as stepSession, needsFinalWrite, pickRefuelTarget, pickSourceCan,
  isWaterBlock, submerge, waterCheckDue, blinkSlot, BLINK_TICKS,
} from "./fuel_rules.js";
import { flamethrower } from "./flame_weapon.js";
import { saw } from "./saw_weapon.js";
import { okwDef, playDef } from "./weapon_sounds.js";

// Per-weapon effect hook: weapon id -> { period, onPulse(session), init?(), onStart?(session), onEnd?(session) } (init runs
// once at load). onStart runs when a session opens in mode "fire", onEnd when it closes, except when the head goes under
// water (the fizz is that moment's only sound: no stop sound; owner). While a session is in mode "fire"
// (in use, with fuel, head not under water) the optional onTick runs every tick (the flame's projectile check), then onPulse
// every `period` ticks, staggered per player by session.phase;
// `session.fx` is the effect's own scratch state. Sounds: see weapon_sounds.js.
const EFFECTS = { "tel_overkill:flamethrower": flamethrower, "tel_overkill:chainsaw": saw };
let nextPhase = 0;
for (const effect of Object.values(EFFECTS)) effect.init?.();

// A pour starts (Fuel Can or reload): vanilla's lava-bucket files as a mod sound at volume 2.0 with its is3D:false twin for
// the user, through playDef so players nearby hear it at the head (owner: plain bucket.fill_lava too quiet;
// docs/AUDIO.md, Pouring).
const SOUND_POUR = okwDef("tel_overkill.fuel.pour");
// Placeholder sounds, vanilla ids played to the user only (final audio comes with the art).
const SOUND_RELOAD_DONE = "fire.ignite"; // a pour filled the tank
const SOUND_CAN_EMPTY = "random.break"; // a Fuel Can poured dry is used up: vanilla's sound of a tool breaking at the end of its durability
const SOUND_EMPTY_CLICK = "random.click";
const SOUND_SPUTTER = "random.fizz"; // ran dry mid-hold
const SOUND_WATER = "tel_overkill.weapon.water_fizz.self"; // the user's is3D:false twin (docs/AUDIO.md); a use refused or stalled with the head under water (owner pick F-fizz-1)
// Done signal: a short vanilla puff at hand height.
const PARTICLE_DONE = "minecraft:basic_smoke_particle";
// A refused press repeats while the button is held: click at most this often per player.
const CLICK_GAP_TICKS = 10;

const sessions = new Map(); // player id -> session (at most one per player: a weapon in use or a Fuel Can pouring)
const lastClick = new Map(); // player id -> tick
let interval;

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent("tel_overkill:fuel_weapon", {
    // Punching must never wear or break the weapon (the engine would take 2 durability per hit).
    onBeforeDurabilityDamage(event) { event.durabilityDamage = 0; },
  });
  // Fuel Can: its durability bar is its fuel, so a punch must not cost any either.
  itemComponentRegistry.registerCustomComponent("tel_overkill:fuel_can", {
    onBeforeDurabilityDamage(event) { event.durabilityDamage = 0; },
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

// Reload source: the emptiest can in the whole inventory (one scan at the start and one each time a can runs dry).
function sourceCan(container) {
  const cans = [];
  for (let slot = 0; slot < container.size; slot++) {
    const stack = container.getItem(slot);
    const fuel = stack?.typeId === FUEL_CAN ? tankOf(stack) : undefined;
    if (fuel) cans.push({ slot, ...fuel });
  }
  return pickSourceCan(cans);
}

// Store the tank on the remembered slot if it still holds the same weapon type; while pouring, store the can's fuel in the
// same call (an empty can is removed from its slot). Both are checked before either is written, so the two bars always
// show the same transfer: when the weapon has left its slot (Q-drop) neither is written and the fuel in flight stays in
// the can.
function writeTank(session) {
  const container = containerOf(session.player);
  if (!container) return;
  const stack = container.getItem(session.tankSlot);
  if (stack?.typeId !== session.tankType) return;
  const can = session.can && !session.creative ? session.can : undefined;
  const canStack = can && container.getItem(can.slot);
  if (can && canStack?.typeId !== FUEL_CAN) return;
  stack.getComponent("minecraft:durability").damage = session.damage;
  container.setItem(session.tankSlot, stack);
  if (!can) return;
  if (can.damage >= can.max) container.setItem(can.slot, undefined);
  else {
    canStack.getComponent("minecraft:durability").damage = can.damage;
    container.setItem(can.slot, canStack);
  }
}

function puff(player) {
  try {
    const at = player.location;
    player.dimension.spawnParticle(PARTICLE_DONE, { x: at.x, y: at.y + 1, z: at.z });
  } catch { /* player gone */ }
}

// Releasing mid-pour keeps what was poured: the weapon keeps the fuel, the can loses it (one final write of both).
function endSession(session, write, quiet = false) {
  sessions.delete(session.player.id);
  if (!quiet) runEffect(session, "onEnd");
  if (write && needsFinalWrite(session)) writeTank(session);
  if (!sessions.size && interval !== undefined) {
    system.clearRun(interval);
    interval = undefined;
  }
}

// ---- Fuel Can: hold use to pour into the emptiest hotbar weapon ----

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

// End the item use itself (chain spin, tilt, slowdown): select another hotbar slot, then the weapon's slot again unless the
// player picked another one meanwhile. Runs after the session closed, so the slot change and the engine's itemStopUse find
// no session (no second end, no stop sound).
function endUse(player, slot) {
  const container = containerOf(player);
  if (!container) return;
  const hotbar = [];
  for (let i = 0; i < HOTBAR_SLOTS; i++) hotbar.push(container.getItem(i)?.typeId);
  const other = blinkSlot(hotbar, slot);
  try { player.selectedSlotIndex = other; } catch { return; } // player gone
  system.runTimeout(() => {
    try { if (player.isValid && player.selectedSlotIndex === other) player.selectedSlotIndex = slot; } catch { /* player gone */ }
  }, BLINK_TICKS);
}

// An effect that throws must not stop the other sessions: log it (Content Log) and go on.
function runEffect(session, hook) {
  const effect = EFFECTS[session.type];
  if (!effect?.[hook]) return;
  try { effect[hook](session); } catch (error) { console.error(`overkill effect ${hook} failed: ${error}`); }
}

function onTick() {
  for (const session of [...sessions.values()]) {
    const player = session.player;
    if (!player.isValid) { endSession(session, false); continue; }
    if (player.selectedSlotIndex !== session.slot) { endSession(session, true); continue; }
    if (containerOf(player)?.getItem(session.slot)?.typeId !== session.type) { endSession(session, false); continue; }
    if ((session.mode === "fire" || session.mode === "reload") && waterCheckDue(session.held) && headUnderwater(player)) {
      // head under water: the use ends with one fizz (no stop sound); a held button is then refused by beforeEvents.itemUse
      for (const action of submerge(session)) {
        if (action === "fizz") { play(player, SOUND_WATER); lastClick.set(player.id, system.currentTick); } // a refusal right after stays silent
        else if (action === "write") writeTank(session);
        else if (action === "endUse") { endSession(session, true, true); endUse(player, session.slot); }
      }
      continue;
    }
    for (const action of stepSession(session)) {
      if (action === "write") writeTank(session);
      else if (action === "sputter") play(player, SOUND_SPUTTER);
      else if (action === "canEmpty") {
        play(player, SOUND_CAN_EMPTY);
        if (session.mode === "reload") nextCan(session, sourceCan(containerOf(player))); // go on from the next emptiest can
      } else if (action === "full") { play(player, SOUND_RELOAD_DONE); puff(player); }
    }
    const effect = EFFECTS[session.type];
    if (!effect || session.mode !== "fire") continue;
    runEffect(session, "onTick");
    if ((session.held + session.phase) % effect.period === 0) runEffect(session, "onPulse");
  }
}

function track(session, player, itemStack) {
  const old = sessions.get(player.id);
  if (old) endSession(old, true);
  session.player = player;
  session.slot = player.selectedSlotIndex; // the held item: the weapon, or the Fuel Can that pours
  session.type = itemStack.typeId;
  sessions.set(player.id, session);
  if (interval === undefined) interval = system.runInterval(onTick, 1);
}

// A held Fuel Can: the target is locked at the start (the emptiest hotbar weapon, as pickRefuelTarget chooses).
function startPour(player, itemStack) {
  const container = containerOf(player);
  const target = container && refuelTargetOf(container);
  const fuel = tankOf(itemStack);
  if (!target || !fuel) return;
  const weapon = tankOf(container.getItem(target.slot));
  const session = openPour({ ...weapon, creative: isCreative(player), can: { ...fuel, slot: player.selectedSlotIndex } });
  session.tankSlot = target.slot;
  session.tankType = target.type;
  session.phase = 0;
  track(session, player, itemStack);
  playDef(player, SOUND_POUR);
}

world.afterEvents.itemStartUse.subscribe(({ source: player, itemStack }) => {
  if (itemStack?.typeId === FUEL_CAN) { startPour(player, itemStack); return; }
  if (!isWeapon(itemStack)) return;
  const tank = tankOf(itemStack);
  const container = containerOf(player);
  if (!tank || !container) return;
  const creative = isCreative(player);
  const source = tank.damage >= tank.max ? sourceCan(container) : undefined;
  const session = openSession({ ...tank, creative, hasCan: !!source });
  session.tankSlot = player.selectedSlotIndex;
  session.tankType = itemStack.typeId;
  if (session.mode === "reload") nextCan(session, source);
  const effect = EFFECTS[itemStack.typeId];
  session.phase = effect ? nextPhase++ % effect.period : 0; // staggers the pulses of several users
  track(session, player, itemStack);
  if (session.mode === "reload") playDef(player, SOUND_POUR);
  else if (session.mode === "dry") play(player, SOUND_EMPTY_CLICK);
  if (session.mode === "fire") runEffect(session, "onStart");
});

// A weapon that cannot work does nothing: refuse the use (read-only callback), click (empty tank) or fizz (head under
// water) one tick later.
world.beforeEvents.itemUse.subscribe((event) => {
  const player = event.source;
  if (event.itemStack?.typeId === FUEL_CAN) {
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
