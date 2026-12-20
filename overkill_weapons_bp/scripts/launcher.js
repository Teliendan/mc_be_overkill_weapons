// Grenade Launcher (design docs/design/grenade_launcher.md): hold use 1 s on the empty launcher to load a Grenade from the
// inventory, then a press on the loaded launcher fires it far, followed by a 0.5 s recoil shared by all launchers. Rules are
// pure (launcher_rules.js); this file is the engine glue. The flying grenade and its blast are the hand grenade's (main.js),
// with the shooter as the projectile's owner.
// Per loading user: three timeouts and three sounds per press, no per-tick work. Per shot: 1 spawn, 1 shoot, 1 slot write, 1 sound.
import * as server from "@minecraft/server";
import {
  LAUNCHER, LOADED, PROJECTILE, LAUNCHED_EVENT, LOAD_TICKS, LOAD_MIDDLE_TICKS, LATCH_TICKS, RECOIL_TICKS, COOLDOWN,
  loadRefusal, fireRefusal, loadsNow, grenadeSlot, launchVelocity, muzzle,
} from "./launcher_rules.js";
import { isWaterBlock } from "./fuel_rules.js";
import { okwDef, playDef } from "./weapon_sounds.js";

const { world, system, ItemStack } = server;

// Sounds (docs/AUDIO.md): vanilla vault and iron trapdoor files and the wind charge burst under mod ids, each with its `.self` twin.
export const SOUNDS = {
  loadStart: okwDef("tel_overkill.launcher.load_start"),
  loadMiddle: okwDef("tel_overkill.launcher.load_middle"),
  loaded: okwDef("tel_overkill.launcher.loaded"),
  fire: okwDef("tel_overkill.launcher.fire"),
};
const SOUND_EMPTY_CLICK = "random.click";
const SOUND_WATER = "tel_overkill.weapon.water_fizz.self"; // the shared under-water refusal (docs/AUDIO.md)
const CLICK_GAP_TICKS = 10; // a refused press repeats while the button is held

const sessions = new Map(); // player id -> { player, slot }: a loading hold
const lastClick = new Map(); // player id -> tick

const containerOf = (player) => player.getComponent("minecraft:inventory")?.container;
const isCreative = (player) => player.getGameMode() === "Creative";

function headUnderwater(player) {
  try {
    const block = player.dimension.getBlock(player.getHeadLocation());
    return !!block && isWaterBlock(block.typeId, block.isWaterlogged);
  } catch { return false; }
}

function inventoryTypes(container) {
  const types = [];
  for (let i = 0; i < container.size; i++) types.push(container.getItem(i)?.typeId);
  return types;
}

function clickLater(player, sound) {
  const now = system.currentTick;
  if (now - (lastClick.get(player.id) ?? -CLICK_GAP_TICKS) < CLICK_GAP_TICKS) return;
  lastClick.set(player.id, now);
  system.run(() => { try { player.playSound(sound); } catch { /* player gone */ } });
}

// The other state of the same launcher: a new stack of `typeId` that keeps the custom name.
function swapped(stack, typeId) {
  const next = new ItemStack(typeId, 1);
  if (stack.nameTag) next.nameTag = stack.nameTag;
  return next;
}

// ---- loading ----
// The hold reached LOAD_TICKS: spend the earliest Grenade and switch the slot to the loaded launcher at once, button still down.
function loadNow(session) {
  if (sessions.get(session.player.id) !== session) return;
  sessions.delete(session.player.id);
  const player = session.player;
  if (!player.isValid) return;
  const container = containerOf(player);
  const stack = container?.getItem(session.slot);
  if (!loadsNow({ selected: player.selectedSlotIndex, slot: session.slot, slotType: stack?.typeId })) return;
  if (!isCreative(player)) {
    const slot = grenadeSlot(inventoryTypes(container));
    if (slot < 0) { clickLater(player, SOUND_EMPTY_CLICK); return; } // the grenades left the inventory during the hold
    const grenades = container.getItem(slot);
    if (grenades.amount > 1) {
      grenades.amount -= 1;
      container.setItem(slot, grenades);
    } else container.setItem(slot, undefined);
  }
  latch(player);
  container.setItem(session.slot, swapped(stack, LOADED));
  playDef(player, SOUNDS.loaded);
}

// player id -> { started }: the held button's restart on the loaded launcher, swallowed until release.
const latches = new Map();
function latch(player) {
  const entry = { started: false };
  latches.set(player.id, entry);
  system.runTimeout(() => { if (latches.get(player.id) === entry && !entry.started) latches.delete(player.id); }, LATCH_TICKS);
}

world.afterEvents.itemStartUse.subscribe(({ source: player, itemStack }) => {
  if (itemStack?.typeId === LOADED) {
    const held = latches.get(player.id);
    if (held) { held.started = true; return; } // still the loading press
    fire(player);
    return;
  }
  if (itemStack?.typeId !== LAUNCHER) return;
  const session = { player, slot: player.selectedSlotIndex };
  sessions.set(player.id, session);
  playDef(player, SOUNDS.loadStart);
  system.runTimeout(() => { if (sessions.get(player.id) === session) playDef(player, SOUNDS.loadMiddle); }, LOAD_MIDDLE_TICKS);
  system.runTimeout(() => loadNow(session), LOAD_TICKS);
});

// Release and stop end a hold (a release fires both, a slot switch or Q only the stop): before LOAD_TICKS nothing is loaded.
// The end of the loaded launcher's restarted use (the button let go) ends the latch.
const onEnd = ({ source, itemStack }) => {
  sessions.delete(source.id);
  if (itemStack?.typeId === LOADED && latches.get(source.id)?.started) latches.delete(source.id);
};
world.afterEvents.itemReleaseUse.subscribe(onEnd);
world.afterEvents.itemStopUse.subscribe(onEnd);

// ---- firing ----
function fire(player) {
  const container = containerOf(player);
  const slot = player.selectedSlotIndex;
  const stack = container?.getItem(slot);
  if (stack?.typeId !== LOADED) return;
  container.setItem(slot, swapped(stack, LAUNCHER));
  try { player.startItemCooldown(COOLDOWN, RECOIL_TICKS); } catch { /* no cooldown: the next load still takes 1 s */ }
  playDef(player, SOUNDS.fire);
  try {
    const dir = player.getViewDirection();
    const grenade = player.dimension.spawnEntity(PROJECTILE, muzzle(player.getHeadLocation(), dir), { spawnEvent: LAUNCHED_EVENT });
    const projectile = grenade.getComponent("minecraft:projectile");
    projectile.owner = player; // the shooter is the attacker of the blast (main.js) and the grenade never hits them
    projectile.shoot(launchVelocity(dir), { uncertainty: 0 });
  } catch (error) {
    console.error(`overkill grenade launcher: launch failed: ${error}`);
  }
}

// Refusals up front (read-only callback): the empty launcher without a Grenade clicks, the loaded one under water fizzes and
// during the recoil stays silent.
world.beforeEvents.itemUse.subscribe((event) => {
  const type = event.itemStack?.typeId;
  if (type !== LAUNCHER && type !== LOADED) return;
  const player = event.source;
  if (type === LAUNCHER) {
    const container = containerOf(player);
    const grenades = container && grenadeSlot(inventoryTypes(container)) >= 0 ? 1 : 0;
    if (!loadRefusal({ creative: isCreative(player), grenades })) return;
    event.cancel = true;
    clickLater(player, SOUND_EMPTY_CLICK);
    return;
  }
  let cooldown = 0;
  try { cooldown = player.getItemCooldown(COOLDOWN); } catch { /* unknown: let the engine decide */ }
  const reason = fireRefusal({ submerged: headUnderwater(player), cooldown });
  if (!reason) return;
  event.cancel = true;
  if (reason === "water") clickLater(player, SOUND_WATER);
});

const forget = (id) => { sessions.delete(id); latches.delete(id); lastClick.delete(id); };
world.afterEvents.entityDie.subscribe(({ deadEntity }) => sessions.delete(deadEntity.id), { entityTypes: ["minecraft:player"] });
world.afterEvents.playerLeave.subscribe(({ playerId }) => forget(playerId));
