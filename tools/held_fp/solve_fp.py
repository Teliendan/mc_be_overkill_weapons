"""Solve the first-person rightitem rotation so the in-use pose points the tip at the crosshair."""
import sys
import numpy as np
sys.path.insert(0, '.')
from fk import bed, chain, show, FP_ARM, TP_HOLD, TIP, UP, NORMAL

GEO = (0, 45, 90)

def to_bedrock(R):
    # R = Rz(-c) Ry(b) Rx(-a); standard ZYX decomposition R = Rz(g) Ry(be) Rx(al)
    be = np.degrees(np.arcsin(-R[2, 0]))
    al = np.degrees(np.arctan2(R[2, 1], R[2, 2]))
    g = np.degrees(np.arctan2(R[1, 0], R[0, 0]))
    return (-al, be, -g)

def solve(d, c):
    d = np.array(d, float); d /= np.linalg.norm(d)
    c = np.array(c, float); c /= np.linalg.norm(c)
    n = c - (c @ d) * d; n /= np.linalg.norm(n)
    u = np.cross(n, d)
    if u[1] < 0:
        n = -n; u = np.cross(n, d)
    M = np.column_stack([d, u, n]) @ np.linalg.inv(np.column_stack([TIP, UP, NORMAL]))
    R = bed(FP_ARM).T @ M @ bed(GEO).T
    return to_bedrock(R)

if __name__ == '__main__':
    # camera frame (data coords, first person): x right, y up, z forward; hand at about (13, -5, 20)
    rot = solve((-0.45, 0.15, 0.88), (-0.53, 0.2, -0.82))
    rot = tuple(round(v, 1) for v in rot)
    print('fp rightitem rotation', rot)
    show('fp use (aim 0)', chain(FP_ARM, rot, (0, 0, 0), GEO), 'fp')
    for rest in (-40, -50, -60):
        show(f'fp rest (aim bone x {rest})', chain(FP_ARM, rot, (rest, 0, 0), GEO), 'fp')
    show('tp rest (aim bone x -20)', chain(TP_HOLD, (0, 0, 0), (-20, 0, 0), GEO), 'tp')
    show('tp use pitch 0 (x 18)', chain(TP_HOLD, (0, 0, 0), (18, 0, 0), GEO), 'tp')
    show('tp use pitch +30 down (x 48)', chain(TP_HOLD, (0, 0, 0), (48, 0, 0), GEO), 'tp')
    show('tp use yaw +30 (y 30, x 18)', chain(TP_HOLD, (0, 30, 0), (18, 0, 0), GEO), 'tp')
    show('old chainsaw tp', chain(TP_HOLD, (0, -135, 90)), 'tp')
