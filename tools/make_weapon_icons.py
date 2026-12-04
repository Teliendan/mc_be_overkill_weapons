"""Generate the 16x16 item icons of the Fuel Can, Flamethrower and Chainsaw. Run from any directory.

    python -B tools/make_weapon_icons.py                       write the default candidates (DEFAULTS) into the RP
    python -B tools/make_weapon_icons.py --use chainsaw=b      write another candidate for one item (repeatable)
    python -B tools/make_weapon_icons.py --sheet [DIR]         every candidate + contact sheet (default temp/overkill_weapons/icons)
    python -B tools/make_weapon_icons.py --chain-sheet [DIR]   chainsaw run frames + contact sheet + GIF (default temp/overkill_weapons/chain_anim)

Style (bedrock-art skill): vanilla's own iron and copper ramps shared by all three icons, light from the top-left, no
black outline: the rim is derived (every empty texel beside a part takes that part's lit-side or shadow-side rim
colour, lighter on the top-left as vanilla iron and copper ingots). The fuel can is a front view drawn by rule; the
weapons lie in the vanilla tool diagonal (grip bottom-left, business end top-right) and are authored as side-view grids
(see "weapons: side-view grids"). To ship another candidate for good, change DEFAULTS. After any change rebuild the PBR
maps (docs/GRAPHICS_TASKS.md).
"""
import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
WORKSPACE = ROOT.parents[1]
TEXTURES = ROOT / 'overkill_weapons_rp/textures'
SHEET_DIR = WORKSPACE / 'temp/overkill_weapons/icons'

# Ramps run dark -> light. IRON and COPPER are vanilla's own (items/iron_ingot + bucket_empty, items/copper_ingot without
# its near-duplicate #9c4e31), WOOD is the iron axe's handle, GLOW is blaze powder's.
RAMPS = {
    'iron': ['#353535', '#5e5e5e', '#727272', '#828282', '#a8a8a8', '#d8d8d8', '#ffffff'],
    'copper': ['#6d3421', '#8a4129', '#9c4529', '#c15a36', '#e77c56', '#fc9982', '#fbc3b6'],
    'wood': ['#281e0b', '#493615', '#684e1e', '#896727'],
    'glow': ['#953300', '#cd5600', '#ffa300', '#ffe000', '#ffffb5'],
    'paint': ['#521a1a', '#8c2620', '#b83a26', '#d9572e', '#ef7d3e', '#f9a865'],
}
RAMPS['chain'] = RAMPS['iron']
# Derived outline per material: (rim on the lit top-left side, rim on the shadow side) as ramp steps. None = no rim.
RIM = {'iron': (1, 0), 'copper': (2, 0), 'wood': (1, 0), 'paint': (1, 0), 'glow': None, 'chain': None}


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


class Icon:
    def __init__(self):
        self.px = {}  # (x, y) -> (material, step)

    def put(self, x, y, mat, step):
        if 0 <= x < 16 and 0 <= y < 16:
            steps = len(RAMPS[mat])
            self.px[x, y] = (mat, max(0, min(steps - 1, step)))

    def clear(self, *pts):
        for p in pts:
            self.px.pop(p, None)

    def rect(self, x0, y0, x1, y1, mat, shade):
        """Axis-aligned box; shade(x, y, u, v) -> step with u, v = 0..1 across the box."""
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                u = (x - x0) / max(1, x1 - x0)
                v = (y - y0) / max(1, y1 - y0)
                self.put(x, y, mat, shade(x, y, u, v))

    def outline(self, keep_empty=()):
        """Every empty texel 4-beside a rimmed part takes a rim colour: the shadow rim when a part lies to its left or
        above (it is on the part's bottom-right), else the lit rim. The material is taken from those neighbours."""
        add = {}
        for y in range(16):
            for x in range(16):
                if (x, y) in self.px or (x, y) in keep_empty:
                    continue
                shadow_of = [self.px[p] for p in ((x - 1, y), (x, y - 1)) if p in self.px and RIM[self.px[p][0]]]
                lit_of = [self.px[p] for p in ((x + 1, y), (x, y + 1)) if p in self.px and RIM[self.px[p][0]]]
                if shadow_of:
                    mat = shadow_of[0][0]
                    add[x, y] = (mat, RIM[mat][1])
                elif lit_of:
                    mat = lit_of[0][0]
                    add[x, y] = (mat, RIM[mat][0])
        self.px.update(add)

    def image(self):
        img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
        for (x, y), (mat, step) in self.px.items():
            img.putpixel((x, y), rgb(RAMPS[mat][step]) + (255,))
        return img


# ---------------------------------------------------------------------------------------------------------- fuel can

def jerry(cross=True, flame=False, label=False):
    """Copper jerry can, front view (10 x 10 body), lit top-left: a handle loop on the right half of the top, an iron
    screw cap on a short neck at the chamfered top-left corner; on the face the stamped X of a jerry can (cross), a
    blaze-orange flame (flame), or the flame on a recessed plate (label)."""
    ic = Icon()
    x0, y0, x1, y1 = 3, 4, 12, 13

    def shade(x, y, u, v):
        if y == y0:
            return 5 if x < x1 else 4
        if x == x0:
            return 4 if v < 0.6 else 3
        if x == x1 or y == y1:
            return 2
        return 4 if v < 0.3 else 3
    ic.rect(x0, y0, x1, y1, 'copper', shade)
    ic.clear((x0, y0), (x0 + 1, y0), (x0, y0 + 1))
    cx = (x0 + x1) // 2
    if cross:
        n = x1 - x0 - 3
        ridge = {(x0 + 2 + i, y0 + 2 + i) for i in range(n)} | {(x1 - 2 - i, y0 + 2 + i) for i in range(n)}
        for x, y in ridge:
            ic.put(x, y, 'copper', ic.px[x, y][1] + 1)
        for x, y in ridge:
            if (x, y + 1) not in ridge and (x, y + 1) in ic.px and y + 1 < y1:
                ic.put(x, y + 1, 'copper', ic.px[x, y + 1][1] - 1)
    if flame:
        flame = ['..4.',
                 '.43.',
                 '.432',
                 '3432',
                 '2321',
                 '.11.']
        for dy, row in enumerate(flame):
            for dx, ch in enumerate(row):
                if ch != '.':
                    ic.put(cx - 1 + dx, y0 + 2 + dy, 'glow', int(ch))
    if label:  # recessed plate behind the flame: shadowed top and left inner edge, lit bottom and right lip
        lx0, ly0, lx1, ly1 = cx - 2, y0 + 1, cx + 3, y0 + 8
        for y in range(ly0, ly1 + 1):
            for x in range(lx0, lx1 + 1):
                if ic.px[x, y][0] == 'copper':
                    edge_dark = x == lx0 or y == ly0
                    edge_lit = x == lx1 or y == ly1
                    ic.put(x, y, 'copper', 1 if edge_dark else 4 if edge_lit else 2)
    # handle loop over the right half of the top, its hole one texel high
    hx0, hx1 = x0 + 3, x1 - 1
    for x in range(hx0, hx1 + 1):
        ic.put(x, y0 - 2, 'copper', 5 if x < cx + 1 else 4)
    ic.put(hx0, y0 - 1, 'copper', 4)
    ic.put(hx1, y0 - 1, 'copper', 2)
    hole = {(x, y0 - 1) for x in range(hx0 + 1, hx1)}
    # neck on the chamfer and a 2 x 2 iron screw cap pointing up-left
    ic.put(x0 + 1, y0, 'copper', 4)
    for x, y, st in ((x0, y0 - 2, 6), (x0 + 1, y0 - 2, 5), (x0, y0 - 1, 4), (x0 + 1, y0 - 1, 2)):
        ic.put(x, y, 'iron', st)
    ic.outline(keep_empty=hole)
    return ic


def fuel_can_a():
    return jerry()


def fuel_can_b():
    return jerry(flame=True)


def fuel_can_c():
    return jerry(cross=False, flame=True, label=True)


# ------------------------------------------------------------------------------------------- weapons: side-view grids
# A weapon is authored as its side view, pointing right with its top up, on a grid whose row r is the diagonal line
# b = SIDE_B0 + r and whose column i is u = i - 8 along it (texel x = u + ceil(b/2), y = floor(b/2) - u). One column is
# 1.4 texels long, one row 0.7 texels thick, so a part looks right drawn about twice as tall as wide. Keys:
# iron a-g, copper 0-6, wood w-z, glow F G H J K, paint p-u (ramp steps from dark), chain k l m n (iron 0/2/3/4 without
# a rim), '~' a hole the derived rim must not fill, '.' empty. The canvas is a diamond in this grid: rows far from b 15
# hold only the middle columns (the assertion in side_view names a texel that falls off); keep the rim off the edge.
SIDE_B0 = 8
SIDE_KEY = {**{ch: ('iron', i) for i, ch in enumerate('abcdefg')}, **{ch: ('copper', i) for i, ch in enumerate('0123456')},
            **{ch: ('wood', i) for i, ch in enumerate('wxyz')}, **{ch: ('glow', i) for i, ch in enumerate('FGHJK')},
            **{ch: ('paint', i) for i, ch in enumerate('pqrstu')},
            'k': ('chain', 0), 'l': ('chain', 2), 'm': ('chain', 3), 'n': ('chain', 4)}


def side_view(rows, after=(), swap=None):
    """Paint a side-view grid, derive the rim with the holes ('~') kept open, then paint the `after` side-view grids
    (the glow) over the rim. swap = {char: char} recolours a part (a housing in another material) without a second grid."""
    ic = Icon()
    holes = set()
    swap = swap or {}

    def put(x, y, ch, hole_set):
        assert 0 <= x < 16 and 0 <= y < 16, f'texel off the canvas: {(x, y)}'
        if ch == '~':
            hole_set.add((x, y))
        else:
            ic.put(x, y, *SIDE_KEY[swap.get(ch, ch)])

    def paint(grid, hole_set):
        for r, row in enumerate(grid):
            b = SIDE_B0 + r
            for i, ch in enumerate(row):
                if ch != '.':
                    u = i - 8
                    put(u + (b + 1) // 2, b // 2 - u, ch, hole_set)
    paint(rows, holes)
    ic.outline(keep_empty=holes)
    for grid in after:
        paint(grid, set())
    return ic


# ------------------------------------------------------------------------------------------------------ flamethrower
#                    u = -8      0      7
FLAME_A = [         # 0123456789012345
    '................',  # b 8
    '................',  # b 9
    '................',  # b10
    '................',  # b11
    '................',  # b12
    '............d...',  # b13  nozzle flare
    '...deeee....ee..',  # b14  receiver top
    '...cddddfffffg..',  # b15  receiver, barrel, nozzle ring
    '...bccccddddde..',  # b16
    '.....zy..c..c...',  # b17  pistol grip under the receiver, tank valve, nozzle flare
    '.....zx.45......',  # b18  copper tank under the barrel
    '.....z.3564.....',  # b19
    '.....y.3454.....',  # b20
    '.....x.2343.....',  # b21
    '........23......',  # b22
]
# B: the tank further forward under the nozzle on a valve, a shorter grip under the receiver's rear.
FLAME_B = [         # 0123456789012345
    '................',  # b 8
    '................',  # b 9
    '................',  # b10
    '................',  # b11
    '................',  # b12
    '............d...',  # b13
    '....deee....ee..',  # b14
    '....cdddfffffg..',  # b15
    '....bcccddddde..',  # b16
    '....zbbb.c..c...',  # b17
    '....yz...45.....',  # b18
    '....xy.3564.....',  # b19
    '.....x.3454.....',  # b20
    '.......2343.....',  # b21
    '.......1232.....',  # b22
    '........12......',  # b23
]
FLAME_GLOW = ['................'] * 6 + [
    '..............H.',  # b14  igniter flame just past the muzzle
    '..............K.',  # b15
    '..............J.',  # b16
]


def flamethrower_a():
    """Gun profile: iron receiver, barrel and flared nozzle with the igniter flame at the muzzle, a wooden pistol grip
    and a round copper tank on a valve under the barrel."""
    return side_view(FLAME_A, after=[FLAME_GLOW])


def flamethrower_b():
    """Tank further forward under the nozzle on a valve, short grip under the receiver's rear."""
    return side_view(FLAME_B, after=[FLAME_GLOW])


# ---------------------------------------------------------------------------------------------------------- chainsaw
CHAIN_A = [         # 0123456789012345
    '................',  # b 8
    '.....eeee.......',  # b 9   front handle arching over the housing
    '.....d~~c.......',  # b10
    '.....c~~b.......',  # b11
    '.....uttt.......',  # b12  housing top
    '....dtsssd......',  # b13  rear handle top member, clutch cover
    '...dcsqssckmkm..',  # b14  rear handle, housing with a cooling slot, chain
    '...c~sqsscffffm.',  # b15  guide bar plate
    '...c~sqrrceeeek.',  # b16
    '...bbrqrrbmkmk..',  # b17  chain
    '.....rrrra......',  # b18
    '......qq........',  # b19
]


def chainsaw_a():
    """Painted housing with a cooling slot, iron rear D-handle and front handle arching over the top, iron clutch
    cover, guide bar whose edges are the chain (the sawtooth of run frame 0, so the icon equals the still held saw, no rim)."""
    return chainsaw_frame(0)


def chainsaw_b():
    """Copper housing instead of the painted one."""
    return chainsaw_frame(0, swap={'p': '0', 'q': '2', 'r': '3', 's': '3', 't': '4', 'u': '5'})


# Held-chainsaw animation (attachables/chainsaw.json): CHAIN_FRAMES copies of chainsaw_a whose chain loops one texel per
# frame. The chain is a closed loop of 12 positions as (grid row, grid column): along the top edge toward the tip, round
# the tip, back along the bottom edge, then two positions hidden under the clutch cover (never drawn). The teeth repeat
# every 4 positions as a sawtooth (CHAIN_TEETH, an asymmetric ramp so the direction reads); frame f shifts them f
# positions toward the tip. The still icon (chainsaw.png) is frame 0, so the saw at rest in hand equals the hotbar icon.
CHAIN_FRAMES = 4
CHAIN_TEETH = 'klmn'
CHAIN_PATH = [(6, c) for c in range(10, 14)] + [(7, 14), (8, 14)] + [(9, c) for c in range(13, 9, -1)] + [None, None]


def chainsaw_frame(f, swap=None):
    rows = [list(r) for r in CHAIN_A]
    for p, cell in enumerate(CHAIN_PATH):
        if cell:
            rows[cell[0]][cell[1]] = CHAIN_TEETH[(p - f) % len(CHAIN_TEETH)]
    return side_view([''.join(r) for r in rows], swap=swap)


def chain_sheet(out_dir):
    """Frames, a 1x/8x contact sheet and an animated GIF (8x, 100 ms per frame) for review."""
    out_dir.mkdir(parents=True, exist_ok=True)
    frames = [chainsaw_frame(f).image() for f in range(CHAIN_FRAMES)]
    icon = Image.open(TEXTURES / 'chainsaw.png').convert('RGBA')
    sheet = Image.new('RGBA', (16 * 8 * (CHAIN_FRAMES + 1) + 8 * (CHAIN_FRAMES + 2), 16 * 8 + 16), (198, 198, 198, 255))
    d = ImageDraw.Draw(sheet)
    for i, (name, img) in enumerate([('icon', icon)] + [(f'frame {f}', fr) for f, fr in enumerate(frames)]):
        x = 8 + i * (16 * 8 + 8)
        d.text((x, 2), name, fill=(0, 0, 0, 255))
        sheet.alpha_composite(img.resize((128, 128), Image.NEAREST), (x, 14))
    sheet.save(out_dir / 'chain_frames_sheet.png')
    gif = []
    for fr in frames:
        bg = Image.new('RGBA', (128, 128), (139, 139, 139, 255))
        bg.alpha_composite(fr.resize((128, 128), Image.NEAREST))
        gif.append(bg.convert('P'))
    gif[0].save(out_dir / 'chain_anim.gif', save_all=True, append_images=gif[1:], duration=100, loop=0)
    return out_dir / 'chain_frames_sheet.png'


CANDIDATES = {
    'fuel_can': {'a': fuel_can_a, 'b': fuel_can_b, 'c': fuel_can_c},
    'flamethrower': {'a': flamethrower_a, 'b': flamethrower_b},
    'chainsaw': {'a': chainsaw_a, 'b': chainsaw_b},
}
DEFAULTS = {'fuel_can': 'b', 'flamethrower': 'a', 'chainsaw': 'a'}

VANILLA = WORKSPACE / 'reference/vanilla/current/resource_packs'
REFS = {
    'fuel_can': ['vanilla_1.21.90/textures/items/bucket_empty.png', 'vanilla_1.21.90/textures/items/copper_ingot.png'],
    'flamethrower': ['vanilla_1.21.90/textures/items/flint_and_steel.png', 'vanilla_1.21.90/textures/items/crossbow_standby.png',
                     'vanilla_1.21.90/textures/items/spyglass.png'],
    'chainsaw': ['vanilla_1.21.90/textures/items/iron_axe.png', 'vanilla_1.21.90/textures/items/shears.png'],
}


def build(item, cand):
    img = CANDIDATES[item][cand]().image()
    assert img.size == (16, 16) and set(img.getchannel('A').tobytes()) <= {0, 255}
    return img


def tile(img, scale, bg):
    t = Image.new('RGBA', (16 * scale + 4, 16 * scale + 4), bg)
    t.alpha_composite(img.resize((16 * scale, 16 * scale), Image.NEAREST), (2, 2))
    return t


def contact_sheet(out_dir):
    """Rows = items; per icon: 1x on the slot grey and the hotbar dark, 4x light and dark, 8x light. Vanilla refs last.
    A bottom strip shows the three defaults among vanilla items in a 2x hotbar."""
    light, slot, dark = (198, 198, 198, 255), (139, 139, 139, 255), (38, 38, 38, 255)
    cells = []
    for item in CANDIDATES:
        row = [(f'{item}:{c}' + (' *' if DEFAULTS[item] == c else ''), build(item, c)) for c in CANDIDATES[item]]
        row += [(Path(r).stem, Image.open(VANILLA / r).convert('RGBA')) for r in REFS[item]]
        cells.append(row)
    cw = 24 + 70 + 70 + 132 + 14
    ch = 150
    width = cw * max(len(r) for r in cells)
    hot = [build(i, DEFAULTS[i]) for i in CANDIDATES] + [Image.open(VANILLA / r).convert('RGBA') for r in (
        'vanilla_1.21.90/textures/items/bucket_empty.png', 'vanilla_1.21.90/textures/items/flint_and_steel.png',
        'vanilla_1.21.90/textures/items/iron_axe.png', 'vanilla_1.21.90/textures/items/copper_ingot.png',
        'vanilla_1.21.90/textures/items/crossbow_standby.png', 'vanilla/textures/items/shears.png')]
    sheet = Image.new('RGBA', (width, ch * len(cells) + 110), (225, 225, 225, 255))
    d = ImageDraw.Draw(sheet)
    for r, row in enumerate(cells):
        for c, (name, img) in enumerate(row):
            x, y = c * cw + 6, r * ch + 4
            d.text((x, y), name, fill=(0, 0, 0, 255))
            y += 14
            sheet.alpha_composite(tile(img, 1, slot), (x, y))
            sheet.alpha_composite(tile(img, 1, dark), (x, y + 24))
            sheet.alpha_composite(tile(img, 4, light), (x + 24, y))
            sheet.alpha_composite(tile(img, 4, dark), (x + 24 + 70, y))
            sheet.alpha_composite(tile(img, 8, light), (x + 24 + 140, y))
    y0 = ch * len(cells) + 8
    d.text((6, y0), 'hotbar 2x: defaults, then bucket, flint and steel, iron axe, copper ingot, crossbow, shears', fill=(0, 0, 0, 255))
    for i, img in enumerate(hot):
        for j, bg in enumerate((dark, slot)):
            sheet.alpha_composite(tile(img, 2, bg), (6 + i * 40, y0 + 16 + j * 40))
    out = out_dir / 'weapon_icons_sheet.png'
    sheet.save(out)
    return out


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument('--use', action='append', default=[], metavar='ITEM=CANDIDATE', help='write this candidate instead of the default')
    p.add_argument('--sheet', nargs='?', const=str(SHEET_DIR), metavar='DIR', help='write every candidate and the contact sheet, not the RP')
    p.add_argument('--chain-sheet', nargs='?', const=str(WORKSPACE / 'temp/overkill_weapons/chain_anim'), metavar='DIR',
                   help='write the chainsaw run frames, a contact sheet and a GIF for review, not the RP')
    args = p.parse_args(argv)
    if args.chain_sheet:
        print(chain_sheet(Path(args.chain_sheet)))
        return 0
    if args.sheet:
        out_dir = Path(args.sheet)
        out_dir.mkdir(parents=True, exist_ok=True)
        for item in CANDIDATES:
            for c in CANDIDATES[item]:
                build(item, c).save(out_dir / f'{item}_{c}.png')
        print(contact_sheet(out_dir))
        return 0
    choice = dict(DEFAULTS)
    for u in args.use:
        item, _, cand = u.partition('=')
        if item not in CANDIDATES or cand not in CANDIDATES[item]:
            sys.exit(f'unknown {u!r}; candidates: ' + ', '.join(f'{i}={"|".join(c)}' for i, c in CANDIDATES.items()))
        choice[item] = cand
    for item, cand in choice.items():
        build(item, cand).save(TEXTURES / f'{item}.png')
        print(f'{item}.png <- candidate {cand}')
    (TEXTURES / 'attachables').mkdir(exist_ok=True)
    for f in range(CHAIN_FRAMES):
        chainsaw_frame(f).image().save(TEXTURES / f'attachables/chainsaw_run_{f}.png')
    print(f'attachables/chainsaw_run_0..{CHAIN_FRAMES - 1}.png written (held chainsaw frames)')
    print('Now rebuild the PBR maps: python -I .claude/skills/bedrock-art/scripts/pbr_mers.py build mods/overkill_weapons/tools/pbr_spec.json')
    return 0


if __name__ == '__main__':
    sys.exit(main())
