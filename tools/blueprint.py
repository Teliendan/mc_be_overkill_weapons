"""Blueprint drawings of the Weapons Manual (make_manual.py), from the same design grids the item art is painted from.

Weapons with a side view: `render`, one renderer, fixed rules, no per-weapon tuning (owner accepted). The Flamethrower
has only a 16x16 grid, too coarse for a drawing, so `flamethrower_grid` draws the same gun at 32x32. The Grenade and the
Fuel Can are front views drawn from their 16x16 icons (`render_front`), the Charging Station from its model (`station`).
Review: tools/manual_review.py pictures.

Rules of `render`. Input: a weapon's side-view grid (the same rows its icon generator
paints; the 32x32 held grid when the weapon has one, else the 16x16 icon grid) and the generator's SIDE_KEY.
Grid terms: row r runs across the weapon (top to bottom), column i along it (rear to muzzle).

Rules, in order:
 1. A cell's material class is its SIDE_KEY ramp; '.' and '~' are empty. Glow overlays are not drawn.
 2. Centre line: the weighted middle row of the front quarter of the weapon (its business end), snapped to half a
    row, so it runs through a bore or a bar, not along one asymmetric edge column.
 3. Joints: an empty cell between two parts in the same column, one row apart at 32x32 (half a 16x16 row), is filled.
    The texture's derived rim closes such gaps (scope mounts, parts on a rail), so a blueprint that leaves them open
    shows the parts floating. Small enclosed gaps (up to HOLE_MAX cells at 32x32, not reaching the grid edge) are
    filled too. '~' cells are the designer's intended holes and stay open.
    A filled cell joins the body (the part on its side of the centre line) and draws a dim seam toward the part
    beyond it: the closed row reads as a mount rail and a scope keeps its own outline, sitting on it.
 4. Islands smaller than ISLAND_MIN cells (8-connected) are dropped: specks read as noise.
 5. Pose: the item icon's diagonal (grip bottom-left, muzzle top-right), as make_weapon_icons.side_view maps it:
    row r -> b = size/2 + r, column i -> u = i - size/2; point (u, b) -> pixel (cu*u + cb*b, cb*b - cu*u) with whole
    cu, cb (pixels per column and per row). Every edge is a 45-degree line, every corner lands on a pixel and every
    line is a clean 1:1 staircase. cb/cu is a row's thickness against a column's length (the icon uses 1/2).
 6. Lines: the silhouette bright, a change of material and a seam dim, a light fill inside, the centre line dash-dot
    a little past both ends. No dimension lines: they cost picture space the text needs.
 7. Scale: fixed pixels per column and per row (one physical scale for every weapon); a 16x16 grid doubles both.
    The UI draws the image 1:1 (one texture pixel per UI unit), which keeps the staircases crisp at any GUI scale.
"""
import sys
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_graphics as mg  # noqa: E402
import make_railgun as mr  # noqa: E402  (extends make_weapon_icons' ramps and SIDE_KEY)
import make_launcher as ml  # noqa: E402  (adds the olive and breeze keys)

mw = mr.mw

LINE = (223, 241, 255, 255)
LINE_MAT = (150, 196, 238, 215)
LINE_AXIS = (111, 168, 224, 230)
FILL = (223, 241, 255, 52)

HOLE_MAX = 6  # cells at 32x32 (a 16x16 grid: 6 / 4 -> 1)
ISLAND_MIN = 3


def material(ch, key):
    return key[ch][0] if ch in key else "steel"


def centre_row(cells):
    """Rule 2: weighted middle (in row units, a cell's centre is r + 0.5) of the front quarter, snapped to 0.5."""
    i0, i1 = min(i for _, i in cells), max(i for _, i in cells)
    start = i1 - (i1 - i0 + 1) // 4 + 1
    front = [r + 0.5 for r, i in cells if i >= start]
    return round(sum(front) / len(front) * 2) / 2


def classes(grid, key, size):
    """Rules 1-4: ({(r, i): class}, seams {frozenset of two cells}, centre line row)."""
    rows, cols = len(grid), max(len(r) for r in grid)
    orig, holes = {}, set()
    for r, row in enumerate(grid):
        for i, ch in enumerate(row):
            if ch == "~":
                holes.add((r, i))
            elif ch != ".":
                orig[r, i] = material(ch, key)
    axis = centre_row(orig)

    def far_and_body(r):
        """(step to the far side, step to the body side) for a cell in row r."""
        return (-1, 1) if r + 0.5 < axis else (1, -1)

    filled = set()
    # rule 3a: one-row joints across the weapon (only on a 32x32 grid: a 16x16 row is twice as thick)
    if size >= 32:
        for r in range(1, rows - 1):
            for i in range(cols):
                if (r, i) not in orig and (r, i) not in holes and (r - 1, i) in orig and (r + 1, i) in orig:
                    filled.add((r, i))
    # rule 3b: small enclosed gaps
    hole_max = max(1, HOLE_MAX * size * size // (32 * 32))
    solid = set(orig) | filled
    seen = set()
    for r in range(rows):
        for i in range(cols):
            if (r, i) in solid or (r, i) in holes or (r, i) in seen:
                continue
            region, edge, queue = [], False, deque([(r, i)])
            seen.add((r, i))
            while queue:
                a, b = queue.popleft()
                region.append((a, b))
                for na, nb in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                    if not (0 <= na < rows and 0 <= nb < cols):
                        edge = True
                    elif (na, nb) not in solid and (na, nb) not in holes and (na, nb) not in seen:
                        seen.add((na, nb))
                        queue.append((na, nb))
            if not edge and len(region) <= hole_max:
                filled.update(region)
    # a filled cell joins the nearest original part on its body side; seam toward the part beyond
    cell = dict(orig)
    seams = set()
    for r, i in filled:
        far, body = far_and_body(r)
        k = r + body
        while (k, i) in filled:
            k += body
        if (k, i) in orig:
            cell[r, i] = orig[k, i]
        else:  # nothing on the body side: the material around it
            around = [orig[n] for n in ((r, i - 1), (r, i + 1), (r - 1, i), (r + 1, i)) if n in orig]
            cell[r, i] = max(sorted(set(around)), key=around.count) if around else "steel"
        if (r + far, i) in orig:
            seams.add(frozenset(((r, i), (r + far, i))))
    # rule 4: specks
    left = set(cell)
    while left:
        start = left.pop()
        comp, queue = [start], deque([start])
        while queue:
            a, b = queue.popleft()
            for da in (-1, 0, 1):
                for db in (-1, 0, 1):
                    n = (a + da, b + db)
                    if n in left:
                        left.discard(n)
                        comp.append(n)
                        queue.append(n)
        if len(comp) < ISLAND_MIN:
            for c in comp:
                del cell[c]
    return cell, seams, axis


def render(grid, key, size, cu=3, cb=2):
    """Rules 5-7: the blueprint image (transparent background, cropped to the drawing)."""
    cell, seams, axis = classes(grid, key, size)
    k = 32 // size
    cu, cb = cu * k, cb * k
    half = size // 2
    us = [i - half for _, i in cell]
    u0, u1 = min(us), max(us) + 1
    axis_b = half + axis
    over = 0.75  # centre line past both ends, in columns

    def raw(u, b):
        return cu * u + cb * b, cb * b - cu * u

    corners = [raw(i - half + du, half + r + db) for r, i in cell for du in (0, 1) for db in (0, 1)]
    corners += [raw(u0 - over, axis_b), raw(u1 + over, axis_b)]
    mx = min(x for x, _ in corners)
    my = min(y for _, y in corners)
    w = max(x for x, _ in corners) - mx + 1
    h = max(y for _, y in corners) - my + 1
    img = Image.new("RGBA", (int(w), int(h)), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def pt(u, b):
        x, y = raw(u, b)
        return (round(x - mx), round(y - my))

    for r, i in cell:
        u, b = i - half, half + r
        d.polygon([pt(u, b), pt(u + 1, b), pt(u + 1, b + 1), pt(u, b + 1)], fill=FILL)
    outline, inner = [], []
    for (r, i), me in cell.items():
        u, b = i - half, half + r
        for (dr, di), a, z in (((0, -1), (u, b), (u, b + 1)), ((0, 1), (u + 1, b), (u + 1, b + 1)),
                               ((-1, 0), (u, b), (u + 1, b)), ((1, 0), (u, b + 1), (u + 1, b + 1))):
            n = (r + dr, i + di)
            other = cell.get(n)
            if other is None:
                outline.append((pt(*a), pt(*z)))
            elif (dr, di) in ((0, 1), (1, 0)) and (other != me or frozenset(((r, i), n)) in seams):
                inner.append((pt(*a), pt(*z)))
    for a, z in inner:  # dim lines first: the silhouette always wins where they meet
        d.line([a, z], fill=LINE_MAT)
    for a, z in outline:
        d.line([a, z], fill=LINE)
    # dash-dot centre line (in column lengths): dash, gap, dot, gap
    pattern, u, n_ = (2.0, 0.5, 0.34, 0.5), u0 - over, 0
    while u < u1 + over:
        n = pattern[n_ % 4]
        if n_ % 2 == 0:
            d.line([pt(u, axis_b), pt(min(u + n, u1 + over), axis_b)], fill=LINE_AXIS)
        u += n
        n_ += 1
    return img.crop(img.getbbox())


def render_front(cells, marks=(), px=6):
    """A front view from icon texels: cells {(x, y): class}, `px` pixels a texel (a 16x16 grid column of `render`).
    Same lines as `render`: bright silhouette, dim line where the class changes, light fill, dash-dot vertical centre
    line. marks: dim polylines through texel centres (relief and stamped shapes one texel wide)."""
    xs, ys = [x for x, _ in cells], [y for _, y in cells]
    x0, y0, over = min(xs), min(ys), px
    img = Image.new("RGBA", ((max(xs) - x0 + 1) * px + 1, (max(ys) - y0 + 1) * px + 1 + 2 * over), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def at(x, y):
        return (x - x0) * px, (y - y0) * px + over
    for x, y in cells:
        d.rectangle([at(x, y), at(x + 1, y + 1)], fill=FILL)
    outline, inner = [], []
    for (x, y), me in cells.items():
        for (dx, dy), a, z in (((-1, 0), (x, y), (x, y + 1)), ((1, 0), (x + 1, y), (x + 1, y + 1)),
                               ((0, -1), (x, y), (x + 1, y)), ((0, 1), (x, y + 1), (x + 1, y + 1))):
            other = cells.get((x + dx, y + dy))
            if other is None:
                outline.append((at(*a), at(*z)))
            elif other != me:
                inner.append((at(*a), at(*z)))
    for a, z in inner:
        d.line([a, z], fill=LINE_MAT)
    for line in marks:
        d.line([(at(x, y)[0] + px // 2, at(x, y)[1] + px // 2) for x, y in line], fill=LINE_MAT)
    for a, z in outline:
        d.line([a, z], fill=LINE)
    body = [x for (x, _), me in cells.items() if me == "body"]
    cx, y, n = round(((min(body) + max(body) + 1) / 2 - x0) * px), 0, 0
    while y < img.height:
        step = (12, 3, 2, 3)[n % 4]
        if n % 2 == 0:
            d.line([cx, y, cx, min(y + step, img.height) - 1], fill=LINE_AXIS)
        y, n = y + step, n + 1
    return img


def grenade():
    """Body, steel (ring, cap, spoon) and brass collar of the item sprite; the frag relief as dim lines."""
    cells = {(x, y): "body" for y, row in enumerate(mg.BODY_ROWS) for x, ch in enumerate(row) if ch == "#"}
    cells.update({(x, y): "steel" if ch.isdigit() else "brass"
                  for y, row in enumerate(mg.PARTS) for x, ch in enumerate(row) if ch != "."})
    grooves = [[(3, 8), (4, 9), (11, 9), (12, 8)], [(3, 11), (4, 12), (11, 12), (12, 11)]]
    return render_front(cells, grooves + [[(6, 10), (6, 11)], [(10, 10), (10, 11)], [(8, 7), (8, 8)]])


def fuel_can():
    """Copper body and handle, iron cap; the stamped X as dim lines, the flame (painted on) left out."""
    icon = mw.fuel_can()
    cells = {p: "cap" if mat == "iron" else "body" for p, (mat, _) in icon.px.items()}
    return render_front(cells, [[(5, 6), (10, 11)], [(10, 6), (5, 11)]])


FLAME_KEY = {ch: (name, 0) for ch, name in (("R", "receiver"), ("B", "barrel"), ("C", "collar"), ("N", "nozzle"),
                                             ("G", "grip"), ("T", "tank"), ("V", "valve"), ("S", "band"))}


def flamethrower_grid():
    """The Flamethrower's side view at 32x32: receiver, barrel, flared nozzle, pistol grip with its trigger guard, and the
    round tank hanging on a valve. A row is 2/3 of a column, so the round tank is 9 rows by 6 columns."""
    cells = {}

    def part(ch, rows, cols):
        cells.update({(r, c): ch for r in range(rows[0], rows[1] + 1) for c in range(cols[0], cols[1] + 1)})
    part("R", (3, 7), (4, 4))          # rear cap
    part("R", (2, 8), (5, 12))
    part("B", (3, 6), (13, 20))
    part("C", (2, 7), (21, 22))
    part("N", (2, 7), (23, 23))        # the flare opens toward the muzzle
    part("N", (1, 8), (24, 25))
    part("N", (0, 9), (26, 26))
    for r, first in ((9, 7), (10, 7), (11, 6), (12, 6), (13, 6), (14, 5), (15, 5)):   # raked back
        part("G", (r, r), (first, first + 2))
    part("R", (9, 9), (10, 12))        # trigger guard: a loop in front of the grip
    part("~", (9, 10), (10, 11))
    part("R", (9, 11), (12, 12))
    part("R", (11, 11), (9, 12))
    part("V", (7, 8), (17, 18))
    for r, (a, b) in zip(range(9, 18), ((17, 18), (16, 19), (15, 20), (15, 20), (15, 20), (15, 20), (15, 20), (16, 19), (17, 18))):
        part("T", (r, r), (a, b))
    part("S", (13, 13), (15, 20))      # weld band
    return ["".join(cells.get((r, c), ".") for c in range(32)) for r in range(18)]


def station(px=6):
    """The Charging Station's display face: rim, plate, the gun laid on it, the lamp and the five charge segments."""
    n = 16 * px
    img = Image.new("RGBA", (n + 1, n + 1), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def box(gx, gz, w, h):
        """A box of the model seen from above the display (geometry x runs to the left)."""
        return [round((8 - gx - w) * px), round((gz + 8) * px), round((8 - gx) * px), round((gz + h + 8) * px)]
    d.rectangle([0, 0, n, n], fill=FILL, outline=LINE)
    d.rectangle([px, px, n - px, n - px], outline=LINE_MAT)
    for x, y in ((0, 0), (n, 0), (0, n), (n, n)):  # mitred rim corners
        d.line([x, y, x + (px if x == 0 else -px), y + (px if y == 0 else -px)], fill=LINE_MAT)
    gun = render(mr.held_grid(0), mw.SIDE_KEY, 32, cu=2, cb=1)
    img.alpha_composite(gun, ((n + 1 - gun.width) // 2, (n + 1 - gun.height) // 2))
    lamp = box(mr.LAMP_BOX[0], mr.LAMP_BOX[2], mr.LAMP_SIZE[0], mr.LAMP_SIZE[2])
    d.rectangle(lamp, fill=FILL, outline=LINE)
    _, _, z = mr.SEGMENT_BOX[0]   # the charge segments, evenly spaced and clear of the rim
    _, top, _, bottom = box(0, z, *mr.SEGMENT_SIZE[::2])
    for k in range(len(mr.SEGMENT_BOX)):
        right = n - px - 3 - 7 * k
        d.rectangle([right - 5, top - 2, right, bottom - 2], fill=FILL, outline=LINE)
    return img


DRAWINGS = {
    "grenade": grenade,
    "fuel_can": fuel_can,
    "flamethrower": lambda: render(flamethrower_grid(), FLAME_KEY, 32),
    "chainsaw": lambda: render(mw.chainsaw_grid(32), mw.SIDE_KEY, 32),
    "railgun": lambda: render(mr.held_grid(0), mw.SIDE_KEY, 32),
    "grenade_launcher": lambda: render(ml.held_grid("empty"), mw.SIDE_KEY, 32),
    "charging_station": station,
}
