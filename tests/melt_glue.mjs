// Flamethrower melting through the real registration path: ice/snow after the heating time, the one block in the sights,
// Nether, packed ice, gating (setting, game mode; doFireTick does not matter).
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";

// Ignition rolls always fail here (NO_FIRE): since 2026-12-06 any block can take fire, and these tests are about melting.
const NO_FIRE = () => 0.99;
const typeAt = (world, x, y, z) => world.cells.get(`${x},${y},${z}`)?.typeId ?? "minecraft:air";
// The centre ray runs along +z at eye height 65.62: the block in its sights is (0, 65, 2).
async function melt(typeId, { settings, rules, gameMode, nether = false, ticks = 10 } = {}) {
  const s = await scenario({ settings, rules, gameMode, random: NO_FIRE });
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
  const { world, player } = await scenario({ random: NO_FIRE });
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
  async function row({ eye, aim, sneaking }) {
    const { world, player } = await scenario({ random: NO_FIRE });
    for (let x = -2; x <= 2; x++) for (let z = -3; z <= 8; z++) world.set(x, 63, z, "minecraft:stone");
    for (let z = 1; z <= 5; z++) world.set(0, 63, z, "minecraft:ice");
    player.location = { x: 0.5, y: 64, z: 1.0 }; // crouched at the edge of the last floor block
    player.isSneaking = sneaking; // the mock's head (= camera) is 1.27 above the feet while sneaking, 1.62 standing
    startUse(player);
    const melted = [];
    for (let i = 1; i <= 5; i++) {
      const d = { x: 0, y: 64 - (64 + eye), z: i + aim - 1.0 }; // the crosshair on block i's top face
      const l = Math.hypot(d.x, d.y, d.z);
      player.view = { x: d.x / l, y: d.y / l, z: d.z / l };
      await mock.advance(15);
      melted.push(typeIn(world, i) === "minecraft:water");
    }
    stopUse(player);
    return melted;
  }
  for (const aim of [0.1, 0.5, 0.9]) {
    // the camera is the head: 1.27 above the feet while sneaking, 1.62 standing (owner 2026-12-05)
    for (const [eye, sneaking] of [[1.27, true], [1.62, false]]) {
      const melted = await row({ eye, aim, sneaking });
      assert.deepEqual(melted.slice(0, 4), [true, true, true, true], `blocks 1-4 melt (aim ${aim}, eye ${eye})`);
    }
  }
  { // the 5th block's top face, aimed at directly with 1-4 already water: its near edge is in reach, its middle is not
    const fifth = async (aim) => {
      const { world, player } = await scenario({ random: NO_FIRE });
      for (let x = -2; x <= 2; x++) for (let z = -3; z <= 8; z++) world.set(x, 63, z, "minecraft:stone");
      for (let z = 1; z <= 4; z++) world.set(0, 63, z, "minecraft:water");
      world.set(0, 63, 5, "minecraft:ice");
      player.location = { x: 0.5, y: 64, z: 1.0 };
      player.isSneaking = true; // head = camera 1.27 above the feet
      const l = Math.hypot(1.27, 4 + aim);
      player.view = { x: 0, y: -1.27 / l, z: (4 + aim) / l };
      startUse(player);
      await mock.advance(15);
      stopUse(player);
      return typeIn(world, 5);
    };
    // flame origin = head + 0.4 x view, range 4: a top-face point is in reach when hypot(1.27, 4 + aim) <= 4.4, i.e. aim <= 0.21
    assert.equal(await fifth(0.05), "minecraft:water", "4.2 from the head, 3.8 from the flame origin: in reach");
    assert.equal(await fifth(0.5), "minecraft:ice", "4.7 from the head, 4.3 from the flame origin: out of reach");
  }
  console.log("ok the owner's ice row: water from earlier melts no longer blocks the next block, 4 blocks reached");
}
{ // looking away in between also restarts
  const { world, player } = await scenario({ random: NO_FIRE });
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
{ // wet sponge (owner 2026-12-05): dries into a sponge after the heating time, not at once, in every dimension, with the
  // fizz and one steam puff at the block; same gate as melting
  const early = await melt("minecraft:wet_sponge", { ticks: 9 });
  assert.equal(early.now, "minecraft:wet_sponge", "not before the heating time");
  assert.ok(!early.world.log.particles.includes("minecraft:water_evaporation_bucket_emitter"), "no puff before it dries");
  const done = await melt("minecraft:wet_sponge");
  assert.equal(done.now, "minecraft:sponge");
  assert.deepEqual(done.world.log.placed.map((p) => p.typeId), ["minecraft:sponge"]);
  assert.ok(done.world.log.sounds.includes("random.fizz"), "the fizz");
  assert.equal(done.world.log.particles.filter((id) => id === "minecraft:water_evaporation_bucket_emitter").length, 1, "one steam puff");
  const puffAt = done.world.log.particleAt[done.world.log.particles.indexOf("minecraft:water_evaporation_bucket_emitter")];
  assert.deepEqual(puffAt, { x: 0.5, y: 65.5, z: 2.5 }, "the puff at the block's centre");
  assert.equal((await melt("minecraft:wet_sponge", { nether: true })).now, "minecraft:sponge", "Nether too");
  assert.equal((await melt("minecraft:sponge", { ticks: 30 })).now, "minecraft:sponge", "a dry sponge stays");
  assert.equal((await melt("minecraft:wet_sponge", { gameMode: "Adventure" })).now, "minecraft:wet_sponge", "not in Adventure");
  assert.equal((await melt("minecraft:wet_sponge", { settings: { "okw:flamethrower_fire": false } })).now, "minecraft:wet_sponge", "not with the setting off");
  assert.equal((await melt("minecraft:wet_sponge", { rules: { doFireTick: false, pvp: true } })).now, "minecraft:sponge", "doFireTick does not matter");
  assert.deepEqual(errors, []);
  console.log("ok wet sponge dries after the heating time");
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
  const { world, player } = await scenario({ random: NO_FIRE });
  world.set(0, 65, 2, "minecraft:ice");
  startUse(player);
  await mock.advance(10);
  const rays = world.counts.getBlockFromRay;
  stopUse(player);
  assert.ok(rays <= 2 * 4, `<= 4 rays per pulse (3 block + jet), got ${rays} in 2 pulses`);
  console.log("ok melting adds no ray");
}

{ // icicles (26.70, owner D1): a hanging column of three under stone; the sights hit the middle segment (0,65,2)
  const column = (world, hit, { hanging = true } = {}) => {
    const ys = hanging ? [66, 65, 64] : [64, 65, 66]; // attachment first: top for hanging, bottom for standing
    for (const y of ys) world.set(0, y, 2, "minecraft:icicle", { states: { hanging } });
    world.set(0, hanging ? 67 : 63, 2, "minecraft:packed_ice"); // the full block it hangs from / stands on
    return hit;
  };
  { // the non-base segment breaks after the heating time with ONE destroy command (like a player break), nothing set directly
    const { world, player } = await scenario({ random: NO_FIRE });
    column(world);
    startUse(player);
    await mock.advance(9);
    assert.equal(world.log.commands?.length ?? 0, 0, "not before the heating time");
    await mock.advance(1);
    assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"]);
    assert.equal(typeAt(world, 0, 65, 2), "minecraft:air");
    assert.equal(world.counts.setType ?? 0, 0, "no setType: it is a break, not a swap");
    assert.ok(world.log.sounds.includes("random.fizz"));
    assert.equal(typeAt(world, 0, 66, 2), "minecraft:icicle", "the base above stays");
    assert.deepEqual(errors, []);
    console.log("ok a non-base icicle segment breaks");
  }
  { // the base segment (icicle above, hanging) of a column never breaks, however long the flame stays
    const { world, player } = await scenario({ random: NO_FIRE });
    world.set(0, 65, 2, "minecraft:icicle", { states: { hanging: true } }); // its attachment above is packed ice: base
    world.set(0, 66, 2, "minecraft:packed_ice");
    world.set(0, 64, 2, "minecraft:icicle", { states: { hanging: true } }); // a segment below the one in the sights
    startUse(player);
    await mock.advance(40);
    assert.equal(world.log.commands?.length ?? 0, 0, "the base never breaks");
    assert.equal(typeAt(world, 0, 65, 2), "minecraft:icicle");
    console.log("ok the base icicle segment is safe");
  }
  { // a one-segment icicle is its own base
    const { world, player } = await scenario({ random: NO_FIRE });
    world.set(0, 65, 2, "minecraft:icicle", { states: { hanging: true } });
    startUse(player);
    await mock.advance(40);
    assert.equal(world.log.commands?.length ?? 0, 0);
    console.log("ok a lone icicle is safe");
  }
  { // a standing column: the base is below, so the segment in the sights has an icicle below and breaks; the lowest does not
    const up = await scenario({ random: NO_FIRE });
    column(up.world, undefined, { hanging: false });
    startUse(up.player);
    await mock.advance(10);
    assert.deepEqual(up.world.log.commands, ["setblock 0 65 2 air destroy"], "standing: the attachment is below");
    const base = await scenario({ random: NO_FIRE });
    base.world.set(0, 65, 2, "minecraft:icicle", { states: { hanging: false } });
    base.world.set(0, 66, 2, "minecraft:icicle", { states: { hanging: false } }); // above it, not below
    base.world.set(0, 64, 2, "minecraft:stone");
    startUse(base.player);
    await mock.advance(40);
    assert.equal(base.world.log.commands?.length ?? 0, 0, "a standing segment on stone is the base even with an icicle above");
    console.log("ok standing icicles use the segment below");
  }
  { // gating: setting off and Adventure mode break nothing (same gate as the other melts)
    const off = await scenario({ settings: { "okw:flamethrower_fire": false }, random: NO_FIRE });
    column(off.world);
    startUse(off.player);
    await mock.advance(30);
    assert.equal(off.world.log.commands?.length ?? 0, 0, "setting off");
    const adv = await scenario({ gameMode: "Adventure", random: NO_FIRE });
    column(adv.world);
    startUse(adv.player);
    await mock.advance(30);
    assert.equal(adv.world.log.commands?.length ?? 0, 0, "Adventure");
    console.log("ok icicle gating");
  }
  { // the new 26.70 ice blocks never melt
    for (const id of ["minecraft:brittle_ice", "minecraft:snow_bricks", "minecraft:packed_ice_bricks", "minecraft:chiseled_packed_ice", "minecraft:ice_crystal"]) {
      const r = await melt(id, { ticks: 30 });
      assert.equal(r.now, id, id);
      assert.equal(r.world.counts.setType ?? 0, 0, id);
      assert.equal(r.world.log.commands?.length ?? 0, 0, id);
    }
    console.log("ok brittle ice, snow bricks, packed ice bricks untouched");
  }
}
