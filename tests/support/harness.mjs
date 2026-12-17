import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../../overkill_weapons_bp/scripts/main.js", import.meta.url), "utf8")
  .replace(/^import \{ world, system, EntityDamageCause \} from "@minecraft\/server";\r?\n/, "")
  .replace(/^import \{ blockBefore \} from "\.\/ray_reach\.js";\r?\n/m, readFileSync(new URL("../../overkill_weapons_bp/scripts/ray_reach.js", import.meta.url), "utf8").replace(/^export /gm, "")) // the real ray helpers, inlined
  .replace(/^import \{ burnHandlers \} from "\.\/flame_weapon\.js";\r?\n/m, "") // the Flamethrower's registry: a Map given below
  .replace(/^import "\.\/[a-z_]+\.js";\r?\n/gm, ""); // sibling modules have their own suites

const NORMALS = {
  Up: [0, 1, 0], Down: [0, -1, 0], East: [1, 0, 0], West: [-1, 0, 0], North: [0, 0, -1], South: [0, 0, 1],
};

function blockHit(location, spec) {
  const { face, block, hitVector } = typeof spec === "string" ? { face: spec } : spec;
  const [nx, ny, nz] = NORMALS[face];
  const cell = block ?? {
    x: Math.floor(location.x - nx / 2), y: Math.floor(location.y - ny / 2), z: Math.floor(location.z - nz / 2),
  };
  return { hitVector: hitVector ?? { x: -nx, y: -ny, z: -nz },
    getBlockHit: () => ({ face, block: { location: cell } }) };
}

// `packSettings` is what world.getPackSettings() returns (the owner's world settings).
export function harness(packSettings = {}) {
  let tick = 0;
  const queue = [];
  const handlers = {};
  const calls = [];
  const signal = (name) => ({ subscribe: (callback) => { handlers[name] = callback; } });
  const schedule = (callback, delay = 1) => queue.push({ at: tick + delay, callback });
  const world = {
    getPackSettings: () => packSettings,
    afterEvents: {
    worldLoad: signal("load"), projectileHitBlock: signal("block"), projectileHitEntity: signal("entity"),
  } };
  const burnHandlers = new Map();
  runInNewContext(source, { world, burnHandlers, system: { run: schedule, runTimeout: schedule,
    // A job advances one step per tick (the engine may run more; one step is the unit the budget counts).
    runJob: (generator) => { const tickJob = () => { if (!generator.next().done) schedule(tickJob); }; schedule(tickJob); } },
    EntityDamageCause: { entityExplosion: "entityExplosion" } });
  handlers.load();
  const record = (kind, location) => calls.push({ kind, tick, location: { ...location } });
  const dimension = {
    spawnParticle: (id, location) => record("particle", location),
    // Tests fill `nearby` (what the engine's query returns) and may set `blocked(center, direction, maxDistance)`.
    nearby: [],
    blocked: () => false,
    // The block at the blast centre (getBlock); tests may replace it, e.g. with water.
    centre: { typeId: "minecraft:air", isLiquid: false, isWaterlogged: false },
    getBlock() { return this.centre; },
    getEntities(query) {
      record("query", query.location);
      calls[calls.length - 1].query = query;
      return this.nearby;
    },
    // Tests may also fill `solid` with "x,y,z" keys: a step-limited ray (exact voxel traversal, `maxDistance` = most cells entered,
    // like the engine) that reports the hit face and block. `blocked(...)` is the simple switch: a hit at the start cell.
    solid: new Set(),
    getBlockFromRay(center, direction, options) {
      record("ray", center);
      if (this.blocked(center, direction, options.maxDistance)) return { block: { x: Math.floor(center.x), y: Math.floor(center.y), z: Math.floor(center.z) } };
      if (!this.solid.size) return undefined;
      let x = Math.floor(center.x), y = Math.floor(center.y), z = Math.floor(center.z);
      const step = [Math.sign(direction.x), Math.sign(direction.y), Math.sign(direction.z)];
      const delta = [direction.x, direction.y, direction.z].map((v) => (v ? Math.abs(1 / v) : Infinity));
      const c = [center.x, center.y, center.z], cell = [x, y, z];
      const next = c.map((v, i) => (step[i] ? (step[i] > 0 ? cell[i] + 1 - v : v - cell[i]) * delta[i] : Infinity));
      const faces = [["West", "East"], ["Down", "Up"], ["North", "South"]]; // entered cell: the face we crossed
      for (let steps = 1; steps <= options.maxDistance; steps++) {
        const axis = next[0] <= next[1] && next[0] <= next[2] ? 0 : next[1] <= next[2] ? 1 : 2;
        cell[axis] += step[axis];
        next[axis] += delta[axis];
        if (this.solid.has(cell.join(","))) return { face: faces[axis][step[axis] > 0 ? 0 : 1], block: { x: cell[0], y: cell[1], z: cell[2] } };
      }
      return undefined;
    },
  };
  // A mob standing at `location`, `height` blocks tall; applyDamage records its arguments.
  const mob = (id, location, height = 1.8) => ({
    id, typeId: "minecraft:zombie", location, isValid: true,
    getHeadLocation: () => ({ ...location, y: location.y + height * 0.9 }),
    applyDamage(amount, options) {
      record("damage", location);
      Object.assign(calls[calls.length - 1], { target: id, amount, options });
      return true;
    },
  });
  const projectile = (id = "grenade-1", typeId = "tel_overkill:grenade_projectile") => ({
    id, typeId, isValid: true,
    clearVelocity() { record("stop", {}); },
    teleport(location) { record("land", location); },
    triggerEvent(event) { record("detonate", {}); calls[calls.length - 1].event = event; },
    // for the Flamethrower path (burnHandlers): where it flies, who threw it
    location: { x: 10, y: 66, z: 20 }, dimension, owner: undefined,
    getComponent(name) { return name === "minecraft:projectile" ? { owner: this.owner } : undefined; },
  });
  return {
    calls, dimension, projectile, mob, burnHandlers,
    // `face` is a face name (head-on hit, reported on the face) or { face, block, hitVector }.
    hit(kind, entity, location = { x: 10, y: 64, z: 20 }, source, face) {
      handlers[kind]({ projectile: entity, dimension, location, source,
        ...(face ? blockHit(location, face) : {}) });
    },
    advance(count = 1) {
      for (let n = 0; n < count; n++) {
        tick++;
        const due = queue.filter((job) => job.at <= tick);
        for (const job of due) {
          queue.splice(queue.indexOf(job), 1);
          job.callback();
        }
      }
    },
  };
}
