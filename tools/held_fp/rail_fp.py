"""Railgun muzzle beside the crosshair in first person while charging (owner requests 2026-12-13).
Same model as the chainsaw (tip_fp.py, solve_tip_fp.py) with the camera height calibrated by lift_fp.py (30.02 model px,
the chainsaw pose the owner accepted 2026-12-05). Railgun held frames (design D, scope): grip texel (11, 29), muzzle end
(29, 3.5): the emitter cells (28, 3) and (28, 4).

Measured correction (owner screenshot 2026-12-13, Bedrock 1.26.70, round 3 pose 9.4, 57.7, -120.9, charged and zoomed):
the emitter sat about 2.8 deg right and 4.2 deg ABOVE the crosshair where this model says 3.5 right, 1.0 below
(scale from the bore texels: 4 columns = 3.9 deg in the model, about 48 screen px). So in game the railgun sits about
0.7 deg left and 5.2 deg higher than the model. Cause unknown (the chainsaw calibration has no zoom; the railgun zooms
to FOV 50); the offset is applied as measured. Owner wants the bore's end at the crosshair height with space to its
right: real target 5 deg right, 0 up."""
import sys
import numpy as np
sys.path.insert(0, '.')
import tip_fp
import solve_tip_fp as st

CAM_Y = 30.02
GRIP = (11.0, 29.0)
MUZZLE = (29.0, 3.5)
CURRENT = (9.4, 57.7, -120.9)   # round 3 pose
OFFSET = (-0.7, 5.2)            # in game minus model, deg right / up (measured, see above)
REAL_TARGET = (5.0, 0.0)        # deg right, up of the crosshair, in game
TARGET = (REAL_TARGET[0] - OFFSET[0], REAL_TARGET[1] - OFFSET[1])

off = np.array([MUZZLE[0] - GRIP[0], 0.0, MUZZLE[1] - GRIP[1]])
tip_fp.TIP_OFF = off
st.TIP_OFF = off
st.L = np.linalg.norm(off)
st.OLD_USE = CURRENT
print('current pose (model):', tip_fp.fmt(CURRENT, cam_y=CAM_Y))
rot, ang = st.solve(TARGET, cam_y=CAM_Y)
rr = tuple(round(float(v), 1) for v in rot)
print('railgun in-use rotation', rr, f'(muzzle direction turned {ang:.1f} deg)')
print('new pose (model):    ', tip_fp.fmt(rr, cam_y=CAM_Y), '-> in game about', REAL_TARGET)
