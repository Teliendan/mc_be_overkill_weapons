// Counting-mock budget for the Chainsaw: native calls per pulse stay fixed however many mobs there are.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock } from "./support/flame_scenario.mjs";

const { world, player } = await scenario({ weapon: "tel_overkill:chainsaw" });
const AXE = "minecraft:is_axe_item_destructible";
for (let i = 0; i < 200; i++) world.mob(`m${i}`, (i % 5) * 0.05 - 0.1, 64, 1.2 + (i % 7) * 0.1);
world.set(0, 65, 2, "minecraft:oak_log", { tags: [AXE, "wood", "log"] });
const total = () => Object.values(world.counts).reduce((a, b) => a + b, 0);

startUse(player);
const byName = [];
for (let t = 0; t < 40; t++) {
  const before = { ...world.counts };
  await mock.advance(1);
  const delta = {};
  for (const k of Object.keys(world.counts)) if (world.counts[k] !== (before[k] ?? 0)) delta[k] = world.counts[k] - (before[k] ?? 0);
  byName.push(delta);
}
stopUse(player);

// ticks with only the session loop's head-block check (getBlock every 5 ticks) are not pulses
const pulses = byName.filter((d) => Object.keys(d).some((k) => k !== "getBlock"));
assert.ok(byName.every((d) => (d.getBlock ?? 0) <= 1), "the water check is one block read per 5 ticks");
assert.equal(pulses.length, 20, "a pulse every 2 ticks, nothing in between");
let maxMob = 0;
let maxPlain = 0;
for (const d of pulses) {
  const sum = Object.values(d).reduce((a, b) => a + b, 0);
  assert.ok((d.runCommand ?? 0) <= 1, "<= 1 cut per pulse");
  assert.ok((d.spawnParticle ?? 0) <= 1 && (d.playSound ?? 0) <= 2, "<= 1 particle, <= 2 sounds per pulse");
  if (d.getEntities) {
    assert.equal(d.getEntities, 1, "one entity query");
    assert.ok((d.applyDamage ?? 0) <= 4, "<= 4 targets");
    assert.ok((d.getBlockFromRay ?? 0) <= 8 + 2 + 1, "<= 8 cone line-of-sight rays + 2 view rays + 1 for the aimed mob");
    assert.ok((d.getEntitiesFromRay ?? 0) <= 1, "<= 1 entity ray along the view");
    maxMob = Math.max(maxMob, sum);
  } else {
    assert.ok((d.getBlockFromRay ?? 0) <= 2, "<= 2 view rays (passable-inclusive, then solid-only)");
    assert.equal(d.getEntitiesFromRay ?? 0, 0, "no entity ray outside mob pulses");
    maxPlain = Math.max(maxPlain, sum);
  }
}
assert.equal(pulses.filter((d) => d.getEntities).length, 4, "mobs every 10 ticks");
assert.ok(world.log.queries.every((q) => q.closest === 8 && q.maxDistance <= 6), "the query is capped by closest and radius (touch Creative reach 7: 5.95)");
const hurt = world.mobs.filter((m) => m.damage.length).length;
assert.ok(hurt >= 1 && hurt <= 4, `only the capped 4 are ever hurt (${hurt})`);
assert.equal(world.log.commands.length, 1, "one block in the sights, one cut");
assert.ok(maxMob <= 20, `a mob pulse makes ${maxMob} counted native calls`);
assert.ok(maxPlain <= 8, `a plain pulse makes ${maxPlain} counted native calls`);
console.log(`ok budget: mob pulse <= ${maxMob} native calls, plain pulse <= ${maxPlain}, ${hurt} of 200 mobs hurt`);
