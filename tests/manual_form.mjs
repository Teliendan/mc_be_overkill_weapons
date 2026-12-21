// Research Log (manual.js) on the mock server: the form's entries match the generated layout, every tab leads to the
// right page, recipes open with their unlock item, the setting and Creative open all, Close keeps the page, one gift.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register(new URL("../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const server = await import("@minecraft/server");
const { __forms } = await import("@minecraft/server-ui");
const mock = server.__mock;
mock.reset();
let settings = {};
server.world.getPackSettings = () => settings;
// The engine filters playerInventoryItemChange by its options; keep them to check the filter.
const signal = server.world.afterEvents.playerInventoryItemChange;
let changeOptions;
const subscribe = signal.subscribe.bind(signal);
signal.subscribe = (callback, options) => { changeOptions = options; return subscribe(callback, options); };
const manual = await import("../overkill_weapons_bp/scripts/manual.js");
const { ENTRIES, LOCK, RECIPE, RECIPE_LOCKED, WEAPONS } = await import("../overkill_weapons_bp/scripts/manual_pages.js");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { PAGES } = manual;
const N = PAGES.length;
const ids = WEAPONS.map((w) => w.id);
const ALL = new Set(ids);
const pageOf = (form, p) => form.entries.slice(p * ENTRIES, (p + 1) * ENTRIES);
const iconsOf = (form, p) => pageOf(form, p).slice(3, 13).map((e) => e.iconPath);
const keysOf = (rawtext) => rawtext.rawtext.map((r) => r.translate).filter(Boolean);

// ---- layout ----
const ui = JSON.parse(read("overkill_weapons_rp/ui/server_form.json"));
const controls = ui.okw_manual_form.controls;
const body = (name, list = controls) => Object.values(list.find((c) => Object.keys(c)[0] === name))[0];
const pages = body("pages").controls.map((c) => Object.values(c)[0]);
const togglesIn = (node) => [...JSON.stringify(node).matchAll(/"([a-z0-9_]+)@common\.toggle"/g)].map((m) => m[1]);
assert.equal(pages.length, N + 1, "every page, then the opening page");
const ROLES = ["header", "notes", "picture", ...Array(3).fill("row_0"), ...Array(3).fill("row_1"), ...Array(3).fill("row_2"),
  "result", "rail", "lock", "close_holder"];
pages.forEach((page, p) => {
  const found = new Map();
  for (const holder of page.controls) {
    const [name, holderBody] = Object.entries(holder)[0];
    if (!holderBody.collection_name || name === "open_tabs") continue;
    for (const child of holderBody.controls) found.set(Object.values(child)[0].collection_index - p * ENTRIES, name);
  }
  assert.deepEqual(ROLES.map((_, i) => found.get(i)), ROLES, `entries of page ${p}`);
  assert.equal(Number(JSON.stringify(page).match(/"\$body_index":(\d+)/)[1]), p * ENTRIES + 1);
});
// Layers add up through parents: on every page, the opening one too, the marks lie over the tabs and their labels.
const topOf = (node, above = 0) => {
  const at = above + (node.layer ?? 0);
  return Math.max(at, ...(node.controls ?? []).map((c) => topOf(Object.values(c)[0], at)));
};
const LABEL = 1; // a tab's own label or icon, in the template it refers to
pages.forEach((page, p) => {
  const tabs = page.controls.filter((c) => /^(other|here|tab_|open_tabs)/.test(Object.keys(c)[0])).map((c) => Object.values(c)[0]);
  assert.ok(tabs.length, `page ${p} has tabs`);
  const top = Math.max(...tabs.map((tab) => topOf(tab))) + LABEL;
  for (const mark of ["rail", "lock"]) assert.ok(body(mark, page.controls).layer > top, `${mark} of page ${p} lies over the tabs`);
});
assert.equal(pageOf(manual.buildManual(0, ALL), 0).filter((e) => e.kind === "button").length, manual.BUTTONS_PER_PAGE);
assert.deepEqual(pageOf(manual.buildManual(0, ALL), 0).map((e) => e.kind), ["header", "label", ...Array(14).fill("button")]);
// The layout answers to exactly this form's title, and the vanilla look hides for it.
const marker = JSON.stringify(ui.okw_manual_form.bindings).match(/#title_text - '([^']+)'/)[1];
const family = JSON.stringify(ui.long_form).match(/#title_text - '([^']+)'/)[1];
assert.ok(manual.buildManual(0, ALL).titleText.rawtext[0].text.startsWith(family + marker));

// A page shows while one of the toggles it names is selected: every click leaves exactly one page, the right one.
const shownBy = pages.map((p) => p.bindings.filter((b) => b.source_control_name).map((b) => b.source_control_name));
const shows = (toggle) => {
  const on = shownBy.flatMap((names, i) => (names.includes(toggle) ? [i] : []));
  assert.equal(on.length, 1, `${toggle} shows one page`);
  return on[0];
};
assert.deepEqual(togglesIn(body("home")).map(shows), [N], "the form opens on the opening page");
const pairs = body("open_tabs", pages[N].controls).controls.map((c) => Object.values(c)[0]);
for (let p = 0; p < N; p++) {
  const sameSide = ids.map((_, w) => 2 * w + (p % 2));
  assert.deepEqual(togglesIn(pages[p].controls).map(shows), [p ^ 1, ...sameSide.filter((q) => q !== p)],
    `page ${p} leads to the weapon's other page and to the same side of every other weapon`);
  const { entries } = manual.buildManual(p, ALL);
  assert.equal(entries.length, (N + 1) * ENTRIES);
  assert.deepEqual(entries.slice(N * ENTRIES, N * ENTRIES + 2), entries.slice(p * ENTRIES, p * ENTRIES + 2), "a copy of the saved page");
  const visible = pairs.filter((pair) => entries[pair.collection_index].text === manual.HOME_MARK);
  assert.deepEqual(visible.flatMap(togglesIn).map(shows), [p ^ 1, ...sameSide], `opening page for ${p}`);
  assert.equal(pairs.filter((pair) => entries[pair.collection_index].text !== "").length, 2);
}
const every = togglesIn(ui);
assert.equal(new Set(every).size, every.length, "toggle names are unique");

// ---- content: recipes, unlocks and texts ----
const catalog = JSON.parse(read("localization/catalog.json")).packs.overkill_weapons_rp.entries;
for (const w of WEAPONS) {
  const recipe = JSON.parse(read(`overkill_weapons_bp/recipes/${w.id}.json`))["minecraft:recipe_shaped"];
  assert.deepEqual(w.unlock, recipe.unlock.map((u) => u.item));
  assert.equal(w.grid.filter(Boolean).length, recipe.pattern.join("").replaceAll(" ", "").length);
  const stats = w.stats.flatMap((s) => (s.setting ? [`${s.key}.on`, `${s.key}.off`] : [s.key]));
  for (const key of [w.name, w.about, w.use, w.clue, ...stats]) assert.ok(catalog[key], `catalog has ${key}`);
  for (const s of w.stats) if (!s.setting) assert.equal((catalog[s.key].source.match(/%s/g) ?? []).length, s.args.length, s.key);
}

// ---- locked and open recipe pages ----
{
  const form = manual.buildManual(0, new Set(["grenade"]));
  ids.forEach((id, w) => {
    const open = id === "grenade";
    const [blueprint, recipe] = [2 * w, 2 * w + 1];
    assert.equal(pageOf(form, blueprint)[2].iconPath, WEAPONS[w].blueprint);
    assert.deepEqual(iconsOf(form, blueprint).filter(Boolean), [], "no icons over a blueprint");
    assert.ok(keysOf(pageOf(form, blueprint)[1].text).includes(WEAPONS[w].clue), "the clue is always there");
    assert.equal(pageOf(form, recipe)[2].iconPath, open ? RECIPE : RECIPE_LOCKED);
    assert.deepEqual(iconsOf(form, recipe).map((i) => i ?? null), open ? [...WEAPONS[w].grid, WEAPONS[w].result] : Array(10).fill(null));
    for (const p of [blueprint, recipe]) assert.equal(pageOf(form, p)[14].iconPath, open ? undefined : LOCK);
    const keys = keysOf(pageOf(form, recipe)[1].text);
    assert.equal(keys.includes("tel_overkill.manual.locked"), !open);
    assert.equal(WEAPONS[w].stats.some((s) => keys.some((k) => k.startsWith(s.key))), open, "a locked page gives no numbers");
  });
  // Stats that follow a world setting say what this world does.
  const fire = (value) => keysOf(manual.notesText(PAGES[2 * ids.indexOf("flamethrower") + 1], true, { "tel_overkill:flamethrower_fire": value }));
  assert.ok(fire(true).includes("tel_overkill.manual.stat.sets_fire.on"));
  assert.ok(fire(false).includes("tel_overkill.manual.stat.sets_fire.off"));
}

// ---- the player ----
const registered = {};
mock.fire("startup", { itemComponentRegistry: { registerCustomComponent: (id, c) => { registered[id] = c; } } }, "sysbefore");
function makePlayer(id, items = []) {
  const props = new Map();
  const added = [], dropped = [];
  return {
    id, isValid: true, location: { x: 0, y: 64, z: 0 }, props, added, dropped, mode: "Survival", full: false, items,
    getGameMode() { return this.mode; },
    getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v),
    getComponent() {
      return { container: { size: 36, getItem: (i) => this.items[i], addItem: (s) => { if (this.full) return s; added.push(s.typeId); return undefined; } } };
    },
    dimension: { spawnItem: (s) => dropped.push(s.typeId) },
  };
}
const stack = (typeId) => ({ typeId });
async function open(player, ...responses) {
  __forms.responses = responses;
  __forms.shown = [];
  registered[manual.MANUAL_ITEM].onUse({ source: player });
  await mock.settle();
  return __forms.shown.map((s) => s.form);
}
const openRecipes = (form) => ids.filter((_, w) => pageOf(form, 2 * w + 1)[2].iconPath === RECIPE);
const change = (player, typeId) => mock.fire("playerInventoryItemChange", { player, itemStack: typeId && stack(typeId) });
const FUEL = ["flamethrower", "chainsaw", "fuel_can"];

assert.deepEqual([...changeOptions.includeItems].sort(), ["minecraft:amethyst_shard", "minecraft:blaze_powder", "minecraft:breeze_rod", "minecraft:gunpowder"],
  "the engine wakes the script for the unlock items only");
{ // each unlock item opens its recipes, also after the item is gone
  const player = makePlayer("a");
  assert.deepEqual(openRecipes((await open(player))[0]), []);
  change(player, "minecraft:blaze_powder");
  change(player, undefined);
  assert.deepEqual(openRecipes((await open(player))[0]), FUEL);
  change(player, "minecraft:amethyst_shard");
  assert.deepEqual(openRecipes((await open(player))[0]), [...FUEL, "railgun", "charging_station"]);
  change(player, "minecraft:gunpowder");
  assert.deepEqual(openRecipes((await open(player))[0]), ids.filter((id) => id !== "grenade_launcher"));
  change(player, "minecraft:breeze_rod");
  assert.deepEqual(openRecipes((await open(player))[0]), ids);
}
{ // carried since before the manual existed: seen at open and remembered; a weapon opens only its own page
  const player = makePlayer("b", [undefined, stack("tel_overkill:railgun"), stack("minecraft:gunpowder")]);
  assert.deepEqual(openRecipes((await open(player))[0]), ["grenade", "railgun"]);
  player.items = [];
  assert.deepEqual(openRecipes((await open(player))[0]), ["grenade", "railgun"]);
}
{ // the setting and Creative open everything, without unlocking it for good
  const player = makePlayer("c");
  settings = { [manual.FULL_SETTING]: true };
  assert.deepEqual(openRecipes((await open(player))[0]), ids);
  settings = { [manual.FULL_SETTING]: false };
  assert.deepEqual(openRecipes((await open(player))[0]), []);
  player.mode = "Creative";
  assert.deepEqual(openRecipes((await open(player))[0]), ids);
  player.mode = "Survival";
  assert.deepEqual(openRecipes((await open(player))[0]), []);
}
{ // Close keeps the page on screen; the opening page is a copy of the saved one; other ways out keep the old page
  const player = makePlayer("d");
  const close = (page) => ({ canceled: false, selection: page * manual.BUTTONS_PER_PAGE + manual.BUTTONS_PER_PAGE - 1 });
  const homeOf = (form) => PAGES.findIndex((_, p) => pageOf(form, p)[13].text === manual.HOME_MARK);
  assert.equal(homeOf((await open(player, close(5)))[0]), 0, "first use: the first page");
  assert.equal(homeOf((await open(player, close(N)))[0]), 5);
  assert.equal(homeOf((await open(player))[0]), 5);
  assert.equal(homeOf((await open(player))[0]), 5);
  // a busy client is asked again, a doubled click opens one form
  assert.equal((await open(player, { canceled: true, cancelationReason: "UserBusy" })).length, 2);
  registered[manual.MANUAL_ITEM].onUse({ source: player });
  assert.equal((await open(player)).length, 1);
}
{ // one manual per player, on joining; at the feet when the inventory is full
  const player = makePlayer("e"), full = makePlayer("f");
  full.full = true;
  mock.fire("playerSpawn", { player, initialSpawn: false });
  assert.deepEqual(player.added, []);
  for (let i = 0; i < 2; i++) for (const p of [player, full]) mock.fire("playerSpawn", { player: p, initialSpawn: true });
  assert.deepEqual([player.added, player.dropped], [[manual.MANUAL_ITEM], []]);
  assert.deepEqual([full.added, full.dropped], [[], [manual.MANUAL_ITEM]]);
}
console.log("manual: layout, tabs, recipes, unlocking, setting, saved page, gift");
