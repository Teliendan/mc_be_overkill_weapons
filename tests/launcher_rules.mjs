// Grenade Launcher rules (launcher_rules.js) and the pack files that must agree with them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LAUNCHER, LOADED, GRENADE, LOAD_TICKS, RECOIL_TICKS, COOLDOWN, SPEED, LIFT_DEGREES,
  loadRefusal, fireRefusal, loadsNow, grenadeSlot, launchVelocity, muzzle,
} from "../overkill_weapons_bp/scripts/launcher_rules.js";

const read = (rel) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), "utf-8"));
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

{ // refusals
  assert.equal(loadRefusal({ creative: false, grenades: 0 }), "empty");
  assert.equal(loadRefusal({ creative: true, grenades: 0 }), undefined, "Creative loads without grenades");
  assert.equal(loadRefusal({ creative: false, grenades: 3 }), undefined);
  assert.equal(fireRefusal({ submerged: true, cooldown: 0 }), "water");
  assert.equal(fireRefusal({ submerged: true, cooldown: 5 }), "water", "water is said even during the recoil");
  assert.equal(fireRefusal({ submerged: false, cooldown: 3 }), "recoil");
  assert.equal(fireRefusal({ submerged: false, cooldown: 0 }), undefined);
  console.log("ok refusals");
}
{ // loading needs the launcher still selected in its slot
  assert.equal(loadsNow({ selected: 0, slot: 0, slotType: LAUNCHER }), true);
  assert.equal(loadsNow({ selected: 1, slot: 0, slotType: LAUNCHER }), false, "switched away");
  assert.equal(loadsNow({ selected: 0, slot: 0, slotType: undefined }), false, "dropped with Q: nothing loaded");
  assert.equal(loadsNow({ selected: 0, slot: 0, slotType: LOADED }), false);
  assert.equal(grenadeSlot([undefined, "minecraft:dirt", GRENADE, GRENADE]), 2, "the earliest stack");
  assert.equal(grenadeSlot(["minecraft:dirt"]), -1);
  console.log("ok loading");
}
{ // launch: SPEED along the view lifted LIFT_DEGREES; straight up stays straight up
  const level = launchVelocity({ x: 0, y: 0, z: 1 });
  close(Math.hypot(level.x, level.y, level.z), SPEED, "speed");
  close(Math.atan2(level.y, level.z) * 180 / Math.PI, LIFT_DEGREES, "lift");
  assert.equal(level.x, 0);
  const diag = launchVelocity({ x: -Math.SQRT1_2, y: 0, z: Math.SQRT1_2 });
  close(diag.x, -diag.z, "the yaw is kept");
  const steep = launchVelocity({ x: 0, y: Math.sin(1.5), z: Math.cos(1.5) });
  assert.ok(steep.z >= 0 && steep.y <= SPEED, "a lift past straight up is capped");
  const up = launchVelocity({ x: 0, y: 1, z: 0 });
  assert.deepEqual(up, { x: 0, y: SPEED, z: 0 });
  const m = muzzle({ x: 0, y: 65.62, z: 0 }, { x: 0, y: 0, z: 1 });
  assert.ok(m.z > 0 && m.y < 65.62, "ahead of and a little below the eye");
  console.log("ok launch velocity");
}
{ // pack files agree: both items share the cooldown category with no native duration; the attachable's loading motion runs
  // over LOAD_TICKS; only the empty launcher is in the Creative menu and has the recipe
  for (const [file, id] of [["grenade_launcher", LAUNCHER], ["grenade_launcher_loaded", LOADED]]) {
    const item = read(`overkill_weapons_bp/items/${file}.json`)["minecraft:item"];
    assert.equal(item.description.identifier, id);
    assert.deepEqual(item.components["minecraft:cooldown"], { category: COOLDOWN, duration: 0 });
    assert.equal(item.components["minecraft:max_stack_size"], 1);
    assert.ok(item.components["minecraft:use_modifiers"].use_duration >= 3600, "the use never completes");
  }
  assert.equal(read("overkill_weapons_bp/items/grenade_launcher_loaded.json")["minecraft:item"].description.menu_category.category, "none");
  const att = read("overkill_weapons_rp/attachables/grenade_launcher.json")["minecraft:attachable"].description;
  assert.ok(att.scripts.pre_animation.some((l) => l.includes(`/ ${LOAD_TICKS}.0`)), "the loading motion runs over LOAD_TICKS");
  const recipe = read("overkill_weapons_bp/recipes/grenade_launcher.json")["minecraft:recipe_shaped"];
  assert.equal(recipe.result.item, LAUNCHER);
  assert.deepEqual(recipe.unlock, [{ item: "minecraft:breeze_rod" }]);
  assert.ok(RECOIL_TICKS > 0);
  const sounds = read("overkill_weapons_rp/sounds/sound_definitions.json").sound_definitions;
  for (const id of ["load_start", "load_middle", "loaded", "fire"]) {
    assert.ok(sounds[`tel_overkill.launcher.${id}`], id);
    assert.ok(sounds[`tel_overkill.launcher.${id}.self`].sounds.every((s) => s.is3D === false), `${id}.self is not 3D`);
  }
  const entity = read("overkill_weapons_bp/entities/grenade_projectile.json")["minecraft:entity"];
  assert.ok(entity.events["tel_overkill:launched"], "the spawn event the launcher names");
  console.log("ok pack files");
}
