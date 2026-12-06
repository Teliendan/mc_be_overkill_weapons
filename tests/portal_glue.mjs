// Obsidian through the real registration path: since 2026-12-06 obsidian is an ordinary block (design weapons.md, Ignition): a ray hit
// rolls the one ignition chance and puts a real fire into the air cell on the hit face, like flint and steel, so a Nether
// portal frame lights natively (owner-verified 2026-12-05; the mock does not simulate it). The gates hold; never a portal
// fill by script.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors, rain } from "./support/flame_scenario.mjs";

const OBSIDIAN = "minecraft:obsidian";
const typeAt = (world, x, y, z) => world.cells.get(`${x},${y},${z}`)?.typeId ?? "minecraft:air";
// An obsidian frame along x, opening's lower corner (x, y, z), `width` wide, `height` tall (corners included).
function frame(world, x, y, z, width, height) {
  for (let i = -1; i <= width; i++) { world.set(x + i, y - 1, z, OBSIDIAN); world.set(x + i, y + height, z, OBSIDIAN); }
  for (let yy = y; yy < y + height; yy++) { world.set(x - 1, yy, z, OBSIDIAN); world.set(x + width, yy, z, OBSIDIAN); }
}
// The player at the origin (eye 65.62) looks down 37 degrees along +z: the centre ray enters the opening of a frame at z = 2
// and hits the bottom bar's top face, block (0, 63, 2); its face cell is (0, 64, 2).
const DOWN_SOUTH = { x: 0, y: -0.6, z: 0.8 };
async function flame(s, pulses = 1) { startUse(s.player); await mock.advance(5 * pulses); stopUse(s.player); }
async function inFrame(options = {}) {
  const s = await scenario({ random: () => 0, ...options }); // a succeeding roll
  s.player.view = DOWN_SOUTH;
  frame(s.world, -1, 64, 2, 2, 3);
  return s;
}

{ // inside a frame: one real fire in the cell above the bottom bar; no portal block placed by script
  const s = await inFrame();
  await flame(s);
  assert.deepEqual(s.world.log.placed, [{ x: 0, y: 64, z: 2, typeId: "minecraft:fire" }]);
  assert.ok(!s.world.log.placed.some((p) => p.typeId === "minecraft:portal"), "the engine lights the portal, not the script");
  assert.equal(s.world.counts.fillBlocks ?? 0, 0);
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  console.log("ok fire in a frame's opening");
}
{ // obsidian rolls like any block: a failing roll places nothing
  const s = await inFrame({ random: () => 0.99 });
  await flame(s, 3);
  assert.equal(s.world.counts.setType ?? 0, 0);
}
{ // the next pulses: the rays pass through that fire and its cell is taken, so no cell gets a second fire; at most one per
  // pulse (the spinning side rays may reach other obsidian faces while the portal stays dark, as in this mock)
  const s = await inFrame();
  await flame(s, 4);
  const cells = s.world.log.placed.map((p) => `${p.x},${p.y},${p.z}`);
  assert.equal(new Set(cells).size, cells.length, `no cell twice: ${cells}`);
  assert.ok(cells.length <= 4, "at most one fire per pulse");
  assert.ok(s.world.log.placed.every((p) => p.typeId === "minecraft:fire"), "only fire");
  console.log(`ok no cell lit twice (${cells.length} fires in 4 pulses)`);
}
{ // any face of any obsidian, as flint and steel: a wall's front face, also in the End (no portal can light there)
  const wall = await scenario();
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) wall.world.set(x, y, 2, OBSIDIAN);
  await flame(wall);
  assert.deepEqual(wall.world.log.placed, [{ x: 0, y: 65, z: 1, typeId: "minecraft:fire" }], "the air cell in front of the wall");
  const end = await inFrame();
  end.world.dimension.id = "minecraft:the_end";
  await flame(end);
  assert.equal(end.world.counts.setType, 1, "the End: fire like flint and steel");
  const crying = await scenario(); // crying obsidian is no frame block, but any block takes fire now
  for (let x = -1; x <= 1; x++) for (let y = 64; y <= 66; y++) crying.world.set(x, y, 2, "minecraft:crying_obsidian");
  await flame(crying);
  assert.deepEqual(crying.world.log.placed, [{ x: 0, y: 65, z: 1, typeId: "minecraft:fire" }]);
  console.log("ok any obsidian face, the End too, crying obsidian like any block");
}
{ // the face cell must be free: a block or water there takes no fire (the rays see through water, the fire does not); a
  // plant in front stops the ray itself and takes the fire in front of it, as everywhere
  for (const id of ["minecraft:stone", "minecraft:water"]) {
    const s = await inFrame();
    s.world.set(0, 64, 2, id);
    await flame(s, 2);
    assert.ok(!s.world.log.placed.some((p) => p.x === 0 && p.y === 64 && p.z === 2), id);
    assert.ok(!s.world.log.placed.some((p) => p.typeId === "minecraft:fire" && p.y === 64 && p.z === 2 && p.x === 0), id);
  }
  const wet = await inFrame();
  wet.world.set(0, 64, 2, "minecraft:air", { waterlogged: true });
  await flame(wet, 2);
  assert.equal(typeAt(wet.world, 0, 64, 2), "minecraft:air", "waterlogged cell");
  console.log("ok occupied and water cells take no fire");
}
{ // the gates: setting off, doFireTick off, Adventure, rain on the cell, right beside the user
  for (const [name, options, tweak] of [
    ["setting off", { settings: { "okw:flamethrower_fire": false } }, () => {}],
    ["doFireTick false", { rules: { doFireTick: false, pvp: true } }, () => {}],
    ["Adventure", { gameMode: "Adventure" }, () => {}],
    ["rain", {}, (s) => { rain(true); s.world.topY.value = 60; }],
  ]) {
    const s = await inFrame(options);
    tweak(s);
    await flame(s, 2);
    assert.equal(s.world.counts.setType ?? 0, 0, name);
  }
  const roof = await inFrame();
  rain(true);
  roof.world.topY.value = 80; // rain, but a roof over the frame
  await flame(roof);
  assert.equal(roof.world.counts.setType, 1, "rain under a roof");
  const close = await scenario(); // a frame right in front: the opening cell is beside the body
  close.player.location = { x: 0.5, y: 64, z: 0.5 };
  close.player.view = { x: 0, y: -0.94, z: 0.34 };
  frame(close.world, -1, 64, 1, 2, 3);
  await flame(close, 2);
  assert.equal(close.world.counts.setType ?? 0, 0, "the cell is beside the user");
  console.log("ok gates: setting, doFireTick, Adventure, rain, beside the user");
}
console.log("ok portal glue");
