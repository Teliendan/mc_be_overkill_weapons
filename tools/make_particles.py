"""Generate the particle textures of the Flamethrower and the Chainsaw. Run from any directory:
    python -B tools/make_particles.py
Writes overkill_weapons_rp/textures/teliendan/overkill_weapons/particle/okw_flame.png and okw_sawdust.png (then the PBR sets, see
docs/GRAPHICS_TASKS.md). Edit this script, never the PNGs.

okw_flame.png: 16 x 64, a flipbook of 4 frames of 16 x 16 stacked top to bottom (particles/flame_jet.json,
size_UV 16 x 16, step_UV 0 x 16, max_frame 4, stretch_to_lifetime): a white-yellow hot core, an orange tongue, a
deep-orange wisp with holes, a sparse red ember puff. Each frame is a ragged round blob (deterministic hash noise on
the rim, alpha thinning at the edge), brighter and denser early in a particle's life, hollower and darker late.
Original art, nothing copied from the Starstone flame jet.

okw_sawdust.png: 16 x 8, two rows of four 4 x 4 sprites (particles/sawdust.json picks one per particle with
particle_random_1; row 0 wood chips in four tones, row 1 bright sparks, taken with a one-in-five chance).
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'overkill_weapons_rp' / 'textures' / 'teliendan' / 'overkill_weapons' / 'particle'

FRAME = 16
FRAMES = 4

# Ramps run light -> dark. Hue shifts toward red as the heat drops.
HOT = ['#fff7d0', '#ffe27a', '#ffc23a', '#ff9a1f', '#f06a14', '#c63d10', '#7a2310']


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def noise(x, y, frame, salt=0):
    """Deterministic value in [-1, 1] for a texel (an integer hash; no random module so reruns are byte-identical)."""
    n = (x * 374761393 + y * 668265263 + frame * 2147483647 + salt * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n ^= n >> 16
    return (n % 2001) / 1000.0 - 1.0


# Per frame: blob radius (texels), ramp index range used from centre to rim, fraction of texels punched out (holes),
# rim alpha. Later frames are bigger, redder and hollower.
SPECS = [
    {'radius': 5.0, 'ramp': (0, 3), 'holes': 0.00, 'rim': 215},
    {'radius': 6.0, 'ramp': (1, 4), 'holes': 0.05, 'rim': 190},
    {'radius': 6.8, 'ramp': (3, 5), 'holes': 0.18, 'rim': 150},
    {'radius': 7.4, 'ramp': (4, 6), 'holes': 0.42, 'rim': 105},
]


def flame_frame(index):
    spec = SPECS[index]
    img = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
    centre = (FRAME - 1) / 2.0
    lo, hi = spec['ramp']
    for y in range(FRAME):
        for x in range(FRAME):
            # a flame is taller than wide: stretch the distance horizontally, lean the tip upward
            dx = (x - centre) / 0.9
            dy = (y - centre) * (0.85 if y < centre else 1.1)
            d = (dx * dx + dy * dy) ** 0.5 / spec['radius']
            d += noise(x, y, index) * 0.16
            if d >= 1.0:
                continue
            if index >= 2 and noise(x, y, index, 7) * 0.5 + 0.5 < spec['holes'] * (0.4 + d):
                continue  # ember holes, more at the rim
            t = max(0.0, d)
            step = lo + int(t * (hi - lo + 1))
            colour = rgb(HOT[min(step, hi)])
            alpha = 255 if d < 0.62 else int(spec['rim'] + (255 - spec['rim']) * (1.0 - d) / 0.38)
            img.putpixel((x, y), colour + (min(alpha, 255),))
    return img


def flame_sheet():
    sheet = Image.new('RGBA', (FRAME, FRAME * FRAMES), (0, 0, 0, 0))
    for i in range(FRAMES):
        sheet.paste(flame_frame(i), (0, i * FRAME))
    return sheet


# Sawdust: '.' empty, digits = ramp step. Chips are ragged little blocks, sparks are plus / dot shapes.
CHIP_TONES = ['#d9b77e', '#c8a26a', '#a67c47', '#7a5530']
CHIPS = [
    ['.11.', '1221', '1221', '.1..'],
    ['..1.', '.121', '1221', '.11.'],
    ['.11.', '1211', '.12.', '..1.'],
    ['1.1.', '.221', '.121', '..1.'],
]
SPARK_TONES = ['#ffffff', '#fff3b0', '#ffd24a', '#ff9a2a']
SPARKS = [
    ['.1..', '1221', '.1..', '....'],
    ['....', '.11.', '.12.', '..3.'],
    ['..1.', '.121', '..1.', '....'],
    ['....', '.2..', '.32.', '.3..'],
]


def sprite(img, ox, oy, rows, tones):
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != '.':
                img.putpixel((ox + x, oy + y), rgb(tones[int(ch)]) + (255,))


def sawdust_sheet():
    img = Image.new('RGBA', (16, 8), (0, 0, 0, 0))
    for i in range(4):
        sprite(img, i * 4, 0, CHIPS[i], CHIP_TONES)
        sprite(img, i * 4, 4, SPARKS[i], SPARK_TONES)
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    flame = flame_sheet()
    assert flame.size == (FRAME, FRAME * FRAMES)
    for i in range(FRAMES):  # every frame must hold visible texels
        box = flame.crop((0, i * FRAME, FRAME, (i + 1) * FRAME))
        assert box.getchannel('A').getbbox(), f'flame frame {i} is empty'
    flame.save(OUT / 'okw_flame.png')
    sawdust_sheet().save(OUT / 'okw_sawdust.png')
    print('wrote okw_flame.png (16x64, 4 frames) and okw_sawdust.png (16x8)')


if __name__ == '__main__':
    main()
