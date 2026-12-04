// Sound plumbing shared by the weapons. Each weapon module owns a SOUNDS table:
//   { start?: def, run?: def, stop?: def, ... }  with  def = { id, options?, everyPulses?, firstPulse? }
// start plays once when a session begins in mode "fire" (effect hook onStart), run plays every `everyPulses` pulses from
// pulse `firstPulse` on (a pulse is the module's `period` ticks), stop plays when the session closes (hook onEnd).
// A missing entry is silent. Script cannot loop or stop a sound: a run segment is a 0.6 s clip with 0.1 s fades, played
// every 0.5 s so the copies overlap; after release the last one dies out within 0.6 s (RP sounds/okw/, docs/AUDIO.md).

// Play a def at `at`. Sound is cosmetic: a failure here must never block game logic.
export function playDef(dimension, at, def) {
  if (!def) return;
  try { dimension.playSound(def.id, at, def.options); } catch { /* cosmetic only */ }
}

// Is the run segment due on pulse number `n` (0-based)? Nothing before `firstPulse` (the start sound is still playing).
export function runDue(def, n) {
  if (!def) return false;
  const first = def.firstPulse ?? 0;
  return n >= first && (n - first) % (def.everyPulses ?? 1) === 0;
}
