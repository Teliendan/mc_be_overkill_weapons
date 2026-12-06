# Held flamethrower and chainsaw - test build 2026-12-04, game 1.26.65

Both weapons are flat extruded sprites in hand (attachables `okw:flamethrower`, `okw:chainsaw`, one `texture_meshes`
extrusion each). While the use button is held they tilt forward so the nozzle / guide bar points along the view;
released, they return to a normal held look. The chainsaw also swaps its running-chain frames while in use. Hotbar
icons stay the static `textures/<weapon>.png`. Status: rebuilt 2026-12-04 after the owner's probes (below); the
chainsaw redrawn longer with a wider bar the same day (32x32 held frames, variant `a`), not yet seen in game.

## Files

| What | Where (RP) |
|---|---|
| Attachable, blend variable, chain frames | `attachables/chainsaw.json`, `attachables/flamethrower.json` |
| Grip point and sprite orientation | `models/entity/okw_chainsaw.geo.json`, `models/entity/okw_flamethrower.geo.json` |
| All pose numbers (both views) | `animations/chainsaw.animation.json`, `animations/flamethrower.animation.json` |
| Chain frame array | `render_controllers/chainsaw.render_controllers.json`; the flamethrower uses vanilla `controller.render.item_default` |
| Chain frames (32x32) | `tools/make_weapon_icons.py` (`CHAINSAW_VARIANTS`, `chainsaw_frame`, `bar_cells`, `CHAIN_TEETH`) writes `textures/attachables/chainsaw_run_0..3.png`; PBR sets via `pbr_spec.json`; review sheet, in-hand mock and GIFs of every variant: `python -B tools/make_weapon_icons.py --chain-sheet` -> `temp/overkill_weapons/chainsaw_art/` |

## How it is built

- One bone, `rightitem` (binds to the player's hand bone by name), holds the mesh and gets all pose and tilt from
  the animation. Its x rotation is applied first, so changing only x turns the sprite inside its own plane (the tilt).
- In game (owner, 1.26.65, 2026-12-04): a `texture_meshes` entry in a CHILD bone (`okw_aim`, parent `rightitem`)
  is not drawn at all in an attachable, in any view, no Content Log message; the same mesh in `rightitem` is.
- Geometry: `local_pivot` is the grip texel [x, 0.5, y] in the held texture (chainsaw rear handle `[2, 0.5, 29]` in
  its 32x32 frames, flamethrower rear grip `[3.5, 0.5, 13.5]` in its 16x16 icon), `position` `[0, 0, 0]` puts that
  texel in the hand; `rotation [0, 45, 90]` turns the sprite's top-right (nozzle / bar) to the hand's forward axis, the
  sprite's top-left (top of the weapon) up, the flat side out. `texture_width/height` must equal the held texture's size.
- Chainsaw size (owner, 2026-12-04: wider bar, may be long, reach about 2 blocks): the held frames are 32x32 at the
  same 1/16-block texel (vanilla precedent: the spear's held texture is 32x32, its icon 16x16). Grip to tip is 35 texels
  (2.2 blocks, was 16), bar 7 side-view rows (5 texels wide, was 2.8). The grip moved from texel (3, 13) of the old
  16x16 frame to (2, 29) of the 32x32 frame, the same rear-handle cell relative to the saw and the same tip-top-right
  direction, so the rotation and every animation number stayed as they were.
- Blend: `variable.aim` goes 0 -> 1 over 4 ticks after the use starts and back over 0.2 s after release
  (`pre_animation` in the attachable; smoothstep). If attachable variables do not persist between frames, the
  release snaps back instead of easing; nothing else changes.
- Third person: arm stays the normal held-item arm (owner decision 2026-12-03, design section 10). In use the item
  pitches with the player's view (`c.owning_entity->query.target_x_rotation`) and yaws with the head
  (`target_y_rotation`), so it points where the jet / saw hits even though the arm hangs.
- First person: the flamethrower keeps y and z fixed; only x changes between rest (weapon raised) and use (aimed at
  the crosshair). The chainsaw lerps all three axes from the same rest to its own in-use pose (below).

## Tuning (animation files)

| Number | Bone, axis | Meaning |
|---|---|---|
| `16.5, 57.1, -121.3` | `rightitem` rotation x, y, z, first person in use (flamethrower) | Nozzle from the hand toward the crosshair, top of the weapon up |
| `3.7, 58.4, -120.9` | `rightitem` rotation x, y, z, first person in use (chainsaw; second `lerp` arguments) | Bar end on the crosshair (owner request 2026-12-05: the old `16.5, 57.1, -121.3` ran the bar past it). First solve `15.6, 62.9, -118.4` sat about one bar width below the crosshair in game (owner, 2026-12-05, 1.26.65); lifted by that width (7.2 degrees on screen) with left/right kept. Rest unchanged. Second solve computed from that observation; owner-verified on the crosshair (2026-12-05, 1.26.65: "You nailed it!") |
| `-33.5` (and `57.1`, `-121.3` for the chainsaw) | `rightitem` x (y, z), first person, first `lerp` argument | Rest: flamethrower in-use pose raised 50 degrees in the sprite plane (more negative = tip higher); the chainsaw keeps exactly this rest |
| `-20.0` | `rightitem` x, third person rest | Rest raise above the arm (tip about 38 degrees up) |
| `18.0` | `rightitem` x, third person in use | Cancels the vanilla 18-degree holding-arm raise so the tip is level at pitch 0 |
| `-60.0, 60.0` / `-45.0, 45.0` | clamps | View pitch / head yaw the item follows |
| `rightitem` position | both views | Move the whole weapon (all 0 now) |
| `/ 4.0`, `* 5.0` | attachable `pre_animation` | Blend-in ticks; blend-out speed (1/s) |
| `10.0` in `floor(query.life_time * 10.0)` | `attachables/chainsaw.json` | Chain frames per second; `4` is the frame count |

Sign rules (Bedrock bone rotation, checked against vanilla arm and spear poses): x negative swings the tip up;
positive down. Calibration (owner probe D, 2026-12-04): this mesh on `rightitem` with no animation points forward in
third person and to the left in first person, as the model predicted. The orientation model and a solver for the first-person numbers are in `temp/held_weapons/`
(`fk.py`, `solve_fp.py`, scratch).

Chainsaw tip on the crosshair (2026-12-05, game 1.26.65, computed; the second solve owner-verified the same day): `temp/held_weapons/tip_fp.py` adds positions to
that model (vanilla first-person arm offset, `rightItem` pivot, grip-to-bar-end vector 23.5 x -25 texels) and
`solve_tip_fp.py` turns the in-use pose minimally about the grip until the bar end sits on a target screen point.
The old pose put the bar end about 3.4 degrees left of the crosshair (past it, as the owner saw). The weak input is the camera height against the hand. The first solve assumed the lowest camera choice (24 model px) and aimed right +1.2, up -0.8 degrees; in game it sat about one bar width below the crosshair (owner, 2026-12-05, 1.26.65). The bar is 5.5 texels across, 7.2 degrees on screen at the tip. That observation fits a camera at about 30 model px in this model (eye 1.62 blocks over scale 0.9375 is 27.65, so the hand sits about 2 px lower than the model has it besides). The second solve uses that calibrated 30.0 with the same target: tip 7.25 degrees higher, left/right unchanged (`lift_fp.py`). In game it sits on the crosshair (owner, 2026-12-05, 1.26.65: "You nailed it!"), which confirms the 30 model px camera calibration. Further tuning: a smaller chainsaw in-use x raises the tip about 0.6 degrees on screen per unit.

## Why the old test pose was replaced

The previous chainsaw attachable reused the vanilla bow placement (`geometry.bow_standby` numbers). The bow's arrow
is its sprite's top-left; the chainsaw bar is the top-right, so with that placement the bar pointed backwards in
third person and down in first person (computed, never seen in game).

## Vanilla spear (research, 2026-12-04, vanilla data 1.26.60)

- The spear pose comes from the PLAYER, not the attachable: `player.entity.json` sets
  `v.melee_spear_equipped = query.equipped_item_any_tag('slot.weapon.mainhand', 'minecraft:is_spear')` and the
  player root controller then runs `controller.animation.player.melee_spear` (third person: arm at view pitch,
  `animation.humanoid.melee_spear_hold/use`) and `first_person_melee_spear` (moves the hand bone), and turns off the
  normal attack swing. The spear attachable only adds small rotations read from the player
  (`c.owning_entity->v.tp_melee_spear_use_attachable_rotation_z`...).
- So a custom item tagged `minecraft:is_spear` would get the spear arm with no file overrides. Not used: it is a
  gameplay tag (vanilla skeletons/drowned refuse to pick up spear-tagged items), it changes the rest pose too
  (always the lance arm), replaces the attack swing, and the use animation reads `query.kinetic_weapon_*`, which an
  item without `minecraft:kinetic_weapon` does not have (that component adds the spear's charge damage).

## Limits

- The chain runs whenever the use button is held (also with an empty tank); the client cannot know. Under water the
  script ends the use itself by a hotbar blink (design weapons.md, underwater; UNVERIFIED in game, 2026-12-05).
- Walking swings the arm and the item with it; the third-person aim is relative to a hanging arm.
