"""Generate the Research Log: its art, the styled form layout and the script's page table.

    python -B tools/make_manual.py            (from the mod folder; regen checks it)

Writes
- overkill_weapons_rp/textures/tel/overkill/manual/*.png   the device (casing, screen, buttons), blueprints, recipe sheets
- overkill_weapons_rp/textures/tel/overkill/research_log.png   the item icon
- overkill_weapons_rp/ui/server_form.json                  the layout (bedrock-scripting guide-books.md, form + JSON UI)
- overkill_weapons_bp/scripts/manual_pages.js              weapons, recipes, unlock items and stats, read from the pack
Inputs: manual_spec.py, blueprint.py, the recipe and item files. Page model and rules: docs/MANUAL.md.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import blueprint  # noqa: E402
import manual_spec as spec  # noqa: E402

MOD = HERE.parent
RP = MOD / "overkill_weapons_rp"
TEX = "textures/tel/overkill/manual/"
FAMILY = "§t§n§d"   # shared by all our mods' styled forms: one identical "hide the vanilla form" binding
MARKER = "§p§d§a"   # this layout
GROUP = "okw_manual_page"
WEAPONS = [w["id"] for w in spec.WEAPONS]
PAGES = 2 * len(WEAPONS)   # page 2w = blueprint of weapon w, 2w + 1 = its recipe

# Form entries of one page, in order (shared with manual.js and the test)
HEADER, NOTES, PICTURE, SLOTS, RESULT, RAIL, LOCK, CLOSE, ENTRIES = 0, 1, 2, 3, 12, 13, 14, 15, 16

# Layout, UI units = texture pixels
CASE = (312, 212)
SCREEN = (36, 12, 264, 166)                # x, y, w, h
PIC = (3, 21, 114, 140)                    # in the screen
NOTES_X, NOTES_W, NOTES_Y, NOTES_H = 118, 144, 19, 144
TAB, RAIL_X, RAIL_Y = 22, 9, 18
TAB_STEP = min(26, (CASE[1] - 10 - RAIL_Y) // len(WEAPONS))     # up to 7 weapons at full spacing, 8 close together
assert TAB_STEP > TAB, "more than 8 weapon tabs need a scrolling rail: docs/MANUAL.md, More weapons"
SIDE = (130, 20)                           # the Blueprint and Recipe tabs under the screen
SIDE_X, SIDE_Y = (36, 170), 185
GRID_AT, SLOT = (27, 6), 20                # crafting grid in the picture
RESULT_AT, RESULT_SIZE = (39, 92), 36
NOTE_LINES, NOTES_PAD = 13, (1, 5)         # lines without scrolling; padding above and below the text
assert sum(NOTES_PAD) + NOTE_LINES * 10 < NOTES_H - 6, "a page of NOTE_LINES would scroll"

# Palette: graphite casing, blueprint blue, white-cyan lines, Overkill green light
OUT, CASE_D, CASE_M, CASE_L = (16, 18, 21, 255), (30, 33, 38, 255), (43, 47, 54, 255), (62, 67, 77, 255)
SCREW = (92, 98, 110, 255)
BASE, MINOR, MAJOR = (22, 62, 114, 255), (27, 70, 124, 255), (38, 86, 146, 255)
NOTE = (13, 37, 71, 255)
LINE, LINE_DIM, LINE_MID = (223, 241, 255, 255), (156, 199, 239, 255), (111, 168, 224, 255)
FAINT = (72, 118, 172, 255)
SLOT_FILL = (20, 60, 108, 255)
SLOT_OPEN = (70, 116, 170, 255)            # light enough for a dark item (the Iron Chain)
SIDE_ON = (46, 104, 168, 255)              # the open page's tab: lit
BTN, BTN_H = (19, 58, 102, 255), (31, 85, 144, 255)
GREEN, GREEN_D = (93, 255, 106, 255), (40, 150, 60, 255)
CLEAR = (0, 0, 0, 0)
TEXT = [0.93, 0.97, 1.0]
TEXT_DIM = [0.61, 0.78, 0.94]


# ------------------------------------------------------------------ art

def canvas(w, h, fill=CLEAR):
    img = Image.new("RGBA", (w, h), fill)
    return img, ImageDraw.Draw(img)


def sunken(d, box):
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=CASE_D)
    d.line((x0, y0, x1, y0), fill=OUT)
    d.line((x0, y0, x0, y1), fill=OUT)
    d.line((x0, y1, x1, y1), fill=CASE_L)
    d.line((x1, y0, x1, y1), fill=CASE_L)


def casing():
    w, h = CASE
    img, d = canvas(w, h)
    d.rounded_rectangle((0, 0, w - 1, h - 1), 4, fill=CASE_M, outline=OUT)
    d.line((4, 1, w - 5, 1), fill=CASE_L)
    d.line((1, 4, 1, h - 5), fill=CASE_L)
    d.line((4, h - 2, w - 5, h - 2), fill=CASE_D)
    d.line((w - 2, 4, w - 2, h - 5), fill=CASE_D)
    for x, y in ((6, 6), (w - 7, 6), (6, h - 7), (w - 7, h - 7)):
        d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=SCREW)
        d.point((x - 1, y - 1), fill=CASE_L)
        d.point((x + 1, y + 1), fill=OUT)
        d.point((x, y), fill=CASE_D)
    sunken(d, (RAIL_X - 2, RAIL_Y - 2, RAIL_X + TAB + 1, RAIL_Y + TAB_STEP * len(WEAPONS) - 3))
    sx, sy, sw, sh = SCREEN
    sunken(d, (sx - 1, sy - 1, sx + sw, sy + sh))
    sunken(d, (SIDE_X[0] - 2, SIDE_Y - 2, SIDE_X[1] + SIDE[0] + 1, SIDE_Y + SIDE[1] + 1))
    led = sx + sw // 2
    d.rectangle((led - 3, 4, led + 3, 7), fill=GREEN_D, outline=OUT)
    d.line((led - 1, 5, led + 1, 5), fill=GREEN)
    return img


def grid(img):
    d = ImageDraw.Draw(img)
    for step, colour in ((4, MINOR), (16, MAJOR)):
        for x in range(0, img.width, step):
            d.line((x, 0, x, img.height), fill=colour)
        for y in range(0, img.height, step):
            d.line((0, y, img.width, y), fill=colour)


def corners(d, box, n=3):
    x0, y0, x1, y1 = box
    for x, y, dx, dy in ((x0, y0, 1, 1), (x1, y0, -1, 1), (x0, y1, 1, -1), (x1, y1, -1, -1)):
        d.line((x, y, x + n * dx, y), fill=LINE)
        d.line((x, y, x, y + n * dy), fill=LINE)


def screen():
    _, _, w, h = SCREEN
    img, d = canvas(w, h, BASE)
    grid(img)
    d.rectangle((0, 0, w - 1, 16), fill=NOTE)
    d.line((0, 16, w - 1, 16), fill=LINE_MID)
    d.rectangle((0, 0, w - 1, h - 1), outline=LINE_MID)
    corners(d, (0, 0, w - 1, h - 1))
    box = (NOTES_X, NOTES_Y, NOTES_X + NOTES_W - 1, NOTES_Y + NOTES_H - 1)
    d.rectangle(box, fill=NOTE, outline=LINE_MID)
    corners(d, box)
    return img


def button(w, h, fill, line):
    img, d = canvas(w, h, fill)
    d.rectangle((0, 0, w - 1, h - 1), outline=OUT)
    d.rectangle((1, 1, w - 2, h - 2), outline=line)
    return img


def rail(k):
    """The marked weapon tab: a bright frame that opens into the screen."""
    img, d = canvas(TAB + 4, TAB_STEP * len(WEAPONS))
    y = k * TAB_STEP
    d.rectangle((1, y, TAB, y + TAB - 1), outline=LINE)
    d.line((TAB + 1, y + 7, TAB + 1, y + TAB - 8), fill=LINE)      # a pointer toward the screen
    d.line((TAB + 2, y + 9, TAB + 2, y + TAB - 10), fill=LINE)
    return img


PADLOCK = ["...xxxxx...", "..x.....x..", "..x.....x..", "..x.....x..", "xxxxxxxxxxx", "x.........x", "x....x....x",
           "x....x....x", "x.........x", "xxxxxxxxxxx"]


def padlock(scale=1, line=LINE, fill=SLOT_FILL):
    img, d = canvas(len(PADLOCK[0]), len(PADLOCK))
    d.rectangle((0, 4, 10, 9), fill=fill)
    for y, row in enumerate(PADLOCK):
        for x, ch in enumerate(row):
            if ch == "x":
                d.point((x, y), fill=line)
    return img.resize((img.width * scale, img.height * scale), Image.NEAREST)


def lock_mark():
    img, _ = canvas(12, 12)
    img.alpha_composite(padlock(), (0, 1))
    return img


def recipe_sheet(locked):
    """The crafting grid above its result. Locked: faint frames and a padlock; the icons are separate entries."""
    img, d = canvas(*PIC[2:])
    line, fill = (FAINT, SLOT_FILL) if locked else (LINE_DIM, SLOT_OPEN)
    gx, gy = GRID_AT
    for r in range(3):
        for c in range(3):
            x, y = gx + c * SLOT, gy + r * SLOT
            d.rectangle((x, y, x + SLOT - 1, y + SLOT - 1), fill=fill, outline=line)
    cx = gx + 3 * SLOT // 2
    d.polygon([(cx - 3, 70), (cx + 2, 70), (cx + 2, 78), (cx + 8, 78), (cx, 86), (cx - 1, 86), (cx - 9, 78), (cx - 3, 78)],
              fill=fill, outline=line)
    x, y = RESULT_AT
    d.rectangle((x, y, x + RESULT_SIZE - 1, y + RESULT_SIZE - 1), fill=fill, outline=line)
    if locked:
        lock = padlock(3)
        img.alpha_composite(lock, (cx - lock.width // 2 - 1, gy + 3 * SLOT // 2 - lock.height // 2))
    else:
        corners(d, (x, y, x + RESULT_SIZE - 1, y + RESULT_SIZE - 1), 4)
    return img


def blueprint_sheet(weapon):
    """A blueprint centred in the picture area, 1:1."""
    drawing = blueprint.DRAWINGS[weapon]()
    w, h = PIC[2:]
    assert drawing.width <= w - 4 and drawing.height <= h - 4, "{}: {}".format(weapon, drawing.size)
    img, _ = canvas(w, h)
    img.alpha_composite(drawing, ((w - drawing.width) // 2, (h - drawing.height) // 2))
    return img


def station_icon(size):
    """The Charging Station for the tab (16) and the result slot (32): its display face with the gun on it, as placed.
    Both are drawn at their own size, so no pixel is smeared."""
    mr, k = blueprint.mr, size // 16
    face = mr.station_texture().crop((16, 0, 32, 16)).resize((size, size), Image.NEAREST)
    d = ImageDraw.Draw(face)
    d.rectangle((0, 0, size - 1, size - 1), outline=mr._ramp("steel", 5), width=k)
    gun = mr.build_icon() if size == 16 else mr.held_frame(0).image()
    face.alpha_composite(gun)
    d.rectangle((2 * k, 2 * k, 3 * k + k - 1, 3 * k + k - 1), fill=mr._ramp("green", 3))
    for s in range(3 if size == 16 else 5):
        x = size - 3 * k - 2 * s if size == 16 else size - 6 - 3 * s
        d.rectangle((x, size - 4 * k, x + k - 1, size - 3 * k), fill=mr._ramp("green", 3))
    return face


def lightning_rod():
    """The Lightning Rod from the front, centred: the block's 4x4 head on its 2 px shaft."""
    img, _ = canvas(16, 16)
    for y, row in enumerate(["4443", "4323", "4213", "3332"] + ["32", "32", "43", "43", "32", "43", "42", "32", "31", "32", "21", "21"]):
        for x, step in enumerate(row):
            img.putpixel((8 - len(row) // 2 + x, y), blueprint.mr._ramp("copper", int(step)))
    return img


def item_icon():
    """16x16: graphite body, blueprint screen with a drawing on it, green light."""
    img, d = canvas(16, 16)
    d.rectangle((3, 1, 12, 14), fill=CASE_M, outline=OUT)
    d.line((4, 2, 11, 2), fill=CASE_L)
    d.line((4, 2, 4, 13), fill=CASE_L)
    d.rectangle((5, 3, 10, 9), fill=BASE)
    for x in (7, 9):
        d.line((x, 3, x, 9), fill=MAJOR)
    for y in (5, 7):
        d.line((5, y, 10, y), fill=MAJOR)
    d.line((6, 8, 9, 4), fill=LINE)
    d.point((6, 11), fill=GREEN)
    d.rectangle((8, 11, 10, 12), fill=CASE_D)
    d.point((9, 11), fill=SCREW)
    return img


def art():
    """{name: image} of the manual's texture folder."""
    out = {"casing": casing(), "screen": screen(), "recipe": recipe_sheet(False), "recipe_locked": recipe_sheet(True),
           "lock": lock_mark(), "lightning_rod": lightning_rod(), "station_16": station_icon(16), "station_32": station_icon(32),
           "tab": button(TAB, TAB, BTN, LINE_MID), "tab_hover": button(TAB, TAB, BTN_H, LINE),
           "side": button(*SIDE, BTN, LINE_MID), "side_hover": button(*SIDE, BTN_H, LINE),
           "side_on": button(*SIDE, SIDE_ON, LINE)}
    for name, colour, fill in (("close", LINE_DIM, NOTE), ("close_hover", LINE, BTN_H)):
        out[name], d = canvas(12, 12, fill)
        d.rectangle((0, 0, 11, 11), outline=colour)
        d.line((3, 3, 8, 8), fill=colour)
        d.line((3, 8, 8, 3), fill=colour)
    out["scroll_rail"], d = canvas(3, 8)
    d.line((1, 0, 1, 7), fill=FAINT)
    out["scroll_handle"], d = canvas(3, 8, LINE_MID)
    d.line((0, 0, 2, 0), fill=LINE)
    d.line((0, 7, 2, 7), fill=LINE)
    out["notes_fade"], d = canvas(NOTES_W - 10, 7)   # a hint that more text follows below
    for y in range(7):
        d.line((0, y, NOTES_W, y), fill=NOTE[:3] + (round(255 * (y + 1) / 7),))
    for k, weapon in enumerate(WEAPONS):
        out["rail_{}".format(weapon)] = rail(k)
        out["blueprint_{}".format(weapon)] = blueprint_sheet(weapon)
    return out


NINESLICE = {"scroll_rail": 1, "scroll_handle": 1}   # they stretch over the notes' height


def icon(item, size=16):
    """Texture path of an item in a slot (16) or as the result (32)."""
    if item in spec.VANILLA:
        return spec.VANILLA[item]
    if item == "tel_overkill:charging_station":
        return TEX + "station_{}".format(size)
    return "textures/tel/overkill/" + item.split(":")[1]


# ------------------------------------------------------------------ the form layout (JSON UI)

COLL = {"binding_type": "collection", "binding_collection_name": "form_buttons"}
TEXT_BINDING = {"binding_name": "#form_button_text", **COLL}
IMAGE_BINDINGS = [
    {"binding_name": "#form_button_texture", "binding_name_override": "#texture", **COLL},
    {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system", **COLL},
    {"binding_type": "view", "source_property_name": "(not ((#texture = '') or (#texture = 'loading')))",
     "target_property_name": "#visible"}]
AT = {"anchor_from": "top_left", "anchor_to": "top_left"}


def holder(name, box, children, layer=4, orientation="vertical"):
    """A stack panel naming the collection: its direct children may carry collection_index (vanilla pattern)."""
    x, y, w, h = box
    return {name: {"type": "stack_panel", "orientation": orientation, "size": [w, h], **AT, "offset": [x, y], "layer": layer,
                   "collection_name": "form_buttons", "controls": children}}


def image_entry(name, box, index, layer=4):
    _, _, w, h = box
    return holder(name, box, [{"image": {"type": "image", "collection_index": index, "size": [w, h],
                                         "bindings": IMAGE_BINDINGS}}], layer)


def close_button(index):
    """The only button that acts: it reports the page on screen, so the manual opens there next time. Esc is mapped
    onto it [in game]."""
    face = lambda tex: {"type": "image", "texture": TEX + tex}
    press = lambda source, kind: {"from_button_id": "button.menu_" + source, "to_button_id": "button.form_button_click",
                                  "mapping_type": kind}
    return {"close@common.button": {
        "collection_index": index, "size": [12, 12], "layer": 5, "$pressed_button_name": "button.form_button_click",
        "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
        "button_mappings": [press("select", "pressed"), press("ok", "focused"), press("cancel", "global")],
        "controls": [{"default": face("close")}, {"hover": face("close_hover")}, {"pressed": face("close_hover")}]}}


def visuals(normal, hover):
    return {"$" + state + "_control": "server_form." + (hover if state.endswith("hover") and "locked" not in state else normal)
            for state in ("unchecked", "checked", "unchecked_hover", "checked_hover", "unchecked_locked", "checked_locked",
                          "unchecked_locked_hover", "checked_locked_hover")}


def toggle(name, index, look, size, offset, extra=None):
    """UI-only radio toggle of the page group: selecting it shows page `index`. The hidden home toggle has its own index
    (PAGES) and is on when the form opens."""
    return {"type": "panel", "size": size, **AT, "offset": offset, "layer": 5, "controls": [{name + "@common.toggle": {
        "size": ["100%", "100%"], "$toggle_name": GROUP, "$radio_toggle_group": True, "$toggle_group_forced_index": index,
        "$toggle_group_default_selected": PAGES, "$toggle_default_state": index == PAGES, **look, **(extra or {})}}]}


def sides(page, prefix=""):
    """The two tabs under the screen: the one of this page as a plain picture, the other as a toggle to its page."""
    out = []
    for side, text in enumerate(("blueprint", "recipe")):
        label = {"$side_text": spec.KEY + "side." + text}
        if side == page % 2:
            out.append({"here@server_form.okw_manual_side_on": {"size": list(SIDE), **AT, "offset": [SIDE_X[side], SIDE_Y],
                                                                "layer": 5, **label}})
        else:
            out.append({"other": toggle("okw_manual_{}side_{}".format(prefix, page), page ^ 1,
                                        visuals("okw_manual_side", "okw_manual_side_hover"), list(SIDE),
                                        [SIDE_X[side], SIDE_Y], {**label, "$default_focus_precedence": 1})})
    return out


def rail_tabs(side, here, prefix):
    """The weapon tabs, each leading to the same side (0 blueprint, 1 recipe) of its weapon. Weapon `here` is on screen:
    its tab is a plain picture (None: the opening page, where the script alone knows the weapon)."""
    out = []
    for k, weapon in enumerate(WEAPONS):
        at, look = [RAIL_X, RAIL_Y + k * TAB_STEP], {"$tab_icon": icon("tel_overkill:" + weapon)}
        if k == here:
            out.append({"tab_here@server_form.okw_manual_tab": {"size": [TAB, TAB], **AT, "offset": at, "layer": 5, **look}})
        else:
            out.append({"tab_{}".format(k): toggle("okw_manual_{}_{}".format(prefix, k), 2 * k + side,
                                                   visuals("okw_manual_tab", "okw_manual_tab_hover"), [TAB, TAB], at, look)})
    return out


def sources(page):
    """The toggles that lead to a page: the side tab of the weapon's other page, the weapon's tab on every other weapon's
    page of this side, and the copies of both on the opening page. The game tracks the selection per toggle, not per
    index, so a page names them all."""
    weapon, side = divmod(page, 2)
    return (["okw_manual_{}side_{}".format(prefix, page ^ 1) for prefix in ("", "open_")]
            + ["okw_manual_tab_{}_{}".format(p, weapon) for p in range(side, PAGES, 2) if p != page]
            + ["okw_manual_open_tab_{}_{}".format(side, weapon)])


def any_selected(names):
    binds = [{"binding_type": "view", "source_control_name": name, "source_property_name": "#toggle_state",
              "target_property_name": "#okw_s{}".format(j)} for j, name in enumerate(names)]
    expr = " or ".join("#okw_s{}".format(j) for j in range(len(names)))
    return binds + [{"binding_type": "view", "source_property_name": "({})".format(expr), "target_property_name": "#visible"}]


def marked(name, index, controls):
    """A group of tabs on the opening page, shown when the script put the invisible mark into entry `index`. It must be a
    direct child of the collection stack (docs/MANUAL.md)."""
    return {name: {"type": "panel", "size": [CASE[0], 0], "collection_index": index,
                   "bindings": [{"binding_name": "#form_button_text", "binding_name_override": "#okw_mark", **COLL},
                                {"binding_type": "view", "source_property_name": "(not (#okw_mark = ''))",
                                 "target_property_name": "#visible"}], "controls": controls}}


def page_panel(name, base, names, tabs):
    """One page drawn from the ENTRIES form entries starting at `base`; every page has the same layout."""
    sx, sy, sw, _ = SCREEN
    px, py = sx + PIC[0], sy + PIC[1]
    slot = lambda n: {"slot_{}".format(n): {"type": "panel", "size": [SLOT, SLOT], "collection_index": base + SLOTS + n,
                                            "controls": [{"icon@server_form.okw_manual_icon": {"size": [16, 16]}}]}}
    rows = [holder("row_{}".format(r), (px + GRID_AT[0], py + GRID_AT[1] + r * SLOT, 3 * SLOT, SLOT),
                   [slot(3 * r + c) for c in range(3)], layer=6, orientation="horizontal") for r in range(3)]
    inner = NOTES_W - 2
    return {name: {"type": "panel", "size": ["100%", "100%"], "bindings": any_selected(names), "controls": [
        holder("header", (sx + 6, sy + 5, sw - 30, 10), [{"label": {
            "type": "label", "collection_index": base + HEADER, "size": ["100%", 10], "color": TEXT, "shadow": True,
            "text": "#form_button_text", "bindings": [TEXT_BINDING]}}]),
        holder("notes", (sx + NOTES_X + 1, sy + NOTES_Y + 1, inner, NOTES_H - 2), [{
            "text@server_form.okw_manual_notes": {"collection_index": base + NOTES, "size": [inner, NOTES_H - 2],
                                                  "$body_index": base + NOTES}}]),
        image_entry("picture", (px, py, PIC[2], PIC[3]), base + PICTURE),
        *rows,
        image_entry("result", (px + RESULT_AT[0] + 2, py + RESULT_AT[1] + 2, 32, 32), base + RESULT, layer=6),
        image_entry("rail", (RAIL_X - 1, RAIL_Y, TAB + 4, TAB_STEP * len(WEAPONS)), base + RAIL, layer=9),
        image_entry("lock", (SIDE_X[1] + SIDE[0] - 18, SIDE_Y + 4, 12, 12), base + LOCK, layer=9),
        holder("close_holder", (sx + sw - 14, sy + 2, 12, 12), [close_button(base + CLOSE)]),
        *tabs]}}


def opening_page():
    """Shown when the form opens: the script appends a copy of the page the reader left. Its tabs depend on which page
    that is, so they are all here and the script marks the right ones: the side tabs by the rail entry of the original
    page, the weapon tabs by the copy's own rail entry (a blueprint) or lock entry (a recipe)."""
    base = PAGES * ENTRIES
    tabs = [marked("sides_{}".format(p), p * ENTRIES + RAIL, sides(p, "open_")) for p in range(PAGES)]
    tabs += [marked("rail_{}".format(side), base + entry, rail_tabs(side, None, "open_tab_{}".format(side)))
             for side, entry in enumerate((RAIL, LOCK))]
    # Layers add up through parents: a holder above 0 would lift the tabs over the padlock and the frame of the open tab.
    return page_panel("opening", base, ["okw_manual_home"], [holder("open_tabs", (0, 0, *CASE), tabs, layer=0)])


def build_ui():
    img = lambda tex, **extra: {"type": "image", "texture": TEX + tex, **extra}
    label = lambda: [{"label": {"type": "label", "text": "$side_text", "color": TEXT, "shadow": True, "layer": 1}}]
    nothing = {"type": "panel", "size": [0, 0]}
    return {
        "namespace": "server_form",
        "long_form": {"modifications": [{"array_name": "bindings", "operation": "insert_back", "value": [
            {"binding_name": "#title_text"},
            {"binding_type": "view", "source_property_name": "((#title_text - '{}') = #title_text)".format(FAMILY),
             "target_property_name": "#visible"}]}]},
        "main_screen_content": {"modifications": [{"array_name": "controls", "operation": "insert_back", "value": [
            {"okw_manual_factory": {"type": "panel", "factory": {
                "name": "server_form_factory", "control_ids": {"long_form": "@server_form.okw_manual_form"}}}}]}]},
        "okw_manual_form": {
            "type": "panel", "size": list(CASE), "layer": 4,
            "bindings": [{"binding_name": "#title_text"},
                         {"binding_type": "view",
                          "source_property_name": "(not ((#title_text - '{}') = #title_text))".format(MARKER),
                          "target_property_name": "#visible"}],
            "controls": [
                {"casing": img("casing", size=list(CASE), layer=1)},
                {"screen": img("screen", size=list(SCREEN[2:]), **AT, offset=list(SCREEN[:2]), layer=2)},
                {"home": toggle("okw_manual_home", PAGES, visuals("okw_manual_empty", "okw_manual_empty"), [1, 1], [0, 0])},
                {"pages": {"type": "panel", "size": ["100%", "100%"], "layer": 3, "controls": [
                    *[page_panel("page_{}".format(p), p * ENTRIES, sources(p),
                                 sides(p) + rail_tabs(p % 2, p // 2, "tab_{}".format(p))) for p in range(PAGES)],
                    opening_page()]}}]},
        "okw_manual_empty": nothing,
        "okw_manual_icon": {"type": "image", "layer": 1, "bindings": IMAGE_BINDINGS},
        **{"okw_manual_" + name: img(name, controls=label()) for name in ("side", "side_hover", "side_on")},
        **{"okw_manual_" + name: img(name, controls=[{"icon": {"type": "image", "texture": "$tab_icon", "size": [16, 16],
                                                               "layer": 1}}]) for name in ("tab", "tab_hover")},
        "okw_manual_notes": {"type": "panel", "controls": [
            {"scroll@server_form.okw_manual_scroll": {"size": ["100% - 4px", "100% - 4px"]}},
            {"fade": img("notes_fade", size=[NOTES_W - 10, 7], layer=20, anchor_from="bottom_left", anchor_to="bottom_left",
                         offset=[0, -1])}]},
        "okw_manual_scroll_rail": img("scroll_rail", size=[3, "100%"], layer=3),
        "okw_manual_scroll_handle": img("scroll_handle", size=[3, "100%"], layer=4),
        "okw_manual_scroll@common.scrolling_panel": {
            "$show_background": False, "$scrolling_content": "server_form.okw_manual_body",
            "$scroll_size": [3, "100%"], "$scrolling_pane_size": ["100% - 2px", "100%"], "$scrolling_pane_offset": [0, 0],
            "$scroll_bar_right_padding_size": [0, 0], "$scroll_track_image_control": "server_form.okw_manual_scroll_rail",
            "$scroll_box_mouse_image_control": "server_form.okw_manual_scroll_handle",
            "$scroll_box_touch_image_control": "server_form.okw_manual_scroll_handle",
            "$allow_scroll_even_when_content_fits": False},
        "okw_manual_body": {
            "type": "stack_panel", "orientation": "vertical", "size": ["100% - 4px", "100%c"], **AT,
            "collection_name": "form_buttons", "controls": [
                {"top_padding": {"type": "panel", "size": ["100%", NOTES_PAD[0]]}},
                {"body_label": {"type": "label", "collection_index": "$body_index", "size": ["100% - 4px", "default"],
                                "offset": [3, 0], "color": TEXT, "shadow": True, "text": "#form_button_text",
                                "bindings": [TEXT_BINDING]}},
                {"bottom_padding": {"type": "panel", "size": ["100%", NOTES_PAD[1]]}}]},   # clears the fade
    }


# ------------------------------------------------------------------ the script's page table

def rows():
    values, out = spec.read_values(), []
    for w in spec.WEAPONS:
        weapon, item, recipe = w["id"], "tel_overkill:" + w["id"], spec.recipe(w["id"])
        stats = []
        for key, args in w["stats"]:
            if isinstance(args, str):
                setting = args.split(":", 1)[1]
                manifest = json.loads((MOD / "overkill_weapons_bp/manifest.json").read_text(encoding="utf-8"))
                assert any(s.get("name") == setting for s in manifest["settings"]), setting
                stats.append({"key": spec.KEY + "stat." + key, "args": [], "setting": setting})
            else:
                stats.append({"key": spec.KEY + "stat." + key, "args": [str(values[a]) for a in args]})
        out.append({
            "id": weapon, "item": item, "name": spec.item_key(item), "unlock": recipe["unlock"],
            "about": spec.KEY + weapon + ".about", "use": spec.KEY + weapon + ".use", "clue": spec.KEY + weapon + ".clue",
            "blueprint": TEX + "blueprint_" + weapon, "rail": TEX + "rail_" + weapon,
            "grid": [icon(i) if i else None for i in recipe["grid"]], "result": icon(item, 32),
            "stats": stats})
    return out


def pages_js():
    consts = {"ENTRIES": ENTRIES, "RECIPE": TEX + "recipe", "RECIPE_LOCKED": TEX + "recipe_locked", "LOCK": TEX + "lock"}
    return ("// Generated by tools/make_manual.py from tools/manual_spec.py and the pack files: do not edit.\n"
            "// The Research Log in tab order: recipes, unlock items and numbers as the pack has them (docs/MANUAL.md).\n"
            "export const WEAPONS = {};\n".format(json.dumps(rows(), indent=2, ensure_ascii=False))
            + "".join("export const {} = {};\n".format(k, json.dumps(v)) for k, v in consts.items()))


# ------------------------------------------------------------------ main

def write_text(text, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def main():
    (RP / TEX).mkdir(parents=True, exist_ok=True)
    for name, img in art().items():
        img.save(RP / TEX / (name + ".png"), optimize=True)
        if name in NINESLICE:
            write_text(json.dumps({"nineslice_size": NINESLICE[name], "base_size": list(img.size)}) + "\n",
                       RP / TEX / (name + ".json"))
    item_icon().save(RP / "textures/tel/overkill/research_log.png", optimize=True)
    write_text(json.dumps(build_ui(), separators=(",", ":"), ensure_ascii=False) + "\n", RP / "ui/server_form.json")
    write_text(pages_js(), MOD / "overkill_weapons_bp/scripts/manual_pages.js")
    print("manual: {} weapons, {} pages".format(len(WEAPONS), PAGES))


if __name__ == "__main__":
    main()
