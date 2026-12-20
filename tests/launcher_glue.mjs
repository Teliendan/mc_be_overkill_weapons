// Grenade Launcher glue (launcher.js) on the mock server: loading by a 1 s hold, spending the earliest Grenade, refusals,
// firing (spawn, owner, velocity, recoil), under water, Q-drop and slot switch, the custom name.
import assert from "node:assert/strict";
import { register } from "node:module";
import { makeWorld, makePlayer, Stack } from "./support/flame_mock.mjs";
register(new URL("../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const server = await import("@minecraft/server");
const mock = server.__mock;
// The mock container copies stacks; the script's new ItemStack needs the same.
server.ItemStack.prototype.clone = function clone() { return Object.assign(new server.ItemStack(this.typeId, this.amount), this); };
// The flame mock's Stack copy drops the custom name; the engine keeps it.
const stackClone = Stack.prototype.clone;
Stack.prototype.clone = function clone() { return Object.assign(stackClone.call(this), this.nameTag ? { nameTag: this.nameTag } : {}); };
const R = await import("../overkill_weapons_bp/scripts/launcher_rules.js");

let runNo = 0;
const errors = [];
console.error = (...args) => errors.push(args.join(" "));

async function scenario({ gameMode = "Survival", grenades = [[5, 3]], slot0 = R.LAUNCHER } = {}) {
  mock.reset();
  errors.length = 0;
  await import(`../overkill_weapons_bp/scripts/launcher.js?run=${++runNo}`);
  const world = makeWorld();
  const player = makePlayer(world, "p1", { gameMode });
  player.slots[0] = slot0 ? new Stack(slot0, 1) : undefined;
  for (const [i, n] of grenades) player.slots[i] = new Stack(R.GRENADE, n);
  player.cooldown = 0;
  player.getItemCooldown = () => player.cooldown;
  const launched = [];
  world.dimension.spawnEntity = (id, at, options) => {
    const shot = { owner: undefined, velocity: undefined, options: undefined };
    const entity = { id, at, options, shot, getComponent: (c) => (c === "minecraft:projectile" ? {
      set owner(v) { shot.owner = v; }, get owner() { return shot.owner; },
      shoot(velocity, opts) { shot.velocity = velocity; shot.options = opts; },
    } : undefined) };
    launched.push(entity);
    return entity;
  };
  return { world, player, launched };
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
const grenadesLeft = (player) => player.slots.filter((s) => s?.typeId === R.GRENADE).reduce((n, s) => n + s.amount, 0);

const restart = (player) => mock.fire("itemStartUse", { source: player, itemStack: player.slots[player.selectedSlotIndex], useDuration: 72000 });

{ // a 1 s hold loads at the click: three loading sounds, the earliest Grenade spent, the slot the loaded launcher at once;
  // the held button's restart on it does not fire, the next press does
  const { world, player, launched } = await scenario({ grenades: [[7, 2], [3, 1]] });
  use(player);
  await mock.advance(R.LOAD_TICKS - 1);
  assert.equal(player.slots[0].typeId, R.LAUNCHER);
  await mock.advance(1);
  assert.deepEqual(world.log.sounds.filter((s) => s.startsWith("tel_overkill.launcher")),
    ["tel_overkill.launcher.load_start.self", "tel_overkill.launcher.load_middle.self", "tel_overkill.launcher.loaded.self"]);
  assert.equal(player.slots[0].typeId, R.LOADED, "loaded at the click, button still down");
  assert.equal(player.slots[3], undefined, "slot 3 (the earliest) gave its last Grenade");
  assert.equal(player.slots[7].amount, 2);
  restart(player);
  await mock.advance(R.LATCH_TICKS + 5);
  assert.equal(launched.length, 0, "the loading press does not fire");
  release(player);
  use(player);
  assert.equal(launched.length, 1, "the next press fires");
  assert.deepEqual(errors, []);
  console.log("ok load");
}
{ // no restart after the click: the latch lapses and the next press fires
  const { player, launched } = await scenario();
  use(player);
  await mock.advance(R.LOAD_TICKS + R.LATCH_TICKS + 1);
  release(player);
  use(player);
  assert.equal(launched.length, 1);
  console.log("ok latch lapses");
}
{ // let go early: nothing loaded, nothing spent, no clunk
  const { world, player } = await scenario();
  use(player);
  await mock.advance(R.LOAD_TICKS - 1);
  release(player);
  await mock.advance(5);
  assert.equal(player.slots[0].typeId, R.LAUNCHER);
  assert.equal(grenadesLeft(player), 3);
  assert.ok(!world.log.sounds.includes("tel_overkill.launcher.loaded.self"));
  console.log("ok early release");
}
{ // no Grenade: the press is refused with a click; Creative loads anyway and spends none
  const { player } = await scenario({ grenades: [] });
  const event = use(player);
  assert.equal(event.cancel, true);
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["random.click"]);
  const creative = await scenario({ grenades: [], gameMode: "Creative" });
  use(creative.player);
  await mock.advance(R.LOAD_TICKS);
  assert.equal(creative.player.slots[0].typeId, R.LOADED);
  console.log("ok no grenades, Creative");
}
{ // Q-drop or a slot switch during the hold: nothing loaded or spent
  const { player } = await scenario();
  use(player);
  await mock.advance(5);
  player.slots[0] = undefined;
  mock.fire("itemStopUse", { source: player, itemStack: undefined, useDuration: 1 });
  await mock.advance(R.LOAD_TICKS);
  assert.equal(grenadesLeft(player), 3);
  const sw = await scenario();
  use(sw.player);
  await mock.advance(5);
  sw.player.selectedSlotIndex = 1;
  mock.fire("itemStopUse", { source: sw.player, itemStack: undefined, useDuration: 1 });
  await mock.advance(R.LOAD_TICKS);
  assert.equal(sw.player.slots[0].typeId, R.LAUNCHER);
  assert.equal(grenadesLeft(sw.player), 3);
  console.log("ok drop and switch");
}
{ // the Grenades left the inventory during the hold: click, not loaded
  const { player } = await scenario();
  use(player);
  await mock.advance(5);
  player.slots[5] = undefined;
  await mock.advance(R.LOAD_TICKS);
  assert.equal(player.slots[0].typeId, R.LAUNCHER);
  assert.ok(player.sounds.includes("random.click"));
  console.log("ok grenades gone during the hold");
}
{ // a press on the loaded launcher fires at once: spawn with the launch event, owner, velocity, recoil, empty launcher back
  const { world, player, launched } = await scenario({ slot0: R.LOADED });
  player.slots[0].nameTag = "Thumper";
  use(player);
  assert.equal(launched.length, 1);
  const [g] = launched;
  assert.equal(g.id, R.PROJECTILE);
  assert.deepEqual(g.options, { spawnEvent: R.LAUNCHED_EVENT });
  assert.equal(g.shot.owner, player, "the shooter owns the grenade (blast credit)");
  assert.deepEqual(g.shot.velocity, R.launchVelocity(player.view));
  assert.equal(g.shot.options.uncertainty, 0);
  assert.ok(g.at.z > 0 && g.at.y < 65.62, "in front of the eye");
  assert.equal(player.slots[0].typeId, R.LAUNCHER);
  assert.equal(player.slots[0].nameTag, "Thumper", "the custom name stays");
  assert.deepEqual(player.cooldowns, [[R.COOLDOWN, R.RECOIL_TICKS]]);
  assert.ok(world.log.sounds.includes("tel_overkill.launcher.fire.self"));
  assert.equal(grenadesLeft(player), 3, "firing spends nothing more: the Grenade went in at loading");
  console.log("ok fire");
}
{ // under water: refused with the fizz; during the recoil: refused silently
  const { world, player, launched } = await scenario({ slot0: R.LOADED });
  world.set(0, 65, 0, "minecraft:water");
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["tel_overkill.weapon.water_fizz.self"]);
  world.set(0, 65, 0, "minecraft:air");
  player.cooldown = 4;
  await mock.advance(20);
  assert.equal(use(player).cancel, true);
  await mock.advance(1);
  assert.equal(player.sounds.length, 1, "the recoil says nothing");
  assert.equal(launched.length, 0);
  assert.equal(player.slots[0].typeId, R.LOADED);
  console.log("ok water and recoil");
}
assert.deepEqual(errors, []);
