// Pure flame rules: cone filter, damage cadence, pvp rule, ray pattern.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bodyInCone, CONE_COS, MAX_RANGE, EXCLUDED_TYPES, EXCLUDED_FAMILIES, ICICLE, attachmentSide, icicleMelts, damagePulse, canHurt, inCone, flameRays, DAMAGE, BURN_SECONDS, PULSE_TICKS,
  RAY_RANGE, isFireBlock, tooCloseToBody, MIN_FIRE_DISTANCE, jetReach, JET_REACH, JET_TIP, jetShot, needsRoll, QUERY_AHEAD, QUERY_DROP, QUERY_RADIUS,
  meltResult, meltAllowed, MELT_TICKS, fireAllowed, meltPuff, primeOnce, PRIME_MEMORY_TICKS, CREEPER_FUSE_TICKS, CREEPER_PRIME_EVENT,
  CREEPER_QUERY, CREEPER_FAMILY,
} from "../overkill_weapons_bp/scripts/flame_rules.js";
import { newAim, aimAt } from "../overkill_weapons_bp/scripts/saw_rules.js";

const origin = { x: 0, y: 65.6, z: 0 };
const dir = { x: 0, y: 0, z: 1 };
const at = (angleDegrees, dist) => {
  const a = (angleDegrees * Math.PI) / 180;
  return { x: Math.sin(a) * dist, y: origin.y, z: Math.cos(a) * dist };
};

{ // reach: 4 blocks for mobs (cone) and blocks (rays)
  assert.equal(MAX_RANGE, 4);
  assert.equal(RAY_RANGE, 4);
  assert.equal(JET_REACH, 4);
}
{ // the entity query covers the whole cone: every cone point's feet (up to 1.6 below it) are inside the query sphere
  const centre = { x: 0, y: origin.y - QUERY_DROP, z: QUERY_AHEAD };
  for (const dist of [0.3, 1, 2, 3, 3.9]) for (const angle of [0, 15, 24]) for (const drop of [0.2, 1, 1.6]) {
    const p = at(angle, dist);
    const feet = { x: p.x, y: p.y - drop, z: p.z };
    if (!inCone(origin, dir, p)) continue;
    const d = Math.hypot(feet.x - centre.x, feet.y - centre.y, feet.z - centre.z);
    assert.ok(d <= QUERY_RADIUS, `feet ${drop} below a cone point at ${angle} deg, ${dist} blocks: ${d.toFixed(2)} > ${QUERY_RADIUS}`);
  }
}
{ // cone: 25 degrees and 4 blocks
  assert.equal(inCone(origin, dir, at(0, 2)), true);
  assert.equal(inCone(origin, dir, at(24, 2)), true);
  assert.equal(inCone(origin, dir, at(26, 2)), false);
  assert.equal(inCone(origin, dir, at(0, MAX_RANGE - 0.01)), true);
  assert.equal(inCone(origin, dir, at(0, MAX_RANGE + 0.01)), false);
  assert.equal(inCone(origin, dir, at(180, 1.5)), false, "behind the user");
  assert.equal(inCone(origin, dir, at(90, 0.5)), true, "point blank ignores the angle");
  assert.ok(Math.abs(CONE_COS - Math.cos(25 * Math.PI / 180)) < 1e-12);
  console.log("ok cone filter");
}
{ // a creature below the aim line counts when any of feet, middle or head is in the cone
  const feet = { x: 0, y: 64, z: 1.6 };
  const head = { x: 0, y: 65.6, z: 1.6 };
  assert.ok(bodyInCone(origin, dir, feet, head), "zombie in melee range, aim level with its head");
  assert.equal(bodyInCone(origin, dir, { x: 3, y: 64, z: 1.6 }, { x: 3, y: 65.6, z: 1.6 }), undefined);
  assert.equal(bodyInCone(origin, dir, { x: 0, y: 64, z: 4.5 }, { x: 0, y: 65.6, z: 4.5 }), undefined, "out of range");
}
{ // cadence: the first pulse hurts, then every second one; 7 damage, 4 s burn, 5-tick pulse
  assert.deepEqual([0, 1, 2, 3, 4].map(damagePulse), [true, false, true, false, true]);
  assert.equal(DAMAGE, 7);
  assert.equal(BURN_SECONDS, 4);
  assert.equal(PULSE_TICKS, 5);
}
{ // pvp: players spared only while the gamerule is false; undefined = vanilla default (on)
  assert.equal(canHurt("minecraft:player", false), false);
  assert.equal(canHurt("minecraft:player", true), true);
  assert.equal(canHurt("minecraft:player", undefined), true);
  assert.equal(canHurt("minecraft:zombie", false), true);
}
{ // excluded: items, orbs, the firework by id; every projectile (ours, vanilla, other add-ons') by the family `projectile`
  for (const id of ["minecraft:item", "minecraft:xp_orb", "minecraft:firework_rocket"]) assert.ok(EXCLUDED_TYPES.includes(id), id);
  assert.deepEqual(EXCLUDED_FAMILIES, ["projectile"]);
  assert.ok(!EXCLUDED_TYPES.includes("minecraft:player") && !EXCLUDED_FAMILIES.includes("player"));
  assert.ok(!EXCLUDED_TYPES.includes("minecraft:ice_ball"), "the ice ball is covered by its family, not by an id");
}
{ // rays: three unit vectors, the sides 8 degrees off the centre, opposite each other, spinning pulse by pulse
  const dirs = [dir, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }, { x: 0.6, y: 0.64, z: 0.48 }];
  for (const d of dirs) {
    const len = Math.hypot(d.x, d.y, d.z);
    const unit = { x: d.x / len, y: d.y / len, z: d.z / len };
    let previous;
    for (let pulse = 0; pulse < 6; pulse++) {
      const rays = flameRays(unit, pulse);
      assert.equal(rays.length, 3);
      assert.equal(rays[0], unit);
      for (const r of [rays[1], rays[2]]) {
        assert.ok(Math.abs(Math.hypot(r.x, r.y, r.z) - 1) < 1e-9, "unit length");
        const angle = (Math.acos(r.x * unit.x + r.y * unit.y + r.z * unit.z) * 180) / Math.PI;
        assert.ok(Math.abs(angle - 8) < 1e-6, `side ray is 8 degrees off (${angle})`);
      }
      const sum = { x: rays[1].x + rays[2].x, y: rays[1].y + rays[2].y, z: rays[1].z + rays[2].z };
      const along = sum.x * unit.x + sum.y * unit.y + sum.z * unit.z;
      assert.ok(Math.abs(Math.hypot(sum.x, sum.y, sum.z) - along) < 1e-9, "the two sides mirror each other around the centre");
      if (previous) assert.notDeepEqual(rays[1], previous, "the pattern rotates");
      previous = rays[1];
    }
  }
  console.log("ok ray pattern");
}
{ // fire blocks do not end a ray; plants and everything else do
  assert.equal(isFireBlock("minecraft:fire"), true);
  assert.equal(isFireBlock("minecraft:soul_fire"), true);
  assert.equal(isFireBlock("minecraft:campfire"), false);
  assert.equal(isFireBlock("minecraft:short_grass"), false);
  assert.equal(isFireBlock("minecraft:air"), false);
}
{ // extras react at once; every other hit rolls (obsidian and plants are ordinary surfaces since 2026-12-06)
  for (const kind of ["campfire", "candle", "tnt"]) assert.equal(needsRoll(kind), false, kind);
  for (const kind of ["surface"]) assert.equal(needsRoll(kind), true, kind);
}
{ // no fire beside the user: cell centre vs the vertical segment feet..head, 1.5 blocks
  assert.equal(MIN_FIRE_DISTANCE, 1.5);
  const feet = { x: 0.5, y: 64, z: 0.5 };
  const head = { x: 0.5, y: 65.62, z: 0.5 };
  const cell = (x, y, z) => ({ x, y, z });
  assert.equal(tooCloseToBody(cell(0, 64, 1), feet, head), true, "the cell in front, 1 block away");
  assert.equal(tooCloseToBody(cell(0, 65, 1), feet, head), true, "at head height too");
  assert.equal(tooCloseToBody(cell(0, 64, 2), feet, head), false, "2 blocks away");
  assert.equal(tooCloseToBody(cell(0, 66, 0), feet, head), true, "the cell above the head (0.9 above the head point)");
  assert.equal(tooCloseToBody(cell(0, 67, 0), feet, head), false, "2 blocks above the head");
  assert.equal(tooCloseToBody(cell(0, 63, 0), feet, head), true, "the cell below the feet");
  assert.equal(tooCloseToBody(cell(0, 62, 0), feet, head), false, "exactly 1.5 below the feet is allowed (strict limit)");
  // measured to the segment, not to one point: a cell level with the chest is near although far from the feet point
  assert.equal(tooCloseToBody(cell(1, 65, 0), feet, head), true, "diagonal beside the chest");
  assert.equal(tooCloseToBody(cell(2, 64, 0), feet, head), false, "2 blocks to the side");
  assert.equal(tooCloseToBody(cell(0, 64, 1), feet, head, 1.0), false, "the limit is a parameter");
}
{ // the visible jet's reach: 4 in the open, shortened to the first solid block, never below the minimum
  assert.equal(jetReach(undefined), 4);
  assert.equal(jetReach(4.0), 4);
  assert.equal(jetReach(9), 4);
  assert.equal(jetReach(2.5), 2.5);
  assert.equal(jetReach(0.1), 0.5, "a floor so the lifetime never reaches zero");
}
console.log("ok flame rules");
{ // cosmetic jet: leaves the nozzle, points from the nozzle to the centre ray's end point; the centre ray is not touched
  const out = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, reach: 0 };
  const head = { x: 10, y: 65.62, z: 5 };
  const views = [{ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, { x: 0.6, y: -0.8, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }];
  for (const d of views) {
    const ray = { x: d.x, y: d.y, z: d.z };
    const o = { x: head.x + d.x * 0.4, y: head.y + d.y * 0.4, z: head.z + d.z * 0.4 };
    const rayBefore = JSON.stringify([ray, o, head]);
    for (const hit of [undefined, 2.5, 4, 9]) {
      jetShot(head, ray, o, hit, out);
      assert.equal(JSON.stringify([ray, o, head]), rayBefore, "damage/ignition inputs (origin, dir, head) are unchanged");
      const range = hit === undefined || hit >= 4 ? 4 : hit;
      const end = { x: o.x + d.x * range, y: o.y + d.y * range, z: o.z + d.z * range };
      const to = { x: end.x - out.x, y: end.y - out.y, z: end.z - out.z };
      const len = Math.hypot(to.x, to.y, to.z);
      assert.ok(Math.abs(Math.hypot(out.dx, out.dy, out.dz) - 1) < 1e-9, "unit direction");
      assert.ok(Math.abs(out.dx - to.x / len) + Math.abs(out.dy - to.y / len) + Math.abs(out.dz - to.z / len) < 1e-9, "points from the nozzle to the aim point");
      assert.equal(out.reach, Math.max(0.5, jetReach(len) - JET_TIP), "the flight stops JET_TIP short: the sprite's tip ends at the aim point");
      const meanTip = out.reach + 0.02 * 16 + 0.3; // the average extra lifetime (0.02 s at 16 blocks/s) and half the final sprite
      if (len > 1) assert.ok(Math.abs(meanTip - len) < 0.35, `the visible tip (${meanTip.toFixed(2)}) ends near the effect's end (${len.toFixed(2)})`);
      assert.ok(out.reach <= JET_REACH);
      const offset = Math.hypot(out.x - head.x, out.y - head.y, out.z - head.z);
      assert.ok(Math.abs(offset - Math.hypot(0.35, 0.3, 0.5)) < 1e-9, `nozzle ${offset.toFixed(3)} from the eye (also looking up/down)`);
    }
  }
  jetShot(head, { x: 0, y: 0, z: 1 }, { x: 10, y: 65.62, z: 5.4 }, undefined, out);
  assert.ok(out.x < head.x && out.y < head.y && out.z > head.z, "facing +z: nozzle to the right (-x), below, ahead");
  jetShot(head, { x: 1, y: 0, z: 0 }, { x: 10.4, y: 65.62, z: 5 }, undefined, out);
  assert.ok(out.z > head.z, "facing +x: right is +z");
  console.log("ok jet nozzle");
}

{ // melting: what melts into what; packed and blue ice never; the Nether evaporates water
  assert.equal(meltResult("minecraft:ice", "minecraft:overworld"), "minecraft:water");
  assert.equal(meltResult("minecraft:frosted_ice", "minecraft:overworld"), "minecraft:water");
  assert.equal(meltResult("minecraft:ice", "minecraft:nether"), "minecraft:air");
  assert.equal(meltResult("minecraft:frosted_ice", "minecraft:nether"), "minecraft:air");
  for (const id of ["minecraft:snow_layer", "minecraft:snow", "minecraft:powder_snow"]) {
    assert.equal(meltResult(id, "minecraft:overworld"), "minecraft:air");
    assert.equal(meltResult(id, "minecraft:nether"), "minecraft:air");
  }
  for (const id of ["minecraft:packed_ice", "minecraft:blue_ice", "minecraft:stone", "minecraft:water", "minecraft:air", "minecraft:sponge"]) assert.equal(meltResult(id, "minecraft:overworld"), undefined, id);
  // a wet sponge dries in every dimension, with a steam puff; ice and snow have no puff
  for (const dim of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) assert.equal(meltResult("minecraft:wet_sponge", dim), "minecraft:sponge", dim);
  assert.equal(meltPuff("minecraft:wet_sponge"), "minecraft:water_evaporation_bucket_emitter");
  assert.equal(meltPuff("minecraft:ice"), undefined);
}
{ // icicles: the segment toward the attachment decides; only an icicle neighbour there makes a segment breakable
  assert.equal(ICICLE, "minecraft:icicle");
  assert.equal(attachmentSide(true), "above", "hanging: attached above");
  assert.equal(attachmentSide(false), "below", "standing: attached below");
  assert.equal(icicleMelts("minecraft:icicle"), true);
  for (const id of ["minecraft:packed_ice", "minecraft:stone", "minecraft:air", undefined]) assert.equal(icicleMelts(id), false, String(id));
  assert.equal(meltResult("minecraft:icicle", "minecraft:overworld"), undefined, "the block swap table has no icicle: it breaks instead");
  for (const id of ["minecraft:brittle_ice", "minecraft:snow_bricks", "minecraft:packed_ice_bricks", "minecraft:chiseled_packed_ice", "minecraft:ice_crystal"]) {
    assert.equal(meltResult(id, "minecraft:overworld"), undefined, id);
    assert.equal(meltResult(id, "minecraft:nether"), undefined, id);
  }
}
{ // creeper priming: vanilla's flint-and-steel event, once per creeper for its fuse plus a margin; the memory stays small
  assert.equal(CREEPER_PRIME_EVENT, "minecraft:start_exploding_forced");
  // recognised by the family vanilla creeper.json lists (type_family creeper, monster, mob), so other add-ons' creepers count
  assert.equal(CREEPER_FAMILY, "creeper");
  assert.deepEqual(CREEPER_QUERY, { families: ["creeper"] }, "a families-only entity query, no id");
  const creeperJson = readFileSync(new URL("../../../reference/vanilla/current/behavior_packs/vanilla/entities/creeper.json", import.meta.url), "utf8");
  assert.match(creeperJson, /"minecraft:type_family"\s*:\s*\{\s*"family"\s*:\s*\[[^\]]*"creeper"/, "vanilla creepers carry the family");
  assert.ok(creeperJson.includes(`"${CREEPER_PRIME_EVENT}"`), "vanilla creepers define the prime event");
  assert.ok(PRIME_MEMORY_TICKS > CREEPER_FUSE_TICKS && CREEPER_FUSE_TICKS === 30);
  const primed = new Map();
  assert.equal(primeOnce(primed, "a", 0), true);
  assert.equal(primeOnce(primed, "a", 10), false, "remembered");
  assert.equal(primeOnce(primed, "b", 10), true, "another creeper");
  assert.equal(primeOnce(primed, "a", PRIME_MEMORY_TICKS - 1), false);
  assert.equal(primeOnce(primed, "a", PRIME_MEMORY_TICKS), true, "memory over");
  for (let i = 0; i < 100; i++) primeOnce(primed, `c${i}`, 1000 + i * 50); // one creeper every 2.5 s
  assert.ok(primed.size <= 2, `pruned on each priming, size ${primed.size}`);
}
{ // melting gate: setting and game mode only, never doFireTick; ignition still needs doFireTick
  const on = { setting: true, gameMode: "Survival" };
  assert.equal(meltAllowed(on), true);
  assert.equal(meltAllowed({ ...on, setting: undefined }), true, "default on");
  assert.equal(meltAllowed({ ...on, setting: false }), false);
  for (const gameMode of ["Adventure", "Spectator"]) assert.equal(meltAllowed({ ...on, gameMode }), false, gameMode);
  assert.equal(meltAllowed({ ...on, doFireTick: false }), true, "doFireTick is irrelevant");
  assert.equal(fireAllowed({ ...on, doFireTick: false }), false);
}
{ // heating time: the chainsaw's timer on the 5-tick pulse: seen on pulse 1, melts on pulse 2 (0.25 s)
  const aim = newAim();
  const results = [1, 2, 3].map(() => aimAt(aim, 1, 64, 2, PULSE_TICKS, MELT_TICKS));
  assert.deepEqual(results, [false, true, false]);
  const moved = newAim();
  aimAt(moved, 1, 64, 2, PULSE_TICKS, MELT_TICKS);
  assert.equal(aimAt(moved, 2, 64, 2, PULSE_TICKS, MELT_TICKS), false, "another block restarts");
  assert.equal(MELT_TICKS, 5);
}

// ---- projectiles (owner 2026-12-13) ----
{
  const { burnKind, burnPuff, pathInCone, hiddenBehind, BURN_QUERY_RADIUS, BURN_QUERY_AHEAD, MAX_PROJECTILE_SPEED, NOT_BURNT, SMOKE_PUFF } =
    await import("../overkill_weapons_bp/scripts/flame_rules.js");
  const dir = { x: 0, y: 0, z: 1 };
  for (const id of ["minecraft:snowball", "minecraft:ice_ball", "minecraft:llama_spit"]) assert.equal(burnKind(id), "steam", id);
  assert.equal(burnKind("minecraft:arrow"), "smoke");
  for (const id of ["minecraft:egg", "minecraft:fishing_hook", "minecraft:thrown_trident", "okw:grenade_projectile"]) assert.equal(burnKind(id), undefined, id);
  for (const id of NOT_BURNT) assert.equal(burnKind(id), undefined, `${id} is never both burnt and left out of the query`);
  assert.ok(NOT_BURNT.includes("minecraft:egg") && NOT_BURNT.includes("minecraft:fishing_hook"), "owner 2026-12-13: eggs and bobbers stay");
  assert.equal(burnPuff("steam"), "minecraft:water_evaporation_bucket_emitter");
  assert.equal(burnPuff("smoke"), SMOKE_PUFF);
  // the query reaches anything that can enter the cone within one tick: the farthest cone point plus the fastest flight
  const tipEdge = Math.hypot(MAX_RANGE * CONE_COS - BURN_QUERY_AHEAD, MAX_RANGE * Math.sin(Math.acos(CONE_COS)));
  assert.ok(BURN_QUERY_RADIUS >= tipEdge + MAX_PROJECTILE_SPEED && BURN_QUERY_AHEAD <= 2, `radius ${BURN_QUERY_RADIUS} vs ${tipEdge}`);
  assert.ok(MAX_PROJECTILE_SPEED >= 3.15, "a player's crossbow arrow (vanilla power 3.15)");
  // standing still: tested where it is
  assert.ok(pathInCone(origin, dir, { x: 0, y: 65.6, z: 2 }, { x: 0, y: 0, z: 0 }));
  assert.equal(pathInCone(origin, dir, { x: 0, y: 65.6, z: 4.5 }, { x: 0, y: 0, z: 0 }), undefined);
  // passing through between two ticks: from beside the cone to the other side
  assert.ok(pathInCone(origin, dir, { x: -2, y: 65.6, z: 2 }, { x: 4, y: 0, z: 0 }));
  // incoming at crossbow speed from outside the reach: caught on the stretch
  const hit = pathInCone(origin, dir, { x: 0, y: 65.6, z: 6.5 }, { x: 0, y: 0, z: -3.15 });
  assert.ok(hit && hit.z <= 4, "the first point inside");
  // flying away: nothing
  assert.equal(pathInCone(origin, dir, { x: 0, y: 65.6, z: 4.2 }, { x: 0, y: 0, z: 3 }), undefined);
  // sight: a wall a block before it hides it, the face it is stuck in does not
  assert.equal(hiddenBehind(2.9, 3.0), false, "stuck in the face it hit");
  assert.equal(hiddenBehind(2.0, 3.2), true, "behind a full block");
  console.log("ok projectile burn rules");
}
