"""Review the Weapons Manual before handing it over (docs/MANUAL.md "Review").

    python -B tools/manual_review.py pages [--loc=xx_XX] [--locked] [weapon ...]   page mocks at 2x, both pages of a weapon
    python -B tools/manual_review.py lines                                         note lines per page in every locale

Both first print ICON lines for ingredient icons that would look wrong in a slot. Images go to temp/overkill-manual/ in the workspace. The mocks read the generated layout (positions, entries), the real
art and the catalog texts. The mock font has no accented letters: each is drawn and measured as its base letter.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import make_manual as mm  # noqa: E402
import manual_spec as spec  # noqa: E402

WS = mm.MOD.parents[1]
OUT = WS / "temp/overkill-manual"
PACKS = WS / "reference/vanilla/current/resource_packs"
SAMPLES = WS / "reference/bedrock-samples"
LOCALES = ["en_US", "cs_CZ", "pl_PL", "es_ES", "es_MX", "pt_PT", "pt_BR", "de_DE", "fr_FR"]
NOTE_WIDTH = mm.NOTES_W - 2 - 4 - 2 - 4 - 4   # panel, scroll view, pane, body, label
CYAN, WHITE = (110, 232, 255, 255), (237, 247, 255, 255)
_font, _glyphs = Image.open(PACKS / "vanilla/font/default8.png").convert("RGBA"), {}


def glyph(ch):
    """Vanilla bitmap font: 8 px cells, 12 px rows starting 3 px down."""
    if ch not in _glyphs:
        c = ord(ch) if ord(ch) < 256 else ord("?")
        x0, y0 = (c % 16) * 8, (c // 16) * 12 + 3
        alpha = _font.crop((x0, y0, x0 + 8, y0 + 8)).getchannel("A")
        box = alpha.getbbox()
        _glyphs[ch] = (alpha, 4 if ch == " " else (box[2] if box else 0) + 1)
    return _glyphs[ch]


def plain(text):
    text = text.replace("ß", "ss").replace("ł", "l").replace("Ł", "L").replace("×", "x").replace("’", "'")
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()


def width(text):
    return sum(glyph(c)[1] for c in text) - 1


def draw(img, x, y, text, colour):
    for ch in text:
        mask, w = glyph(ch)
        img.paste(tuple(v // 4 for v in colour[:3]) + (255,), (x + 1, y + 1), mask)
        img.paste(colour, (x, y), mask)
        x += w


class Texts:
    """Catalog text in one locale; vanilla names from the fetched language tables."""

    def __init__(self, loc):
        self.loc = loc
        self.cat = json.loads((mm.MOD / "localization/catalog.json").read_text(encoding="utf-8"))["packs"]["overkill_weapons_rp"]["entries"]
        lang = max(SAMPLES.glob("*/resource_pack/texts/{}.lang".format(loc)))
        self.vanilla = dict(line.split("=", 1) for line in lang.read_text(encoding="utf-8-sig").splitlines() if "=" in line)

    def __call__(self, key, args=()):
        if key in self.cat:
            e = self.cat[key]
            text = e["source"] if self.loc == "en_US" else e["translations"][self.loc]["text"]
        else:
            text = self.vanilla[key].split("\t")[0]
        for a in args:
            text = text.replace("%s", a, 1)
        return plain(text)


def notes(row, recipe, T, locked):
    """[(heading?, text)] as manual.js notesText builds them (settings at their defaults)."""
    K = spec.KEY
    if not recipe:
        return [(0, T(row["about"])), (0, ""), (1, T(K + "head.clue")), (0, T(row["clue"]))]
    if locked:
        return [(1, T(K + "head.locked")), (0, T(K + "locked"))]
    manifest = json.loads((mm.MOD / "overkill_weapons_bp/manifest.json").read_text(encoding="utf-8"))
    default = {s["name"]: s["default"] for s in manifest["settings"] if "name" in s}
    stat = lambda s: T(s["key"] + (".on" if default[s["setting"]] else ".off") if "setting" in s else s["key"], s["args"])
    return [(0, stat(s)) for s in row["stats"]] + [(0, ""), (1, T(K + "head.use")), (0, T(row["use"]))]


def wrap(parts):
    out = []
    for head, text in parts:
        line = ""
        for word in text.split(" "):
            longer = (line + " " + word).strip()
            if line and width(longer) > NOTE_WIDTH:
                out.append((head, line))
                line = word
            else:
                line = longer
        out.append((head, line))
    return out


def texture(path):
    """A texture by its pack path: the mod's own, else the newest vanilla pack that has it."""
    own = mm.RP / (path + ".png")
    if own.exists():
        return Image.open(own).convert("RGBA")
    number = lambda p: [int(n) for n in re.findall(r"\d+", p.name)]
    for pack in sorted(PACKS.glob("vanilla_1.*"), key=number, reverse=True) + [PACKS / "vanilla"]:
        if (pack / (path + ".png")).exists():
            im = Image.open(pack / (path + ".png")).convert("RGBA")
            return im.crop((0, 0, im.width, im.width))
    raise FileNotFoundError(path)


def icon_problems():
    """Ingredient icons that would look wrong in a slot: a block texture that is not a full face is an unfolded model (the
    Lightning Rod), and a drawing more than half a pixel off the middle looks misplaced."""
    out = []
    for item, path in spec.VANILLA.items():
        alpha = texture(path).getchannel("A")
        x0, y0, x1, y1 = alpha.getbbox()
        if path.startswith("textures/blocks/") and alpha.getextrema()[0] < 255:
            out.append("{}: {} is not a full face, draw its front view (make_manual.lightning_rod)".format(item, path))
        elif max(abs(x0 + x1 - alpha.width), abs(y0 + y1 - alpha.height)) > 1:
            out.append("{}: {} is off the middle of the slot".format(item, path))
    return out


def page(art, row, recipe, T, locked):
    """One page as the layout draws it."""
    sx, sy, sw, _ = mm.SCREEN
    px, py = sx + mm.PIC[0], sy + mm.PIC[1]
    im = art["casing"].copy()
    put = lambda img, x, y, size=None: im.alpha_composite(img.resize((size, size), Image.NEAREST) if size else img, (x, y))
    put(art["screen"], sx, sy)
    for k, weapon in enumerate(mm.WEAPONS):
        put(art["tab"], mm.RAIL_X, mm.RAIL_Y + k * mm.TAB_STEP)
        put(texture(mm.icon("tel_overkill:" + weapon)), mm.RAIL_X + 3, mm.RAIL_Y + 3 + k * mm.TAB_STEP)
    put(art["rail_" + row["id"]], mm.RAIL_X - 1, mm.RAIL_Y)
    draw(im, sx + 6, sy + 5, T(row["name"]), WHITE)
    put(art["close"], sx + sw - 14, sy + 2)
    if recipe:
        put(art["recipe_locked" if locked else "recipe"], px, py)
        if not locked:
            for n, path in enumerate(row["grid"]):
                if path:
                    put(texture(path), px + mm.GRID_AT[0] + 2 + n % 3 * mm.SLOT, py + mm.GRID_AT[1] + 2 + n // 3 * mm.SLOT, 16)
            put(texture(row["result"]), px + mm.RESULT_AT[0] + 2, py + mm.RESULT_AT[1] + 2, 32)
    else:
        put(art["blueprint_" + row["id"]], px, py)
    lines = wrap(notes(row, recipe, T, locked))
    x, y = sx + mm.NOTES_X + 6, sy + mm.NOTES_Y + 3 + mm.NOTES_PAD[0]
    for head, text in lines[:mm.NOTE_LINES + 1]:
        draw(im, x, y, text, CYAN if head else WHITE)
        y += 10
    if len(lines) > mm.NOTE_LINES:
        put(art["notes_fade"], sx + mm.NOTES_X + 1, sy + mm.NOTES_Y + mm.NOTES_H - 9)
        bar = sx + mm.NOTES_X + mm.NOTES_W - 7
        ImageDraw.Draw(im).rectangle((bar, sy + mm.NOTES_Y + 3, bar + 2, sy + mm.NOTES_Y + 3 + 138 * mm.NOTE_LINES // len(lines)),
                                     fill=mm.LINE_MID)
    for side, name in enumerate(("blueprint", "recipe")):
        put(art["side_on" if side == recipe else "side"], mm.SIDE_X[side], mm.SIDE_Y)
        text = T(spec.KEY + "side." + name)
        draw(im, mm.SIDE_X[side] + (mm.SIDE[0] - width(text)) // 2, mm.SIDE_Y + 6, text, WHITE)
    if locked:
        put(art["lock"], mm.SIDE_X[1] + mm.SIDE[0] - 18, mm.SIDE_Y + 4)
    return im, len(lines)


def main(argv):
    if not argv or argv[0] not in ("pages", "lines"):
        print(__doc__)
        return 2
    table = {r["id"]: r for r in mm.rows()}
    for problem in icon_problems():
        print("ICON " + problem)
    if argv[0] == "lines":
        texts = [Texts(loc) for loc in LOCALES]
        print("{:28}".format("page") + " ".join("{:>4}".format(loc[:2]) for loc in LOCALES))
        for weapon, row in table.items():
            for side in (0, 1):
                counts = [len(wrap(notes(row, side, T, False))) for T in texts]
                print("{:28}".format(weapon + ("/recipe" if side else "/blueprint")) + " ".join("{:>4}".format(c) for c in counts))
        print("({} lines fit without scrolling)".format(mm.NOTE_LINES))
        return 0
    loc = next((a[6:] for a in argv if a.startswith("--loc=")), "en_US")
    locked, ids = "--locked" in argv, [a for a in argv[1:] if not a.startswith("--")] or list(table)
    art, T = mm.art(), Texts(loc)
    board = Image.new("RGBA", (2 * 2 * 320, len(ids) * 2 * 220), (70, 70, 74, 255))
    for r, weapon in enumerate(ids):
        for side in (0, 1):
            im, n = page(art, table[weapon], side, T, locked)
            board.alpha_composite(im.resize((im.width * 2, im.height * 2), Image.NEAREST), (8 + side * 640, 8 + r * 440))
    OUT.mkdir(parents=True, exist_ok=True)
    board.save(OUT / "pages.png")
    print(OUT / "pages.png")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
