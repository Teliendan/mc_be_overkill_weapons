// Pure flame rules: cone filter, damage cadence, pvp rule, ray pattern.
import assert from "node:assert/strict";
import {
  bodyInCone, CONE_COS, MAX_RANGE, EXCLUDED_TYPES, damagePulse, canHurt, inCone, flameRays, DAMAGE, BURN_SECONDS, PULSE_TICKS,
} from "../overkill_weapons_bp/scripts/flame_rules.js";

const origin = { x: 0, y: 65.6, z: 0 };
const dir = { x: 0, y: 0, z: 1 };
const at = (angleDegrees, dist) => {
  const a = (angleDegrees * Math.PI) / 180;
  return { x: Math.sin(a) * dist, y: origin.y, z: Math.cos(a) * dist };
};

{ // cone: 25 degrees and 3.2 blocks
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
{ // excluded types cover the items, orbs, our grenade and the common projectiles
  for (const id of ["minecraft:item", "minecraft:xp_orb", "okw:grenade_projectile", "minecraft:arrow", "minecraft:snowball"]) assert.ok(EXCLUDED_TYPES.includes(id), id);
  assert.ok(!EXCLUDED_TYPES.includes("minecraft:player"));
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
console.log("ok flame rules");
