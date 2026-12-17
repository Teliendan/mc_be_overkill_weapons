// Charging Station rules (station_rules.js): state packing, use, the charging step, durability conversion.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../overkill_weapons_bp/scripts/station_rules.js";

for (let shots = 0; shots <= 20; shots++) {
  const s = R.statesFor(shots);
  assert.ok(s.bar <= 5 && s.rest <= 3, "every state value fits its declared range");
  assert.equal(R.shotsOf(s), shots, `round trip ${shots}`);
  assert.equal(s.bar, Math.floor(shots / 4), "lit segments = floor(shots / 4)");
}
assert.deepEqual(R.statesFor(undefined), { gun: false, bar: 0, rest: 0 });
assert.equal(R.shotsOf({ gun: false, bar: 3, rest: 1 }), undefined, "no gun: empty, whatever else is set");
console.log("ok state packing");

assert.equal(R.interactAction(undefined, "tel_overkill:railgun"), "insert");
assert.equal(R.interactAction(undefined, "minecraft:stick"), "none");
assert.equal(R.interactAction(undefined, undefined), "none");
assert.equal(R.interactAction(0, undefined), "remove", "an empty gun is still a gun");
assert.equal(R.interactAction(20, "tel_overkill:railgun"), "remove", "holding another railgun takes the stored one out");
console.log("ok use");

assert.equal(R.chargeStep(undefined), undefined);
assert.equal(R.chargeStep(20), undefined, "full: nothing to do");
assert.deepEqual(R.chargeStep(0), { shots: 1, full: false });
assert.deepEqual(R.chargeStep(19), { shots: 20, full: true });
let shots = 0, ticks = 0;
while (R.chargeStep(shots)) { shots = R.chargeStep(shots).shots; ticks++; }
assert.equal(ticks * R.TICKS_PER_SHOT / 20, 240, "empty to full in 4 minutes");
{ // the block's real tick rate is the one the rules and the wiki use
  const block = JSON.parse(readFileSync(new URL("../overkill_weapons_bp/blocks/charging_station.json", import.meta.url), "utf8"));
  const tick = JSON.stringify(block).match(/"minecraft:tick":\{"interval_range":(\[[^\]]*\])/);
  assert.ok(tick, "the block has a minecraft:tick interval_range");
  assert.deepEqual(JSON.parse(tick[1]), [R.TICKS_PER_SHOT, R.TICKS_PER_SHOT], "block tick = TICKS_PER_SHOT");
}
console.log("ok charging step");

assert.equal(R.damageFor(20), 0);
assert.equal(R.damageFor(0), 20);
assert.equal(R.shotsFor(7), 13);
assert.equal(R.nameKey("minecraft:overworld", { x: -3, y: 64, z: 12 }), "tel_overkill:station_name:minecraft:overworld:-3,64,12");
console.log("ok conversions");
