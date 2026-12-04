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
{ // the owner's ice row (1.26.65, 2026-12-04): crouching at the floor edge, five ice blocks in the floor ahead, melted one by
  // one. Water from the previous melt used to catch the ray aimed at the next block (rays included liquids): only 2 melted,
  // the 3rd only when aimed at its far half, the 4th not at all. Liquids are now see-through: the first four melt from any
  // aim point on their top face, whatever the eye height; the 5th is beyond the 4-block flame (only its near edge is reached).
  const typeIn = (w, z) => typeAt(w, 0, 63, z);
  async function row({ scriptEye, cameraEye, aim }) {
    const { world, player } = await scenario();
    for (let x = -2; x <= 2; x++) for (let z = -3; z <= 8; z++) world.set(x, 63, z, "minecraft:stone");
    for (let z = 1; z <= 5; z++) world.set(0, 63, z, "minecraft:ice");
    player.location = { x: 0.5, y: 64, z: 1.0 }; // crouched at the edge of the last floor block
    player.getHeadLocation = () => ({ x: 0.5, y: 64 + scriptEye, z: 1.0 });
    startUse(player);
    const melted = [];
    for (let i = 1; i <= 5; i++) {
      const d = { x: 0, y: 64 - (64 + cameraEye), z: i + aim - 1.0 }; // the crosshair on block i's top face
      const l = Math.hypot(d.x, d.y, d.z);
      player.view = { x: d.x / l, y: d.y / l, z: d.z / l };
      await mock.advance(15);
      melted.push(typeIn(world, i) === "minecraft:water");
    }
    stopUse(player);
    return melted;
  }
  for (const aim of [0.1, 0.5, 0.9]) {
    // sneaking eye 1.27 (minecraft.wiki); and the same aim with the script's eye 0.35 below the camera, the one eye offset
    // that reproduces the owner's old result
    for (const [scriptEye, cameraEye] of [[1.27, 1.27], [1.27, 1.62]]) {
      const melted = await row({ scriptEye, cameraEye, aim });
      assert.deepEqual(melted.slice(0, 4), [true, true, true, true], `blocks 1-4 melt (aim ${aim}, eye ${scriptEye}/${cameraEye})`);
    }
  }
  { // the 5th block's top face, aimed at directly with 1-4 already water: its near edge is in reach, its middle is not
    const fifth = async (aim) => {
      const { world, player } = await scenario();
      for (let x = -2; x <= 2; x++) for (let z = -3; z <= 8; z++) world.set(x, 63, z, "minecraft:stone");
      for (let z = 1; z <= 4; z++) world.set(0, 63, z, "minecraft:water");
      world.set(0, 63, 5, "minecraft:ice");
      player.location = { x: 0.5, y: 64, z: 1.0 };
      player.getHeadLocation = () => ({ x: 0.5, y: 65.27, z: 1.0 });
      const l = Math.hypot(1.27, 4 + aim);
      player.view = { x: 0, y: -1.27 / l, z: (4 + aim) / l };
      startUse(player);
      await mock.advance(15);
      stopUse(player);
      return typeIn(world, 5);
    };
    assert.equal(await fifth(0.1), "minecraft:water", "3.9 from the flame origin: in reach");
    assert.equal(await fifth(0.5), "minecraft:ice", "4.3 from the flame origin: out of reach");
  }
  console.log("ok the owner's ice row: water from earlier melts no longer blocks the next block, 4 blocks reached");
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
