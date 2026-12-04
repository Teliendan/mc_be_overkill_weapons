// Ignition through the real registration path: which blocks catch, where the fire goes, gating, extras, the setting.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors, rain } from "./support/flame_scenario.mjs";

// A wall of blocks at z=2 (the three rays all hit it) and the pulse that fires at tick 5.
const wall = (world, typeId, extra) => { for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) world.set(x, y, 2, typeId, extra); };
async function pulses(player, n = 1) { startUse(player); await mock.advance(5 * n); stopUse(player); }

{ // planks: the fire goes into the air cell in front of the wall, once per pulse although three rays hit the wall
  const { world, player } = await scenario();
  wall(world, "minecraft:oak_planks");
  await pulses(player);
  assert.equal(world.counts.setType, 1, "exactly one placement per pulse");
  assert.deepEqual(world.log.placed[0].typeId, "minecraft:fire");
  assert.equal(world.log.placed[0].z, 1, "the air cell on the hit face");
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  console.log("ok planks light, one placement per pulse");
}
{ // a failed roll places nothing (the roll is the only thing between the flame and the fire)
  const { world, player } = await scenario({ random: () => 0.99 });
  wall(world, "minecraft:oak_planks");
  await pulses(player, 3);
  assert.equal(world.counts.setType ?? 0, 0);
  assert.ok(world.counts.getBlockFromRay >= 9, "the rays still run");
}
{ // never-catching surfaces; rays see through liquids but no fire lands in one; passable plants are replaced in their own cell
  for (const id of ["minecraft:stone", "minecraft:dirt", "minecraft:crimson_planks", "minecraft:oak_door"]) {
    const { world, player } = await scenario();
    wall(world, id);
    await pulses(player, 2);
    assert.equal(world.counts.setType ?? 0, 0, id);
  }
  const water = await scenario();
  wall(water.world, "minecraft:oak_planks");
  water.world.set(0, 65, 1, "minecraft:water", { liquid: true }); // between the flame and the wall (centre ray)
  water.world.set(0, 64, 1, "minecraft:water", { liquid: true });
  water.world.set(0, 66, 1, "minecraft:water", { liquid: true });
  await pulses(water.player);
  assert.ok(!water.world.log.placed.some((p) => p.x === 0 && p.y === 65), "the wall behind water is reached, but its face cell is water: no fire");
  // TNT under water: reached through the water, its face looks into water, so it is not primed (heat passes, fire does not)
  const sunk = await scenario();
  sunk.world.set(0, 65, 3, "minecraft:tnt");
  sunk.world.set(0, 65, 2, "minecraft:water");
  sunk.world.set(0, 65, 1, "minecraft:water");
  await pulses(sunk.player);
  assert.equal(sunk.world.log.spawned.length, 0, "no TNT primed through water");
  assert.equal(sunk.world.counts.setType ?? 0, 0);
  const dry = await scenario(); // the same TNT behind a gap of air is primed
  dry.world.set(0, 65, 3, "minecraft:tnt");
  await pulses(dry.player);
  assert.deepEqual(dry.world.log.spawned.map((x) => x.id), ["minecraft:tnt"]);
  const grass = await scenario();
  grass.world.set(0, 65, 1, "minecraft:short_grass");
  await pulses(grass.player);
  assert.deepEqual(grass.world.log.placed[0], { x: 0, y: 65, z: 1, typeId: "minecraft:fire" }, "grass is replaced by fire");
  // an occupied cell in front of a flammable block takes no fire
  const full = await scenario();
  wall(full.world, "minecraft:oak_planks");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) full.world.set(x, y, 1, "minecraft:stone");
  await pulses(full.player);
  assert.equal(full.world.counts.setType ?? 0, 0);
  console.log("ok non-flammable, liquid and plant cases");
}
{ // infiniburn: netherrack lights on its top face only, soul sand gives soul fire
  const top = await scenario();
  top.player.location.y = 66; // standing 2 blocks above the floor (the cell above it must be 1.5 from the body)
  top.player.view = { x: 0, y: -0.8, z: 0.6 }; // looking down at a floor whose top is at y = 65
  top.world.set(0, 64, 1, "minecraft:netherrack");
  for (let z = 0; z <= 3; z++) for (let x = -1; x <= 1; x++) top.world.set(x, 64, z, "minecraft:netherrack");
  await pulses(top.player);
  assert.equal(top.world.log.placed[0].typeId, "minecraft:fire");
  assert.equal(top.world.log.placed[0].y, 65, "above the block");
  const soul = await scenario();
  soul.player.location.y = 66;
  soul.player.view = { x: 0, y: -0.8, z: 0.6 };
  for (let z = 0; z <= 3; z++) for (let x = -1; x <= 1; x++) soul.world.set(x, 64, z, "minecraft:soul_sand");
  await pulses(soul.player);
  assert.equal(soul.world.log.placed[0].typeId, "minecraft:soul_fire");
  const side = await scenario(); // the same netherrack seen from the side: no fire on its face
  wall(side.world, "minecraft:netherrack");
  await pulses(side.player, 2);
  assert.equal(side.world.counts.setType ?? 0, 0, "side faces never light");
  console.log("ok infiniburn tops");
}
{ // gating: setting off, Adventure, doFireTick false; mobs still burn
  for (const [name, options, tweak] of [
    ["setting off", { settings: { "okw:flamethrower_fire": false } }, () => {}],
    ["doFireTick false", { rules: { doFireTick: false, pvp: true } }, () => {}],
    ["Adventure", {}, (s) => { s.player.gameMode = "Adventure"; }],
  ]) {
    const s = await scenario(options);
    tweak(s);
    wall(s.world, "minecraft:oak_planks");
    const mob = s.world.mob("m", 0, 64, 1.2);
    await pulses(s.player, 2);
    assert.equal(s.world.counts.setType ?? 0, 0, name);
    assert.ok(mob.damage.length >= 1 && mob.burn.length >= 1, `${name}: the mob still burns`);
  }
  const creative = await scenario();
  creative.player.gameMode = "Creative";
  wall(creative.world, "minecraft:oak_planks");
  await pulses(creative.player);
  assert.equal(creative.world.counts.setType, 1, "Creative lights blocks");
  const on = await scenario({ settings: { "okw:flamethrower_fire": true } });
  wall(on.world, "minecraft:oak_planks");
  await pulses(on.player);
  assert.equal(on.world.counts.setType, 1, "setting on");
  console.log("ok gating: setting, doFireTick, Adventure");
}
{ // rain: no fire where it rains on the cell; a roof over it, a clear sky or another dimension's rain do not stop it
  const wet = await scenario();
  wall(wet.world, "minecraft:oak_planks");
  rain(true);
  wet.world.topY.value = 60; // nothing above the cells
  await pulses(wet.player);
  assert.equal(wet.world.counts.setType ?? 0, 0, "rain with sky access");
  const roof = await scenario();
  wall(roof.world, "minecraft:oak_planks");
  rain(true);
  roof.world.topY.value = 70; // a roof above
  await pulses(roof.player);
  assert.equal(roof.world.counts.setType, 1, "rain under a roof");
  const stopped = await scenario();
  wall(stopped.world, "minecraft:oak_planks");
  rain(true);
  rain(false);
  await pulses(stopped.player);
  assert.equal(stopped.world.counts.setType, 1, "rain over");
  const nether = await scenario();
  wall(nether.world, "minecraft:oak_planks");
  rain(true, "minecraft:nether");
  await pulses(nether.player);
  assert.equal(nether.world.counts.setType, 1, "rain in another dimension");
  console.log("ok rain gate");
}
{ // a waterlogged flammable block does not burn
  const { world, player } = await scenario();
  wall(world, "minecraft:oak_slab", { waterlogged: true });
  await pulses(player, 2);
  assert.equal(world.counts.setType ?? 0, 0);
}
{ // waterlogged hit cell: no fire
  const { world, player } = await scenario();
  wall(world, "minecraft:oak_planks");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) world.set(x, y, 1, "minecraft:air", { waterlogged: true });
  await pulses(player);
  assert.equal(world.counts.setType ?? 0, 0);
}
{ // extras: campfire and candles light, TNT is primed; lit ones are left alone; waterlogged candles stay out
  const camp = await scenario({ random: () => 0.99 }); // a failing roll: the extras never roll, they react at once
  wall(camp.world, "minecraft:campfire", { states: { extinguished: true } });
  await pulses(camp.player);
  assert.equal(camp.world.log.placed[0].states.extinguished, false);
  const lit = await scenario();
  wall(lit.world, "minecraft:soul_campfire", { states: { extinguished: false } });
  await pulses(lit.player, 2);
  assert.equal(lit.world.counts.setPermutation ?? 0, 0, "already lit");
  assert.equal(lit.world.counts.setType ?? 0, 0, "no fire placed next to a campfire");
  const candle = await scenario({ random: () => 0.99 });
  wall(candle.world, "minecraft:red_candle", { states: { lit: false } });
  await pulses(candle.player);
  assert.equal(candle.world.log.placed[0].states.lit, true);
  const wet = await scenario();
  wall(wet.world, "minecraft:candle", { states: { lit: false }, waterlogged: true });
  await pulses(wet.player, 2);
  assert.equal(wet.world.counts.setPermutation ?? 0, 0);
  const cake = await scenario({ random: () => 0.99 });
  wall(cake.world, "minecraft:candle_cake", { states: { lit: false } });
  await pulses(cake.player);
  assert.equal(cake.world.log.placed[0].states.lit, true, "candle cakes too, no roll");
  const soulCamp = await scenario({ random: () => 0.99 });
  wall(soulCamp.world, "minecraft:soul_campfire", { states: { extinguished: true } });
  await pulses(soulCamp.player);
  assert.equal(soulCamp.world.log.placed[0].states.extinguished, false, "soul campfire too");
  const tnt = await scenario({ random: () => 0.99 });
  wall(tnt.world, "minecraft:tnt");
  await pulses(tnt.player);
  assert.equal(tnt.world.counts.setType, 1);
  assert.equal(tnt.world.log.placed[0].typeId, "minecraft:air", "the block vanishes");
  assert.deepEqual(tnt.world.log.spawned.map((s) => s.id), ["minecraft:tnt"], "and primed TNT appears");
  const off = await scenario({ settings: { "okw:flamethrower_fire": false } });
  wall(off.world, "minecraft:tnt");
  await pulses(off.player);
  assert.equal(off.world.counts.setType ?? 0, 0, "the setting covers the extras");
  // the rain gate still holds for the extras (an instant reaction does not skip the gates)
  const wetTnt = await scenario({ random: () => 0.99 });
  wall(wetTnt.world, "minecraft:tnt");
  rain(true);
  wetTnt.world.topY.value = 60;
  await pulses(wetTnt.player);
  assert.equal(wetTnt.world.counts.setType ?? 0, 0, "no TNT primed in the rain");
  // an ordinary flammable block still rolls: a failing roll lights nothing
  const planks = await scenario({ random: () => 0.99 });
  wall(planks.world, "minecraft:oak_planks");
  await pulses(planks.player, 2);
  assert.equal(planks.world.counts.setType ?? 0, 0, "planks still go through the roll");
  console.log("ok campfire, candle, TNT extras react at once");
}
{ // custom blocks by tag; untagged custom blocks never catch
  const wood = await scenario();
  wall(wood.world, "mod:log", { tags: ["log"] });
  await pulses(wood.player);
  assert.equal(wood.world.counts.setType, 1);
  const rock = await scenario();
  wall(rock.world, "mod:rock", { tags: ["stone"] });
  await pulses(rock.player, 2);
  assert.equal(rock.world.counts.setType ?? 0, 0);
}
{ // difficulty feeds the roll: odds 5 on Hard (checkChance 0.02) vs the rng value just above a pulse chance
  const { pulseChance } = await import("../overkill_weapons_bp/scripts/flame_rules.js");
  const edge = pulseChance(5, 3);
  const hit = await scenario({ difficulty: "Hard", random: () => edge - 1e-9 });
  wall(hit.world, "minecraft:oak_planks");
  await pulses(hit.player);
  assert.equal(hit.world.counts.setType, 1);
  const miss = await scenario({ difficulty: "Hard", random: () => edge + 1e-9 });
  wall(miss.world, "minecraft:oak_planks");
  await pulses(miss.player);
  assert.equal(miss.world.counts.setType ?? 0, 0);
}
{ // reach 4: a wall 4 blocks away lights, a wall at 5 is out of reach
  const near = await scenario();
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) near.world.set(x, y, 4, "minecraft:oak_planks");
  await pulses(near.player);
  assert.equal(near.world.counts.setType, 1, "planks 4 blocks away light (the ray range is 4 from the muzzle)");
  assert.equal(near.world.log.placed[0].z, 3);
  const out = await scenario();
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) out.world.set(x, y, 5, "minecraft:oak_planks");
  await pulses(out.player, 3);
  assert.equal(out.world.counts.setType ?? 0, 0, "planks 5 blocks away do not");
  console.log("ok block reach is 4");
}
{ // rays pass through fire: a fire block in front of the target no longer stops the ray; plants still do
  const burning = await scenario();
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) burning.world.set(x, y, 1, "minecraft:fire");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) burning.world.set(x, y, 3, "minecraft:oak_planks");
  await pulses(burning.player);
  assert.equal(burning.world.counts.setType, 1, "the planks behind the fire get their roll");
  assert.equal(burning.world.log.placed[0].z, 2, "fire goes into the air cell in front of the planks, behind the old fire");
  assert.ok(burning.world.log.placed.every((p) => p.typeId === "minecraft:fire"));
  assert.ok(burning.world.counts.getBlockFromRay <= 3 + 3 + 1, "bounded: at most one behind-fire ray per ray, plus the jet ray");
  const soul = await scenario();
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) soul.world.set(x, y, 1, "minecraft:soul_fire");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) soul.world.set(x, y, 3, "minecraft:oak_planks");
  await pulses(soul.player);
  assert.equal(soul.world.counts.setType, 1, "soul fire is passed too");
  const grass = await scenario(); // a plant in front of the target stops the ray and rolls as before
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) grass.world.set(x, y, 2, "minecraft:short_grass");
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) grass.world.set(x, y, 3, "minecraft:oak_planks");
  await pulses(grass.player);
  assert.equal(grass.world.log.placed[0].z, 2, "the grass cell itself burns");
  assert.equal(grass.world.log.placed[0].typeId, "minecraft:fire");
  const nothing = await scenario(); // fire with nothing behind it
  wall(nothing.world, "minecraft:fire");
  await pulses(nothing.player, 2);
  assert.equal(nothing.world.counts.setType ?? 0, 0);
  console.log("ok rays pass through fire");
}
{ // never fire right next to the user: the cell centre must be 1.5 blocks from the body segment feet..head
  const stand = async (typeId, extra, z) => {
    const s = await scenario({ random: () => 0 });
    s.player.location = { x: 0.5, y: 64, z: 0.5 }; // block centre, as a real player stands
    for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) s.world.set(x, y, z, typeId, extra);
    await pulses(s.player, 2);
    return s;
  };
  const close = await stand("minecraft:oak_planks", {}, 2); // the cell in front (z = 1) is 1 block from the body
  assert.equal(close.world.counts.setType ?? 0, 0, "no fire in the cell beside the user");
  const apart = await stand("minecraft:oak_planks", {}, 3); // the cell (z = 2) is 2 blocks away
  assert.equal(apart.world.counts.setType, 1, "2 blocks away is fine");
  const nearCamp = await stand("minecraft:campfire", { states: { extinguished: true } }, 1);
  assert.equal(nearCamp.world.counts.setPermutation ?? 0, 0, "a campfire right at the user stays out");
  const farCamp = await stand("minecraft:campfire", { states: { extinguished: true } }, 3);
  assert.equal(farCamp.world.counts.setPermutation, 1, "a campfire 3 blocks away lights");
  const nearTnt = await stand("minecraft:tnt", {}, 1);
  assert.equal(nearTnt.world.counts.setType ?? 0, 0, "TNT beside the user is not primed");
  const nearGrass = await scenario({ random: () => 0 }); // a plant is its own cell: the same rule
  nearGrass.player.location = { x: 0.5, y: 64, z: 0.5 };
  nearGrass.world.set(0, 65, 1, "minecraft:short_grass");
  await pulses(nearGrass.player, 2);
  assert.equal(nearGrass.world.counts.setType ?? 0, 0, "grass beside the user does not burn");
  console.log("ok no fire beside the user");
}
console.log("ok ignite glue");
