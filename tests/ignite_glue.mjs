// Ignition through the real registration path (design weapons.md, Ignition): any block, any face takes a real fire in the cell
// the ray came through; no block is ever replaced (plants vanilla or add-on burn from that cell); soul fire on soul sand
// tops; extras at once; the gates. The mock does not simulate fire (it never burns, spreads or goes out).
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors, rain } from "./support/flame_scenario.mjs";

// A wall of blocks at z (default 2; the three rays all hit it) and the pulse that fires at tick 5.
const wall = (world, typeId, extra, z = 2) => { for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) world.set(x, y, z, typeId, extra); };
const typeAt = (world, x, y, z) => world.cells.get(`${x},${y},${z}`)?.typeId ?? "minecraft:air";
async function pulses(player, n = 1) { startUse(player); await mock.advance(5 * n); stopUse(player); }
// Standing 2 blocks above a floor whose top is at y = 65, looking down along +z.
async function onFloor(typeId, options = {}) {
  const s = await scenario(options);
  s.player.location.y = 66;
  s.player.view = { x: 0, y: -0.8, z: 0.6 };
  for (let z = 0; z <= 3; z++) for (let x = -1; x <= 1; x++) s.world.set(x, 64, z, typeId);
  return s;
}

{ // stone, side face: the fire goes into the air cell in front of the wall, once per pulse although three rays hit it
  const { world, player } = await scenario();
  wall(world, "minecraft:stone");
  await pulses(player);
  assert.equal(world.counts.setType, 1, "exactly one placement per pulse");
  assert.deepEqual(world.log.placed[0], { x: 0, y: 65, z: 1, typeId: "minecraft:fire" }, "the air cell on the hit face");
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  console.log("ok stone side face takes fire, one placement per pulse");
}
{ // stone, top face (a floor) and bottom face (a ceiling)
  const floor = await onFloor("minecraft:stone");
  await pulses(floor.player);
  assert.equal(floor.world.log.placed[0].typeId, "minecraft:fire");
  assert.equal(floor.world.log.placed[0].y, 65, "above the floor");
  const ceiling = await scenario();
  ceiling.player.view = { x: 0, y: 0.8, z: 0.6 };
  for (let z = 0; z <= 3; z++) for (let x = -1; x <= 1; x++) ceiling.world.set(x, 68, z, "minecraft:stone");
  await pulses(ceiling.player);
  assert.equal(ceiling.world.log.placed[0]?.typeId, "minecraft:fire");
  assert.equal(ceiling.world.log.placed[0].y, 67, "under the ceiling");
  console.log("ok top and bottom faces take fire");
}
{ // any block: netherrack's side (D2 reversed), obsidian, an add-on's solid block, planks; one chance for all of them
  for (const [id, extra] of [["minecraft:netherrack"], ["minecraft:obsidian"], ["minecraft:crying_obsidian"], ["mod:rock", { tags: ["stone"] }], ["minecraft:oak_planks"], ["minecraft:oak_door"]]) {
    const s = await scenario();
    wall(s.world, id, extra);
    await pulses(s.player);
    assert.deepEqual(s.world.log.placed, [{ x: 0, y: 65, z: 1, typeId: "minecraft:fire" }], id);
  }
  console.log("ok any block takes fire");
}
{ // a failed roll places nothing; the rays still run
  const { world, player } = await scenario({ random: () => 0.99 });
  wall(world, "minecraft:stone");
  await pulses(player, 3);
  assert.equal(world.counts.setType ?? 0, 0);
  assert.ok(world.counts.getBlockFromRay >= 9, "the rays still run");
}
{ // the roll is per block hit: a roll just under the chance lights, just over does not
  const { IGNITE_CHANCE } = await import("../overkill_weapons_bp/scripts/flame_rules.js");
  const hit = await scenario({ random: () => IGNITE_CHANCE - 1e-9 });
  wall(hit.world, "minecraft:stone");
  await pulses(hit.player);
  assert.equal(hit.world.counts.setType, 1);
  const miss = await scenario({ random: () => IGNITE_CHANCE + 1e-9 });
  wall(miss.world, "minecraft:stone");
  await pulses(miss.player);
  assert.equal(miss.world.counts.setType ?? 0, 0);
  // two rays on one block roll once: count the rolls of a pulse where all three rays hit the same block
  let rolls = 0;
  const one = await scenario({ random: () => { rolls++; return 0.99; } });
  one.world.set(0, 65, 1, "minecraft:stone"); // one block right in front: the side rays (8 degrees) hit it too
  await pulses(one.player);
  assert.equal(rolls, 1, "one roll for one block");
}
{ // plants (owner: no plant list): vanilla grass and an add-on flower keep their cells, the fire goes into the
  // cell the ray came through, and the engine burns the plant from there
  for (const [id, extra] of [["minecraft:short_grass", {}], ["minecraft:poppy", {}], ["mod:elanor", { passable: true }]]) {
    const s = await scenario();
    s.world.set(0, 65, 2, id, extra);
    await pulses(s.player);
    assert.deepEqual(s.world.log.placed, [{ x: 0, y: 65, z: 1, typeId: "minecraft:fire" }], `${id}: fire in front of it`);
    assert.equal(typeAt(s.world, 0, 65, 2), id, `${id} is never replaced`);
  }
  const above = await onFloor("minecraft:grass_block"); // flowers seen from above: fire on top of them
  above.world.set(0, 65, 2, "mod:elanor", { passable: true });
  above.world.set(0, 65, 1, "minecraft:short_grass");
  await pulses(above.player);
  assert.ok(above.world.log.placed.length === 1 && above.world.log.placed[0].typeId === "minecraft:fire" && above.world.log.placed[0].y === 66);
  assert.equal(typeAt(above.world, 0, 65, 1), "minecraft:short_grass");
  assert.equal(typeAt(above.world, 0, 65, 2), "mod:elanor");
  // behind a fire the solid-only ray skips plants, so a plant can sit in the face cell: it blocks the fire, vanilla or not
  for (const id of ["minecraft:short_grass", "mod:elanor"]) {
    const s = await scenario();
    wall(s.world, "minecraft:fire", {}, 1);
    wall(s.world, id, { passable: true }, 2);
    wall(s.world, "minecraft:stone", {}, 3);
    await pulses(s.player);
    assert.equal(s.world.counts.setType ?? 0, 0, id);
    assert.equal(typeAt(s.world, 0, 65, 2), id);
  }
  console.log("ok plants are never replaced");
}
{ // soul fire on top of soul sand and soul soil; their sides and netherrack's top take plain fire
  for (const id of ["minecraft:soul_sand", "minecraft:soul_soil"]) {
    const top = await onFloor(id);
    await pulses(top.player);
    assert.deepEqual(top.world.log.placed.map((p) => [p.y, p.typeId]), [[65, "minecraft:soul_fire"]], id);
  }
  const side = await scenario();
  wall(side.world, "minecraft:soul_sand");
  await pulses(side.player);
  assert.equal(side.world.log.placed[0].typeId, "minecraft:fire", "the side of soul sand: plain fire");
  const rack = await onFloor("minecraft:netherrack");
  await pulses(rack.player);
  assert.equal(rack.world.log.placed[0].typeId, "minecraft:fire");
  console.log("ok soul fire on soul sand tops");
}
{ // liquids: the rays see through water, but no fire lands in it; TNT under water is not primed
  const water = await scenario();
  wall(water.world, "minecraft:stone");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) water.world.set(x, y, 1, "minecraft:water");
  await pulses(water.player, 2);
  assert.equal(water.world.counts.setType ?? 0, 0, "the wall behind water is reached, but its face cell is water");
  const sunk = await scenario();
  sunk.world.set(0, 65, 3, "minecraft:tnt");
  sunk.world.set(0, 65, 2, "minecraft:water");
  sunk.world.set(0, 65, 1, "minecraft:water");
  await pulses(sunk.player);
  assert.equal(sunk.world.log.spawned.length, 0, "no TNT primed through water");
  assert.equal(sunk.world.counts.setType ?? 0, 0);
  console.log("ok no fire into liquid");
}
{ // waterlogged: a waterlogged face cell and a waterlogged hit block take no fire
  const cell = await scenario();
  wall(cell.world, "minecraft:stone");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) cell.world.set(x, y, 1, "minecraft:air", { waterlogged: true });
  await pulses(cell.player, 2);
  assert.equal(cell.world.counts.setType ?? 0, 0, "waterlogged face cell");
  const block = await scenario();
  wall(block.world, "minecraft:oak_slab", { waterlogged: true });
  await pulses(block.player, 2);
  assert.equal(block.world.counts.setType ?? 0, 0, "waterlogged hit block");
  console.log("ok waterlogged refused");
}
{ // rain: no fire where it rains on the cell; a roof over it, a clear sky or another dimension's rain do not stop it
  const wet = await scenario();
  wall(wet.world, "minecraft:stone");
  rain(true);
  wet.world.topY.value = 60; // nothing above the cells
  await pulses(wet.player, 2);
  assert.equal(wet.world.counts.setType ?? 0, 0, "rain with sky access");
  const roof = await scenario();
  wall(roof.world, "minecraft:stone");
  rain(true);
  roof.world.topY.value = 70;
  await pulses(roof.player);
  assert.equal(roof.world.counts.setType, 1, "rain under a roof");
  const stopped = await scenario();
  wall(stopped.world, "minecraft:stone");
  rain(true);
  rain(false);
  await pulses(stopped.player);
  assert.equal(stopped.world.counts.setType, 1, "rain over");
  const nether = await scenario();
  wall(nether.world, "minecraft:stone");
  rain(true, "minecraft:nether");
  await pulses(nether.player);
  assert.equal(nether.world.counts.setType, 1, "rain in another dimension");
  console.log("ok rain gate");
}
{ // never fire right next to the user: the cell centre must be 1.5 blocks from the body segment feet..head
  const stand = async (typeId, extra, z) => {
    const s = await scenario();
    s.player.location = { x: 0.5, y: 64, z: 0.5 }; // block centre, as a real player stands
    wall(s.world, typeId, extra, z);
    await pulses(s.player, 2);
    return s;
  };
  const close = await stand("minecraft:stone", {}, 2); // the face cell (z = 1) is 1 block from the body
  assert.equal(close.world.counts.setType ?? 0, 0, "no fire in the cell beside the user");
  const apart = await stand("minecraft:stone", {}, 3);
  assert.ok(apart.world.counts.setType >= 1, "2 blocks away is fine");
  const nearCamp = await stand("minecraft:campfire", { states: { extinguished: true } }, 1);
  assert.equal(nearCamp.world.counts.setPermutation ?? 0, 0, "a campfire right at the user stays out");
  const farCamp = await stand("minecraft:campfire", { states: { extinguished: true } }, 3);
  assert.equal(farCamp.world.counts.setPermutation, 1, "a campfire 3 blocks away lights");
  const nearTnt = await stand("minecraft:tnt", {}, 1);
  assert.equal(nearTnt.world.counts.setType ?? 0, 0, "TNT beside the user is not primed");
  const nearGrass = await scenario();
  nearGrass.player.location = { x: 0.5, y: 64, z: 0.5 };
  nearGrass.world.set(0, 65, 1, "minecraft:short_grass");
  await pulses(nearGrass.player, 2);
  assert.equal(nearGrass.world.counts.setType ?? 0, 0, "grass beside the user does not burn");
  console.log("ok no fire beside the user");
}
{ // extras react at once (a failing roll does not stop them); lit ones are left alone and get no fire beside them
  const camp = await scenario({ random: () => 0.99 });
  wall(camp.world, "minecraft:campfire", { states: { extinguished: true } });
  await pulses(camp.player);
  assert.equal(camp.world.log.placed[0].states.extinguished, false);
  const soulCamp = await scenario({ random: () => 0.99 });
  wall(soulCamp.world, "minecraft:soul_campfire", { states: { extinguished: true } });
  await pulses(soulCamp.player);
  assert.equal(soulCamp.world.log.placed[0].states.extinguished, false, "soul campfire too");
  const lit = await scenario();
  wall(lit.world, "minecraft:soul_campfire", { states: { extinguished: false } });
  await pulses(lit.player, 2);
  assert.equal(lit.world.counts.setPermutation ?? 0, 0, "already lit");
  assert.equal(lit.world.counts.setType ?? 0, 0, "no fire placed next to a campfire");
  const candle = await scenario({ random: () => 0.99 });
  wall(candle.world, "minecraft:red_candle", { states: { lit: false } });
  await pulses(candle.player);
  assert.equal(candle.world.log.placed[0].states.lit, true);
  const cake = await scenario({ random: () => 0.99 });
  wall(cake.world, "minecraft:candle_cake", { states: { lit: false } });
  await pulses(cake.player);
  assert.equal(cake.world.log.placed[0].states.lit, true, "candle cakes too");
  const wetCandle = await scenario();
  wall(wetCandle.world, "minecraft:candle", { states: { lit: false }, waterlogged: true });
  await pulses(wetCandle.player, 2);
  assert.equal(wetCandle.world.counts.setPermutation ?? 0, 0, "a waterlogged candle stays out");
  const tnt = await scenario({ random: () => 0.99 });
  wall(tnt.world, "minecraft:tnt");
  await pulses(tnt.player);
  assert.equal(tnt.world.counts.setType, 1);
  assert.equal(tnt.world.log.placed[0].typeId, "minecraft:air", "the block vanishes");
  assert.deepEqual(tnt.world.log.spawned.map((s) => s.id), ["minecraft:tnt"], "and primed TNT appears");
  const wetTnt = await scenario({ random: () => 0.99 });
  wall(wetTnt.world, "minecraft:tnt");
  rain(true);
  wetTnt.world.topY.value = 60;
  await pulses(wetTnt.player);
  assert.equal(wetTnt.world.counts.setType ?? 0, 0, "no TNT primed in the rain");
  console.log("ok campfire, candle, TNT extras react at once");
}
{ // gating: setting off, Adventure, doFireTick false (blocks and extras); mobs still burn; Creative and setting on light
  for (const [name, options, tweak] of [
    ["setting off", { settings: { "tel_overkill:flamethrower_fire": false } }, () => {}],
    ["doFireTick false", { rules: { doFireTick: false, pvp: true } }, () => {}],
    ["Adventure", {}, (s) => { s.player.gameMode = "Adventure"; }],
  ]) {
    for (const id of ["minecraft:stone", "minecraft:tnt"]) {
      const s = await scenario(options);
      tweak(s);
      wall(s.world, id);
      const mob = s.world.mob("m", 0, 64, 1.2);
      await pulses(s.player, 2);
      assert.equal(s.world.counts.setType ?? 0, 0, `${name}: ${id}`);
      assert.ok(mob.damage.length >= 1 && mob.burn.length >= 1, `${name}: the mob still burns`);
    }
  }
  const creative = await scenario();
  creative.player.gameMode = "Creative";
  wall(creative.world, "minecraft:stone");
  await pulses(creative.player);
  assert.equal(creative.world.counts.setType, 1, "Creative lights blocks");
  const on = await scenario({ settings: { "tel_overkill:flamethrower_fire": true } });
  wall(on.world, "minecraft:stone");
  await pulses(on.player);
  assert.equal(on.world.counts.setType, 1, "setting on");
  console.log("ok gating: setting, doFireTick, Adventure");
}
{ // reach 4: a wall 4 blocks away takes fire, a wall at 5 is out of reach
  const near = await scenario();
  wall(near.world, "minecraft:stone", {}, 4);
  await pulses(near.player);
  assert.equal(near.world.counts.setType, 1);
  assert.equal(near.world.log.placed[0].z, 3);
  const out = await scenario();
  wall(out.world, "minecraft:stone", {}, 5);
  await pulses(out.player, 3);
  assert.equal(out.world.counts.setType ?? 0, 0, "5 blocks away is out of reach");
  console.log("ok block reach is 4");
}
{ // rays pass through fire: the block behind it gets its chance; a burning face cell takes no second fire
  const burning = await scenario();
  wall(burning.world, "minecraft:fire", {}, 1);
  wall(burning.world, "minecraft:stone", {}, 3);
  await pulses(burning.player);
  assert.deepEqual(burning.world.log.placed, [{ x: 0, y: 65, z: 2, typeId: "minecraft:fire" }], "fire in front of the stone, behind the old fire");
  assert.ok(burning.world.counts.getBlockFromRay <= 3 + 3 + 1, "bounded: at most one behind-fire ray per ray, plus the jet ray");
  const soul = await scenario();
  wall(soul.world, "minecraft:soul_fire", {}, 1);
  wall(soul.world, "minecraft:stone", {}, 3);
  await pulses(soul.player);
  assert.equal(soul.world.counts.setType, 1, "soul fire is passed too");
  const taken = await scenario(); // fire already in every face cell: nothing more
  wall(taken.world, "minecraft:fire", {}, 1);
  wall(taken.world, "minecraft:stone", {}, 2);
  await pulses(taken.player, 3);
  assert.equal(taken.world.counts.setType ?? 0, 0, "a burning face cell takes no second fire");
  const nothing = await scenario();
  wall(nothing.world, "minecraft:fire");
  await pulses(nothing.player, 2);
  assert.equal(nothing.world.counts.setType ?? 0, 0, "fire with nothing behind it");
  console.log("ok rays pass through fire");
}
{ // ice takes a fire in front like any block and still melts on its timer (the centre ray passes the new fire)
  const { world, player } = await scenario();
  world.set(0, 65, 2, "minecraft:ice");
  await pulses(player, 2);
  assert.deepEqual(world.log.placed.map((p) => `${p.typeId}@${p.z}`), ["minecraft:fire@1", "minecraft:water@2"]);
}
{ // a steady aim: at most one fire per pulse, never two in one cell
  const { world, player } = await scenario();
  wall(world, "minecraft:stone", {}, 3);
  await pulses(player, 6);
  const cells = world.log.placed.map((p) => `${p.x},${p.y},${p.z}`);
  assert.ok(cells.length >= 2 && cells.length <= 6, `${cells.length} fires in 6 pulses`);
  assert.equal(new Set(cells).size, cells.length, `no cell twice: ${cells}`);
  console.log(`ok one placement per pulse (${cells.length} fires in 6 pulses)`);
}
console.log("ok ignite glue");
