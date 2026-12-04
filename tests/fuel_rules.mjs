// Pure fuel rules: drain, Creative, write cadence, reload timer (never writes the bar), refusing an empty use, Fuel Can target.
import assert from "node:assert/strict";
import { openSession, refuseUse, tick, needsFinalWrite, pickRefuelTarget, refuelStillValid, RELOAD_TICKS, WRITE_EVERY } from "../overkill_weapons_bp/scripts/fuel_rules.js";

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
  assert.equal(refuseUse(tank(600)), true);
  assert.equal(refuseUse(tank(600, { hasCan: true })), false);
  assert.equal(refuseUse(tank(600, { creative: true })), false);
  assert.equal(refuseUse(tank(599)), false);
  assert.equal(openSession(tank(600)).mode, "dry");
  assert.equal(openSession(tank(600, { hasCan: true })).mode, "reload");
}
{ // reload: the bar is never written (no fill, no leak); "reloaded" at exactly 40; then idle (no firing until re-press)
  const s = openSession(tank(600, { hasCan: true }));
  const log = run(s, RELOAD_TICKS - 1);
  assert.deepEqual(log, [], "no action at all before the end: no bar writes");
  assert.equal(s.damage, 600, "the tank stays empty during the reload");
  assert.ok(!needsFinalWrite(s), "a cancelled reload has nothing to write back");
  assert.deepEqual(run(s, 1), [[1, "reloaded"]]);
  assert.equal(s.damage, 0);
  assert.equal(s.mode, "idle");
  assert.ok(!needsFinalWrite(s));
  assert.deepEqual(run(s, 100), []);
  assert.equal(s.damage, 0, "the hold after a reload does not drain");
  console.log("ok reload: no writes until full at 40");
}
{ // reload in Creative still runs (the glue consumes no can there)
  const s = openSession(tank(600, { creative: true, hasCan: true }));
  assert.equal(s.mode, "reload");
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
  assert.equal(refuelStillValid({ type: "okw:chainsaw" }, { typeId: "okw:chainsaw", damage: 1 }), true);
  assert.equal(refuelStillValid({ type: "okw:chainsaw" }, { typeId: "okw:chainsaw", damage: 0 }), false, "now full");
  assert.equal(refuelStillValid({ type: "okw:chainsaw" }, { typeId: "okw:flamethrower", damage: 9 }), false, "swapped type");
  assert.equal(refuelStillValid({ type: "okw:chainsaw" }, undefined), false, "gone");
  console.log("ok Fuel Can target");
}
