// Fuel glue through the real registration path: subscriptions in fuel_weapons.js, driven by the mock server.
import assert from "node:assert/strict";
import { register } from "node:module";
register(new URL("../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const { __mock: mock } = await import("@minecraft/server");

let runNo = 0;
class Stack {
  constructor(typeId, amount = 1, damage = 0, max = 600) { Object.assign(this, { typeId, amount, damage, max }); }
  getComponent(id) { return id === "minecraft:durability" ? this : undefined; }
  get maxDurability() { return this.max; }
  clone() { return new Stack(this.typeId, this.amount, this.damage, this.max); }
}
function makePlayer(id = "p1", creative = false) {
  const slots = new Array(36).fill(undefined);
  const stats = { sets: 0, reads: 0 };
  const container = {
    size: 36,
    getItem: (i) => { stats.reads++; return slots[i]?.clone(); },
    setItem: (i, stack) => { stats.sets++; slots[i] = stack?.clone(); },
  };
  const sounds = [];
  const player = {
    id, isValid: true, selectedSlotIndex: 0, creative, sounds, stats, slots,
    getGameMode: () => (player.creative ? "Creative" : "Survival"),
    getComponent: (name) => (name === "minecraft:inventory" ? { container } : undefined),
    playSound: (sound) => sounds.push(sound),
  };
  return player;
}

// A fresh copy of the script and a fresh mock for each scenario (module-global state).
async function scenario() {
  mock.reset();
  await import(`../overkill_weapons_bp/scripts/fuel_weapons.js?run=${++runNo}`);
  const components = {};
  mock.fire("startup", { itemComponentRegistry: { registerCustomComponent: (id, hooks) => { components[id] = hooks; } } }, "sysbefore");
  return { components, player: makePlayer() };
}
const start = (player, slot = 0) => {
  const itemStack = player.getComponent("minecraft:inventory").container.getItem(slot);
  mock.fire("itemStartUse", { source: player, itemStack, useDuration: 72000 });
};
const stop = (player) => mock.fire("itemStopUse", { source: player, itemStack: player.slots[player.selectedSlotIndex], useDuration: 1 });
const use = (player) => {
  const event = { source: player, itemStack: player.slots[player.selectedSlotIndex], cancel: false };
  mock.fire("itemUse", event, "before");
  return event;
};

{ // registration: the weapon component is registered, punching costs no durability
  const { components } = await scenario();
  assert.ok(components["okw:fuel_weapon"], "okw:fuel_weapon registered at startup");
  const hit = { durabilityDamage: 2 };
  components["okw:fuel_weapon"].onBeforeDurabilityDamage(hit);
  assert.equal(hit.durabilityDamage, 0);
  console.log("ok registration and zero durability damage on a hit");
}
{ // hold: 25 ticks of use drain 25, written at tick 20 and at release; then no more work
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower");
  start(player);
  await mock.advance(20);
  assert.equal(player.slots[0].damage, 20, "periodic write while held");
  await mock.advance(5);
  assert.equal(player.slots[0].damage, 20, "not written every tick");
  stop(player);
  assert.equal(player.slots[0].damage, 25, "written at the end");
  assert.equal(player.stats.sets, 2);
  const reads = player.stats.reads;
  await mock.advance(10);
  assert.equal(player.stats.reads, reads, "no interval work after the session");
  assert.equal(mock.errors.length, 0);
  console.log("ok session drains while held, writes every 20 ticks and at release, stops ticking");
}
{ // chainsaw has its own size and the release event path closes the session too
  const { player } = await scenario();
  player.slots[3] = new Stack("okw:chainsaw", 1, 0, 1200);
  player.selectedSlotIndex = 3;
  start(player, 3);
  await mock.advance(7);
  mock.fire("itemReleaseUse", { source: player, itemStack: player.slots[3], useDuration: 1 });
  assert.equal(player.slots[3].damage, 7);
}
{ // slot switch: the session ends, the old slot keeps the fuel used so far, the new slot is untouched
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower");
  player.slots[1] = new Stack("minecraft:stone", 5);
  start(player);
  await mock.advance(10);
  player.selectedSlotIndex = 1;
  await mock.advance(5);
  assert.equal(player.slots[0].damage, 10);
  assert.equal(player.stats.sets, 1, "one write at the switch, the new slot is not touched");
  stop(player);
  assert.equal(player.slots[0].damage, 10, "no drain after the switch");
}
{ // Q drop: the slot is empty, nothing is written back into it; death and leave drop the session
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower");
  start(player);
  await mock.advance(5);
  player.slots[0] = undefined;
  await mock.advance(3);
  assert.equal(player.slots[0], undefined);
  const dies = makePlayer("p2");
  dies.slots[0] = new Stack("okw:flamethrower");
  start(dies);
  await mock.advance(5);
  mock.fire("entityDie", { deadEntity: dies });
  const sets = dies.stats.sets;
  await mock.advance(30);
  assert.equal(dies.stats.sets, sets, "no writes after death");
  const leaves = makePlayer("p3");
  leaves.slots[0] = new Stack("okw:flamethrower");
  start(leaves);
  mock.fire("playerLeave", { playerId: "p3" });
  const reads = leaves.stats.reads;
  await mock.advance(5);
  assert.equal(leaves.stats.reads, reads);
  assert.equal(mock.errors.length, 0);
}
{ // running dry mid-hold keeps the item at full damage
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 590);
  start(player);
  await mock.advance(30);
  assert.equal(player.slots[0].damage, 600);
  assert.equal(player.slots[0].typeId, "okw:flamethrower");
  assert.ok(player.sounds.includes("random.fizz"));
}
{ // Creative: no drain
  const { player } = await scenario();
  player.creative = true;
  player.slots[0] = new Stack("okw:flamethrower");
  start(player);
  await mock.advance(60);
  stop(player);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.stats.sets, 0);
}
{ // empty tank, no can: the use is cancelled and clicks; a can lets the use start
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["random.click"]);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "repeated presses do not spam the click");
  player.slots[5] = new Stack("okw:fuel_can", 3);
  assert.equal(use(player).cancel, false);
  player.creative = true;
  player.slots[5] = undefined;
  assert.equal(use(player).cancel, false, "Creative can always use");
}
{ // reload: 40 ticks of hold with a can in the inventory fills the tank and consumes exactly one can
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[7] = new Stack("okw:fuel_can", 2);
  start(player);
  assert.deepEqual(player.sounds, ["bucket.fill_lava"]);
  await mock.advance(39);
  assert.equal(player.slots[0].damage, 600);
  assert.equal(player.slots[7].amount, 2);
  await mock.advance(1);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.slots[7].amount, 1);
  assert.ok(player.sounds.includes("fire.ignite"));
  await mock.advance(60);
  stop(player);
  assert.equal(player.slots[0].damage, 0, "the hold after the reload does not drain");
  // the last can is used up and its stack is emptied
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  start(player);
  await mock.advance(40);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.slots[7], undefined);
  stop(player);
  assert.equal(mock.errors.length, 0);
  console.log("ok reload consumes one can per full tank");
}
{ // releasing before 2 s cancels the reload with nothing consumed; a can that vanished gives no fuel
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[7] = new Stack("okw:fuel_can", 1);
  start(player);
  await mock.advance(39);
  stop(player);
  assert.equal(player.slots[0].damage, 600);
  assert.equal(player.slots[7].amount, 1);
  start(player);
  player.slots[7] = undefined;
  await mock.advance(40);
  assert.equal(player.slots[0].damage, 600, "no can, no fuel");
}
{ // Creative reload fills the tank and consumes nothing
  const { player } = await scenario();
  player.creative = true;
  player.slots[0] = new Stack("okw:chainsaw", 1, 1200, 1200);
  player.slots[7] = new Stack("okw:fuel_can", 1);
  start(player);
  await mock.advance(40);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.slots[7].amount, 1);
}
console.log("ok fuel glue");
