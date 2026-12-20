"""Build pack_icon.png for both Overkill Weapon Pack packs in the workspace house style (tools/render/pack_icon.py;
spec: .claude/skills/bedrock-art/references/pack-icons.md).

The subject is the Flamethrower firing (owner pick 2026-12-06, over V groups of all three weapons that read as a
tangle; since 2026-12-20 its 32x32 held sprite): the shipped texture drawn as the game holds an item (every opaque texel a 1x1x1 box, turned so its edge
shows) through the shared orthographic camera, and its real jet: the tel_overkill:flame_jet particle frames along the barrel
diagonal, growing, tinted and fading by the particle's own size, tint and flipbook rules, over a warm halo (the flame
emits light in game).

Run:  python -B mods/overkill_weapons/tools/make_pack_icon.py [--preview PATH] [--sheet PATH]
"""
import argparse
import math
import random
import sys
from pathlib import Path

from PIL import Image

MOD = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOD.parents[1] / 'tools' / 'render'))
import pack_icon as pi  # noqa: E402

PACKS = ('overkill_weapons_bp', 'overkill_weapons_rp')
RP = MOD / 'overkill_weapons_rp'
SPRITE = RP / 'textures/tel/overkill/attachables/flamethrower.png'   # the 32x32 held sprite
FLAME = RP / 'textures/tel/overkill/particle/okw_flame.png'   # 16 x 64: four 16 x 16 flipbook frames, young to old
NOZZLE = (30.0, 1.5)   # sprite texel at the igniter flame (x right, y down)
YAW = -28              # front turned to the lit (left) side; the right edge shows the item's thickness
SCALE = 6              # pixels per texel
JET = 18               # jet length shown, in texels along the barrel diagonal
PARTICLES = 16
SEED = 3
SHIFT = (-2, 2)        # screen offset of the item + jet box from the house-style centre
HALO = (255, 150, 40)


def particles(count=PARTICLES, length=JET, seed=SEED):
    """(distance along the jet, age 0..1, two sideways offsets): a steady emitter whose particles live until the
    jet's end, spreading a little as they age."""
    rnd = random.Random(seed)
    out = []
    for i in range(count):
        age = (i + rnd.uniform(0.1, 0.9)) / count
        spread = 0.6 + 2.2 * age
        out.append((age * length, age, rnd.uniform(-1, 1) * spread, rnd.uniform(-1, 1) * spread))
    return out


def blend(img, frame, cx, cy, size, tint):
    """One billboard: the frame scaled to `size` pixels (nearest, as the game samples), tinted, alpha-blended
    (particles_blend)."""
    size = max(2, round(size))
    f = frame.resize((size, size), Image.NEAREST)
    fp, ip = f.load(), img.load()
    r, g, b, a = tint
    x0, y0 = round(cx - size / 2), round(cy - size / 2)
    for y in range(size):
        for x in range(size):
            tr, tg, tb, ta = fp[x, y]
            X, Y = x0 + x, y0 + y
            if ta < 8 or not (0 <= X < pi.ICON and 0 <= Y < pi.ICON):
                continue
            k = ta / 255 * a
            br, bg, bb = ip[X, Y][:3]
            ip[X, Y] = (round(br + (tr * r - br) * k), round(bg + (tg * g - bg) * k), round(bb + (tb * b - bb) * k), 255)


def build():
    sprite = Image.open(SPRITE).convert('RGBA')
    x0, y0, x1, y1 = sprite.getbbox()
    w, h = x1 - x0, y1 - y0
    c, s = math.cos(math.radians(YAW)), math.sin(math.radians(YAW))
    turn = lambda p: (p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c)   # as pi.turned
    quads = pi.turned(pi.extruded_faces(sprite), YAW)
    # extruded_faces model space: x right centred on the sprite box, y up from its bottom, front toward +z
    nozzle = turn((NOZZLE[0] - x0 - w / 2, h - (NOZZLE[1] - y0), 0))
    d = turn((math.sqrt(0.5), math.sqrt(0.5), 0))
    along = lambda t: tuple(nozzle[i] + d[i] * t for i in range(3))
    camera = pi.Camera(0, SCALE).placed(pi.all_points(quads) + [along(JET)], centre_x=pi.ICON / 2 + SHIFT[0],
                                        centre_y=pi.ICON / 2 + 8 + SHIFT[1])
    img = pi.background(pi.ACCENTS['overkill_weapons'])
    mid = camera.project(along(JET * 0.45))
    pi.halo(img, mid[:2], HALO, JET * SCALE * 0.55)
    left, _, right, _ = camera.box(pi.all_points(quads))
    base = camera.project((0, 0, 0))
    pi.shadow_ellipse(img, base[0], base[1], (right - left) * 0.45, SCALE * 2.6)
    pi.Canvas(img).draw(quads, camera)
    frames = Image.open(FLAME).convert('RGBA')
    frames = [frames.crop((0, 16 * i, 16, 16 * i + 16)) for i in range(4)]
    # oldest (far, big, dark, fading) first, so the bright young core at the nozzle lies on top
    for dist, age, j1, j2 in sorted(particles(), key=lambda p: -p[0]):
        p = along(dist)
        sx, sy, _ = camera.project((p[0] - d[1] * j1, p[1] + d[0] * j1, p[2] + j2))
        size = (0.14 + 0.46 * age) * 16 * SCALE                        # flame_jet.json billboard size, in blocks
        tint = (1, 1 - 0.3 * age, 1 - 0.55 * age, 1 - min(1, max(0, (age - 0.7) / 0.3)))   # its tinting
        blend(img, frames[min(3, int(age * 4))], sx, sy, size, tint)
    pi.check(img)
    return img


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--preview', metavar='PATH', help='write only this file, not the packs')
    ap.add_argument('--sheet', metavar='PATH', help='also write a review sheet (256/64/32 px)')
    args = ap.parse_args()
    img = build()
    targets = [Path(args.preview)] if args.preview else [MOD / p / 'pack_icon.png' for p in PACKS]
    for t in targets:
        t.parent.mkdir(parents=True, exist_ok=True)
        img.convert('RGB').save(t)
        print('wrote', t)
    if args.sheet:
        print('wrote', pi.review_sheet([('Overkill Weapon Pack', img)], args.sheet))


if __name__ == '__main__':
    main()
