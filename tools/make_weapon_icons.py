"""Generate the 16x16 item icons of the Fuel Can, Flamethrower and Chainsaw and the chainsaw's 32x32 held frames.

    python -B tools/make_weapon_icons.py                       write the default candidates (DEFAULTS) into the RP
    python -B tools/make_weapon_icons.py --use chainsaw=b      write another candidate for one item (repeatable; the
                                                               chainsaw candidate also picks its held frames)
    python -B tools/make_weapon_icons.py --sheet [DIR]         every candidate + contact sheet (default temp/overkill_weapons/icons)
    python -B tools/make_weapon_icons.py --chain-sheet [DIR]   chainsaw review: every variant's icon, held frame, in-hand
                                                               mock, chain GIFs (default temp/overkill_weapons/chainsaw_art;
                                                               DIR/current/ with older PNGs adds them for comparison)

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
    def __init__(self, size=16):
        self.size = size
        self.px = {}  # (x, y) -> (material, step)

    def put(self, x, y, mat, step):
        if 0 <= x < self.size and 0 <= y < self.size:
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
        for y in range(self.size):
            for x in range(self.size):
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
        img = Image.new('RGBA', (self.size, self.size), (0, 0, 0, 0))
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


def side_view(rows, after=(), swap=None, size=16):
    """Paint a side-view grid, derive the rim with the holes ('~') kept open, then paint the `after` side-view grids
    (the glow) over the rim. swap = {char: char} recolours a part (a housing in another material) without a second grid.
    size 32 (the held chainsaw): row r is b = 16 + r, column i is u = i - 16, centre b 31 (the same rule scaled)."""
    ic = Icon(size)
    holes = set()
    swap = swap or {}
    half = size // 2

    def put(x, y, ch, hole_set):
        assert 0 <= x < size and 0 <= y < size, f'texel off the canvas: {(x, y)}'
        if ch == '~':
            hole_set.add((x, y))
        else:
            ic.put(x, y, *SIDE_KEY[swap.get(ch, ch)])

    def paint(grid, hole_set):
        for r, row in enumerate(grid):
            b = half + r
            for i, ch in enumerate(row):
                if ch != '.':
                    u = i - half
                    put(u + (b + 1) // 2, b // 2 - u, ch, hole_set)
    paint(rows, holes)
    ic.outline(keep_empty=holes)
    for grid in after:
        paint(grid, set())
    return ic


def side_cell(r, i, size=16):
    """Texel (x, y) of side-view cell (row, column) on a size x size canvas (used for the held grip pivot)."""
    half = size // 2
    b, u = half + r, i - half
    return u + (b + 1) // 2, b // 2 - u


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
# One design, drawn twice per variant: the 16x16 hotbar icon and the 32x32 held frames (attachables/chainsaw.json).
# Vanilla precedent: the spear's held texture is 32x32 (spear.geo.json texture_width 32) while its icon stays 16x16, so
# a long held item keeps the 1/16-block texel and simply gets a bigger canvas. Each drawing is a body grid (rear D-handle,
# painted housing with cooling slots, front handle tube, iron clutch cover) laid over a procedural guide bar whose edge
# is the chain. Run frames: the chain is a closed loop of cells (top edge toward the tip, round the nose, bottom edge
# back); the teeth repeat every len(CHAIN_TEETH) cells as a sawtooth (an asymmetric ramp so the direction reads) and
# frame f shifts them f cells. The loop's seam (last cell -> first) lies under the clutch cover, so the loop length
# need not divide by the period; CHAIN_FRAMES must (frame 4 == frame 0). Frame 0 is the saw at rest in hand; the icon
# uses the same teeth phase at 16x16, so both show the same chain pattern (not the same pixels: different canvases).
CHAIN_FRAMES = 4
CHAIN_TEETH = 'klmn'
# Bar plate rows between the two chain rows, top to bottom, by their count: lit top rail, mid steel, shadowed lower rail.
PLATE = {2: 'fd', 3: 'fec', 4: 'feec', 5: 'ffeec', 6: 'ffeedc'}

# A body is parts in canvas cells (row, column of the side-view grid). In this grid the light (top-left in the texture)
# comes from the TOP rows, so parts are shaded by row: lit top edge, mid tones, shadowed bottom (no left/right shading).
#   housing (top, bottom, left, right)  painted box, corners cut at the rear
#   front   (top, left, right)          iron tube arching over the housing: 2-row top, legs down to the housing
#   rear    (top, bottom, left)         iron D-handle: grip column `left`, members to the housing, hole inside
#   cover   (top, bottom, left, right)  iron clutch cover over the bar root, one bolt
#   intake  (top, bottom, left, right)  dark air intake on the housing with a lit lip below, or None
#   grip    (row, column)               the cell held in the fist (32x32: the geometry's local_pivot)
# bar = (top, bottom, root, tip) rows/columns incl. both chain rows; nose = corner cut depth; cutters = protruding teeth.
CHAINSAW_VARIANTS = {
    'a': {  # bar 7 rows (5 texels wide), tip column 27: 2.2 blocks from grip to tip; icon bar 5 rows
        32: dict(housing=(8, 19, 5, 10), front=(4, 6, 10), rear=(11, 18, 2), cover=(10, 19, 9, 11),
                 intake=(11, 15, 6, 8), grip=(15, 2), bar=(12, 18, 10, 27), nose=2, cutters=True),
        16: dict(housing=(3, 10, 3, 5), front=(0, 3, 6), rear=(5, 9, 1), cover=(4, 10, 5, 6),
                 intake=None, grip=(7, 1), bar=(5, 9, 5, 14), nose=1, cutters=False),
    },
    'b': {  # narrower bar: 6 rows (4 texels), same length and body; icon bar 4 rows
        32: dict(housing=(8, 19, 5, 10), front=(4, 6, 10), rear=(11, 18, 2), cover=(10, 19, 9, 11),
                 intake=(11, 15, 6, 8), grip=(15, 2), bar=(12, 17, 10, 27), nose=1, cutters=True),
        16: dict(housing=(3, 10, 3, 5), front=(0, 3, 6), rear=(5, 9, 1), cover=(5, 10, 5, 6),
                 intake=None, grip=(7, 1), bar=(6, 9, 5, 14), nose=1, cutters=False),
    },
    'c': {  # long: bar 7 rows, compact body, tip column 30: 2.5 blocks; icon bar 5 rows, smaller housing
        32: dict(housing=(9, 19, 5, 9), front=(5, 6, 9), rear=(11, 18, 2), cover=(10, 19, 8, 10),
                 intake=(12, 15, 6, 6), grip=(15, 2), bar=(12, 18, 9, 30), nose=2, cutters=True),
        16: dict(housing=(4, 10, 3, 4), front=(1, 3, 5), rear=(5, 9, 1), cover=(4, 10, 4, 5),
                 intake=None, grip=(7, 1), bar=(5, 9, 4, 14), nose=1, cutters=False),
    },
}


def saw_body(v):
    """Body cells {(row, col): char} of one drawing (see CHAINSAW_VARIANTS); later parts overwrite earlier ones."""
    cells = {}
    ht, hb, hl, hr = v['housing']
    for r in range(ht, hb + 1):
        t = (r - ht) / (hb - ht)
        ch = 'u' if r == ht else 't' if t < 0.3 else 's' if t < 0.6 else 'r' if t < 0.85 else 'q'
        for c in range(hl, hr + 1):
            cells[r, c] = ch
    for cut in ((ht, hl), (hb, hl)):
        cells.pop(cut)
    if v['intake']:  # cooling slots across the housing: dark columns one column apart, lit top end
        it, ib, il, ir = v['intake']
        for c in range(il, ir + 1, 2):
            for r in range(it, ib + 1):
                cells[r, c] = 'q' if r == it else 'p'
    ft, fl, fr = v['front']
    for c in range(fl + 1, fr):
        cells[ft, c] = 'f'
        cells[ft + 1, c] = 'd'
        for r in range(ft + 2, ht):
            cells[r, c] = '~'
    for r in range(ft + 1, ht):
        cells[r, fl] = 'f' if r == ft + 1 else 'e'
        cells[r, fr] = 'd' if r == ft + 1 else 'c'
    dt, db, dl = v['rear']
    for c in range(dl, hl):
        cells[dt, c] = 'e'
        cells[db, c] = 'c'
        for r in range(dt + 1, db):
            cells[r, c] = '~'
    for r in range(dt, db + 1):
        t = (r - dt) / (db - dt)
        cells[r, dl] = 'f' if r == dt else 'e' if t < 0.4 else 'd' if t < 0.8 else 'c'
    ct, cb, cl, cr = v['cover']  # painted like the housing (a real clutch cover is its plastic), seam on the rear edge
    for r in range(ct, cb + 1):
        t = (r - ct) / (cb - ct)
        for c in range(cl, cr + 1):
            cells[r, c] = 'u' if r == ct else 'q' if c == cl or r == cb else 't' if t < 0.35 else 's' if t < 0.7 else 'r'
    bolt = ((ct + cb) // 2, (cl + cr + 1) // 2)
    cells[bolt] = 'b'
    cells[bolt[0] + 1, bolt[1]] = 'e'
    return cells


def bar_cells(r0, r1, c0, c1, nose):
    """Guide bar from row r0 to r1 (both chain rows) and column c0 (under the clutch cover) to c1 (nose). Returns
    (plate {cell: char}, chain loop [cells], outward {edge cell: the cell just outside it}); the nose gets no cutters
    (single texels sticking out of a round tip read as noise)."""
    end = {r: c1 for r in range(r0, r1 + 1)}
    for k in range(nose):
        for r in (r0 + k, r1 - k):
            end[r] = min(end[r], c1 - (nose - k))
    mid = (r0 + r1) / 2
    top = [(r0, c) for c in range(c0, end[r0] + 1)]
    bottom = [(r1, c) for c in range(end[r1], c0 - 1, -1)]
    nose_cells, plate, out = [], {}, {}
    inner = list(range(r0 + 1, r1))
    for k, r in enumerate(inner):
        start = min(min(end[r - 1], end[r + 1]) + 1, end[r])
        cells = [(r, c) for c in range(start, end[r] + 1)]
        nose_cells += cells if r < mid else cells[::-1]
        for c in range(c0, start):
            plate[r, c] = PLATE[len(inner)][k]
    for cell in top:
        out[cell] = (r0 - 1, cell[1])
    for cell in bottom:
        out[cell] = (r1 + 1, cell[1])
    return plate, top + nose_cells + bottom, out


def bar_details(v):
    """Two rivets just past the clutch cover and the nose sprocket: a dark cell with a lit cell below (a lit lower lip)."""
    r0, r1, c0, c1 = v['bar']
    mid = (r0 + r1) // 2
    out = {}
    if r1 - r0 >= 5:  # the icon's bar is too narrow for details
        root = v['cover'][3] + 2
        for r, c in ((mid - 1, root), (mid + 1, root + 1)):
            out[r, c], out[r + 1, c] = 'b', 'f'
        out[mid - 1, c1 - 2], out[mid, c1 - 2], out[mid + 1, c1 - 2] = 'c', 'b', 'f'
    return out


def chainsaw_grid(variant, size, f=0):
    """Side-view rows of one chainsaw drawing: bar plate, chain at frame f, bar details, then the body on top."""
    v = CHAINSAW_VARIANTS[variant][size]
    cells = {}
    r0, r1, c0, c1 = v['bar']
    plate, loop, out = bar_cells(r0, r1, c0, c1, v['nose'])
    cells.update(plate)
    for p, cell in enumerate(loop):
        tooth = CHAIN_TEETH[(p - f) % len(CHAIN_TEETH)]
        cells[cell] = tooth
        if v['cutters'] and tooth == CHAIN_TEETH[-1] and cell in out:
            cells[out[cell]] = 'k'
    for (r, c), ch in bar_details(v).items():
        cells[r, c] = ch
    cells.update(saw_body(v))
    rows = [['.'] * size for _ in range(size)]
    for (r, c), ch in cells.items():
        rows[r][c] = ch
    return [''.join(r) for r in rows]


def chainsaw_grip(variant):
    """Texel of the held frames' grip cell: the geometry's local_pivot is [x, 0.5, y] of it."""
    v = CHAINSAW_VARIANTS[variant][32]
    assert saw_body(v).get(v['grip'], '~') != '~', 'the grip cell must be painted'
    return side_cell(*v['grip'], 32)


def chainsaw_icon(variant, swap=None):
    return side_view(chainsaw_grid(variant, 16), swap=swap)


def chainsaw_frame(f, variant=None, swap=None):
    """Held frame f (32x32) of a variant (default: DEFAULTS['chainsaw'])."""
    return side_view(chainsaw_grid(variant or DEFAULTS['chainsaw'], 32, f), swap=swap, size=32)


SKY, LIGHT, SLOT, HOTBAR = (120, 167, 255, 255), (198, 198, 198, 255), (139, 139, 139, 255), (38, 38, 38, 255)


def _on(img, scale, bg, pad=2):
    t = Image.new('RGBA', (img.width * scale + 2 * pad, img.height * scale + 2 * pad), bg)
    t.alpha_composite(img.resize((img.width * scale, img.height * scale), Image.NEAREST), (pad, pad))
    return t


def in_hand_mock(held, grip, scale=4):
    """2D mock, not a render: a 2-block player in side view facing right, the held sprite as drawn (tip 45 degrees up,
    near the 38-degree third-person rest pose) with its grip texel in the hand, 1 texel = 1/16 block, block grid behind."""
    W, H = 60, 64
    im = Image.new('RGBA', (W, H), SKY)
    d = ImageDraw.Draw(im)
    for k in range(0, W, 16):
        d.line([(k, 0), (k, H)], fill=(150, 190, 255, 255))
    for k in range(H - 4, -1, -16):
        d.line([(0, k), (W, k)], fill=(150, 190, 255, 255))
    gy = H - 4  # ground line
    d.rectangle([0, gy, W, H], fill=(96, 72, 44, 255))
    x0 = 4  # player: legs 12, body 12, head 8 (texels); the arm hangs 30 degrees forward from the shoulder
    d.rectangle([x0, gy - 12, x0 + 3, gy - 1], fill=(62, 58, 140, 255))
    d.rectangle([x0, gy - 24, x0 + 3, gy - 13], fill=(0, 160, 160, 255))
    d.rectangle([x0 - 2, gy - 32, x0 + 5, gy - 25], fill=(170, 125, 100, 255))
    d.rectangle([x0 + 4, gy - 30, x0 + 5, gy - 29], fill=(255, 255, 255, 255))
    sx, sy = x0 + 2, gy - 22
    hx, hy = sx + 6, sy + 10
    d.line([(sx, sy), (hx, hy)], fill=(0, 140, 140, 255), width=4)
    im.alpha_composite(held, (hx - grip[0], hy - grip[1]))
    d.rectangle([hx - 1, hy - 1, hx + 1, hy + 1], fill=(170, 125, 100, 255))
    return im.resize((W * scale, H * scale), Image.NEAREST)


def chainsaw_review(out_dir):
    """Review sheet of every chainsaw variant (plus the previous design if out_dir/current/ holds its chainsaw.png and
    chainsaw_run_0..3.png): icon at 1x/2x on the slot and hotbar and at 8x, held frame 0 at 6x, a 2D in-hand mock with a
    1-block grid; one GIF of the running chain per variant and one with all side by side."""
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    cur = out_dir / 'current'
    if (cur / 'chainsaw.png').exists():
        frames = [Image.open(cur / f'chainsaw_run_{f}.png').convert('RGBA') for f in range(CHAIN_FRAMES)]
        rows.append(('current (16x16 held, grip 3,13)', Image.open(cur / 'chainsaw.png').convert('RGBA'), frames, (3, 13)))
    for v in CHAINSAW_VARIANTS:
        spec = CHAINSAW_VARIANTS[v][32]
        r0, r1, c0, c1 = spec['bar']
        frames = [chainsaw_frame(f, v).image() for f in range(CHAIN_FRAMES)]
        label = f'{v}{" *" if v == DEFAULTS["chainsaw"] else ""}: bar {r1 - r0 + 1} rows ({(r1 - r0 + 1) * 0.707:.1f} tx), grip {chainsaw_grip(v)}'
        rows.append((label, chainsaw_icon(v).image(), frames, chainsaw_grip(v)))
    cw = [70, 136, 32 * 6 + 8, 60 * 4 + 8]
    rh = max(32 * 6, 64 * 4) + 26
    sheet = Image.new('RGBA', (sum(cw) + 16, rh * len(rows) + 6), (225, 225, 225, 255))
    d = ImageDraw.Draw(sheet)
    for k, (label, icon, frames, grip) in enumerate(rows):
        y = k * rh + 4
        d.text((6, y), label, fill=(0, 0, 0, 255))
        y += 14
        x = 6
        for j, (sc, bg) in enumerate(((1, SLOT), (2, SLOT), (2, HOTBAR))):
            sheet.alpha_composite(_on(icon, sc, bg), (x, y + [0, 24, 64][j]))
        x += cw[0]
        sheet.alpha_composite(_on(icon, 8, LIGHT), (x, y))
        x += cw[1]
        held = frames[0]
        sheet.alpha_composite(_on(held, 6 * 32 // held.width, LIGHT, 0), (x, y))
        x += cw[2]
        sheet.alpha_composite(in_hand_mock(held, grip), (x, y))
    sheet.save(out_dir / 'chainsaw_review.png')
    gifs = []
    for label, icon, frames, grip in rows:
        name = 'current' if label.startswith('current') else label[0]
        seq = [_on(fr, 8 * 32 // fr.width, SKY, 8).convert('P') for fr in frames]
        seq[0].save(out_dir / f'chain_anim_{name}.gif', save_all=True, append_images=seq[1:], duration=100, loop=0)
        gifs.append(frames)
    allseq = []
    for f in range(CHAIN_FRAMES):
        strip = Image.new('RGBA', ((32 * 6 + 12) * len(gifs) + 12, 32 * 6 + 24), SKY)
        for k, frames in enumerate(gifs):
            strip.alpha_composite(_on(frames[f], 6 * 32 // frames[f].width, SKY, 0), (12 + k * (32 * 6 + 12), 12))
        allseq.append(strip.convert('P'))
    allseq[0].save(out_dir / 'chain_anim_all.gif', save_all=True, append_images=allseq[1:], duration=100, loop=0)
    return out_dir / 'chainsaw_review.png'


CANDIDATES = {
    'fuel_can': {'a': fuel_can_a, 'b': fuel_can_b, 'c': fuel_can_c},
    'flamethrower': {'a': flamethrower_a, 'b': flamethrower_b},
    'chainsaw': {v: (lambda v=v: chainsaw_icon(v)) for v in CHAINSAW_VARIANTS},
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
    p.add_argument('--chain-sheet', nargs='?', const=str(WORKSPACE / 'temp/overkill_weapons/chainsaw_art'), metavar='DIR',
                   help='write the chainsaw review sheet (all variants) and chain GIFs, not the RP')
    args = p.parse_args(argv)
    choice = dict(DEFAULTS)
    for u in args.use:
        item, _, cand = u.partition('=')
        if item not in CANDIDATES or cand not in CANDIDATES[item]:
            sys.exit(f'unknown {u!r}; candidates: ' + ', '.join(f'{i}={"|".join(c)}' for i, c in CANDIDATES.items()))
        choice[item] = cand
    if args.chain_sheet:
        print(chainsaw_review(Path(args.chain_sheet)))
        return 0
    if args.sheet:
        out_dir = Path(args.sheet)
        out_dir.mkdir(parents=True, exist_ok=True)
        for item in CANDIDATES:
            for c in CANDIDATES[item]:
                build(item, c).save(out_dir / f'{item}_{c}.png')
        print(contact_sheet(out_dir))
        return 0
    for item, cand in choice.items():
        build(item, cand).save(TEXTURES / f'{item}.png')
        print(f'{item}.png <- candidate {cand}')
    (TEXTURES / 'attachables').mkdir(exist_ok=True)
    for f in range(CHAIN_FRAMES):
        chainsaw_frame(f, choice['chainsaw']).image().save(TEXTURES / f'attachables/chainsaw_run_{f}.png')
    print(f'attachables/chainsaw_run_0..{CHAIN_FRAMES - 1}.png written (held chainsaw frames)')
    print('Now rebuild the PBR maps: python -I .claude/skills/bedrock-art/scripts/pbr_mers.py build mods/overkill_weapons/tools/pbr_spec.json')
    return 0


if __name__ == '__main__':
    sys.exit(main())
