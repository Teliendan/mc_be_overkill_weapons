// Charging Station glue (station.js) on the mock server: insert, take out (hand, inventory, drop), charging ticks, the
// full chime, breaking with a gun inside, the custom name kept through all of it.
import assert from "node:assert/strict";
import { register } from "node:module";
register(new URL("../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const server = await import("@minecraft/server");
const mock = server.__mock;

// The mock ItemStack has no durability: give it one (the railgun's 20).
server.ItemStack.prototype.getComponent = function (id) {
  if (id !== "minecraft:durability") return undefined;
  this.durability ??= { damage: 0, maxDurability: 20 };
  return this.durability;
};
const gun = (damage, name) => {
  const s = new server.ItemStack("tel_overkill:railgun");
  s.getComponent("minecraft:durability").damage = damage;
  if (name) s.nameTag = name;
  return s;
};

let component, charger;
async function scenario() {
  mock.reset();
  await import(`../overkill_weapons_bp/scripts/station.js?run=${Math.random()}`);
  const registered = {};
  mock.fire("startup", { blockComponentRegistry: { registerCustomComponent: (id, c) => { registered[id] = c; } } }, "sysbefore");
  assert.deepEqual(Object.keys(registered).sort(), ["tel_overkill:charging_station", "tel_overkill:station_charger"]);
  ({ "tel_overkill:charging_station": component, "tel_overkill:station_charger": charger } = registered);
  assert.ok(!component.onTick, "the use/break component never ticks: it sits on states without minecraft:tick");
  const dimension = mock.dimension();
  const log = { sounds: [], particles: [], items: [] };
  dimension.playSound = (id) => log.sounds.push(id);
  dimension.spawnParticle = (id) => log.particles.push(id);
  dimension.spawnItem = (item, at) => log.items.push({ item, at });
  const block = dimension.getBlock({ x: 4, y: 64, z: -2 });
  block.setPermutation(server.BlockPermutation.resolve("tel_overkill:charging_station", { "tel_overkill:gun": false, "tel_overkill:bar": 0, "tel_overkill:rest": 0 }));
  const slots = Array(36).fill(undefined);
  const container = {
    getItem: (i) => slots[i],
    setItem: (i, item) => { slots[i] = item; },
    addItem(item) { const i = slots.findIndex((s) => !s); if (i < 0) return item; slots[i] = item; return undefined; },
  };
  const player = { selectedSlotIndex: 0, getComponent: (id) => (id === "minecraft:inventory" ? { container } : undefined) };
  return { dimension, block, player, slots, log };
}
const states = (block) => block.permutation.getAllStates();
const use = (s) => component.onPlayerInteract({ block: s.block, dimension: s.dimension, player: s.player });
const tick = (s) => charger.onTick({ block: s.block, dimension: s.dimension });

{ // insert a named gun with 7 shots, it charges, chimes once at 20, and comes back named and full
  const s = await scenario();
  s.slots[0] = gun(13, "Ghast Bane");
  use(s);
  assert.equal(s.slots[0], undefined, "the gun left the hand");
  assert.deepEqual(states(s.block), { "tel_overkill:gun": true, "tel_overkill:bar": 1, "tel_overkill:rest": 3 });
  assert.deepEqual(s.log.sounds, ["tel_overkill.station.insert"]);
  for (let i = 0; i < 12; i++) tick(s);
  assert.deepEqual(states(s.block), { "tel_overkill:gun": true, "tel_overkill:bar": 4, "tel_overkill:rest": 3 }, "19 shots");
  assert.ok(!s.log.sounds.includes("tel_overkill.station.full"));
  tick(s);
  assert.deepEqual(states(s.block), { "tel_overkill:gun": true, "tel_overkill:bar": 5, "tel_overkill:rest": 0 });
  assert.deepEqual(s.log.sounds.filter((x) => x === "tel_overkill.station.full"), ["tel_overkill.station.full"]);
  assert.deepEqual(s.log.particles, ["tel_overkill:rail_ready"]);
  tick(s); // a stray tick on a full station does nothing
  assert.equal(s.log.sounds.filter((x) => x === "tel_overkill.station.full").length, 1);
  use(s);
  const back = s.slots[0];
  assert.equal(back.typeId, "tel_overkill:railgun");
  assert.equal(back.getComponent("minecraft:durability").damage, 0, "full");
  assert.equal(back.nameTag, "Ghast Bane");
  assert.deepEqual(states(s.block), { "tel_overkill:gun": false, "tel_overkill:bar": 0, "tel_overkill:rest": 0 });
  assert.equal(server.world.getDynamicPropertyIds().length, 0, "the name property is cleaned up");
  console.log("ok insert, charge, take out");
}
{ // an unnamed gun stores no property; a non-gun use does nothing
  const s = await scenario();
  s.slots[0] = new server.ItemStack("minecraft:stick");
  use(s);
  assert.equal(states(s.block)["tel_overkill:gun"], false);
  assert.equal(s.slots[0].typeId, "minecraft:stick");
  s.slots[0] = gun(20);
  use(s);
  assert.equal(server.world.getDynamicPropertyIds().length, 0);
  assert.deepEqual(states(s.block), { "tel_overkill:gun": true, "tel_overkill:bar": 0, "tel_overkill:rest": 0 }, "an empty gun goes in");
  console.log("ok stick and unnamed empty gun");
}
{ // taking out with something in the hand: into the inventory; a full inventory: dropped
  const s = await scenario();
  s.slots[0] = gun(4);
  use(s);
  s.slots[0] = new server.ItemStack("minecraft:stick");
  use(s);
  assert.equal(s.slots[0].typeId, "minecraft:stick");
  assert.equal(s.slots[1].typeId, "tel_overkill:railgun");
  assert.equal(s.slots[1].getComponent("minecraft:durability").damage, 4);
  s.slots[1] = undefined;
  s.slots[0] = gun(0);
  use(s); // the full gun goes in
  for (let i = 0; i < 36; i++) s.slots[i] = new server.ItemStack("minecraft:dirt");
  use(s);
  assert.equal(s.log.items.length, 1, "no room: dropped");
  assert.equal(s.log.items[0].item.typeId, "tel_overkill:railgun");
  console.log("ok inventory and drop");
}
{ // breaking a station with a gun drops it next tick with charge and name; an empty one drops nothing extra
  const s = await scenario();
  s.slots[0] = gun(10, "Spare");
  use(s);
  const broken = s.block.permutation;
  component.onBreak({ block: s.block, dimension: s.dimension, brokenBlockPermutation: broken });
  assert.equal(s.log.items.length, 0, "deferred");
  await mock.advance(1);
  assert.equal(s.log.items.length, 1);
  assert.equal(s.log.items[0].item.getComponent("minecraft:durability").damage, 10);
  assert.equal(s.log.items[0].item.nameTag, "Spare");
  assert.equal(server.world.getDynamicPropertyIds().length, 0);
  const e = await scenario();
  component.onBreak({ block: e.block, dimension: e.dimension, brokenBlockPermutation: e.block.permutation });
  await mock.advance(1);
  assert.equal(e.log.items.length, 0);
  console.log("ok break");
}
assert.equal(mock.errors.length, 0);
