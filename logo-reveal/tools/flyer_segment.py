"""Flyer segment: camera move over the event flyer (16:9, 25 fps).

0.0-3.0 s  tight on the address panel, panning bottom-left -> bottom-right
3.0-5.0 s  eased pull-out to the full flyer
5.0-6.0 s  hold on the full flyer (slow push)

usage: python3 tools/flyer_segment.py [flyer.png] [out_dir]
writes <out_dir>/frames/%04d.jpg and <out_dir>/flyer_segment.mp4
"""
import math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

W, H, FPS, DUR = 1920, 1080, 25, 6.0
SRC = sys.argv[1] if len(sys.argv) > 1 else 'source/flyer_friday_18dec.png'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'out/flyer'
UP = 2  # pre-upscale factor for sharper close-ups

raw = Image.open(SRC).convert('RGB')
fl = raw.crop((0, 218, 1125, 2218))          # drop the black bars
FW, FH = fl.size
big = fl.resize((FW * UP, FH * UP), Image.LANCZOS)
big = big.filter(ImageFilter.UnsharpMask(radius=2.0, percent=70, threshold=2))
big_rgba = big.convert('RGBA')

# background: blurred, darkened flyer covering the frame
s = max(W / FW, H / FH) * 1.15
bg = fl.resize((int(FW * s), int(FH * s)), Image.LANCZOS)
bg = bg.crop(((bg.width - W) // 2, (bg.height - H) // 2,
              (bg.width - W) // 2 + W, (bg.height - H) // 2 + H))
bg = bg.filter(ImageFilter.GaussianBlur(40))
bg = ImageEnhance.Brightness(bg).enhance(0.35).convert('RGBA')

# camera keys in flyer pixels: (centre x, centre y, view height)
ADDR_Y, ADDR_H = 1815, 300
A0 = (330, ADDR_Y, ADDR_H)          # bottom-left of the address panel
A1 = (860, ADDR_Y, ADDR_H)          # bottom-right (phone numbers)
FULL = (FW / 2, FH / 2, FH * 1.06)  # whole flyer with a small margin
FULL2 = (FW / 2, FH / 2, FH * 1.03)


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def ease_out_in(x):  # smoother quintic for the pull-out
    x = min(max(x, 0.0), 1.0)
    return x ** 3 * (x * (6 * x - 15) + 10)


def lerp_cam(a, b, k):
    # log-interpolate the zoom, keep the anchor point stable relative to zoom
    h = math.exp(math.log(a[2]) * (1 - k) + math.log(b[2]) * k)
    w = (h - a[2]) / (b[2] - a[2]) if b[2] != a[2] else k
    return (a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, h)


def camera(t):
    if t < 3.0:
        k = ease(t / 3.0)
        x = A0[0] + (A1[0] - A0[0]) * k
        h = ADDR_H * (1 - 0.04 * k)       # tiny push while panning
        return (x, ADDR_Y, h)
    a1 = (A1[0], ADDR_Y, ADDR_H * 0.96)
    if t < 5.0:
        return lerp_cam(a1, FULL, ease_out_in((t - 3.0) / 2.0))
    k = ease((t - 5.0) / 1.0)
    return lerp_cam(FULL, FULL2, k)


rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:H, 0:W]
vig = 1 - 0.35 * (((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2) ** 1.4
vig = np.clip(vig, 0.55, 1)[..., None].astype(np.float32)


def frame(t):
    cx, cy, vh = camera(t)
    sc = H / vh                      # output px per flyer px
    inv = UP / sc
    # output (u,v) -> big image (x,y)
    ox = (cx - (W / 2) / sc) * UP
    oy = (cy - (H / 2) / sc) * UP
    fg = big_rgba.transform((W, H), Image.AFFINE, (inv, 0, ox, 0, inv, oy),
                            resample=Image.BICUBIC, fillcolor=(0, 0, 0, 0))
    # drop shadow from the alpha
    a = fg.getchannel('A')
    sh = a.filter(ImageFilter.GaussianBlur(18)).point(lambda v: int(v * 0.8))
    base = bg.copy()
    base.paste((0, 0, 0, 255), (12, 18), sh)
    base.alpha_composite(fg)
    img = np.asarray(base.convert('RGB')).astype(np.float32) / 255
    img *= vig
    img += rng.normal(0, 0.012, (H, W, 1)).astype(np.float32)
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))


def main():
    fdir = os.path.join(OUT, 'frames')
    os.makedirs(fdir, exist_ok=True)
    n = int(DUR * FPS)
    for i in range(n):
        frame(i / FPS).save(os.path.join(fdir, f'{i + 1:04d}.jpg'), quality=94)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS),
                    '-i', os.path.join(fdir, '%04d.jpg'), '-c:v', 'libx264',
                    '-crf', '18', '-pix_fmt', 'yuv420p',
                    os.path.join(OUT, 'flyer_segment.mp4')], check=True)
    print('wrote', os.path.join(OUT, 'flyer_segment.mp4'))


if __name__ == '__main__':
    main()
