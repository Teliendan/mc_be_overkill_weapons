"""Positional first-person model: where the chainsaw tip lands on screen (2026-12-05, game 1.26.65).
Frame = fk.py data frame (raw Bedrock geometry coords; first-person view: +z forward, +x right, +y up).
Chain (model px): body (identity in camera frame) -> rightArm pivot (-5,22,0) + empty_hand position (13.5,-10,12),
rotation FP_ARM -> rightItem pivot (-6,15,1) -> attachable rightitem rotation (about the grip) -> mesh GEO.
Camera: eye 1.62 blocks = 25.92 world px; player scale 0.9375 about the feet -> 27.65 model px (assumption).
Screen angles are FOV-independent: 0,0 = crosshair.
"""
import sys
import numpy as np
sys.path.insert(0, '.')
from fk import bed, chain, FP_ARM

GEO = (0, 45, 90)
GRIP = (2.0, 29.0)
TIP_TEXEL = (25.5, 4.0)          # centre of the bar's flat end (rows 4-5, x 23..27 of chainsaw_run_0.png)
TIP_OFF = np.array([TIP_TEXEL[0] - GRIP[0], 0.0, TIP_TEXEL[1] - GRIP[1]])
SHOULDER = np.array([-5 + 13.5, 22 - 10, 0 + 12.0])
HAND = SHOULDER + bed(FP_ARM) @ np.array([-1.0, -7.0, 1.0])


def tip_cam(rot, cam_y=25.92 / 0.9375, pos=(0, 0, 0), hand=HAND):
    # pos: rightitem animation position, taken in the arm frame (assumption: same axes as geometry data)
    h = hand + bed(FP_ARM) @ np.array(pos, float)
    return h + chain(FP_ARM, rot, GEO) @ TIP_OFF - np.array([0, cam_y, 0])


def screen(v):
    return np.degrees(np.arctan2(v[0], v[2])), np.degrees(np.arctan2(v[1], v[2]))


def fmt(rot, **kw):
    v = tip_cam(rot, **kw)
    r, u = screen(v)
    return f"right {r:+5.1f} up {u:+5.1f} deg, depth {v[2]:5.1f}"


if __name__ == '__main__':
    print('hand rel camera (model px)', HAND - np.array([0, 25.92 / 0.9375, 0]))
    for cy in (24.0, 25.92, 25.92 / 0.9375):
        print(f'--- camera y {cy:.2f} model px')
        for x in (16.5, 10.0, 8.0, 6.0, 5.0, 4.0, 2.0, 0.0):
            print(f'  x {x:5.1f}: tip {fmt((x, 57.1, -121.3), cam_y=cy)}')
