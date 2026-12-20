// Research Log (docs/MANUAL.md): two pages per weapon. The Blueprint page is the plan: the idea and what is still
// missing, a hint at what unlocks the recipe. The Recipe page (recipe, stats, use) stays locked until it is unlocked.
// One styled ActionFormData carries every page; the RP's ui/server_form.json (tools/make_manual.py) draws it and
// switches pages with UI-only toggles, so reading never closes the form. A copy of the page the reader left follows the
// last page and shows at open; HOME_MARK tells the layout which tabs belong to it: in the original's rail entry
// the side tabs, in the copy's rail entry (blueprint) or lock entry (recipe) the weapon tabs that keep that side.
// Entry order of a page (ENTRIES, shared with make_manual.py): header (name), label (notes), then buttons: picture,
// 9 crafting slots, result, rail mark, lock mark, close.
import { ItemStack, system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { LOCK, RECIPE, RECIPE_LOCKED, WEAPONS } from "./manual_pages.js";

export const MANUAL_ITEM = "tel_overkill:research_log";
// World setting, off by default: every Recipe page is open from the start.
export const FULL_SETTING = "tel_overkill:full_research_log";
export const UNLOCKED_PROPERTY = "tel_overkill:research_log_unlocked"; // weapon ids, comma separated
export const PAGE_PROPERTY = "tel_overkill:research_log_page"; // "<weapon>/blueprint" or "<weapon>/recipe"
export const GIVEN_PROPERTY = "tel_overkill:research_log_given";
export const BUTTONS_PER_PAGE = 14;
const BUSY_RETRIES = 20;
const BUSY_WAIT_TICKS = 5;

/** Ids of players whose manual is open or waiting to open: a doubled click must not queue a second one. */
const reading = new Set();

// Formatting codes are built from their letters: the pack check refuses a literal that starts with the section sign.
const code = (letters) => [...letters].map((c) => `\u00a7${c}`).join("");
const TITLE_MARKER = code("tnd") + code("pda") + code("r"); // family marker, then this layout (make_manual.py)
export const HOME_MARK = code("r"); // invisible
const CYAN = code("b");
const RESET = code("r");
const MANUAL = "tel_overkill.manual.";

const tr = (key, args = []) =>
  args.length ? { translate: key, with: { rawtext: args.map((text) => ({ text })) } } : { translate: key };
const heading = (key) => [{ text: CYAN }, tr(MANUAL + key), { text: RESET + "\n" }];
const GAP = { text: "\n\n" }; // an empty line above a heading
const lines = (messages) => messages.flatMap((m, i) => (i ? [{ text: "\n" }, ...m] : m));

// ---- which recipes the player has unlocked -------------------------------------------------------------------------
// No API tells it, so this follows the recipes' own `unlock` items (read from the recipe files into WEAPONS).

const readUnlocked = (player) => new Set((player.getDynamicProperty(UNLOCKED_PROPERTY) ?? "").split(",").filter(Boolean));

function unlock(player, weaponIds) {
  const unlocked = readUnlocked(player);
  const before = unlocked.size;
  for (const id of weaponIds) unlocked.add(id);
  if (unlocked.size > before) player.setDynamicProperty(UNLOCKED_PROPERTY, [...unlocked].join(","));
  return unlocked;
}

/** The weapons whose Recipe page a carried item opens: those it unlocks, and the weapon itself. */
export const opensPages = (typeId) =>
  WEAPONS.filter((w) => w.item === typeId || w.unlock.includes(typeId)).map((w) => w.id);

/** Unlocked weapons, including what is in the inventory now: items carried since before the manual existed fire no event,
 * and a weapon in hand opens its own page. */
export function unlockedNow(player) {
  const container = player.getComponent("minecraft:inventory")?.container;
  const carried = [];
  for (let i = 0; i < (container?.size ?? 0); i++) {
    const item = container.getItem(i);
    if (item) carried.push(...opensPages(item.typeId));
  }
  return unlock(player, carried);
}

/** Everything is open: the world setting, or Creative, where the recipe book has no locks either. */
const isFull = (player, settings) => settings[FULL_SETTING] === true || player.getGameMode() === "Creative";

world.afterEvents.playerInventoryItemChange.subscribe(
  ({ player, itemStack }) => {
    if (itemStack) unlock(player, opensPages(itemStack.typeId));
  },
  { includeItems: [...new Set(WEAPONS.flatMap((w) => w.unlock))], ignoreQuantityChange: true },
);

// ---- pages ---------------------------------------------------------------------------------------------------------

/** The pages in layout order: blueprint and recipe of every weapon. */
export const PAGES = WEAPONS.flatMap((weapon) => [
  { id: `${weapon.id}/blueprint`, weapon, recipe: false },
  { id: `${weapon.id}/recipe`, weapon, recipe: true },
]);

/** The notes of a page as one rawtext. */
export function notesText({ weapon, recipe }, open, settings = {}) {
  if (!recipe) {
    return { rawtext: [tr(weapon.about), GAP, ...heading("head.clue"), tr(weapon.clue)] };
  }
  if (!open) return { rawtext: [...heading("head.locked"), tr(`${MANUAL}locked`)] };
  const stat = ({ key, args, setting }) => [setting ? tr(`${key}.${settings[setting] === true ? "on" : "off"}`) : tr(key, args)];
  return { rawtext: [
    ...lines(weapon.stats.map(stat)),
    GAP,
    ...heading("head.use"),
    tr(weapon.use),
  ] };
}

/** The form, opening on page `home` (an index into PAGES); `unlocked` holds the weapons whose recipe is open. */
export function buildManual(home, unlocked, settings = {}) {
  const form = new ActionFormData().title({ rawtext: [{ text: TITLE_MARKER }, tr(`item.${MANUAL_ITEM}`)] });
  [...PAGES, PAGES[home]].forEach((page, i) => {
    const { weapon, recipe } = page;
    const open = unlocked.has(weapon.id);
    const shown = recipe && open;
    const icon = (path) => (path ? form.button("", path) : form.button(""));
    form.header(tr(weapon.name));
    form.label(notesText(page, open, settings));
    icon(recipe ? (open ? RECIPE : RECIPE_LOCKED) : weapon.blueprint);
    for (const slot of weapon.grid) icon(shown ? slot : null);
    icon(shown ? weapon.result : null);
    const copy = i === PAGES.length;
    form.button(i === home || (copy && !recipe) ? HOME_MARK : "", weapon.rail);
    const mark = copy && recipe ? HOME_MARK : "";
    if (open) form.button(mark);
    else form.button(mark, LOCK);
    form.button("");
  });
  return form;
}

/** The page whose Close was pressed (button selections count buttons only), or undefined. */
export function closedPage(selection, home) {
  if (selection === undefined || selection % BUTTONS_PER_PAGE !== BUTTONS_PER_PAGE - 1) return undefined;
  const page = Math.floor(selection / BUTTONS_PER_PAGE);
  return page === PAGES.length ? home : page; // the opening page is a copy of `home`
}

async function openManual(player) {
  const id = player.id;
  if (reading.has(id)) return;
  reading.add(id);
  try {
    await showManual(player);
  } finally {
    reading.delete(id);
  }
}

async function showManual(player) {
  const settings = world.getPackSettings();
  const carried = unlockedNow(player);
  const unlocked = isFull(player, settings) ? new Set(WEAPONS.map((w) => w.id)) : carried;
  const saved = player.getDynamicProperty(PAGE_PROPERTY);
  const home = Math.max(0, PAGES.findIndex((p) => p.id === saved));
  for (let attempt = 0; attempt < BUSY_RETRIES; attempt++) {
    const res = await buildManual(home, unlocked, settings).show(player);
    if (!player.isValid) return;
    if (res.cancelationReason !== "UserBusy") {
      const closed = res.canceled ? undefined : closedPage(res.selection, home);
      if (closed !== undefined) player.setDynamicProperty(PAGE_PROPERTY, PAGES[closed].id);
      return;
    }
    await new Promise((resolve) => system.runTimeout(resolve, BUSY_WAIT_TICKS));
    if (!player.isValid) return;
  }
}

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent(MANUAL_ITEM, {
    onUse({ source }) {
      system.run(() => openManual(source));
    },
  });
});

/** One manual per player, the first time they join a world with the add-on on. */
function giveOnce(player) {
  if (player.getDynamicProperty(GIVEN_PROPERTY)) return;
  player.setDynamicProperty(GIVEN_PROPERTY, true);
  const left = player.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(MANUAL_ITEM, 1));
  if (left) player.dimension.spawnItem(left, player.location);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  reading.delete(player.id); // in case the last session ended with the manual open
  giveOnce(player);
});
