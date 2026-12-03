// Pure fuel rules for the Flamethrower and the Chainsaw (no engine API; tested in tests/fuel_rules.mjs).
// A weapon's durability bar is its tank: damage counts ticks of use, damage === max is empty.

export const WEAPON_IDS = ["okw:flamethrower", "okw:chainsaw"];
export const FUEL_CAN = "okw:fuel_can";
// Holding use on an empty tank for this long (2.0 s) swaps one can in.
export const RELOAD_TICKS = 40;
// The tank is written back to the item this often while the weapon is in use (verified not to interrupt the use).
export const WRITE_EVERY = 20;
// While a reload runs, the tank is written this often so the durability bar rises from empty to full.
export const RELOAD_WRITE_EVERY = 4;

// What a hold does:
//   fire   - the weapon is in use and drains (Creative: in use, never drains)
//   reload - empty tank and a can in the inventory: a timer runs, the bar fills every 4 ticks, the use fires nothing
//   dry    - empty tank without a can: nothing happens
//   idle   - the tank ran out mid-hold or a reload finished: nothing until the player releases and presses again
export function openSession({ damage, max, creative, hasCan }) {
  const empty = damage >= max;
  let mode = "fire";
  if (empty && hasCan) mode = "reload";
  else if (empty && !creative) mode = "dry";
  return { damage, max, creative, mode, held: 0, sinceWrite: 0, dirty: false };
}

// A use of an empty tank without a can is refused up front (no slowdown, no pose); everything else may start.
export function refuseUse({ damage, max, creative, hasCan }) {
  return damage >= max && !creative && !hasCan;
}

// One tick of a session. Returns the actions for the glue: "write" (store the tank on the item), "sputter" (ran dry
// mid-hold), "reloaded" (consume one can unless Creative, store the full tank).
export function tick(session) {
  const actions = [];
  session.held++;
  if (session.mode === "fire") {
    if (!session.creative) {
      session.damage = Math.min(session.damage + 1, session.max);
      session.dirty = true;
      if (session.damage >= session.max) {
        session.mode = "idle";
        actions.push("sputter", "write");
        session.sinceWrite = 0;
        session.dirty = false;
        return actions;
      }
    }
  } else if (session.mode === "reload") {
    if (session.held >= RELOAD_TICKS) {
      session.mode = "idle";
      session.damage = 0;
      session.sinceWrite = 0;
      session.dirty = false;
      actions.push("reloaded");
    } else if (session.held % RELOAD_WRITE_EVERY === 0) {
      session.damage = session.max - Math.floor((session.max * session.held) / RELOAD_TICKS);
      actions.push("write");
    }
    return actions;
  }
  session.sinceWrite++;
  if (session.dirty && session.sinceWrite >= WRITE_EVERY) {
    session.sinceWrite = 0;
    session.dirty = false;
    actions.push("write");
  }
  return actions;
}

// A reload that ends before completion (release, slot switch, item gone, death) puts the tank back to empty.
// Call before needsFinalWrite; a finished reload is "idle" and unaffected.
export function cancelReload(session) {
  if (session.mode !== "reload") return;
  session.damage = session.max;
  session.dirty = session.held >= RELOAD_WRITE_EVERY; // something was written, so empty must be written back
}

// At the end of a session: does the item still need the tank written back?
export function needsFinalWrite(session) {
  return session.dirty;
}
