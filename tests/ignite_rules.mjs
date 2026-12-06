// Ignition rules (design weapons.md, Ignition): one uniform chance per hit, hit kinds (no block is replaced), soul fire, the
// face-cell test, gating.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  IGNITE_CHANCE, rollIgnite, hitKind, fireFor, faceTakesFire, needsRoll, INSTANT_KINDS, FIRE, SOUL_FIRE,
  fireAllowed, cellAllowsFire, cellTakesFire, PULSE_TICKS,
} from "../overkill_weapons_bp/scripts/flame_rules.js";

const root = new URL("../../../", import.meta.url);
const itemIds = new Set(readFileSync(new URL(".claude/skills/bedrock-lookup/reference/vanilla_item_ids.txt", root), "utf8").split(/\r?\n/).filter(Boolean).map((id) => id.replace("minecraft:", "")));
const blocksJson = readFileSync(new URL("reference/vanilla/current/resource_packs/vanilla/blocks.json", root), "utf8");
const blockIds = new Set([...blocksJson.matchAll(/^\s{1,4}"([a-z_0-9]+)"\s*:\s*\{/gm)].map((m) => m[1]));
const known = (name) => itemIds.has(name) || blockIds.has(name);

{ // one chance for every block (owner 2026-12-06: 0.25 caught too often): about 1.7 s of steady aim on one block, a tap
  // lights about 1 time in 7
  assert.equal(IGNITE_CHANCE, 0.15);
  const pulsesPerSecond = 20 / PULSE_TICKS;
  const meanSeconds = 1 / IGNITE_CHANCE / pulsesPerSecond;
  assert.ok(meanSeconds >= 1.5 && meanSeconds <= 1.8, `one block in the sights lights after ${meanSeconds} s on average`);
  const wall = (blocks) => 1 / (1 - (1 - IGNITE_CHANCE) ** blocks) / pulsesPerSecond;
  assert.ok(wall(3) > 0.6 && wall(3) < 0.7, `three blocks rolling: ${wall(3)} s`);
  assert.ok(IGNITE_CHANCE < 0.2, "a tap rarely lights");
  assert.equal(rollIgnite(() => 0), true);
  assert.equal(rollIgnite(() => IGNITE_CHANCE - 1e-9), true);
  assert.equal(rollIgnite(() => IGNITE_CHANCE), false);
  assert.equal(rollIgnite(() => 0.999), false);
  let seed = 12345;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  let hits = 0;
  for (let i = 0; i < 20000; i++) if (rollIgnite(rng)) hits++;
  assert.ok(Math.abs(hits / 20000 - IGNITE_CHANCE) < 0.01, `seeded rate ${hits / 20000}`);
  console.log("ok one uniform chance");
}
{ // hit kinds: extras, and everything else is a surface (stone, obsidian, netherrack, vanilla plants, any add-on block)
  assert.equal(hitKind("minecraft:tnt"), "tnt");
  for (const id of ["minecraft:campfire", "minecraft:soul_campfire"]) assert.equal(hitKind(id), "campfire", id);
  for (const id of ["minecraft:candle", "minecraft:red_candle", "minecraft:light_blue_candle", "minecraft:candle_cake", "minecraft:red_candle_cake"]) assert.equal(hitKind(id), "candle", id);
  for (const id of ["minecraft:short_grass", "minecraft:poppy", "minecraft:vine", "minecraft:tall_grass", "minecraft:pink_petals"]) assert.equal(hitKind(id), "surface", `${id}: no plant list, never replaced`);
  for (const id of ["minecraft:stone", "minecraft:obsidian", "minecraft:crying_obsidian", "minecraft:netherrack", "minecraft:soul_sand", "minecraft:oak_planks", "minecraft:oak_leaves", "minecraft:torch", "minecraft:oak_door"]) assert.equal(hitKind(id), "surface", id);
  for (const id of ["mod:elanor", "mod:candle", "mod:tnt", "mod:poppy", "mod:campfire"]) assert.equal(hitKind(id), "surface", `${id}: an add-on block is never an extra or a replaced plant`);
  assert.deepEqual(INSTANT_KINDS, ["campfire", "candle", "tnt"], "obsidian is no extra any more");
  for (const kind of INSTANT_KINDS) assert.equal(needsRoll(kind), false, kind);
  assert.equal(needsRoll("surface"), true);
  console.log("ok hit kinds");
}
{ // soul fire only on top of soul sand and soul soil; their sides and every other block take plain fire
  assert.equal(FIRE, "minecraft:fire");
  assert.equal(SOUL_FIRE, "minecraft:soul_fire");
  assert.equal(fireFor("minecraft:soul_sand", "Up"), SOUL_FIRE);
  assert.equal(fireFor("minecraft:soul_soil", "Up"), SOUL_FIRE);
  assert.equal(fireFor("minecraft:soul_sand", "North"), FIRE, "the side of soul sand: plain fire");
  assert.equal(fireFor("minecraft:soul_soil", "Down"), FIRE);
  for (const id of ["minecraft:netherrack", "minecraft:magma", "minecraft:stone", "mod:soul_sand"]) assert.equal(fireFor(id, "Up"), FIRE, id);
  for (const name of ["soul_sand", "soul_soil", "netherrack", "magma", "campfire", "soul_campfire", "candle", "tnt"]) assert.ok(known(name), name);
  console.log("ok soul fire");
}
{ // every face takes fire (the engine drops a side fire with nothing to burn: owner-verified 2026-12-06)
  for (const face of ["Up", "Down", "North", "South", "East", "West"]) assert.equal(faceTakesFire(face), true, face);
  assert.equal(faceTakesFire(undefined), false);
}
{ // gating
  const on = { setting: true, gameMode: "Survival", doFireTick: true };
  assert.equal(fireAllowed(on), true);
  assert.equal(fireAllowed({ ...on, setting: undefined }), true, "default on");
  assert.equal(fireAllowed({ ...on, setting: false }), false);
  assert.equal(fireAllowed({ ...on, gameMode: "Adventure" }), false);
  assert.equal(fireAllowed({ ...on, gameMode: "Spectator" }), false);
  assert.equal(fireAllowed({ ...on, gameMode: "Creative" }), true);
  assert.equal(fireAllowed({ ...on, doFireTick: false }), false);
  assert.equal(cellAllowsFire({ liquid: false, waterlogged: false, raining: false, skyAccess: true }), true);
  assert.equal(cellAllowsFire({ liquid: true }), false);
  assert.equal(cellAllowsFire({ waterlogged: true }), false);
  assert.equal(cellAllowsFire({ raining: true, skyAccess: true }), false);
  assert.equal(cellAllowsFire({ raining: true, skyAccess: false }), true, "roof over the cell");
  assert.equal(cellTakesFire("minecraft:air"), true);
  assert.equal(cellTakesFire("minecraft:short_grass"), false, "a plant in the face cell is never replaced");
  assert.equal(cellTakesFire("minecraft:stone"), false);
  assert.equal(cellTakesFire("minecraft:fire"), false, "a burning cell takes no second fire");
  assert.equal(cellTakesFire("mod:elanor"), false);
  console.log("ok gating");
}
console.log("ok ignite rules");
