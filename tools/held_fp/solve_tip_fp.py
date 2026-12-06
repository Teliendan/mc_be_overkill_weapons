"""Solve the first-person in-use rightitem rotation that puts the chainsaw tip at a target screen point
(2026-12-05, owner request: tip at the crosshair, not past it). Minimal rotation about the grip from the old pose.
"""
import sys
import numpy as np
sys.path.insert(0, '.')
from fk import bed, chain, show, FP_ARM, TIP, UP, NORMAL
from solve_fp import to_bedrock
from tip_fp import HAND, TIP_OFF, GEO, tip_cam, screen, fmt

OLD_USE = (16.5, 57.1, -121.3)
OLD_REST = (-33.5, 57.1, -121.3)
L = np.linalg.norm(TIP_OFF)


def ray(right_deg, up_deg):
    v = np.array([np.tan(np.radians(right_deg)), np.tan(np.radians(up_deg)), 1.0])
    return v / np.linalg.norm(v)


def rodrigues(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    k = np.cross(a, b); s = np.linalg.norm(k); c = a @ b
    if s < 1e-12:
        return np.eye(3)
    k /= s
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + s * K + (1 - c) * K @ K


def solve(target, cam_y):
    h = HAND - np.array([0, cam_y, 0])
    u = ray(*target)
    s = u @ h + np.sqrt((u @ h) ** 2 - h @ h + L * L)
    d_new = (s * u - h) / L
    M_old = chain(FP_ARM, OLD_USE, GEO)
    d_old = M_old @ TIP_OFF / L
    Rd = rodrigues(d_old, d_new)
    A = bed(FP_ARM)
    R_anim = A.T @ Rd @ A @ bed(OLD_USE)
    rot = to_bedrock(R_anim)
    return rot, np.degrees(np.arccos(np.clip(d_old @ d_new, -1, 1)))


if __name__ == '__main__':
    CAMS = (24.0, 25.92, 25.92 / 0.9375)
    target = (1.2, -0.8)   # cam 24 model, ~1.5 deg short of the crosshair toward the hand
    rot, ang = solve(target, cam_y=24.0)
    rr = tuple(round(v, 1) for v in rot)
    print('new fp use rotation', rr, f'(tip direction turned {ang:.1f} deg)')
    for name, r in (('old use', OLD_USE), ('new use', rr)):
        for cy in CAMS:
            print(f'  {name} cam y {cy:5.2f}: tip {fmt(r, cam_y=cy)}')
        show(f'  {name}', chain(FP_ARM, r, GEO), 'fp')
    show('  rest (unchanged)', chain(FP_ARM, OLD_REST, GEO), 'fp')
    # blend path with all three axes lerped
    for a in (0.25, 0.5, 0.75):
        r = tuple(o + (n - o) * a for o, n in zip(OLD_REST, rr))
        print(f'  blend aim {a}: rot {tuple(round(v,1) for v in r)} tip {fmt(r, cam_y=25.92)}')
