// Pure fuel rules: drain, Creative, write cadence, pouring (Fuel Can and reload), refusing an empty use, Fuel Can target,
// reload source can.
import assert from "node:assert/strict";
import {
  openSession, openPour, nextCan, refuseReason, tick, needsFinalWrite, pickRefuelTarget, pickSourceCan,
  WRITE_EVERY, POUR_PER_TICK, POUR_WRITE_EVERY, isWaterBlock, submerge, waterCheckDue, WATER_CHECK_EVERY,
  blinkSlot, BLINK_TICKS,
} from "../overkill_weapons_bp/scripts/fuel_rules.js";

const run = (session, ticks) => {
  const log = [];
  for (let n = 1; n <= ticks; n++) for (const action of tick(session)) log.push([n, action]);
  return log;
};
const tank = (damage, over = {}) => ({ damage, max: 600, creative: false, hasCan: false, ...over });

{ // drain is 1 per tick and the tank is written every 20 ticks, not every tick
  const s = openSession(tank(0));
  assert.equal(s.mode, "fire");
  const log = run(s, 50);
  assert.equal(s.damage, 50);
  assert.deepEqual(log, [[20, "write"], [40, "write"]]);
  assert.ok(needsFinalWrite(s), "10 ticks of use are still unwritten");
  console.log("ok drain: 1 per tick, write every", WRITE_EVERY, "ticks, remainder written at the end");
}
{ // right after a periodic write nothing is pending
  const s = openSession(tank(0));
  run(s, 40);
  assert.ok(!needsFinalWrite(s));
}
{ // running dry mid-hold: damage == max, written at once, one sputter, then idle
  const s = openSession(tank(595));
  const log = run(s, 20);
  assert.equal(s.damage, 600);
  assert.deepEqual(log, [[5, "sputter"], [5, "write"]]);
  assert.equal(s.mode, "idle");
  assert.ok(!needsFinalWrite(s));
  console.log("ok empty mid-hold: sputter + write at 600, nothing more");
}
{ // Creative never drains, never writes
  const s = openSession(tank(0, { creative: true }));
  assert.deepEqual(run(s, 100), []);
  assert.equal(s.damage, 0);
  assert.ok(!needsFinalWrite(s));
  const empty = openSession(tank(600, { creative: true }));
  assert.equal(empty.mode, "fire", "Creative works on an empty tank");
  assert.deepEqual(run(empty, 100), []);
  assert.equal(empty.damage, 600);
  console.log("ok Creative: no drain, works empty");
}
{ // a use of an empty tank is refused only without a can and outside Creative
  assert.equal(refuseReason(tank(600)), "empty");
  assert.equal(refuseReason(tank(600, { hasCan: true })), undefined);
  assert.equal(refuseReason(tank(600, { creative: true })), undefined);
  assert.equal(refuseReason(tank(599)), undefined);
  assert.equal(openSession(tank(600)).mode, "dry");
  assert.equal(openSession(tank(600, { hasCan: true })).mode, "reload");
}
// ---- pouring ----
const can = (damage, max = 1200) => ({ damage, max });
{ // the constants: a full tank of 1200 pours in 40 ticks (2 s); both bars are written every 5 ticks
  assert.equal(POUR_PER_TICK, 30);
  assert.equal(1200 / POUR_PER_TICK, 40);
  assert.equal(POUR_WRITE_EVERY, 5);
}
{ // a full can into an empty weapon: the tank rises and the can falls 30 per tick, written every 5 ticks, full at 40, the can
  // ends empty on the same tick (write, canEmpty, full), then idle: holding on does nothing
  const s = openPour({ damage: 1200, max: 1200, creative: false, can: can(0) });
  assert.equal(s.mode, "pour");
  const log = [];
  const bars = [];
  for (let n = 1; n <= 40; n++) for (const a of tick(s)) { log.push([n, a]); if (a === "write") bars.push([s.damage, s.can.damage]); }
  assert.deepEqual(log.filter(([, a]) => a === "write").map(([n]) => n), [5, 10, 15, 20, 25, 30, 35, 40], "a write every 5 ticks");
  assert.deepEqual(bars.slice(0, 3), [[1050, 150], [900, 300], [750, 450]], "the weapon's bar rises, the can's falls");
  assert.ok(bars.every(([w, c]) => w + c === 1200), "every write shows the same transfer on both bars");
  assert.deepEqual(log.slice(-3), [[40, "write"], [40, "canEmpty"], [40, "full"]]);
  assert.equal(s.damage, 0);
  assert.equal(s.mode, "idle");
  assert.ok(!needsFinalWrite(s));
  assert.deepEqual(run(s, 100), [], "after the pour nothing happens until a new press");
  assert.equal(s.can.damage, 1200);
  console.log("ok pour: 30 per tick, both bars every 5 ticks, full tank in 2 s");
}
{ // a partial fill takes proportionally less: a tank missing 300 is full after 10 ticks; the can keeps the rest
  const s = openPour({ damage: 300, max: 1200, creative: false, can: can(0) });
  const log = run(s, 30);
  assert.deepEqual(log, [[5, "write"], [10, "write"], [10, "full"]]);
  assert.equal(s.damage, 0);
  assert.equal(s.can.damage, 300, "the can lost exactly what the weapon got");
  // a tank missing 290 gets a short last tick (20), not a full 30
  const odd = openPour({ damage: 290, max: 1200, creative: false, can: can(0) });
  run(odd, 10);
  assert.equal(odd.damage, 0);
  assert.equal(odd.can.damage, 290);
  console.log("ok pour: partial fill, never more than the tank misses");
}
{ // releasing mid-pour: the unwritten part is pending (the glue writes both bars once at the end)
  const s = openPour({ damage: 1200, max: 1200, creative: false, can: can(0) });
  assert.deepEqual(run(s, 7), [[5, "write"]]);
  assert.ok(needsFinalWrite(s), "two ticks of pour are still unwritten");
  assert.equal(s.damage, 1200 - 7 * 30);
  assert.equal(s.can.damage, 7 * 30, "the can lost what the weapon keeps");
}
{ // the can runs dry before the tank is full: write + canEmpty, the pour ends (idle) and the tank keeps what it got
  const s = openPour({ damage: 1200, max: 1200, creative: false, can: can(1100) });
  const log = run(s, 20);
  assert.deepEqual(log, [[4, "write"], [4, "canEmpty"]], "100 points: 3 ticks of 30, then 10");
  assert.equal(s.damage, 1100);
  assert.equal(s.can.damage, 1200);
  assert.equal(s.mode, "idle");
}
{ // a full weapon receives nothing (the glue never opens a pour for one; the step itself moves nothing)
  const s = openPour({ damage: 0, max: 1200, creative: false, can: can(0) });
  assert.deepEqual(run(s, 1), [[1, "write"], [1, "full"]]);
  assert.equal(s.can.damage, 0, "the can is not touched");
}
{ // Creative pours without draining the can
  const s = openPour({ damage: 600, max: 1200, creative: true, can: can(1100) });
  const log = run(s, 30);
  assert.deepEqual(log.at(-1), [20, "full"]);
  assert.equal(s.damage, 0);
  assert.equal(s.can.damage, 1100);
  assert.ok(!log.some(([, a]) => a === "canEmpty"));
}
{ // reload: pours into the held empty weapon from the given can; when it runs dry the next can goes on; no can left: idle
  const s = openSession(tank(1200, { max: 1200, hasCan: true }));
  assert.equal(s.mode, "reload");
  nextCan(s, can(1140)); // 60 left
  const log = run(s, 2);
  assert.deepEqual(log, [[2, "write"], [2, "canEmpty"]]);
  assert.equal(s.damage, 1140);
  nextCan(s, can(600)); // the next emptiest can
  assert.equal(s.mode, "reload");
  const more = run(s, 20);
  assert.deepEqual(more, [[5, "write"], [10, "write"], [15, "write"], [20, "write"], [20, "canEmpty"]]);
  assert.equal(s.damage, 540);
  nextCan(s, undefined); // no can left: the reload ends where it is, the tank keeps the fuel
  assert.equal(s.mode, "idle");
  assert.deepEqual(run(s, 50), [], "a finished reload neither fires nor drains");
  assert.equal(s.damage, 540);
  // a reload that fills the tank ends idle like a pour; a glue that never hands over a next can ends the reload too
  const fills = openSession(tank(1200, { max: 1200, hasCan: true }));
  nextCan(fills, can(0));
  assert.deepEqual(run(fills, 40).at(-1), [40, "full"]);
  assert.equal(fills.mode, "idle");
  const stuck = openSession(tank(1200, { max: 1200, hasCan: true }));
  nextCan(stuck, can(1170));
  run(stuck, 1);
  assert.deepEqual(run(stuck, 3), [], "no next can handed over: nothing more");
  assert.equal(stuck.mode, "idle");
  console.log("ok reload: pours from the given can, goes on with the next, ends without one");
}
{ // reload source: the emptiest can with fuel left; tie -> lowest slot; empty cans skipped
  const c = (slot, damage, max = 1200) => ({ slot, damage, max });
  assert.equal(pickSourceCan([]), undefined);
  assert.equal(pickSourceCan([c(4, 0), c(9, 900), c(20, 300)]).slot, 9, "the emptiest can first");
  assert.equal(pickSourceCan([c(20, 600), c(3, 600)]).slot, 3, "tie -> lowest slot");
  assert.equal(pickSourceCan([c(3, 600), c(20, 600)]).slot, 3, "tie in either order");
  assert.equal(pickSourceCan([c(1, 1200), c(2, 0)]).slot, 2, "a can without fuel is skipped");
  assert.equal(pickSourceCan([c(1, 1200)]), undefined);
  console.log("ok reload source can");
}
{ // a dry hold does nothing
  const s = openSession(tank(600));
  assert.deepEqual(run(s, 100), []);
}
{ // Fuel Can target: lowest fuel fraction that is not full; tie -> lowest slot; none -> -1
  const w = (slot, damage, max = 600) => ({ slot, damage, max });
  assert.equal(pickRefuelTarget([]), -1);
  assert.equal(pickRefuelTarget([w(2, 0), w(5, 0, 1200)]), -1, "all full");
  assert.equal(pickRefuelTarget([w(2, 100), w(5, 300)]), 5);
  assert.equal(pickRefuelTarget([w(1, 0), w(4, 600)]), 4, "empty weapon beats a full one");
  assert.equal(pickRefuelTarget([w(3, 300), w(6, 1200, 1200)]), 6, "fraction, not raw damage: 0% beats 50%");
  assert.equal(pickRefuelTarget([w(3, 600), w(6, 600)]), 3, "tie -> lowest slot");
  assert.equal(pickRefuelTarget([w(8, 300), w(2, 600, 1200)]), 2, "50% (slot 8) vs 50% (slot 2): lowest slot");
  assert.equal(pickRefuelTarget([w(2, 600, 1200), w(8, 300)]), 2, "same fraction in either order: lowest slot");
  assert.equal(pickRefuelTarget([w(7, 590), w(1, 1000, 1200)]), 7, "1.7% full beats 16.7% full");
  console.log("ok Fuel Can target");
}
{ // under water: the head block test, the refusal reason, the use ends
  assert.equal(isWaterBlock("minecraft:water", false), true);
  assert.equal(isWaterBlock("minecraft:flowing_water", false), true);
  assert.equal(isWaterBlock("minecraft:oak_slab", true), true, "waterlogged");
  assert.equal(isWaterBlock("minecraft:air", false), false);
  assert.equal(isWaterBlock("minecraft:lava", false), false);
  assert.equal(isWaterBlock("minecraft:air", undefined), false);
  assert.equal(refuseReason(tank(0, { submerged: true })), "water");
  assert.equal(refuseReason(tank(0, { submerged: true, creative: true })), "water", "Creative too");
  assert.equal(refuseReason(tank(600, { submerged: true })), "water", "water wins over the empty click");
  assert.equal(refuseReason(tank(600)), "empty");
  assert.equal(refuseReason(tank(0)), undefined);
  assert.equal(refuseReason(tank(0, { submerged: true })), "water");
  assert.equal(WATER_CHECK_EVERY, 5);
  assert.deepEqual([0, 1, 4, 5, 10].map(waterCheckDue), [true, false, false, true, true]);
  // a running session ends: unwritten drain is written, one fizz, then the use ends (glue: no onEnd, slot blink)
  const s = openSession(tank(0));
  run(s, 7);
  assert.deepEqual(submerge(s), ["fizz", "write", "endUse"]);
  assert.equal(s.mode, "idle");
  assert.equal(s.damage, 7);
  assert.ok(!needsFinalWrite(s), "the stall wrote the tank");
  assert.deepEqual(run(s, 100), [], "no drain, no write after the stall");
  assert.equal(s.damage, 7);
  assert.deepEqual(submerge(s), [], "a stalled session stalls once");
  const fresh = openSession(tank(0)); // nothing unwritten: the fizz and the end
  assert.deepEqual(submerge(fresh), ["fizz", "endUse"]);
  const reload = openSession(tank(600, { hasCan: true })); // a reload stalls too: the poured part not yet written is written
  nextCan(reload, can(0));
  run(reload, 7);
  assert.deepEqual(submerge(reload), ["fizz", "write", "endUse"]);
  assert.deepEqual(run(reload, 100), [], "the reload goes no further after the stall");
  assert.equal(reload.damage, 600 - 7 * 30);
  assert.deepEqual(submerge(openPour({ damage: 600, max: 600, creative: false, can: can(0) })), [], "a Fuel Can pour works under water");
  assert.deepEqual(submerge(openSession(tank(600))), [], "a dry session has nothing to stall");
  console.log("ok under water: refuse and end the use");
}
{ // the slot blink that ends a use: an empty slot first, then another fuel weapon, else the neighbour; never the weapon's own slot
  assert.equal(BLINK_TICKS, 1);
  const F = "tel_overkill:flamethrower", C = "tel_overkill:chainsaw", B = "minecraft:dirt";
  assert.equal(blinkSlot([F, B, undefined, B, B, B, B, B, B], 0), 2, "the first empty slot");
  assert.equal(blinkSlot([undefined, B, B, F, B, B, B, B, B], 3), 0, "an empty slot before the weapon's slot");
  assert.equal(blinkSlot([F, B, B, B, B, B, C, B, B], 0), 6, "no empty slot: another fuel weapon");
  assert.equal(blinkSlot([B, B, B, B, B, B, B, B, C], 8), 0, "neither: the neighbour, wrapping");
  assert.equal(blinkSlot([B, B, B, C, B, B, B, B, B], 3), 4, "neither: the neighbour");
  assert.equal(blinkSlot(new Array(9).fill(C), 4), 0, "a hotbar of chainsaws: another one");
  console.log("ok slot blink target");
}
