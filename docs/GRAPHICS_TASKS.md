# Art

All art is generated (edit the script, never the PNGs): `.\mods regen overkill_weapons` reruns every generator in `tools/generators.json` and
fails on any byte difference. After any texture change rebuild the PBR maps:
`python -I .claude/skills/bedrock-art/scripts/pbr_mers.py build mods/overkill_weapons/tools/pbr_spec.json` (`--check` verifies), from the
workspace root. `tools/pbr_spec.json` picks regions by palette colour.

| Art | Generator | Notes |
|---|---|---|
| Grenade icon and thrown sprite | `tools/make_graphics.py` | 16x16 olive frag grenade: round body shaded by rule, no black outline, frag relief ramp, steel cap on a brass collar, spoon, pull ring |
| Fuel Can, Flamethrower, Chainsaw icons; Chainsaw's four 32x32 held frames | `tools/make_weapon_icons.py` (`--sheet [DIR]` writes review sheets to `temp/overkill_weapons/review/`) | vanilla iron and copper ramps, light top-left, derived rim in each part's dark steps, vanilla tool diagonal |
| Railgun, station | `tools/make_railgun.py` | [railgun.md](design/railgun.md) section 6 |
| Grenade Launcher: icons and 32x32 held sprites, empty and loaded | `tools/make_launcher.py` (`--sheet`) | [grenade_launcher.md](design/grenade_launcher.md) section 6 |
| Particle textures `okw_flame` (4 flipbook frames), `okw_sawdust` | `tools/make_particles.py` | |
| Weapons Manual: item, device, blueprints | `tools/make_manual.py`, `tools/blueprint.py` | [MANUAL.md](MANUAL.md) |
| Pack icons | `tools/make_pack_icon.py` (`--preview`, `--sheet`) | the Flamethrower firing on a blast-red house background; the weapon is the shipped sprite extruded, the jet 16 billboards of `okw_flame.png` with `flame_jet.json`'s own rules |

PBR references: grenade steel like `items/bucket_empty`, brass like `gold_ingot`, painted body like `turtle_helmet`; weapon iron like
`bucket_empty`, copper like `copper_ingot`, wood like `stick`, the Chainsaw's cutters like `diamond`; the Flamethrower's igniter flame like `blaze_powder` (emissive 3-28); the Fuel
Can's flame is a painted label (emissive 0).

## Owner picks and rejected looks (do not re-propose)

- Grenade "olive-frag" of four candidates; the earlier black-outline-and-grid icon read as a turtle shell.
- Fuel Can: copper jerry can with the stamped X and a blaze-orange flame. Rejected: an oxidised-teal accent (read as dirt at 16 px).
- Flamethrower: gun profile, 3-texel igniter flame, wooden pistol grip, round copper tank under the barrel. Rejected: a long tank parallel to
  the barrel (two sticks), a band round the tank (two lumps), a wooden stock (feet).
- Chainsaw: red-orange housing with a painted clutch cover (an iron cover merged with the iron bar), long guide bar 5 texels wide (grip to tip
  2.2 blocks, owner's note: wider and longer). The icon and the held frames come from one description (`CHAINSAW`); held frames have protruding
  cutters, the icon none (noise at 1x). Every fourth chain link is a diamond cutter (vanilla diamond-tool ramp; the recipe's
  diamond teeth), the other links iron.
- Pack icon: rejected the three weapons in a V or an X with the grenade (they merged into one tangle at 32 px).
- Particles are original pixel art; density on the tablet is part of the tablet check ([TODO.md](TODO.md)).
