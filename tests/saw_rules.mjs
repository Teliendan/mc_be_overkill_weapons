// Pure chainsaw rules: cuttable rule (tag cases), cut timer and reset, mob cone, pvp, Adventure, cadence.
import assert from "node:assert/strict";
import {
  cuttable, newAim, aimAt, clearAim, mobPulse, bodyInCone, inCone, canHurt, aimedTarget, EXCLUDED_TYPES,
  CUT_TAG, CUT_TICKS, PULSE_TICKS, DAMAGE, MOB_EVERY, QUERY_CAP, CONE_COS, MAX_RANGE, REACH,
} from "../overkill_weapons_bp/scripts/saw_rules.js";

const block = (typeId, tags = [], extra = {}) => ({ typeId, isLiquid: false, gameMode: "Survival", hasTag: (t) => tags.includes(t), ...extra });

{ // cuttable: the axe tag and nothing else
  assert.equal(CUT_TAG, "minecraft:is_axe_item_destructible");
  assert.equal(cuttable(block("minecraft:oak_planks", [CUT_TAG, "wood"])), true);
  assert.equal(cuttable(block("minecraft:chest", [CUT_TAG, "not_feature_replaceable"])), true, "chests too");
  assert.equal(cuttable(block("lothlorien:mallorn_log", [CUT_TAG, "log", "wood"])), true, "custom wood by the same tag");
  assert.equal(cuttable(block("minecraft:dirt", ["dirt"])), false);
  assert.equal(cuttable(block("minecraft:stone", ["stone", "minecraft:is_pickaxe_item_destructible"])), false);
  assert.equal(cuttable(block("minecraft:oak_leaves", ["minecraft:is_hoe_item_destructible"])), false, "leaves are not axe blocks");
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
  assert.equal(canHurt("minecraft:player", false), false);
  assert.equal(canHurt("minecraft:player", true), true);
  assert.equal(canHurt("minecraft:player", undefined), true);
  assert.equal(canHurt("minecraft:zombie", false), true);
}
{ // cone: 30 degrees, 2.2 blocks, feet/middle/head points
  const origin = { x: 0, y: 65.6, z: 0 };
  const dir = { x: 0, y: 0, z: 1 };
  const at = (angle, dist) => ({ x: Math.sin((angle * Math.PI) / 180) * dist, y: origin.y, z: Math.cos((angle * Math.PI) / 180) * dist });
  assert.ok(Math.abs(CONE_COS - Math.cos(Math.PI / 6)) < 1e-12);
  assert.equal(inCone(origin, dir, at(29, 1.5)), true);
  assert.equal(inCone(origin, dir, at(31, 1.5)), false);
  assert.equal(inCone(origin, dir, at(0, MAX_RANGE - 0.01)), true);
  assert.equal(inCone(origin, dir, at(0, MAX_RANGE + 0.01)), false);
  assert.equal(inCone(origin, dir, at(180, 1.5)), false);
  assert.equal(inCone(origin, dir, at(90, 0.5)), true, "point blank");
  assert.ok(bodyInCone(origin, dir, { x: 0, y: 64, z: 1.5 }, { x: 0, y: 65.6, z: 1.5 }), "melee-range zombie below the aim line");
  assert.equal(bodyInCone(origin, dir, { x: 2.5, y: 64, z: 1 }, { x: 2.5, y: 65.6, z: 1 }), undefined);
  console.log("ok mob rules");
}
{ // one reach for blocks and mobs: vanilla Bedrock block reach (survival, keyboard/mouse/controller), from the eye
  assert.equal(REACH, 5.2);
  assert.ok(MAX_RANGE < REACH, "the close cone stays a melee helper inside the reach");
  const mob = (id, typeId = "minecraft:zombie", isValid = true) => ({ entity: { id, typeId, isValid } });
  assert.equal(aimedTarget([], "u", [], true), undefined);
  assert.equal(aimedTarget([mob("a"), mob("b")], "u", [], true).id, "a", "the first on the line");
  assert.equal(aimedTarget([mob("u", "minecraft:player"), mob("b")], "u", [], true).id, "b", "the user is skipped");
  assert.equal(aimedTarget([mob("x", "minecraft:zombie", false), mob("b")], "u", [], true).id, "b", "a dead one is skipped");
  assert.equal(aimedTarget([mob("p", "minecraft:player"), mob("b")], "u", [], false).id, "b", "pvp off: players are looked past");
  assert.equal(aimedTarget([mob("a"), mob("b")], "u", ["a"], true), undefined, "the first was hurt by the cone: nobody behind it");
  console.log("ok one reach, aimed target");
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
    const selfIds = new Set([...used].map((id) => (id.endsWith(".self") ? id : id + ".self")));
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
      if (id.endsWith(".self") || CLIENT_ENTITY_SOUNDS.has(id)) continue;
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
