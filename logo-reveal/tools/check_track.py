"""Draw our logo's boxes, projected with the recovered camera, over sample frames."""
import sys, json, numpy as np, cv2
FR, TRACK, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
idx = [int(x) for x in sys.argv[4].split(',')]
tr = json.load(open(TRACK)); Wd, Hd = 960, 540
f = Hd / 2 / np.tan(np.radians(tr['fov']) / 2)
boxes = {  # world rectangles on the wall (x0, x1, y0, y1), at the letter front z
    'INFINITE': (-5.6, 5.6, 0.48, 1.92, (0, 220, 255)),
    'SIGNATURE': (-2.85, 2.85, -0.12, 0.42, (255, 255, 255)),
    'wings': (-2.9, 2.9, -1.18, -0.48, (0, 160, 255)),
    'tagline': (-3.35, 3.35, -1.92, -1.64, (0, 255, 120)),
}
def quat_to_R(x, y, z, w):
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
                     [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                     [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
tiles = []
for i in idx:
    im = cv2.cvtColor(cv2.imread(f'{FR}/{i+1:04d}.png', 0), cv2.COLOR_GRAY2BGR)
    fr = tr['frames'][i]; C = np.array(fr['p']); Rw = quat_to_R(*fr['q'])   # three camera -> world
    Rcv = (Rw @ np.diag([1, -1, -1])).T                                       # world -> opencv camera
    for name, (x0, x1, y0, y1, col) in boxes.items():
        pts = np.array([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], float)
        pc = (Rcv @ (pts - C).T).T
        if (pc[:, 2] <= 0.05).any(): continue
        uv = np.stack([f * pc[:, 0] / pc[:, 2] + Wd / 2, f * pc[:, 1] / pc[:, 2] + Hd / 2], 1)
        cv2.polylines(im, [np.int32(uv)], True, col, 2)
    cv2.putText(im, f'frame {i}', (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 255, 255), 2)
    tiles.append(cv2.resize(im, (480, 270)))
while len(tiles) % 4: tiles.append(np.zeros_like(tiles[0]))
rows = [np.hstack(tiles[r:r + 4]) for r in range(0, len(tiles), 4)]
cv2.imwrite(OUT, np.vstack(rows))
