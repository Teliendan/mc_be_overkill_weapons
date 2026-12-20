# Held Flamethrower, Chainsaw, Railgun and Grenade Launcher

Flat extruded sprites in hand (attachables `tel_overkill:flamethrower`, `tel_overkill:chainsaw`, `tel_overkill:railgun`, one `texture_meshes` mesh each). While
the use button is held they tilt forward so the nozzle / bar / muzzle points along the view; released, they return to a normal held look.
The Chainsaw also swaps four running-chain frames; the Railgun swaps `railgun_charge_0..8` by charge. Hotbar icons are the static
`textures/tel/overkill/<item>.png`. Method and solver: `bedrock-items` `attachables.md` (first-person aiming); the rules of hold-use items: `hold-use-items.md`.
The Grenade Launcher uses the Railgun's grip cell (11, 29), sprite line and rest pose, but does not aim: while loading (`variable.load`, 0-1 over 20 ticks)
it tips by `sin(load * 180)` (first person x +25, z -10, down 1.5 px; third person x +30) with a jolt at half time, then the item switch to the loaded
launcher ends the use [in game: the owner prefers the switch at the click to a sprite change at release]. Motion not seen in game.
Accepted by the owner [in game]: Flamethrower and Chainsaw aim ("You nailed it!"), Railgun aim ("perfect").

## Files (RP unless noted)

| What | Where |
|---|---|
| Attachable, blend variable, chain frames | `attachables/<weapon>.json` |
| Grip point and sprite orientation | `models/entity/okw_<weapon>.geo.json` |
| All pose numbers (both views) | `animations/<weapon>.animation.json` |
| Chain frame array | `render_controllers/chainsaw.render_controllers.json` (the Flamethrower uses vanilla `controller.render.item_default`) |
| Chain frames (32x32) | `tools/make_weapon_icons.py` -> `textures/tel/overkill/attachables/chainsaw_run_0..3.png`; review sheet `--sheet` |
| First-person pose solver | `tools/held_fp/` (`fk.py` orientation, `tip_fp.py` positions, `solve_tip_fp.py`, `lift_fp.py`, `rail_fp.py`; numpy; run from that folder) |

## How it is built

- One bone `rightitem` (binds to the player's hand bone by name) holds the mesh and gets all pose and tilt from the animation. Its x
  rotation is applied first, so x alone turns the sprite inside its own plane (the tilt). A `texture_meshes` entry in a CHILD bone is not
  drawn at all in an attachable, in any view, with no Content Log message [in game].
- Geometry: `local_pivot` = the grip texel `[x, 0.5, y]` (Chainsaw `[2, 0.5, 29]` in 32x32, Flamethrower `[3.5, 0.5, 13.5]` in 16x16),
  `position [0,0,0]` puts it in the hand; `rotation [0, 45, 90]` turns the sprite's top-right (nozzle/bar) to the hand's forward axis, its
  top-left up, the flat side out. `texture_width/height` must equal the held texture's size. The Chainsaw's frames are 32x32 at the same
  1/16-block texel (owner: wider bar, reach about 2 blocks; grip to tip 35 texels = 2.2 blocks); a bigger canvas with the same grip cell and
  tip direction keeps every animation number.
- Blend: `variable.aim` 0 -> 1 over 4 ticks after the use starts (smoothstep), back over 0.2 s after release (`pre_animation`; if attachable
  variables do not persist between frames the release snaps instead of easing).
- Third person: the arm stays the normal held-item arm (owner); in use the item pitches with the view (`c.owning_entity->query.target_x_rotation`)
  and yaws with the head (`target_y_rotation`), so it points where the jet / saw hits though the arm hangs.
- First person: the Flamethrower keeps y and z fixed and changes only x between rest and use; the Chainsaw and Railgun lerp all three axes.

## Tuning

| Number | Bone, axis | Meaning |
|---|---|---|
| `16.5, 57.1, -121.3` | `rightitem` x, y, z, first person in use, Flamethrower | nozzle from the hand toward the crosshair, top up |
| `3.7, 58.4, -120.9` | same, Chainsaw | bar end on the crosshair, solved with `tools/held_fp/` |
| `14.6, 64.9, -120.3` | same, Railgun | muzzle (texel 29, 3.5; grip 11, 29) at the crosshair's height about 5 degrees right of it; `rail_fp.py` with a measured offset: in game the gun sat about 5 degrees higher and 0.7 left than the Chainsaw-calibrated model said |
| `-33.5` (+ `57.1`, `-121.3`) | x (y, z), first person rest | the Flamethrower in-use pose raised 50 degrees in the sprite plane; the Chainsaw and Railgun share this rest |
| `-20.0` / `18.0` | x, third person rest / in use | tip about 38 degrees up at rest; 18 cancels the vanilla holding-arm raise so the tip is level at pitch 0 |
| `-60, 60` / `-45, 45` | clamps | view pitch / head yaw the item follows |
| `/ 4.0`, `* 5.0` | attachable `pre_animation` | blend-in ticks; blend-out speed |
| `10.0` in `floor(query.life_time * 10.0)` | `attachables/chainsaw.json` | chain frames per second (`4` = frame count) |

- Sign: x negative swings the tip up. With no animation the mesh on `rightitem` points forward in third person and left in first person
  [in game].
- Weak input of the solver: the camera height against the hand: 24 model px put the bar one bar width (7.2 degrees) below the crosshair;
  about 30 fits (`lift_fp.py`, eye 1.62 blocks over scale 0.9375 plus about 2 px). In use, a smaller Chainsaw x raises the tip about 0.6
  degrees per unit.

## Not used

- The vanilla spear pose (item tag `minecraft:is_spear`): a gameplay tag (skeletons and drowned refuse spear-tagged items), it changes
  the rest pose, replaces the attack swing, and its use animation reads `query.kinetic_weapon_*`, which needs `minecraft:kinetic_weapon`.
- The bow's placement: its arrow is the sprite's top-left, the bar/muzzle is top-right, so `geometry.bow_standby` points the tip backwards.

## Limits

- The chain runs and the weapon tilts whenever use is held, also with an empty tank. Under water the script ends the use by a hotbar
  blink ([weapons.md](design/weapons.md), "Under water").
- Walking swings the arm and the item with it; the third-person aim is relative to a hanging arm.
