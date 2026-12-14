"""Tide prediction for St Helier (same model as src/sea/tide.ts; see there for sources).

Heights in metres above the local Jersey datum; times are timezone-aware or naive-UTC datetimes.
"""
from __future__ import annotations

import datetime as dt
import math

# name, amplitude (m), phase lag (deg), multiples of T s h p p1, offset (deg), nodal kind, nodal power
CONSTITUENTS = [
    ('M2', 3.34183, -177.92, 2, -2, 2, 0, 0, 0, 'M2', 1),
    ('S2', 1.30366, -128.21, 2, 0, 0, 0, 0, 0, '1', 0),
    ('N2', 0.65650, 165.23, 2, -3, 2, 1, 0, 0, 'M2', 1),
    ('K2', 0.37027, -130.61, 2, 0, 2, 0, 0, 0, 'K2', 1),
    ('MU2', 0.22239, -162.61, 2, -4, 4, 0, 0, 0, 'M2', 1),
    ('NU2', 0.11387, 149.43, 2, -3, 4, -1, 0, 0, 'M2', 1),
    ('2N2', 0.08783, 149.93, 2, -4, 2, 2, 0, 0, 'M2', 1),
    ('L2', 0.14499, 161.70, 2, -1, 2, -1, 0, 180, 'L2', 1),
    ('LAMBDA2', 0.07837, 144.80, 2, -1, 0, 1, 0, 180, 'M2', 1),
    ('T2', 0.07121, -140.93, 2, 0, -1, 0, 1, 0, '1', 0),
    ('R2', 0.01400, -100.26, 2, 0, 1, 0, -1, 180, '1', 0),
    ('2SM2', 0.06601, 41.24, 2, 2, -2, 0, 0, 0, 'M2', -1),
    ('EP2', 0.05213, -177.23, 2, -5, 4, 1, 0, 0, 'M2', 1),
    ('MKS2', 0.02666, -86.58, 2, -2, 4, 0, 0, 0, 'M2K2', 1),
    ('MA2', 0.02510, 109.23, 2, -2, 1, 0, 0, 0, 'M2', 1),
    ('MB2', 0.01601, -149.13, 2, -2, 3, 0, 0, 0, 'M2', 1),
    ('3N2', 0.00490, 58.28, 2, -5, 2, 3, 0, 0, 'M2', 1),
    ('K1', 0.09288, 97.19, 1, 0, 1, 0, 0, 90, 'K1', 1),
    ('O1', 0.08002, -13.55, 1, -2, 1, 0, 0, -90, 'O1', 1),
    ('P1', 0.03289, 89.90, 1, 0, -1, 0, 0, -90, '1', 0),
    ('Q1', 0.02328, -55.74, 1, -3, 1, 1, 0, -90, 'O1', 1),
    ('J1', 0.00484, 178.40, 1, 1, 1, -1, 0, 90, 'J1', 1),
    ('OO1', 0.00425, -120.13, 1, 2, 1, 0, 0, 90, 'OO1', 1),
    ('2Q1', 0.00402, -100.05, 1, -4, 1, 2, 0, -90, 'O1', 1),
    ('RHO1', 0.00355, -50.13, 1, -3, 3, -1, 0, -90, 'O1', 1),
    ('M3', 0.02568, 174.73, 3, -3, 3, 0, 0, 180, 'M2', 1.5),
    ('M4', 0.19166, -59.39, 4, -4, 4, 0, 0, 0, 'M2', 2),
    ('MS4', 0.14679, -3.28, 4, -2, 2, 0, 0, 0, 'M2', 1),
    ('MN4', 0.07015, -82.49, 4, -5, 4, 1, 0, 0, 'M2', 2),
    ('S4', 0.02155, 81.20, 4, 0, 0, 0, 0, 0, '1', 0),
    ('N4', 0.01384, -102.57, 4, -6, 4, 2, 0, 0, 'M2', 2),
    ('M6', 0.00991, 0.64, 6, -6, 6, 0, 0, 0, 'M2', 3),
    ('2MS6', 0.00823, 49.36, 6, -4, 4, 0, 0, 0, 'M2', 2),
    ('M8', 0.00151, 144.52, 8, -8, 8, 0, 0, 0, 'M2', 4),
    ('MSF', 0.02899, -139.57, 0, 2, -2, 0, 0, 0, 'M2', -1),
    ('MM', 0.01922, -142.65, 0, 1, 0, -1, 0, 0, 'MM', 1),
    ('MF', 0.01900, -147.37, 0, 2, 0, 0, 0, 0, 'MF', 1),
    ('SA', 0.06587, -137.56, 0, 0, 1, 0, 0, 0, '1', 0),
    ('SSA', 0.02773, 117.04, 0, 0, 2, 0, 0, 0, '1', 0),
]
MEAN_SEA_LEVEL = 0.15
RAD = math.pi / 180


def _nodal(d: float, p: float):
    N = (125.0445479 - 0.0529538083 * d) * RAD
    eps = 23.4393 * RAD
    inc = 5.145 * RAD
    I = math.acos(math.cos(eps) * math.cos(inc) - math.sin(eps) * math.sin(inc) * math.cos(N))
    nu = math.asin(math.sin(inc) * math.sin(N) / math.sin(I))
    xi = N - 2 * math.atan(0.64412 * math.tan(N / 2)) - nu
    xi = math.atan2(math.sin(xi), math.cos(xi))
    sI, s2I, cH, tH = math.sin(I), math.sin(2 * I), math.cos(I / 2), math.tan(I / 2)
    nu1 = math.atan2(s2I * math.sin(nu), s2I * math.cos(nu) + 0.3347)
    nu2 = 0.5 * math.atan2(sI * sI * math.sin(2 * nu), sI * sI * math.cos(2 * nu) + 0.0727)
    fM2 = cH**4 / 0.9154
    uM2 = 2 * xi - 2 * nu
    fK2 = math.sqrt(19.0444 * sI**4 + 2.7702 * sI * sI * math.cos(2 * nu) + 0.0981)
    uK2 = -2 * nu2
    P = p * RAD - xi
    ra = 1 / math.sqrt(1 - 12 * tH * tH * math.cos(2 * P) + 36 * tH**4)
    R = math.atan2(math.sin(2 * P), 1 / (6 * tH * tH) - math.cos(2 * P))
    deg = 1 / RAD
    f = {"1": 1.0, "M2": fM2, "K2": fK2, "K1": math.sqrt(0.8965 * s2I * s2I + 0.6001 * s2I * math.cos(nu) + 0.1006), "O1": sI * cH * cH / 0.38,
         "J1": s2I / 0.7214, "OO1": sI * math.sin(I / 2) ** 2 / 0.0164, "L2": fM2 * ra, "MM": (2 / 3 - sI * sI) / 0.5021, "MF": sI * sI / 0.1578, "M2K2": fM2 * fK2}
    u = {"1": 0.0, "M2": uM2 * deg, "K2": uK2 * deg, "K1": -nu1 * deg, "O1": (2 * xi - nu) * deg, "J1": -nu * deg, "OO1": (-2 * xi - nu) * deg,
         "L2": (uM2 - R) * deg, "MM": 0.0, "MF": -2 * xi * deg, "M2K2": (uM2 + uK2) * deg}
    return f, u


def tide_height(t: dt.datetime) -> float:
    if t.tzinfo is None:
        t = t.replace(tzinfo=dt.timezone.utc)
    ms = t.timestamp() * 1000.0
    d = ms / 86400000 - 10957.5
    T = ((ms / 3600000) % 24) * 15
    s = 218.3164477 + 13.17639648 * d
    h = 280.4664567 + 0.98564736 * d
    p = 83.3532465 + 0.11140353 * d
    p1 = 282.9373 + 0.0000470756 * d
    f, u = _nodal(d, p)
    z = MEAN_SEA_LEVEL
    for name, amp, g, cT, cs, ch, cp, cp1, off, kind, power in CONSTITUENTS:
        fk = 1.0 if kind == "1" else (f[kind] if abs(power) == 1 else f[kind] ** abs(power))
        uk = 0.0 if kind == "1" else u[kind] * power
        V = cT * T + cs * s + ch * h + cp * p + cp1 * p1 + off
        z += fk * amp * math.cos((V + uk - g) * RAD)
    return z


if __name__ == "__main__":
    import sys

    for a in sys.argv[1:]:
        t = dt.datetime.fromisoformat(a)
        print(a, round(tide_height(t), 2), "m local datum,", round(tide_height(t) + 5.88, 2), "m chart datum")
