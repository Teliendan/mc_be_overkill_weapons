"""Build pack_icon.png for both Overkill Weapon Pack packs in the workspace house style (tools/render/pack_icon.py;
spec: .claude/skills/bedrock-art/references/pack-icons.md).

The subject is the shipped grenade texture drawn as the game holds an item: every opaque texel a 1x1x1 box, turned
so its edge shows, through the shared orthographic camera (pitch 30). When the pack gets more weapons, stand them in
a V under the same camera (Vending's group icon) instead of shrinking the grenade.

Run:  python -B mods/overkill_weapons/tools/make_pack_icon.py [--preview PATH] [--sheet PATH] [--sprite PNG]
"""
import argparse
import sys
from pathlib import Path

from PIL import Image

MOD = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOD.parents[1] / 'tools' / 'render'))
import pack_icon as pi  # noqa: E402

PACKS = ('overkill_weapons_bp', 'overkill_weapons_rp')
SPRITE = MOD / 'overkill_weapons_rp/textures/grenade.png'
YAW = -28     # front turned to the lit (left) side; the right edge shows the item's thickness
SCALE = 13    # pixels per texel: the grenade fills about 70 % of the icon


def build(sprite_path=SPRITE, yaw=YAW, scale=SCALE):
    sprite = Image.open(sprite_path).convert('RGBA')
    quads = pi.extruded_faces(sprite)
    camera = pi.Camera(yaw, scale).placed(pi.all_points(quads))
    img = pi.background(pi.ACCENTS['overkill_weapons'])
    left, _, right, _ = camera.box(pi.all_points(quads))
    base = camera.project((0, 0, 0))
    pi.shadow_ellipse(img, base[0], base[1], (right - left) * 0.42, scale * 1.4)
    pi.Canvas(img).draw(quads, camera)
    pi.check(img)
    return img


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--preview', metavar='PATH', help='write only this file, not the packs')
    ap.add_argument('--sheet', metavar='PATH', help='also write a review sheet (256/64/32 px)')
    ap.add_argument('--sprite', metavar='PNG', default=SPRITE, help='render another sprite (preview only)')
    args = ap.parse_args()
    if Path(args.sprite) != SPRITE and not args.preview:
        ap.error('--sprite needs --preview: the packs show the shipped texture')
    img = build(args.sprite)
    targets = [Path(args.preview)] if args.preview else [MOD / p / 'pack_icon.png' for p in PACKS]
    for t in targets:
        t.parent.mkdir(parents=True, exist_ok=True)
        img.convert('RGB').save(t)
        print('wrote', t)
    if args.sheet:
        print('wrote', pi.review_sheet([('Overkill Weapon Pack', img)], args.sheet))


if __name__ == '__main__':
    main()
