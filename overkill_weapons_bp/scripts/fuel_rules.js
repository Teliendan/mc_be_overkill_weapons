// Pure fuel rules for the Flamethrower and the Chainsaw (no engine API; tested in tests/fuel_rules.mjs).
// A weapon's durability bar is its tank: damage counts ticks of use, damage === max is empty. The Fuel Can's durability bar
// is its fuel in the same unit: a full can (1200) fills a full tank of either weapon (both 1200 = 60 s of use).

export const WEAPON_IDS = ["okw:flamethrower", "okw:chainsaw"];
export const FUEL_CAN = "okw:fuel_can";
// The tank is written back to the item this often while the weapon is in use (verified not to interrupt the use).
export const WRITE_EVERY = 20;
// Pouring (Fuel Can into a weapon, or a reload from the inventory's cans): fuel points moved per tick. A full tank of 1200
// takes 40 ticks = 2 s; a partial fill takes proportionally less.
export const POUR_PER_TICK = 30;
// While pouring, both bars (the weapon and the can) are written this often, and once more when the pour ends: a full pour
// is 8 writes of 2 items, 0.4 setItem per tick per pouring player, only while a pour runs.
export const POUR_WRITE_EVERY = 5;
export const HOTBAR_SLOTS = 9;
// Under water neither weapon works (design weapons.md, Under water): the head block is checked on the session loop this
// often (ticks); a running use ends there (submerge), and a use cannot start with the head under water.
export const WATER_CHECK_EVERY = 5;

// What a hold does. `damage`/`max` are always the tank of the weapon that drains or receives fuel; `can` is the can fuel is
// poured from ({ damage, max }, the glue may add its own fields such as the slot), or null.
//   fire   - the weapon is in use and drains (Creative: in use, never drains)
//   reload - held empty weapon, cans in the inventory: pours from the emptiest can into the held weapon; when that can runs
//            dry the glue hands over the next emptiest can (nextCan); the weapon does not fire
//   pour   - a held Fuel Can pours into the hotbar weapon chosen at the start (pickRefuelTarget), locked for the whole pour
//   dry    - empty tank without a can: nothing happens
//   idle   - the tank ran out mid-hold, or a pour ended (weapon full, can empty, no cans left): nothing until the player
//            releases and presses again (the head going under water also sets it, but that session closes at once: submerge)
export function openSession({ damage, max, creative, hasCan }) {
  const empty = damage >= max;
  let mode = "fire";
  if (empty && hasCan) mode = "reload";
  else if (empty && !creative) mode = "dry";
  return { damage, max, creative, mode, can: null, held: 0, sinceWrite: 0, dirty: false };
}

// A Fuel Can held in use, pouring into the target weapon's tank (`damage`/`max` of the target, `can` = the held can).
export function openPour({ damage, max, creative, can }) {
  return { damage, max, creative, mode: "pour", can, held: 0, sinceWrite: 0, dirty: false };
}

// Reload: the next can to pour from after the previous one ran dry (`can` undefined: none left, the reload ends where it is).
export function nextCan(session, can) {
  session.can = can ?? null;
  if (!can) session.mode = "idle";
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

// The head went under water during a use: the use ends (owner 2026-12-05). Returns "fizz" always (the only sound of that
// moment: the effect's stop sound must not follow), "write" when unwritten drain or poured fuel is pending, and last
// "endUse": close the session without the effect's onEnd and end the item use itself (blinkSlot). Nothing happens for a
// session that is not running, nor for a Fuel Can pour (the can is not a weapon: it works under water).
export function submerge(session) {
  if (session.mode !== "fire" && session.mode !== "reload") return [];
  session.mode = "idle";
  const actions = ["fizz"];
  if (session.dirty) {
    session.dirty = false;
    session.sinceWrite = 0;
    actions.push("write");
  }
  actions.push("endUse");
  return actions;
}

// Ending an item use from script: no API call does it (container.setItem and startItemCooldown do not interrupt a use,
// owner-verified), but a hotbar switch does. The glue selects another hotbar slot and, BLINK_TICKS later, the weapon's
// slot again if the player is still on the blink slot. Owner-verified 2026-12-05 (1.26.65): a script write of
// selectedSlotIndex ends the use like a player's switch, with 2 ticks and with 1 tick (the shortest; the flicker is a known
// limitation, wiki limitations.json).
export const BLINK_TICKS = 1;
// The slot to blink to. `hotbar` holds the typeIds of hotbar slots 0-8 (undefined = empty); `slot` is the weapon's.
// An empty slot first (nothing to use or place while the button is still held), then another fuel weapon (its use is
// refused under water), else the neighbour.
export function blinkSlot(hotbar, slot) {
  let weapon = -1;
  for (let i = 0; i < HOTBAR_SLOTS; i++) {
    if (i === slot) continue;
    if (hotbar[i] === undefined) return i;
    if (weapon < 0 && WEAPON_IDS.includes(hotbar[i])) weapon = i;
  }
  return weapon >= 0 ? weapon : (slot + 1) % HOTBAR_SLOTS;
}

// Is it time for the water check on this tick of the session? `held` counts ticks since the use started.
export const waterCheckDue = (held) => held % WATER_CHECK_EVERY === 0;

// One tick of a session. Returns the actions for the glue, in this order: "write" (store the tank on the item, and while
// pouring the can too: a can at damage === max is removed from its slot, not written), "sputter" (ran dry mid-hold),
// "canEmpty" (the source can ran dry: break sound; a reload asks the glue for the next can, nextCan), "full" (a pour
// filled the tank: done sound and puff). Creative pours without draining the can.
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
  } else if (session.mode === "reload" || session.mode === "pour") {
    pourStep(session, actions);
    return actions;
  } else {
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

// Reload source: the emptiest can (highest damage fraction) that still holds fuel, so partial cans get used up first; a tie
// goes to the lowest slot. `cans` lists the inventory's cans as { slot, damage, max }. Returns the entry or undefined.
export function pickSourceCan(cans) {
  let best;
  for (const can of cans) {
    if (can.damage >= can.max) continue;
    const used = can.damage / can.max;
    const bestUsed = best ? best.damage / best.max : -1;
    if (used > bestUsed || (used === bestUsed && can.slot < best.slot)) best = can;
  }
  return best;
}

// One tick of pouring: move up to POUR_PER_TICK from the can into the tank, never more than the tank misses or the can
// holds. The fuel moved is in flight until the next write, which stores both bars together, so a dropped item never
// carries fuel the other side did not pay.
function pourStep(session, actions) {
  const can = session.can;
  if (!can || (!session.creative && can.damage >= can.max)) { session.mode = "idle"; return; } // no next can was handed over
  const left = session.creative ? Infinity : can.max - can.damage;
  const amount = Math.min(POUR_PER_TICK, session.damage, left);
  session.damage -= amount;
  if (!session.creative) can.damage += amount;
  session.dirty = true;
  session.sinceWrite++;
  const full = session.damage <= 0;
  const empty = !session.creative && can.damage >= can.max;
  if (full || empty || session.sinceWrite >= POUR_WRITE_EVERY) {
    session.sinceWrite = 0;
    session.dirty = false;
    actions.push("write");
  }
  if (empty) {
    actions.push("canEmpty"); // the empty can stays on the session for the write; a reload then gets the next one (nextCan)
    if (session.mode === "pour") session.mode = "idle";
  }
  if (full) {
    session.mode = "idle";
    actions.push("full");
  }
}

// At the end of a session: does the item still need the tank written back?
export function needsFinalWrite(session) {
  return session.dirty;
}
