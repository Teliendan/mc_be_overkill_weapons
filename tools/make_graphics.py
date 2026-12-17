"""Generate the 16x16 grenade sprites: the item icon (grenade.png) and the thrown projectile (grenade_thrown.png).
Run from any directory.

Design (owner pick "olive-frag", 2026-12-03): a round olive body shaded by rule with no black outline (rim = the ramp's
darkest step on the shadow side, one step lighter on the lit side, as vanilla egg and slimeball), frag relief in the
body's own ramp (two latitude grooves that dip in the middle, staggered short notches), a steel fuse cap on a brass
collar, the spoon arching over the right shoulder and down the side (the grenade cue), a pull ring joined by a pin.
Thrown (owner, 2026-12-05): the flying grenade has pulled its pin and dropped its spoon, so its sprite keeps only the
cap and collar (THROWN_PARTS); the item in hand and in the inventory keeps both.
Pack icons: tools/make_pack_icon.py. After a change here rebuild the PBR map (docs/GRAPHICS_TASKS.md).
"""
import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]

# Ramps run dark -> light; index 0 is the shadow-side rim. Hue shifts: olive blue-green -> yellow, steel blue-violet ->
# warm cream, brass brown-red -> yellow.
OLIVE = ['#252e24', '#3b4a2f', '#566637', '#778640', '#9da653', '#c8c77c']
STEEL = ['#2b2e3a', '#525866', '#858b94', '#b9bdbc', '#e6e5da']
BRASS = ['#4a2c17', '#7c5124', '#b0822f', '#dcb64a', '#f4e08a']
LIGHT = (-0.52, -0.62, 0.59)  # top-left, toward the viewer

BODY_ROWS = [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.....######.....',
    '....########....',
    '...##########...',
    '...##########...',
    '...##########...',
    '...##########...',
    '...##########...',
    '....########....',
    '.....######.....',
    '................',
]
BODY_CENTRE, BODY_RADIUS = (8.0, 10.0), (5.0, 5.0)  # the ellipsoid that gives the body its normals
SPECULAR = [(5, 8)]

# Parts over the body. Digits = steel ramp step, letters = brass ramp step (a = 0 ... e = 4), '.' = nothing.
# Ring upper left, pin (0) into the cap, cap 4x3, collar band (row 5), spoon over the right shoulder and down the side.
PARTS = [
    '................',
    '..43............',
    '.4..3.34433.....',
    '.3..012332.4....',
    '..10..1221.3....',
    '......bdcb.3....',
    '...........3....',
    '............3...',
    '.............3..',
    '.............3..',
    '.............1..',
    '.............0..',
    '................',
    '................',
    '................',
    '................',
]

# The thrown grenade: PARTS without the ring, the pin and the spoon (cap and collar only).
THROWN_PARTS = [
    '................',
    '................',
    '......3443......',
    '......2332......',
    '......1221......',
    '......bdcb......',
] + ['................'] * 10

# Frag relief: two latitude grooves dipping in the middle, short vertical notches staggered band to band.
GROOVES = [(3, 8), (12, 8)] + [(x, 9) for x in range(4, 12)] + [(3, 11), (12, 11)] + [(x, 12) for x in range(4, 12)]
NOTCHES = [(8, 7), (8, 8), (6, 10), (6, 11), (10, 10), (8, 13)]
SHARES = (0.22, 0.38, 0.28)  # interior texels ranked by light into ramp steps 4 / 3 / 2, the rest 1


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def body():
    """{(x, y): colour}: ellipsoid normal dotted with LIGHT, ranked into the ramp by SHARES; grooves two steps darker
    (never the rim colour) with a lit lip below them where the surface faces the light; notches one step darker and
    no lip (lips beside notches paired the segments into 'eyes'); rim darkest on the shadow side."""
    mask = {(x, y) for y, row in enumerate(BODY_ROWS) for x, ch in enumerate(row) if ch == '#'}
    (cx, cy), (rx, ry) = BODY_CENTRE, BODY_RADIUS
    n = math.sqrt(sum(c * c for c in LIGHT))
    light = tuple(c / n for c in LIGHT)
    lum = {}
    for x, y in mask:
        nx, ny = (x + .5 - cx) / rx, (y + .5 - cy) / ry
        nz = math.sqrt(max(0.0, 1 - nx * nx - ny * ny))
        lum[x, y] = nx * light[0] + ny * light[1] + nz * light[2]
    order = sorted(mask, key=lambda p: -lum[p])
    cut = [round(len(order) * SHARES[0]), round(len(order) * (SHARES[0] + SHARES[1])), round(len(order) * sum(SHARES))]
    base = {p: 4 if i < cut[0] else 3 if i < cut[1] else 2 if i < cut[2] else 1 for i, p in enumerate(order)}
    step = dict(base)
    grooves, notches = set(GROOVES) & mask, set(NOTCHES) & mask
    for p in grooves:
        step[p] = max(1, base[p] - 2)
    for p in notches:
        step[p] = max(1, base[p] - 1)
    for x, y in mask:
        if (x, y - 1) in grooves and (x, y) not in grooves | notches and base[x, y] >= 3:
            step[x, y] = min(4, base[x, y] + 1)
    for x, y in mask:
        if any((x + dx, y + dy) not in mask for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            nx, ny = (x + .5 - cx) / rx, (y + .5 - cy) / ry
            step[x, y] = 1 if (0.75 * nx + ny) < -0.35 else 0
    for p in SPECULAR:
        step[p] = 5
    return {p: rgb(OLIVE[i]) for p, i in step.items()}


def parts(rows=PARTS):
    key = {str(i): c for i, c in enumerate(STEEL)}
    key.update({ch: c for ch, c in zip('abcde', BRASS)})
    return {(x, y): rgb(key[ch]) for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != '.'}


def sprite(rows=PARTS):
    img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for layer in (body(), parts(rows)):
        for (x, y), c in layer.items():
            img.putpixel((x, y), c + (255,))
    assert set(img.getchannel('A').tobytes()) == {0, 255}
    return img


if __name__ == '__main__':
    sprite().save(ROOT / 'overkill_weapons_rp/textures/teliendan/overkill_weapons/grenade.png')
    sprite(THROWN_PARTS).save(ROOT / 'overkill_weapons_rp/textures/teliendan/overkill_weapons/grenade_thrown.png')
    print('Generated the 16x16 item and thrown-projectile textures. Pack icons: tools/make_pack_icon.py')
