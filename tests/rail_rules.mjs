// Pure Railgun rules (rail_rules.js): refusal, the charge clock, release, spending, hit sorting, the beam segment.
import assert from "node:assert/strict";
import {
  CHARGE_TICKS, CHARGE_STEP, CHARGE_SEGMENTS, HUM_EVERY, SPARK_EVERY, RANGE, TARGET_CAP, SPARK_MAX,
  refuseReason, openCharge, chargeTick, releaseAction, afterShot, sortHits, beamSegment,
} from "../overkill_weapons_bp/scripts/rail_rules.js";

{ // refusal: water first (Creative too), empty outside Creative
  assert.equal(refuseReason({ damage: 0, max: 20, creative: false, submerged: true }), "water");
  assert.equal(refuseReason({ damage: 20, max: 20, creative: true, submerged: true }), "water");
  assert.equal(refuseReason({ damage: 20, max: 20, creative: false, submerged: false }), "empty");
  assert.equal(refuseReason({ damage: 20, max: 20, creative: true, submerged: false }), undefined, "Creative fires on empty");
  assert.equal(refuseReason({ damage: 19, max: 20, creative: false, submerged: false }), undefined);
  console.log("ok refusal");
}
{ // the charge: spin-up clips 1..3 every 0.5 s (clip 0 is the use start), ready exactly at 2 s, then a hum and sparks every
  // half second; water checks every 5 ticks
  const s = openCharge({ damage: 0, max: 20, creative: false });
  const log = [];
  for (let t = 1; t <= CHARGE_TICKS + 40; t++) for (const a of chargeTick(s)) log.push([t, a]);
  assert.deepEqual(log.filter(([, a]) => a === "ready"), [[CHARGE_TICKS, "ready"]]);
  assert.deepEqual(log.filter(([, a]) => a === "charge").map(([t]) => t), [10, 20, 30]);
  assert.equal(CHARGE_SEGMENTS, 4);
  assert.equal(s.segment, CHARGE_SEGMENTS - 1, "the last clip played before ready");
  assert.deepEqual(log.filter(([, a]) => a === "hum").map(([t]) => t), [1, 2, 3, 4].map((k) => CHARGE_TICKS + k * HUM_EVERY));
  assert.equal(log.filter(([, a]) => a === "spark").length, 40 / SPARK_EVERY);
  assert.equal(log.filter(([, a]) => a === "waterCheck").length, (CHARGE_TICKS + 40) / 5);
  console.log("ok charge clock");
}
{ // release: early = cancel, charged = fire; spending (Creative free, never past empty)
  const s = openCharge({ damage: 3, max: 20, creative: false });
  for (let t = 1; t < CHARGE_TICKS; t++) chargeTick(s);
  assert.equal(releaseAction(s), "cancel", "one tick short");
  chargeTick(s);
  assert.equal(releaseAction(s), "fire");
  assert.equal(afterShot({ damage: 3, max: 20, creative: false }), 4);
  assert.equal(afterShot({ damage: 3, max: 20, creative: true }), 3);
  assert.equal(afterShot({ damage: 20, max: 20, creative: false }), 20);
  console.log("ok release and spending");
}
{ // hits: closest first, wall cuts, shooter skipped, fireballs destroyed but not counted, projectiles and items ignored, pvp, cap
  const e = (id, typeId = "minecraft:zombie", families = []) => ({ id, typeId, families });
  const isProjectile = (entity) => entity.families.includes("projectile");
  const hits = [
    { entity: e("far"), distance: 30 },
    { entity: e("me", "minecraft:player"), distance: 0 },
    { entity: e("fb", "minecraft:fireball", ["projectile", "fireball"]), distance: 5 },
    { entity: e("arrow", "minecraft:arrow", ["projectile"]), distance: 6 },
    { entity: e("item", "minecraft:item"), distance: 7 },
    { entity: e("near"), distance: 3 },
    { entity: e("friend", "minecraft:player"), distance: 4 },
  ];
  const run = (opts) => sortHits(hits, { shooterId: "me", wall: RANGE, pvp: true, isProjectile, ...opts });
  let out = run({});
  assert.deepEqual(out.targets.map((h) => h.entity.id), ["near", "friend", "far"]);
  assert.deepEqual(out.fireballs.map((h) => h.entity.id), ["fb"]);
  out = run({ wall: 10 });
  assert.deepEqual(out.targets.map((h) => h.entity.id), ["near", "friend"], "behind the wall: not hit");
  out = run({ pvp: false });
  assert.deepEqual(out.targets.map((h) => h.entity.id), ["near", "far"], "pvp off spares players");
  out = sortHits([{ entity: e("x"), distance: RANGE + 1 }], { shooterId: "me", wall: 999, pvp: true, isProjectile });
  assert.equal(out.targets.length, 0, "beyond the range");
  const crowd = Array.from({ length: 15 }, (_, i) => ({ entity: e(`m${i}`), distance: i + 1 }));
  crowd.push({ entity: e("fb2", "minecraft:small_fireball", ["projectile"]), distance: 14.5 });
  out = sortHits(crowd, { shooterId: "me", wall: RANGE, pvp: true, isProjectile });
  assert.equal(out.targets.length, TARGET_CAP);
  assert.deepEqual(out.fireballs.map((h) => h.entity.id), ["fb2"], "a fireball past the cap is still destroyed");
  console.log("ok hit sorting");
}
{ // the beam segment: starts at the muzzle (right of the eye), ends on the eye ray's end; sparks scale and cap
  const eye = { x: 0, y: 65.62, z: 0 };
  const seg = beamSegment(eye, { x: 0, y: 0, z: 1 }, 20, {});
  assert.ok(seg.x < 0, "looking south (+z), right is -x");
  assert.ok(seg.y === eye.y && seg.z > 0, "at the crosshair's height (owner 2026-12-13), ahead of the eye");
  const end = { x: seg.x + seg.dx * seg.length, y: seg.y + seg.dy * seg.length, z: seg.z + seg.dz * seg.length };
  assert.ok(Math.hypot(end.x - 0, end.y - eye.y, end.z - 20) < 1e-9, "ends where the eye ray ends");
  assert.ok(Math.abs(seg.mz - (seg.z + 20) / 2) < 1e-9, "midpoint");
  assert.equal(seg.sparks, Math.round(seg.length / 2));
  assert.equal(beamSegment(eye, { x: 0, y: 0, z: 1 }, 500, {}).sparks, SPARK_MAX);
  const up = beamSegment(eye, { x: 0, y: 1, z: 0 }, 10, {});
  assert.ok(Number.isFinite(up.x) && Number.isFinite(up.dx), "straight up has no yaw, still a segment");
  console.log("ok beam segment");
}
