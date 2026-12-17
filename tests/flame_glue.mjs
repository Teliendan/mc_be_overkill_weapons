// Flamethrower combat through the real registration path (fuel_weapons.js effect hook): mobs, line of sight, cadence,
// pvp rule, water, cadence of users.
import assert from "node:assert/strict";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";
import { JET_TIP } from "../overkill_weapons_bp/scripts/flame_rules.js";

const noFire = { "tel_overkill:flamethrower_fire": false }; // keep these tests about creatures only

{ // a zombie in front: hurt on the first pulse (tick 5), not on the second, again on the third; named attacker, burning
  const { world, player } = await scenario({ settings: noFire });
  const zombie = world.mob("z1", 0, 64, 2);
  startUse(player);
  await mock.advance(4);
  assert.equal(zombie.damage.length, 0, "nothing before the first pulse");
  await mock.advance(1);
  assert.equal(zombie.damage.length, 1);
  assert.equal(zombie.damage[0].amount, 7);
  assert.equal(zombie.damage[0].options.cause, "fire");
  assert.equal(zombie.damage[0].options.damagingEntity, player, "the user is the attacker");
  assert.deepEqual(zombie.burn[0], { seconds: 4, effects: true });
  await mock.advance(5);
  assert.equal(zombie.damage.length, 1, "no damage on the second pulse");
  await mock.advance(5);
  assert.equal(zombie.damage.length, 2, "damage every 10 ticks");
  assert.equal(player.slots[0].damage, 0, "written lazily, drain is the fuel suite's business");
  assert.deepEqual(world.log.sounds, ["tel_overkill.flamethrower.start.self", "tel_overkill.flamethrower.run.self"], "ignition, then the first roar segment at pulse 2 (0.5 s); pulses 0-3 so far");
  assert.ok(world.log.particles.includes("tel_overkill:flame_jet"), "the custom jet");
  assert.ok(!world.log.particles.some((id) => id.startsWith("minecraft:")), "the old vanilla flame stream is gone");
  { // the jet leaves the nozzle (right, down, forward of the eye) and aims at the centre ray's end point (origin + dir x 4)
    const v = world.log.particleVars[0];
    const nozzle = world.log.particleAt[0];
    const end = { x: 0, y: 65.62, z: 0.4 + 4 };
    const toEnd = Math.hypot(0 - nozzle.x, end.y - nozzle.y, end.z - nozzle.z);
    assert.ok(nozzle.x < -0.3 && nozzle.y < 65.62 - 0.25 && nozzle.z > 0.4, `nozzle right/down/forward of the eye, got ${JSON.stringify(nozzle)}`);
    assert.ok(Math.abs(v["variable.reach"] + JET_TIP - toEnd) < 1e-9, "the flight ends JET_TIP before the end point, the sprite's tip on it");
    assert.ok(v["variable.direction"].x > 0 && v["variable.direction"].y > 0, "aimed back toward the centre line, up and left");
    assert.ok(v["variable.reach"] > 3.3 && v["variable.reach"] <= 3.5, `reach ${v["variable.reach"]}`);
  }
  assert.equal(world.log.particleAt.length, 3, "one emitter per pulse");
  const query = world.log.queries.find((q) => q.excludeFamilies); // the mob query (the others: the per-tick projectile check)
  assert.equal(query.closest, 8);
  assert.ok(query.excludeTypes.includes("minecraft:item") && query.excludeTypes.includes("minecraft:xp_orb"));
  assert.deepEqual(query.excludeFamilies, ["projectile"]);
  assert.deepEqual(errors, []);
  assert.equal(mock.errors.length, 0);
  stopUse(player);
  const calls = world.counts.getEntities;
  await mock.advance(20);
  assert.equal(world.counts.getEntities, calls, "no pulses after release");
  console.log("ok damage cadence, attacker, burning, query caps");
}
{ // cone, range 4, line of sight, the user, pvp, non-living filters
  const { world, player, rules } = await scenario({ settings: noFire });
  const inFront = world.mob("a", 0, 64, 2);
  const aside = world.mob("b", 2.6, 64, 1.5);      // ~60 degrees off
  const far = world.mob("c", 0, 64, 4.6);          // beyond 4 blocks (its body is 4.6 away)
  const reach = world.mob("r", 0, 64, 3.8);        // inside 4 blocks (was out of the old 3.2 reach)
  const pointBlank = world.mob("q", 0, 64, 0.3);   // right at the muzzle
  const behind = world.mob("d", 0, 64, -1.5);
  const self = world.mob("p1", 0, 64.2, 1.0, "minecraft:player"); // the user's own entry in the query
  const walled = world.mob("e", 0.1, 64, 2.5);
  world.set(0, 65, 1, "minecraft:stone"); // wall at head height in front of... (blocks the ray to every mob at z > 1)
  startUse(player);
  await mock.advance(5);
  assert.equal(inFront.damage.length, 0, "stone between the user and the mob");
  assert.equal(walled.damage.length, 0);
  world.cells.clear();
  await mock.advance(10);
  assert.equal(inFront.damage.length, 1, "wall gone: hurt");
  assert.equal(walled.damage.length, 1);
  assert.equal(reach.damage.length, 1, "a mob 3.8 blocks away is hit (reach 4)");
  assert.ok(pointBlank.damage.length >= 1, "point blank is hit (in front of the wall, so from the first pulse)");
  for (const m of [aside, far, behind, self]) assert.equal(m.damage.length, 0, `${m.id} is not hit`);
  // pvp off spares players, mobs still burn; pvp on hits them
  const other = world.mob("pl2", 0, 64, 2, "minecraft:player");
  rules.pvp = false;
  await mock.advance(10);
  assert.equal(other.damage.length, 0, "pvp off");
  assert.equal(inFront.damage.length, 2);
  rules.pvp = true;
  await mock.advance(10);
  assert.equal(other.damage.length, 1, "pvp on: hit by design");
  assert.deepEqual(errors, []);
  console.log("ok cone, range, line of sight, pvp");
}
{ // feet-level mob is hit through a low block? no: a solid block at body height stops it; passable plants do not
  const { world, player } = await scenario({ settings: noFire });
  const mob = world.mob("m", 0, 64, 2);
  world.set(0, 64, 1, "minecraft:short_grass");
  startUse(player);
  await mock.advance(5);
  assert.equal(mob.damage.length, 1, "grass does not block the flame");
}
{ // the jet stops at walls: the reach shrinks to the distance of the first solid block, plants and the open do not shorten it
  const { world, player } = await scenario({ settings: noFire });
  world.set(0, 65, 2, "minecraft:stone");
  startUse(player);
  await mock.advance(5);
  const reach = world.log.particleVars[0]["variable.reach"];
  assert.ok(reach > 0.9 && reach < 1.8, `reach ${reach} ends at the near face of the stone 2 blocks away (exact ray distance to the face plane)`);
  const grass = await scenario({ settings: noFire });
  grass.world.set(0, 65, 2, "minecraft:short_grass");
  startUse(grass.player);
  await mock.advance(5);
  assert.ok(grass.world.log.particleVars[0]["variable.reach"] > 3.4, "a plant does not stop the jet (full reach, minus the nozzle offset and JET_TIP)");
  const jetAt = world.log.particleAt[0];
  assert.ok(Math.abs(jetAt.z - 0.5) < 0.01 && Math.abs(jetAt.y - (65.62 - 0.3)) < 0.01 && Math.abs(jetAt.x + 0.35) < 0.01, "the jet leaves the nozzle: 0.35 right, 0.3 down, 0.5 forward of the eye");
  console.log("ok jet reach follows the first solid block");
}
{ // head under water: the session stalls (refused start, then no pulses at all), one fizz, no fuel drains
  const { world, player } = await scenario();
  world.mob("m", 0, 64, 2);
  world.set(0, 65, 0, "minecraft:water", { liquid: true });
  const refused = { source: player, itemStack: player.slots[0], cancel: false };
  mock.fire("itemUse", refused, "before");
  assert.equal(refused.cancel, true, "a use under water is refused");
  startUse(player);
  await mock.advance(20);
  assert.equal(world.counts.getEntities ?? 0, 0);
  assert.equal(world.counts.getBlockFromRay ?? 0, 0, "no rays, no jet");
  assert.ok(player.sounds.includes("tel_overkill.weapon.water_fizz.self"), "a fizz for the player");
  assert.ok(!world.log.sounds.includes("tel_overkill.flamethrower.run.self"), "no roar under water (the forced start above is a mock artefact: the game refuses the use)");
  assert.equal(world.log.particles.length, 0, "no jet and no bubbles under water");
  assert.equal(world.counts.setType ?? 0, 0);
  stopUse(player);
  assert.equal(player.slots[0].damage, 0, "no fuel drains while submerged");
  assert.equal(world.mobs[0].damage.length, 0);
  // surfacing: still stalled until released and pressed again
  const dive = await scenario();
  dive.world.mob("m", 0, 64, 2);
  startUse(dive.player);
  await mock.advance(10);
  dive.world.set(0, 65, 0, "minecraft:water", { liquid: true });
  await mock.advance(5);
  const queries = dive.world.counts.getEntities;
  dive.world.cells.delete("0,65,0");
  await mock.advance(20);
  assert.equal(dive.world.counts.getEntities, queries, "stays stalled after surfacing");
  assert.equal(dive.player.sounds.filter((x) => x === "tel_overkill.weapon.water_fizz.self").length, 1, "one fizz");
  stopUse(dive.player);
  const used = dive.player.slots[0].damage;
  assert.ok(used >= 10 && used <= 15, `the tank was written at the stall (${used})`);
  startUse(dive.player);
  await mock.advance(10);
  assert.ok(dive.world.counts.getEntities > queries, "a new press fires again");
  console.log("ok under water the flamethrower stalls without drain");
}
{ // no pulses without fuel in use: dry tank, reload, Creative empty tank still fires
  const { world, player } = await scenario();
  world.mob("m", 0, 64, 2);
  player.slots[0] = new (player.slots[0].constructor)("tel_overkill:flamethrower", 1, 600);
  mock.fire("itemUse", { source: player, itemStack: player.slots[0], cancel: false }, "before");
  startUse(player);
  await mock.advance(20);
  assert.equal(world.counts.getEntities ?? 0, 0, "empty tank: no flame");
  stopUse(player);
  player.gameMode = "Creative";
  startUse(player);
  await mock.advance(10);
  assert.ok(world.counts.getEntities > 0, "Creative fires on an empty tank");
  stopUse(player);
  // ran dry mid-hold: pulses stop
  const dry = await scenario();
  dry.world.mob("m", 0, 64, 2);
  dry.player.slots[0] = new dry.player.slots[0].constructor("tel_overkill:flamethrower", 1, 590);
  startUse(dry.player);
  await mock.advance(30);
  const queries = dry.world.counts.getEntities;
  const mobQueries = dry.world.log.queries.filter((q) => q.excludeFamilies).length;
  assert.ok(mobQueries >= 1 && mobQueries <= 5);
  assert.equal(queries - mobQueries, 9, "a projectile check on each tick of fire (the 10th tick of fuel runs dry)");
  await mock.advance(20);
  assert.equal(dry.world.counts.getEntities, queries, "no flame after the tank ran dry");
}
{ // staggering: two users do not pulse on the same tick; a slot switch stops the effect
  const { world, player } = await scenario({ settings: noFire });
  const second = (await import("./support/flame_mock.mjs")).makePlayer(world, "p2");
  second.slots[0] = new player.slots[0].constructor("tel_overkill:flamethrower");
  const mobA = world.mob("a", 0, 64, 2);
  startUse(player);
  startUse(second);
  const stamps = [];
  const original = world.dimension.getEntities;
  world.dimension.getEntities = (q) => { if (q.excludeFamilies) stamps.push(mock.tick); return original.call(world.dimension, q); }; // mob queries (pulses)
  await mock.advance(20);
  assert.equal(new Set(stamps).size, stamps.length, "pulses of two users land on different ticks");
  assert.ok(stamps.length >= 4);
  player.selectedSlotIndex = 1;
  const seen = stamps.length;
  await mock.advance(20);
  const afterSwitch = stamps.length - seen;
  assert.ok(afterSwitch <= 2, "only the second user keeps pulsing");
  assert.ok(mobA.damage.length >= 2);
  assert.deepEqual(errors, []);
  console.log("ok staggered users, slot switch stops the flame");
}
{ // an effect that throws is logged and does not stop the loop
  const { world, player } = await scenario();
  player.getHeadLocation = () => { throw new Error("boom"); };
  startUse(player);
  await mock.advance(10);
  assert.ok(errors.length >= 2 && /boom/.test(errors[0]), "errors reach the Content Log");
  assert.equal(mock.errors.length, 0, "the interval survives");
  stopUse(player);
  assert.equal(player.slots[0].damage, 10);
}
{ // sounds follow the user: the user's copy has no location, a listener in reach gets it at the head, one out of reach none
  const { world, player } = await scenario({ settings: noFire });
  const { makePlayer } = await import("./support/flame_mock.mjs");
  const near = makePlayer(world, "near"); near.location = { x: 10, y: 64, z: 0 };
  const far = makePlayer(world, "far"); far.location = { x: 100, y: 64, z: 0 };
  startUse(player);
  await mock.advance(16);
  const calls = world.log.soundCalls;
  assert.ok(calls.some((c) => c.listener === "p1" && c.id === "tel_overkill.flamethrower.start.self" && !c.options?.location), "user: non-positional start");
  assert.ok(calls.some((c) => c.listener === "p1" && c.id === "tel_overkill.flamethrower.run.self" && !c.options?.location), "user: non-positional run");
  assert.ok(calls.filter((c) => c.listener === "p1").every((c) => !c.options?.location && c.id.endsWith(".self")), "the user gets only non-positional .self twins");
  assert.ok(calls.filter((c) => c.listener !== "p1").every((c) => !c.id.endsWith(".self")), "a .self id never reaches another player");
  assert.ok(calls.some((c) => c.listener === "near" && c.id === "tel_overkill.flamethrower.start"), "others get the plain 3D id");
  const heard = calls.filter((c) => c.listener === "near");
  assert.ok(heard.length >= 2 && heard.every((c) => c.options.location.y === 65.62), "a listener in reach hears it positionally at the head");
  assert.equal(calls.filter((c) => c.listener === "far").length, 0, "out of reach: silent");
  assert.equal((world.log.dimensionSounds ?? []).length, 0, "no fixed-point dimension sound any more");
  stopUse(player);
  console.log("ok sounds follow the user, others hear them at the head");
}
{ // creepers (owner): primed once with vanilla's flint-and-steel event, not again while its fuse burns, not
  // behind a wall; other mobs get no event; not gated by the fire setting or Adventure (like the damage)
  const prime = "minecraft:start_exploding_forced";
  for (const opts of [{ settings: noFire }, { gameMode: "Adventure" }, { rules: { doFireTick: false, pvp: true } }]) {
    const { world, player } = await scenario(opts);
    const creeper = world.mob("c1", 0, 64, 2, "minecraft:creeper");
    const zombie = world.mob("z1", 0.4, 64, 2.4);
    startUse(player);
    await mock.advance(5);
    assert.deepEqual(creeper.events, [prime], `primed on the first hit (${JSON.stringify(opts)})`);
    assert.equal(creeper.damage.length, 1, "and hurt like any mob");
    assert.deepEqual(zombie.events, [], "a zombie gets no event");
    await mock.advance(30); // three more damage pulses inside the fuse
    assert.equal(creeper.damage.length, 4);
    assert.deepEqual(creeper.events, [prime], "not primed again while its fuse burns");
    stopUse(player);
    assert.deepEqual(errors, []);
  }
  { // a second user does not prime it again either; the memory ends after the fuse plus a margin (by then it has exploded)
    const { world, player } = await scenario({ settings: noFire });
    const { makePlayer } = await import("./support/flame_mock.mjs");
    const second = makePlayer(world, "p2");
    second.slots[0] = new player.slots[0].constructor("tel_overkill:flamethrower");
    const creeper = world.mob("c1", 0, 64, 2, "minecraft:creeper");
    startUse(player);
    startUse(second);
    await mock.advance(20);
    assert.deepEqual(creeper.events, [prime], "one priming for two users");
    await mock.advance(40);
    assert.equal(creeper.events.length, 2, "memory ends after the fuse plus a margin");
    stopUse(player);
    stopUse(second);
  }
  { // behind a wall: no damage, no priming
    const { world, player } = await scenario({ settings: noFire });
    const creeper = world.mob("c1", 0, 64, 3, "minecraft:creeper");
    world.set(0, 65, 1, "minecraft:stone");
    world.set(0, 64, 1, "minecraft:stone");
    startUse(player);
    await mock.advance(20);
    assert.deepEqual(creeper.events, [], "a wall blocks the priming");
    assert.equal(creeper.damage.length, 0);
    stopUse(player);
  }
  { // creepers are recognised by family `creeper`, not by id (owner rule): another add-on's creeper is primed,
    // one without vanilla's event is hurt and burnt (the throwing triggerEvent is caught), a zombie gets no event
    const { world, player } = await scenario({ settings: noFire });
    const modded = world.mob("m1", 0, 64, 2, "mod:boomer", { families: ["creeper", "monster", "mob"], defined: [prime] });
    const bare = world.mob("m2", 0.3, 64, 2.2, "mod:fizzer", { families: ["creeper", "mob"], defined: [] });
    const zombie = world.mob("z1", -0.3, 64, 2.2);
    const lookalike = world.mob("m3", 0, 64, 2.6, "mod:creeper_statue", { families: ["mob"], defined: [prime] });
    startUse(player);
    await mock.advance(5);
    assert.deepEqual(modded.events, [prime], "a creeper-family mob from another add-on is primed");
    assert.deepEqual(bare.events, [prime], "the priming is tried on a creeper-family mob without the event ...");
    assert.equal(bare.damage.length, 1, "... which is still hurt");
    assert.equal(bare.burn.length, 1, "... and set on fire");
    assert.deepEqual(zombie.events, [], "a zombie is not primed");
    assert.equal(zombie.damage.length, 1, "but hurt");
    assert.deepEqual(lookalike.events, [], "an id that says creeper but no creeper family: no event");
    assert.deepEqual(errors, [], "the missing event does not break the pulse");
    await mock.advance(10);
    assert.equal(zombie.damage.length, 2, "the flame keeps working after a caught triggerEvent");
    assert.deepEqual(bare.events, [prime], "remembered like any primed creeper: not tried again inside the fuse");
    stopUse(player);
  }
  console.log("ok creepers primed once like flint and steel");
}
{ // projectiles are never hurt like mobs (the mob query skips the family); the burn check below removes the burnable ones
  const { world, player } = await scenario({ settings: noFire });
  const zombie = world.mob("z1", 0, 64, 2);
  const shots = [world.mob("g", 0.3, 65.6, 1.5, "tel_overkill:grenade_projectile"), world.mob("a", 0.3, 65.6, 2.5, "minecraft:arrow"), world.mob("i", 0.3, 65.6, 3, "minecraft:ice_ball")]; // at eye height, in the jet
  startUse(player);
  await mock.advance(5);
  assert.equal(zombie.damage.length, 1, "the zombie is hurt");
  for (const shot of shots) assert.deepEqual([shot.damage.length, shot.burn.length], [0, 0], shot.typeId);
  assert.ok(shots[0].isValid, "no grenade handler registered here (main.js not loaded): the grenade is left alone");
  assert.ok(!shots[1].isValid && !shots[2].isValid, "the arrow and the ice ball burn");
  console.log("ok projectiles are not hurt as mobs");
}

// ---- projectiles (owner): snowballs, ice balls, llama spit and arrows burn in the jet, every tick ----
// The eye is at y 65.62, the flame origin 0.4 ahead along +z; the cone is 25 degrees wide and 4 blocks long.
{ // what burns, what does not, with what puff and sound
  const { world, player } = await scenario({ settings: noFire });
  const burnt = [
    world.mob("s", 0, 65.6, 2, "minecraft:snowball"),
    world.mob("i", 0.2, 65.5, 3, "minecraft:ice_ball"),
    world.mob("l", -0.2, 65.7, 2.5, "minecraft:llama_spit"),
    world.mob("a", 0, 65.4, 3.5, "minecraft:arrow"),
    world.mob("c", 0.1, 65.6, 1.2, "my:fire_arrow", { families: ["projectile", "arrow"] }), // another add-on's arrow
  ];
  const kept = [
    world.mob("e", 0, 65.6, 2.2, "minecraft:egg"),
    world.mob("p", 0, 65.6, 2.8, "minecraft:splash_potion"),
    world.mob("x", 0, 65.6, 3.2, "my:magic_bolt", { families: ["projectile"] }),
    world.mob("far", 0, 65.6, 4.8, "minecraft:snowball"), // beyond the 4-block flame, not flying
    world.mob("side", 2.5, 65.6, 2, "minecraft:snowball"), // outside the cone
  ];
  startUse(player);
  await mock.advance(1);
  for (const shot of burnt) assert.equal(shot.isValid, false, `${shot.typeId} burns on the first tick`);
  for (const shot of kept) assert.equal(shot.isValid, true, `${shot.id} (${shot.typeId}) stays`);
  assert.equal(world.counts.remove, 5);
  const steam = world.log.particles.filter((id) => id === "minecraft:water_evaporation_bucket_emitter").length;
  const smoke = world.log.particles.filter((id) => id === "minecraft:basic_smoke_particle").length;
  assert.deepEqual([steam, smoke], [3, 2], "steam for snow, ice and spit; smoke for arrows");
  assert.equal(world.log.sounds.filter((id) => id === "random.fizz").length, 1, "one fizz a tick however many melt");
  const q = world.log.queries[world.log.queries.length - 1];
  assert.deepEqual([q.families, q.closest, q.maxDistance], [["projectile"], 8, 6.2], "capped, projectile family only");
  assert.equal(world.counts.matches, 2, "the family check only for unknown ids in the cone: the add-on arrow and the bolt");
  assert.ok(q.excludeTypes.includes("minecraft:egg") && q.excludeTypes.includes("minecraft:thrown_trident"), "vanilla projectiles that never burn are not queried");
  assert.deepEqual(errors, []);
  stopUse(player);
  console.log("ok snowballs, ice balls, llama spit and arrows burn; eggs, potions and other projectiles stay");
}
{ // a fast arrow between two samples: the stretch it flies before the next tick is tested, not just where it is
  const { world, player } = await scenario({ settings: noFire });
  // 6 blocks ahead, flying at the user at 3 blocks a tick (a fully drawn bow): next tick it would be 3 ahead, inside
  const arrow = world.mob("a", 0, 65.6, 6.5, "minecraft:arrow");
  arrow.velocity = { x: 0, y: 0, z: -3 };
  // flying across in front of the user, never inside at a sampled tick: from x -2 to x +2 at 2 blocks ahead
  const across = world.mob("b", -2, 65.6, 2.4, "minecraft:snowball");
  across.velocity = { x: 4, y: 0, z: 0 };
  // flying away out of the jet's range: nothing on its stretch is in the cone
  const away = world.mob("c", 0, 65.6, 4.6, "minecraft:snowball");
  away.velocity = { x: 0, y: 0, z: 1.5 };
  startUse(player);
  await mock.advance(1);
  assert.deepEqual([arrow.isValid, across.isValid, away.isValid], [false, false, true]);
  stopUse(player);
  console.log("ok fast projectiles are caught on the stretch they fly next");
}
{ // a stuck arrow burns (owner, like lava): the user looks 30 degrees down at it, stuck in a dirt floor
  const { world, player } = await scenario({ settings: noFire });
  for (let z = 1; z <= 5; z++) world.set(0, 63, z, "minecraft:dirt");
  const stuck = world.mob("a", 0.1, 63.98, 3, "minecraft:arrow"); // just in the floor's top face
  const idle = world.mob("c", 0, 65, 1.5, "minecraft:snowball");
  player.view = { x: 0, y: -0.5, z: Math.sqrt(0.75) };
  await mock.advance(3);
  assert.ok(stuck.isValid && idle.isValid, "the weapon is not in use");
  startUse(player);
  await mock.advance(1);
  assert.equal(stuck.isValid, false, "the stuck arrow burns: the floor it sits in does not hide it");
  assert.equal(idle.isValid, false);
  stopUse(player);
  console.log("ok stuck arrows burn, nothing when idle");
}
{ // a wall hides a projectile behind it; the same one in the open burns
  const { world, player } = await scenario({ settings: noFire });
  world.set(0, 65, 2, "minecraft:stone");
  const behind = world.mob("b", 0, 65.6, 3.5, "minecraft:arrow");
  startUse(player);
  await mock.advance(2);
  assert.equal(behind.isValid, true, "the wall hides it");
  world.cells.clear();
  await mock.advance(1);
  assert.equal(behind.isValid, false, "wall gone: it burns");
  stopUse(player);
  console.log("ok walls shield projectiles");
}
{ // a grenade handler (main.js registers ours) is called instead of a removal, only for a grenade in the cone
  const flame = await import("../overkill_weapons_bp/scripts/flame_weapon.js");
  const { world, player } = await scenario({ settings: noFire });
  const seen = [];
  flame.burnHandlers.set("tel_overkill:grenade_projectile", (projectile) => seen.push(projectile.id));
  const inJet = world.mob("g1", 0, 65.6, 2, "tel_overkill:grenade_projectile");
  world.mob("g2", 3, 65.6, 2, "tel_overkill:grenade_projectile");
  startUse(player);
  await mock.advance(1);
  flame.burnHandlers.delete("tel_overkill:grenade_projectile");
  assert.deepEqual(seen, ["g1"]);
  assert.ok(inJet.isValid, "the handler decides: the flame does not remove it");
  stopUse(player);
  console.log("ok the grenade's handler is called for a grenade in the jet");
}
console.log("ok flame glue");
