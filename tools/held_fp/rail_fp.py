"""Railgun muzzle on the crosshair in first person while charging (owner request 2026-12-13).
Same model as the chainsaw (tip_fp.py, solve_tip_fp.py) with the camera height calibrated by lift_fp.py (30.02 model px,
the chainsaw pose the owner accepted 2026-12-05). Railgun held frames: grip texel (11, 29), muzzle end (31, 1.5)."""
import sys
import numpy as np
sys.path.insert(0, '.')
import tip_fp
import solve_tip_fp as st

CAM_Y = 30.02
GRIP = (11.0, 29.0)
MUZZLE = (31.0, 1.5)
CURRENT = (3.7, 58.4, -120.9)   # the chainsaw's in-use pose the railgun copied

off = np.array([MUZZLE[0] - GRIP[0], 0.0, MUZZLE[1] - GRIP[1]])
tip_fp.TIP_OFF = off
st.TIP_OFF = off
st.L = np.linalg.norm(off)
st.OLD_USE = CURRENT
print('current pose:', tip_fp.fmt(CURRENT, cam_y=CAM_Y))
rot, ang = st.solve((1.2, -0.8), cam_y=CAM_Y)
rr = tuple(round(float(v), 1) for v in rot)
print('railgun in-use rotation', rr, f'(muzzle direction turned {ang:.1f} deg)')
print('new pose:    ', tip_fp.fmt(rr, cam_y=CAM_Y))
