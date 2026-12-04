// Ignition rules: the odds table against the vanilla id lists, the vanilla roll numbers, gating.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  checkChance, pulseChance, rollIgnite, fireAllowed, cellAllowsFire, fireTargetKind, SPEED, CHECKS_PER_PULSE,
} from "../overkill_weapons_bp/scripts/flame_rules.js";
import { describeBlock, vanillaOdds, tagOdds, TABLE, EXTRA_ODDS, isPlant } from "../overkill_weapons_bp/scripts/flammability.js";

const root = new URL("../../../", import.meta.url);
const itemIds = new Set(readFileSync(new URL(".claude/skills/bedrock-lookup/reference/vanilla_item_ids.txt", root), "utf8").split(/\r?\n/).filter(Boolean).map((id) => id.replace("minecraft:", "")));
const blocksJson = readFileSync(new URL("reference/vanilla/current/resource_packs/vanilla/blocks.json", root), "utf8");
const blockIds = new Set([...blocksJson.matchAll(/^\s{1,4}"([a-z_0-9]+)"\s*:\s*\{/gm)].map((m) => m[1]));
// Bedrock block names with no item id and no blocks.json row; named in the wiki fire table / Bedrock block list.
const BLOCK_ONLY = new Set(["cave_vines", "cave_vines_body_with_berries", "cave_vines_head_with_berries", "double_plant", "small_dripleaf_block"]);
const known = (name) => itemIds.has(name) || blockIds.has(name) || BLOCK_ONLY.has(name);

{ // the vanilla roll: k = floor((odds + 40 + 7 x difficulty) / 30), chance (k + 1) / 100
  assert.equal(SPEED, 1);
  assert.equal(CHECKS_PER_PULSE, 5);
  assert.equal(checkChance(5, 2), 0.02, "planks on Normal");
  assert.equal(checkChance(30, 2), 0.03, "wool/leaves on Normal");
  assert.equal(checkChance(60, 2), 0.04, "grass on Normal");
  assert.equal(checkChance(60, 3), 0.05, "Hard: 121 / 30 = 4");
  assert.equal(checkChance(5, 0), 0.02, "Peaceful");
  assert.equal(checkChance(60, 2, 2), 0.08, "the speed multiplier scales the chance");
  assert.ok(Math.abs(pulseChance(5, 2) - (1 - 0.98 ** 5)) < 1e-12);
  // feel: planks ~2-3 s of steady aim (4 pulses/s), grass ~1 s, a tap (1 pulse) rarely lights planks
  const seconds = (odds) => 1 / pulseChance(odds, 2) / 4;
  assert.ok(seconds(5) > 2 && seconds(5) < 3, `planks mean ${seconds(5)} s`);
  assert.ok(seconds(60) < 1.5, `grass mean ${seconds(60)} s`);
  assert.ok(pulseChance(5, 2) < 0.12, "a tap rarely lights planks");
  assert.equal(rollIgnite(5, 2, () => 0), true);
  assert.equal(rollIgnite(5, 2, () => 0.999), false);
  // seeded distribution: 20000 pulses land near the formula
  let seed = 12345;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  let hits = 0;
  for (let i = 0; i < 20000; i++) if (rollIgnite(5, 2, rng)) hits++;
  assert.ok(Math.abs(hits / 20000 - pulseChance(5, 2)) < 0.01, `seeded rate ${hits / 20000}`);
  console.log("ok vanilla roll numbers");
}
{ // table values from the wiki (ignite odds): spot checks per group
  const odds = (id) => vanillaOdds(id);
  for (const id of ["oak_log", "stripped_birch_wood", "pale_oak_log", "oak_planks", "cherry_slab", "spruce_stairs", "jungle_fence", "dark_oak_fence_gate", "bamboo_planks", "bamboo_block", "coal_block", "composter", "beehive"]) assert.equal(odds(id), 5, id);
  for (const id of ["tnt", "vine", "glow_lichen"]) assert.equal(odds(id), 15, id);
  for (const id of ["oak_leaves", "azalea_leaves_flowered", "white_wool", "black_wool_slab", "bookshelf", "lectern", "red_carpet", "poppy", "azalea", "dried_kelp_block"]) assert.equal(odds(id), 30, id);
  for (const id of ["hay_block", "short_grass", "tall_grass", "fern", "sunflower", "bamboo", "scaffolding", "leaf_litter"]) assert.equal(odds(id), 60, id);
  assert.equal(odds("pale_moss_carpet"), 5);
  assert.equal(odds("moss_carpet"), 0, "plain moss does not burn");
  for (const id of ["stone", "dirt", "grass_block", "cobblestone", "crimson_planks", "warped_slab", "crimson_stem", "stone_slab", "oak_door", "oak_sign", "chest", "crafting_table", "oak_button", "netherrack"]) assert.equal(odds(id), 0, `${id} is not flammable`);
  console.log("ok odds table spot checks");
}
{ // every explicit id exists in the vanilla lists; pattern groups only match real, non-nether wood ids
  for (const id of TABLE.EXACT.keys()) assert.ok(known(id), `table id ${id} is not in the vanilla item or block lists`);
  for (const id of TABLE.PLANTS) assert.ok(known(id) && vanillaOdds(id) > 0, `plant ${id}`);
  for (const id of TABLE.INFINIBURN.keys()) assert.ok(known(id), id);
  const flammable = [...itemIds].filter((id) => vanillaOdds(id) > 0);
  assert.ok(flammable.length > 120, `${flammable.length} flammable ids found`);
  for (const id of flammable) assert.ok(!/crimson|warped/.test(id), `${id}: nether wood is not flammable`);
  // nothing that looks like a stone or metal block matches a pattern by accident
  for (const id of itemIds) {
    if (/^(?:[a-z_]+_)?(?:stone|cobblestone|brick|copper|deepslate|sandstone|quartz|prismarine|purpur|blackstone|tuff|granite|diorite|andesite)[a-z_]*$/.test(id) && !/wool|carpet|plank|leaves/.test(id)) assert.equal(vanillaOdds(id), 0, id);
  }
  // wood-family ids present in the vanilla list are all caught
  for (const id of itemIds) {
    if (/^(?:stripped_)?(?:oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak)_(?:log|wood)$/.test(id)) assert.equal(vanillaOdds(id), 5, id);
    if (/_wool$/.test(id) || /_leaves$/.test(id)) assert.equal(vanillaOdds(id), 30, id);
  }
  console.log(`ok table ids exist in the vanilla lists (${flammable.length} flammable ids matched)`);
}
{ // describeBlock: kinds, custom blocks by tag, extras, infiniburn
  const none = () => false;
  assert.deepEqual(describeBlock("minecraft:oak_planks", none), { kind: "flammable", odds: 5 });
  assert.deepEqual(describeBlock("minecraft:short_grass", none), { kind: "plant", odds: 60 });
  assert.equal(describeBlock("minecraft:stone", none), undefined);
  assert.deepEqual(describeBlock("minecraft:netherrack", none), { kind: "infiniburn", odds: EXTRA_ODDS, fire: "minecraft:fire" });
  assert.equal(describeBlock("minecraft:soul_sand", none).fire, "minecraft:soul_fire");
  assert.equal(describeBlock("minecraft:soul_soil", none).fire, "minecraft:soul_fire");
  assert.equal(describeBlock("minecraft:magma", none).kind, "infiniburn");
  assert.equal(describeBlock("minecraft:campfire", none).kind, "campfire");
  assert.equal(describeBlock("minecraft:soul_campfire", none).kind, "campfire");
  assert.equal(describeBlock("minecraft:candle", none).kind, "candle");
  assert.equal(describeBlock("minecraft:red_candle", none).kind, "candle");
  assert.equal(describeBlock("minecraft:candle_cake", none).kind, "candle");
  assert.deepEqual(describeBlock("minecraft:tnt", none), { kind: "tnt", odds: 15 });
  assert.equal(describeBlock("mod:plank", (t) => t === "wood").odds, 5);
  assert.equal(describeBlock("mod:log", (t) => t === "log").odds, 5);
  assert.equal(describeBlock("mod:leaf", (t) => t === "leaves").odds, 30);
  assert.equal(describeBlock("mod:rock", (t) => t === "stone"), undefined);
  assert.equal(tagOdds(() => false), 0);
  assert.equal(isPlant("minecraft:poppy"), true);
  assert.equal(isPlant("minecraft:oak_planks"), false);
  assert.equal(isPlant("mod:poppy"), false);
  console.log("ok block descriptions");
}
{ // gating
  const on = { setting: true, gameMode: "Survival", doFireTick: true };
  assert.equal(fireAllowed(on), true);
  assert.equal(fireAllowed({ ...on, setting: undefined }), true, "default on");
  assert.equal(fireAllowed({ ...on, setting: false }), false);
  assert.equal(fireAllowed({ ...on, gameMode: "Adventure" }), false);
  assert.equal(fireAllowed({ ...on, gameMode: "Creative" }), true);
  assert.equal(fireAllowed({ ...on, doFireTick: false }), false);
  assert.equal(cellAllowsFire({ liquid: false, waterlogged: false, raining: false, skyAccess: true }), true);
  assert.equal(cellAllowsFire({ liquid: true }), false);
  assert.equal(cellAllowsFire({ waterlogged: true }), false);
  assert.equal(cellAllowsFire({ raining: true, skyAccess: true }), false);
  assert.equal(cellAllowsFire({ raining: true, skyAccess: false }), true, "roof over the cell");
  assert.equal(fireTargetKind("minecraft:air", false), "place");
  assert.equal(fireTargetKind("minecraft:short_grass", true), "replace");
  assert.equal(fireTargetKind("minecraft:stone", false), "none");
  console.log("ok gating");
}
console.log("ok ignite rules");
