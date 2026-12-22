# Paints the Hollow Sanctum's textures (stylized, hand-painted look): plaza flagstones, the crown seal, stone, grass, cloud puffs.
import math, random, os, numpy as np, cv2, cairocffi as cairo

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sanctum'); os.makedirs(OUT, exist_ok=True)
rnd = random.Random(7)

def surf_to_np(s):
    a = np.ndarray((s.get_height(), s.get_width(), 4), np.uint8, s.get_data()).copy()
    return a  # BGRA

def tile_noise(n, cells, seed, octaves=4):
    """tileable value noise 0..1, n x n"""
    r = np.random.default_rng(seed); out = np.zeros((n, n), np.float32); amp = 1; tot = 0
    for o in range(octaves):
        c = cells * 2 ** o
        g = r.random((c, c)).astype(np.float32)
        g = np.tile(g, (3, 3))
        big = cv2.resize(g, (n * 3, n * 3), interpolation=cv2.INTER_CUBIC)[n:2 * n, n:2 * n]
        out += big * amp; tot += amp; amp *= 0.5
    return np.clip(out / tot, 0, 1)

def blotches(img, n, seed, strength):
    """soft painterly value variation"""
    v = tile_noise(img.shape[0], n, seed, 3)
    v = (v - 0.5) * strength
    return np.clip(img.astype(np.float32) * (1 + v[..., None]), 0, 255)

# ---------- plaza: rings of flagstones, 2048 px over a 39 m disc ----------
S = 2048; R = 19.5; PX = S / (2 * R)
srf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(srf)
c.set_source_rgb(0.46, 0.42, 0.37); c.paint()   # grout
c.translate(S / 2, S / 2); c.scale(PX, PX)
rings = [4.9, 6.2, 7.6, 9.1, 10.5, 12.0, 13.4, 14.9, 16.3, 17.8, 19.5]
gap = 0.045
for ri in range(len(rings) - 1):
    r0, r1 = rings[ri], rings[ri + 1]
    n = max(8, int(2 * math.pi * (r0 + r1) / 2 / 1.55))
    off = rnd.random()
    edges = sorted([(i + off + (rnd.random() - 0.5) * 0.35) / n * 2 * math.pi for i in range(n)])
    for i in range(n):
        a0 = edges[i]; a1 = edges[(i + 1) % n] + (2 * math.pi if i == n - 1 else 0)
        rr0, rr1 = r0 + gap, r1 - gap
        ga0 = a0 + gap / ((r0 + r1) / 2); ga1 = a1 - gap / ((r0 + r1) / 2)
        def path():
            c.new_path(); c.arc(0, 0, rr1, ga0, ga1); c.arc_negative(0, 0, rr0, ga1, ga0); c.close_path()
        # warm sandstone to cool grey, a few mossy or darker ones
        t = rnd.random(); base = np.array([0.70, 0.66, 0.58]) * (1 - t) + np.array([0.60, 0.61, 0.64]) * t
        base *= 0.86 + rnd.random() * 0.22
        if rnd.random() < 0.08: base *= 0.8
        path(); c.set_source_rgb(*base); c.fill()
        # painted light falloff across each stone
        am = (a0 + a1) / 2; cx, cy = math.cos(am) * (r0 + r1) / 2, math.sin(am) * (r0 + r1) / 2
        g = cairo.RadialGradient(cx - 0.3, cy - 0.3, 0.05, cx, cy, 1.3)
        g.add_color_stop_rgba(0, 1, 1, 0.95, 0.16); g.add_color_stop_rgba(1, 0, 0, 0, 0.12)
        path(); c.set_source(g); c.fill()
        # worn edge: dark inner line, light rim
        path(); c.set_line_width(0.08); c.set_source_rgba(0.25, 0.2, 0.16, 0.22); c.stroke()
        c.new_path(); c.arc(0, 0, rr1 - 0.06, ga0 + 0.01, ga1 - 0.01); c.set_line_width(0.05); c.set_source_rgba(1, 0.97, 0.9, 0.22); c.stroke()
        # a crack now and then
        if rnd.random() < 0.18:
            c.new_path(); rr = rr0 + (rr1 - rr0) * rnd.random(); aa = ga0 + (ga1 - ga0) * rnd.random()
            x, y = math.cos(aa) * rr, math.sin(aa) * rr; c.move_to(x, y)
            for k in range(5): x += (rnd.random() - 0.5) * 0.45; y += (rnd.random() - 0.5) * 0.45; c.line_to(x, y)
            c.set_line_width(0.035); c.set_source_rgba(0.18, 0.15, 0.13, 0.55); c.stroke()
# moss creeping in from the rim, grass in the grout
for k in range(900):
    a = rnd.random() * 2 * math.pi; r = 19.5 - abs(rnd.gauss(0, 2.6))
    if r < 5: continue
    x, y, rr = math.cos(a) * r, math.sin(a) * r, 0.15 + rnd.random() * 0.45
    g = cairo.RadialGradient(x, y, 0, x, y, rr); col = (0.36 + rnd.random() * 0.1, 0.48 + rnd.random() * 0.12, 0.22)
    g.add_color_stop_rgba(0, *col, 0.3 + rnd.random() * 0.2); g.add_color_stop_rgba(1, *col, 0)
    c.new_path(); c.arc(x, y, rr, 0, 2 * math.pi); c.set_source(g); c.fill()
img = surf_to_np(srf)[..., :3]
img = blotches(img, 6, 11, 0.22)
fine = tile_noise(S, 64, 5, 2); img = np.clip(img * (0.93 + fine[..., None] * 0.14), 0, 255).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'plaza.jpg'), img, [cv2.IMWRITE_JPEG_QUALITY, 86])

# ---------- the crown seal at the centre (r 4.9 m): colour + glow ----------
S2 = 1024; R2 = 4.9; P2 = S2 / (2 * R2)
def seal(glow):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, S2, S2); c = cairo.Context(s)
    c.set_source_rgb(0, 0, 0) if glow else c.set_source_rgb(0.25, 0.25, 0.29); c.paint()
    c.translate(S2 / 2, S2 / 2); c.scale(P2, P2)
    L = (lambda a: c.set_source_rgba(1, 1, 1, a)) if glow else (lambda a: c.set_source_rgba(0.62, 0.55, 0.38, 0.9))
    if not glow:   # dark inlaid stone with a soft sheen
        g = cairo.RadialGradient(0, 0, 0.5, 0, 0, 4.9); g.add_color_stop_rgb(0, 0.33, 0.33, 0.38); g.add_color_stop_rgb(1, 0.2, 0.2, 0.24)
        c.arc(0, 0, 4.9, 0, 7); c.set_source(g); c.fill()
    for rr, w in [(4.7, 0.1), (4.35, 0.05), (3.2, 0.06), (2.9, 0.035), (1.3, 0.06)]:
        c.new_path(); c.arc(0, 0, rr, 0, 7); c.set_line_width(w); L(1 if glow else 1); c.stroke()
    # six-pointed star: two triangles
    for rot in (0, math.pi / 3):
        c.new_path()
        for k in range(3):
            a = rot + k * 2 * math.pi / 3 - math.pi / 2; x, y = math.cos(a) * 2.9, math.sin(a) * 2.9
            (c.move_to if k == 0 else c.line_to)(x, y)
        c.close_path(); c.set_line_width(0.05); L(0.8); c.stroke()
    # runes in the band between 3.2 and 4.35
    rr2 = random.Random(3)
    for k in range(48):
        a = k / 48 * 2 * math.pi; c.save(); c.rotate(a); c.translate(3.78, 0); c.rotate(math.pi / 2)
        c.new_path(); x, y = (rr2.random() - .5) * .3, -0.22; c.move_to(x, y)
        for j in range(3 + rr2.randint(0, 2)): x = (rr2.random() - .5) * .34; y += 0.11 + rr2.random() * 0.06; c.line_to(x, y)
        c.set_line_width(0.045); c.set_line_cap(cairo.LINE_CAP_ROUND); L(0.9); c.stroke()
        c.restore()
    # six spokes to the six sockets
    for k in range(6):
        a = k * math.pi / 3 - math.pi / 2
        c.new_path(); c.move_to(math.cos(a) * 1.3, math.sin(a) * 1.3); c.line_to(math.cos(a) * 4.35, math.sin(a) * 4.35)
        c.set_line_width(0.04); L(0.7); c.stroke()
        c.new_path(); c.arc(math.cos(a) * 4.0, math.sin(a) * 4.0, 0.2, 0, 7); c.set_line_width(0.05); L(1); c.stroke()
    a = surf_to_np(s)
    if glow: return cv2.GaussianBlur(a[..., 2], (0, 0), 1.2)
    out = blotches(a[..., :3], 8, 21, 0.18); return out.astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'seal.jpg'), seal(False), [cv2.IMWRITE_JPEG_QUALITY, 88])
cv2.imwrite(os.path.join(OUT, 'seal_glow.png'), seal(True))

# ---------- painted stone (tiles) ----------
N = 512
v = tile_noise(N, 4, 31, 5); w = tile_noise(N, 12, 32, 3)
base = np.array([168, 160, 152], np.float32)[None, None, :]   # BGR: warm grey
img = base * (0.78 + v[..., None] * 0.4) * (0.94 + w[..., None] * 0.12)
cool = tile_noise(N, 3, 33, 2)[..., None]; img = img * (1 - cool * 0.12) + np.array([175, 150, 135], np.float32) * cool * 0.12
cv2.imwrite(os.path.join(OUT, 'stone.jpg'), np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])

# ---------- painted grass (tiles): soft greens with brush flicks ----------
s = cairo.ImageSurface(cairo.FORMAT_ARGB32, N, N); c = cairo.Context(s)
c.set_source_rgb(0.33, 0.52, 0.22); c.paint()
rg = random.Random(9)
for k in range(2600):
    x, y = rg.random() * N, rg.random() * N; l = 6 + rg.random() * 12; a = -math.pi / 2 + (rg.random() - 0.5) * 0.9
    col = (0.25 + rg.random() * 0.25, 0.45 + rg.random() * 0.25, 0.15 + rg.random() * 0.12, 0.5)
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            c.new_path(); c.move_to(x + dx, y + dy); c.line_to(x + dx + math.cos(a) * l, y + dy + math.sin(a) * l)
            c.set_line_width(1.6); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_source_rgba(*col); c.stroke()
img = blotches(surf_to_np(s)[..., :3], 3, 41, 0.35).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'grass.jpg'), img, [cv2.IMWRITE_JPEG_QUALITY, 86])

# ---------- cloud puff (alpha) ----------
C = 256; a = np.zeros((C, C), np.float32); rc = random.Random(5)
for k in range(26):
    cx, cy = C / 2 + rc.gauss(0, 34), C / 2 + rc.gauss(0, 18) + 10; r = 26 + rc.random() * 30
    cv2.circle(a, (int(cx), int(cy)), int(r), 1.0, -1, cv2.LINE_AA)
a = cv2.GaussianBlur(a, (0, 0), 14); a *= tile_noise(C, 6, 51, 3) * 0.6 + 0.6
yy = np.linspace(0, 1, C)[:, None]; shade = 1.0 - 0.35 * yy   # lit tops, shaded undersides
rgba = np.dstack([np.clip(255 * shade * np.ones_like(a), 0, 255)] * 3 + [np.clip(a * 255, 0, 255)]).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'cloud.png'), rgba)
print('done')
