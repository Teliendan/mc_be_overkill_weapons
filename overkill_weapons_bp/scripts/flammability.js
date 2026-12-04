// What the Flamethrower can set on fire (pure, no engine API; tested in tests/ignite_rules.mjs).
// Source: minecraft.wiki "Fire", table of ignite odds ("Ignite" column, the value vanilla fire reads next to a block;
// Bedrock column where it differs), read 2026-12-04, game 1.26.65. 2.8.0 cannot read flammability, so vanilla blocks
// are listed here; custom blocks count by tags (wood/log, leaves), else non-flammable.

const WOOD = "(?:oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak)";
const WOOD_BLOCK = new RegExp(`^(?:stripped_)?${WOOD}_(?:log|wood)$`);
const WOOD_BUILD = new RegExp(`^(?:${WOOD}|bamboo)_(?:planks|slab|double_slab|stairs|fence|fence_gate)$`);
const LEAVES = /_leaves(?:_flowered)?$/;
const WOOL = /^(?:[a-z_]+_)?wool(?:_(?:slab|double_slab|stairs))?$/;
const CARPET = /^(?:[a-z_]+_)?carpet$/;

// Exact ids: ignite odds (vanilla ids; block-only ids such as tallgrass are the Bedrock block names).
const EXACT = new Map();
const add = (odds, ids) => { for (const id of ids) EXACT.set(id, odds); };
add(5, ["bamboo_block", "stripped_bamboo_block", "coal_block", "bamboo_mosaic", "bamboo_mosaic_slab", "bamboo_mosaic_stairs",
  "composter", "beehive", "mangrove_roots", "planks", "wooden_slab", "double_wooden_slab",
  "pale_moss_block", "pale_moss_carpet", "pale_hanging_moss"]);
add(15, ["tnt", "vine", "glow_lichen", "cave_vines", "cave_vines_body_with_berries", "cave_vines_head_with_berries"]);
add(30, ["bookshelf", "chiseled_bookshelf", "lectern", "bee_nest", "hanging_roots", "azalea", "flowering_azalea",
  "dried_kelp_block", "sweet_berry_bush",
  // one-block flowers (Bedrock 30)
  "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "oxeye_daisy", "cornflower", "lily_of_the_valley",
  "red_tulip", "orange_tulip", "white_tulip", "pink_tulip", "wither_rose", "torchflower", "yellow_flower", "red_flower"]);
add(60, ["hay_block", "bamboo", "bamboo_sapling", "scaffolding",
  // grass and two-block flowers
  "short_grass", "tallgrass", "tall_grass", "fern", "large_fern", "deadbush", "double_plant", "sunflower", "lilac",
  "rose_bush", "peony", "short_dry_grass", "tall_dry_grass", "leaf_litter", "pink_petals", "wildflowers",
  "small_dripleaf_block", "big_dripleaf", "spore_blossom"]);
// Moss (non-pale) is not flammable in vanilla: the carpet pattern must not catch it.
add(0, ["moss_carpet"]);

// Blocks a flame replaces by itself (passable plants): the fire goes into their own cell.
const PLANTS = new Set(["vine", "glow_lichen", "hanging_roots", "pale_hanging_moss", "pale_moss_carpet",
  "sweet_berry_bush", "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "oxeye_daisy", "cornflower",
  "lily_of_the_valley", "red_tulip", "orange_tulip", "white_tulip", "pink_tulip", "wither_rose", "torchflower",
  "yellow_flower", "red_flower", "short_grass", "tallgrass", "tall_grass", "fern", "large_fern", "deadbush",
  "double_plant", "sunflower", "lilac", "rose_bush", "peony", "short_dry_grass", "tall_dry_grass", "leaf_litter",
  "pink_petals", "wildflowers", "bamboo_sapling", "spore_blossom"]);

// Infiniburn blocks (tag infiniburn_*): vanilla fire stays on them forever, flint and steel lights them. Only their
// top face lights (owner D2). Soul sand and soul soil take soul fire.
const INFINIBURN = new Map([
  ["netherrack", "minecraft:fire"], ["magma", "minecraft:fire"],
  ["soul_sand", "minecraft:soul_fire"], ["soul_soil", "minecraft:soul_fire"],
]);
// Odds for blocks that are not in vanilla's flammable table (infiniburn tops, extras): about one second of aim.
export const EXTRA_ODDS = 60;

const CANDLE = /^(?:[a-z_]+_)?candle(?:_cake)?$/;

// Ignite odds of a vanilla short name (without "minecraft:"), 0 = not flammable.
export function vanillaOdds(name) {
  const exact = EXACT.get(name);
  if (exact !== undefined) return exact;
  if (WOOD_BLOCK.test(name) || WOOD_BUILD.test(name)) return 5;
  if (LEAVES.test(name) || WOOL.test(name)) return 30;
  if (CARPET.test(name)) return 30;
  return 0;
}

// Custom blocks: by tag (owner: wood/log -> wood odds, leaves -> leaves odds), else non-flammable.
export function tagOdds(hasTag) {
  if (hasTag("wood") || hasTag("log")) return 5;
  if (hasTag("leaves")) return 30;
  return 0;
}

// What the flame does to a block:
//   undefined                       nothing (stone, dirt, ...)
//   { kind: "flammable", odds }     fire goes into the air cell on the hit face
//   { kind: "plant", odds }         the plant is replaced by fire in its own cell
//   { kind: "infiniburn", odds, fire }  fire on the top face only
//   { kind: "campfire" | "candle" | "tnt", odds }  flint-and-steel extras (owner D8)
// `hasTag(tag)` is only called for non-vanilla ids. Results are cached per type (a few hundred ids at most).
const cache = new Map();
export function describeBlock(typeId, hasTag) {
  let found = cache.get(typeId);
  if (found !== undefined || cache.has(typeId)) return found;
  found = classify(typeId, hasTag);
  cache.set(typeId, found);
  return found;
}

function classify(typeId, hasTag) {
  if (!typeId.startsWith("minecraft:")) {
    const odds = tagOdds(hasTag);
    return odds ? { kind: "flammable", odds } : undefined;
  }
  const name = typeId.slice(10);
  if (name === "tnt") return { kind: "tnt", odds: EXACT.get("tnt") };
  if (name === "campfire" || name === "soul_campfire") return { kind: "campfire", odds: EXTRA_ODDS };
  if (CANDLE.test(name)) return { kind: "candle", odds: EXTRA_ODDS };
  const fire = INFINIBURN.get(name);
  if (fire) return { kind: "infiniburn", odds: EXTRA_ODDS, fire };
  const odds = vanillaOdds(name);
  if (!odds) return undefined;
  return { kind: PLANTS.has(name) ? "plant" : "flammable", odds };
}

// Vanilla passable plant that a flame replaces (cell test for fire placement).
export const isPlant = (typeId) => typeId.startsWith("minecraft:") && PLANTS.has(typeId.slice(10));

export function forgetCache() { cache.clear(); }

// For the test against the vanilla id lists.
export const TABLE = { EXACT, PLANTS, INFINIBURN };
