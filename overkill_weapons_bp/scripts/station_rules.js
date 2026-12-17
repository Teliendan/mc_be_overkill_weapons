// Pure Charging Station rules (no engine API; tested in tests/station_rules.mjs). Design: docs/design/railgun.md, section 4.
// The stored gun is three block states (a state holds at most 16 values): tel_overkill:gun (a gun is in), tel_overkill:bar (lit charge-bar
// segments, 0..5 = floor(shots / 4), what the model shows) and tel_overkill:rest (shots % 4). shots = bar * 4 + rest, 0..20.
import { RAILGUN } from "./rail_rules.js";

export const GUN = "tel_overkill:gun";
export const BAR = "tel_overkill:bar";
export const REST = "tel_overkill:rest";
export const MAX_SHOTS = 20;
export const PER_SEGMENT = 4;
// The station's minecraft:tick interval (block JSON, charging permutations only): 1 shot per 12 s.
export const TICKS_PER_SHOT = 240;
// The custom name of a stored gun lives in a world dynamic property under this prefix (only for a named gun).
export const NAME_PREFIX = "tel_overkill:station_name:";

// Shots of the stored gun from the three state values, or undefined when the station is empty.
export function shotsOf({ gun, bar, rest }) {
  return gun ? Math.min(MAX_SHOTS, bar * PER_SEGMENT + rest) : undefined;
}
// The state values for a stored gun with `shots` (undefined = empty).
export function statesFor(shots) {
  if (shots === undefined) return { gun: false, bar: 0, rest: 0 };
  const s = Math.max(0, Math.min(MAX_SHOTS, shots));
  return { gun: true, bar: Math.floor(s / PER_SEGMENT), rest: s % PER_SEGMENT };
}
export const isCharging = (shots) => shots !== undefined && shots < MAX_SHOTS;

// What a use of the station does: "insert" (empty station, a railgun in hand), "remove" (a gun is in: whatever is held,
// the chiseled bookshelf rule), or "none".
export function interactAction(shots, heldTypeId) {
  if (shots !== undefined) return "remove";
  return heldTypeId === RAILGUN ? "insert" : "none";
}

// One charging tick of the block: the next shot count and whether it just became full, or undefined when nothing charges.
export function chargeStep(shots) {
  if (!isCharging(shots)) return undefined;
  return { shots: shots + 1, full: shots + 1 === MAX_SHOTS };
}

// The gun's durability damage for `shots` left, and back.
export const damageFor = (shots, max = MAX_SHOTS) => max - Math.max(0, Math.min(max, shots));
export const shotsFor = (damage, max = MAX_SHOTS) => Math.max(0, max - damage);

export const nameKey = (dimensionId, { x, y, z }) => `${NAME_PREFIX}${dimensionId}:${x},${y},${z}`;
