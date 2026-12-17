// Chainsaw through the real registration path (fuel_weapons.js effect hook): cutting, timer, Adventure, mobs, pvp, sounds.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";

const AXE = "minecraft:is_axe_item_destructible";
const saw = (options = {}) => scenario({ weapon: "tel_overkill:chainsaw", ...options });
const planks = (world, x = 0, y = 65, z = 2) => world.set(x, y, z, "minecraft:oak_planks", { tags: [AXE, "wood"] });

{ // a plank block in reach: first pulse at tick 2 sees it, the cut comes 6 ticks later (tick 8), via setblock destroy
  const { world, player } = await saw();
  planks(world);
  startUse(player);
  await mock.advance(7);
  assert.equal(world.log.commands?.length ?? 0, 0, "not before 6 ticks of aim");
  await mock.advance(1);
  assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"]);
  assert.equal(world.cells.get("0,65,2").typeId, "minecraft:air");
  assert.ok(world.log.particles.includes("tel_overkill:sawdust"), "sawdust while cutting");
  assert.ok(!world.log.particles.some((id) => id.startsWith("minecraft:")), "no vanilla stand-in particles any more");
  assert.deepEqual(world.log.particleVars[0]["variable.normal"], { x: 0, y: 0, z: -1 }, "the spray leaves along the normal of the cut face");
  assert.deepEqual(world.log.sounds, ["tel_overkill.chainsaw.start.self"], "the rev-up first; no engine segment before pulse 5");
  assert.ok(!world.log.sounds.includes("mob.bee.loop"), "the lingering bee loop is gone");
  planks(world); // a fresh plank in the sights: the saw keeps cutting through pulse 5
  await mock.advance(4);
  assert.deepEqual(world.log.sounds, ["tel_overkill.chainsaw.start.self", "tel_overkill.chainsaw.cut.self"], "pulse 5 on a cuttable block: the engine under load");
  await mock.advance(4); // the second plank is cut, nothing left in the sights
  await mock.advance(10);
  assert.equal(world.log.sounds.at(-1), "tel_overkill.chainsaw.run.self", "nothing to cut any more: the plain running engine");
  assert.equal(world.log.commands.length, 2, "two planks cut");
  assert.equal(world.log.commands.length, 2, "nothing more to cut");
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  stopUse(player);
  assert.equal(world.log.sounds.at(-1), "tel_overkill.chainsaw.stop.self", "the rev-down on release");
  const calls = world.counts.getBlockFromRay;
  await mock.advance(10);
  assert.equal(world.counts.getBlockFromRay, calls, "no pulses after release");
  console.log("ok cut after 6 ticks of aim, sounds, particles");
}
{ // not cuttable: dirt, liquid; unreachable (3 blocks away); Adventure
  const { world, player } = await saw();
  world.set(0, 65, 2, "minecraft:dirt", { tags: ["dirt"] });
  startUse(player);
  await mock.advance(30);
  assert.equal(world.log.commands?.length ?? 0, 0);
  assert.ok(!world.log.particles.includes("tel_overkill:sawdust"), "no sawdust on dirt");
  assert.equal(world.counts.getBlockFromRay, 30, "dirt is not cuttable: the solid-only second ray, two rays per pulse, no more");
  world.set(0, 65, 2, "minecraft:water", { tags: [AXE], liquid: true });
  await mock.advance(20);
  assert.equal(world.log.commands?.length ?? 0, 0, "liquid");
  stopUse(player);
  // reach 5.2 from the eye (Survival, keyboard/mouse), like a vanilla axe: the face 5 blocks ahead is cut, the face 6 blocks ahead is not
  const near = await saw();
  planks(near.world, 0, 65, 5);
  startUse(near.player);
  await mock.advance(8);
  assert.deepEqual(near.world.log.commands, ["setblock 0 65 5 air destroy"], "a block 5 blocks from the eye is in reach");
  const far = await saw();
  planks(far.world, 0, 65, 6);
  startUse(far.player);
  await mock.advance(30);
  assert.equal(far.world.log.commands?.length ?? 0, 0, "6 blocks away is out of reach");
  const adv = await saw({ gameMode: "Adventure" });
  planks(adv.world);
  startUse(adv.player);
  await mock.advance(30);
  assert.equal(adv.world.log.commands?.length ?? 0, 0, "Adventure cannot cut");
  assert.equal(adv.world.cells.get("0,65,2").typeId, "minecraft:oak_planks");
  console.log("ok uncuttable cases");
}
{ // the timer resets on a new target and when the aim leaves the block; chests (axe tag, no wood) are cut
  const { world, player } = await saw();
  planks(world);
  startUse(player);
  await mock.advance(7); // first sight at tick 2, 4 ticks counted by tick 6
  world.set(0, 65, 2, "minecraft:chest", { tags: [AXE] }); // the target block changed under the aim (new identity is the same cell)
  await mock.advance(3);
  assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"], "same cell keeps counting");
  const look = await saw();
  planks(look.world);
  startUse(look.player);
  await mock.advance(7);
  look.player.view = { x: 0, y: 1, z: 0 }; // look at the sky for one pulse
  await mock.advance(2);
  look.player.view = { x: 0, y: 0, z: 1 };
  await mock.advance(5);
  assert.equal(look.world.log.commands?.length ?? 0, 0, "looking away reset the timer");
  await mock.advance(2);
  assert.equal(look.world.log.commands.length, 1);
  const two = await saw();
  planks(two.world, 0, 65, 2);
  planks(two.world, 0, 64, 2);
  two.player.view = { x: 0, y: -0.35, z: 0.94 };
  startUse(two.player);
  await mock.advance(5);
  two.player.view = { x: 0, y: 0, z: 1 };
  await mock.advance(5); // the new target needs its own full time
  assert.equal(two.world.log.commands?.length ?? 0, 0, "a new target restarted the timer");
  await mock.advance(2);
  assert.deepEqual(two.world.log.commands, ["setblock 0 65 2 air destroy"], "the new target is cut 6 ticks after first sight");
  assert.deepEqual(errors, []);
  console.log("ok timer reset, same cell, new target");
}
{ // passable blocks: the cut ray sees them; an uncuttable one (grass, a flower, a torch, fire) is looked through by a second,
  // solid-only ray; a cuttable one (a vine or glow lichen by the axe tag, a cobweb by the sword tag) is cut first
  const SWORD = "minecraft:is_sword_item_destructible";
  const front = async (typeId, tags) => {
    const { world, player } = await saw();
    world.set(0, 65, 1, typeId, { tags });
    planks(world);
    startUse(player);
    await mock.advance(10);
    stopUse(player);
    assert.deepEqual(errors, []);
    return { commands: world.log.commands ?? [], rays: world.counts.getBlockFromRay, world };
  };
  for (const id of ["minecraft:short_grass", "minecraft:tallgrass", "minecraft:poppy", "minecraft:torch", "minecraft:fire"]) {
    const r = await front(id, []);
    assert.deepEqual(r.commands, ["setblock 0 65 2 air destroy"], `${id} in front: the log behind it is cut`);
    assert.equal(r.world.cells.get("0,65,1").typeId, id, `${id} stays`);
    assert.ok(r.rays <= 2 * 5, `${id}: at most two rays per pulse (${r.rays})`);
  }
  const vine = await front("minecraft:vine", [AXE]);
  assert.deepEqual(vine.commands, ["setblock 0 65 1 air destroy"], "a vine in front of the log is cut first");
  const lichen = await front("minecraft:glow_lichen", [AXE]);
  assert.deepEqual(lichen.commands, ["setblock 0 65 1 air destroy"], "glow lichen (axe tag) is cut first");
  const web = await front("minecraft:web", [SWORD, "minecraft:is_shears_item_destructible"]);
  assert.deepEqual(web.commands, ["setblock 0 65 1 air destroy"], "a cobweb (sword tag) is cut");
  const lone = await saw(); // a cobweb with nothing behind it: one ray finds it
  lone.world.set(0, 65, 2, "minecraft:web", { tags: [SWORD] });
  startUse(lone.player);
  await mock.advance(8);
  assert.deepEqual(lone.world.log.commands, ["setblock 0 65 2 air destroy"], "a cobweb on its own is cut after 6 ticks");
  assert.equal(lone.world.counts.getBlockFromRay, 4, "a cuttable first hit needs no second ray");
  stopUse(lone.player);
  const none = await saw(); // nothing in reach: one ray, no second
  startUse(none.player);
  await mock.advance(10);
  assert.equal(none.world.counts.getBlockFromRay, 5, "nothing in reach: one ray per pulse");
  stopUse(none.player);
  console.log("ok passable blocks: vines, lichen and cobwebs cut, grass, flowers, torches and fire looked through");
}
{ // mobs: first pulse hurts at once (tick 2), then every 10 ticks, 8 damage, entityAttack, named attacker; XP is the engine's
  const { world, player } = await saw();
  const zombie = world.mob("z1", 0, 64, 1.5);
  startUse(player);
  await mock.advance(1);
  assert.equal(zombie.damage.length, 0);
  await mock.advance(1);
  assert.equal(zombie.damage.length, 1);
  assert.equal(zombie.damage[0].amount, 8);
  assert.equal(zombie.damage[0].options.cause, "entityAttack");
  assert.equal(zombie.damage[0].options.damagingEntity, player);
  await mock.advance(8);
  assert.equal(zombie.damage.length, 1);
  await mock.advance(2);
  assert.equal(zombie.damage.length, 2, "every 10 ticks");
  const query = world.log.queries[0];
  assert.equal(query.closest, 8);
  assert.ok(query.excludeTypes.includes("minecraft:item"));
  assert.deepEqual(query.excludeFamilies, ["projectile"]);
  assert.deepEqual(errors, []);
  console.log("ok mob hit cadence");
}
{ // cone, wall, user, pvp
  const { world, player, rules } = await saw();
  const front = world.mob("a", 0, 64, 1.6);
  const side = world.mob("b", 1.5, 64, 0.8);     // ~60 degrees off
  const behind = world.mob("c", 0, 64, -1.0);
  const self = world.mob("p1", 0, 64.2, 1.0, "minecraft:player");
  const walled = world.mob("w", 0.1, 64, 2.0);
  world.set(0, 65, 1, "minecraft:stone"); // wall at head height
  world.set(0, 64, 1, "minecraft:stone");
  startUse(player);
  await mock.advance(2);
  assert.equal(front.damage.length, 0, "stone in the way");
  assert.equal(walled.damage.length, 0);
  world.cells.clear();
  await mock.advance(10);
  assert.equal(front.damage.length, 1);
  for (const m of [side, behind, self]) assert.equal(m.damage.length, 0, `${m.id} is not hit`);
  const other = world.mob("pl2", 0, 64, 1.6, "minecraft:player");
  rules.pvp = false;
  await mock.advance(10);
  assert.equal(other.damage.length, 0, "pvp off spares players");
  assert.equal(front.damage.length, 2, "mobs still hurt");
  rules.pvp = true;
  await mock.advance(10);
  assert.equal(other.damage.length, 1, "pvp on: hit");
  assert.deepEqual(errors, []);
  console.log("ok cone, wall, user, pvp");
}
{ // the aimed mob: the entity ray along the view reaches vanilla's attack reach to the hitbox (Survival 2.9, keyboard/mouse);
  // walls stop it; past the cone only the first mob on the line; a mob the cone already hurt is not hurt twice; the cap of 4 holds
  const { world, player } = await saw();
  const aimed = world.mob("far", 0, 64, 3.1); // hitbox face at 2.8: inside the sword's 2.9
  const beyond = world.mob("beyond", 0, 64, 3.4); // hitbox face at 3.1: out of reach
  startUse(player);
  await mock.advance(2);
  assert.equal(aimed.damage.length, 1, "a mob in the crosshair 2.8 blocks away is hit");
  assert.equal(aimed.damage[0].options.cause, "entityAttack");
  assert.equal(beyond.damage.length, 0, "behind it and beyond reach: not hit");
  aimed.isValid = false;
  await mock.advance(10);
  assert.equal(beyond.damage.length, 0, "3.1 to the hitbox is out of the Survival attack reach, though the block reach is 5.2");
  stopUse(player);
  const queue = await saw();
  const first = queue.world.mob("first", 0, 64, 2.5);
  const second = queue.world.mob("second", 0, 64, 3.0);
  startUse(queue.player);
  await mock.advance(2);
  assert.equal(first.damage.length, 1);
  assert.equal(second.damage.length, 1, "a line of mobs within the sword's reach is hit together (owner)");
  stopUse(queue.player);
  const wall = await saw();
  const hidden = wall.world.mob("hidden", 0, 64, 3.15);
  wall.world.set(0, 65, 2, "minecraft:stone");
  startUse(wall.player);
  await mock.advance(2);
  assert.equal(hidden.damage.length, 0, "a solid block stops the entity ray");
  stopUse(wall.player);
  const both = await saw();
  const close = both.world.mob("close", 0, 64, 1.5); // in the cone and in the crosshair
  startUse(both.player);
  await mock.advance(2);
  assert.equal(close.damage.length, 1, "hurt once, not by both routes");
  stopUse(both.player);
  const crowd = await saw();
  const ring = [0, 1, 2, 3].map((i) => crowd.world.mob(`r${i}`, -0.3 + i * 0.2, 64, 1.2));
  const target = crowd.world.mob("t", 0, 64, 2.8);
  startUse(crowd.player);
  await mock.advance(2);
  assert.equal(ring.filter((m) => m.damage.length).length, 4);
  assert.equal(target.damage.length, 0, "four hurt already: the cap of 4 holds");
  assert.equal(crowd.world.counts.getEntitiesFromRay ?? 0, 0, "no entity ray once the cap is full");
  assert.deepEqual(errors, []);
  console.log("ok aimed mob up to the reach, first on the line, walls, no double hit, cap");
}
{ // tall grass in front of the aimed mob (owner, 1.26.65; MCPE-191405: passable blocks stop the engine's entity ray
  // even with includePassableBlocks false; the mock does the same): the entity ray goes through blocks and one solid-only block
  // ray up to the hit decides walls. Grass, a flower, water: hit. A solid block, also behind grass: not hit.
  const aimedThrough = async (blocks) => {
    const { world, player } = await saw();
    const mob = world.mob("m", 0, 64, 3.1); // hitbox face 2.8 ahead: beyond the close cone, only the aimed route reaches it
    for (const [z, typeId, extra] of blocks) world.set(0, 65, z, typeId, extra);
    startUse(player);
    await mock.advance(2);
    stopUse(player);
    assert.deepEqual(errors, []);
    return { hit: mob.damage.length === 1, counts: world.counts };
  };
  const grass = await aimedThrough([[1, "minecraft:tallgrass"], [2, "minecraft:short_grass"]]);
  assert.equal(grass.hit, true, "tall grass between the user and the mob does not shield it");
  assert.equal(grass.counts.getEntitiesFromRay, 1, "one entity ray");
  assert.equal((await aimedThrough([[1, "minecraft:poppy"]])).hit, true, "a flower does not shield it");
  assert.equal((await aimedThrough([[1, "minecraft:water", { liquid: true }]])).hit, true, "water does not shield it");
  assert.equal((await aimedThrough([[1, "minecraft:stone"]])).hit, false, "a solid wall does");
  assert.equal((await aimedThrough([[1, "minecraft:tallgrass"], [2, "minecraft:stone"]])).hit, false, "a wall behind grass does");
  assert.equal((await aimedThrough([[1, "minecraft:oak_leaves", { tags: ["minecraft:leaves"] }]])).hit, false, "leaves are solid for the line of sight");
  const behind = await saw(); // a wall between two mobs on the line: the first is hit, nothing behind the wall
  const near = behind.world.mob("near", 0, 64, 2.6);
  const far = behind.world.mob("far", 0, 64, 3.4);
  behind.world.set(0, 65, 3, "minecraft:stone");
  startUse(behind.player);
  await mock.advance(2);
  assert.equal(near.damage.length, 1, "the mob before the wall is hit");
  assert.equal(far.damage.length, 0);
  stopUse(behind.player);
  console.log("ok aimed mob behind tall grass, flowers and water; walls still block (one extra block ray)");
}
{ // leaves are cut like logs (owner): same timer, setblock destroy (hand drops: saplings, sticks, apples); the
  // solid-only view ray stops at leaves (not passable)
  for (const typeId of ["minecraft:oak_leaves", "minecraft:azalea_leaves_flowered", "minecraft:pale_oak_leaves"]) {
    const { world, player } = await saw();
    world.set(0, 65, 2, typeId, { tags: ["minecraft:leaves", "minecraft:is_hoe_item_destructible"] });
    planks(world, 0, 65, 3); // wood right behind: the ray must stop at the leaves
    startUse(player);
    await mock.advance(7);
    assert.equal(world.log.commands?.length ?? 0, 0, `${typeId}: not before 6 ticks of aim`);
    await mock.advance(1);
    assert.deepEqual(world.log.commands, ["setblock 0 65 2 air destroy"], `${typeId} is cut, not the planks behind it`);
    assert.ok(world.log.particles.includes("tel_overkill:sawdust"));
    stopUse(player);
  }
  const litter = await saw();
  litter.world.set(0, 65, 2, "minecraft:leaf_litter", { tags: ["minecraft:is_hoe_item_destructible"] });
  startUse(litter.player);
  await mock.advance(20);
  assert.equal(litter.world.log.commands?.length ?? 0, 0, "leaf litter (no leaves tag) is not cut");
  assert.deepEqual(errors, []);
  console.log("ok leaves cut like wood");
}
{ // vanilla reach per game mode and input (minecraft.wiki "Interaction range"): mobs like a sword, blocks like an axe
  const withInput = (player, mode) => {
    if (mode === "throws") Object.defineProperty(player, "inputInfo", { get() { throw new Error("InvalidEntityError"); } });
    else if (mode) player.inputInfo = { lastInputModeUsed: mode };
  };
  const mobAt = async ({ gameMode, input, face }) => { // face = the hitbox face's distance from the eye straight ahead
    const { world, player } = await saw({ gameMode });
    withInput(player, input);
    const mob = world.mob("m", 0, 64, face + 0.3);
    startUse(player);
    await mock.advance(2);
    stopUse(player);
    assert.deepEqual(errors, []);
    return mob.damage.length === 1;
  };
  const blockAt = async ({ gameMode, input, z }) => { // the north face of the plank at z is z blocks from the eye
    const { world, player } = await saw({ gameMode });
    withInput(player, input);
    planks(world, 0, 65, z);
    startUse(player);
    await mock.advance(8);
    stopUse(player);
    return (world.log.commands ?? []).length === 1;
  };
  const cases = [ // [game mode, input, mob reach, block reach]
    ["Survival", undefined, 2.9, 5.2], ["Survival", "KeyboardAndMouse", 2.9, 5.2], ["Survival", "Gamepad", 2.9, 5.2],
    ["Survival", "throws", 2.9, 5.2], ["Survival", "Touch", 2.9, 6.2], ["Adventure", "Touch", 2.9, undefined],
    ["Creative", "KeyboardAndMouse", 5.6, 5.2], ["Creative", "Gamepad", 5.6, 5.2], ["Creative", "Touch", 7, 11.5],
  ];
  for (const [gameMode, input, mobReach, blockReach] of cases) {
    const label = `${gameMode}/${input}`;
    assert.equal(await mobAt({ gameMode, input, face: mobReach - 0.1 }), true, `${label}: a mob ${mobReach - 0.1} away is hit`);
    assert.equal(await mobAt({ gameMode, input, face: mobReach + 0.15 }), false, `${label}: a mob ${mobReach + 0.15} away is not`);
    if (blockReach === undefined) continue;
    const inside = Math.floor(blockReach);
    assert.equal(await blockAt({ gameMode, input, z: inside }), true, `${label}: a block ${inside} away is cut`);
    assert.equal(await blockAt({ gameMode, input, z: inside + 1 }), false, `${label}: a block ${inside + 1} away is not`);
  }
  console.log("ok vanilla reach per game mode and input");
}
{ // sneaking (the owner's crouched floor log, 1.26.65): the camera is the head, 1.27 above the feet while sneaking (owner:
  // the camera lowers with the head). The ray starts at the head and the reach is Euclidean, but the engine's maxDistance is a step
  // budget (the mock is step-limited): aimed low along the floor, the ray spends steps on the vertical and the horizontal axis.
  // A floor log 5 blocks out is cut when its hit point lies within 5.2 of the head; the old step budget (maxDistance 5.2) failed it.
  const aimAtFloor = async ({ sneaking, floorZ }) => {
    const { world, player } = await saw();
    for (let z = 0; z <= 8; z++) world.set(0, 63, z, "minecraft:stone");
    world.set(0, 63, 3, "minecraft:oak_planks", { tags: [AXE, "wood"] }); // nearer floor block: must stay untouched
    world.set(0, 63, 4, "minecraft:oak_planks", { tags: [AXE, "wood"] }); // the log under the crosshair
    player.location = { x: 0.5, y: 64, z: 0.0 };
    player.isSneaking = sneaking;
    const eye = sneaking ? 1.27 : 1.62; // the mock's head, and the camera
    // aimed at the floor point z = floorZ (top y 64): the top face is hit at hypot(eye, floorZ) from the head
    const l = Math.hypot(eye, floorZ);
    player.view = { x: 0, y: -eye / l, z: floorZ / l };
    startUse(player);
    await mock.advance(10);
    stopUse(player);
    return { world, distance: l };
  };
  const crouched = await aimAtFloor({ sneaking: true, floorZ: 4.9 });
  assert.ok(crouched.distance <= 5.2 && crouched.distance > 5, `test geometry: ${crouched.distance} from the head, 6 steps for a 5-step budget`);
  assert.deepEqual(crouched.world.log.commands, ["setblock 0 63 4 air destroy"], "sneaking: the log under the crosshair within 5.2 of the head is cut, not the nearer one");
  assert.equal(crouched.world.cells.get("0,63,3").typeId, "minecraft:oak_planks", "the nearer floor block is untouched");
  const beyond = await aimAtFloor({ sneaking: true, floorZ: 5.4 });
  assert.deepEqual(beyond.world.log.commands ?? [], [], "beyond 5.2 from the head nothing is cut");
  const standing = await aimAtFloor({ sneaking: false, floorZ: 4.7 });
  assert.deepEqual(standing.world.log.commands, ["setblock 0 63 4 air destroy"], "standing: the same");
  console.log("ok sneaking: the ray starts at the head (the camera), Euclidean reach under a step budget");
}
{ // far from the world origin: the particle sits on the cut face (corner + faceLocation); a throwing cosmetic never blocks the cut
  const far = await saw();
  far.world.unloaded.value = true; // sounds and particles near 0,0,0 throw, like an unloaded chunk
  far.player.location = { x: 100000.5, y: 64, z: 100000.5 };
  planks(far.world, 100000, 65, 100002);
  startUse(far.player);
  await mock.advance(8);
  assert.deepEqual(far.world.log.commands, ["setblock 100000 65 100002 air destroy"], "cutting works far from spawn");
  assert.ok(far.world.log.particleAt.length > 0);
  for (const at of far.world.log.particleAt) {
    // the mock's faceLocation is the true entry point of the ray: the north face (z 100002) at the eye height straight ahead
    assert.ok(Math.abs(at.x - 100000.5) < 1e-6 && Math.abs(at.y - 65.62) < 1e-6 && Math.abs(at.z - 100002) < 1e-6, `block corner + faceLocation: ${JSON.stringify(at)}`);
  }
  assert.deepEqual(errors, []);
  const broken = await saw();
  planks(broken.world);
  const bystander = broken.world.mob("z1", 0, 64, 1.5);
  broken.world.dimension.spawnParticle = () => { throw new Error("no particle"); };
  broken.player.playSound = () => { throw new Error("no sound"); };
  startUse(broken.player);
  await mock.advance(8);
  assert.deepEqual(broken.world.log.commands, ["setblock 0 65 2 air destroy"], "a failing particle or sound cannot block the cut");
  assert.ok(errors.some((e) => /no particle/.test(e)), "the cosmetic failure is logged");
  assert.ok(bystander.damage.length >= 1, "the mob hit of the same pulse is not skipped either");
  assert.equal(mock.errors.length, 0);
  console.log("ok faceLocation is relative, cosmetics cannot block a cut");
}
{ // under water the saw does not work: a use is refused, a running use ends (no drain, no cut, no rev-down), one fizz; a dry tank does nothing
  const { world, player } = await saw();
  world.set(0, 65, 0, "minecraft:water", { liquid: true });
  planks(world);
  const refused = { source: player, itemStack: player.slots[0], cancel: false };
  mock.fire("itemUse", refused, "before");
  assert.equal(refused.cancel, true, "a use with the head under water is refused");
  await mock.advance(1);
  assert.deepEqual(player.sounds, ["tel_overkill.weapon.water_fizz.self"], "a fizz, not the empty click");
  startUse(player); // even if the engine started it anyway: the first loop check stalls it
  await mock.advance(20);
  assert.equal(world.log.commands?.length ?? 0, 0, "no cut under water");
  assert.equal(world.counts.getBlockFromRay ?? 0, 0, "no pulses under water");
  stopUse(player);
  assert.equal(player.slots[0].damage, 0, "no fuel drained");
  const dive = await saw(); // the head goes under water during the use: the use ends at the next check
  dive.world.set(0, 65, 2, "minecraft:oak_log", { tags: [AXE, "log"] });
  dive.world.set(0, 66, 2, "minecraft:oak_log", { tags: [AXE, "log"] });
  startUse(dive.player);
  await mock.advance(11);
  assert.equal(dive.world.log.commands.length, 1, "one block cut while dry");
  dive.world.set(0, 65, 0, "minecraft:water", { liquid: true });
  await mock.advance(5);
  const rays = dive.world.counts.getBlockFromRay;
  await mock.advance(30);
  assert.equal(dive.world.counts.getBlockFromRay, rays, "no pulses after the stall");
  assert.equal(dive.player.sounds.filter((x) => x === "tel_overkill.weapon.water_fizz.self").length, 1, "one fizz");
  assert.equal(dive.player.selectedSlotIndex, 0, "the use was ended by a hotbar blink, and the weapon's slot is selected again");
  stopUse(dive.player); // the engine's itemStopUse for that blink
  assert.ok(!dive.world.log.sounds.includes("tel_overkill.chainsaw.stop.self"), "no rev-down under water: the fizz replaces it");
  dive.world.cells.delete("0,65,0"); // surfacing does not restart it
  await mock.advance(20);
  assert.equal(dive.world.counts.getBlockFromRay, rays, "stalled until released and pressed again");
  stopUse(dive.player);
  const drained = dive.player.slots[0].damage;
  assert.ok(drained >= 11 && drained <= 20, `the tank was written at the stall (${drained})`);
  startUse(dive.player);
  await mock.advance(10);
  assert.ok(dive.world.counts.getBlockFromRay > rays, "a new press works again");
  stopUse(dive.player);
  const dry = await saw();
  planks(dry.world);
  dry.player.slots[0] = new dry.player.slots[0].constructor("tel_overkill:chainsaw", 1, 1190, 1200);
  startUse(dry.player);
  await mock.advance(40);
  const rays2 = dry.world.counts.getBlockFromRay;
  await mock.advance(20);
  assert.equal(dry.world.counts.getBlockFromRay, rays2, "no pulses once the tank is empty");
  const boom = await saw();
  boom.world.dimension.getBlockFromRay = () => { throw new Error("boom"); };
  startUse(boom.player);
  await mock.advance(6);
  assert.ok(errors.length >= 2 && /boom/.test(errors[0]));
  assert.equal(mock.errors.length, 0, "the interval survives");
  console.log("ok underwater stalls, dry tank, throwing effect");
}
{ // a projectile (family `projectile`) between the saw and a zombie is neither hit nor aimed at; the zombie is
  const { world, player } = await saw();
  const zombie = world.mob("z", 0, 64, 1.6);
  const arrow = world.mob("a", 0, 64, 1.2, "minecraft:arrow");
  const iceBall = world.mob("i", 0, 64, 1.0, "minecraft:ice_ball");
  startUse(player);
  await mock.advance(10);
  assert.ok(zombie.damage.length >= 1, "the zombie is hurt");
  assert.deepEqual([arrow.damage.length, iceBall.damage.length], [0, 0], "projectiles ignored");
  console.log("ok projectiles by family are ignored");
}
console.log("ok saw glue");
