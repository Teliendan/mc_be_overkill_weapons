// Flamethrower melting through the real registration path: ice/snow after the heating time, the one block in the sights,
// Nether, packed ice, gating (setting, game mode; doFireTick does not matter).
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";

const typeAt = (world, x, y, z) => world.cells.get(`${x},${y},${z}`)?.typeId ?? "minecraft:air";
// The centre ray runs along +z at eye height 65.62: the block in its sights is (0, 65, 2).
async function melt(typeId, { settings, rules, gameMode, nether = false, ticks = 10 } = {}) {
  const s = await scenario({ settings, rules, gameMode });
  if (nether) s.world.dimension.id = "minecraft:nether";
  s.world.set(0, 65, 2, typeId);
  startUse(s.player);
  await mock.advance(ticks);
  return { ...s, now: typeAt(s.world, 0, 65, 2) };
}

{ // ice -> water source after the heating time (pulse 1 at tick 5 sees it, pulse 2 at tick 10 melts), not before
  const early = await melt("minecraft:ice", { ticks: 9 });
  assert.equal(early.now, "minecraft:ice", "not before the heating time");
  const done = await melt("minecraft:ice");
  assert.equal(done.now, "minecraft:water");
  assert.deepEqual(done.world.log.placed.map((p) => p.typeId), ["minecraft:water"]);
  assert.ok(done.world.log.sounds.includes("random.fizz"), "a fizz when it melts");
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  console.log("ok ice melts into water after the heating time");
}
{ // frosted ice too; in the Nether both evaporate to air
  assert.equal((await melt("minecraft:frosted_ice")).now, "minecraft:water");
  assert.equal((await melt("minecraft:ice", { nether: true })).now, "minecraft:air");
  assert.equal((await melt("minecraft:frosted_ice", { nether: true })).now, "minecraft:air");
  console.log("ok frosted ice, Nether evaporates");
}
{ // snow layer (passable: the ray must hit it), snow block, powder snow -> air
  for (const id of ["minecraft:snow_layer", "minecraft:snow", "minecraft:powder_snow"]) assert.equal((await melt(id)).now, "minecraft:air", id);
  console.log("ok snow layer, snow, powder snow vanish");
}
{ // packed and blue ice, and plain stone, never melt
  for (const id of ["minecraft:packed_ice", "minecraft:blue_ice", "minecraft:stone"]) {
    const r = await melt(id, { ticks: 30 });
    assert.equal(r.now, id);
    assert.equal(r.world.counts.setType ?? 0, 0, id);
  }
  console.log("ok packed ice, blue ice untouched");
}
{ // the block in the sights goes away and the next one comes into the sights: its own heating time starts then
  const { world, player } = await scenario();
  world.set(0, 65, 2, "minecraft:ice");
  world.set(0, 65, 3, "minecraft:ice");
  startUse(player);
  await mock.advance(5); // pulse 1 sees (0,65,2)
  world.set(0, 65, 2, "minecraft:air"); // the aim moves on to (0,65,3)
  await mock.advance(5); // pulse 2 sees the new block: restart, no melt
  assert.equal(typeAt(world, 0, 65, 3), "minecraft:ice", "restarted on the new block");
  await mock.advance(5);
  assert.equal(typeAt(world, 0, 65, 3), "minecraft:water", "melts after its own heating time");
  console.log("ok new target restarts the heating");
}
{ // looking away in between also restarts
  const { world, player } = await scenario();
  world.set(0, 65, 2, "minecraft:ice");
  startUse(player);
  await mock.advance(5);
  player.view = { x: 0, y: 1, z: 0.0001 }; // straight up: nothing in reach
  await mock.advance(5);
  player.view = { x: 0, y: 0, z: 1 };
  await mock.advance(5);
  assert.equal(typeAt(world, 0, 65, 2), "minecraft:ice", "the count started over");
  await mock.advance(5);
  assert.equal(typeAt(world, 0, 65, 2), "minecraft:water");
  console.log("ok looking away restarts the heating");
}
{ // gating: the setting off or Adventure/Spectator -> nothing; doFireTick false still melts
  assert.equal((await melt("minecraft:ice", { settings: { "okw:flamethrower_fire": false } })).now, "minecraft:ice", "setting off");
  assert.equal((await melt("minecraft:ice", { gameMode: "Adventure" })).now, "minecraft:ice", "adventure");
  assert.equal((await melt("minecraft:ice", { gameMode: "Spectator" })).now, "minecraft:ice", "spectator");
  assert.equal((await melt("minecraft:ice", { gameMode: "Creative" })).now, "minecraft:water", "creative");
  assert.equal((await melt("minecraft:ice", { rules: { doFireTick: false, pvp: true } })).now, "minecraft:water", "doFireTick false still melts");
  assert.equal((await melt("minecraft:snow_layer", { rules: { doFireTick: false, pvp: true } })).now, "minecraft:air");
  console.log("ok gating: setting, game mode, doFireTick");
}
{ // bounded cost: no extra ray for melting (3 block rays + the jet ray per pulse)
  const { world, player } = await scenario();
  world.set(0, 65, 2, "minecraft:ice");
  startUse(player);
  await mock.advance(10);
  const rays = world.counts.getBlockFromRay;
  stopUse(player);
  assert.ok(rays <= 2 * 4, `<= 4 rays per pulse (3 block + jet), got ${rays} in 2 pulses`);
  console.log("ok melting adds no ray");
}
