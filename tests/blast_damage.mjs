import assert from "node:assert/strict";
import { harness } from "./support/harness.mjs";

const player = { id: "player", typeId: "minecraft:player", isValid: true };
const center = { x: 10, y: 64, z: 20 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
// The script runs in its own VM context: compare plain copies of the objects it builds.
const plain = (value) => JSON.parse(JSON.stringify(value));
const damages = (h) => h.calls.filter((c) => c.kind === "damage");

{
  // Vanilla falloff over twice the radius (6 blocks); the thrower is not their own attacker.
  const h = harness();
  const zombie = h.mob("zombie", { ...center });
  const far = h.mob("far", { x: 13, y: 64, z: 20 });
  const self = h.mob("player", { x: 14, y: 64, z: 20 });
  h.dimension.nearby = [zombie, far, self];
  const grenade = h.projectile();
  h.hit("block", grenade, { ...center }, player);
  h.advance(4);
  assert.deepEqual(plain(h.calls.find((c) => c.kind === "query").query), { location: center, maxDistance: 6,
    excludeTypes: ["minecraft:item", "minecraft:xp_orb", "tel_overkill:grenade_projectile"] });
  const [a, b, c] = damages(h);
  near(a.amount, 43);
  near(b.amount, 16.75);
  near(c.amount, ((1 / 9 + 1 / 3) / 2) * 42 + 1);
  for (const d of [a, b]) {
    assert.equal(d.options.cause, "entityExplosion");
    assert.equal(d.options.damagingEntity, player);
  }
  assert.deepEqual(plain(c.options), { cause: "entityExplosion" });
  const detonation = h.calls.find((call) => call.kind === "detonate");
  assert.equal(detonation.event, "tel_overkill:detonate");
  assert.ok(h.calls.indexOf(detonation) > h.calls.indexOf(c), "damage first, then the harmless engine blast");
  console.log("ok scripted blast: vanilla falloff, thrower credited, harmless visual blast");
}

{
  // Cover: a wall hides the feet and middle rays (shallow), the head ray clears it.
  const h = harness();
  h.dimension.nearby = [h.mob("zombie", { x: 13, y: 64, z: 20 })];
  h.dimension.blocked = (from, direction) => direction.y < 0.4;
  h.hit("block", h.projectile(), { ...center }, player);
  h.advance(4);
  near(damages(h)[0].amount, ((1 / 36 + 1 / 6) / 2) * 42 + 1);

  const hidden = harness();
  hidden.dimension.nearby = [hidden.mob("zombie", { x: 13, y: 64, z: 20 })];
  hidden.dimension.blocked = () => true;
  hidden.hit("block", hidden.projectile(), { ...center }, player);
  hidden.advance(4);
  assert.equal(damages(hidden).length, 0, "fully behind a wall: no damage");
  console.log("ok scripted blast: cover reduces or blocks the damage");
}

{
  // A thrower who left during the landing delay: the damage names the grenade.
  const h = harness(), thrower = { ...player };
  h.dimension.nearby = [h.mob("zombie", { ...center })];
  const grenade = h.projectile();
  h.hit("block", grenade, { ...center }, thrower);
  h.advance();
  thrower.isValid = false;
  h.advance(3);
  assert.equal(damages(h)[0].options.damagingEntity, grenade);

  // Grenade and thrower both gone: the damage still lands, with no attacker.
  const bare = harness(), gone = bare.projectile();
  bare.dimension.nearby = [bare.mob("zombie", { ...center })];
  bare.hit("block", gone, { ...center });
  gone.isValid = false;
  bare.advance(4);
  assert.deepEqual(plain(damages(bare)[0].options), { cause: "entityExplosion" });
  console.log("ok scripted blast: attacker falls back to the grenade, then to none");
}

{
  // A dispenser grenade has no thrower; its damage names the grenade.
  const h = harness();
  h.dimension.nearby = [h.mob("zombie", { ...center })];
  const grenade = h.projectile();
  h.hit("block", grenade, { ...center });
  h.advance(4);
  assert.equal(damages(h)[0].options.damagingEntity, grenade);
  console.log("ok scripted blast: dispenser damage names the grenade");
}

{
  // Line of sight is a step-limited block ray judged by its exact distance (MCPE-237014, MCPE-183984, MCPE-223452): a wall that
  // lies only diagonally between the blast and the mob still shields it, in positive and in negative coordinates.
  const column = (cells, from = 62, to = 68) => new Set(cells.flatMap(([x, z]) => Array.from({ length: to - from + 1 }, (_, i) => `${x},${from + i},${z}`)));
  const run = (centre, at, cells) => {
    const h = harness();
    h.dimension.nearby = [h.mob("zombie", at)];
    h.dimension.solid = column(cells);
    h.hit("block", h.projectile(), centre, player);
    h.advance(4);
    return damages(h).length;
  };
  // Positive: a wall 3 cells along both axes, the mob 4 along both (distance 5.7: a plain 5.7 step budget stops after 5 cells).
  const east = { x: 10.5, y: 64.5, z: 20.5 };
  assert.equal(run(east, { x: 14.5, y: 64, z: 24.5 }, [[13, 23], [13, 22], [12, 23]]), 0, "diagonal wall shields");
  assert.equal(run(east, { x: 14.5, y: 64, z: 24.5 }, []), 1, "no wall: hit");
  // A wall BEHIND the mob (beyond the ray's length) does not shield it, however generous the step budget.
  assert.equal(run(east, { x: 14.5, y: 64, z: 24.5 }, [[16, 26], [16, 25], [15, 26]]), 1, "wall beyond the mob: hit");
  // Negative coordinates: the same, mirrored across the origin.
  const west = { x: -9.5, y: 64.5, z: -19.5 };
  assert.equal(run(west, { x: -5.5, y: 64, z: -15.5 }, [[-8, -18], [-8, -17], [-7, -18], [-7, -17]]), 0, "diagonal wall at negative coordinates shields");
  assert.equal(run(west, { x: -5.5, y: 64, z: -15.5 }, [[-4, -14], [-4, -13], [-3, -14]]), 1, "negative: wall beyond the mob, hit");
  assert.equal(run(west, { x: -5.5, y: 64, z: -15.5 }, []), 1, "negative: no wall, hit");
  console.log("ok scripted blast: diagonal and negative-coordinate walls shield, a wall behind the mob does not");
}
{
  // A launched grenade (launcher.js sets the projectile's owner): a hit event without `source` still names the shooter.
  const h = harness();
  h.dimension.nearby = [h.mob("zombie", { ...center })];
  const grenade = h.projectile();
  grenade.owner = player;
  h.hit("block", grenade, { ...center }, undefined);
  h.advance(4);
  assert.equal(damages(h)[0].options.damagingEntity, player);
  console.log("ok launched grenade: the owner is the attacker when the event has no source");
}
