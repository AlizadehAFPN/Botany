"""Botany logo mark geometry (used by build.py; edit the numbers here to reshape the logo).

A vine curls round a circle (the review cycle, «مرور») and grows into a
leaf; a nucleus sits in the middle (the plant cell).
Every shape is a plain filled path so Chrome, Icon Composer and any other
SVG renderer draw it the same way.
"""
import math


def pt(cx, cy, r, deg):
    a = math.radians(deg)
    return (cx + r * math.cos(a), cy - r * math.sin(a))


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def d_of(points):
    return "M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in points) + " Z"


def bezier(P, s):
    """cubic bezier point + unit tangent"""
    u = 1 - s
    x = u**3 * P[0][0] + 3 * u * u * s * P[1][0] + 3 * u * s * s * P[2][0] + s**3 * P[3][0]
    y = u**3 * P[0][1] + 3 * u * u * s * P[1][1] + 3 * u * s * s * P[2][1] + s**3 * P[3][1]
    dx = 3 * u * u * (P[1][0] - P[0][0]) + 6 * u * s * (P[2][0] - P[1][0]) + 3 * s * s * (P[3][0] - P[2][0])
    dy = 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * s * (P[2][1] - P[1][1]) + 3 * s * s * (P[3][1] - P[2][1])
    n = math.hypot(dx, dy) or 1
    return (x, y), (dx / n, dy / n)


def arclen_samples(P, n=400):
    """sample a cubic bezier evenly by arc length"""
    fine = [bezier(P, i / 4000) for i in range(4001)]
    acc = [0.0]
    for i in range(1, len(fine)):
        acc.append(acc[-1] + math.dist(fine[i][0], fine[i - 1][0]))
    total = acc[-1]
    out, j = [], 0
    for k in range(n + 1):
        target = total * k / n
        while j < len(acc) - 1 and acc[j + 1] < target:
            j += 1
        out.append(fine[j])
    return out, total


class Mark:
    def __init__(self, cx=512.0, cy=512.0, R=230.0, stem_w=58.0, tail_w=12.0,
                 start=122.0, end=384.0, end_w=0.62,
                 leaf_len=320.0, leaf_w=170.0, leaf_turn=75.0, leaf_curl=0.30,
                 slit=13.0, nucleus_r=74.0):
        self.__dict__.update({k: v for k, v in locals().items() if k != "self"})

    # ------------------------------------------------------------------ stem
    def stem_width(self, t):
        w = self.tail_w + (self.stem_w - self.tail_w) * smoothstep(0.0, 0.6, t)
        return w * (1 - (1 - self.end_w) * smoothstep(0.86, 1.0, t))

    def stem(self, steps=500):
        outer, inner = [], []
        for i in range(steps + 1):
            t = i / steps
            deg = self.start + (self.end - self.start) * t
            w = self.stem_width(t)
            outer.append(pt(self.cx, self.cy, self.R + w / 2, deg))
            inner.append(pt(self.cx, self.cy, self.R - w / 2, deg))
        caps = [
            (pt(self.cx, self.cy, self.R, self.start), self.stem_width(0) / 2),
            (pt(self.cx, self.cy, self.R, self.end), self.stem_width(1) / 2),
        ]
        return outer + inner[::-1], caps

    # ------------------------------------------------------------------ leaf
    def leaf_curve(self):
        B0 = pt(self.cx, self.cy, self.R, self.end)
        a = math.radians(self.end)
        d = (-math.sin(a), -math.cos(a))  # travel direction (counter-clockwise)
        # the leaf turns gradually towards the centre, i.e. keeps curling
        ang0 = math.atan2(d[1], d[0])
        ang1 = ang0 - math.radians(self.leaf_turn)  # screen coords: ccw turn = negative
        L = self.leaf_len
        mid_ang = (ang0 + ang1) / 2
        B3 = (B0[0] + L * math.cos(mid_ang), B0[1] + L * math.sin(mid_ang))
        B1 = (B0[0] + d[0] * L * 0.38, B0[1] + d[1] * L * 0.38)
        e = (math.cos(ang1), math.sin(ang1))
        B2 = (B3[0] - e[0] * L * self.leaf_curl, B3[1] - e[1] * L * self.leaf_curl)
        return (B0, B1, B2, B3)

    def leaf(self, n=360):
        samples, _ = arclen_samples(self.leaf_curve(), n)
        a_, b_ = 0.58, 0.95
        norm = (a_ / (a_ + b_)) ** a_ * (b_ / (a_ + b_)) ** b_
        left, right, slit_l, slit_r, mid = [], [], [], [], []
        s0, s1 = 0.10, 0.80
        for i, ((x, y), (tx, ty)) in enumerate(samples):
            u = i / n
            nx, ny = ty, -tx
            w = (self.leaf_w / 2) * (u**a_) * ((1 - u) ** b_) / norm
            left.append((x + nx * w, y + ny * w))
            right.append((x - nx * w * 0.92, y - ny * w * 0.92))
            mid.append((x, y))
            if s0 <= u <= s1:
                g = (self.slit / 2) * math.sin(math.pi * (u - s0) / (s1 - s0)) ** 0.7
                g = max(g, 0.01)
                slit_l.append((x + nx * g, y + ny * g))
                slit_r.append((x - nx * g, y - ny * g))
        outline = left + right[::-1]
        slit = slit_l + slit_r[::-1]
        # lighter half: from the slit's left edge (or midrib) out to the left edge
        half_inner = []
        k = 0
        for i, (x, y) in enumerate(mid):
            u = i / n
            if s0 <= u <= s1 and k < len(slit_l):
                half_inner.append(slit_l[k]); k += 1
            else:
                half_inner.append((x, y))
        half = half_inner + left[::-1]
        return outline, slit, half

    # ------------------------------------------------------------------ all
    def all_points(self):
        stem, caps = self.stem()
        outline, _, _ = self.leaf()
        pts = stem + outline
        for (x, y), r in caps:
            pts += [(x - r, y - r), (x + r, y + r)]
        return pts

    def bbox(self):
        p = self.all_points()
        xs, ys = [a for a, _ in p], [b for _, b in p]
        return min(xs), min(ys), max(xs), max(ys)

    def fit(self, size=1024, extent=0.62, dy=0.0):
        """transform that centres the mark and scales its larger side to extent*size"""
        x0, y0, x1, y1 = self.bbox()
        s = extent * size / max(x1 - x0, y1 - y0)
        tx = size / 2 - s * (x0 + x1) / 2
        ty = size / 2 - s * (y0 + y1) / 2 + dy * size
        return f"translate({tx:.2f} {ty:.2f}) scale({s:.4f})"

    def svg_group(self, transform, stem="#F7F3EC", leaf="#A9CE84", leaf_hi="#CFE6A8",
                  nucleus="#E6B565", nucleolus=None, separate=False):
        stem_pts, caps = self.stem()
        outline, slit, half = self.leaf()
        parts = {}
        s = [f'<path d="{d_of(stem_pts)}" fill="{stem}"/>']
        for (x, y), r in caps:
            s.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r:.2f}" fill="{stem}"/>')
        parts["stem"] = "".join(s)
        lf = [f'<path d="{d_of(outline)} {d_of(slit)}" fill-rule="evenodd" fill="{leaf}"/>']
        if leaf_hi and leaf_hi != leaf:
            lf.append(f'<path d="{d_of(half)}" fill="{leaf_hi}"/>')
        parts["leaf"] = "".join(lf)
        nc = [f'<circle cx="{self.cx}" cy="{self.cy}" r="{self.nucleus_r}" fill="{nucleus}"/>']
        if nucleolus:
            r = self.nucleus_r
            nc.append(f'<circle cx="{self.cx + r*0.28:.1f}" cy="{self.cy - r*0.26:.1f}" r="{r*0.26:.1f}" fill="{nucleolus}"/>')
        parts["nucleus"] = "".join(nc)
        if separate:
            return {k: f'<g transform="{transform}">{v}</g>' for k, v in parts.items()}
        return f'<g transform="{transform}">' + parts["stem"] + parts["leaf"] + parts["nucleus"] + "</g>"
