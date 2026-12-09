// WORKAROUND (docs/workarounds.md in the workspace; re-check after every game update): exact-distance block rays. Candidate
// replacement: `usePreciseRaycast` on Block/EntityRaycastOptions, beta in 26.70; replace when it is stable.
// Block rays measured as a distance (no engine import; shared by the Chainsaw, the Flamethrower and the grenade blast;
// tested in tests/reach_shape.mjs and tests/blast_damage.mjs). Design: docs/design/weapons.md, "Block rays and reach".
// The engine's `maxDistance` on a block ray is a budget of voxel STEPS (Manhattan), not a Euclidean length: a diagonal ray stops
// short (Mojira MCPE-237014), and the value is floored (MCPE-183984). Verified in game by the owner, 1.26.65, 2026-12-05
// (the Chainsaw cleared a taxicab diamond |dx|+|dz| <= const, a vanilla axe a near-square). A diagonal ray crosses
// |dx|+|dy|+|dz| cells, at worst sqrt(3) x the length. So: cast with a budget that covers the worst diagonal, then judge the hit by
// its exact distance.
export const reachBudget = (reach) => Math.ceil(reach * Math.sqrt(3)) + 1;
// Distance from `origin` along the unit `dir` to the plane of the hit face: the exact ray distance, no faceLocation (it has a
// per-face, per-sign quirk: Mojira MCPE-223452 fractional part of the world point, measured from the far side at negative
// coordinates and y 0 on the top face; MCPE-227192 side faces offset about 2 px). A ray parallel to that plane, or an unknown
// face, falls back to the distance to the nearest point of the block's box.
const FACE_PLANE = { East: ["x", 1], West: ["x", 0], Up: ["y", 1], Down: ["y", 0], South: ["z", 1], North: ["z", 0] };
export function hitDistance(hit, origin, dir) {
  const plane = FACE_PLANE[hit.face];
  if (plane) {
    const [axis, side] = plane;
    if (Math.abs(dir[axis]) > 1e-6) return Math.max(0, (hit.block[axis] + side - origin[axis]) / dir[axis]);
  }
  const { x, y, z } = hit.block;
  return Math.hypot(Math.max(x - origin.x, 0, origin.x - x - 1), Math.max(y - origin.y, 0, origin.y - y - 1), Math.max(z - origin.z, 0, origin.z - z - 1));
}
// The block ray hit within Euclidean `reach` of `origin`, or undefined. `options` is the caller's reusable ray options object:
// its maxDistance is set here to the step budget. One native ray, nothing allocated.
export function blockInReach(dimension, origin, dir, reach, options) {
  options.maxDistance = reachBudget(reach);
  const hit = dimension.getBlockFromRay(origin, dir, options);
  return hit && hitDistance(hit, origin, dir) <= reach ? hit : undefined;
}
// Is there a block hit strictly before `distance` along the unit `dir` (the blast's line of sight to a point)?
export function blockBefore(dimension, origin, dir, distance, options) {
  options.maxDistance = reachBudget(distance);
  const hit = dimension.getBlockFromRay(origin, dir, options);
  return !!hit && hitDistance(hit, origin, dir) < distance;
}
