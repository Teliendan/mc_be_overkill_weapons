// Charging Station (design docs/design/railgun.md, section 4): holds one Railgun, shows it, and adds 1 shot per 12 s while
// its chunk ticks. Rules are pure (station_rules.js); this file is the block's custom component.
// Cost: nothing while empty or full (the minecraft:tick exists only in the charging permutations); 1 callback per 12 s
// per charging station; use and break on demand.
// Two components: tel_overkill:charging_station (use, break) on every state, tel_overkill:station_charger (onTick) only in the charging
// states beside their minecraft:tick (an onTick component on a state without it logs a Content Log error).
import { world, system, ItemStack } from "@minecraft/server";
import { RAILGUN } from "./rail_rules.js";
import { GUN, BAR, REST, interactAction, chargeStep, shotsOf, statesFor, damageFor, shotsFor, nameKey } from "./station_rules.js";

const SOUND_INSERT = "tel_overkill.station.insert";
const SOUND_REMOVE = "tel_overkill.station.remove";
const SOUND_FULL = "tel_overkill.station.full";
const PARTICLE_FULL = "tel_overkill:rail_ready";

const center = (block) => ({ x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 });

function sound(dimension, id, block) {
  try { dimension.playSound(id, center(block)); } catch { /* cosmetic only */ }
}

// Shots of the stored gun, or undefined when empty.
function storedShots(permutation) {
  return shotsOf({ gun: permutation.getState(GUN) === true, bar: permutation.getState(BAR) ?? 0, rest: permutation.getState(REST) ?? 0 });
}

function withShots(permutation, shots) {
  const { gun, bar, rest } = statesFor(shots);
  return permutation.withState(GUN, gun).withState(BAR, bar).withState(REST, rest);
}

// A railgun with `shots` left and the stored name.
function gunFor(shots, name) {
  const stack = new ItemStack(RAILGUN, 1);
  const durability = stack.getComponent("minecraft:durability");
  if (durability) durability.damage = damageFor(shots, durability.maxDurability);
  if (name) stack.nameTag = name;
  return stack;
}

function takeName(dimension, block) {
  const key = nameKey(dimension.id, block);
  const name = world.getDynamicProperty(key);
  if (name !== undefined) world.setDynamicProperty(key, undefined);
  return typeof name === "string" ? name : undefined;
}

function insert(block, dimension, player, container, slot, held) {
  const durability = held.getComponent("minecraft:durability");
  const shots = durability ? shotsFor(durability.damage, durability.maxDurability) : 0;
  if (held.nameTag) world.setDynamicProperty(nameKey(dimension.id, block), held.nameTag);
  container.setItem(slot, undefined);
  block.setPermutation(withShots(block.permutation, shots));
  sound(dimension, SOUND_INSERT, block);
}

// Into the hand when it is empty, else the inventory, else dropped on the station.
function remove(block, dimension, player, container, slot, shots) {
  const gun = gunFor(shots, takeName(dimension, block));
  block.setPermutation(withShots(block.permutation, undefined));
  let left = gun;
  if (!container.getItem(slot)) { container.setItem(slot, gun); left = undefined; }
  else left = container.addItem(gun);
  if (left) dimension.spawnItem(left, { x: block.x + 0.5, y: block.y + 1.1, z: block.z + 0.5 });
  sound(dimension, SOUND_REMOVE, block);
}

const station = {
  onPlayerInteract({ block, dimension, player }) {
    if (!player) return;
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return;
    const slot = player.selectedSlotIndex;
    const held = container.getItem(slot);
    const shots = storedShots(block.permutation);
    const action = interactAction(shots, held?.typeId);
    if (action === "insert") insert(block, dimension, player, container, slot, held);
    else if (action === "remove") remove(block, dimension, player, container, slot, shots);
  },
  // Any destruction (player, explosion, setblock destroy): the stored gun drops with its charge and name. Spawning is
  // deferred a tick (write privilege inside onBreak is not documented: bedrock-scripting performance.md).
  onBreak({ block, dimension, brokenBlockPermutation }) {
    const shots = storedShots(brokenBlockPermutation);
    const location = { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 };
    const name = takeName(dimension, block);
    if (shots === undefined) return;
    system.run(() => {
      try { dimension.spawnItem(gunFor(shots, name), location); } catch (error) { console.error(`overkill station drop failed: ${error}`); }
    });
  },
};

const charger = {
  onTick({ block, dimension }) {
    const step = chargeStep(storedShots(block.permutation));
    if (!step) return;
    block.setPermutation(withShots(block.permutation, step.shots));
    if (step.full) {
      sound(dimension, SOUND_FULL, block);
      try { dimension.spawnParticle(PARTICLE_FULL, center(block)); } catch { /* cosmetic only */ }
    }
  },
};

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent("tel_overkill:charging_station", station);
  blockComponentRegistry.registerCustomComponent("tel_overkill:station_charger", charger);
});
