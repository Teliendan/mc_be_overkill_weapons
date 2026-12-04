// Flamethrower combat through the real registration path (fuel_weapons.js effect hook): mobs, line of sight, cadence,
// pvp rule, water, cadence of users.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";

const noFire = { "okw:flamethrower_fire": false }; // keep these tests about creatures only

{ // a zombie in front: hurt on the first pulse (tick 5), not on the second, again on the third; named attacker, burning
  const { world, player } = await scenario({ settings: noFire });
  const zombie = world.mob("z1", 0, 64, 2);
  startUse(player);
  await mock.advance(4);
  assert.equal(zombie.damage.length, 0, "nothing before the first pulse");
  await mock.advance(1);
  assert.equal(zombie.damage.length, 1);
  assert.equal(zombie.damage[0].amount, 7);
  assert.equal(zombie.damage[0].options.cause, "fire");
  assert.equal(zombie.damage[0].options.damagingEntity, player, "the user is the attacker");
  assert.deepEqual(zombie.burn[0], { seconds: 4, effects: true });
  await mock.advance(5);
  assert.equal(zombie.damage.length, 1, "no damage on the second pulse");
  await mock.advance(5);
  assert.equal(zombie.damage.length, 2, "damage every 10 ticks");
  assert.equal(player.slots[0].damage, 0, "written lazily, drain is the fuel suite's business");
  assert.ok(world.log.sounds.includes("fire.fire"));
  assert.ok(world.log.particles.includes("minecraft:basic_flame_particle"));
  const query = world.log.queries[0];
  assert.equal(query.closest, 8);
  assert.ok(query.excludeTypes.includes("minecraft:item") && query.excludeTypes.includes("okw:grenade_projectile"));
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  stopUse(player);
  const calls = world.counts.getEntities;
  await mock.advance(20);
  assert.equal(world.counts.getEntities, calls, "no pulses after release");
  console.log("ok damage cadence, attacker, burning, query caps");
}
{ // cone, range, line of sight, the user, pvp, non-living filters
  const { world, player, rules } = await scenario({ settings: noFire });
  const inFront = world.mob("a", 0, 64, 2);
  const aside = world.mob("b", 2.6, 64, 1.5);      // ~60 degrees off
  const far = world.mob("c", 0, 64, 3.9);          // beyond 3.2 blocks
  const behind = world.mob("d", 0, 64, -1.5);
  const self = world.mob("p1", 0, 64.2, 1.0, "minecraft:player"); // the user's own entry in the query
  const walled = world.mob("e", 0.1, 64, 2.5);
  world.set(0, 65, 1, "minecraft:stone"); // wall at head height in front of... (blocks the ray to every mob at z > 1)
  startUse(player);
  await mock.advance(5);
  assert.equal(inFront.damage.length, 0, "stone between the user and the mob");
  assert.equal(walled.damage.length, 0);
  world.cells.clear();
  await mock.advance(10);
  assert.equal(inFront.damage.length, 1, "wall gone: hurt");
  assert.equal(walled.damage.length, 1);
  for (const m of [aside, far, behind, self]) assert.equal(m.damage.length, 0, `${m.id} is not hit`);
  // pvp off spares players, mobs still burn; pvp on hits them
  const other = world.mob("pl2", 0, 64, 2, "minecraft:player");
  rules.pvp = false;
  await mock.advance(10);
  assert.equal(other.damage.length, 0, "pvp off");
  assert.equal(inFront.damage.length, 2);
  rules.pvp = true;
  await mock.advance(10);
  assert.equal(other.damage.length, 1, "pvp on: hit by design");
  assert.deepEqual(errors, []);
  console.log("ok cone, range, line of sight, pvp");
}
{ // feet-level mob is hit through a low block? no: a solid block at body height stops it; passable plants do not
  const { world, player } = await scenario({ settings: noFire });
  const mob = world.mob("m", 0, 64, 2);
  world.set(0, 64, 1, "minecraft:short_grass");
  startUse(player);
  await mock.advance(5);
  assert.equal(mob.damage.length, 1, "grass does not block the flame");
}
{ // head under water: no query, no damage, fizz and bubbles, the tank still drains
  const { world, player } = await scenario();
  world.mob("m", 0, 64, 2);
  world.set(0, 65, 0, "minecraft:water", { liquid: true });
  startUse(player);
  await mock.advance(20);
  assert.equal(world.counts.getEntities ?? 0, 0);
  assert.ok(world.log.sounds.includes("random.fizz"));
  assert.ok(!world.log.sounds.includes("fire.fire"));
  assert.ok(world.log.particles.includes("minecraft:basic_bubble_particle"));
  assert.ok(!world.log.particles.includes("minecraft:basic_flame_particle"));
  assert.equal(world.counts.setType ?? 0, 0);
  stopUse(player);
  assert.equal(player.slots[0].damage, 20, "fuel drained while submerged");
  assert.equal(world.mobs[0].damage.length, 0);
  console.log("ok water fizzles, fuel drains");
}
{ // no pulses without fuel in use: dry tank, reload, Creative empty tank still fires
  const { world, player } = await scenario();
  world.mob("m", 0, 64, 2);
  player.slots[0] = new (player.slots[0].constructor)("okw:flamethrower", 1, 600);
  mock.fire("itemUse", { source: player, itemStack: player.slots[0], cancel: false }, "before");
  startUse(player);
  await mock.advance(20);
  assert.equal(world.counts.getEntities ?? 0, 0, "empty tank: no flame");
  stopUse(player);
  player.gameMode = "Creative";
  startUse(player);
  await mock.advance(10);
  assert.ok(world.counts.getEntities > 0, "Creative fires on an empty tank");
  stopUse(player);
  // ran dry mid-hold: pulses stop
  const dry = await scenario();
  dry.world.mob("m", 0, 64, 2);
  dry.player.slots[0] = new dry.player.slots[0].constructor("okw:flamethrower", 1, 590);
  startUse(dry.player);
  await mock.advance(30);
  const queries = dry.world.counts.getEntities;
  assert.ok(queries >= 1 && queries <= 5);
  await mock.advance(20);
  assert.equal(dry.world.counts.getEntities, queries, "no flame after the tank ran dry");
}
{ // staggering: two users do not pulse on the same tick; a slot switch stops the effect
  const { world, player } = await scenario({ settings: noFire });
  const second = (await import("./support/flame_mock.mjs")).makePlayer(world, "p2");
  second.slots[0] = new player.slots[0].constructor("okw:flamethrower");
  const mobA = world.mob("a", 0, 64, 2);
  startUse(player);
  startUse(second);
  const stamps = [];
  const original = world.dimension.getEntities;
  world.dimension.getEntities = (q) => { stamps.push(mock.tick); return original.call(world.dimension, q); };
  await mock.advance(20);
  assert.equal(new Set(stamps).size, stamps.length, "pulses of two users land on different ticks");
  assert.ok(stamps.length >= 4);
  player.selectedSlotIndex = 1;
  const seen = stamps.length;
  await mock.advance(20);
  const afterSwitch = stamps.length - seen;
  assert.ok(afterSwitch <= 2, "only the second user keeps pulsing");
  assert.ok(mobA.damage.length >= 2);
  assert.deepEqual(errors, []);
  console.log("ok staggered users, slot switch stops the flame");
}
{ // an effect that throws is logged and does not stop the loop
  const { world, player } = await scenario();
  world.dimension.getBlock = () => { throw new Error("boom"); };
  startUse(player);
  await mock.advance(10);
  assert.ok(errors.length >= 2 && /boom/.test(errors[0]), "errors reach the Content Log");
  assert.equal(mock.errors.length, 0, "the interval survives");
  stopUse(player);
  assert.equal(player.slots[0].damage, 10);
}
console.log("ok flame glue");
