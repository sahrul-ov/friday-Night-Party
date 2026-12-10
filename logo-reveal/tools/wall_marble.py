"""Procedural polished dark marble (navy-black with gold and silver veins): seamless color/normal/roughness maps."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
out = sys.argv[1]
W, H = 4096, 2560

def noise(cells_x, seed):
    r = np.random.default_rng(seed)
    cy = max(2, int(round(cells_x * H / W)))
    g = (r.random((cy, cells_x)) * 255).astype(np.uint8)
    P = 3; gp = np.pad(g, P, mode='wrap')
    sx, sy = W / cells_x, H / cy
    big = np.asarray(Image.fromarray(gp).resize((int(round(gp.shape[1] * sx)), int(round(gp.shape[0] * sy))), Image.BICUBIC))
    ox, oy = int(round(P * sx)), int(round(P * sy))
    return big[oy:oy + H, ox:ox + W].astype(np.float32) / 255
def fbm(base, octaves, seed):
    v, amp, tot = 0, 1, 0
    for o in range(octaves):
        v = v + noise(base * 2**o, seed + o) * amp; tot += amp; amp *= 0.55
    return v / tot

u = np.arange(W)[None, :] / W; v = np.arange(H)[:, None] / H
def veins(kx, ky, turb, seed, sharp):
    # integer periods across the tile keep it seamless; fbm turbulence bends the bands into veins
    ph = 2 * np.pi * (kx * u + ky * v) + turb * (fbm(2, 5, seed) - 0.5) * 2 * np.pi
    return np.abs(np.sin(ph)) ** sharp           # 0 on the vein, ~1 between (small exponent = thin vein)

breaks = np.clip((fbm(3, 4, 60) - 0.38) * 4, 0, 1)   # veins fade in and out along their length
v_gold = (1 - veins(1, 1, 1.3, 10, 0.05)) * breaks          # few thin gold veins
v_gold2 = (1 - veins(2, -1, 1.6, 30, 0.04)) * breaks * 0.7
v_silver = (1 - veins(1, 2, 1.1, 20, 0.10)) * (1 - breaks * 0.5)   # soft silvery drifts
v_fine = (1 - veins(5, 3, 2.0, 40, 0.03)) * 0.6          # hairlines
cloud = fbm(3, 6, 50)                            # deep mottling

base = np.array([0.020, 0.032, 0.060])           # navy-black
deep = np.array([0.045, 0.070, 0.120])
col = base + (deep - base) * np.clip(cloud * 1.6 - 0.3, 0, 1)[..., None]
silver = np.array([0.62, 0.66, 0.72]); gold = np.array([0.95, 0.72, 0.32])
col = col + silver * (v_silver * 0.16 + v_fine * 0.05)[..., None] * (0.3 + cloud[..., None])
gmask = np.clip(v_gold * 0.9 + v_gold2 * 0.6, 0, 1)
col = col * (1 - gmask[..., None] * 0.7) + gold * gmask[..., None] * 1.25
col = np.clip(col, 0, 1)
Image.fromarray((col ** (1 / 1.5) * 255).astype(np.uint8)).save(f'{out}/marble_color.jpg', quality=93)   # sqrt ~ to sRGB

height = 0.02 * cloud - 0.5 * v_fine * 0.02
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2; gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
n = np.dstack([-gx * 40, gy * 40, np.ones_like(height)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(f'{out}/marble_normal.jpg', quality=92)
rough = np.clip(0.64 + 0.12 * cloud + 0.10 * gmask, 0, 1)    # honed: soft sheen, no hot spots
Image.fromarray((rough * 255).astype(np.uint8)).save(f'{out}/marble_rough.jpg', quality=90)
