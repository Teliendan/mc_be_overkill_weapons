import { world, system, EntityDamageCause } from "@minecraft/server";
import "./fuel_weapons.js";
import "./railgun.js";
import "./station.js";
import "./manual.js";
import "./launcher.js";
import { blockBefore } from "./ray_reach.js";
import { burnHandlers } from "./flame_weapon.js";

const PROJECTILE_ID = "tel_overkill:grenade_projectile";
// Adds the entity's harmless minecraft:explode group (vanilla fireball pattern): sound,
// particles and knockback; damageAround() deals the damage.
const DETONATE_EVENT = "tel_overkill:detonate";
// World setting (owner), off by default. On: the native blast breaks blocks (power 2,
// weaker and shorter than TNT's 4), still harmless. Both blasts are power 2, so knockback reaches
// 4 blocks with the setting on or off (owner: the push must not change with the setting).
// In water it breaks nothing, like TNT, so the harmless underwater-proof blast stays there.
const BLOCK_DAMAGE_SETTING = "tel_overkill:block_damage";
const BLOCK_DETONATE_EVENT = "tel_overkill:detonate_blocks";

function detonateEvent(dimension, location) {
  try {
    if (world.getPackSettings()[BLOCK_DAMAGE_SETTING] !== true) return DETONATE_EVENT;
    const block = dimension.getBlock(location);
    if (!block || block.isLiquid || block.isWaterlogged) return DETONATE_EVENT;
    return BLOCK_DETONATE_EVENT;
  } catch {
    return DETONATE_EVENT; // setting unreadable or chunk unloaded: the default, harmless blast
  }
}
// Scripted damage keeps the reach of vanilla explosion damage at power 3 (twice the power) and falls off
// linearly; the entity's minecraft:explode (power 2) only adds sound, particles and knockback (4 blocks).
const DAMAGE_RANGE = 6;
// Owner: items (and XP orbs) on the ground survive the blast.
const UNHARMED_TYPES = ["minecraft:item", "minecraft:xp_orb", PROJECTILE_ID];
const BLOCK_IMPACT_OFFSET = 0.05;
const FACE_NORMALS = {
  Up: { x: 0, y: 1, z: 0 }, Down: { x: 0, y: -1, z: 0 },
  East: { x: 1, y: 0, z: 0 }, West: { x: -1, y: 0, z: 0 },
  North: { x: 0, y: 0, z: -1 }, South: { x: 0, y: 0, z: 1 },
};
const FACE_AXES = { Up: "y", Down: "y", East: "x", West: "x", North: "z", South: "z" };

// Green replacement for the vanilla snowballpoof, which is a hardcoded level event and
// cannot be recoloured. Shards are cut from the grenade's own sprite, so it matches the
// item by construction rather than by picking a green.
const HIT_PARTICLE = "tel_overkill:grenade_poof";

// The client renders the projectile a little behind its real position, else it
// winks out in mid-air. Snap it onto the impact point and give the client time to
// show the landing before starting any explosion effects or removing the sprite.
const IMPACT_SETTLE_TICKS = 3;
const pendingImpacts = new Set();

// Reusable ray options; ray_reach.js sets maxDistance to a step budget (a diagonal ray stops short with a plain length: MCPE-237014, MCPE-183984),
// and the hit is judged by its exact face-plane distance, not faceLocation (MCPE-223452).
const SIGHT_OPTIONS = { maxDistance: 0 };
// Share of the entity the blast can see: rays to its feet, middle and head that no
// solid block stops (vanilla samples a grid over the whole collision box).
function exposure(dimension, center, entity) {
  const feet = entity.location;
  const head = entity.getHeadLocation();
  const points = [
    { x: feet.x, y: feet.y + 0.1, z: feet.z },
    { x: feet.x, y: (feet.y + head.y) / 2, z: feet.z },
    head,
  ];
  let seen = 0;
  for (const point of points) {
    const offset = { x: point.x - center.x, y: point.y - center.y, z: point.z - center.z };
    const distance = Math.hypot(offset.x, offset.y, offset.z);
    if (distance < 0.01) {
      seen++;
      continue;
    }
    const direction = { x: offset.x / distance, y: offset.y / distance, z: offset.z / distance };
    if (!blockBefore(dimension, center, direction, distance, SIGHT_OPTIONS)) seen++;
  }
  return seen / points.length;
}

// Apply the blast damage ourselves so every pack sees the thrower as the attacker:
// an exploding grenade is reported as its own attacker, and a player-sourced script
// explosion damages nothing (verified in game, docs/BLAST.md). Vanilla falloff:
// impact = (1 - distance / range) * exposure; damage = (impact^2 + impact) / 2 * 7 * range + 1.
// Owner decision (performance audit G1): a detonation in a packed farm must not
// raycast hundreds of mobs in one callback. Entities are handled closest first, at most
// BLAST_BATCH (about 48 raycasts) per step; the first step runs in the detonation callback
// itself, so an ordinary fight is fully handled exactly as before and only the far mobs of a
// crowd are hit one or two ticks later by a job.
const BLAST_BATCH = 16;

function damageEntity(dimension, center, attacker, entity) {
  try {
    if (!entity.isValid) return; // died or unloaded since the query
    const feet = entity.location;
    const distance = Math.hypot(feet.x - center.x, feet.y - center.y, feet.z - center.z);
    const impact = (1 - distance / DAMAGE_RANGE) * exposure(dimension, center, entity);
    if (impact <= 0) return;
    const options = { cause: EntityDamageCause.entityExplosion };
    // The thrower's own blast is not an attack on themselves.
    if (attacker && attacker.id !== entity.id) options.damagingEntity = attacker;
    entity.applyDamage(((impact * impact + impact) / 2) * 7 * DAMAGE_RANGE + 1, options);
  } catch {
    /* entity gone */
  }
}

// Apply the blast damage ourselves so every pack sees the thrower as the attacker:
// an exploding grenade is reported as its own attacker, and a player-sourced script
// explosion damages nothing (verified in game, docs/BLAST.md). Vanilla falloff:
// impact = (1 - distance / range) * exposure; damage = (impact^2 + impact) / 2 * 7 * range + 1.
// `attackerNow` is asked again before every step (the thrower may leave between steps).
// `done()` runs after the last entity was handled.
function damageAround(dimension, center, attackerNow, done) {
  const found = dimension.getEntities({ location: center, maxDistance: DAMAGE_RANGE, excludeTypes: UNHARMED_TYPES });
  const queue = [];
  for (const entity of found) {
    try {
      const at = entity.location;
      queue.push({ entity, distance: Math.hypot(at.x - center.x, at.y - center.y, at.z - center.z) });
    } catch {
      /* entity gone */
    }
  }
  queue.sort((a, b) => a.distance - b.distance);
  let next = 0;
  const step = () => {
    const attacker = attackerNow();
    for (const end = Math.min(next + BLAST_BATCH, queue.length); next < end; next++) {
      damageEntity(dimension, center, attacker, queue[next].entity);
    }
  };
  step();
  if (next >= queue.length) {
    done();
    return;
  }
  system.runJob((function* () {
    try {
      while (next < queue.length) {
        yield;
        step();
      }
    } finally {
      done();
    }
  })());
}

function onHit(event) {
  let projectile;
  let projectileId;
  try {
    projectile = event.projectile;
    if (!projectile || projectile.typeId !== PROJECTILE_ID) return;
    projectileId = projectile.id;
    if (pendingImpacts.has(projectileId)) return;
  } catch {
    return; // engine already destroyed it; not ours to care about
  }
  pendingImpacts.add(projectileId);

  // Take the position from the EVENT, not the entity: it is the true impact point.
  const dimension = event.dimension;
  const location = { ...event.location };
  if (event.getBlockHit) {
    const { block, face } = event.getBlockHit();
    const normal = FACE_NORMALS[face];
    // The reported location can sit short of the struck face (owner saw steep falls
    // explode above the ground), so follow the flight direction onto the face plane.
    const axis = FACE_AXES[face];
    const plane = block.location[axis] + Math.max(normal[axis], 0);
    const along = (plane - location[axis]) / event.hitVector[axis];
    location.x += event.hitVector.x * along;
    location.y += event.hitVector.y * along;
    location.z += event.hitVector.z * along;
    // Keep the blast just outside that surface so exposure rays do not start inside
    // the block and shield nearby mobs.
    location.x += normal.x * BLOCK_IMPACT_OFFSET;
    location.y += normal.y * BLOCK_IMPACT_OFFSET;
    location.z += normal.z * BLOCK_IMPACT_OFFSET;
  }
  // Dispensers have no source: their blasts name the grenade. A launched grenade names its shooter as the projectile's
  // owner (launcher.js); read it there too in case the event leaves `source` empty for a script-shot projectile.
  explode(projectile, projectileId, dimension, location, event.source ?? ownerOf(projectile));
}

// The landing and blast of a grenade already in pendingImpacts: stop it at `location`, then the hit particle, the scripted
// damage and the harmless native explosion.
function explode(projectile, projectileId, dimension, location, source) {
  system.run(() => {
    try {
      if (projectile.isValid) {
        projectile.clearVelocity();
        projectile.teleport(location);
      }
    } catch {
      /* already gone */
    }

    system.runTimeout(() => {
      try {
        dimension.spawnParticle(HIT_PARTICLE, location);
      } catch {
        /* chunk unloaded */
      }

      const attackerNow = () => (source?.isValid ? source : projectile.isValid ? projectile : undefined);
      // The grenade then explodes itself, harmlessly; the engine removes it. It waits for
      // the last damage step so the grenade stays valid as the fallback attacker.
      const finish = () => {
        try {
          if (projectile.isValid) projectile.triggerEvent(detonateEvent(dimension, location));
        } catch {
          /* chunk unloaded */
        }
        pendingImpacts.delete(projectileId);
      };
      try {
        damageAround(dimension, location, attackerNow, finish);
      } catch {
        finish(); // chunk unloaded
      }
    }, IMPACT_SETTLE_TICKS);
  });
}

// A grenade in the Flamethrower's jet goes off where it is (owner), through the same blast as a landing. The
// thrower is the attacker (none from a dispenser: the grenade names itself); one already landing is left to its landing.
function ownerOf(projectile) {
  try { return projectile.getComponent("minecraft:projectile")?.owner; } catch { return undefined; }
}

function burnInFlight(projectile) {
  const projectileId = projectile.id;
  if (pendingImpacts.has(projectileId)) return;
  pendingImpacts.add(projectileId);
  const location = { ...projectile.location };
  try { projectile.clearVelocity(); } catch { /* gone */ } // stop it in the jet now; explode() moves it back to `location`
  explode(projectile, projectileId, projectile.dimension, location, ownerOf(projectile));
}
burnHandlers.set(PROJECTILE_ID, burnInFlight);

world.afterEvents.worldLoad.subscribe(() => {
  world.afterEvents.projectileHitBlock.subscribe(onHit);
  world.afterEvents.projectileHitEntity.subscribe(onHit);
});
