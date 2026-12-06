// Reach is a Euclidean distance, not a step budget (owner 2026-12-05, 1.26.65: the Chainsaw cleared a taxicab diamond, a vanilla
// axe a near-square). The mock's block ray is step-limited like the engine appears to be (flame_mock.mjs traverse), so the OLD
// call (maxDistance = reach) reproduces the diamond here and the fix gives the Euclidean shape. Design: docs/design/weapons.md 16.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scenario, startUse, stopUse, mock, errors } from "./support/flame_scenario.mjs";
import { VANILLA_REACH } from "../overkill_weapons_bp/scripts/saw_rules.js";

const REACH = VANILLA_REACH.pointer.other.block; // the Chainsaw's Survival block reach (keyboard, mouse, controller)
import { blockInReach, hitDistance, reachBudget } from "../overkill_weapons_bp/scripts/ray_reach.js";

const AXE = "minecraft:is_axe_item_destructible";
const EYE = { x: 0.5, y: 65.62, z: 0.5 };
const N = 8; // the wall fills the quadrant x, z in 0..N-1 (the user's own cell stays free): the user stands at its outer corner

// Cut everything reachable from EYE, standing still, level view: sweep the yaw finely and cast until nothing is hit.
// `cast(dimension, origin, dir)` is the block ray under test. Returns the set of cut cells "x,z".
async function sweep(cast) {
  const { world } = await scenario({ weapon: "okw:chainsaw" });
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) if (x || z) world.set(x, 65, z, "minecraft:oak_log", { tags: [AXE] });
  const cut = new Set();
  for (let yaw = 0; yaw <= 90; yaw += 0.1) {
    const r = (yaw * Math.PI) / 180;
    const dir = { x: Math.sin(r), y: 0, z: Math.cos(r) };
    for (let hit = cast(world.dimension, EYE, dir); hit; hit = cast(world.dimension, EYE, dir)) {
      cut.add(`${hit.block.x},${hit.block.z}`);
      world.set(hit.block.x, 65, hit.block.z, "minecraft:air");
    }
  }
  return cut;
}
// Euclidean distance from the eye to the nearest point of a cell (the axe's measure, and what a progressive clear reaches).
const nearest = (x, z) => Math.hypot(Math.max(x - EYE.x, 0, EYE.x - x - 1), Math.max(z - EYE.z, 0, EYE.z - z - 1));
const map = (cut) => {
  const rows = [];
  for (let z = N - 1; z >= 0; z--) {
    let row = "";
    for (let x = 0; x < N; x++) row += !x && !z ? "@" : cut.has(`${x},${z}`) ? "#" : ".";
    rows.push(row);
  }
  return rows.join("\n");
};

const oldCast = (dimension, origin, dir) => dimension.getBlockFromRay(origin, dir, { maxDistance: REACH, includePassableBlocks: false });
const newCast = (dimension, origin, dir) => blockInReach(dimension, origin, dir, REACH, { maxDistance: 0, includePassableBlocks: false });
const oldCut = await sweep(oldCast);
const newCut = await sweep(newCast);

{ // the OLD call is a taxicab diamond: the staircase |dx| + |dz| <= const (the owner's triangle), missing cells inside the Euclidean reach
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
    if (!x && !z) continue;
    assert.equal(oldCut.has(`${x},${z}`), x + z <= 5, `old shape is the L1 diamond (REACH 5.2 floors to 5 cells), cell ${x},${z}\n${map(oldCut)}`);
  }
  assert.ok(!oldCut.has("3,3") && nearest(3, 3) <= REACH, "cell (3,3) is 3.5 away yet the old ray never reaches it");
}
{ // the FIX: reachable = nearest hit point within REACH (Euclidean); cells within 0.15 of the limit may go either way
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
    if (!x && !z) continue;
    const d = nearest(x, z);
    if (Math.abs(d - REACH) < 0.15) continue;
    assert.equal(newCut.has(`${x},${z}`), d <= REACH, `cell ${x},${z} at ${d.toFixed(2)}: reachable iff within ${REACH}\n${map(newCut)}`);
  }
  for (const c of oldCut) assert.ok(newCut.has(c), "the fix never loses a cell the old call reached");
  assert.ok(newCut.size > oldCut.size + 8, `the fix reaches clearly more (${newCut.size} vs ${oldCut.size})`);
  // along an axis the old and the fixed ray agree (the near-square edges of the axe)
  for (let i = 1; i <= 5; i++) assert.ok(newCut.has(`${i},0`) && newCut.has(`0,${i}`) && oldCut.has(`${i},0`));
}
{ // the distance is the exact ray distance to the hit face's plane: all six faces, negative coordinates, a garbage faceLocation
  // (MCPE-223452: fractional part of the world point, wrong at negative coordinates; here all zeros, the worst case)
  const cases = [["x", 1], ["x", -1], ["y", 1], ["y", -1], ["z", 1], ["z", -1]];
  for (const [axis, sign] of cases) for (const [d, expected] of [[5.1, true], [5.3, false]]) {
    const { world } = await scenario({ weapon: "okw:chainsaw" });
    world.badFaceLocation = true;
    const block = { x: -7, y: -3, z: -9 };
    world.set(block.x, block.y, block.z, "minecraft:oak_log", { tags: [AXE] });
    const origin = { x: block.x + 0.37, y: block.y + 0.61, z: block.z + 0.23 };
    // the plane the ray meets: the near face, d away from the origin along the axis
    origin[axis] = sign > 0 ? block[axis] - d : block[axis] + 1 + d;
    const dir = { x: 0, y: 0, z: 0, [axis]: sign };
    const hit = blockInReach(world.dimension, origin, dir, REACH, { maxDistance: 0, includePassableBlocks: false });
    assert.equal(!!hit, expected, `axis ${axis} sign ${sign} distance ${d}: in reach iff within ${REACH} (faceLocation ignored)`);
    if (hit) assert.ok(Math.abs(hitDistance(hit, origin, dir) - d) < 1e-9, `exact distance ${d}, face ${hit.face}`);
  }
  // an oblique ray: exact distance to the plane, not to the corner
  const { world } = await scenario({ weapon: "okw:chainsaw" });
  world.badFaceLocation = true;
  world.set(-5, -2, -5, "minecraft:oak_log", { tags: [AXE] });
  const origin = { x: -9.5, y: -1.5, z: -8.5 };
  const dir = { x: 4.0, y: -0.2, z: 3.4 };
  const len = Math.hypot(dir.x, dir.y, dir.z);
  dir.x /= len; dir.y /= len; dir.z /= len;
  const hit = world.dimension.getBlockFromRay(origin, dir, { maxDistance: 20 });
  assert.ok(hit, "oblique ray hits");
  const plane = { West: [-5, "x"], North: [-5, "z"] }[hit.face];
  assert.ok(plane, `entered through a side face (${hit.face})`);
  const exact = (plane[0] - origin[plane[1]]) / dir[plane[1]];
  assert.ok(Math.abs(hitDistance(hit, origin, dir) - exact) < 1e-9, "oblique: distance to the face plane");
  // a ray parallel to the face plane falls back to the nearest point of the box instead of dividing by zero
  const near = hitDistance({ block: { x: 0, y: 0, z: 0 }, face: "East" }, { x: 4, y: 0.5, z: 0.5 }, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(near - 3) < 1e-9, "parallel ray: nearest point of the block box");
}
{ // the budget covers the worst 3D diagonal and the helper keeps the one-ray cost
  assert.ok(reachBudget(REACH) >= Math.ceil(REACH * Math.sqrt(3)));
  const { world } = await scenario({ weapon: "okw:chainsaw" });
  world.set(3, 66, 3, "minecraft:oak_log", { tags: [AXE] }); // up-diagonal block
  const dir = { x: 2.5, y: 1.0, z: 2.5 };
  const len = Math.hypot(dir.x, dir.y, dir.z);
  dir.x /= len; dir.y /= len; dir.z /= len;
  assert.ok(blockInReach(world.dimension, EYE, dir, REACH, { maxDistance: 0 }), "a 3D diagonal hit at ~3.6 blocks is found");
  assert.equal(world.counts.getBlockFromRay, 1, "one native ray per call");
}
{ // through the real saw: the diagonal cell (3,3) is cut standing still (the old code never cut it)
  const { world, player } = await scenario({ weapon: "okw:chainsaw" });
  player.location = { x: 0.5, y: 64, z: 0.5 };
  player.view = { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 };
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) if (x || z) world.set(x, 65, z, "minecraft:oak_log", { tags: [AXE] });
  startUse(player);
  await mock.advance(8 * 8);
  stopUse(player);
  assert.ok(world.log.commands.includes("setblock 3 65 3 air destroy"), "the diagonal cuts its way in to (3,3)");
  assert.ok(!world.log.commands.includes("setblock 5 65 5 air destroy"), "(5,5), 6.4 away, is not cut");
  assert.deepEqual(errors, []);
}
{ // line of sight to a mob across a diagonal: a wall block that only the diagonal path meets still blocks the saw's cone hit
  const hurtBy = async (wall) => {
    const { world, player } = await scenario({ weapon: "okw:chainsaw" });
    player.location = { x: 0.3, y: 64, z: 0.5 };
    const feet = { x: 1.7, y: 64, z: 1.7 }; // mid-body 2.0 from the eye, inside the cone range
    const d = { x: feet.x - 0.3, y: 64.8 - 65.62, z: feet.z - 0.5 };
    const len = Math.hypot(d.x, d.y, d.z);
    player.view = { x: d.x / len, y: d.y / len, z: d.z / len };
    const mob = world.mob("m", feet.x, feet.y, feet.z);
    if (wall) world.set(1, 64, 1, "minecraft:stone");
    // the OLD line-of-sight call (maxDistance = the distance) as the step-limited engine measures it
    const old = world.dimension.getBlockFromRay({ x: 0.3, y: 65.62, z: 0.5 }, player.view, { maxDistance: len });
    startUse(player);
    await mock.advance(12);
    stopUse(player);
    return { damaged: mob.damage.length > 0, oldSeesWall: !!old };
  };
  const open = await hurtBy(false);
  assert.ok(open.damaged, "no wall: the mob is hurt");
  const walled = await hurtBy(true);
  assert.ok(!walled.oldSeesWall, "the old step-limited line-of-sight ray misses this diagonal wall");
  assert.ok(!walled.damaged, "the fixed line of sight sees the wall: the mob behind it is not hurt");
}

// the maps for the report
const dir = fileURLToPath(new URL("../../../temp/overkill_weapons/", import.meta.url));
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}reach_shape.txt`, `Chainsaw reach on a flat eye-level log wall, standing at the outer corner (@), REACH ${REACH}, # = cut, one cell per char (+x right, +z up)\n\nOLD: maxDistance = REACH (step budget, taxicab diamond)\n${map(oldCut)}\n\nNEW: blockInReach (Euclidean hit distance <= REACH)\n${map(newCut)}\n`, { encoding: "utf8" });
console.log("ok reach is Euclidean: old = L1 diamond, new = nearest-point circle");
