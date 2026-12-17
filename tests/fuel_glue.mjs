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
let cooldownCalls = 0; // pouring shows no cooldown sweeps any more: no player may get one
class Stack {
  constructor(typeId, amount = 1, damage = 0, max = 1200) { Object.assign(this, { typeId, amount, damage, max }); }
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
    startItemCooldown: (category, ticks) => { cooldownCalls++; player.cooldowns.push([category, ticks]); },
    location: { x: 0, y: 64, z: 0 },
    water: false, // the block at the head: set true to put the head under water
    getHeadLocation: () => ({ x: 0, y: 65.62, z: 0 }),
    dimension: {
      spawnParticle: (id) => player.particles.push(id),
      getBlock: () => ({ typeId: player.water ? "minecraft:water" : "minecraft:air", isWaterlogged: false }),
      getPlayers: () => [player, ...player.others], // playDef's listeners within reach: the user and `others`
    },
    particles: [],
    others: [], // other players in sound reach (playDef): { id, playSound(id, options) }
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
  assert.ok(components["tel_overkill:fuel_weapon"], "tel_overkill:fuel_weapon registered at startup");
  const hit = { durabilityDamage: 2 };
  components["tel_overkill:fuel_weapon"].onBeforeDurabilityDamage(hit);
  assert.equal(hit.durabilityDamage, 0);
  const canHit = { durabilityDamage: 2 };
  components["tel_overkill:fuel_can"].onBeforeDurabilityDamage(canHit);
  assert.equal(canHit.durabilityDamage, 0, "a punch with a Fuel Can costs no fuel either");
  assert.equal(components["tel_overkill:fuel_can"].onCompleteUse, undefined, "the can's use never completes natively");
  console.log("ok registration and zero durability damage on a hit");
}
{ // hold: 25 ticks of use drain 25, written at tick 20 and at release; then no more work
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower");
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
  player.slots[3] = new Stack("tel_overkill:chainsaw", 1, 0, 1200);
  player.selectedSlotIndex = 3;
  start(player, 3);
  await mock.advance(7);
  mock.fire("itemReleaseUse", { source: player, itemStack: player.slots[3], useDuration: 1 });
  assert.equal(player.slots[3].damage, 7);
}
{ // slot switch: the session ends, the old slot keeps the fuel used so far, the new slot is untouched
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower");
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
  player.slots[0] = new Stack("tel_overkill:flamethrower");
  start(player);
  await mock.advance(5);
  player.slots[0] = undefined;
  await mock.advance(3);
  assert.equal(player.slots[0], undefined);
  const dies = makePlayer("p2");
  dies.slots[0] = new Stack("tel_overkill:flamethrower");
  start(dies);
  await mock.advance(5);
  mock.fire("entityDie", { deadEntity: dies });
  const sets = dies.stats.sets;
  await mock.advance(30);
  assert.equal(dies.stats.sets, sets, "no writes after death");
  const leaves = makePlayer("p3");
  leaves.slots[0] = new Stack("tel_overkill:flamethrower");
  start(leaves);
  mock.fire("playerLeave", { playerId: "p3" });
  const reads = leaves.stats.reads;
  await mock.advance(5);
  assert.equal(leaves.stats.reads, reads);
  assert.equal(mock.errors.length, 0);
}
{ // running dry mid-hold keeps the item at full damage
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1190);
  start(player);
  await mock.advance(30);
  assert.equal(player.slots[0].damage, 1200);
  assert.equal(player.slots[0].typeId, "tel_overkill:flamethrower");
  assert.ok(player.sounds.includes("random.fizz"));
}
{ // Creative: no drain
  const { player } = await scenario();
  player.creative = true;
  player.slots[0] = new Stack("tel_overkill:flamethrower");
  start(player);
  await mock.advance(60);
  stop(player);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.stats.sets, 0);
}
{ // empty tank, no can: the use is cancelled and clicks; a can lets the use start
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["random.click"]);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "repeated presses do not spam the click");
  player.slots[5] = new Stack("tel_overkill:fuel_can");
  assert.equal(use(player).cancel, false);
  player.creative = true;
  player.slots[5] = undefined;
  assert.equal(use(player).cancel, false, "Creative can always use");
}
// ---- reload: hold an empty weapon, cans in the inventory pour into it ----
const write = (player) => player.stats.sets; // setItem count
{ // the emptiest can first, then the next emptiest; each can poured dry is removed with a break sound; the held weapon's bar
  // rises at the write cadence (both bars, 2 setItem per write); full after 40 ticks however many cans it took
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[7] = new Stack("tel_overkill:fuel_can", 1, 600);   // half
  player.slots[12] = new Stack("tel_overkill:fuel_can", 1, 1140); // 60 left: the emptiest
  player.slots[20] = new Stack("tel_overkill:fuel_can", 1, 0);    // full
  const near = { id: "p2", heard: [], playSound: (id, options) => near.heard.push([id, options]) };
  player.others.push(near);
  start(player);
  assert.deepEqual(player.sounds, ["tel_overkill.fuel.pour.self"], "the user hears the pour's is3D:false twin (owner: louder)");
  assert.deepEqual(near.heard, [["tel_overkill.fuel.pour", { location: { x: 0, y: 65.62, z: 0 } }]], "a player nearby hears the 3D pour at the head");
  const sets = write(player);
  await mock.advance(1);
  assert.equal(write(player), sets, "nothing written on the first tick");
  await mock.advance(1); // 60 poured: the first can is dry
  assert.equal(player.slots[12], undefined, "the emptiest can went first and is gone");
  assert.equal(player.slots[0].damage, 1140);
  assert.equal(player.sounds.at(-1), "random.break");
  assert.equal(player.slots[7].damage, 600, "the next can is untouched until then");
  await mock.advance(5); // 5 ticks from the half can
  assert.equal(player.slots[0].damage, 1140 - 150, "the held weapon's bar rises at the write cadence");
  assert.equal(player.slots[7].damage, 750, "and the can's bar falls with it");
  await mock.advance(15); // the half can is dry after 20 ticks
  assert.equal(player.slots[7], undefined);
  assert.equal(player.slots[0].damage, 540);
  assert.equal(player.slots[20].damage, 0, "the full can is last");
  await mock.advance(18); // 540 more: 40 ticks in all
  assert.equal(player.slots[0].damage, 0, "full after 2 s");
  assert.equal(player.slots[20].damage, 540, "the full can lost exactly the rest");
  assert.ok(player.sounds.includes("fire.ignite"));
  assert.deepEqual(player.particles, ["minecraft:basic_smoke_particle"]);
  assert.equal(player.sounds.filter((x) => x === "random.break").length, 2);
  const after = write(player);
  await mock.advance(60);
  stop(player);
  assert.equal(write(player), after, "holding on after the reload does nothing");
  assert.equal(player.slots[0].damage, 0, "the hold after the reload does not drain");
  assert.equal(player.slots[20].damage, 540);
  assert.equal(mock.errors.length, 0);
  console.log("ok reload pours from the emptiest can first, goes on with the next, removes dry cans");
}
{ // releasing mid-reload keeps the poured fuel (both bars written once more); the next press fires instead of reloading
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:chainsaw", 1, 1200);
  player.slots[30] = new Stack("tel_overkill:fuel_can", 1, 0);
  start(player);
  await mock.advance(12);
  stop(player);
  assert.equal(player.slots[0].damage, 1200 - 360, "the weapon keeps what was poured");
  assert.equal(player.slots[30].damage, 360, "the can lost it");
  start(player);
  await mock.advance(10);
  stop(player);
  assert.equal(player.slots[0].damage, 850, "a tank with fuel fires (drains) on the next press");
  assert.equal(player.slots[30].damage, 360, "and pours nothing");
  assert.equal(mock.errors.length, 0);
}
{ // Q-drop mid-reload: the dropped weapon carries the last write and the can matches it (nothing leaks); slot switch and
  // death; the only can runs dry before the tank is full: the reload ends there, the weapon keeps the fuel
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[9] = new Stack("tel_overkill:fuel_can", 1, 0);
  start(player);
  await mock.advance(7);
  const dropped = player.slots[0];
  player.slots[0] = undefined;
  await mock.advance(2);
  assert.equal(dropped.damage, 1200 - 150, "the dropped weapon has the last write (5 ticks)");
  assert.equal(player.slots[9].damage, 150, "the can paid exactly that");
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  start(player);
  await mock.advance(3);
  player.selectedSlotIndex = 1;
  await mock.advance(2);
  assert.equal(player.slots[0].damage, 1200 - 90, "a slot switch keeps what was poured");
  assert.equal(player.slots[9].damage, 240);
  player.selectedSlotIndex = 0;
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[9] = new Stack("tel_overkill:fuel_can", 1, 1140); // 60 left, the only can
  start(player);
  await mock.advance(10);
  assert.equal(player.slots[9], undefined, "the can is used up");
  assert.equal(player.slots[0].damage, 1140, "the reload ends where the fuel ran out");
  assert.ok(!player.sounds.includes("fire.ignite"), "no done signal: the tank is not full");
  const sets = write(player);
  await mock.advance(30);
  stop(player);
  assert.equal(write(player), sets, "nothing more after the last can");
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[9] = new Stack("tel_overkill:fuel_can", 1, 0);
  start(player);
  await mock.advance(3);
  mock.fire("entityDie", { deadEntity: player });
  assert.equal(player.slots[0].damage, 1200, "death writes nothing (the drop is the last write)");
  assert.equal(player.slots[9].damage, 0);
  assert.equal(mock.errors.length, 0);
}
{ // Creative reload fills the tank and takes nothing from the can
  const { player } = await scenario();
  player.creative = true;
  player.slots[0] = new Stack("tel_overkill:chainsaw", 1, 1200);
  player.slots[7] = new Stack("tel_overkill:fuel_can", 1, 1100);
  start(player);
  await mock.advance(40);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(player.slots[7].damage, 1100);
}

{ // effect hook: pulses every `period` ticks only in mode "fire", staggered per player, onEnd when the session closes
  const { player } = await scenario();
  const other = makePlayer("p2");
  player.slots[0] = new Stack("tel_overkill:flamethrower");
  other.slots[0] = new Stack("tel_overkill:flamethrower");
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
  empty.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  empty.slots[5] = new Stack("tel_overkill:fuel_can");
  start(empty);
  await mock.advance(30);
  assert.equal(pulses.length, 0, "reload mode does not fire");
  // the chainsaw has no effect module here: nothing runs
  const { player: saw } = await scenario();
  saw.slots[0] = new Stack("tel_overkill:chainsaw", 1, 0, 1200);
  start(saw);
  await mock.advance(20);
  assert.equal(pulses.length, 0);
  console.log("ok effect hook cadence, stagger, mode and end");
}

// ---- Fuel Can: hold use to pour into the emptiest hotbar weapon ----
const canUse = (player) => { // what the engine does when the button goes down: the use starts (it never completes: 3600 s)
  const itemStack = player.slots[player.selectedSlotIndex];
  mock.fire("itemStartUse", { source: player, itemStack, useDuration: 72000 });
};
{ // target = the emptiest hotbar weapon; both bars move at the write cadence (2 setItem per write, none between); a partial
  // fill takes proportionally less; full -> done sound + puff; the can keeps the rest
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 0);          // full
  player.slots[2] = new Stack("tel_overkill:chainsaw", 1, 600);             // 50%
  player.slots[4] = new Stack("tel_overkill:flamethrower", 1, 900);         // 25%: the target
  player.slots[20] = new Stack("tel_overkill:flamethrower", 1, 1200);       // empty but not in the hotbar
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1, 0);
  player.selectedSlotIndex = 8;
  assert.equal(use(player).cancel, false);
  canUse(player);
  assert.deepEqual(player.sounds, ["tel_overkill.fuel.pour.self"]);
  const sets = write(player);
  await mock.advance(4);
  assert.equal(write(player), sets, "nothing written between writes");
  await mock.advance(1);
  assert.equal(write(player), sets + 2, "one write = the weapon and the can");
  assert.equal(player.slots[4].damage, 750, "the weapon's bar rises");
  assert.equal(player.slots[8].damage, 150, "the can's bar falls");
  await mock.advance(5);
  assert.equal(player.slots[4].damage, 600);
  assert.equal(player.slots[8].damage, 300);
  await mock.advance(20); // 900 missing = 30 ticks
  assert.equal(player.slots[4].damage, 0, "full after 1.5 s: a partial fill is shorter");
  assert.equal(player.slots[8].damage, 900, "the can keeps the rest");
  assert.equal(player.slots[2].damage, 600, "others untouched");
  assert.equal(player.slots[20].damage, 1200, "off-hotbar weapon untouched");
  assert.ok(player.sounds.includes("fire.ignite"));
  assert.deepEqual(player.particles, ["minecraft:basic_smoke_particle"]);
  assert.equal(write(player), sets + 12, "6 writes of 2 items for a 30-tick pour");
  assert.equal(mock.errors.length, 0);
  console.log("ok Fuel Can pours gradually into the emptiest hotbar weapon");
}
{ // the target is locked for the whole pour, even when another weapon becomes emptier; one pour per press: holding on after
  // the pour does nothing, a new press fills the next weapon
  const { player } = await scenario();
  player.slots[1] = new Stack("tel_overkill:flamethrower", 1, 600);
  player.slots[3] = new Stack("tel_overkill:chainsaw", 1, 300);
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1, 0);
  player.selectedSlotIndex = 8;
  canUse(player);
  await mock.advance(5);
  player.slots[3] = new Stack("tel_overkill:chainsaw", 1, 1200); // now emptier than the target
  await mock.advance(15);
  assert.equal(player.slots[1].damage, 0, "the weapon chosen at the start is filled");
  assert.equal(player.slots[3].damage, 1200, "the newly emptier one gets nothing from this pour");
  assert.equal(player.slots[8].damage, 600);
  const sets = write(player);
  for (let i = 0; i < 12; i++) { use(player); await mock.advance(5); } // the button is still held
  assert.equal(write(player), sets, "holding on after the pour does nothing");
  assert.equal(player.slots[3].damage, 1200);
  stop(player);
  canUse(player); // a new press
  await mock.advance(40);
  assert.equal(player.slots[3].damage, 600, "the next press pours into it, until the can runs dry");
  assert.equal(player.slots[8], undefined, "the dry can is gone");
  assert.equal(mock.errors.length, 0);
  console.log("ok Fuel Can: target locked, one pour per press");
}
{ // the can runs dry first: removed with a break sound, the weapon keeps what it got, no done signal
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1, 1100); // 100 left
  player.selectedSlotIndex = 8;
  canUse(player);
  await mock.advance(4);
  assert.equal(player.slots[8], undefined, "the empty can is destroyed");
  assert.equal(player.slots[0].damage, 1100);
  assert.deepEqual(player.sounds, ["tel_overkill.fuel.pour.self", "random.break"]);
  assert.deepEqual(player.particles, []);
  const sets = write(player);
  await mock.advance(20);
  stop(player);
  assert.equal(write(player), sets, "nothing after the can is gone");
  assert.equal(mock.errors.length, 0);
}
{ // releasing mid-pour keeps the poured fuel: the weapon keeps it, the can loses it; Q-drop of the can: both keep the last
  // write (nothing leaks); a slot switch writes both like a release
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:chainsaw", 1, 1200);
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1, 0);
  player.selectedSlotIndex = 8;
  canUse(player);
  await mock.advance(7);
  stop(player);
  assert.equal(player.slots[0].damage, 1200 - 210);
  assert.equal(player.slots[8].damage, 210);
  canUse(player);
  await mock.advance(8);
  const dropped = player.slots[8];
  player.slots[8] = undefined;
  await mock.advance(2);
  assert.equal(dropped.damage, 210 + 150, "the dropped can has the last write");
  assert.equal(player.slots[0].damage, 1200 - 360, "and the weapon exactly what the can paid");
  player.slots[8] = dropped; // picked up again
  canUse(player);
  await mock.advance(3);
  player.selectedSlotIndex = 2;
  await mock.advance(1);
  assert.equal(player.slots[0].damage, 1200 - 450);
  assert.equal(player.slots[8].damage, 450);
  assert.equal(mock.errors.length, 0);
}
{ // a full weapon receives nothing: nothing needs fuel -> refused up front with one rate-limited click (Creative too)
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 0);
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1, 0);
  player.selectedSlotIndex = 8;
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["random.click"]);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "no click spam");
  canUse(player); // even if a use started anyway, nothing is poured
  await mock.advance(10);
  assert.equal(player.slots[8].damage, 0);
  assert.equal(player.slots[0].damage, 0);
  player.slots[1] = new Stack("tel_overkill:chainsaw", 1, 5);
  assert.equal(use(player).cancel, false, "a weapon in the hotbar needing fuel lets the use start");
  assert.equal(mock.errors.length, 0);
}
{ // tie -> lowest slot; Creative pours without draining the can
  const { player } = await scenario();
  player.slots[6] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[3] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1, 0);
  player.selectedSlotIndex = 8;
  canUse(player);
  await mock.advance(40);
  assert.equal(player.slots[3].damage, 0);
  assert.equal(player.slots[6].damage, 1200);
  assert.equal(player.slots[8], undefined, "a full can for a full tank");
  const { player: c } = await scenario();
  c.creative = true;
  c.slots[1] = new Stack("tel_overkill:chainsaw", 1, 900);
  c.slots[8] = new Stack("tel_overkill:fuel_can", 1, 1000);
  c.selectedSlotIndex = 8;
  canUse(c);
  await mock.advance(40);
  assert.equal(c.slots[1].damage, 0);
  assert.equal(c.slots[8].damage, 1000, "Creative keeps the can's fuel");
}

// ---- under water ----
{ // a use with the head under water is refused with a fizz (rate-limited), for both weapons; the Fuel Can still works (and pours)
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower");
  player.slots[1] = new Stack("tel_overkill:chainsaw", 1, 0, 1200);
  player.slots[8] = new Stack("tel_overkill:fuel_can", 1);
  player.water = true;
  assert.equal(use(player).cancel, true, "flamethrower refused under water");
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["tel_overkill.weapon.water_fizz.self"], "a fizz, not the click");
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
  player.slots[1] = new Stack("tel_overkill:chainsaw", 1, 5, 1200);
  player.selectedSlotIndex = 8;
  assert.equal(use(player).cancel, false, "the Fuel Can is not a weapon: it works under water");
  canUse(player);
  await mock.advance(10);
  assert.equal(player.slots[1].damage, 0, "and pours under water");
  assert.equal(mock.errors.length, 0);
}
{ // the head goes under water mid-use: at the next check (<= 5 ticks) the tank is written, one fizz, the session closes
  // WITHOUT the effect's onEnd (no stop sound) and the use itself ends by a hotbar blink (another slot, then back)
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower");
  player.slots[1] = new Stack("minecraft:dirt", 64);
  start(player);
  await mock.advance(12);
  player.sounds.length = 0; // the start sound
  player.water = true;
  const blinks = [];
  for (let n = 0; n < 5 && !blinks.length; n++) {
    await mock.advance(1);
    if (player.selectedSlotIndex !== 0) blinks.push(player.selectedSlotIndex);
  }
  assert.deepEqual(blinks, [2], "the use ends by selecting the first empty hotbar slot");
  const used = player.slots[0].damage;
  assert.ok(used >= 12 && used <= 17, `drained up to the end (${used})`);
  assert.equal(player.slots[0].damage, used, "written at the end");
  assert.deepEqual(ends, [], "no onEnd: the stop sound must not play under water");
  assert.deepEqual(player.sounds, ["tel_overkill.weapon.water_fizz.self"], "the fizz is the only sound");
  // the engine answers the slot switch with itemStopUse: nothing is left to end or write
  const sets = player.stats.sets;
  stop(player);
  assert.deepEqual(ends, [], "the engine's stop after the blink does not end the session again");
  await mock.advance(2);
  assert.equal(player.selectedSlotIndex, 0, "the weapon's slot is selected again after the blink");
  // the button is still held: the engine's repeated use attempts are refused, the first one silently (the fizz just played)
  assert.equal(use(player).cancel, true, "a held button under water is refused");
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "no second fizz right after the first");
  const pulseCount = pulses.length;
  for (let n = 0; n < 30; n++) { use(player); await mock.advance(1); }
  const fizzes = player.sounds.filter((x) => x === "tel_overkill.weapon.water_fizz.self").length;
  assert.ok(fizzes >= 3 && fizzes <= 4, `held refusals fizz at most every 10 ticks (${fizzes})`);
  assert.equal(player.slots[0].damage, used, "no drain after the end");
  assert.equal(pulses.length, pulseCount, "no effect pulses after the end");
  assert.equal(player.stats.sets, sets, "nothing written after the end");
  assert.deepEqual(ends, []);
  player.water = false;
  start(player);
  await mock.advance(10);
  stop(player);
  assert.ok(player.slots[0].damage > used, "a new press drains again");
  assert.ok(pulses.length > pulseCount, "and pulses again");
  assert.deepEqual(ends, ["p1"], "a normal release ends with onEnd (the stop sound)");
  assert.equal(mock.errors.length, 0);
}
{ // the blink back is skipped when the player picked another slot meanwhile; a full hotbar blinks to the neighbour
  const { player } = await scenario();
  for (let i = 1; i < 9; i++) player.slots[i] = new Stack("minecraft:dirt", 64);
  player.slots[0] = new Stack("tel_overkill:flamethrower");
  start(player);
  await mock.advance(3);
  player.water = true;
  await mock.advance(3); // the check at held 5 runs on the 6th tick
  assert.equal(player.selectedSlotIndex, 1, "no empty slot, no other weapon: the neighbour");
  player.selectedSlotIndex = 6; // the player scrolls during the blink
  await mock.advance(5);
  assert.equal(player.selectedSlotIndex, 6, "the player's own choice stands");
  assert.deepEqual(ends, []);
  assert.equal(mock.errors.length, 0);
}
{ // a reload ends under water too: what was poured stays (both bars written), it goes no further, no onEnd
  const { player } = await scenario();
  player.slots[0] = new Stack("tel_overkill:flamethrower", 1, 1200);
  player.slots[7] = new Stack("tel_overkill:fuel_can", 1, 0);
  start(player);
  await mock.advance(8);
  player.water = true;
  await mock.advance(5);
  const poured = 1200 - player.slots[0].damage;
  assert.ok(poured >= 240 && poured <= 360, `poured until the check (${poured})`);
  assert.equal(player.slots[7].damage, poured, "the can paid exactly that");
  await mock.advance(60);
  assert.equal(player.slots[0].damage, 1200 - poured, "the reload goes no further under water");
  assert.ok(player.sounds.includes("tel_overkill.weapon.water_fizz.self"));
  assert.deepEqual(ends, [], "no onEnd");
  assert.equal(player.selectedSlotIndex, 0, "blinked and back");
}

assert.equal(cooldownCalls, 0, "no cooldown sweeps anywhere");
console.log("ok fuel glue");
