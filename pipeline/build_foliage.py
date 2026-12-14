"""Step 5b: foliage textures - leafy branch ends ("clusters") that the trees are clothed in.

A tree mesh carries its twigs and leaves as flat cards. Each card shows the end of a branch: a
twig, its side shoots and a hundred or so leaves. The leaves are real ones - CC0 scans from
ambientCG - laid out along a generated twig the way the species carries them, darkened where
they lie under others, and brought to a measured leaf albedo. Pine needles are drawn directly.
Every kind also gets a winter sheet (bare twigs, a few dead leaves) for the deciduous trees.

Outputs (public/assets/gen/foliage/)
  <kind>_<size>_c.webp     colour (sRGB), spread outwards under the transparent parts
  <kind>_<size>_a.webp     coverage
  foliage.json             kinds, card layout and mean colours

Each sheet holds 2 x 2 cards; a card is CARD_M metres square with the branch entering at the
middle of its lower edge.

Usage:  python -I pipeline/build_foliage.py [--sheet]
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

from common import RAW, ROOT, WORK, log, write_json  # noqa: E402

OUT = ROOT / "public" / "assets" / "gen" / "foliage"
SIZES = (1024, 512)
CARD = 512  # working pixels per card (the 1024 sheet is 2 x 2 of these)
SS = 2  # supersampling while composing

# kind: scan, where the stalk is in the scan, leaf length (m), mean leaf albedo (linear RGB),
# how the leaves sit on the shoot, card size (m)
KINDS: dict[str, dict] = {
    "oak": {"set": "LeafSet016", "base": "bottom", "leaf": (0.085, 0.125), "albedo": (0.058, 0.100, 0.028), "pair": False, "tuft": 4, "card": 1.0, "spread": 62, "under": 0.10, "bare": True},
    "sycamore": {"set": "LeafSet010", "base": "bottom", "leaf": (0.17, 0.25), "albedo": (0.047, 0.090, 0.026), "pair": True, "tuft": 2, "card": 1.25, "spread": 58, "under": 0.08, "step": 0.6, "bare": True},
    "elm": {"set": "LeafSet014", "base": "bottom", "leaf": (0.07, 0.105), "albedo": (0.052, 0.094, 0.028), "pair": False, "tuft": 2, "card": 1.0, "spread": 55, "under": 0.08, "step": 0.26, "bare": True},
    "holm": {"set": "LeafSet022", "base": "bottom", "leaf": (0.05, 0.075), "albedo": (0.026, 0.043, 0.020), "pair": False, "tuft": 4, "card": 0.9, "spread": 55, "under": 0.22, "step": 0.17, "bare": False},
    "shrub": {"set": "LeafSet001", "base": "bottom", "leaf": (0.04, 0.062), "albedo": (0.042, 0.075, 0.024), "pair": False, "tuft": 3, "card": 0.8, "spread": 60, "under": 0.08, "step": 0.2, "bare": True},
    "cypress": {"set": "LeafSet019", "base": "right", "leaf": (0.16, 0.27), "albedo": (0.022, 0.040, 0.018), "pair": False, "tuft": 2, "card": 1.1, "spread": 38, "under": 0.0, "bare": False},
    "pine": {"set": None, "leaf": (0.10, 0.15), "albedo": (0.026, 0.045, 0.020), "card": 1.1, "bare": False},
}
TWIG = np.array([0.085, 0.070, 0.056], np.float32)  # linear albedo of twig bark
DEAD = np.array([0.150, 0.085, 0.040], np.float32)  # a dead leaf


def srgb_to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load_leaves(kind: dict) -> list[tuple[np.ndarray, np.ndarray]]:
    """Single leaves cut from a scan sheet, stalk down, as (linear rgb, alpha) arrays at full size."""
    d = RAW / "textures" / "ambientcg-atlas" / kind["set"]
    col = np.asarray(Image.open(d / "color.png").convert("RGB"), np.float32) / 255.0
    op = np.asarray(Image.open(d / "opacity.png").convert("L"), np.float32) / 255.0
    lab, n = ndi.label(op > 0.5)
    lin = srgb_to_lin(col)
    mean = lin[op > 0.5].mean(axis=0)
    gain = np.array(kind["albedo"], np.float32) / mean
    out = []
    for j, sl in enumerate(ndi.find_objects(lab)):
        if (lab[sl] == j + 1).sum() < 1500:
            continue
        pad = (slice(max(sl[0].start - 3, 0), sl[0].stop + 3), slice(max(sl[1].start - 3, 0), sl[1].stop + 3))
        a = op[pad] * (ndi.binary_dilation(lab[pad] == j + 1, iterations=3))
        c = lin[pad] * gain
        if kind["base"] == "right":  # turn so that the stalk points down
            a = np.rot90(a, -1)
            c = np.rot90(c, -1)
        out.append((np.ascontiguousarray(c), np.ascontiguousarray(a)))
    return out


class Canvas:
    """Premultiplied linear colour + coverage, composed back to front."""

    def __init__(self, n: int):
        self.n = n
        self.col = np.zeros((n, n, 3), np.float32)
        self.a = np.zeros((n, n), np.float32)

    def stamp(self, rgb: np.ndarray, alpha: np.ndarray, x: float, y: float, shadow: float):
        """Lay a sprite with its top-left corner at (x, y); what lies under it is darkened a little."""
        h, w = alpha.shape
        x0, y0 = int(round(x)), int(round(y))
        xa, ya = max(x0, 0), max(y0, 0)
        xb, yb = min(x0 + w, self.n), min(y0 + h, self.n)
        if xb <= xa or yb <= ya:
            return
        sa = alpha[ya - y0 : yb - y0, xa - x0 : xb - x0]
        sc = rgb[ya - y0 : yb - y0, xa - x0 : xb - x0]
        if shadow > 0:
            # contact shadow: wider than the leaf and offset down-right
            pad = 6 * SS
            big = np.zeros((h + 2 * pad, w + 2 * pad), np.float32)
            big[pad : pad + h, pad : pad + w] = alpha
            big = ndi.gaussian_filter(big, 2.2 * SS)
            ox, oy = x0 - pad + 2 * SS, y0 - pad + 3 * SS
            sxa, sya = max(ox, 0), max(oy, 0)
            sxb, syb = min(ox + big.shape[1], self.n), min(oy + big.shape[0], self.n)
            if sxb > sxa and syb > sya:
                k = 1.0 - shadow * big[sya - oy : syb - oy, sxa - ox : sxb - ox]
                self.col[sya:syb, sxa:sxb] *= k[..., None]
        inv = 1.0 - sa
        self.col[ya:yb, xa:xb] = self.col[ya:yb, xa:xb] * inv[..., None] + sc * sa[..., None]
        self.a[ya:yb, xa:xb] = self.a[ya:yb, xa:xb] * inv + sa


def shoot(rng, x, y, ang, length, steps, wander, lift):
    """A curved twig as a polyline. Angles in radians, 0 = +x, y grows downwards; `lift` bends it upwards."""
    pts = [(x, y)]
    for _ in range(steps):
        ang += rng.normal(0, wander)
        # bend towards straight up (-pi/2)
        d = ((-math.pi / 2 - ang + math.pi) % (2 * math.pi)) - math.pi
        ang += d * lift
        x += math.cos(ang) * length / steps
        y += math.sin(ang) * length / steps
        pts.append((x, y))
    return pts, ang


def skeleton(rng, style: int, bare: bool):
    """Twigs of one card in card units (0..1, y down). Returns [(points, width at base, width at tip, order)]."""
    twigs = []
    lean = rng.normal(0, 0.10) + (0.0, 0.22, -0.22, 0.0)[style]
    main_len = (0.80, 0.70, 0.70, 0.62)[style] * rng.uniform(0.93, 1.05)
    main, _ = shoot(rng, 0.5, 1.0, -math.pi / 2 + lean, main_len, 22, 0.035, 0.0)
    twigs.append((main, 0.016, 0.004, 0))
    n_side = (10, 11, 11, 12)[style] + (1 if bare else 0)
    side = 1 if rng.random() < 0.5 else -1
    for i in range(n_side):
        t = 0.10 + 0.84 * (i + rng.uniform(0.1, 0.9)) / n_side
        k = min(int(t * 22), 21)
        px, py = main[k]
        mang = math.atan2(main[k + 1][1] - py, main[k + 1][0] - px)
        open_ = math.radians(rng.uniform(38, 66)) * (1.0 if style != 3 else 1.15)
        ang = mang + side * open_
        ln = (0.50 - 0.30 * t) * rng.uniform(0.75, 1.2) * (1.0, 1.15, 1.15, 1.25)[style]
        pts, _ = shoot(rng, px, py, ang, ln, 12, 0.06, 0.05)
        twigs.append((pts, 0.008 * (1 - 0.5 * t), 0.0025, 1))
        n_sub = rng.integers(2, 5) + (1 if bare else 0)
        s2 = side
        for j in range(n_sub):
            u = 0.25 + 0.7 * (j + rng.uniform(0.1, 0.9)) / n_sub
            q = min(int(u * 12), 11)
            qx, qy = pts[q]
            qang = math.atan2(pts[q + 1][1] - qy, pts[q + 1][0] - qx)
            sub, _ = shoot(rng, qx, qy, qang + s2 * math.radians(rng.uniform(35, 60)), ln * rng.uniform(0.3, 0.5), 7, 0.07, 0.06)
            twigs.append((sub, 0.004, 0.0018, 2))
            if bare:
                for m in range(rng.integers(2, 5)):
                    r = min(int(rng.uniform(0.2, 0.95) * 7), 6)
                    rx, ry = sub[r]
                    rang = math.atan2(sub[r + 1][1] - ry, sub[r + 1][0] - rx)
                    fine, _ = shoot(rng, rx, ry, rang + rng.choice([-1, 1]) * math.radians(rng.uniform(30, 55)), ln * rng.uniform(0.10, 0.20), 4, 0.08, 0.05)
                    twigs.append((fine, 0.0022, 0.0012, 3))
            s2 = -s2
        side = -side
    return twigs


def draw_twigs(twigs, n: int):
    """Rasterise the twigs (antialiased) as coverage and a light/dark shading across the width."""
    big = 2
    img = Image.new("L", (n * big, n * big), 0)
    d = ImageDraw.Draw(img)
    for pts, w0, w1, _ in sorted(twigs, key=lambda t: -t[3]):
        m = len(pts) - 1
        for i in range(m):
            w = (w0 + (w1 - w0) * i / m) * n * big
            a, b = pts[i], pts[i + 1]
            d.line([(a[0] * n * big, a[1] * n * big), (b[0] * n * big, b[1] * n * big)], fill=255, width=max(1, int(round(w))))
            if w > 2.5:
                r = w / 2
                d.ellipse([b[0] * n * big - r, b[1] * n * big - r, b[0] * n * big + r, b[1] * n * big + r], fill=255)
    return np.asarray(img.resize((n, n), Image.LANCZOS), np.float32) / 255.0


def sprite(leaf, length_px: float, ang: float, rng, tint, squash: float):
    """One leaf scaled to a length, squashed (as if tilted) and turned so that its stalk end sits at the origin and it points along `ang`.

    Returns rgb, alpha and the offset of the sprite's top-left corner from the stalk end.
    """
    c, a = leaf
    h, w = a.shape
    s = length_px / h
    nw = max(2, int(round(w * s * squash)))
    nh = max(2, int(round(h * s)))
    im = Image.fromarray(np.dstack([np.clip(lin_to_srgb(c * tint), 0, 1), a]).__mul__(255).astype(np.uint8), "RGBA").resize((nw, nh), Image.LANCZOS)
    # the stalk is at the bottom centre; pad so that it is the centre of rotation
    pad = Image.new("RGBA", (2 * nh + 2, 2 * nh + 2), (0, 0, 0, 0))
    pad.paste(im, (nh + 1 - nw // 2, 1))
    deg = -math.degrees(ang) - 90.0  # sprite points up (-y); PIL turns anticlockwise
    rot = pad.rotate(deg, resample=Image.BICUBIC)
    arr = np.asarray(rot, np.float32) / 255.0
    return srgb_to_lin(arr[..., :3]), arr[..., 3], -(nh + 1)


def leaf_sites(twigs, kind: dict, rng, n: int):
    """Where leaves attach: (x, y, direction, order) along the outer part of every shoot, and tufts at the tips."""
    lo, hi = kind["leaf"]
    step = (lo + hi) * 0.5 / kind["card"] * kind.get("step", 0.36)
    spread = math.radians(kind["spread"])
    sites = []
    for pts, _, _, order in twigs:
        if order == 0:
            start = 0.45
        elif order == 1:
            start = 0.22
        else:
            start = 0.1
        seg = np.array(pts)
        dl = np.hypot(*np.diff(seg, axis=0).T)
        total = dl.sum()
        cum = np.r_[0, np.cumsum(dl)]
        side = 1 if rng.random() < 0.5 else -1
        s = start * total
        while s < total:
            i = min(np.searchsorted(cum, s) - 1, len(dl) - 1)
            i = max(i, 0)
            f = (s - cum[i]) / max(dl[i], 1e-6)
            x = seg[i, 0] + (seg[i + 1, 0] - seg[i, 0]) * f
            y = seg[i, 1] + (seg[i + 1, 1] - seg[i, 1]) * f
            ang = math.atan2(seg[i + 1, 1] - seg[i, 1], seg[i + 1, 0] - seg[i, 0])
            if kind["pair"]:
                for sd in (-1, 1):
                    sites.append((x, y, ang + sd * spread * rng.uniform(0.8, 1.15), order))
            else:
                sites.append((x, y, ang + side * spread * rng.uniform(0.7, 1.25), order))
                side = -side
            s += step * rng.uniform(0.7, 1.3)
        # tuft at the tip
        ang = math.atan2(seg[-1, 1] - seg[-2, 1], seg[-1, 0] - seg[-2, 0])
        for t in range(kind["tuft"]):
            sites.append((seg[-1, 0], seg[-1, 1], ang + rng.normal(0, 0.55), order))
    return sites


def compose_leafy(kind: dict, leaves, rng, style: int) -> tuple[np.ndarray, np.ndarray]:
    n = CARD * SS
    cv = Canvas(n)
    twigs = skeleton(rng, style, False)
    ta = draw_twigs(twigs, n)
    shade = 0.75 + 0.5 * ndi.gaussian_filter(rng.random((n, n)).astype(np.float32), 3 * SS)
    cv.col = (TWIG * shade[..., None]) * ta[..., None]
    cv.a = ta.copy()
    sites = leaf_sites(twigs, kind, rng, n)
    # leaves of the shoots behind: the same sites again, pushed about and turned any way; they are drawn first and darkest
    extra = int(len(sites) * kind.get("back", 0.6))
    back = [sites[i] for i in rng.integers(0, len(sites), extra)]
    back = [(x + rng.normal(0, 0.035), y + rng.normal(0, 0.035), ang + rng.normal(0, 1.0), o) for x, y, ang, o in back]
    sites = back + sites
    order = np.r_[rng.permutation(extra), extra + rng.permutation(len(sites) - extra)]
    lo, hi = kind["leaf"]
    px_per_m = n / kind["card"]
    count = len(order)
    for rank, si in enumerate(order):
        x, y, ang, _ = sites[si]
        depth = rank / max(count - 1, 1)  # 0: drawn first = deepest
        length = rng.uniform(lo, hi) * px_per_m
        # brightness: leaves underneath are in the shade of the others
        light = (0.38 + 0.62 * depth) * rng.uniform(0.82, 1.15)
        tint = np.array([rng.uniform(0.85, 1.22), 1.0, rng.uniform(0.75, 1.15)], np.float32) * light
        if rng.random() < kind["under"]:
            # the paler underside
            tint = tint * np.array([1.45, 1.30, 1.75], np.float32)
        squash = rng.uniform(0.5, 1.0)
        rgb, a, off = sprite(leaves[rng.integers(len(leaves))], length * rng.uniform(0.75, 1.0) ** (0 if squash > 0.7 else 1), ang, rng, tint, squash)
        cx, cy = x * n + off, y * n + off
        # keep clear of the card's edge (the stalk end alone may touch the bottom)
        r = length * 1.02
        if x * n - r < 0.02 * n or x * n + r > 0.98 * n or y * n - r < 0.02 * n or y * n + r * 0.35 > 0.985 * n:
            continue
        cv.stamp(rgb, a, cx, cy, 0.30)
    return cv.col, cv.a


def compose_pine(kind: dict, rng, style: int) -> tuple[np.ndarray, np.ndarray]:
    """Needle tufts: shoots that carry stiff needles all round, drawn as fine lines."""
    n = CARD * SS
    twigs = skeleton(rng, style, False)
    twigs = [t for t in twigs if t[3] < 2 or rng.random() < 0.5]
    ta = draw_twigs(twigs, n)
    cv = Canvas(n)
    cv.col = (TWIG * 1.2) * ta[..., None]
    cv.a = ta.copy()
    big = 2
    lo, hi = kind["leaf"]
    px = n * big / kind["card"]
    base = np.array(kind["albedo"], np.float32)
    layers = 5
    for layer in range(layers):
        img = Image.new("L", (n * big, n * big), 0)
        d = ImageDraw.Draw(img)
        for pts, _, _, order in twigs:
            seg = np.array(pts)
            m = len(seg) - 1
            start = 0.5 if order == 0 else 0.25
            for i in range(int(m * start), m + 1):
                x, y = seg[min(i, m)]
                j = min(i, m - 1)
                ang = math.atan2(seg[j + 1, 1] - seg[j, 1], seg[j + 1, 0] - seg[j, 0])
                tip = i >= m
                for _ in range(rng.integers(5, 9) if not tip else 14):
                    # needles sweep forward along the shoot; at the tip they fan right round
                    da = rng.normal(0, 1.2) if tip else rng.choice([-1, 1]) * abs(rng.normal(0.85, 0.35))
                    a = ang + da
                    ln = rng.uniform(lo, hi) * px
                    x1 = x * n * big + rng.normal(0, 2 * big)
                    y1 = y * n * big + rng.normal(0, 2 * big)
                    bend = rng.normal(0, 0.12)
                    xm = x1 + math.cos(a + bend) * ln * 0.5
                    ym = y1 + math.sin(a + bend) * ln * 0.5
                    x2 = x1 + math.cos(a) * ln
                    y2 = y1 + math.sin(a) * ln
                    if min(x2, xm) < 0.02 * n * big or max(x2, xm) > 0.98 * n * big or min(y2, ym) < 0.02 * n * big or max(y2, ym) > 0.985 * n * big:
                        continue
                    d.line([(x1, y1), (xm, ym), (x2, y2)], fill=255, width=big + 1)
        a = np.asarray(img.resize((n, n), Image.LANCZOS), np.float32) / 255.0
        light = 0.45 + 0.75 * layer / (layers - 1)
        noise = 0.8 + 0.4 * ndi.gaussian_filter(rng.random((n, n)).astype(np.float32), 2 * SS)
        tint = base * light * np.array([rng.uniform(0.9, 1.25), 1.0, rng.uniform(0.8, 1.1)], np.float32)
        sh = ndi.gaussian_filter(a, 2 * SS)
        cv.col *= (1.0 - 0.25 * sh)[..., None]
        cv.col = cv.col * (1 - a)[..., None] + (tint * noise[..., None]) * a[..., None]
        cv.a = cv.a * (1 - a) + a
    return cv.col, cv.a


def compose_bare(kind: dict, leaves, rng, style: int) -> tuple[np.ndarray, np.ndarray]:
    """The same branch end in winter: twigs down to the finest shoots, and now and then a dead leaf that has hung on."""
    n = CARD * SS
    twigs = skeleton(rng, style, True)
    ta = draw_twigs(twigs, n)
    cv = Canvas(n)
    shade = 0.7 + 0.6 * ndi.gaussian_filter(rng.random((n, n)).astype(np.float32), 3 * SS)
    cv.col = (TWIG * 1.15 * shade[..., None]) * ta[..., None]
    cv.a = ta.copy()
    if leaves:
        lo, hi = kind["leaf"]
        px_per_m = n / kind["card"]
        sites = leaf_sites(twigs, kind, rng, n)
        for si in rng.permutation(len(sites))[: max(2, len(sites) // 40)]:
            x, y, ang, _ = sites[si]
            length = rng.uniform(lo, hi) * px_per_m * 0.8
            if not (0.05 * n + length < x * n < 0.95 * n - length and 0.05 * n + length < y * n < 0.95 * n - length):
                continue
            c, a = leaves[rng.integers(len(leaves))]
            grey = c.mean(axis=2, keepdims=True)
            dead = (grey / max(grey[a > 0.5].mean(), 1e-4)) * DEAD * rng.uniform(0.7, 1.2)
            rgb, al, off = sprite((dead, a), length, ang + rng.normal(0, 0.5), rng, np.ones(3, np.float32), rng.uniform(0.35, 0.8))
            cv.stamp(rgb, al, x * n + off, y * n + off, 0.0)
    return cv.col, cv.a


def spread_colour(col: np.ndarray, a: np.ndarray) -> np.ndarray:
    """Un-premultiply, and carry the colour outwards under the transparent pixels so filtering finds no dark fringe."""
    rgb = col / np.maximum(a, 1e-4)[..., None]
    known = a > 0.3
    mean = rgb[known].mean(axis=0) if known.any() else np.zeros(3, np.float32)
    out = np.where(known[..., None], rgb, 0.0)
    w = known.astype(np.float32)
    for sigma in (2, 6, 20):
        bc = np.dstack([ndi.gaussian_filter(out[..., i] * w, sigma) for i in range(3)])
        bw = ndi.gaussian_filter(w, sigma)
        fill = bc / np.maximum(bw, 1e-5)[..., None]
        take = (~(w > 0)) & (bw > 1e-3)
        out[take] = fill[take]
        w = np.maximum(w, take.astype(np.float32))
    out[w == 0] = mean
    return out


def build_kind(name: str, kind: dict, bare: bool, seed: int):
    rng = np.random.default_rng(seed)
    leaves = load_leaves(kind) if kind.get("set") else []
    n = CARD * SS
    sheet_c = np.zeros((2 * n, 2 * n, 3), np.float32)
    sheet_a = np.zeros((2 * n, 2 * n), np.float32)
    for style in range(4):
        if bare:
            col, a = compose_bare(kind, leaves, rng, style)
        elif name == "pine":
            col, a = compose_pine(kind, rng, style)
        else:
            col, a = compose_leafy(kind, leaves, rng, style)
        y0, x0 = (style // 2) * n, (style % 2) * n
        sheet_c[y0 : y0 + n, x0 : x0 + n] = col
        sheet_a[y0 : y0 + n, x0 : x0 + n] = a
    return sheet_c, sheet_a


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for f in OUT.glob("*"):
        f.unlink()
    meta = {"sizes": list(SIZES), "cards": [2, 2], "kinds": []}
    previews = []
    for name, kind in KINDS.items():
        for bare in (False, True):
            if bare and not kind.get("bare"):
                continue
            label = f"{name}_bare" if bare else name
            col, a = build_kind(name, kind, bare, sum(map(ord, label)) * 7919)
            vis = a > 0.5
            mean = (col[vis] / a[vis][:, None]).mean(axis=0) if vis.any() else np.zeros(3)
            cover = float(vis.mean())
            rgb = spread_colour(col, a)
            full = 2 * CARD * SS
            total = 0
            for size in SIZES:
                c8 = Image.fromarray((lin_to_srgb(rgb) * 255 + 0.5).astype(np.uint8), "RGB").resize((size, size), Image.LANCZOS if size < full else Image.BICUBIC)
                a8 = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "L").resize((size, size), Image.LANCZOS if size < full else Image.BICUBIC)
                c8.save(OUT / f"{label}_{size}_c.webp", quality=86, method=6)
                a8.save(OUT / f"{label}_{size}_a.webp", quality=90, method=6)
                total += (OUT / f"{label}_{size}_c.webp").stat().st_size + (OUT / f"{label}_{size}_a.webp").stat().st_size
                if size == SIZES[0]:
                    bg = Image.new("RGB", (size, size), (120, 150, 190))
                    bg.paste(c8, (0, 0), a8)
                    previews.append((label, bg))
            meta["kinds"].append({"name": label, "card": kind["card"], "mean": [round(float(v), 4) for v in mean], "cover": round(cover, 3), "bare": bare})
            log(f"{label}: cover {cover:.2f} mean {np.round(mean, 3)} {total / 1e3:.0f} kB")
    write_json(OUT / "foliage.json", meta)
    log(f"foliage: {sum(f.stat().st_size for f in OUT.glob('*')) / 1e6:.2f} MB")
    if "--sheet" in sys.argv:
        cols = 4
        rows = (len(previews) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 512, rows * 512), (20, 20, 20))
        for i, (label, im) in enumerate(previews):
            sheet.paste(im.resize((512, 512), Image.LANCZOS), ((i % cols) * 512, (i // cols) * 512))
        sheet.save(WORK / "foliage_sheet.png")


if __name__ == "__main__":
    main()
