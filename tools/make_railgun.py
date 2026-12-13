"""Generate the Railgun's art: the 16x16 icon, the nine 32x32 held charge frames, the particle sprite sheet and the
Charging Station's texture and block model.

    python -B tools/make_railgun.py                 write the textures into the RP
    python -B tools/make_railgun.py --sheet [DIR]   review sheet instead (default temp/overkill_weapons/review): icon at
                                                    1x/2x/8x beside vanilla references, the held frames 0, 4, 8 at 6x and
                                                    a 2D in-hand mock, plus a GIF of the charge

Design (docs/design/railgun.md, section 6): our own railgun, drawn in the side-view grid of make_weapon_icons.py (same
light, same derived rim, same vanilla iron/copper ramps). A gunmetal capacitor housing at the rear with a copper coil band,
a small copper spyglass on top, a pistol grip with a gold trigger; two long rails, copper on their inner faces, with a gap
between them; copper coil bands round the rails. Glowing green (three groups): the 8-segment charge bar on the housing,
the bore line between the rails, the emitter at the muzzle. Held frame f lights f bar segments; frame 8 (charged) also
brightens the bore and the emitter. After any change rebuild the PBR maps (tools/pbr_spec.json).
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_weapon_icons as mw  # noqa: E402  (shared side-view grid, rim and review helpers)

ROOT = mw.ROOT
TEXTURES = mw.TEXTURES
SHEET_DIR = mw.SHEET_DIR

# Gunmetal: a cooler, darker steel than vanilla iron so the green and the copper read against it.
mw.RAMPS['steel'] = ['#1c2026', '#2a3038', '#38404a', '#4a535e', '#606b77', '#828e9a', '#aab6c0']
# Two greens: dark "off" tones (L M) and the glow (N faint .. Q hot core).
mw.RAMPS['green'] = ['#0d3319', '#16502a', '#24873f', '#3dc35a', '#7af58a', '#d4ffd9']
mw.RAMPS['gold'] = ['#7a4c10', '#b8862a', '#e3b53c', '#fdf55f']
mw.RAMPS['amethyst'] = ['#4f2e83', '#8a63c7', '#c79cf5']
mw.RIM.update({'steel': (2, 0), 'green': None, 'gold': (1, 0), 'amethyst': None})
mw.SIDE_KEY.update({
    **{ch: ('steel', i) for i, ch in enumerate('STUVWXY')},
    **{ch: ('green', i) for i, ch in enumerate('LMNOPQ')},
    **{ch: ('gold', i) for i, ch in enumerate('hijo')},
    'v': ('amethyst', 2), 'A': ('amethyst', 1),
})

FRAMES = 9  # held frames 0..8: lit bar segments; 8 = charged
SEGMENTS = 8

# ------------------------------------------------------------------------------------------------- held (32x32) grid
# Rows top to bottom across the gun, columns rear (left) to muzzle (right); see make_weapon_icons.py "side-view grids".
#   steel S..Y (dark..light), copper 0-6, gold h i j o, amethyst v A, green L..Q, '~' hole kept open, '.' empty.
# Bar segment cells are written by `held_grid` (rows 15 and 16, columns BAR_COLS), as are the bore and the emitter. A
# horizontal line needs two grid rows: one row alone is a dotted diagonal (a column is a solid staircase).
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
    '.....T45554v....................',  # 8  spyglass: eyepiece, copper tube, amethyst lens
    '.....T23332A....................',  # 9
    '.......V..V.....................',  # 10 mounts
    '...YYYYYYYYY4..45....45.........',  # 11 housing top; coil bands stand proud of the top rail
    '..XYYYYYYYYY4YY45YYYY45YYYYYYX..',  # 12 top rail: lit steel
    '..WXXXXXXXXX3XX34XXXX34XXXXXXW..',  # 13
    '..WWTTTTTTTT3222322223222222222.',  # 14 bar frame; rail inner face: copper
    '..VVT........3..................',  # 15 bar row 1 and bore (written)
    '..VVT........3..................',  # 16 bar row 2 and bore (written)
    '..VVTTTTTTTT2222322223222222222.',  # 17 bar frame; rail inner face: copper
    '..UUUUUUUUUU2UU32UUUU32UUUUUUT..',  # 18 bottom rail: shadowed steel
    '..UUUUUUUUUU2TT21TTTT21TTTTTTS..',  # 19
    '...TTTTTTTTT1..21....21.........',  # 20 housing bottom; coil bands below the bottom rail
    '.......UUUUUU...................',  # 21 grip top, trigger guard
    '.......VVU.j.U..................',  # 22 grip, gold trigger
    '.......VVU..UU..................',  # 23
    '......VVU.......................',  # 24 grip (held here)
    '......VVU.......................',  # 25
    '......VVU.......................',  # 26
    '......UUT.......................',  # 27 grip end
]
BAR_ROWS = (15, 16)
BAR_COLS = range(5, 13)  # 8 segments, rear to front: fills from the player toward the muzzle
BORE_ROWS = (15, 16)
BORE_COLS = range(14, 30)
EMITTER = [(15, 30), (16, 30)]
GRIP = (24, 7)


def held_grid(frame):
    """Side-view rows of held frame `frame` (0..8)."""
    rows = [list(r) for r in HELD]
    lit = frame  # segments lit
    charged = frame >= SEGMENTS
    for k, c in enumerate(BAR_COLS):
        on = k < lit
        # Owner 2026-12-13: glow from dark green to light green, never white (Q, the palest step, is not used).
        rows[BAR_ROWS[0]][c] = ('P' if charged else 'O') if on else 'M'
        rows[BAR_ROWS[1]][c] = ('O' if charged else 'N') if on else 'L'
    for c in BORE_COLS:  # two rows: one grid row alone is a dotted diagonal
        rows[BORE_ROWS[0]][c] = 'P' if charged else 'N'
        rows[BORE_ROWS[1]][c] = 'O' if charged else 'M'
    for k, (r, c) in enumerate(EMITTER):
        rows[r][c] = ('P' if k == 0 else 'O') if charged else ('N' if k == 0 else 'M')
    return [''.join(r) for r in rows]


def held_frame(frame):
    return mw.side_view(held_grid(frame), size=32)


def held_grip():
    """Texel of the grip cell: the geometry's local_pivot is [x, 0.5, y]."""
    assert HELD[GRIP[0]][GRIP[1]] not in '.~', 'the grip cell must be painted'
    return mw.side_cell(*GRIP, 32)


# ---------------------------------------------------------------------------------------------------- icon (16x16)
ICON = [
    #         111111
    #123456789012345
    '................',  # 0
    '....T4v.........',  # 1  spyglass
    '....T3A.........',  # 2
    '..YYYYY4.5..5...',  # 3  housing top, coil bands
    '..XXXXX3Y4YY4YX.',  # 4  top rail
    '..WMMMM2222222..',  # 5  dark charge bar; rail inner face
    '..VLLLL3NNNNNNNO',  # 6  faint bore, emitter
    '..VTTTT2222222..',  # 7  rail inner face
    '..UUUUU2U2UU2UT.',  # 8  bottom rail
    '...TTTT1.1..1...',  # 9  housing bottom, coil bands
    '....Vj..........',  # 10 grip, trigger
    '...VU...........',  # 11
    '...UT...........',  # 12
]


def icon():
    return mw.side_view(ICON)


def build_icon():
    img = icon().image()
    assert img.size == (16, 16) and set(img.getchannel('A').tobytes()) <= {0, 255}
    return img


# ------------------------------------------------------------------------------------------------- particle sprites
# One 32x8 sheet, four 8x8 sprites (white, tinted by the particles): 0 soft beam core (a horizontal band, fading at the
# top and bottom edge), 1 spark star, 2 soft dot, 3 ring (impact).
PARTICLE = 'particle/okw_rail'


def particle_sheet():
    img = Image.new('RGBA', (32, 8), (0, 0, 0, 0))
    band = [0, 40, 120, 255, 255, 120, 40, 0]
    for y, a in enumerate(band):
        for x in range(8):
            img.putpixel((x, y), (255, 255, 255, a))
    star = ['........', '...#....', '...#....', '.#####..', '...#....', '...#....', '........', '........']
    for y, row in enumerate(star):
        for x, ch in enumerate(row):
            if ch == '#':
                img.putpixel((8 + x, y), (255, 255, 255, 255 if (x, y) == (3, 3) else 200))
    for y in range(8):
        for x in range(8):
            d = ((x - 3.5) ** 2 + (y - 3.5) ** 2) ** 0.5
            a = max(0, min(255, int(255 * (1 - d / 3.6))))
            if a:
                img.putpixel((16 + x, y), (255, 255, 255, a))
            if 2.2 <= d <= 3.4:
                img.putpixel((24 + x, y), (255, 255, 255, 220))
    return img



# ------------------------------------------------------------------------------------------ Charging Station (block)
# One 32x32 texture; the geometry (tools/make_railgun.py writes it too: models/blocks/okw_charging_station.geo.json) maps
# its faces onto these regions. Built for the floor ("up"): a 10 px steel body, two 4 px cradle walls along the gun, the
# gun lying in the cradle along +x (muzzle east), its 5-segment charge bar on the housing top, a status lamp on the front
# wall. Other faces are the block's permutation rotations.
STATION_TEXTURE = 'blocks/okw_charging_station'
SW = {  # swatch name -> (u, v) of a 4x4 cell in the lower half
    'wall': (0, 16), 'copper': (4, 16), 'gun': (8, 16), 'off': (12, 16), 'dim': (16, 16), 'bright': (20, 16),
    'lamp_off': (24, 16), 'gold': (28, 16), 'rail': (0, 20), 'bottom': (4, 20),
}


def _ramp(name, step):
    r = mw.RAMPS[name]
    return mw.rgb(r[max(0, min(len(r) - 1, step))]) + (255,)


def station_texture():
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    # body side (0,0)-(16,10): gunmetal plate, lit top rim, copper coil band, rivets, dark base
    for y in range(10):
        for x in range(16):
            step = 5 if y == 0 else 4 if y < 3 else 3 if y < 7 else 2
            if y == 9:
                step = 1
            img.putpixel((x, y), _ramp('steel', step))
        for x in (3, 12):
            img.putpixel((x, 2), _ramp('steel', 6))
    for y in range(4, 8):
        for x in range(16):
            img.putpixel((x, y), _ramp('copper', 4 if y == 4 else 3 if y < 7 else 2))
    for x in range(1, 16, 3):
        img.putpixel((x, 5), _ramp('copper', 1))
    # body top (16,0)-(32,16): plate with a darker cradle groove along x (rows 5..10) and corner bolts
    for y in range(16):
        for x in range(16):
            step = 4 if (x in (0, 15) or y in (0, 15)) else 3
            if 5 <= y <= 10:
                step = 1 if y in (5, 10) else 2
            img.putpixel((16 + x, y), _ramp('steel', step))
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        img.putpixel((16 + x, y), _ramp('steel', 6))
    # rows 10..16 of the left half: wall side band (steel with a copper stripe)
    for y in range(10, 16):
        for x in range(16):
            img.putpixel((x, y), _ramp('copper', 3) if y == 12 else _ramp('steel', 4 if y == 10 else 3))
    flat = {'wall': ('steel', 4), 'copper': ('copper', 4), 'gun': ('steel', 2), 'off': ('green', 1), 'dim': ('green', 2),
            'bright': ('green', 3), 'lamp_off': ('steel', 1), 'gold': ('gold', 2), 'rail': ('steel', 5), 'bottom': ('steel', 1)}
    for name, (u, v) in SW.items():
        ramp, step = flat[name]
        for y in range(4):
            for x in range(4):
                shade = step + (1 if (x + y) == 0 else -1 if (x + y) == 6 and ramp != 'green' else 0)
                img.putpixel((u + x, v + y), _ramp(ramp, shade))
    return img


def _face(u, v, w=4, h=4):
    return {'uv': [u, v], 'uv_size': [w, h]}


def _swatch(name):
    u, v = SW[name]
    return {f: _face(u, v) for f in ('north', 'south', 'east', 'west', 'up', 'down')}


def _cube(origin, size, faces):
    return {'origin': origin, 'size': size, 'uv': faces}


def station_geometry():
    """The block model and its bone_visibility (Molang on the states okw:gun, okw:bar 0..5, see station_rules.js)."""
    gun, bar = "q.block_state('okw:gun')", "q.block_state('okw:bar')"
    side = _face(0, 0, 16, 10)
    body = _cube([-8, 0, -8], [16, 10, 16], {'north': side, 'south': side, 'east': side, 'west': side,
                                               'up': _face(16, 0, 16, 16), 'down': _face(*SW['bottom'])})
    wall_side = _face(0, 10, 16, 4)
    wall_end = _face(0, 10, 3, 4)
    wall_top = _face(0, 10, 16, 3)
    walls = [_cube([-8, 10, z], [16, 4, 3], {'north': wall_side, 'south': wall_side, 'east': wall_end, 'west': wall_end,
                                              'up': wall_top, 'down': wall_top}) for z in (-8, 5)]
    bones = [{'name': 'station', 'pivot': [0, 0, 0], 'cubes': [body] + walls}]
    gun_cubes = [
        _cube([-7, 10, -2], [5, 3, 4], _swatch('gun')),        # housing
        _cube([-2, 10, -2], [9, 2, 1], _swatch('rail')),       # rail
        _cube([-2, 10, 1], [9, 2, 1], _swatch('rail')),        # rail
        _cube([1, 10, -2.5], [1, 2.5, 5], _swatch('copper')),  # coil band
        _cube([4, 10, -2.5], [1, 2.5, 5], _swatch('copper')),  # coil band
        _cube([-6, 10, 2], [1.5, 1, 2.5], _swatch('gun')),     # grip, lying flat
        _cube([-4.5, 10, 2], [1, 0.5, 1], _swatch('gold')),    # trigger
    ]
    bones.append({'name': 'gun', 'pivot': [0, 0, 0], 'cubes': gun_cubes})
    bones.append({'name': 'bore_dim', 'pivot': [0, 0, 0], 'cubes': [_cube([-2, 10.25, -1], [9.5, 1, 2], _swatch('dim'))]})
    bones.append({'name': 'bore_full', 'pivot': [0, 0, 0], 'cubes': [_cube([-2, 10.25, -1], [9.5, 1, 2], _swatch('bright'))]})
    visibility = {'gun': gun, 'bore_dim': f'{gun} && {bar} < 5', 'bore_full': f'{bar} == 5'}
    for k in range(5):
        box = [-6.6 + 0.9 * k, 13, -1]
        bones.append({'name': f'seg{k}_on', 'pivot': [0, 0, 0], 'cubes': [_cube(box, [0.8, 0.25, 2], _swatch('bright'))]})
        bones.append({'name': f'seg{k}_off', 'pivot': [0, 0, 0], 'cubes': [_cube(box, [0.8, 0.25, 2], _swatch('off'))]})
        visibility[f'seg{k}_on'] = f'{bar} >= {k + 1}'
        visibility[f'seg{k}_off'] = f'{gun} && {bar} < {k + 1}'
    lamp = [5, 14, 5.5]
    pulse = {f: {'uv': [0, 0], 'uv_size': [32, 32], 'material_instance': 'lamp'} for f in ('north', 'south', 'east', 'west', 'up', 'down')}
    for name, faces, cond in (('lamp_off', _swatch('lamp_off'), f'!{gun}'), ('lamp_charge', pulse, f'{gun} && {bar} < 5'),
                              ('lamp_full', _swatch('bright'), f'{bar} == 5')):
        bones.append({'name': name, 'pivot': [0, 0, 0], 'cubes': [_cube(lamp, [2, 1, 2], faces)]})
        visibility[name] = cond
    geo = {'format_version': '1.21.0', 'minecraft:geometry': [{
        'description': {'identifier': 'geometry.okw_charging_station', 'texture_width': 32, 'texture_height': 32,
                        'visible_bounds_width': 2, 'visible_bounds_height': 2, 'visible_bounds_offset': [0, 0.5, 0]},
        # the inventory icon (minecraft:item_visual): the engine's full-block pose
        'item_display_transforms': {'gui': {'rotation': [30, 225, 0], 'translation': [0, 0, 0], 'scale': [0.625, 0.625, 0.625],
                                            'fit_to_frame': False}},
        'bones': bones}]}
    return geo, visibility


# The lamp while charging: a flipbook pulsing dark -> mid green and back (owner 2026-12-13: "the pulsing would help").
LAMP_TEXTURE = 'blocks/okw_station_lamp'
LAMP_STEPS = (1, 2, 3, 3)  # green ramp step of frames 0..3; the flipbook plays 0 1 2 3 2 1


def lamp_texture():
    img = Image.new('RGBA', (16, 16 * len(LAMP_STEPS)))
    for k, step in enumerate(LAMP_STEPS):
        for y in range(16):
            for x in range(16):
                rim = x in (0, 15) or y in (0, 15)
                img.putpixel((x, 16 * k + y), _ramp('green', step - 1 if rim else step))
    return img


FLIPBOOK = [{'flipbook_texture': f'textures/{LAMP_TEXTURE}', 'atlas_tile': 'okw_station_lamp', 'ticks_per_frame': 4,
             'frames': [0, 1, 2, 3, 2, 1], 'blend_frames': True}]
TERRAIN = {'resource_pack_name': 'overkill_weapons_rp', 'texture_name': 'atlas.terrain', 'padding': 8, 'num_mip_levels': 4,
           'texture_data': {'okw_charging_station': {'textures': f'textures/{STATION_TEXTURE}'},
                            'okw_station_lamp': {'textures': f'textures/{LAMP_TEXTURE}'}}}


def station_block():
    """BP blocks/charging_station.json. Custom components: okw:charging_station (use, break) on every state;
    okw:station_charger (onTick) only beside its minecraft:tick in the charging states, where the base one is repeated
    (a permutation's custom components replace the base list)."""
    _, visibility = station_geometry()
    face, card = "q.block_state('minecraft:block_face')", "q.block_state('minecraft:cardinal_direction')"
    gun, bar = "q.block_state('okw:gun')", "q.block_state('okw:bar')"
    materials = {'*': {'texture': 'okw_charging_station', 'render_method': 'opaque'},
                 'lamp': {'texture': 'okw_station_lamp', 'render_method': 'opaque'}}
    perms = []
    for cardinal, yaw in (('east', 0), ('north', 90), ('west', 180), ('south', -90)):
        perms.append({'condition': f"{face} == 'up' && {card} == '{cardinal}'", 'components': {'minecraft:transformation': {'rotation': [0, yaw, 0]}}})
        perms.append({'condition': f"{face} == 'down' && {card} == '{cardinal}'", 'components': {'minecraft:transformation': {'rotation': [180, yaw, 0]}}})
    for side, rotation in (('south', [90, 0, 0]), ('north', [90, 180, 0]), ('east', [90, 90, 0]), ('west', [90, -90, 0])):
        perms.append({'condition': f"{face} == '{side}'", 'components': {'minecraft:transformation': {'rotation': rotation}}})
    perms.append({'condition': f'{gun} && {bar} < 5', 'components': {
        'minecraft:tick': {'interval_range': [240, 240], 'looping': True}, 'okw:station_charger': {}, 'okw:charging_station': {},
        'minecraft:light_emission': 3}})
    perms.append({'condition': f'{bar} == 5', 'components': {'minecraft:light_emission': 7}})
    shown = {bone: bone in ('gun', 'bore_full', 'lamp_full') or bone.endswith('_on') for bone in visibility}
    return {'format_version': '1.26.70', 'minecraft:block': {
        'description': {'identifier': 'okw:charging_station', 'menu_category': {'category': 'items'},
                        'states': {'okw:gun': [False, True], 'okw:bar': [0, 1, 2, 3, 4, 5], 'okw:rest': [0, 1, 2, 3]},
                        'traits': {'minecraft:placement_position': {'enabled_states': ['minecraft:block_face']},
                                   'minecraft:placement_direction': {'enabled_states': ['minecraft:cardinal_direction']}}},
        'components': {
            'okw:charging_station': {},
            'minecraft:tags': ['minecraft:is_pickaxe_item_destructible'],
            'minecraft:destructible_by_mining': {'base_time_to_destroy': 5},
            'minecraft:destructible_by_explosion': {'explosion_resistance': 6},
            'minecraft:flammable': False,
            'minecraft:movable': {'movement_type': 'immovable'},
            'minecraft:liquid_detection': {'detection_rules': [{'liquid_type': 'water', 'can_contain_liquid': False, 'on_liquid_touches': 'blocking'}]},
            'minecraft:map_color': '#4a535e',
            'minecraft:sound': {'sound': 'iron'},
            'minecraft:geometry': {'identifier': 'geometry.okw_charging_station', 'bone_visibility': visibility},
            'minecraft:material_instances': materials,
            'minecraft:light_dampening': 0,
            # Inventory icon: upright (the placed default state is block_face 'down', upside down) and holding a full gun.
            'minecraft:item_visual': {'geometry': {'identifier': 'geometry.okw_charging_station', 'bone_visibility': shown},
                                      'material_instances': materials},
        },
        'permutations': perms}}


# ----------------------------------------------------------------------------------------------------------- review
VANILLA = mw.VANILLA
REFS = ['vanilla_1.21.90/textures/items/crossbow_standby.png', 'vanilla_1.21.90/textures/items/spyglass.png',
        'vanilla_1.21.90/textures/items/iron_ingot.png']


def review(out_dir):
    frames = [held_frame(f).image() for f in range(FRAMES)]
    ic = build_icon()
    grip = held_grip()
    W = 900
    sheet = Image.new('RGBA', (W, 360), (225, 225, 225, 255))
    d = ImageDraw.Draw(sheet)
    d.text((6, 4), f'railgun: icon 1x/2x slot+hotbar, 8x; vanilla refs; held frames 0/4/8 at 6x; in-hand mock (grip {grip})',
           fill=(0, 0, 0, 255))
    y = 20
    sheet.alpha_composite(mw._on(ic, 1, mw.SLOT), (6, y))
    sheet.alpha_composite(mw._on(ic, 2, mw.SLOT), (6, y + 24))
    sheet.alpha_composite(mw._on(ic, 2, mw.HOTBAR), (6, y + 64))
    sheet.alpha_composite(mw._on(ic, 8, mw.LIGHT), (50, y))
    for k, ref in enumerate(REFS):
        sheet.alpha_composite(mw._on(Image.open(VANILLA / ref).convert('RGBA'), 2, mw.SLOT), (6 + 40 * k, y + 110))
    x = 190
    for f in (0, 4, 8):
        sheet.alpha_composite(mw._on(frames[f], 6, (40, 40, 48, 255), 0), (x, y))
        x += 32 * 6 + 6
    sheet.alpha_composite(mw.in_hand_mock(frames[8], grip, scale=2), (x - 6, y + 200 - 128))
    out = out_dir / 'railgun_review.png'
    sheet.save(out)
    seq = [mw._on(f, 6, (40, 40, 48, 255), 4).convert('P') for f in frames] + [mw._on(frames[8], 6, (40, 40, 48, 255), 4).convert('P')] * 4
    seq[0].save(out_dir / 'railgun_charge.gif', save_all=True, append_images=seq[1:], duration=[250] * FRAMES + [250] * 4, loop=0)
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
    build_icon().save(TEXTURES / 'railgun.png')
    (TEXTURES / 'attachables').mkdir(exist_ok=True)
    for f in range(FRAMES):
        held_frame(f).image().save(TEXTURES / f'attachables/railgun_charge_{f}.png')
    (TEXTURES / 'particle').mkdir(exist_ok=True)
    particle_sheet().save(TEXTURES / f'{PARTICLE}.png')
    (TEXTURES / 'blocks').mkdir(exist_ok=True)
    station_texture().save(TEXTURES / f'{STATION_TEXTURE}.png')
    geo, _ = station_geometry()
    model = ROOT / 'overkill_weapons_rp/models/blocks/okw_charging_station.geo.json'
    model.parent.mkdir(parents=True, exist_ok=True)
    model.write_text(json.dumps(geo, indent=2) + '\n', encoding='utf-8', newline='\n')
    lamp_texture().save(TEXTURES / f'{LAMP_TEXTURE}.png')
    for path, data, indent in ((TEXTURES / 'flipbook_textures.json', FLIPBOOK, 2), (TEXTURES / 'terrain_texture.json', TERRAIN, 4),
                               (ROOT / 'overkill_weapons_bp/blocks/charging_station.json', station_block(), 4)):
        path.write_text(json.dumps(data, indent=indent) + '\n', encoding='utf-8', newline='\n')
    print('railgun.png, attachables/railgun_charge_0..8.png, particle/okw_rail.png, blocks/okw_charging_station.png and its model written; grip texel',
          held_grip())
    return 0


if __name__ == '__main__':
    sys.exit(main())
