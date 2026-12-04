// Pure fuel rules for the Flamethrower and the Chainsaw (no engine API; tested in tests/fuel_rules.mjs).
// A weapon's durability bar is its tank: damage counts ticks of use, damage === max is empty.

export const WEAPON_IDS = ["okw:flamethrower", "okw:chainsaw"];
export const FUEL_CAN = "okw:fuel_can";
// Holding use on an empty tank for this long (2.0 s) swaps one can in.
export const RELOAD_TICKS = 40;
// The tank is written back to the item this often while the weapon is in use (verified not to interrupt the use).
export const WRITE_EVERY = 20;
// Fuel Can: holding use for this long (2.0 s) refills the emptiest weapon in the hotbar (native use_duration 2.0).
export const REFUEL_TICKS = 40;
export const HOTBAR_SLOTS = 9;
// Cooldown categories (items declare minecraft:cooldown with these, duration 0). One per item, so only the item
// that is being filled shows the vanilla sweep.
export const RELOAD_CATEGORY = { "okw:flamethrower": "okw_reload_flamethrower", "okw:chainsaw": "okw_reload_chainsaw" };
export const CAN_CATEGORY = "okw_refuel_can";
// Under water neither weapon works (design weapons.md, underwater): the head block is checked on the session loop this
// often (ticks), and a use cannot start with the head under water.
export const WATER_CHECK_EVERY = 5;
// Fuel Can, one fill per press: after a completed refill the engine keeps re-firing the use while the button is held, and
// there is no release event for a completed native use. Use attempts that keep arriving within this many ticks of the
// previous attempt belong to the same press and are cancelled; a longer gap is a new press. UNMEASURED: the engine's
// repeat cadence must be checked in game (owner test list 2); too small a value lets a held button refill again, too
// large a value swallows a quick genuine second press.
export const CAN_REPEAT_GAP_TICKS = 8;

// What a hold does:
//   fire   - the weapon is in use and drains (Creative: in use, never drains)
//   reload - empty tank and a can in the inventory: a timer runs, the bar is NOT written (stays empty), the use fires nothing
//   dry    - empty tank without a can: nothing happens
//   idle   - the tank ran out mid-hold or a reload finished: nothing until the player releases and presses again
export function openSession({ damage, max, creative, hasCan }) {
  const empty = damage >= max;
  let mode = "fire";
  if (empty && hasCan) mode = "reload";
  else if (empty && !creative) mode = "dry";
  return { damage, max, creative, mode, held: 0, sinceWrite: 0, dirty: false };
}

// Is this block water for the head test? The block at head height is water, flowing water, or waterlogged.
export function isWaterBlock(typeId, waterlogged) {
  return waterlogged === true || typeId === "minecraft:water" || typeId === "minecraft:flowing_water";
}

// Why a use is refused up front (no slowdown, no pose): "water" (head under water, every weapon, Creative too), "empty"
// (empty tank without a can, outside Creative), or undefined when it may start.
export function refuseReason({ damage, max, creative, hasCan, submerged }) {
  if (submerged) return "water";
  return damage >= max && !creative && !hasCan ? "empty" : undefined;
}
export const refuseUse = (state) => refuseReason(state) !== undefined;

// The head went under water during a use: the session stalls like a tank that ran dry (mode "idle": no drain, no effect,
// until the player releases and presses again). Returns "fizz" always and "write" when unwritten drain is pending (a
// reload never wrote the bar, so it only clears its sweep: "clearSweep"). Nothing happens for a session that is not running.
export function submerge(session) {
  if (session.mode !== "fire" && session.mode !== "reload") return [];
  const reload = session.mode === "reload";
  session.mode = "idle";
  if (reload) {
    session.dirty = false;
    return ["fizz", "clearSweep"];
  }
  const actions = ["fizz"];
  if (session.dirty) {
    session.dirty = false;
    session.sinceWrite = 0;
    actions.push("write");
  }
  return actions;
}

// Is it time for the water check on this tick of the session? `held` counts ticks since the use started.
export const waterCheckDue = (held) => held % WATER_CHECK_EVERY === 0;

// ---- Fuel Can latch (one fill per press) ----
export const newLatch = () => ({ on: false, last: 0, slot: -1 });
// A refill (use) completed at tick `now` with the can in `slot`: later attempts of the same press are swallowed.
export function latchOnComplete(latch, now, slot) {
  latch.on = true;
  latch.last = now;
  latch.slot = slot;
}
// A Fuel Can use attempt at tick `now` in `slot`: true = cancel it silently. An attempt after a longer gap (a new press)
// or from another slot clears the latch and proceeds. Each swallowed attempt extends the window.
export function latchBlocks(latch, now, slot) {
  if (!latch.on) return false;
  if (slot !== latch.slot || now - latch.last > CAN_REPEAT_GAP_TICKS) {
    latch.on = false;
    return false;
  }
  latch.last = now;
  return true;
}

// One tick of a session. Returns the actions for the glue: "write" (store the tank on the item), "sputter" (ran dry
// mid-hold), "reloaded" (consume one can unless Creative, store the full tank). A reload never writes the bar.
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

// Fuel Can target: the weapon with the lowest fuel fraction that is not full (damage > 0); a tie goes to the lowest
// slot. `weapons` lists the hotbar weapons as { slot, damage, max }. Returns the slot or -1.
export function pickRefuelTarget(weapons) {
  let best = -1;
  let bestFraction = Infinity;
  for (const { slot, damage, max } of weapons) {
    if (damage <= 0) continue;
    const fraction = (max - damage) / max;
    if (fraction < bestFraction || (fraction === bestFraction && slot < best)) { best = slot; bestFraction = fraction; }
  }
  return best;
}

// Completion re-check: the remembered slot still holds the same weapon type and its tank is not full.
export function refuelStillValid(target, stack) {
  return !!stack && stack.typeId === target.type && stack.damage > 0;
}

// At the end of a session: does the item still need the tank written back?
export function needsFinalWrite(session) {
  return session.dirty;
}
