# Grenade graphics

The art is a 16x16 olive frag grenade: a round body shaded by rule with no black outline, frag relief in its own
ramp, a steel fuse cap on a brass collar, the spoon down the right side and a pull ring. The projectile uses the same
texture.

- Regenerate the texture: `python -B tools/make_graphics.py`; then the PBR map (below) and the pack icons.
- Pack icons (both packs, workspace house style, `.claude/skills/bedrock-art/references/pack-icons.md`): the
  texture as a 3D held item on the blast-red background, `python -B tools/make_pack_icon.py`
  (`--preview PATH [--sprite PNG]` for a trial). With more weapons, stand them in a V under the same camera.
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

`tools/make_weapon_icons.py` draws the three 16x16 item icons (replacing the bucket, flint-and-steel and iron-axe
placeholders; 2026-12-04, contact sheets only, not yet seen in game). All three use vanilla's own iron
(`items/iron_ingot`, `bucket_empty`) and copper (`items/copper_ingot`) ramps, light from the top-left and a derived
rim in each part's own dark steps (no black outline, as the grenade). The weapons lie in the vanilla tool diagonal
(grip bottom-left, business end top-right) and are authored as side-view grids in diagonal coordinates (explained in
the script).

- **Fuel Can**: a copper jerry can, front view: handle loop on top, iron screw cap on the chamfered top-left corner.
  Candidates: `a` stamped X; **`b` X with a blaze-orange flame over its centre (default)**: the X says jerry can,
  the flame says fuel and breaks the plain face (largest one-colour area 13 %); `c` flame on a recessed plate, no X.
  An oxidised-teal accent was tried and dropped: at 16 px it read as dirt.
- **Flamethrower**: gun profile: iron receiver, barrel and flared nozzle, a 3-texel igniter flame past the muzzle,
  a wooden pistol grip under the receiver, a round copper tank on a valve under the barrel.
  Candidates: **`a` (default)** tank under the barrel middle, grip hanging below the receiver; `b` tank further
  forward under the nozzle, shorter grip at the rear. A long cylindrical tank parallel to the barrel read as two
  sticks; a band round the tank split it into two lumps; a wooden stock at the rear read as feet.
- **Chainsaw** (redrawn 2026-12-04 after the owner's in-game note: bar wider, may be long, reach about 2 blocks):
  red-orange painted housing with two cooling slots and a painted clutch cover with an iron bolt (an iron cover merged
  with the iron bar), iron rear D-handle and front handle tube (open holes), a long guide bar with two rivets and a nose
  sprocket whose edge is the chain. Built from one parametric description (`CHAINSAW_VARIANTS`) twice: the 16x16 icon
  and the 32x32 held run frames (vanilla spear precedent: 32x32 held texture, 16x16 icon, same texel size in hand).
  Held frames have protruding cutters on the straight edges (dark texels riding with the chain); the icon has none
  (noise at 1x). Icon and frame 0 share parts, ramps and the chain's tooth phase, not pixels.
  Candidates: **`a` (default)** bar 5 texels wide, grip to tip 2.2 blocks, icon bar 5 rows; `b` bar 4 texels, same
  length, icon bar 4 rows; `c` bar 5 texels, compact body, 2.5 blocks. Replaced design (thin 2.8-texel bar, 1 block,
  16x16 held = icon) kept only as PNGs in `temp/overkill_weapons/chainsaw_art/current/` for the comparison sheet.
  Review: `python -B tools/make_weapon_icons.py --chain-sheet` -> `temp/overkill_weapons/chainsaw_art/`
  (`chainsaw_review.png`, `chain_anim_<variant>.gif`, `chain_anim_all.gif`).
- Commands (from the mod folder): `python -B tools/make_weapon_icons.py` writes the defaults into the RP;
  `--use chainsaw=b` (repeatable) writes another candidate; `--sheet` writes every candidate and
  `temp/overkill_weapons/icons/weapon_icons_sheet.png` (1x slot and hotbar, 4x light and dark, 8x, vanilla references,
  a 2x hotbar strip). To ship another candidate for good, change `DEFAULTS` in the script. Then rebuild the PBR maps.
- PBR (same `pbr_spec.json` build as the grenade): iron parts like `items/bucket_empty`, copper like
  `items/copper_ingot`, wood like `items/stick`, chainsaw paint like `items/turtle_helmet`; the flamethrower's
  igniter flame like `items/blaze_powder` (emissive 3-28); the fuel can's flame is a painted label (emissive 0).
- Pack icon: still the grenade alone; the "weapons in a V" composition is not done (not trivial with the extruded
  3D pack-icon renderer).
- Verdict: to check in game (owner).

## Particle textures (Flamethrower jet, Chainsaw sawdust)

`tools/make_particles.py` writes `overkill_weapons_rp/textures/particle/okw_flame.png` (16 x 64, 4 flipbook frames of
16 x 16: white-yellow core, orange tongue, deep-orange wisp, sparse ember) and `okw_sawdust.png` (16 x 8: four wood chips over
four sparks, 4 x 4 each); original pixel art, deterministic. The particles are `particles/flame_jet.json` and
`particles/sawdust.json` (design/weapons.md section 15). PBR sets come from `tools/pbr_spec.json` (same build command as
above, which also rebuilds the weapon sets). Look and density: not seen in game yet (owner test list 2).
