"""Owner in game 2026-12-05 (1.26.65): first solve (15.6, 62.9, -118.4) sits about one bar width below the crosshair.
Measure the bar's apparent width at the tip, calibrate the camera height to that observation, re-solve one bar width higher
with left/right kept."""
import sys
import numpy as np
sys.path.insert(0, '.')
from fk import chain, FP_ARM
from tip_fp import HAND, GEO, GRIP, screen
from solve_tip_fp import solve

FIRST = (15.6, 62.9, -118.4)

def pt(rot, u, v, cam_y):
    off = np.array([u - GRIP[0], 0.0, v - GRIP[1]])
    return HAND + chain(FP_ARM, rot, GEO) @ off - np.array([0, cam_y, 0])

# bar edges across the blade a few texels behind the flat end: row 9 spans x 19..25 (pixel edges 19 and 26)
# axis direction (23.5,-25)/34.3; the perpendicular through the bar centre (22.5, 9.5)
ax = np.array([23.5, -25.0]); ax /= np.linalg.norm(ax)
perp = np.array([ax[1], -ax[0]])  # in-plane, across the blade
# perpendicular half width: horizontal span 7.5 texels * sin(axis angle)
half = 7.5 * abs(ax[1]) / 2
print(f'bar width across the blade {2*half:.2f} texels')
for cy in (24.0, 25.92, 25.92 / 0.9375):
    c = np.array([22.5, 9.5])
    a = pt(FIRST, *(c + half * perp), cy); b = pt(FIRST, *(c - half * perp), cy)
    sa, sb = np.array(screen(a)), np.array(screen(b))
    print(f'cam {cy:5.2f}: edge a {sa.round(2)} edge b {sb.round(2)} apparent width {np.linalg.norm(sa-sb):.2f} deg')

# calibrate: camera height at which FIRST's tip sits one bar width (7.2 deg) below its intended -0.8
from tip_fp import tip_cam, fmt
from scipy.optimize import brentq
W = 7.2
cy = brentq(lambda c: screen(tip_cam(FIRST, cam_y=c))[1] - (-0.8 - W), 20, 40)
print(f'calibrated camera y {cy:.2f} model px; FIRST tip {fmt(FIRST, cam_y=cy)}')
rot, ang = solve((1.2, -0.8), cam_y=cy)
rr = tuple(round(float(v), 1) for v in rot)
print('new rotation', rr, f'turned {ang:.1f} deg from the 2026-12-04 pose')
for c in (24.0, 25.92 / 0.9375, cy):
    print(f'  cam {c:5.2f}: FIRST {fmt(FIRST, cam_y=c)} | NEW {fmt(rr, cam_y=c)}')
d = np.array(screen(tip_cam(rr, cam_y=cy))) - np.array(screen(tip_cam(FIRST, cam_y=cy)))
print('screen shift NEW - FIRST (calibrated cam):', d.round(2))
