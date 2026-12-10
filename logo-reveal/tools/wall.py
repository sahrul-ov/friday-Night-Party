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

lum = 0.42 + 0.30 * (large - 0.5) * 2 + 0.16 * (mid - 0.5) * 2 + 0.10 * (fine - 0.5) * 2
lum = lum + patch * 0.16 - halo * 0.55 - c * 0.35
lum = np.clip(lum, 0.03, 1)
teal  = np.array([0.36, 0.48, 0.48]); olive = np.array([0.52, 0.56, 0.42])
mix = np.clip(large[..., None] * 1.4 - 0.25, 0, 1)
col = (teal * (1 - mix) + olive * mix) * lum[..., None] * 1.55
col = np.clip(col, 0, 1)
Image.fromarray((col * 255).astype(np.uint8)).save(f'{out}/wall_color.jpg', quality=92)

height = 0.55 * mid + 0.25 * fine + 0.25 * patch - 1.2 * c - 0.25 * halo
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
