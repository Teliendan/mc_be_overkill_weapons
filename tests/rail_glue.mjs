// Railgun glue (railgun.js) on the mock server: charge, zoom, release, the shot through mobs and walls, spending, refusals,
// under water, slot switch, fireballs, the stop/release order.
import assert from "node:assert/strict";
import { register } from "node:module";
import { makeWorld, makePlayer, Stack } from "./support/flame_mock.mjs";
register(new URL("../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const server = await import("@minecraft/server");
const mock = server.__mock;

let runNo = 0;
const errors = [];
console.error = (...args) => errors.push(args.join(" "));

class FakeMolangMap {
  v = {};
  setVector3(name, value) { this.v[name] = { ...value }; }
  setFloat(name, value) { this.v[name] = value; }
}

async function scenario({ damage = 0, gameMode = "Survival", pvp = true } = {}) {
  mock.reset();
  errors.length = 0;
  server.world.gameRules = { pvp };
  const rail = await import(`../overkill_weapons_bp/scripts/railgun.js?run=${++runNo}`);
  rail.hooks.newMolangMap = () => new FakeMolangMap();
  mock.fire("startup", { itemComponentRegistry: { registerCustomComponent: () => {} } }, "sysbefore");
  const world = makeWorld();
  const player = makePlayer(world, "p1", { gameMode });
  player.slots[0] = new Stack("tel_overkill:railgun", 1, damage, 20);
  const props = new Map();
  player.getDynamicProperty = (k) => props.get(k);
  player.setDynamicProperty = (k, v) => (v === undefined ? props.delete(k) : props.set(k, v));
  player.fov = [];
  player.camera = { setFov: (options) => player.fov.push(options ?? null) };
  player.matches = () => false;
  for (const m of world.mobs) m.remove = () => { m.isValid = false; };
  return { world, player, rail };
}
const use = (player) => {
  const event = { source: player, itemStack: player.slots[player.selectedSlotIndex], cancel: false };
  mock.fire("itemUse", event, "before");
  if (!event.cancel) mock.fire("itemStartUse", { source: player, itemStack: event.itemStack, useDuration: 72000 });
  return event;
};
const release = (player) => {
  mock.fire("itemReleaseUse", { source: player, itemStack: player.slots[player.selectedSlotIndex], useDuration: 1 });
  mock.fire("itemStopUse", { source: player, itemStack: player.slots[player.selectedSlotIndex], useDuration: 1 });
};
const mobAt = (world, id, z, typeId = "minecraft:zombie", families) => {
  const m = world.mob(id, 0, 64, z, typeId, families ? { families } : {});
  m.remove = () => { m.isValid = false; };
  return m;
};

{ // a full charge, then release: two mobs on the line hurt for 30, one shot spent, beam particles, zoom in and out
  const { world, player } = await scenario();
  const a = mobAt(world, "a", 5);
  const b = mobAt(world, "b", 12);
  const off = world.mob("off", 3, 64, 8); // beside the line
  use(player);
  assert.equal(player.fov[0].fov, 50, "zoom starts with the charge");
  assert.equal(player.fov[0].easeOptions.easeType, "Linear");
  assert.ok(world.log.sounds.includes("tel_overkill.railgun.charge_0.self"));
  await mock.advance(40);
  assert.ok(world.log.sounds.includes("tel_overkill.railgun.ready.self"), "ready chime at 2 s");
  assert.ok(world.log.particles.includes("tel_overkill:rail_ready"));
  release(player);
  assert.deepEqual(a.damage.map((d) => d.amount), [30]);
  assert.deepEqual(b.damage.map((d) => d.amount), [30]);
  assert.equal(a.damage[0].options.damagingEntity, player, "the shooter is the attacker");
  assert.equal(off.damage.length, 0);
  assert.equal(player.slots[0].damage, 1, "one shot spent");
  assert.ok(world.log.particles.includes("tel_overkill:rail_beam") && world.log.particles.includes("tel_overkill:rail_sparks"));
  const beamVars = world.log.particleVars[world.log.particles.indexOf("tel_overkill:rail_beam")];
  assert.ok(beamVars["variable.length"] > 60, "nothing solid: the beam runs the full range");
  assert.equal(player.fov.at(-1), null, "zoom cleared");
  assert.equal(world.log.sounds.at(-1), "tel_overkill.railgun.shot.self");
  await mock.advance(5);
  assert.deepEqual(errors, []);
  console.log("ok charged shot through two mobs");
}
{ // a wall stops the beam: the mob behind it is safe; the beam ends on the wall with an impact
  const { world, player } = await scenario();
  const front = mobAt(world, "front", 4);
  const back = mobAt(world, "back", 10);
  world.set(0, 65, 7, "minecraft:stone");
  world.set(0, 64, 7, "minecraft:stone");
  use(player);
  await mock.advance(40);
  release(player);
  assert.equal(front.damage.length, 1);
  assert.equal(back.damage.length, 0, "behind stone");
  const beamVars = world.log.particleVars[world.log.particles.indexOf("tel_overkill:rail_beam")];
  assert.ok(beamVars["variable.length"] < 8, "the beam ends on the wall");
  assert.equal(world.log.particles.filter((p) => p === "tel_overkill:rail_impact").length, 2, "the mob and the wall");
  console.log("ok wall");
}
{ // tall grass does not stop it (passable), water does not either
  const { world, player } = await scenario();
  const m = mobAt(world, "m", 8);
  world.set(0, 65, 4, "minecraft:tallgrass");
  world.set(0, 65, 5, "minecraft:water");
  use(player);
  await mock.advance(40);
  release(player);
  assert.equal(m.damage.length, 1);
  console.log("ok grass and water pass");
}
{ // released early: no shot, nothing spent, power-down; switching slots mid-charge: the same
  const { world, player } = await scenario();
  const m = mobAt(world, "m", 5);
  use(player);
  await mock.advance(39);
  release(player);
  await mock.advance(2);
  assert.equal(m.damage.length, 0);
  assert.equal(player.slots[0].damage, 0);
  assert.equal(world.log.sounds.filter((s) => s === "tel_overkill.railgun.cancel.self").length, 1, "one power-down, not two");
  use(player);
  await mock.advance(45);
  player.selectedSlotIndex = 1;
  mock.fire("itemStopUse", { source: player, itemStack: undefined, useDuration: 1 });
  await mock.advance(2);
  assert.equal(m.damage.length, 0, "a switch never fires");
  assert.equal(world.log.sounds.filter((s) => s === "tel_overkill.railgun.cancel.self").length, 2);
  assert.equal(player.fov.at(-1), null);
  console.log("ok early release and slot switch");
}
{ // stop before release in the same tick still fires
  const { world, player } = await scenario();
  const m = mobAt(world, "m", 5);
  use(player);
  await mock.advance(40);
  mock.fire("itemStopUse", { source: player, itemStack: player.slots[0], useDuration: 1 });
  mock.fire("itemReleaseUse", { source: player, itemStack: player.slots[0], useDuration: 1 });
  await mock.advance(2);
  assert.equal(m.damage.length, 1);
  assert.ok(!world.log.sounds.includes("tel_overkill.railgun.cancel.self"));
  console.log("ok stop then release");
}
{ // empty: refused with a click; Creative fires an empty gun without spending
  const { world, player } = await scenario({ damage: 20 });
  const event = use(player);
  assert.equal(event.cancel, true);
  await mock.advance(1);
  assert.ok(world.log.sounds.includes("random.click"));
  assert.equal(player.fov.length, 0, "no zoom on a refused use");
  const c = await scenario({ damage: 20, gameMode: "Creative" });
  const m = mobAt(c.world, "m", 5);
  use(c.player);
  await mock.advance(40);
  release(c.player);
  assert.equal(m.damage.length, 1);
  assert.equal(c.player.slots[0].damage, 20);
  console.log("ok empty and Creative");
}
{ // head under water: refused with the fizz; going under mid-charge cancels it with the fizz and a hotbar blink
  const { world, player } = await scenario();
  world.set(0, 65, 0, "minecraft:water");
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.ok(world.log.sounds.includes("tel_overkill.weapon.water_fizz.self"));
  const w = await scenario();
  use(w.player);
  await mock.advance(10);
  w.world.set(0, 65, 0, "minecraft:water");
  await mock.advance(5);
  assert.ok(w.world.log.sounds.includes("tel_overkill.weapon.water_fizz.self"));
  assert.notEqual(w.player.selectedSlotIndex, 0, "blinked away");
  await mock.advance(1);
  assert.equal(w.player.selectedSlotIndex, 0, "and back");
  assert.equal(w.player.fov.at(-1), null);
  console.log("ok under water");
}
{ // fireballs on the line are removed; arrows ignored; pvp off spares a player; the cap is 10
  const { world, player } = await scenario({ pvp: false });
  const fb = mobAt(world, "fb", 6, "minecraft:fireball", ["projectile", "fireball"]);
  const arrow = mobAt(world, "arrow", 7, "minecraft:arrow");
  const other = mobAt(world, "other", 8, "minecraft:player");
  const crowd = Array.from({ length: 12 }, (_, i) => mobAt(world, `z${i}`, 10 + i));
  use(player);
  await mock.advance(40);
  release(player);
  assert.equal(fb.isValid, false, "fireball destroyed");
  assert.equal(arrow.damage.length, 0);
  assert.equal(other.damage.length, 0, "pvp off");
  assert.equal(crowd.filter((m) => m.damage.length).length, 10, "at most 10 hurt");
  console.log("ok fireballs, projectiles, pvp, cap");
}
assert.equal(mock.errors.length, 0);
