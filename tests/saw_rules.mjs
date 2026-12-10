// Pure chainsaw rules: cuttable rule (tag cases), cut timer and reset, mob cone, pvp, Adventure, cadence.
import assert from "node:assert/strict";
import {
  cuttable, newAim, aimAt, clearAim, mobPulse, bodyInCone, inCone, canHurt, aimedTarget, EXCLUDED_TYPES, EXCLUDED_FAMILIES,
  CUT_TAG, LEAVES_TAG, SWORD_TAG, CUT_TAGS, EXTRA_CUT_IDS, CUT_TICKS, PULSE_TICKS, DAMAGE, MOB_EVERY, QUERY_CAP, QUERY_SCAN, CONE_COS, CONE_PAD, coneRange, coneQuery, VANILLA_REACH, reachFor,
} from "../overkill_weapons_bp/scripts/saw_rules.js";

const block = (typeId, tags = [], extra = {}) => ({ typeId, isLiquid: false, gameMode: "Survival", hasTag: (t) => tags.includes(t), ...extra });

{ // cuttable: the axe tag, the leaves tag, the (empty) extra id list, nothing else
  assert.equal(CUT_TAG, "minecraft:is_axe_item_destructible");
  assert.equal(cuttable(block("minecraft:oak_planks", [CUT_TAG, "wood"])), true);
  assert.equal(cuttable(block("minecraft:chest", [CUT_TAG, "not_feature_replaceable"])), true, "chests too");
  assert.equal(cuttable(block("lothlorien:mallorn_log", [CUT_TAG, "log", "wood"])), true, "custom wood by the same tag");
  assert.equal(cuttable(block("minecraft:dirt", ["dirt"])), false);
  assert.equal(cuttable(block("minecraft:stone", ["stone", "minecraft:is_pickaxe_item_destructible"])), false);
  assert.equal(cuttable(block("custom:hoe_block", ["minecraft:is_hoe_item_destructible"])), false, "the hoe tag (wider than leaves) is not the rule");
  // leaves (owner 2026-12-05): vanilla's leaves tag, read from the 1.26.50+ tree features' may_replace
  assert.equal(LEAVES_TAG, "minecraft:leaves");
  assert.deepEqual([...CUT_TAGS], [CUT_TAG, LEAVES_TAG, SWORD_TAG]);
  // cobwebs by the sword tag (its only vanilla member, minecraft.wiki); vines and glow lichen carry the axe tag
  assert.equal(SWORD_TAG, "minecraft:is_sword_item_destructible");
  assert.equal(cuttable(block("minecraft:web", [SWORD_TAG, "minecraft:is_shears_item_destructible"])), true, "cobweb");
  assert.equal(cuttable(block("othermod:spider_silk", [SWORD_TAG])), true, "another add-on's cobweb by the same tag");
  assert.equal(cuttable(block("custom:wool_like", ["minecraft:is_shears_item_destructible"])), false, "the shears tag alone is not the rule");
  assert.equal(cuttable(block("minecraft:vine", [CUT_TAG])), true, "vine by the axe tag");
  assert.equal(cuttable(block("minecraft:glow_lichen", [CUT_TAG])), true, "glow lichen by the axe tag");
  for (const id of ["weeping_vines", "twisting_vines", "cave_vines", "cave_vines_body_with_berries", "cave_vines_head_with_berries"].map((v) => `minecraft:${v}`)) {
    assert.equal(cuttable(block(id, [])), true, `${id}: untagged, cut by the owner's id exception`);
  }
  assert.equal(cuttable(block("othermod:hanging_vines", [])), false, "another add-on's untagged vines are not cut");
  for (const id of ["minecraft:short_grass", "minecraft:fern", "minecraft:poppy", "minecraft:white_wool", "minecraft:torch"]) {
    assert.equal(cuttable(block(id, [])), false, `${id} is not cut`);
  }
  for (const id of ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "azalea"].map((w) => `minecraft:${w}_leaves`).concat("minecraft:azalea_leaves_flowered", "lothlorien:mallorn_leaves")) {
    assert.equal(cuttable(block(id, [LEAVES_TAG, "minecraft:is_hoe_item_destructible"])), true, `${id} is cut by its leaves tag`);
  }
  assert.equal(cuttable(block("minecraft:leaf_litter", ["minecraft:is_hoe_item_destructible"])), false, "leaf litter is not leaves");
  assert.equal(cuttable(block("minecraft:oak_leaves", [LEAVES_TAG], { gameMode: "Adventure" })), false, "Adventure cannot cut leaves either");
  assert.equal(cuttable(block("custom:leaves_lookalike", ["leaves"])), false, "the bare `leaves` tag is not vanilla's");
  // extra ids: exactly the five untagged hanging vines; Adventure still wins
  assert.equal(EXTRA_CUT_IDS.size, 5, "only the untagged hanging vines are listed");
  assert.equal(cuttable(block("minecraft:weeping_vines", [], { gameMode: "Adventure" })), false, "Adventure still wins");
  assert.equal(cuttable(block("custom:wood_lookalike", ["wood", "log"])), false, "wood or log alone is not the rule");
  assert.equal(cuttable(block("minecraft:oak_planks", [CUT_TAG], { isLiquid: true })), false, "never a liquid");
  assert.equal(cuttable(block("minecraft:air", [CUT_TAG])), false);
  assert.equal(cuttable(block("minecraft:oak_planks", [CUT_TAG], { gameMode: "Adventure" })), false, "Adventure cannot cut");
  console.log("ok cuttable rule");
}
{ // timer: the first pulse that sees the block is tick 0; the cut comes CUT_TICKS (6 ticks = 0.3 s) later; another block
  // restarts; a lost target resets; one cut at a time
  assert.equal(CUT_TICKS, 6);
  assert.equal(PULSE_TICKS, 2);
  const aim = newAim();
  const results = [];
  for (let i = 0; i < 4; i++) results.push(aimAt(aim, 1, 64, 2));
  assert.deepEqual(results, [false, false, false, true], "first sight + 3 pulses (6 ticks) then cut");
  assert.equal(aimAt(aim, 1, 64, 2), false, "after a cut the count starts over");
  const other = newAim();
  for (let i = 0; i < 3; i++) aimAt(other, 1, 64, 2); // 4 ticks in
  assert.equal(aimAt(other, 2, 64, 2), false, "a new target resets the timer");
  for (let i = 0; i < 2; i++) assert.equal(aimAt(other, 2, 64, 2), false);
  assert.equal(aimAt(other, 2, 64, 2), true);
  const lost = newAim();
  for (let i = 0; i < 3; i++) aimAt(lost, 1, 64, 2);
  clearAim(lost);
  assert.equal(aimAt(lost, 1, 64, 2), false, "looking away resets");
  for (let i = 0; i < 2; i++) assert.equal(aimAt(lost, 1, 64, 2), false);
  assert.equal(aimAt(lost, 1, 64, 2), true);
  console.log("ok cut timer");
}
{ // mob cadence and numbers
  assert.deepEqual([0, 1, 4, 5, 6, 10].map(mobPulse), [true, false, false, true, false, true]);
  assert.equal(MOB_EVERY * PULSE_TICKS, 10, "every 10 ticks");
  assert.equal(DAMAGE, 8);
  assert.equal(QUERY_CAP, 4);
  assert.ok(EXCLUDED_TYPES.includes("minecraft:item") && EXCLUDED_TYPES.includes("minecraft:xp_orb"));
  assert.ok(EXCLUDED_FAMILIES.includes("projectile"));
  assert.equal(canHurt("minecraft:player", false), false);
  assert.equal(canHurt("minecraft:player", true), true);
  assert.equal(canHurt("minecraft:player", undefined), true);
  assert.equal(canHurt("minecraft:zombie", false), true);
}
{ // cone: 30 degrees, as long as the sword's reach (owner 2026-12-06), feet/middle/head points
  const origin = { x: 0, y: 65.6, z: 0 };
  const dir = { x: 0, y: 0, z: 1 };
  const range = coneRange(2.9);
  const at = (angle, dist) => ({ x: Math.sin((angle * Math.PI) / 180) * dist, y: origin.y, z: Math.cos((angle * Math.PI) / 180) * dist });
  assert.ok(Math.abs(CONE_COS - Math.cos(Math.PI / 6)) < 1e-12);
  assert.equal(range, 2.9 + CONE_PAD, "to the hitbox, as vanilla measures reach");
  assert.equal(inCone(origin, dir, at(29, 1.5), range), true);
  assert.equal(inCone(origin, dir, at(31, 1.5), range), false);
  assert.equal(inCone(origin, dir, at(0, range - 0.01), range), true);
  assert.equal(inCone(origin, dir, at(0, range + 0.01), range), false);
  assert.equal(inCone(origin, dir, at(180, 1.5), range), false);
  assert.equal(inCone(origin, dir, at(90, 0.5), range), true, "point blank");
  assert.ok(bodyInCone(origin, dir, { x: 0, y: 64, z: 1.5 }, { x: 0, y: 65.6, z: 1.5 }, range), "melee-range zombie below the aim line");
  assert.equal(bodyInCone(origin, dir, { x: 2.5, y: 64, z: 1 }, { x: 2.5, y: 65.6, z: 1 }, range), undefined);
  // A line of zombies straight ahead: all within the sword's reach are in the cone (the owner's four-at-once kill).
  for (const z of [1, 1.8, 2.6, 3.1]) assert.ok(bodyInCone(origin, dir, { x: 0, y: 64, z }, { x: 0, y: 65.6, z }, range), `zombie at ${z}`);
  assert.equal(bodyInCone(origin, dir, { x: 0, y: 64, z: 3.6 }, { x: 0, y: 65.6, z: 3.6 }, range), undefined, "past the reach");
  assert.ok(bodyInCone(origin, dir, { x: 0, y: 64, z: 5.5 }, { x: 0, y: 65.6, z: 5.5 }, coneRange(5.6)), "Creative reach");
  // The query sphere holds the feet of every mob whose body point is in the cone, for every reach.
  for (const reach of [2.9, 5.6, 7]) {
    const r = coneRange(reach);
    const q = coneQuery(origin, dir, r, { location: { x: 0, y: 0, z: 0 } });
    for (let angle = -30; angle <= 30; angle += 5) for (let d = 0; d <= r; d += 0.1) for (const lift of [0, 0.8, 1.6]) {
      const p = at(angle, d);
      const feet = { x: p.x, y: p.y - lift, z: p.z };
      const dist = Math.hypot(feet.x - q.location.x, feet.y - q.location.y, feet.z - q.location.z);
      assert.ok(dist <= q.maxDistance, `reach ${reach}: feet at ${angle} deg, ${d.toFixed(1)} blocks, ${lift} below`);
    }
  }
  assert.ok(QUERY_SCAN >= QUERY_CAP);
  console.log("ok mob rules");
}
{ // vanilla Bedrock reach per game mode and input (minecraft.wiki "Interaction range", read 2026-12-05, game 1.26.65)
  const r = (mode, input) => { const { block, entity } = reachFor(mode, input); return [block, entity]; };
  assert.deepEqual(r("Survival", "KeyboardAndMouse"), [5.2, 2.9]);
  assert.deepEqual(r("Survival", "Gamepad"), [5.2, 2.9]);
  assert.deepEqual(r("Survival", "MotionController"), [5.2, 2.9], "VR uses the pointer row");
  assert.deepEqual(r("Survival", undefined), [5.2, 2.9], "unreadable input: the pointer row");
  assert.deepEqual(r("Adventure", "KeyboardAndMouse"), [5.2, 2.9], "Adventure = the other modes' row");
  assert.deepEqual(r("Survival", "Touch"), [6.2, 2.9]);
  assert.deepEqual(r("Creative", "KeyboardAndMouse"), [5.2, 5.6]);
  assert.deepEqual(r("Creative", "Gamepad"), [5.2, 5.6]);
  assert.deepEqual(r("Creative", "Touch"), [11.5, 7]);
  assert.equal(reachFor("Survival", "Touch"), reachFor("Survival", "Touch"), "a shared row: nothing allocated per pulse");
  assert.ok(Object.isFrozen(VANILLA_REACH.touch.other), "the table cannot be edited by a caller");
  assert.ok(coneRange(VANILLA_REACH.pointer.other.entity) > VANILLA_REACH.pointer.other.entity, "the cone covers the whole sword reach");
  const mob = (id, typeId = "minecraft:zombie", isValid = true) => ({ entity: { id, typeId, isValid } });
  assert.equal(aimedTarget([], "u", [], true), undefined);
  assert.equal(aimedTarget([mob("a"), mob("b")], "u", [], true).entity.id, "a", "the first on the line");
  assert.equal(aimedTarget([mob("u", "minecraft:player"), mob("b")], "u", [], true).entity.id, "b", "the user is skipped");
  assert.equal(aimedTarget([mob("x", "minecraft:zombie", false), mob("b")], "u", [], true).entity.id, "b", "a dead one is skipped");
  assert.equal(aimedTarget([mob("p", "minecraft:player"), mob("b")], "u", [], false).entity.id, "b", "pvp off: players are looked past");
  const at = (id, distance) => ({ entity: { id, typeId: "minecraft:zombie", isValid: true }, distance });
  assert.equal(aimedTarget([at("a", 2.4)], "u", [], true, 2.9).distance, 2.4, "the hit keeps its distance for the line-of-sight check");
  assert.equal(aimedTarget([at("a", 3.0)], "u", [], true, 2.9), undefined, "beyond the reach");
  assert.equal(aimedTarget([mob("a"), mob("b")], "u", ["a"], true), undefined, "the first was hurt by the cone: nobody behind it");
  console.log("ok vanilla reach table, aimed target");
}
{ // sound plumbing shared by both weapons: a run segment every N pulses, silent when missing, never throws
  const { runDue, playDef, okwDef, SOUND_REACH } = await import("../overkill_weapons_bp/scripts/weapon_sounds.js");
  const def = { id: "x", everyPulses: 3 };
  assert.deepEqual([0, 1, 2, 3, 4, 6].map((n) => runDue(def, n)), [true, false, false, true, false, true]);
  assert.equal(runDue(undefined, 0), false, "no entry = silent");
  assert.equal(runDue({ id: "y" }, 7), true, "default: every pulse");
  const late = { id: "w", everyPulses: 5, firstPulse: 5 };
  assert.deepEqual([0, 4, 5, 6, 10, 15].map((n) => runDue(late, n)), [false, false, true, false, true, true], "nothing before firstPulse, then every 5");
  // the user hears it non-positionally (no location), another player in reach hears it at the user's head
  const heard = [];
  const listener = (name) => ({ id: name, playSound: (id, options) => heard.push([name, id, options]) });
  const user = { ...listener("u"), getHeadLocation: () => ({ x: 1, y: 2, z: 3 }), dimension: { getPlayers: (q) => { heard.push(["query", q]); return [listener("u"), listener("o")]; } } };
  assert.deepEqual(okwDef("okw.a.b", { everyPulses: 2 }), { id: "okw.a.b", selfId: "okw.a.b.self", everyPulses: 2 });
  playDef(user, okwDef("z", { options: { volume: 0.5 } }));
  assert.deepEqual(heard, [
    ["u", "z.self", { volume: 0.5 }],
    ["query", { location: { x: 1, y: 2, z: 3 }, maxDistance: SOUND_REACH }],
    ["o", "z", { volume: 0.5, location: { x: 1, y: 2, z: 3 } }],
  ], "user: <id>.self without location; others: <id> at the head");
  assert.equal(heard[0][2].location, undefined, "the user's own copy has no location");
  heard.length = 0;
  playDef(user, { id: "random.fizz" }); // vanilla def: no twin, the user hears the plain id
  assert.equal(heard[0][1], "random.fizz");
  assert.equal(heard[2][1], "random.fizz");
  {
    // every .self id used by scripts exists in sound_definitions.json, every entry is3D:false, and its base id exists
    const { readFileSync, readdirSync } = await import("node:fs");
    const defs = JSON.parse(readFileSync(new URL("../overkill_weapons_rp/sounds/sound_definitions.json", import.meta.url), "utf8")).sound_definitions;
    const dir = new URL("../overkill_weapons_bp/scripts/", import.meta.url);
    const src = readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => readFileSync(new URL(f, dir), "utf8")).join(" ");
    const used = new Set([...src.matchAll(/"(okw\.[a-z_.]+)"/g)].map((m) => m[1]));
    // Block sounds play at a block for everyone (station.js dimension.playSound), never through playDef: no twin.
    const BLOCK_SOUNDS = new Set(["okw.station.insert", "okw.station.remove", "okw.station.full"]);
    for (const id of BLOCK_SOUNDS) assert.ok(defs[id] && !defs[id + ".self"], id + ": a block sound without a twin");
    const selfIds = new Set([...used].filter((id) => !BLOCK_SOUNDS.has(id)).map((id) => (id.endsWith(".self") ? id : id + ".self")));
    assert.ok(selfIds.size >= 8, "found the weapon sound ids");
    for (const sid of selfIds) {
      assert.ok(defs[sid], sid + " exists");
      assert.ok(defs[sid.slice(0, -5)], sid + " has its 3D base id");
      assert.ok(defs[sid].sounds.every((e) => typeof e === "object" && e.is3D === false), sid + ": every entry is3D false");
      assert.equal(defs[sid].category, defs[sid.slice(0, -5)].category, sid + ": same category");
    }
    // Client-entity sounds play at the entity (grenade_projectile sound_effects), never through playDef: no twin.
    const CLIENT_ENTITY_SOUNDS = new Set(["okw.grenade.pin"]);
    for (const id of Object.keys(defs)) {
      if (id.endsWith(".self") || CLIENT_ENTITY_SOUNDS.has(id) || BLOCK_SOUNDS.has(id)) continue;
      assert.ok(defs[id + ".self"], id + " has a .self twin");
    }
  }
  heard.length = 0;
  playDef(user, okwDef("z", { options: { volume: 0.5 } }));
  playDef({ ...user, playSound: () => { throw new Error("gone"); } }, { id: "z" }); // swallowed, others still queried
  playDef({ ...user, dimension: { getPlayers: () => { throw new Error("unloaded"); } } }, { id: "z" }); // swallowed
  playDef({ playSound: () => { throw new Error("never called"); } }, undefined);
  console.log("ok sound plumbing");
}
console.log("ok saw rules");
