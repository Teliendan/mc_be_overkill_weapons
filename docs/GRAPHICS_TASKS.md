# Grenade graphics

The art is a 16x16 olive frag grenade: a round body shaded by rule with no black outline, frag relief in its own
ramp, a steel fuse cap on a brass collar, the spoon down the right side and a pull ring. The projectile uses the same
texture.

- Regenerate the texture: `python -B tools/make_graphics.py`; then the PBR map (below).
- Owner's choice: "olive-frag", picked 2026-12-03 from four candidates (olive-ribbed, olive-frag, iron-brass,
  copper; render sheets only, not yet seen in game). It replaced f5_current (2026-11-12, commit `9445ce4`), whose
  black outline and grid read as a turtle shell, and the flat badge icon over an amber blast.

## PBR (Vibrant Visuals)

`grenade.texture_set.json` and `grenade_mers.tga` sit at the textures root and are generated from
`tools/pbr_spec.json` (steel cap, spoon and ring like `items/bucket_empty`, brass collar like `items/gold_ingot`,
painted body like `items/turtle_helmet`; regions chosen by palette colour). The weapon icons' sets come from the
same spec (below).
Rebuild after any change to `grenade.png`: `python -I .claude/skills/bedrock-art/scripts/pbr_mers.py build mods/overkill_weapons/tools/pbr_spec.json`
(from the workspace root); check with the same command plus `--check`.

## Fuel Can, Flamethrower and Chainsaw icons

`tools/make_weapon_icons.py` draws the three 16x16 item icons and the Chainsaw's four 32x32 held frames (commit `91b509f`,
32x32 frames `476c2f5`; accepted in game with the weapons 2026-12-06). All three use vanilla's own iron
(`items/iron_ingot`, `bucket_empty`) and copper (`items/copper_ingot`) ramps, light from the top-left and a derived
rim in each part's own dark steps (no black outline, as the grenade). The weapons lie in the vanilla tool diagonal
(grip bottom-left, business end top-right) and are authored as side-view grids in diagonal coordinates (explained in
the script). Owner picks 2026-12-04; the other candidates were dropped from the generator on acceptance (2026-12-06).

- **Fuel Can**: a copper jerry can, front view: handle loop on top, iron screw cap on the chamfered top-left corner, the
  stamped X of a jerry can with a blaze-orange flame over its centre (the X says jerry can, the flame says fuel and breaks
  the plain face). Dropped: an oxidised-teal accent (read as dirt at 16 px), a flame on a recessed plate without the X.
- **Flamethrower**: gun profile: iron receiver, barrel and flared nozzle, a 3-texel igniter flame past the muzzle,
  a wooden pistol grip under the receiver, a round copper tank on a valve under the barrel. Dropped: a long cylindrical
  tank parallel to the barrel (read as two sticks), a band round the tank (two lumps), a wooden stock (read as feet).
- **Chainsaw** (redrawn 2026-12-04 after the owner's in-game note: bar wider, may be long, reach about 2 blocks):
  red-orange painted housing with two cooling slots and a painted clutch cover with an iron bolt (an iron cover merged
  with the iron bar), iron rear D-handle and front handle tube (open holes), a long guide bar (5 texels wide, grip to tip
  2.2 blocks) with two rivets and a nose sprocket whose edge is the chain. Built from one parametric description
  (`CHAINSAW`) twice: the 16x16 icon and the 32x32 held run frames (vanilla spear precedent: 32x32 held texture, 16x16
  icon, same texel size in hand). Held frames have protruding cutters on the straight edges; the icon has none (noise at
  1x). Icon and frame 0 share parts, ramps and the chain's tooth phase, not pixels.
- Commands (from the mod folder): `python -B tools/make_weapon_icons.py` writes the icons and frames into the RP;
  `--sheet [DIR]` writes review sheets to `temp/overkill_weapons/review/` (icons at 1x slot and hotbar, 4x, 8x beside
  vanilla references and in a 2x hotbar strip; the Chainsaw's held frame, 2D in-hand mock and chain GIF). Then rebuild
  the PBR maps. `.\mods regen overkill_weapons` reruns every generator (`tools/generators.json`) and fails on any byte
  difference.
- PBR (same `pbr_spec.json` build as the grenade): iron parts like `items/bucket_empty`, copper like
  `items/copper_ingot`, wood like `items/stick`, chainsaw paint like `items/turtle_helmet`; the flamethrower's
  igniter flame like `items/blaze_powder` (emissive 3-28); the fuel can's flame is a painted label (emissive 0).

## Pack icon (owner pick 2026-12-06, for 0.10.0; seen on sheets, in game only through the install test)

The Flamethrower firing, on the blast-red house background: `python -B tools/make_pack_icon.py` writes both packs'
icons (`--preview PATH`, `--sheet PATH`). The weapon is the shipped sprite extruded as a held item (yaw -28, 10 px per
texel); the jet is the shipped `okw_flame.png` flipbook drawn as 16 billboards along the barrel diagonal with
`flame_jet.json`'s own size, tint and fade rules, over a warm halo. It replaced the grenade alone (2026-12-03).
Rejected on sheets the same day: the three weapons in a V or an X, with the grenade in front, behind or floating
above; at 32 px the two grey-and-copper weapons merged into one tangle.

## Particle textures (Flamethrower jet, Chainsaw sawdust)

`tools/make_particles.py` writes `overkill_weapons_rp/textures/particle/okw_flame.png` (16 x 64, 4 flipbook frames of
16 x 16: white-yellow core, orange tongue, deep-orange wisp, sparse ember) and `okw_sawdust.png` (16 x 8: four wood chips over
four sparks, 4 x 4 each); original pixel art, deterministic. The particles are `particles/flame_jet.json` and
`particles/sawdust.json` (design/weapons.md, Flamethrower and Chainsaw). PBR sets come from `tools/pbr_spec.json` (same build
command as above, which also rebuilds the weapon sets). Accepted in game with the weapons (2026-12-06); density on the
tablet is part of the M5 check (TODO.md).
