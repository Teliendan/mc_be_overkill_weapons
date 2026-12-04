// Counting-mock budget for the Flamethrower: native calls per pulse stay fixed however many mobs and blocks there are.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock } from "./support/flame_scenario.mjs";

const { world, player } = await scenario();
for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) world.set(x, y, 3, "minecraft:oak_planks");
// a 200-mob farm packed into the flame; the query caps what comes back
for (let i = 0; i < 200; i++) world.mob(`m${i}`, (i % 5) * 0.05 - 0.1, 64, 1.5 + (i % 7) * 0.1);
const total = () => Object.values(world.counts).reduce((a, b) => a + b, 0);

startUse(player);
const perTick = [];
const byName = [];
for (let t = 0; t < 40; t++) {
  const before = { ...world.counts };
  const sum = total();
  await mock.advance(1);
  const delta = {};
  for (const k of Object.keys(world.counts)) if (world.counts[k] !== (before[k] ?? 0)) delta[k] = world.counts[k] - (before[k] ?? 0);
  perTick.push(total() - sum);
  byName.push(delta);
}
stopUse(player);

const pulseTicks = byName.map((d, i) => [i, d]).filter(([, d]) => Object.keys(d).length);
assert.equal(pulseTicks.length, 8, "a pulse every 5 ticks, nothing in between");
let maxDamage = 0;
let maxPlain = 0;
pulseTicks.forEach(([, d], n) => {
  const sum = Object.values(d).reduce((a, b) => a + b, 0);
  if (d.getEntities) {
    assert.equal(d.getEntities, 1, "one entity query");
    assert.ok((d.getBlockFromRay ?? 0) <= 8 + 3, "<= 8 line-of-sight rays + 3 block rays");
    assert.ok((d.applyDamage ?? 0) <= 8 && (d.setOnFire ?? 0) <= 8, "<= 8 targets");
    maxDamage = Math.max(maxDamage, sum);
  } else {
    assert.ok((d.getBlockFromRay ?? 0) <= 3);
    maxPlain = Math.max(maxPlain, sum);
  }
  assert.ok((d.setType ?? 0) <= 1, "<= 1 placement");
  assert.ok((d.getBlock ?? 0) <= 3, "origin + <= 2 cell reads");
  assert.ok((d.spawnParticle ?? 0) <= 3 && (d.playSound ?? 0) <= 1);
});
assert.ok(world.log.queries.every((q) => q.closest === 8 && q.maxDistance <= 2), "the query is capped by closest and radius");
// entity-side calls on the player and mobs (head location etc.) are not counted by name here: bound them by mobs seen
const hurt = world.mobs.filter((m) => m.damage.length).length;
assert.ok(hurt <= 8, `only the capped 8 are ever hurt (${hurt})`);
assert.ok(maxDamage <= 45, `a damage pulse makes ${maxDamage} counted native calls`);
assert.ok(maxPlain <= 12, `a plain pulse makes ${maxPlain} counted native calls`);
console.log(`ok budget: damage pulse <= ${maxDamage} native calls, plain pulse <= ${maxPlain}, 8 of 200 mobs hurt`);
