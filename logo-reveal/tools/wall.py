"""Procedural cracked plaster wall: color, normal and roughness maps."""
import sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
out = sys.argv[1]
W, H = 4096, 2560
rng = np.random.default_rng(7)

def noise(cells_x, seed):
    r = np.random.default_rng(seed)
    cy = max(2, int(cells_x * H / W))
    g = (r.random((cy, cells_x)) * 255).astype(np.uint8)
    # pad periodically, upscale, crop the middle -> seamless tile
    P = 3
    gp = np.pad(g, P, mode='wrap')
    sx, sy = W / cells_x, H / cy
    big = np.asarray(Image.fromarray(gp).resize((int(round(gp.shape[1] * sx)), int(round(gp.shape[0] * sy))), Image.BICUBIC))
    ox, oy = int(round(P * sx)), int(round(P * sy))
    return big[oy:oy + H, ox:ox + W].astype(np.float32) / 255

def fbm(base, octaves, seed):
    v, amp, tot = 0, 1, 0
    for o in range(octaves):
        v = v + noise(base * 2**o, seed + o) * amp; tot += amp; amp *= 0.55
    return v / tot

large = fbm(4, 4, 1)          # big blotches
mid   = fbm(24, 4, 11)        # plaster mottling
fine  = fbm(256, 3, 21)       # grain
patch = np.clip((fbm(6, 5, 31) - 0.52) * 9, 0, 1)   # peeled / lighter patches

# cracks: branching random walks
cr = Image.new('L', (W, H), 0); d = ImageDraw.Draw(cr)
def crack(x, y, ang, length, width, depth=0):
    pts = [(x, y)]
    for _ in range(int(length)):
        ang += rng.normal(0, 0.10)
        step = rng.uniform(8, 18)
        j = rng.normal(0, 0.55)  # jagged zig-zag around the heading
        x += np.cos(ang + j) * step; y += np.sin(ang + j) * step
        pts.append((x, y))
        if depth < 3 and rng.random() < 0.03:
            crack(x, y, ang + rng.choice([-1, 1]) * rng.uniform(0.5, 1.3), length * 0.45, max(1, width - 1), depth + 1)
    for dx in (-W, 0, W):          # draw wrapped copies so the tile stays seamless
        for dy in (-H, 0, H):
            d.line([(px + dx, py + dy) for px, py in pts], fill=255, width=int(width), joint='curve')
for _ in range(16):
    crack(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0, 2*np.pi), rng.uniform(80, 260), rng.integers(2, 5))
for _ in range(70):  # hairline cracks
    crack(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0, 2*np.pi), rng.uniform(8, 40), 1, depth=3)
c = np.asarray(cr).astype(np.float32) / 255
halo = nd.gaussian_filter(c, 9, mode='wrap')

# --- wallpaper damask showing through where the plaster has peeled -----------
def damask_tile(tw, th):
    t = Image.new('L', (tw, th), 0); g = ImageDraw.Draw(t)
    cx, cy = tw / 2, th / 2
    for sx in (-1, 1):                       # mirrored scroll motif
        for k in range(5):
            r = th * (0.08 + 0.045 * k)
            box = [cx + sx * (tw * 0.12 + r * 0.6) - r, cy - th * 0.18 + k * th * 0.07 - r,
                   cx + sx * (tw * 0.12 + r * 0.6) + r, cy - th * 0.18 + k * th * 0.07 + r]
            g.arc(box, 200 if sx > 0 else -20, 340 if sx > 0 else 160, fill=255, width=5)
        g.ellipse([cx + sx * tw * 0.3 - 14, cy + th * 0.22 - 22, cx + sx * tw * 0.3 + 14, cy + th * 0.22 + 22], outline=255, width=5)
    g.polygon([(cx, cy - th * 0.42), (cx + tw * 0.06, cy - th * 0.1), (cx, cy + th * 0.4), (cx - tw * 0.06, cy - th * 0.1)], outline=255, width=5)
    g.ellipse([cx - 26, cy - 26, cx + 26, cy + 26], outline=255, width=6)
    return np.asarray(t).astype(np.float32) / 255
tw, th = W // 16, H // 5                    # 256 x 512: divides the map exactly, so it stays seamless
dt = damask_tile(tw, th)
dt = np.maximum(dt, np.roll(np.roll(dt, tw // 2, 1), th // 2, 0) * 0.8)   # half-drop repeat
damask = nd.gaussian_filter(np.tile(dt, (H // th, W // tw)), 1.5, mode='wrap')
peel = np.clip((fbm(8, 5, 41) - 0.5) * 7, 0, 1)        # where the wallpaper shows

# --- faint scribbled numbers / ledger lines (grunge typography) ---------------
from PIL import ImageFont
ink = Image.new('L', (W, H), 0); gi = ImageDraw.Draw(ink)
fonts = [ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf', sz) for sz in (22, 30, 44, 70)]
for _ in range(60):
    x0, y0 = rng.uniform(0, W), rng.uniform(0, H)
    f = fonts[rng.integers(0, len(fonts))]
    for line in range(rng.integers(1, 6)):
        txt = ' '.join(''.join(str(rng.integers(0, 10)) for _ in range(rng.integers(2, 5))) for _ in range(rng.integers(1, 4)))
        for dx in (-W, 0, W):
            for dy in (-H, 0, H):
                gi.text((x0 + dx, y0 + dy + line * f.size * 1.3), txt, font=f, fill=int(rng.uniform(120, 255)))
for _ in range(40):                          # thin ruled lines in small bundles
    x0, y0, L = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(150, 700)
    for k in range(rng.integers(3, 9)):
        for dx in (-W, 0, W):
            for dy in (-H, 0, H):
                gi.line([(x0 + dx, y0 + dy + k * 9), (x0 + dx + L, y0 + dy + k * 9)], fill=140, width=1)
# light technical line-art: frames, dotted grids, circles, tick rulers
art = Image.new('L', (W, H), 0); ga = ImageDraw.Draw(art)
def wrapped(fn):
    for dx in (-W, 0, W):
        for dy in (-H, 0, H): fn(dx, dy)
for _ in range(26):
    x0, y0 = rng.uniform(0, W), rng.uniform(0, H); w_, h_ = rng.uniform(80, 420), rng.uniform(40, 260)
    kind = rng.integers(0, 4)
    if kind == 0:
        wrapped(lambda dx, dy: ga.rectangle([x0+dx, y0+dy, x0+dx+w_, y0+dy+h_], outline=200, width=2))
    elif kind == 1:
        for gx_ in range(int(w_ // 14)):
            for gy_ in range(int(h_ // 14)):
                wrapped(lambda dx, dy: ga.rectangle([x0+dx+gx_*14, y0+dy+gy_*14, x0+dx+gx_*14+3, y0+dy+gy_*14+3], fill=220))
    elif kind == 2:
        r_ = rng.uniform(40, 160)
        wrapped(lambda dx, dy: ga.ellipse([x0+dx-r_, y0+dy-r_, x0+dx+r_, y0+dy+r_], outline=190, width=2))
    else:
        wrapped(lambda dx, dy: ga.line([(x0+dx, y0+dy), (x0+dx+w_*1.5, y0+dy)], fill=210, width=2))
        for k in range(int(w_ * 1.5 // 12)):
            wrapped(lambda dx, dy: ga.line([(x0+dx+k*12, y0+dy), (x0+dx+k*12, y0+dy-(14 if k % 5 == 0 else 7))], fill=200, width=1))
artm = nd.gaussian_filter(np.asarray(art).astype(np.float32) / 255, 0.7, mode='wrap')
inkm = nd.gaussian_filter(np.asarray(ink).astype(np.float32) / 255, 0.8, mode='wrap')
ink_mask = np.clip((fbm(10, 4, 51) - 0.48) * 6, 0, 1)

grime = np.clip((fbm(5, 5, 61) - 0.45) * 3.2, 0, 1)    # dark, water-stained blotches

lum = 0.60 + 0.24 * (large - 0.5) * 2 + 0.18 * (mid - 0.5) * 2 + 0.14 * (fine - 0.5) * 2
lum = lum + patch * 0.20 - grime * 0.36 - halo * 0.50 - c * 0.45
lum = lum + peel * (damask * 0.10 - 0.02) - inkm * ink_mask * 0.18 + artm * 0.16
lum = np.clip(lum, 0.03, 1)
teal  = np.array([0.47, 0.56, 0.57]); olive = np.array([0.56, 0.60, 0.48])
mix = np.clip(large[..., None] * 1.3 - 0.45, 0, 1) * 0.6
col = (teal * (1 - mix) + olive * mix) * lum[..., None] * 1.6
col = np.clip(col, 0, 1)
Image.fromarray((col * 255).astype(np.uint8)).save(f'{out}/wall_color.jpg', quality=92)

height = 0.55 * mid + 0.25 * fine + 0.25 * patch - 0.2 * peel - 1.2 * c - 0.25 * halo
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
s = 18.0
n = np.dstack([-gx * s, -gy * s, np.ones_like(height)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
# OpenGL normal map convention (+Y up): image row increases downward, so flip green
n[..., 1] *= -1
Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(f'{out}/wall_normal.jpg', quality=92)
rough = np.clip(0.75 + 0.2 * (fine - 0.5) - patch * 0.15 + c * 0.2, 0, 1)
Image.fromarray((rough * 255).astype(np.uint8)).save(f'{out}/wall_rough.jpg', quality=90)
