# Paints the Elderwood's textures in the Sanctum's hand-painted style: moss floor, dirt path, bark, fern frond, leaf clump, mushroom cap.
import math, random, os, numpy as np, cv2, cairocffi as cairo
from sanctum_tex import tile_noise, blotches, surf_to_np   # shared painting helpers

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'elderwood'); os.makedirs(OUT, exist_ok=True)
N = 512

def strokes(c, rg, n, size, cols, ang=(-math.pi / 2, 0.9), width=1.6, alpha=0.5):
    for k in range(n):
        x, y = rg.random() * size, rg.random() * size; l = 5 + rg.random() * 12; a = ang[0] + (rg.random() - 0.5) * ang[1]
        col = cols[rg.randrange(len(cols))]
        for dx in (-size, 0, size):
            for dy in (-size, 0, size):
                c.new_path(); c.move_to(x + dx, y + dy); c.line_to(x + dx + math.cos(a) * l, y + dy + math.sin(a) * l)
                c.set_line_width(width); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_source_rgba(*col, alpha); c.stroke()

# moss floor: deep greens with lighter flecks and a few fallen leaves
s = cairo.ImageSurface(cairo.FORMAT_ARGB32, N, N); c = cairo.Context(s); rg = random.Random(3)
c.set_source_rgb(0.2, 0.33, 0.15); c.paint()
strokes(c, rg, 2400, N, [(0.16, 0.3, 0.12), (0.3, 0.46, 0.18), (0.38, 0.52, 0.2), (0.24, 0.38, 0.14)], width=1.8)
for k in range(70):   # leaves
    x, y, a = rg.random() * N, rg.random() * N, rg.random() * 6.28
    col = [(0.62, 0.42, 0.16), (0.5, 0.3, 0.12), (0.7, 0.55, 0.2)][rg.randrange(3)]
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            c.save(); c.translate(x + dx, y + dy); c.rotate(a); c.scale(5, 2.2); c.arc(0, 0, 1, 0, 6.28); c.restore()
            c.set_source_rgba(*col, 0.55); c.fill()
img = blotches(surf_to_np(s)[..., :3], 3, 61, 0.4).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'moss.jpg'), img, [cv2.IMWRITE_JPEG_QUALITY, 86])

# dirt path: warm packed earth, pebbles, leaf litter
s = cairo.ImageSurface(cairo.FORMAT_ARGB32, N, N); c = cairo.Context(s); rg = random.Random(4)
c.set_source_rgb(0.45, 0.34, 0.22); c.paint()
strokes(c, rg, 1400, N, [(0.38, 0.28, 0.18), (0.52, 0.4, 0.27), (0.42, 0.33, 0.2)], ang=(0, 6.28), width=2.4, alpha=0.4)
for k in range(160):
    x, y, r = rg.random() * N, rg.random() * N, 1.5 + rg.random() * 4
    g = 0.45 + rg.random() * 0.25
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            c.new_path(); c.arc(x + dx, y + dy, r, 0, 6.28); c.set_source_rgba(g, g * 0.92, g * 0.85, 0.7); c.fill()
for k in range(90):
    x, y, a = rg.random() * N, rg.random() * N, rg.random() * 6.28
    col = [(0.66, 0.44, 0.16), (0.55, 0.32, 0.12), (0.74, 0.58, 0.22)][rg.randrange(3)]
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            c.save(); c.translate(x + dx, y + dy); c.rotate(a); c.scale(6, 2.6); c.arc(0, 0, 1, 0, 6.28); c.restore(); c.set_source_rgba(*col, 0.6); c.fill()
img = blotches(surf_to_np(s)[..., :3], 4, 62, 0.3).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, 'dirt.jpg'), img, [cv2.IMWRITE_JPEG_QUALITY, 86])

# bark: long vertical ridges, warm brown with grey and moss tones (tiles both ways)
W, H = 512, 1024
v = np.zeros((H, W), np.float32); rb = np.random.default_rng(7)
for k in range(46):
    x0 = rb.random() * W; w = 6 + rb.random() * 16; amp = rb.random() * 10; ph = rb.random() * 6.28
    yy = np.arange(H)[:, None]; xx = np.arange(W)[None, :]
    cx = x0 + amp * np.sin(yy / H * 2 * np.pi * 2 + ph)
    for off in (-W, 0, W): v += np.exp(-((xx - cx - off) / w) ** 2) * (0.5 + rb.random() * 0.5)
v = v / v.max(); n = tile_noise(W, 6, 71, 4); n = cv2.resize(n, (W, H))
ridge = np.clip(v * 0.75 + n * 0.35, 0, 1)
base = np.array([62, 84, 104], np.float32)   # BGR warm brown
hi = np.array([120, 140, 150], np.float32); moss = np.array([50, 120, 80], np.float32)
img = base * (0.55 + ridge[..., None] * 0.6) + (hi - base) * (ridge[..., None] ** 3) * 0.6
mk = cv2.resize(tile_noise(W, 3, 72, 3), (W, H))[..., None]; img = img * (1 - np.clip(mk - 0.55, 0, 1) * 1.6) + moss * np.clip(mk - 0.55, 0, 1) * 1.6
cv2.imwrite(os.path.join(OUT, 'bark.jpg'), np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 86])

# fern frond (alpha card): a curved spine with paired leaflets
F = 256; s = cairo.ImageSurface(cairo.FORMAT_ARGB32, F, F); c = cairo.Context(s); rg = random.Random(8)
def spine(t): return (F * 0.5 + math.sin(t * 1.4) * F * 0.08, F * 0.97 - t * F * 0.92)
for i in range(30):
    t = i / 30; x, y = spine(t); l = (1 - t) ** 0.7 * F * 0.22 + 4
    for sd in (-1, 1):
        c.save(); c.translate(x, y); c.rotate(sd * (1.15 - t * 0.4) - math.pi / 2 * 0); c.rotate(-math.pi / 2 + sd * (math.pi / 2 - 0.35))
        c.scale(l, l * 0.22); c.arc(0.5, 0, 0.5, 0, 6.28); c.restore()
        g = 0.42 + t * 0.2 + rg.random() * 0.06; c.set_source_rgba(0.3 * g / 0.5, 0.62 * g / 0.5, 0.2 * g / 0.5, 1); c.fill()
c.new_path(); x, y = spine(0); c.move_to(x, y)
for i in range(1, 31): x, y = spine(i / 30); c.line_to(x, y)
c.set_line_width(2.2); c.set_source_rgba(0.25, 0.4, 0.15, 1); c.stroke()
cv2.imwrite(os.path.join(OUT, 'fern.png'), surf_to_np(s))

# leaf clump (alpha card) for the canopy and bushes: many soft painted leaves
L = 256; s = cairo.ImageSurface(cairo.FORMAT_ARGB32, L, L); c = cairo.Context(s); rg = random.Random(9)
for k in range(160):
    a = rg.random() * 6.28; r = math.sqrt(rg.random()) * L * 0.38; x, y = L / 2 + math.cos(a) * r, L / 2 + math.sin(a) * r
    c.save(); c.translate(x, y); c.rotate(rg.random() * 6.28); c.scale(13 + rg.random() * 7, 6 + rg.random() * 3); c.arc(0, 0, 1, 0, 6.28); c.restore()
    g = 0.55 + rg.random() * 0.45 * (1 - r / (L * 0.4)) * 0.8
    c.set_source_rgba(0.42 * g, 0.66 * g, 0.24 * g, 1); c.fill()
cv2.imwrite(os.path.join(OUT, 'leaves.png'), surf_to_np(s))
print('done')
