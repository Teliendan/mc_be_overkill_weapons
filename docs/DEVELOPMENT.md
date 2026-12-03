# Overkill Weapon Pack: development

- Item id `okw:grenade`, thrown as the hidden projectile `okw:grenade_projectile`.
- Packs: `overkill_weapons_bp/` (JSON plus Script API in `scripts/`) and `overkill_weapons_rp/`.
- Deploy with `.\mods deploy overkill_weapons` from the workspace; build the add-on locally with
  `.\mods package overkill_weapons`.
- `main.js` is the only manifest entry and imports the other scripts; `tests/support/harness.mjs` runs it in a
  new context and strips those `import "./x.js"` lines, so a new module needs its own test import.
- Tests: `node tests/run.mjs` (also run by `.\mods verify overkill_weapons`).
- Design, limits and in-game checks: [VANILLA_PARITY.md](VANILLA_PARITY.md). Flight and blast
  decisions, including the approaches that failed: [FLIGHT.md](FLIGHT.md), [BLAST.md](BLAST.md).
- Localization: nine locales use a mod-scoped contextual catalog. Read
  [LOCALIZATION.md](LOCALIZATION.md) before adding or changing player-facing text.
