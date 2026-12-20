// Pure Grenade Launcher rules (no engine API; tested in tests/launcher_rules.mjs). Design: docs/design/grenade_launcher.md.
// Two items carry the state the client must draw: the empty launcher loads (hold use LOAD_TICKS), the loaded one fires on a press.

export const LAUNCHER = "tel_overkill:grenade_launcher";
export const LOADED = "tel_overkill:grenade_launcher_loaded";
export const GRENADE = "tel_overkill:grenade";
export const PROJECTILE = "tel_overkill:grenade_projectile";
// Spawn event of a launched grenade: sets the synced property that keeps the client from playing the hand throw's pin sound.
export const LAUNCHED_EVENT = "tel_overkill:launched";

// Hold use this long on the empty launcher to load it (owner: 1 s). The attachable shows the grenade in the window from the
// same tick (its `>= 20.0`), so keep both equal.
export const LOAD_TICKS = 20;
// The loading sound: crossbow-style start on the press, middle halfway, the clunk when loaded.
export const LOAD_MIDDLE_TICKS = 10;
// After a shot all launchers rest this long (owner: recoil 0.5 s): one cooldown category, so a row of loaded launchers in the
// hotbar is no faster than loading one. A shot per LOAD_TICKS + RECOIL_TICKS = 1.5 s.
export const RECOIL_TICKS = 10;
export const COOLDOWN = "tel_overkill:grenade_launcher";

// Flight (docs/design/grenade_launcher.md section 3): blocks per tick and the lift above the crosshair. The grenade's own
// gravity and drag (entity minecraft:projectile) do the rest: about 30 blocks at level aim, 65 at best.
export const SPEED = 1.8;
export const LIFT_DEGREES = 6;
// Where the grenade appears: ahead of the eye along the view and a little below it (the barrel, not the eye).
export const MUZZLE_FORWARD = 0.4;
export const MUZZLE_DOWN = 0.1;

// A press on the empty launcher: refused (click) without a Grenade outside Creative.
export const loadRefusal = ({ creative, grenades }) => (!creative && grenades <= 0 ? "empty" : undefined);

// A press on the loaded launcher: refused under water (the fizz, Creative too) and during the recoil (silent: the engine's
// cooldown already greys the icon).
export function fireRefusal({ submerged, cooldown }) {
  if (submerged) return "water";
  return cooldown > 0 ? "recoil" : undefined;
}

// The hold ended after `held` ticks: load it only when the hold reached LOAD_TICKS and the slot still holds the empty
// launcher (a Q-drop empties the slot: nothing loaded, nothing spent).
export const loadsOnEnd = ({ held, slotType }) => held >= LOAD_TICKS && slotType === LAUNCHER;

// The slot index of the Grenade to spend: the earliest one (as a bow takes its arrows), or -1.
export function grenadeSlot(types) {
  return types.indexOf(GRENADE);
}

// Launch velocity: the view direction lifted LIFT_DEGREES, at SPEED. Straight up or down has no yaw: the view as it is.
export function launchVelocity(dir, speed = SPEED, lift = LIFT_DEGREES) {
  const h = Math.hypot(dir.x, dir.z);
  if (h < 1e-6) return { x: 0, y: Math.sign(dir.y || 1) * speed, z: 0 };
  const pitch = Math.min(Math.atan2(dir.y, h) + (lift * Math.PI) / 180, Math.PI / 2);
  const c = Math.cos(pitch);
  return { x: (dir.x / h) * c * speed, y: Math.sin(pitch) * speed, z: (dir.z / h) * c * speed };
}

export function muzzle(eye, dir) {
  return { x: eye.x + dir.x * MUZZLE_FORWARD, y: eye.y + dir.y * MUZZLE_FORWARD - MUZZLE_DOWN, z: eye.z + dir.z * MUZZLE_FORWARD };
}
