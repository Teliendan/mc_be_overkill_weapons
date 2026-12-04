// Fuel glue through the real registration path: subscriptions in fuel_weapons.js, driven by the mock server.
import assert from "node:assert/strict";
import { register } from "node:module";
register(new URL("../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const { __mock: mock } = await import("@minecraft/server");

// The fuel suite is about fuel: the flamethrower's own effect (suite flame) is replaced by a recorder.
const { flamethrower } = await import("../overkill_weapons_bp/scripts/flame_weapon.js");
const pulses = [];
const ends = [];
flamethrower.onPulse = (session) => pulses.push([mock.tick, session.player.id, session.mode]);
flamethrower.onEnd = (session) => ends.push(session.player.id);
const { saw } = await import("../overkill_weapons_bp/scripts/saw_weapon.js");
saw.onPulse = () => {}; // the chainsaw's effect is the saw suite's business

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
    cooldowns: [],
    startItemCooldown: (category, ticks) => player.cooldowns.push([category, ticks]),
    location: { x: 0, y: 64, z: 0 },
    water: false, // the block at the head: set true to put the head under water
    getHeadLocation: () => ({ x: 0, y: 65.62, z: 0 }),
    dimension: {
      spawnParticle: (id) => player.particles.push(id),
      getBlock: () => ({ typeId: player.water ? "minecraft:water" : "minecraft:air", isWaterlogged: false }),
    },
    particles: [],
  };
  return player;
}

// A fresh copy of the script and a fresh mock for each scenario (module-global state).
async function scenario() {
  mock.reset();
  pulses.length = 0;
  ends.length = 0;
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
{ // reload: 40 ticks of hold: the bar is NEVER written (stays empty), one can is consumed only at the end, own-category sweep + puff + sound
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[7] = new Stack("okw:fuel_can", 2);
  start(player);
  assert.deepEqual(player.sounds, ["bucket.fill_lava"]);
  assert.deepEqual(player.cooldowns, [["okw_reload_flamethrower", 40]]);
  const sets = player.stats.sets;
  await mock.advance(39);
  assert.equal(player.slots[0].damage, 600, "the bar stays empty during the reload");
  assert.equal(player.stats.sets, sets, "nothing is written mid-reload");
  assert.equal(player.slots[7].amount, 2, "can untouched before the end");
  await mock.advance(1);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.slots[7].amount, 1);
  assert.ok(player.sounds.includes("fire.ignite"));
  assert.deepEqual(player.particles, ["minecraft:basic_smoke_particle"]);
  await mock.advance(60);
  stop(player);
  assert.equal(player.slots[0].damage, 0, "the hold after the reload does not drain");
  assert.equal(player.cooldowns.length, 1, "no cooldown clear after a finished reload");
  // the last can is used up and its stack is emptied; the chainsaw sweeps in its own category
  player.slots[0] = new Stack("okw:chainsaw", 1, 1200, 1200);
  start(player);
  assert.deepEqual(player.cooldowns.at(-1), ["okw_reload_chainsaw", 40]);
  await mock.advance(40);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.slots[7], undefined);
  stop(player);
  assert.equal(mock.errors.length, 0);
  console.log("ok reload consumes one can per full tank, never writes the bar");
}
{ // releasing before 2 s: the tank is still empty, never written, nothing consumed, the sweep is cleared
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[7] = new Stack("okw:fuel_can", 1);
  start(player);
  await mock.advance(39);
  const sets = player.stats.sets;
  stop(player);
  assert.equal(player.slots[0].damage, 600);
  assert.equal(player.stats.sets, sets, "cancel writes nothing");
  assert.equal(player.slots[7].amount, 1);
  assert.deepEqual(player.cooldowns.at(-1), ["okw_reload_flamethrower", 0]);
  // Q-drop mid-reload: the dropped copy is the item as it was in the slot (empty), nothing leaked
  start(player);
  await mock.advance(20);
  const dropped = player.slots[0];
  player.slots[0] = undefined;
  await mock.advance(2);
  assert.equal(dropped.damage, 600, "a weapon dropped mid-reload is still empty");
  // slot switch and death mid-reload leave it empty too
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  start(player);
  await mock.advance(20);
  player.selectedSlotIndex = 1;
  await mock.advance(2);
  assert.equal(player.slots[0].damage, 600, "slot switch leaves it empty");
  assert.deepEqual(player.cooldowns.at(-1), ["okw_reload_flamethrower", 0]);
  player.selectedSlotIndex = 0;
  start(player);
  await mock.advance(20);
  mock.fire("entityDie", { deadEntity: player });
  assert.equal(player.slots[0].damage, 600, "death leaves it empty");
  // a can that vanished gives no fuel
  start(player);
  player.slots[7] = undefined;
  await mock.advance(40);
  assert.equal(player.slots[0].damage, 600, "no can, no fuel");
  assert.equal(mock.errors.length, 0);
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

{ // effect hook: pulses every `period` ticks only in mode "fire", staggered per player, onEnd when the session closes
  const { player } = await scenario();
  const other = makePlayer("p2");
  player.slots[0] = new Stack("okw:flamethrower");
  other.slots[0] = new Stack("okw:flamethrower");
  start(player);
  start(other);
  await mock.advance(20);
  const mine = pulses.filter(([, id]) => id === "p1").map(([t]) => t);
  const theirs = pulses.filter(([, id]) => id === "p2").map(([t]) => t);
  assert.equal(mine.length, 4);
  assert.equal(theirs.length, 4);
  assert.ok(mine.every((t, i) => i === 0 || t - mine[i - 1] === 5), "every 5 ticks");
  assert.ok(mine.every((t) => !theirs.includes(t)), "staggered by player");
  assert.ok(pulses.every(([, , mode]) => mode === "fire"));
  stop(player);
  assert.deepEqual(ends, ["p1"]);
  const before = pulses.length;
  await mock.advance(10);
  assert.ok(pulses.slice(before).every(([, id]) => id === "p2"), "no pulses after the session closed");
  // an empty tank and a reload never pulse
  const { player: empty } = await scenario();
  empty.slots[0] = new Stack("okw:flamethrower", 1, 600);
  empty.slots[5] = new Stack("okw:fuel_can", 1);
  start(empty);
  await mock.advance(30);
  assert.equal(pulses.length, 0, "reload mode does not fire");
  // the chainsaw has no effect module here: nothing runs
  const { player: saw } = await scenario();
  saw.slots[0] = new Stack("okw:chainsaw", 1, 0, 1200);
  start(saw);
  await mock.advance(20);
  assert.equal(pulses.length, 0);
  console.log("ok effect hook cadence, stagger, mode and end");
}

// ---- Fuel Can ----
const canUse = (player) => { // what the engine does for a full hold: start, then completion after 40 ticks
  const itemStack = player.slots[player.selectedSlotIndex];
  mock.fire("itemStartUse", { source: player, itemStack, useDuration: 40 });
};
{ // registration + target choice: emptiest hotbar weapon, sweep on the can, one can used at completion
  const { player, components } = await scenario();
  assert.ok(components["okw:fuel_can"], "okw:fuel_can registered");
  player.slots[0] = new Stack("okw:flamethrower", 1, 0);          // full
  player.slots[2] = new Stack("okw:chainsaw", 1, 600, 1200);       // 50%
  player.slots[4] = new Stack("okw:flamethrower", 1, 450);         // 25%
  player.slots[20] = new Stack("okw:flamethrower", 1, 600);        // empty but not in the hotbar
  player.slots[8] = new Stack("okw:fuel_can", 3);
  player.selectedSlotIndex = 8;
  assert.equal(use(player).cancel, false);
  canUse(player);
  assert.deepEqual(player.cooldowns, [["okw_refuel_can", 40]]);
  assert.deepEqual(player.sounds, ["bucket.fill_lava"]);
  const sets = player.stats.sets;
  await mock.advance(40);
  assert.equal(player.stats.sets, sets, "no work and no writes while pouring");
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[4].damage, 0, "the 25% weapon is filled");
  assert.equal(player.slots[2].damage, 600, "others untouched");
  assert.equal(player.slots[20].damage, 600, "off-hotbar weapon untouched");
  assert.equal(player.slots[8].amount, 2, "one can used");
  assert.ok(player.sounds.includes("fire.ignite"));
  assert.deepEqual(player.particles, ["minecraft:basic_smoke_particle"]);
  assert.equal(mock.errors.length, 0);
  console.log("ok Fuel Can refills the emptiest hotbar weapon");
}
{ // tie -> lowest slot; the last can empties the stack; Creative consumes nothing
  const { player, components } = await scenario();
  player.slots[6] = new Stack("okw:flamethrower", 1, 600);
  player.slots[3] = new Stack("okw:flamethrower", 1, 600);
  player.slots[8] = new Stack("okw:fuel_can", 1);
  player.selectedSlotIndex = 8;
  canUse(player);
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[3].damage, 0);
  assert.equal(player.slots[6].damage, 600);
  assert.equal(player.slots[8], undefined);
  const { player: c, components: cc } = await scenario();
  c.creative = true;
  c.slots[1] = new Stack("okw:chainsaw", 1, 900, 1200);
  c.slots[8] = new Stack("okw:fuel_can", 1);
  c.selectedSlotIndex = 8;
  canUse(c);
  cc["okw:fuel_can"].onCompleteUse({ source: c });
  assert.equal(c.slots[1].damage, 0);
  assert.equal(c.slots[8].amount, 1, "Creative keeps the can");
}
{ // nothing needs fuel: refused up front with one rate-limited click; Creative too (nothing to fill)
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 0);
  player.slots[8] = new Stack("okw:fuel_can", 1);
  player.selectedSlotIndex = 8;
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["random.click"]);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "no click spam");
  player.slots[1] = new Stack("okw:chainsaw", 1, 5, 1200);
  assert.equal(use(player).cancel, false, "a weapon in the hotbar needing fuel lets the use start");
  assert.equal(mock.errors.length, 0);
}
{ // cancel keeps the can and clears the sweep; completion re-checks the target
  const { player, components } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 300);
  player.slots[8] = new Stack("okw:fuel_can", 2);
  player.selectedSlotIndex = 8;
  canUse(player);
  await mock.advance(20);
  stop(player);
  assert.deepEqual(player.cooldowns.at(-1), ["okw_refuel_can", 0]);
  assert.equal(player.slots[0].damage, 300);
  assert.equal(player.slots[8].amount, 2);
  // weapon filled by other means (full) before completion: nothing happens, can kept
  canUse(player);
  player.slots[0].damage = 0;
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[8].amount, 2);
  // weapon swapped for another type / removed
  player.slots[0] = new Stack("okw:chainsaw", 1, 300, 1200);
  canUse(player);
  player.slots[0] = new Stack("okw:flamethrower", 1, 300);
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[0].damage, 300);
  player.slots[0] = undefined;
  components["okw:fuel_can"].onCompleteUse({ source: player });
  // can gone from the hand
  player.slots[0] = new Stack("okw:flamethrower", 1, 300);
  canUse(player);
  player.slots[8] = undefined;
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[0].damage, 300);
  assert.equal(mock.errors.length, 0);
  console.log("ok Fuel Can cancel and completion re-check");
}

// ---- under water ----
{ // a use with the head under water is refused with a fizz (rate-limited), for both weapons; the Fuel Can still works
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower");
  player.slots[1] = new Stack("okw:chainsaw", 1, 0, 1200);
  player.slots[8] = new Stack("okw:fuel_can", 1);
  player.water = true;
  assert.equal(use(player).cancel, true, "flamethrower refused under water");
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["okw.weapon.water_fizz.self"], "a fizz, not the click");
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "the fizz is rate limited like the click");
  player.selectedSlotIndex = 1;
  assert.equal(use(player).cancel, true, "chainsaw refused under water");
  player.creative = true;
  assert.equal(use(player).cancel, true, "Creative too");
  player.water = false;
  assert.equal(use(player).cancel, false, "out of the water it starts");
  player.water = true;
  player.slots[1] = new Stack("okw:chainsaw", 1, 5, 1200);
  player.selectedSlotIndex = 8;
  assert.equal(use(player).cancel, false, "the Fuel Can is not a weapon: it works under water");
  assert.equal(mock.errors.length, 0);
}
{ // the head goes under water mid-use: the session stalls at the next check (<= 5 ticks), writes the tank, one fizz, no more drain or pulses
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower");
  start(player);
  await mock.advance(12);
  player.water = true;
  await mock.advance(5);
  const used = player.slots[0].damage;
  assert.ok(used >= 12 && used <= 17, `drained up to the stall (${used})`);
  assert.equal(player.slots[0].damage, used, "written at the stall");
  const pulseCount = pulses.length;
  const sets = player.stats.sets;
  await mock.advance(60);
  assert.equal(player.slots[0].damage, used, "no drain after the stall");
  assert.equal(pulses.length, pulseCount, "no effect pulses after the stall");
  assert.equal(player.sounds.filter((x) => x === "okw.weapon.water_fizz.self").length, 1, "one fizz");
  player.water = false;
  await mock.advance(30);
  assert.equal(player.slots[0].damage, used, "surfacing does not restart it");
  assert.equal(pulses.length, pulseCount);
  stop(player);
  assert.equal(player.slots[0].damage, used);
  assert.equal(player.stats.sets, sets, "nothing left to write at release");
  start(player);
  await mock.advance(10);
  stop(player);
  assert.ok(player.slots[0].damage > used, "a new press drains again");
  assert.ok(pulses.length > pulseCount, "and pulses again");
  assert.equal(mock.errors.length, 0);
}
{ // a reload stalls under water too: the sweep is cleared, nothing is consumed or written
  const { player } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[7] = new Stack("okw:fuel_can", 2);
  start(player);
  await mock.advance(10);
  player.water = true;
  await mock.advance(5);
  assert.deepEqual(player.cooldowns.at(-1), ["okw_reload_flamethrower", 0], "sweep cleared");
  await mock.advance(60);
  assert.equal(player.slots[0].damage, 600, "no reload completes under water");
  assert.equal(player.slots[7].amount, 2, "no can consumed");
  assert.ok(player.sounds.includes("okw.weapon.water_fizz.self"));
}

// ---- Fuel Can: one fill per press ----
const canPress = (player) => use(player).cancel; // a use attempt of the can; true = cancelled
{ // after a completed fill the repeats of the same press are swallowed silently; a later press works; a slot change clears it
  const { player, components } = await scenario();
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[1] = new Stack("okw:chainsaw", 1, 900, 1200);
  player.slots[8] = new Stack("okw:fuel_can", 5);
  player.selectedSlotIndex = 8;
  assert.equal(canPress(player), false, "first press starts");
  canUse(player);
  await mock.advance(40);
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[0].damage, 0, "first weapon filled");
  assert.equal(player.slots[8].amount, 4);
  const sounds = player.sounds.length;
  for (let i = 0; i < 6; i++) { // the button is still held: the engine re-fires the use every few ticks
    await mock.advance(4);
    assert.equal(canPress(player), true, `repeat ${i} is cancelled`);
  }
  await mock.advance(1);
  assert.equal(player.sounds.length, sounds, "silently: no click");
  assert.equal(player.slots[1].damage, 900, "the second weapon is not refilled");
  assert.equal(player.slots[8].amount, 4, "no second can used");
  // released, then a genuine second press well after the last attempt
  await mock.advance(20);
  assert.equal(canPress(player), false, "a new press after a longer gap proceeds");
  canUse(player);
  await mock.advance(40);
  components["okw:fuel_can"].onCompleteUse({ source: player });
  assert.equal(player.slots[1].damage, 0, "second weapon filled by the second press");
  assert.equal(player.slots[8].amount, 3);
  // slot change: select another slot and come back right away: the first attempt proceeds
  player.slots[2] = new Stack("okw:flamethrower", 1, 300);
  player.slots[8].amount = 3;
  components["okw:fuel_can"].onCompleteUse({ source: player }); // latch on again (slot 8)
  await mock.advance(2);
  assert.equal(canPress(player), true, "swallowed right after a completion");
  player.selectedSlotIndex = 3;
  mock.fire("playerHotbarSelectedSlotChange", { player, newSlotSelected: 3, previousSlotSelected: 8 });
  player.selectedSlotIndex = 8;
  mock.fire("playerHotbarSelectedSlotChange", { player, newSlotSelected: 8, previousSlotSelected: 3 });
  assert.equal(canPress(player), false, "attempt right after a slot change is not swallowed");
  assert.equal(mock.errors.length, 0);
  console.log("ok Fuel Can: one fill per press, a genuine second press and a slot change work");
}
{ // the latch is per player and also swallows the "nothing needs fuel" click
  const { player, components } = await scenario();
  const other = makePlayer("p2");
  player.slots[0] = new Stack("okw:flamethrower", 1, 600);
  player.slots[8] = new Stack("okw:fuel_can", 3);
  other.slots[0] = new Stack("okw:flamethrower", 1, 600);
  other.slots[8] = new Stack("okw:fuel_can", 3);
  player.selectedSlotIndex = 8;
  other.selectedSlotIndex = 8;
  canUse(player);
  components["okw:fuel_can"].onCompleteUse({ source: player });
  await mock.advance(3);
  assert.equal(canPress(player), true, "held: swallowed even though nothing needs fuel any more (no click)");
  await mock.advance(1);
  assert.equal(player.sounds.filter((x) => x === "random.click").length, 0, "no click while latched");
  assert.equal(canPress(other), false, "another player is not affected");
  await mock.advance(30);
  assert.equal(canPress(player), true, "a new press with nothing to fill gets the normal refusal");
  await mock.advance(1);
  assert.equal(player.sounds.filter((x) => x === "random.click").length, 1, "the click is back for a genuine press");
  assert.equal(mock.errors.length, 0);
}
console.log("ok fuel glue");
