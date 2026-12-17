// Sound plumbing shared by the weapons. Each weapon module owns a SOUNDS table:
//   { start?: def, run?: def, stop?: def, ... }  with  def = { id, selfId?, options?, everyPulses?, firstPulse? }
// start plays once when a session begins in mode "fire" (effect hook onStart), run plays every `everyPulses` pulses from
// pulse `firstPulse` on (a pulse is the module's `period` ticks), stop plays when the session closes (hook onEnd).
// A missing entry is silent. Script cannot loop or stop a sound: a run segment is a 0.6 s clip with 0.1 s fades, played
// every 0.5 s so the copies overlap; after release the last one dies out within 0.6 s (RP sounds/teliendan/overkill_weapons/, docs/AUDIO.md).
//
// Self-id scheme: every mod sound `tel_overkill.x` has a twin `tel_overkill.x.self` in sound_definitions.json whose entries are is3D:false
// (non-directional stereo at the listener). `okwDef` builds a def with `selfId`; a vanilla def (e.g. MELT_SOUND) has no
// `selfId`, so the user hears its plain id. A `.self` id must NEVER go to another player: it would play at full level
// everywhere instead of at the user's head.

// Reach of the weapon sounds for other players (the clips' own max distance is 24).
export const SOUND_REACH = 24;

// A def for a mod sound: the 3D id for other players plus its is3D:false twin `<id>.self` for the user.
export const okwDef = (id, extra) => ({ id, selfId: id + ".self", ...extra });

// Play a def for `player` (the user). playSound with no location is still a 3D sound at one fixed point (owner, 1.26.65), so
// the user gets the is3D:false twin (`selfId`, else the plain id for a vanilla def), which follows the listener while they
// walk or turn. Every other player within SOUND_REACH hears the 3D id at the user's head. One getPlayers query per call.
// Sound is cosmetic: a failure here must never block game logic.
export function playDef(player, def) {
  if (!def) return;
  try { player.playSound(def.selfId ?? def.id, def.options); } catch { /* cosmetic only */ }
  try {
    const head = player.getHeadLocation();
    for (const other of player.dimension.getPlayers({ location: head, maxDistance: SOUND_REACH })) {
      if (other.id === player.id) continue;
      try { other.playSound(def.id, { ...def.options, location: head }); } catch { /* that listener is gone */ }
    }
  } catch { /* cosmetic only */ }
}

// Is the run segment due on pulse number `n` (0-based)? Nothing before `firstPulse` (the start sound is still playing).
export function runDue(def, n) {
  if (!def) return false;
  const first = def.firstPulse ?? 0;
  return n >= first && (n - first) % (def.everyPulses ?? 1) === 0;
}
