"""Split the flat logo into gold / silver layers and write 1-bit masks for potrace."""
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
S = 4
im = Image.open(src).convert('RGB')
W, H = im.size
a = np.asarray(im.resize((W*S, H*S), Image.BICUBIC).filter(ImageFilter.GaussianBlur(S*0.6))).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
yy = np.arange(H*S)[:, None] / S
title = yy < 232                       # INFINITE rows
band  = (yy >= 270) & (yy < 325)       # ornament
tag   = yy >= 325                      # ULTRA LOUNGE & KTV
gold = np.zeros_like(r, bool)
gold |= title & (r > 205) & (r - b > 90)              # face only, skip the dark drop-shadow
gold |= band  & (r > 110) & (r - b > 45)
gold |= tag   & (r > 95)  & (r - b > 28)
white = (yy > 225) & (yy < 270) & (np.minimum(np.minimum(r, g), b) > 135)
for name, m in [('gold', gold), ('white', white)]:
    lab, n = nd.label(m); sizes = nd.sum(m, lab, range(1, n+1))
    m = np.isin(lab, np.where(sizes > 40)[0] + 1)
    Image.fromarray(np.where(m, 0, 255).astype(np.uint8)).save(f'{out}/{name}.pbm')
    Image.fromarray(np.where(m, 255, 0).astype(np.uint8)).save(f'{out}/{name}_preview.png')

# --- tagline: the JPEG is too soft to trace, so set it in Michroma at the same box ---
from PIL import ImageDraw, ImageFont
gold_m = np.asarray(Image.open(f'{out}/gold_preview.png')) > 0
gold_m[int(325*S):] = False
x0, x1, y0, y1 = 192*S, 527*S, 338.5*S, 352*S
text = 'ULTRA LOUNGE & KTV'
cap = y1 - y0
font = ImageFont.truetype(f'{out}/michroma.woff', int(round(cap / 0.77)))
adv = [font.getlength(c) for c in text]
last_w = font.getbbox(text[-1])[2]
track = ((x1 - x0) - (sum(adv[:-1]) + last_w)) / (len(text) - 1)
canvas = Image.new('L', (W*S, H*S), 0); d = ImageDraw.Draw(canvas)
x = x0; top = font.getbbox('U')[1]
for c, w in zip(text, adv):
    d.text((x, y0 - top), c, font=font, fill=255); x += w + track
gold_m |= np.asarray(canvas) > 127
Image.fromarray(np.where(gold_m, 0, 255).astype(np.uint8)).save(f'{out}/gold.pbm')
Image.fromarray(np.where(gold_m, 255, 0).astype(np.uint8)).save(f'{out}/gold_preview.png')
