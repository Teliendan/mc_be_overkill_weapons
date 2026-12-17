# Overkill Weapons: development

- Items `okw:grenade` (hidden projectile `okw:grenade_projectile`), `okw:flamethrower`, `okw:chainsaw`, `okw:fuel_can`, `okw:railgun`; block
  `okw:charging_station`. Packs `overkill_weapons_bp/` (JSON + `scripts/`) and `overkill_weapons_rp/`.
- Deploy `.\mods deploy overkill_weapons`; package `.\mods package overkill_weapons`; tests `node tests/run.mjs` (also run by
  `.\mods verify overkill_weapons`; suites: `.\mods suites overkill_weapons`). Generators: `.\mods regen overkill_weapons`.
- `main.js` is the only manifest entry and imports the other scripts. `tests/support/harness.mjs` runs it in a new context and strips the
  `import "./x.js"` lines, so a new module needs its own test import.
- Saved worlds: never rename the dynamic properties `okw:station_name:<dim>:<x>,<y>,<z>` and `okw:rail_zoom`, the block states `okw:gun`,
  `okw:bar`, `okw:rest`, or the pack settings `okw:block_damage`, `okw:flamethrower_fire`.
- Docs: [README.md](README.md) is the index. Text and translations: [LOCALIZATION.md](LOCALIZATION.md).
