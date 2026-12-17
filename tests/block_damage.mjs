import assert from "node:assert/strict";
import { harness } from "./support/harness.mjs";

// World setting tel_overkill:block_damage picks which native blast the grenade triggers after the damage.
const player = { id: "player", typeId: "minecraft:player", isValid: true };
const center = { x: 10, y: 64, z: 20 };

function detonation(settings, centre) {
  const h = harness(settings);
  if (centre) h.dimension.centre = centre;
  h.dimension.nearby = [h.mob("zombie", { ...center })];
  h.hit("block", h.projectile(), { ...center }, player, "Up");
  h.advance(4);
  const damage = h.calls.find((c) => c.kind === "damage");
  const detonate = h.calls.find((c) => c.kind === "detonate");
  assert.ok(damage && detonate && h.calls.indexOf(damage) < h.calls.indexOf(detonate), "damage first, then the blast");
  return detonate.event;
}

{
  assert.equal(detonation({}), "tel_overkill:detonate", "setting missing: default harmless blast");
  assert.equal(detonation({ "tel_overkill:block_damage": false }), "tel_overkill:detonate");
  assert.equal(detonation({ "tel_overkill:block_damage": "true" }), "tel_overkill:detonate", "unexpected value: default");
  console.log("ok block damage off: the harmless blast, as before");
}

{
  assert.equal(detonation({ "tel_overkill:block_damage": true }), "tel_overkill:detonate_blocks");
  console.log("ok block damage on: the block-breaking blast");
}

{
  // Like TNT: no block damage in water; the underwater-proof harmless blast stays.
  const on = { "tel_overkill:block_damage": true };
  assert.equal(detonation(on, { typeId: "minecraft:water", isLiquid: true, isWaterlogged: false }), "tel_overkill:detonate");
  assert.equal(detonation(on, { typeId: "minecraft:oak_fence", isLiquid: false, isWaterlogged: true }), "tel_overkill:detonate");
  assert.equal(detonation(on, { typeId: "minecraft:air", isLiquid: false, isWaterlogged: false }), "tel_overkill:detonate_blocks");
  console.log("ok block damage on, in water: the harmless blast");
}
