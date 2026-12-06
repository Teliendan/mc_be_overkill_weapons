"""Direction-only forward kinematics for Bedrock bones (model: Blockbench Bedrock codec).
Bedrock rotation [rx, ry, rz] acts in data coordinates as Rz(-rz) @ Ry(ry) @ Rx(-rx)
(standard right-handed matrices). Texture mesh: texel (u, v) -> (x=u, z=v), y = depth.
Anchors: arm x -90 swings -y to -z (forward, third person); bob z + swings right arm outward;
vanilla bow geometry maps the arrow (sprite top-left) to the arm's -y (owner saw it point down).
"""
import sys
import numpy as np

def rx(a):
    a = np.radians(a); c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])

def ry(a):
    a = np.radians(a); c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])

def rz(a):
    a = np.radians(a); c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

def bed(r):
    x, y, z = r
    return rz(-z) @ ry(y) @ rx(-x)

TIP = np.array([1, 0, -1]) / np.sqrt(2)      # sprite top-right (nozzle / guide bar)
UP = np.array([-1, 0, -1]) / np.sqrt(2)      # sprite top-left (item "up")
NORMAL = np.array([0, 1, 0])

def chain(*rots):
    m = np.eye(3)
    for r in rots:
        m = m @ bed(r)
    return m

def show(name, m, view):
    # view: 'fp' camera frame: forward +z, right +x, up +y; 'tp': forward -z, up +y
    def fmt(v):
        if view == 'fp':
            f, r, u = v[2], v[0], v[1]
        else:
            f, r, u = -v[2], -v[0], v[1]
        return f"fwd {f:+.2f} right {r:+.2f} up {u:+.2f}"
    print(f"{name:48s} tip: {fmt(m @ TIP)} | up: {fmt(m @ UP)} | normal: {fmt(m @ NORMAL)}")

FP_ARM = (95, -45, 115)
TP_HOLD = (-18, 0, 0)  # animation.player.holding, arm at rest

if __name__ == "__main__":
    pass
