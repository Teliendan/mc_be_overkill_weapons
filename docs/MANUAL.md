# Overkill Weapons Manual

A handheld guide (`tel_overkill:weapons_manual`) with two pages for each of the six items, reached by six tabs on the left
(weapon) and two under the screen (page):

| Page | Shows |
|---|---|
| Blueprint | the plan: technical drawing, the idea, and what is still missing, a clue to what unlocks the recipe (never names the item) |
| Recipe | crafting grid with item icons (no ingredient list: the icons are enough, owner), stats, how to use it. Locked (padlock, no icons, no numbers) until the player has unlocked the recipe |

## Getting it (owner)

- One per player on the first join with the add-on on, also in existing worlds (`tel_overkill:manual_given`; at the feet if
  the inventory is full).
- Recipe: Glass Pane above Gunpowder, unlocked by Gunpowder.

## When a Recipe page opens

- **World setting `tel_overkill:full_manual`** "Weapons Manual shows all recipes from the start", off by default: on = every
  page is open. Read at each opening. Creative also opens all (its recipe book has no locks). Neither is remembered.
- **No API tells which recipes a player has unlocked**, so the script follows the recipes' own `unlock` items, which the
  generator copies from the recipe files: `playerInventoryItemChange`, filtered by the engine to those items. Each opening
  also looks through the inventory, for items carried since before the manual existed; a weapon carried opens its own page.
  Remembered in the player property `tel_overkill:manual_unlocked` (weapon ids, comma separated).
- Not seen: recipes unlocked by `/recipe give`, or in an old world when the unlock item is no longer carried. Picking one up
  opens the pages.

## Files

| File | Role |
|---|---|
| `tools/manual_spec.py` | weapons in tab order, stats, where each number comes from, vanilla textures |
| `tools/blueprint.py` | the drawings, from the item art's own design grids; its rules are in the docstring (owner accepted) |
| `tools/make_manual.py` | generator (regen): art, `overkill_weapons_rp/ui/server_form.json`, `scripts/manual_pages.js` |
| `tools/manual_review.py` | page mocks and note lines per locale |
| `overkill_weapons_bp/scripts/manual.js` | item component, unlocking, form, gift |
| `tests/manual_form.mjs` | suite `manual`: entries against the layout, where every tab leads, unlocking, setting, gift |

Texts: catalog keys `tel_overkill.manual.*`. Numbers are never typed into texts; `WORDED` in the spec stops the generator
when a number changes whose grammar or wording depends on it. Stats that follow a world setting (breaks blocks, sets fire)
have `.on` and `.off` texts and say what this world does.

### Voice (owner)

- **Blueprint page: research notes, not a description.** First person, before the weapon exists: what it should become
  ("could", "should", "I want"), then "Still missing". Whose notes they are is never said.
- **A clue names the need and a direction**: a mob to study, or what the material must be like and where it might be. Never
  the item, and never something the researcher could not know yet (no "what grows in geodes?").
- **Weapons that share a material refer to each other as a thought** ("If I find a fuel for the Flamethrower, it should work here
  as well"), never "see the Fuel Can". The Fuel Can says "grind it down" because the powder unlocks the recipes, not the rod.
- **Recipe page: plain facts.** Stats without a heading, then "How to use". An empty line stands above every heading.
- Mob names that also mean "flame" (pt_BR Chama, pl Płomyk) get "of the Nether"; Spanish "cristal" is glass, so the lens is a
  "gema".

## Page model

Route "form + JSON UI" of the `bedrock-scripting` reference `guide-books.md`; same technique as the Starstone Field Manual.

- One `ActionFormData`, title = family marker `§t§n§d` + layout marker `§p§d§a`. Every page sends the same 16 entries
  (`HEADER` ... `CLOSE` in `make_manual.py`): name, notes, picture, 9 slots, result, weapon mark, lock mark, close. The
  crafting grid is part of the picture; only the item icons are separate, so one layout serves both kinds of page.
- Tabs are UI-only radio toggles, so reading never closes the form. No Back/Next: the two page tabs stay in place, so the
  pointer never rests on a button that has just appeared (it would not react until the mouse moves).
- Weapon tabs keep the side (owner): from a Recipe page they lead to Recipe pages. So every page has its own set of weapon
  tabs, and a page names every toggle that leads to it (weapons + 2 in one condition).
- Opens on the page last closed (`tel_overkill:manual_page`): a copy of that page follows the last one, and the invisible
  mark shows the right tabs: in the original's weapon-mark entry the page tabs, in the copy's weapon-mark (blueprint) or
  lock-mark entry (recipe) the weapon tabs. Only Close acts; Esc is mapped onto it
  and saves the page too [in game].
- Selected tabs are marked in the line white, not green (owner); green is only the device's light.

## More weapons

Add the weapon to `WEAPONS` in `manual_spec.py`, its drawing to `DRAWINGS` in `blueprint.py` and its texts. Seven tabs fit at
the present spacing and eight close together (`TAB_STEP` adapts); a ninth stops the generator. Then the rail must scroll:
put the tabs in a `common.scrolling_panel` and let every tab draw its own mark, because the mark is now an overlay of the page
and would not scroll along.

## Review

1. `python -B tools/make_manual.py`, then `python -B tools/manual_review.py pages [--loc=de_DE] [--locked] [weapon ...]` and
   read the image.
2. `python -B tools/manual_review.py lines`: 13 lines fit. Keep English at 13 or less, so the clue, which comes last, is
   visible without scrolling; other locales may run 1-2 over.
