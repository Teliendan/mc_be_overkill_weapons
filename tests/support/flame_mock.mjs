// Fake voxel world, player and mobs for the flame glue tests (the engine rules are NOT simulated: rays march a voxel
// grid, queries filter by distance; placed fire never burns, spreads or goes out). `world.set(..., { passable: true })` makes
// a custom block passable (a custom flower); vanilla ids in PASSABLE are passable by default. Every native call is counted by name in `counts`.
const PASSABLE = new Set(["minecraft:short_grass", "minecraft:poppy", "minecraft:fire", "minecraft:soul_fire", "minecraft:vine", "minecraft:tallgrass", "minecraft:snow_layer", "minecraft:powder_snow", "minecraft:web", "minecraft:glow_lichen", "minecraft:torch"]);
const LIQUIDS = new Set(["minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava"]); // a melt's setType("minecraft:water") is a liquid
const STEP = { x: ["East", "West"], y: ["Up", "Down"], z: ["South", "North"] };
// Vanilla type families and events of the mobs the tests spawn (reference/vanilla/current behavior_packs/vanilla/entities).
const VANILLA_FAMILIES = {
  "minecraft:creeper": ["creeper", "monster", "mob"],
  "minecraft:zombie": ["zombie", "undead", "monster", "mob"],
  "minecraft:player": ["player"],
  "minecraft:arrow": ["arrow", "projectile"],
  "minecraft:snowball": ["snowball", "projectile"],
  "minecraft:ice_ball": ["projectile", "ice_ball"],
  "minecraft:llama_spit": ["projectile", "llama_spit"],
  "minecraft:egg": ["projectile", "egg"],
  "minecraft:splash_potion": ["projectile", "splash_potion"],
  "okw:grenade_projectile": ["projectile"],
};
const VANILLA_EVENTS = {
  "minecraft:creeper": ["minecraft:become_charged", "minecraft:stop_exploding", "minecraft:start_exploding", "minecraft:start_exploding_forced"],
};

export class Stack {
  constructor(typeId, amount = 1, damage = 0, max = 600) { Object.assign(this, { typeId, amount, damage, max }); }
  getComponent(id) { return id === "minecraft:durability" ? this : undefined; }
  get maxDurability() { return this.max; }
  clone() { return new Stack(this.typeId, this.amount, this.damage, this.max); }
}

export function makeWorld() {
  const counts = {};
  const count = (name) => { counts[name] = (counts[name] ?? 0) + 1; };
  const cells = new Map(); // "x,y,z" -> { typeId, tags, states, liquid, waterlogged }
  const key = (x, y, z) => `${x},${y},${z}`;
  const log = { sounds: [], particles: [], spawned: [], queries: [], placed: [] };
  const mobs = [];
  const players = [];
  // Positions within 16 blocks of the world origin throw for sounds and particles (an unloaded chunk when the player is
  // far away: the real engine's LocationInUnloadedChunkError at 0,0,0). Off unless a test turns it on.
  const unloaded = { value: false };
  const checkLoaded = (at) => {
    if (unloaded.value && Math.abs(at.x) < 16 && Math.abs(at.z) < 16) throw new Error(`LocationInUnloadedChunkError: Trying to access location (${at.x}, ${at.y}, ${at.z})`);
  };
  const world = { counts, log, cells, mobs, players, unloaded, set(x, y, z, typeId, extra = {}) { cells.set(key(x, y, z), { typeId, tags: new Set(extra.tags ?? []), states: { ...extra.states }, liquid: extra.liquid ?? LIQUIDS.has(typeId), waterlogged: !!extra.waterlogged, passable: extra.passable ?? PASSABLE.has(typeId) }); } };
  const topY = { value: -64 }; // getTopmostBlock answer (roof height); tests change it
  world.topY = topY;

  function blockAt(x, y, z) {
    const cell = cells.get(key(x, y, z)) ?? { typeId: "minecraft:air", tags: new Set(), states: {}, liquid: false, waterlogged: false };
    const block = {
      x, y, z, location: { x, y, z },
      get typeId() { return (cells.get(key(x, y, z)) ?? cell).typeId; },
      get isLiquid() { return !!cells.get(key(x, y, z))?.liquid; },
      get isWaterlogged() { return !!cells.get(key(x, y, z))?.waterlogged; },
      hasTag: (tag) => { count("hasTag"); return (cells.get(key(x, y, z)) ?? cell).tags.has(tag); },
      get permutation() {
        const states = (cells.get(key(x, y, z)) ?? cell).states;
        return { getState: (name) => states[name], withState: (name, value) => ({ getState: (n) => ({ ...states, [name]: value })[n], states: { ...states, [name]: value } }) };
      },
      above: () => blockAt(x, y + 1, z),
      below: () => blockAt(x, y - 1, z),
      setType(typeId) { count("setType"); log.placed.push({ x, y, z, typeId }); world.set(x, y, z, typeId); },
      setPermutation(p) { count("setPermutation"); log.placed.push({ x, y, z, states: p.states }); const old = cells.get(key(x, y, z)); old.states = { ...p.states }; },
    };
    return block;
  }

  function solidHit(x, y, z, options) {
    const cell = cells.get(key(x, y, z));
    return cell && cell.typeId !== "minecraft:air" && (!cell.passable || options.includePassableBlocks) && (!cell.liquid || options.includeLiquidBlocks);
  }
  // The true entry point on the face, as faceLocation (relative to the block corner, like the engine); t = distance along the ray.
  function hitAt(x, y, z, axis, delta, origin, dir, t) {
    const at = (v, c) => Math.min(1, Math.max(0, origin[v] + dir[v] * t - c));
    const hit = { block: blockAt(x, y, z), face: STEP[axis][delta > 0 ? 1 : 0], faceLocation: { x: at("x", x), y: at("y", y), z: at("z", z) } };
    if (world.badFaceLocation) hit.faceLocation = { x: 0, y: 0, z: 0 }; // MCPE-223452-style garbage: distance maths must not read it
    return hit;
  }
  function march(origin, dir, options) { // Euclidean length limit
    let px = Math.floor(origin.x), py = Math.floor(origin.y), pz = Math.floor(origin.z);
    for (let d = 0.02; d <= options.maxDistance; d += 0.02) {
      const x = Math.floor(origin.x + dir.x * d), y = Math.floor(origin.y + dir.y * d), z = Math.floor(origin.z + dir.z * d);
      if (x === px && y === py && z === pz) continue;
      if (solidHit(x, y, z, options)) {
        const axis = x !== px ? "x" : y !== py ? "y" : "z";
        return hitAt(x, y, z, axis, axis === "x" ? x - px : axis === "y" ? y - py : z - pz, origin, dir, d);
      }
      px = x; py = y; pz = z;
    }
    return undefined;
  }
  function traverse(origin, dir, options) { // step limit: at most maxDistance cells entered
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const sx = Math.sign(dir.x), sy = Math.sign(dir.y), sz = Math.sign(dir.z);
    const tdx = sx ? Math.abs(1 / dir.x) : Infinity, tdy = sy ? Math.abs(1 / dir.y) : Infinity, tdz = sz ? Math.abs(1 / dir.z) : Infinity;
    let tx = sx ? (sx > 0 ? x + 1 - origin.x : origin.x - x) * tdx : Infinity;
    let ty = sy ? (sy > 0 ? y + 1 - origin.y : origin.y - y) * tdy : Infinity;
    let tz = sz ? (sz > 0 ? z + 1 - origin.z : origin.z - z) * tdz : Infinity;
    for (let steps = 1; steps <= options.maxDistance; steps++) {
      let axis, t;
      if (tx <= ty && tx <= tz) { t = tx; x += sx; tx += tdx; axis = "x"; } else if (ty <= tz) { t = ty; y += sy; ty += tdy; axis = "y"; } else { t = tz; z += sz; tz += tdz; axis = "z"; }
      if (solidHit(x, y, z, options)) return hitAt(x, y, z, axis, axis === "x" ? sx : axis === "y" ? sy : sz, origin, dir, t);
    }
    return undefined;
  }

  world.stepLimited = true;
  world.dimension = {
    id: "minecraft:overworld",
    getBlock(l) { count("getBlock"); return blockAt(Math.floor(l.x), Math.floor(l.y), Math.floor(l.z)); },
    // Step-limited like the engine appears to be (owner's taxicab diamond, 2026-12-05): an exact voxel traversal (Amanatides and
    // Woo) that counts the cells it enters, and `maxDistance` is the most cells it may enter. Set world.stepLimited = false for
    // the old Euclidean march (a plain length limit).
    getBlockFromRay(origin, dir, options = {}) {
      count("getBlockFromRay");
      return world.stepLimited ? traverse(origin, dir, options) : march(origin, dir, options);
    },
    getEntities(query) {
      count("getEntities");
      log.queries.push(query);
      const c = query.location;
      let list = mobs.filter((m) => m.isValid && !(query.excludeTypes ?? []).includes(m.typeId)
        && (query.families ?? []).every((f) => m.families.includes(f))
        && !(query.excludeFamilies ?? []).some((f) => m.families.includes(f))
        && Math.hypot(m.location.x - c.x, m.location.y - c.y, m.location.z - c.z) <= query.maxDistance);
      list.sort((a, b) => Math.hypot(a.location.x - c.x, a.location.y - c.y, a.location.z - c.z) - Math.hypot(b.location.x - c.x, b.location.y - c.y, b.location.z - c.z));
      return query.closest ? list.slice(0, query.closest) : list;
    },
    getTopmostBlock(l) { count("getTopmostBlock"); return { y: topY.value, x: l.x, z: l.z }; },
    // Weapon sounds go through player.playSound (user: no location; others: positional), never this positional call.
    playSound(id, at, options) { count("dimensionPlaySound"); checkLoaded(at); (log.dimensionSounds ??= []).push({ id, at, options }); },
    getPlayers(query) {
      count("getPlayers");
      const c = query.location;
      return players.filter((p) => p.isValid && Math.hypot(p.location.x - c.x, p.location.y - c.y, p.location.z - c.z) <= query.maxDistance);
    },
    // Entity ray: mob hitboxes 0.6 wide and 1.9 tall around `location` (feet); blocks end it unless ignoreBlockCollision.
    // Passable blocks (grass, flowers) end it too, whatever includePassableBlocks says: MCPE-191405, owner-observed 2026-12-05
    // (1.26.65: tall grass blocked the chainsaw's aimed hit).
    getEntitiesFromRay(o, v, options = {}) {
      count("getEntitiesFromRay");
      const wall = options.ignoreBlockCollision ? undefined : march(o, v, { maxDistance: options.maxDistance, includePassableBlocks: true, includeLiquidBlocks: options.includeLiquidBlocks }); // the engine's own ray, not a script call
      const stop = wall ? Math.hypot(wall.block.x + 0.5 - o.x, wall.block.y + 0.5 - o.y, wall.block.z + 0.5 - o.z) - 0.5 : options.maxDistance;
      const hits = [];
      for (const m of world.mobs) {
        if (!m.isValid || (options.excludeTypes ?? []).includes(m.typeId) || (options.excludeFamilies ?? []).some((f) => m.families.includes(f))) continue;
        for (let d = 0; d <= Math.min(stop, options.maxDistance); d += 0.02) {
          const x = o.x + v.x * d, y = o.y + v.y * d, z = o.z + v.z * d;
          if (Math.abs(x - m.location.x) <= 0.3 && Math.abs(z - m.location.z) <= 0.3 && y >= m.location.y && y <= m.location.y + 1.9) { hits.push({ entity: m, distance: d }); break; }
        }
      }
      return hits.sort((x, y) => x.distance - y.distance);
    },
    runCommand(command) {
      count("runCommand");
      (log.commands ??= []).push(command);
      const m = /^setblock (-?\d+) (-?\d+) (-?\d+) air destroy$/.exec(command);
      if (m) world.set(Number(m[1]), Number(m[2]), Number(m[3]), "minecraft:air");
      return { successCount: m ? 1 : 0 };
    },
    spawnParticle(id, at, variables) { count("spawnParticle"); checkLoaded(at); log.particles.push(id); (log.particleAt ??= []).push({ x: at.x, y: at.y, z: at.z }); (log.particleVars ??= []).push(variables?.v); },
    spawnEntity(id, at) { count("spawnEntity"); log.spawned.push({ id, at }); },
  };

  // `extra.families`: the mob's type_family (default from VANILLA_FAMILIES); `extra.defined`: the events its definition has
  // (default from VANILLA_EVENTS). triggerEvent records every call in `events`, then throws for an event the definition
  // lacks, as the 2.8.0 typings say the engine does.
  world.mob = (id, x, y, z, typeId = "minecraft:zombie", extra = {}) => {
    const families = extra.families ?? VANILLA_FAMILIES[typeId] ?? [];
    const defined = extra.defined ?? VANILLA_EVENTS[typeId] ?? [];
    const mob = {
      id, typeId, isValid: true, location: { x, y, z }, damage: [], burn: [], events: [], families,
      velocity: { x: 0, y: 0, z: 0 }, // projectiles: what getVelocity answers (a stuck arrow: none)
      getVelocity: () => ({ ...mob.velocity }),
      remove() { count("remove"); mob.isValid = false; },
      triggerEvent(name) {
        count("triggerEvent");
        mob.events.push(name);
        if (!defined.includes(name)) throw new Error(`InvalidArgumentError: event ${name} is not defined on ${typeId}`);
      },
      // EntityQueryOptions families only (the one option the weapons pass): every listed family must be present
      matches(query) {
        count("matches");
        if (Object.keys(query).some((k) => k !== "families")) throw new Error("mock matches: only `families` is modelled");
        return query.families.every((f) => families.includes(f));
      },
      getHeadLocation: () => ({ x, y: y + 1.6, z }),
      applyDamage(amount, options) { count("applyDamage"); mob.damage.push({ amount, options }); return true; },
      setOnFire(seconds, effects) { count("setOnFire"); mob.burn.push({ seconds, effects }); },
    };
    mobs.push(mob);
    return mob;
  };
  return world;
}

// A player at the origin looking along +z (south) with the eye at y 65.62, using the world's dimension.
export function makePlayer(world, id = "p1", options = {}) {
  const slots = new Array(36).fill(undefined);
  const stats = { sets: 0, reads: 0 };
  const container = { size: 36, getItem: (i) => { stats.reads++; return slots[i]?.clone(); }, setItem: (i, s) => { stats.sets++; slots[i] = s?.clone(); } };
  const player = {
    id, isValid: true, selectedSlotIndex: 0, gameMode: options.gameMode ?? "Survival", slots, stats, sounds: [], cooldowns: [], particles: [],
    dimension: world.dimension,
    location: { x: 0, y: 64, z: 0 },
    view: { x: 0, y: 0, z: 1 },
    getGameMode: () => player.gameMode,
    // The head, which is the camera, is 1.27 above the feet while sneaking, 1.62 standing (owner 2026-12-05, 1.26.65)
    isSneaking: options.sneaking ?? false,
    getHeadLocation: () => ({ x: player.location.x, y: player.location.y + (player.isSneaking ? 1.27 : 1.62), z: player.location.z }),
    getViewDirection: () => player.view,
    getComponent: (name) => (name === "minecraft:inventory" ? { container } : undefined),
    // log.sounds keeps the ids every player heard; log.soundCalls the (listener, options) pairs: no `location` = non-positional
    playSound: (s, options) => {
      world.counts.playSound = (world.counts.playSound ?? 0) + 1;
      if (options?.location && world.unloaded.value && Math.abs(options.location.x) < 16 && Math.abs(options.location.z) < 16) throw new Error("LocationInUnloadedChunkError");
      player.sounds.push(s);
      world.log.sounds.push(s);
      (world.log.soundCalls ??= []).push({ listener: id, id: s, options });
    },
    startItemCooldown: (category, ticks) => player.cooldowns.push([category, ticks]),
  };
  world.players.push(player);
  return player;
}
