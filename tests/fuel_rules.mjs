// Pure fuel rules: drain, Creative, write cadence, reload timer and cancel, refusing an empty use.
import assert from "node:assert/strict";
import { openSession, refuseUse, tick, needsFinalWrite, RELOAD_TICKS, WRITE_EVERY } from "../overkill_weapons_bp/scripts/fuel_rules.js";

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
{ // reload: nothing before 40 ticks, "reloaded" at exactly 40, damage 0, then idle (no firing until re-press)
  const s = openSession(tank(600, { hasCan: true }));
  assert.deepEqual(run(s, RELOAD_TICKS - 1), []);
  assert.equal(s.damage, 600);
  assert.ok(!needsFinalWrite(s), "a cancelled reload writes nothing");
  assert.deepEqual(run(s, 1), [[1, "reloaded"]]);
  assert.equal(s.damage, 0);
  assert.equal(s.mode, "idle");
  assert.deepEqual(run(s, 100), []);
  assert.equal(s.damage, 0, "the hold after a reload does not drain");
  console.log("ok reload: 40 ticks, then a full tank, cancel leaves it untouched");
}
{ // reload in Creative still runs (the glue consumes no can there)
  const s = openSession(tank(600, { creative: true, hasCan: true }));
  assert.equal(s.mode, "reload");
}
{ // a dry hold does nothing
  const s = openSession(tank(600));
  assert.deepEqual(run(s, 100), []);
}
