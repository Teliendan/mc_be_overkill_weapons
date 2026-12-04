// Chainsaw through the real registration path (fuel_weapons.js effect hook): cutting, timer, Adventure, mobs, pvp, sounds.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";

const AXE = "minecraft:is_axe_item_destructible";
const saw = (options = {}) => scenario({ weapon: "okw:chainsaw", ...options });
const planks = (world, x = 0, y = 65, z = 2) => world.set(x, y, z, "minecraft:oak_planks", { tags: [AXE, "wood"] });

{ // a plank block in reach: gone after 8 ticks of steady aim (+ the acquiring pulse), via setblock destroy, one command
  const { world, player } = await saw();
  planks(world);
  startUse(player);
  await mock.advance(9);
  assert.equal(world.log.commands?.length ?? 0, 0, "not before 0.4 s of aim");
  await mock.advance(1);
  assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"]);
  assert.equal(world.cells.get("0,65,2").typeId, "minecraft:air");
  assert.ok(world.log.particles.includes("minecraft:basic_crit_particle"), "sawdust while cutting");
  assert.ok(world.log.sounds.includes("dig.wood") && world.log.sounds.includes("mob.bee.loop"));
  assert.ok(world.log.soundOptions.find((s) => s.id === "mob.bee.loop").options.pitch < 1, "engine sound at low pitch");
  await mock.advance(20);
  assert.equal(world.log.commands.length, 1, "nothing more to cut");
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  stopUse(player);
  const calls = world.counts.getBlockFromRay;
  await mock.advance(10);
  assert.equal(world.counts.getBlockFromRay, calls, "no pulses after release");
  console.log("ok cut after 8 ticks, sounds, particles");
}
{ // not cuttable: dirt, stone, leaves without the tag, liquid; unreachable (3 blocks away); Adventure
  const { world, player } = await saw();
  world.set(0, 65, 2, "minecraft:dirt", { tags: ["dirt"] });
  startUse(player);
  await mock.advance(30);
  assert.equal(world.log.commands?.length ?? 0, 0);
  assert.ok(!world.log.particles.includes("minecraft:basic_crit_particle"), "no sawdust on dirt");
  assert.equal(world.counts.getBlockFromRay, 15, "still one ray per pulse");
  world.set(0, 65, 2, "minecraft:water", { tags: [AXE], liquid: true });
  await mock.advance(20);
  assert.equal(world.log.commands?.length ?? 0, 0, "liquid");
  stopUse(player);
  const far = await saw();
  planks(far.world, 0, 65, 3);
  startUse(far.player);
  await mock.advance(30);
  assert.equal(far.world.log.commands?.length ?? 0, 0, "3 blocks away is out of reach");
  const adv = await saw({ gameMode: "Adventure" });
  planks(adv.world);
  startUse(adv.player);
  await mock.advance(30);
  assert.equal(adv.world.log.commands?.length ?? 0, 0, "Adventure cannot cut");
  assert.equal(adv.world.cells.get("0,65,2").typeId, "minecraft:oak_planks");
  console.log("ok uncuttable cases");
}
{ // the timer resets on a new target and when the aim leaves the block; chests (axe tag, no wood) are cut
  const { world, player } = await saw();
  planks(world);
  startUse(player);
  await mock.advance(7); // 3 pulses of counting
  world.set(0, 65, 2, "minecraft:chest", { tags: [AXE] }); // the target block changed under the aim (new identity is the same cell)
  await mock.advance(3);
  assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"], "same cell keeps counting");
  const look = await saw();
  planks(look.world);
  startUse(look.player);
  await mock.advance(7);
  look.player.view = { x: 0, y: 1, z: 0 }; // look at the sky for one pulse
  await mock.advance(2);
  look.player.view = { x: 0, y: 0, z: 1 };
  await mock.advance(7);
  assert.equal(look.world.log.commands?.length ?? 0, 0, "looking away reset the timer");
  await mock.advance(4);
  assert.equal(look.world.log.commands.length, 1);
  const two = await saw();
  planks(two.world, 0, 65, 2);
  planks(two.world, 0, 64, 2);
  two.player.view = { x: 0, y: -0.35, z: 0.94 };
  startUse(two.player);
  await mock.advance(8);
  two.player.view = { x: 0, y: 0, z: 1 };
  await mock.advance(8); // the new target needs its own full time
  assert.equal(two.world.log.commands?.length ?? 0, 0, "a new target restarted the timer");
  assert.deepEqual(errors, []);
  console.log("ok timer reset, same cell, new target");
}
{ // passable blocks (grass) in front are looked through: the saw cuts what is behind them
  const { world, player } = await saw();
  world.set(0, 65, 1, "minecraft:short_grass", { tags: [AXE] });
  planks(world);
  startUse(player);
  await mock.advance(10);
  assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"]);
  console.log("ok passable blocks ignored");
}
{ // mobs: first pulse hurts at once (tick 2), then every 10 ticks, 8 damage, entityAttack, named attacker; XP is the engine's
  const { world, player } = await saw();
  const zombie = world.mob("z1", 0, 64, 1.5);
  startUse(player);
  await mock.advance(1);
  assert.equal(zombie.damage.length, 0);
  await mock.advance(1);
  assert.equal(zombie.damage.length, 1);
  assert.equal(zombie.damage[0].amount, 8);
  assert.equal(zombie.damage[0].options.cause, "entityAttack");
  assert.equal(zombie.damage[0].options.damagingEntity, player);
  await mock.advance(8);
  assert.equal(zombie.damage.length, 1);
  await mock.advance(2);
  assert.equal(zombie.damage.length, 2, "every 10 ticks");
  const query = world.log.queries[0];
  assert.equal(query.closest, 4);
  assert.ok(query.excludeTypes.includes("minecraft:item"));
  assert.deepEqual(errors, []);
  console.log("ok mob hit cadence");
}
{ // cone, wall, user, pvp
  const { world, player, rules } = await saw();
  const front = world.mob("a", 0, 64, 1.6);
  const side = world.mob("b", 1.5, 64, 0.8);     // ~60 degrees off
  const behind = world.mob("c", 0, 64, -1.0);
  const self = world.mob("p1", 0, 64.2, 1.0, "minecraft:player");
  const walled = world.mob("w", 0.1, 64, 2.0);
  world.set(0, 65, 1, "minecraft:stone"); // wall at head height
  world.set(0, 64, 1, "minecraft:stone");
  startUse(player);
  await mock.advance(2);
  assert.equal(front.damage.length, 0, "stone in the way");
  assert.equal(walled.damage.length, 0);
  world.cells.clear();
  await mock.advance(10);
  assert.equal(front.damage.length, 1);
  for (const m of [side, behind, self]) assert.equal(m.damage.length, 0, `${m.id} is not hit`);
  const other = world.mob("pl2", 0, 64, 1.6, "minecraft:player");
  rules.pvp = false;
  await mock.advance(10);
  assert.equal(other.damage.length, 0, "pvp off spares players");
  assert.equal(front.damage.length, 2, "mobs still hurt");
  rules.pvp = true;
  await mock.advance(10);
  assert.equal(other.damage.length, 1, "pvp on: hit");
  assert.deepEqual(errors, []);
  console.log("ok cone, wall, user, pvp");
}
{ // underwater: still works; a dry tank does nothing; staggered users; an effect that throws is logged
  const { world, player } = await saw();
  world.set(0, 65, 0, "minecraft:water", { liquid: true });
  planks(world);
  startUse(player);
  await mock.advance(10);
  assert.equal(world.log.commands?.length, 1, "the saw works under water");
  stopUse(player);
  const dry = await saw();
  planks(dry.world);
  dry.player.slots[0] = new dry.player.slots[0].constructor("okw:chainsaw", 1, 1190, 1200);
  startUse(dry.player);
  await mock.advance(40);
  const rays = dry.world.counts.getBlockFromRay;
  await mock.advance(20);
  assert.equal(dry.world.counts.getBlockFromRay, rays, "no pulses once the tank is empty");
  const boom = await saw();
  boom.player.getBlockFromViewDirection = () => { throw new Error("boom"); };
  startUse(boom.player);
  await mock.advance(6);
  assert.ok(errors.length >= 2 && /boom/.test(errors[0]));
  assert.equal(mock.errors.length, 0, "the interval survives");
  console.log("ok underwater, dry tank, throwing effect");
}
console.log("ok saw glue");
