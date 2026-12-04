// Chainsaw through the real registration path (fuel_weapons.js effect hook): cutting, timer, Adventure, mobs, pvp, sounds.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";

const AXE = "minecraft:is_axe_item_destructible";
const saw = (options = {}) => scenario({ weapon: "okw:chainsaw", ...options });
const planks = (world, x = 0, y = 65, z = 2) => world.set(x, y, z, "minecraft:oak_planks", { tags: [AXE, "wood"] });

{ // a plank block in reach: first pulse at tick 2 sees it, the cut comes 6 ticks later (tick 8), via setblock destroy
  const { world, player } = await saw();
  planks(world);
  startUse(player);
  await mock.advance(7);
  assert.equal(world.log.commands?.length ?? 0, 0, "not before 6 ticks of aim");
  await mock.advance(1);
  assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"]);
  assert.equal(world.cells.get("0,65,2").typeId, "minecraft:air");
  assert.ok(world.log.particles.includes("okw:sawdust"), "sawdust while cutting");
  assert.ok(!world.log.particles.some((id) => id.startsWith("minecraft:")), "no vanilla stand-in particles any more");
  assert.deepEqual(world.log.particleVars[0]["variable.normal"], { x: 0, y: 0, z: -1 }, "the spray leaves along the normal of the cut face");
  assert.deepEqual(world.log.sounds, ["okw.chainsaw.start.self"], "the rev-up first; no engine segment before pulse 5");
  assert.ok(!world.log.sounds.includes("mob.bee.loop"), "the lingering bee loop is gone");
  planks(world); // a fresh plank in the sights: the saw keeps cutting through pulse 5
  await mock.advance(4);
  assert.deepEqual(world.log.sounds, ["okw.chainsaw.start.self", "okw.chainsaw.cut.self"], "pulse 5 on a cuttable block: the engine under load");
  await mock.advance(4); // the second plank is cut, nothing left in the sights
  await mock.advance(10);
  assert.equal(world.log.sounds.at(-1), "okw.chainsaw.run.self", "nothing to cut any more: the plain running engine");
  assert.equal(world.log.commands.length, 2, "two planks cut");
  assert.equal(world.log.commands.length, 2, "nothing more to cut");
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  stopUse(player);
  assert.equal(world.log.sounds.at(-1), "okw.chainsaw.stop.self", "the rev-down on release");
  const calls = world.counts.getBlockFromRay;
  await mock.advance(10);
  assert.equal(world.counts.getBlockFromRay, calls, "no pulses after release");
  console.log("ok cut after 6 ticks of aim, sounds, particles");
}
{ // not cuttable: dirt, stone, leaves without the tag, liquid; unreachable (3 blocks away); Adventure
  const { world, player } = await saw();
  world.set(0, 65, 2, "minecraft:dirt", { tags: ["dirt"] });
  startUse(player);
  await mock.advance(30);
  assert.equal(world.log.commands?.length ?? 0, 0);
  assert.ok(!world.log.particles.includes("okw:sawdust"), "no sawdust on dirt");
  assert.equal(world.counts.getBlockFromRay, 15, "still one ray per pulse");
  world.set(0, 65, 2, "minecraft:water", { tags: [AXE], liquid: true });
  await mock.advance(20);
  assert.equal(world.log.commands?.length ?? 0, 0, "liquid");
  stopUse(player);
  // reach 5.2 from the eye, like a vanilla axe: the face 5 blocks ahead is cut, the face 6 blocks ahead is not
  const near = await saw();
  planks(near.world, 0, 65, 5);
  startUse(near.player);
  await mock.advance(8);
  assert.deepEqual(near.world.log.commands, ["setblock 0 65 5 air destroy"], "a block 5 blocks from the eye is in reach");
  const far = await saw();
  planks(far.world, 0, 65, 6);
  startUse(far.player);
  await mock.advance(30);
  assert.equal(far.world.log.commands?.length ?? 0, 0, "6 blocks away is out of reach");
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
  await mock.advance(7); // first sight at tick 2, 4 ticks counted by tick 6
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
  await mock.advance(5);
  assert.equal(look.world.log.commands?.length ?? 0, 0, "looking away reset the timer");
  await mock.advance(2);
  assert.equal(look.world.log.commands.length, 1);
  const two = await saw();
  planks(two.world, 0, 65, 2);
  planks(two.world, 0, 64, 2);
  two.player.view = { x: 0, y: -0.35, z: 0.94 };
  startUse(two.player);
  await mock.advance(5);
  two.player.view = { x: 0, y: 0, z: 1 };
  await mock.advance(5); // the new target needs its own full time
  assert.equal(two.world.log.commands?.length ?? 0, 0, "a new target restarted the timer");
  await mock.advance(2);
  assert.deepEqual(two.world.log.commands, ["setblock 0 65 2 air destroy"], "the new target is cut 6 ticks after first sight");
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
{ // the aimed mob: the entity ray along the view reaches 5.2 blocks to the hitbox (vanilla attack targeting); walls stop it;
  // only the first mob on the line; a mob the close cone already hurt is not hurt twice; the cap of 4 holds
  const { world, player } = await saw();
  const aimed = world.mob("far", 0, 64, 5.4); // hitbox face at 5.1
  const beyond = world.mob("beyond", 0, 64, 5.9); // hitbox face at 5.6: out of reach
  startUse(player);
  await mock.advance(2);
  assert.equal(aimed.damage.length, 1, "a mob in the crosshair 5 blocks away is hit");
  assert.equal(aimed.damage[0].options.cause, "entityAttack");
  assert.equal(beyond.damage.length, 0, "behind it and beyond reach: not hit");
  aimed.isValid = false;
  await mock.advance(10);
  assert.equal(beyond.damage.length, 0, "5.6 to the hitbox is out of reach");
  stopUse(player);
  const queue = await saw();
  const first = queue.world.mob("first", 0, 64, 3.5);
  const second = queue.world.mob("second", 0, 64, 4.5);
  startUse(queue.player);
  await mock.advance(2);
  assert.equal(first.damage.length, 1);
  assert.equal(second.damage.length, 0, "only the first mob on the line, like a sword");
  stopUse(queue.player);
  const wall = await saw();
  const hidden = wall.world.mob("hidden", 0, 64, 4.5);
  wall.world.set(0, 65, 3, "minecraft:stone");
  startUse(wall.player);
  await mock.advance(2);
  assert.equal(hidden.damage.length, 0, "a solid block stops the entity ray");
  stopUse(wall.player);
  const both = await saw();
  const close = both.world.mob("close", 0, 64, 1.5); // in the cone and in the crosshair
  startUse(both.player);
  await mock.advance(2);
  assert.equal(close.damage.length, 1, "hurt once, not by both routes");
  stopUse(both.player);
  const crowd = await saw();
  const ring = [0, 1, 2, 3].map((i) => crowd.world.mob(`r${i}`, -0.3 + i * 0.2, 64, 1.2));
  const target = crowd.world.mob("t", 0, 64, 4.0);
  startUse(crowd.player);
  await mock.advance(2);
  assert.equal(ring.filter((m) => m.damage.length).length, 4);
  assert.equal(target.damage.length, 0, "four hurt already: the cap of 4 holds");
  assert.equal(crowd.world.counts.getEntitiesFromViewDirection ?? 0, 0, "no entity ray once the cap is full");
  assert.deepEqual(errors, []);
  console.log("ok aimed mob up to the reach, first on the line, walls, no double hit, cap");
}
{ // far from the world origin: the particle sits on the cut face (corner + faceLocation); a throwing cosmetic never blocks the cut
  const far = await saw();
  far.world.unloaded.value = true; // sounds and particles near 0,0,0 throw, like an unloaded chunk
  far.player.location = { x: 100000.5, y: 64, z: 100000.5 };
  planks(far.world, 100000, 65, 100002);
  startUse(far.player);
  await mock.advance(8);
  assert.deepEqual(far.world.log.commands, ["setblock 100000 65 100002 air destroy"], "cutting works far from spawn");
  assert.ok(far.world.log.particleAt.length > 0);
  for (const at of far.world.log.particleAt) {
    assert.deepEqual(at, { x: 100000.25, y: 65.75, z: 100002.5 }, "block corner + faceLocation");
  }
  assert.deepEqual(errors, []);
  const broken = await saw();
  planks(broken.world);
  const bystander = broken.world.mob("z1", 0, 64, 1.5);
  broken.world.dimension.spawnParticle = () => { throw new Error("no particle"); };
  broken.player.playSound = () => { throw new Error("no sound"); };
  startUse(broken.player);
  await mock.advance(8);
  assert.deepEqual(broken.world.log.commands, ["setblock 0 65 2 air destroy"], "a failing particle or sound cannot block the cut");
  assert.ok(errors.some((e) => /no particle/.test(e)), "the cosmetic failure is logged");
  assert.ok(bystander.damage.length >= 1, "the mob hit of the same pulse is not skipped either");
  assert.equal(mock.errors.length, 0);
  console.log("ok faceLocation is relative, cosmetics cannot block a cut");
}
{ // under water the saw does not work: a use is refused, a session stalls (no drain, no cut), one fizz; a dry tank does nothing
  const { world, player } = await saw();
  world.set(0, 65, 0, "minecraft:water", { liquid: true });
  planks(world);
  const refused = { source: player, itemStack: player.slots[0], cancel: false };
  mock.fire("itemUse", refused, "before");
  assert.equal(refused.cancel, true, "a use with the head under water is refused");
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["okw.weapon.water_fizz.self"], "a fizz, not the empty click");
  startUse(player); // even if the engine started it anyway: the first loop check stalls it
  await mock.advance(20);
  assert.equal(world.log.commands?.length ?? 0, 0, "no cut under water");
  assert.equal(world.counts.getBlockFromRay ?? 0, 0, "no pulses under water");
  stopUse(player);
  assert.equal(player.slots[0].damage, 0, "no fuel drained");
  const dive = await saw(); // the head goes under water during the use: stall at the next check
  dive.world.set(0, 65, 2, "minecraft:oak_log", { tags: [AXE, "log"] });
  dive.world.set(0, 66, 2, "minecraft:oak_log", { tags: [AXE, "log"] });
  startUse(dive.player);
  await mock.advance(11);
  assert.equal(dive.world.log.commands.length, 1, "one block cut while dry");
  dive.world.set(0, 65, 0, "minecraft:water", { liquid: true });
  await mock.advance(5);
  const rays = dive.world.counts.getBlockFromRay;
  await mock.advance(30);
  assert.equal(dive.world.counts.getBlockFromRay, rays, "no pulses after the stall");
  assert.equal(dive.player.sounds.filter((x) => x === "okw.weapon.water_fizz.self").length, 1, "one fizz");
  dive.world.cells.delete("0,65,0"); // surfacing does not restart it
  await mock.advance(20);
  assert.equal(dive.world.counts.getBlockFromRay, rays, "stalled until released and pressed again");
  stopUse(dive.player);
  const drained = dive.player.slots[0].damage;
  assert.ok(drained >= 11 && drained <= 20, `the tank was written at the stall (${drained})`);
  startUse(dive.player);
  await mock.advance(10);
  assert.ok(dive.world.counts.getBlockFromRay > rays, "a new press works again");
  stopUse(dive.player);
  const dry = await saw();
  planks(dry.world);
  dry.player.slots[0] = new dry.player.slots[0].constructor("okw:chainsaw", 1, 1190, 1200);
  startUse(dry.player);
  await mock.advance(40);
  const rays2 = dry.world.counts.getBlockFromRay;
  await mock.advance(20);
  assert.equal(dry.world.counts.getBlockFromRay, rays2, "no pulses once the tank is empty");
  const boom = await saw();
  boom.player.getBlockFromViewDirection = () => { throw new Error("boom"); };
  startUse(boom.player);
  await mock.advance(6);
  assert.ok(errors.length >= 2 && /boom/.test(errors[0]));
  assert.equal(mock.errors.length, 0, "the interval survives");
  console.log("ok underwater stalls, dry tank, throwing effect");
}
console.log("ok saw glue");
