// Counting-mock budget for the Flamethrower: native calls per pulse stay fixed however many mobs and blocks there are.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock } from "./support/flame_scenario.mjs";

const { world, player } = await scenario();
for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) world.set(x, y, 3, "minecraft:stone");
// a wall of fire in front of the stone: every ray pays its one extra behind-fire ray, every roll succeeds (random 0) and
// every face cell read finds the fire there, so nothing is placed and every ray pays its cell read: the worst case
for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) world.set(x, y, 2, "minecraft:fire");
// a 200-mob farm packed into the flame; the query caps what comes back
for (let i = 0; i < 200; i++) world.mob(`m${i}`, (i % 5) * 0.05 - 0.1, 64, 1.5 + (i % 7) * 0.1);
const total = () => Object.values(world.counts).reduce((a, b) => a + b, 0);

startUse(player);
const perTick = [];
const byName = [];
const mobQueries = () => world.log.queries.filter((q) => q.excludeFamilies).length;
for (let t = 0; t < 40; t++) {
  const before = { ...world.counts };
  const sum = total();
  const mobBefore = mobQueries();
  await mock.advance(1);
  const delta = {};
  for (const k of Object.keys(world.counts)) if (world.counts[k] !== (before[k] ?? 0)) delta[k] = world.counts[k] - (before[k] ?? 0);
  // the per-tick projectile check (no projectiles here: its one query) is budgeted below; count the pulse alone
  assert.equal(delta.getEntities - (mobQueries() - mobBefore), 1, "one projectile query every tick of fire");
  delta.getEntities -= 1;
  if (!delta.getEntities) delete delta.getEntities;
  perTick.push(total() - sum - 1);
  byName.push(delta);
}
stopUse(player);

const pulseTicks = byName.map((d, i) => [i, d]).filter(([, d]) => Object.keys(d).length);
const real = pulseTicks.filter(([, d]) => Object.keys(d).some((k) => k !== "getBlock"));
assert.equal(real.length, 8, "a pulse every 5 ticks, nothing in between (but the head-block water check and the projectile query)");
let maxDamage = 0;
let maxPlain = 0;
pulseTicks.forEach(([, d], n) => {
  const sum = Object.values(d).reduce((a, b) => a + b, 0);
  if (d.getEntities) {
    assert.equal(d.getEntities, 1, "one entity query");
    assert.ok((d.getBlockFromRay ?? 0) <= 8 + 3 + 3 + 1, "<= 8 line-of-sight rays + 3 block rays + 3 behind-fire rays + 1 jet ray");
    assert.ok((d.applyDamage ?? 0) <= 8 && (d.setOnFire ?? 0) <= 8, "<= 8 targets");
    assert.ok((d.matches ?? 0) <= 8, "<= 8 creeper-family checks, one per hurt mob");
    maxDamage = Math.max(maxDamage, sum);
  } else {
    assert.ok((d.getBlockFromRay ?? 0) <= 3 + 3 + 1, "<= 3 block rays + 3 behind-fire rays + 1 jet ray");
    maxPlain = Math.max(maxPlain, sum);
  }
  assert.ok((d.setType ?? 0) <= 1, "<= 1 placement");
  assert.ok((d.getBlock ?? 0) <= 4, "head-block water check + <= 3 face-cell reads (one per ray whose roll succeeds)");
  assert.equal(d.hasTag ?? 0, 0, "ignition reads no block tags (pure id checks)");
  assert.ok((d.spawnParticle ?? 0) <= 1 && (d.playSound ?? 0) <= 1, "one jet emitter and <= 1 sound per pulse");
});
assert.ok(world.log.queries.filter((q) => q.excludeFamilies).every((q) => q.closest === 8 && q.maxDistance <= 3.4), "the mob query is capped by closest and radius");
// entity-side calls on the player and mobs (head location etc.) are not counted by name here: bound them by mobs seen
const hurt = world.mobs.filter((m) => m.damage.length).length;
assert.ok(hurt <= 8, `only the capped 8 are ever hurt (${hurt})`);
// 45 before the creeper-family check, + <= 8 entity.matches (one per hurt mob, 2026-12-05)
assert.ok(maxDamage <= 53, `a damage pulse makes ${maxDamage} counted native calls`);
assert.ok(maxPlain <= 12, `a plain pulse makes ${maxPlain} counted native calls`);
console.log(`ok budget: damage pulse <= ${maxDamage} native calls, plain pulse <= ${maxPlain}, 8 of 200 mobs hurt`);

{ // the projectile check: a skeleton farm's worth of arrows stuck in the jet, snowballs and other add-ons' projectiles in it
  const { world, player } = await scenario({ settings: { "okw:flamethrower_fire": false } });
  for (let i = 0; i < 200; i++) world.mob(`a${i}`, (i % 5) * 0.05 - 0.1, 65.6, 1 + (i % 25) * 0.1, "minecraft:arrow");
  for (let i = 0; i < 200; i++) world.mob(`x${i}`, (i % 5) * 0.05 - 0.1, 65.5, 1 + (i % 25) * 0.1, "my:bolt", { families: ["projectile"] });
  for (let i = 0; i < 200; i++) world.mob(`s${i}`, (i % 5) * 0.05 - 0.1, 65.7, 1 + (i % 25) * 0.1, "minecraft:snowball");
  startUse(player);
  let worst = 0;
  for (let t = 0; t < 40; t++) {
    const before = { ...world.counts };
    await mock.advance(1);
    const d = {};
    for (const k of Object.keys(world.counts)) d[k] = world.counts[k] - (before[k] ?? 0);
    assert.ok((d.remove ?? 0) <= 8 && (d.matches ?? 0) <= 8, "<= 8 projectiles handled a tick (closest 8)");
    // <= 8 sight rays on top of a pulse's <= 1 jet ray (no fire, no melting here)
    assert.ok((d.getBlockFromRay ?? 0) <= 8 + 1, `rays ${d.getBlockFromRay}`);
    assert.ok((d.spawnParticle ?? 0) <= 8 + 1, "<= 8 puffs + the jet");
    assert.ok((d.playSound ?? 0) <= 2, "<= 1 fizz + <= 1 roar segment");
    const sum = Object.values(d).reduce((a, b) => a + b, 0);
    worst = Math.max(worst, sum);
  }
  stopUse(player);
  assert.ok(worst <= 70, `a tick makes ${worst} counted native calls`);
  console.log(`ok budget: projectile check <= 8 projectiles a tick of 600, worst tick ${worst} native calls`);
}
