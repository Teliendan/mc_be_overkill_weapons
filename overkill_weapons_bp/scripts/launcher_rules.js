// Pure Grenade Launcher rules (no engine API; tested in tests/launcher_rules.mjs). Design: docs/design/grenade_launcher.md.
// Two items carry the state the client must draw: the empty launcher loads (hold use LOAD_TICKS), the loaded one fires on a press.

export const LAUNCHER = "tel_overkill:grenade_launcher";
export const LOADED = "tel_overkill:grenade_launcher_loaded";
export const GRENADE = "tel_overkill:grenade";
export const PROJECTILE = "tel_overkill:grenade_projectile";
// Spawn event of a launched grenade: sets the synced property that keeps the client from playing the hand throw's pin sound.
export const LAUNCHED_EVENT = "tel_overkill:launched";

// Hold use this long on the empty launcher to load it (owner: 1 s): at that tick the Grenade is taken and the item becomes
// the loaded launcher, with the button still down (owner: the switch may end the loading animation). The attachable's
// loading motion runs over the same ticks (its `/ 20.0`), so keep both equal.
export const LOAD_TICKS = 20;
// The loading sounds: the breech opens on the press, the Grenade goes in halfway, it latches when loaded.
export const LOAD_MIDDLE_TICKS = 10;
// After the switch the held button restarts the use on the loaded launcher [in game: holding after a shot starts loading];
// that start must not fire. It is swallowed until the button is let go; with no restart within this many ticks the latch
// lapses so the next real press fires.
export const LATCH_TICKS = 10;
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

// At LOAD_TICKS: load only when the player still holds the empty launcher in the slot the hold began in (a switch or a Q-drop
// ends the hold first: nothing loaded, nothing spent).
export const loadsNow = ({ selected, slot, slotType }) => selected === slot && slotType === LAUNCHER;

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
