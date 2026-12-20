# Overkill Weapons: development

- Items `tel_overkill:grenade` (hidden projectile `tel_overkill:grenade_projectile`), `tel_overkill:flamethrower`, `tel_overkill:chainsaw`, `tel_overkill:fuel_can`, `tel_overkill:railgun`, `tel_overkill:grenade_launcher` (loaded: `tel_overkill:grenade_launcher_loaded`), `tel_overkill:research_log`; block
  `tel_overkill:charging_station`. Packs `overkill_weapons_bp/` (JSON + `scripts/`) and `overkill_weapons_rp/`.
- Deploy `.\mods deploy overkill_weapons`; package `.\mods package overkill_weapons`; tests `node tests/run.mjs` (also run by
  `.\mods verify overkill_weapons`; suites: `.\mods suites overkill_weapons`). Generators: `.\mods regen overkill_weapons`.
- `main.js` is the only manifest entry and imports the other scripts. `tests/support/harness.mjs` runs it in a new context and strips the
  `import "./x.js"` lines, so a new module needs its own test import.
- Namespace `tel_overkill` (was `okw` up to 0.11.0; saved worlds: workspace `tools/migrate_world.py`). Never rename again after 1.0: the dynamic properties `tel_overkill:station_name:<dim>:<x>,<y>,<z>` `tel_overkill:rail_zoom`, `tel_overkill:research_log_given`, `tel_overkill:research_log_unlocked` and `tel_overkill:research_log_page`, the block states `tel_overkill:gun`,
  `tel_overkill:bar`, `tel_overkill:rest`, the grenade's entity property `tel_overkill:launched`, the two launcher item ids, or the pack settings `tel_overkill:block_damage`, `tel_overkill:flamethrower_fire`, `tel_overkill:full_research_log`.
- Docs: [README.md](README.md) is the index. Text and translations: [LOCALIZATION.md](LOCALIZATION.md).
