// Sound plumbing shared by the weapons (placeholders now, real audio comes later from another agent).
// Each weapon module owns a SOUNDS table:
//   { start?: def, run?: def, stop?: def, ... }  with  def = { id, options?, everyPulses? }
// start plays once when a session begins in mode "fire" (effect hook onStart), run plays every `everyPulses` pulses
// (a pulse is the module's `period` ticks), stop plays when the session closes (hook onEnd). A missing entry is silent.
// To wire real audio: set the ids and the segment period in the table; no other code changes.

// Play a def at `at`. Sound is cosmetic: a failure here must never block game logic.
export function playDef(dimension, at, def) {
  if (!def) return;
  try { dimension.playSound(def.id, at, def.options); } catch { /* cosmetic only */ }
}

// Is the run segment due on pulse number `n` (0-based)?
export const runDue = (def, n) => !!def && n % (def.everyPulses ?? 1) === 0;
