"""Generate the Grenade Launcher's art: the 16x16 icons (empty, loaded) and the 32x32 held sprites (empty, loaded).

    python -B tools/make_launcher.py                 write the textures into the RP
    python -B tools/make_launcher.py --sheet [DIR]   review sheet instead (default temp/overkill_weapons/review)

Design (docs/design/grenade_launcher.md, section 6): a short fat iron barrel with a copper band and a copper muzzle ring, a
gunmetal breech with a side window (dark when empty, the olive Grenade when loaded), a small leaf sight, the breeze-blue gas
tube under the barrel (the wind that throws the grenade), a wooden pistol grip and a gold trigger as on the Railgun. Drawn
in the side-view grid of make_weapon_icons.py; the held grid keeps the Railgun's grip cell (24, 7) and barrel line, so the
Railgun's pose numbers fit (docs/HELD_WEAPONS.md). After any change rebuild the PBR maps (tools/pbr_spec.json).
"""
import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_weapon_icons as mw  # noqa: E402  (side-view grid, rim, review helpers)
import make_railgun as rg  # noqa: E402,F401  (the Railgun's grip cell and pose; gunmetal and gold keys are shared in mw)

TEXTURES = mw.TEXTURES
SHEET_DIR = mw.SHEET_DIR
VANILLA = mw.VANILLA

# The Grenade's own olive (make_graphics.py) and the Breeze Rod's blues (vanilla items/breeze_rod).
mw.RAMPS['olive'] = ['#252e24', '#3b4a2f', '#566637', '#778640', '#9da653', '#c8c77c']
mw.RAMPS['breeze'] = ['#2f527f', '#576c9d', '#7a82c4', '#b5a5ca']
# The icon's window is too small for the olive to read against the gunmetal: a brighter green there (owner).
mw.RAMPS['grenade_lit'] = ['#38592a', '#578a33', '#7cb340', '#a5d95c']
mw.RIM.update({'olive': None, 'breeze': (0, 0), 'grenade_lit': None})
NEW_KEYS = {
    **{ch: ('grenade_lit', i) for i, ch in enumerate('RZ%&')},
    **{ch: ('olive', i) for i, ch in enumerate(';:?@I', start=1)},
    **{ch: ('breeze', i) for i, ch in enumerate('789+')},
}
# SIDE_KEY is shared by every drawing (tools/blueprint.py imports all generators): a key taken twice repaints the other weapon.
assert not set(NEW_KEYS) & set(mw.SIDE_KEY), f'keys already taken: {sorted(set(NEW_KEYS) & set(mw.SIDE_KEY))}'
mw.SIDE_KEY.update(NEW_KEYS)

STATES = ('empty', 'loaded')
ICON_TEX = {'empty': 'tel/overkill/grenade_launcher', 'loaded': 'tel/overkill/grenade_launcher_loaded'}
HELD_TEX = {'empty': 'tel/overkill/attachables/grenade_launcher', 'loaded': 'tel/overkill/attachables/grenade_launcher_loaded'}

# ------------------------------------------------------------------------------------------------- held (32x32) grid
# Rows across the gun, columns rear (left) to muzzle (right). Iron a..g, copper 0..6, gunmetal S..Y, wood w..z, gold h i j o,
# breeze 7 8 9 +, olive ; : ? @ I; '.' empty. The window cells (W_ROWS x W_COLS) are written by `held_grid`.
HELD = [
    #         1111111111222222222233
    #1234567890123456789012345678901
    '................................',  # 0
    '................................',  # 1
    '................................',  # 2
    '................................',  # 3
    '................................',  # 4
    '................................',  # 5
    '................................',  # 6
    '................................',  # 7
    '...............f................',  # 8  leaf sight
    '..............ed..........455...',  # 9  sight foot; muzzle ring
    '.....XXXXXXXXffffff4fffffff566..',  # 10 breech top, barrel top: lit iron, copper band
    '...XYYYYYYYYYeeeeee5eeeeeee455..',  # 11
    '...WXXXXXXXXXddddd d4ddddddd344..',  # 12 (window rows 12..16)
    '...WWW.....XXdddddd4ddddddd344..',  # 13
    '...VWW.....WWcccccc3ccccccc333..',  # 14
    '...VVV.....WWcccccc3ccccccc233..',  # 15
    '...VVV.....VVbbbbbb2bbbbbbb223..',  # 16
    '...UVVVVVVVVVbbbbbb2bbbbbbb122..',  # 17
    '...TUUUUUUUUUaaaaaa1aaaaaaa112..',  # 18
    '.....TTTTTTTT789999999999987.1..',  # 19 breech bottom; breeze gas tube
    '.......UUUUUU788888888888887....',  # 20 trigger guard top; tube
    '.......yyx.j.U..................',  # 21 grip, gold trigger
    '.......yyx..UU..................',  # 22
    '......yyx.......................',  # 23
    '......yyx.......................',  # 24 grip (held here)
    '......yyx.......................',  # 25
    '......yyx.......................',  # 26
    '......xxw.......................',  # 27 grip end
]
HELD = [r.replace(' ', '') for r in HELD]
W_ROWS = range(12, 17)   # breech window
W_COLS = range(6, 11)
# The window, row by row: empty = the dark chamber; loaded = the Grenade's olive body, its brass cap toward the muzzle.
WINDOW = {
    'empty': ['STTTS', 'STTTS', 'SSSSS', 'SSSSS', 'SSSSS'],
    'loaded': ['S:??h', ':?@@i', ':?@?i', ';:?:h', 'S;:;S'],
}
GRIP = (24, 7)


def held_grid(state):
    rows = [list(r) for r in HELD]
    for k, r in enumerate(W_ROWS):
        for j, c in enumerate(W_COLS):
            rows[r][c] = WINDOW[state][k][j]
    return [''.join(r) for r in rows]


def held_sprite(state):
    return mw.side_view(held_grid(state), size=32)


def held_grip():
    """Texel of the grip cell: the geometry's local_pivot is [x, 0.5, y]."""
    assert HELD[GRIP[0]][GRIP[1]] not in '.~', 'the grip cell must be painted'
    return mw.side_cell(*GRIP, 32)


# ---------------------------------------------------------------------------------------------------- icon (16x16)
ICON = [
    #         111111
    #123456789012345
    '................',  # 0
    '................',  # 1
    '................',  # 2
    '........e.......',  # 3  sight
    '..XXXXffff5ff45.',  # 4  breech, barrel top, band, muzzle ring
    '..X###eeee4ee44.',  # 5  window row 1
    '..W###dddd4dd33.',  # 6  window row 2
    '..V###cccc3cc33.',  # 7  window row 3
    '..UUUUbbbb2bb22.',  # 8
    '...TTT89999998..',  # 9  breech bottom, gas tube
    '....yj..........',  # 10  grip, trigger
    '...yx...........',  # 11
    '...xw...........',  # 12
]
# icon window: dark chamber, or the Grenade in the lit green R Z % & with its brass cap toward the muzzle
I_WINDOW = {'empty': ['TTT', 'SSS', 'SSS'], 'loaded': ['%&h', 'Z%i', 'RZh']}


def icon_grid(state):
    out = []
    k = 0
    for row in ICON:
        if '###' in row:
            row = row.replace('###', I_WINDOW[state][k])
            k += 1
        out.append(row)
    return out


def build_icon(state):
    img = mw.side_view(icon_grid(state)).image()
    assert img.size == (16, 16) and set(img.getchannel('A').tobytes()) <= {0, 255}
    return img


REFS = ['vanilla_1.21.90/textures/items/crossbow_standby.png', 'vanilla_1.21.90/textures/items/breeze_rod.png',
        'vanilla_1.21.90/textures/items/spyglass.png']


def review(out_dir):
    held = {s: held_sprite(s).image() for s in STATES}
    icons = {s: build_icon(s) for s in STATES}
    grip = held_grip()
    sheet = Image.new('RGBA', (1000, 330), (225, 225, 225, 255))
    d = ImageDraw.Draw(sheet)
    d.text((6, 4), f'grenade launcher: icons empty/loaded 1x/2x slot+hotbar, 8x; vanilla refs; held empty/loaded at 6x; '
                   f'in-hand mock (grip {grip})', fill=(0, 0, 0, 255))
    y = 20
    for k, s in enumerate(STATES):
        x = 6 + k * 180
        sheet.alpha_composite(mw._on(icons[s], 1, mw.SLOT), (x, y))
        sheet.alpha_composite(mw._on(icons[s], 2, mw.SLOT), (x, y + 24))
        sheet.alpha_composite(mw._on(icons[s], 2, mw.HOTBAR), (x, y + 64))
        sheet.alpha_composite(mw._on(icons[s], 8, mw.LIGHT), (x + 44, y))
    for k, ref in enumerate(REFS):
        sheet.alpha_composite(mw._on(Image.open(VANILLA / ref).convert('RGBA'), 2, mw.SLOT), (6 + 40 * k, y + 150))
    x = 370
    for s in STATES:
        sheet.alpha_composite(mw._on(held[s], 6, (40, 40, 48, 255), 0), (x, y))
        x += 32 * 6 + 6
    sheet.alpha_composite(mw.in_hand_mock(held['loaded'], grip, scale=2), (x, y + 60))
    out = out_dir / 'grenade_launcher_review.png'
    sheet.save(out)
    return out


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument('--sheet', nargs='?', const=str(SHEET_DIR), metavar='DIR', help='write the review sheet, not the RP')
    args = p.parse_args(argv)
    if args.sheet:
        out_dir = Path(args.sheet)
        out_dir.mkdir(parents=True, exist_ok=True)
        print(review(out_dir))
        return 0
    (TEXTURES / 'tel/overkill/attachables').mkdir(exist_ok=True)
    for s in STATES:
        build_icon(s).save(TEXTURES / f'{ICON_TEX[s]}.png')
        held_sprite(s).image().save(TEXTURES / f'{HELD_TEX[s]}.png')
    print('grenade_launcher(_loaded).png and attachables/grenade_launcher(_loaded).png written; grip texel', held_grip())
    return 0


if __name__ == '__main__':
    sys.exit(main())
