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
painted body like `items/turtle_helmet`; regions chosen by palette colour).
Rebuild after any change to `grenade.png`: `python -I .claude/skills/bedrock-art/scripts/pbr_mers.py build mods/overkill_weapons/tools/pbr_spec.json`
(from the workspace root); check with the same command plus `--check`.

## Particle textures (Flamethrower jet, Chainsaw sawdust)

`tools/make_particles.py` writes `overkill_weapons_rp/textures/particle/okw_flame.png` (16 x 64, 4 flipbook frames of
16 x 16: white-yellow core, orange tongue, deep-orange wisp, sparse ember) and `okw_sawdust.png` (16 x 8: four wood chips over
four sparks, 4 x 4 each); original pixel art, deterministic. The particles are `particles/flame_jet.json` and
`particles/sawdust.json` (design/weapons.md section 15). PBR sets come from `tools/pbr_spec.json` (same build command as
above, which also rebuilds the weapon sets). Look and density: not seen in game yet (owner test list 2).
