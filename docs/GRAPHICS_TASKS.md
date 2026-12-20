# Art

All art is generated (edit the script, never the PNGs): `.\mods regen overkill_weapons` reruns every generator in `tools/generators.json` and
fails on any byte difference. After any texture change rebuild the PBR maps:
`python -I .claude/skills/bedrock-art/scripts/pbr_mers.py build mods/overkill_weapons/tools/pbr_spec.json` (`--check` verifies), from the
workspace root. `tools/pbr_spec.json` picks regions by palette colour.

| Art | Generator | Notes |
|---|---|---|
| Grenade icon and thrown sprite | `tools/make_graphics.py` | 16x16 olive frag grenade: round body shaded by rule, no black outline, frag relief ramp, steel cap on a brass collar, spoon, pull ring |
| Fuel Can, Flamethrower, Chainsaw icons; Flamethrower's 32x32 held sprite; Chainsaw's four 32x32 held frames | `tools/make_weapon_icons.py` (`--sheet [DIR]` writes review sheets to `temp/overkill_weapons/review/`) | holds the shared ramps, keys, side-view grid and derived rim of every weapon |
| Railgun, station | `tools/make_railgun.py` | [railgun.md](design/railgun.md) section 6 |
| Grenade Launcher: icons and 32x32 held sprites, empty and loaded | `tools/make_launcher.py` (`--sheet`) | [grenade_launcher.md](design/grenade_launcher.md) section 6 |
| Particle textures `okw_flame` (4 flipbook frames), `okw_sawdust` | `tools/make_particles.py` | |
| Weapons Manual: item, device, blueprints | `tools/make_manual.py`, `tools/blueprint.py` | [MANUAL.md](MANUAL.md) |
| Pack icons | `tools/make_pack_icon.py` (`--preview`, `--sheet`) | the Flamethrower firing on a blast-red house background; the weapon is its shipped 32x32 held sprite extruded, the jet 16 billboards of `okw_flame.png` with `flame_jet.json`'s own rules |

PBR references: grenade steel like `items/bucket_empty`, brass like `gold_ingot`, painted body like `turtle_helmet`; weapon iron like
`bucket_empty`, gunmetal like `netherite_ingot`, gold like `gold_ingot`, copper like `copper_ingot`, wood like `stick`, the Chainsaw's
cutters like `diamond`; the Flamethrower's igniter flame like `blaze_powder` (emissive 3-28); the Fuel
Can's flame is a painted label (emissive 0).

## Weapon house style (owner, 2026-12-20)

All weapons are drawn in the side-view grid of `make_weapon_icons.py` (shared ramps and keys; a generator refuses a key already taken).
- Held: a 32x32 sprite at 1/16 block per texel, grip to business end 2.0-2.2 blocks, 12-15 texels across at the thickest, about 250-400
  painted texels. Icon: 16x16 from the same design, about 100-135 painted texels, simplified where 1x would turn to noise.
- Materials: a gunmetal chassis (receiver, housing, handles), iron working parts, copper bands as accents; guns have a wooden pistol grip
  and a gold trigger. One signature colour each: Railgun green glow, Grenade Launcher breeze blue, Chainsaw red paint and diamond,
  Flamethrower blaze orange.
- Three or four large features that read at a distance (Railgun: scope, rails, charge bar).
- Guns share the Railgun's grip cell (24, 7) and barrel line, so its pose numbers fit (HELD_WEAPONS.md).

## Owner picks and rejected looks (do not re-propose)

- Grenade "olive-frag" of four candidates; the earlier black-outline-and-grid icon read as a turtle shell.
- Fuel Can: copper jerry can with the stamped X and a blaze-orange flame. Rejected: an oxidised-teal accent (read as dirt at 16 px).
- Flamethrower: gun profile, igniter flame, wooden pistol grip, round copper tank under the barrel. Held 32x32 "shrouded" of three
  (classic, shrouded, heavy): gunmetal receiver, barrel in a vented gunmetal heat shroud between copper bands, short iron nozzle, hose
  from the tank, gold valve handwheel and trigger. Icon without the copper bands (they merged with the tank at 16 px). Rejected: a long
  tank parallel to the barrel (two sticks), a band round the tank (two lumps), a wooden stock (feet).
- Chainsaw: red-orange housing with a painted clutch cover (an iron cover merged with the iron bar), long guide bar 5 texels wide (grip to tip
  2.2 blocks, owner's note: wider and longer); gunmetal handles and a bar one iron step darker (2026-12-20). The icon and the held frames come from one description (`CHAINSAW`); held frames have protruding
  cutters, the icon none (noise at 1x). Every fourth chain link is a diamond cutter (vanilla diamond-tool ramp; the recipe's
  diamond teeth), the other links iron.
- Pack icon: the Flamethrower firing, from its 32x32 held sprite (kept 2026-12-20). Rejected: the three weapons in a V or an X with the
  grenade (one tangle at 32 px); the Railgun firing (thin beam, dark gun on a dark ground); the Flamethrower and Railgun crossed (read,
  but busier than one weapon); the Grenade Launcher with a grenade in flight (its faint trail leaves the grenade floating).
- Particles are original pixel art; density on the tablet is part of the tablet check ([TODO.md](TODO.md)).
