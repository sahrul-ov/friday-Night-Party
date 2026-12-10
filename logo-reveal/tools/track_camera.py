"""Recover the sample video's camera path so our render can follow the same POV.

The logo and wall in the sample are (almost) one plane, so every frame is a
homography of that plane. We chain SIFT homographies frame to frame inside each
shot, anchor every shot to the near-frontal reference frame, then decompose the
plane->image homography with a pinhole K to get the camera pose per frame.

usage: python3 -I tools/track_camera.py <frames_dir (0001.png.. gray 960x540)> <out.json>
"""
import sys, json, cv2, numpy as np

FR, OUT = sys.argv[1], sys.argv[2]
N, Wd, Hd = 550, 960, 540
CUTS = [0, 99, 203, 296, 392, N]
REF = 525                     # near-frontal frame (t = 21 s)
# reference-frame measurements: LIBERTY spans x 245..735, cap line 185..270 (px @960)
TITLE_PX = (490.0, 227.5, 490.0)      # centre x, centre y, width
OUR_TITLE = (0.0, 1.2, 11.2)           # our INFINITE centre x, y and width (world units)

sift = cv2.SIFT_create(nfeatures=4000, contrastThreshold=0.02)
matcher = cv2.BFMatcher(cv2.NORM_L2)
mask = np.full((Hd, Wd), 255, np.uint8); mask[440:, 300:700] = 0   # screen-space watermark at the end
feats = {}
def F(i):
    if i not in feats:
        im = cv2.imread(f'{FR}/{i+1:04d}.png', 0)
        im = cv2.createCLAHE(2.0, (8, 8)).apply(im)
        feats[i] = sift.detectAndCompute(im, mask)
    return feats[i]

def H_between(a, b):
    """homography mapping pixels of frame a -> frame b, and inlier count"""
    ka, da = F(a); kb, db = F(b)
    if da is None or db is None: return None, 0
    m = matcher.knnMatch(da, db, k=2)
    good = [x for x, y in (p for p in m if len(p) == 2) if x.distance < 0.75 * y.distance]
    if len(good) < 12: return None, len(good)
    pa = np.float32([ka[g.queryIdx].pt for g in good]); pb = np.float32([kb[g.trainIdx].pt for g in good])
    H, inl = cv2.findHomography(pa, pb, cv2.RANSAC, 3.0)
    return H, int(inl.sum()) if inl is not None else 0

# 1. chain inside each shot: G[i] maps frame i -> first frame of its shot
G = {}
for s0, s1 in zip(CUTS[:-1], CUTS[1:]):
    G[s0] = np.eye(3)
    for i in range(s0 + 1, s1):
        H, n = H_between(i, i - 1)
        if H is None or n < 15:
            print('weak link', i, n); H = np.eye(3)
        G[i] = G[i - 1] @ H
    print('chained shot', s0, s1, flush=True)

# 2. anchor shots to REF. The REF shot is anchored by its own chain; every other
#    shot is anchored to whichever already-anchored frame it matches best
#    (e.g. shot 1 looks like the start of the last shot).
T = {}                                    # T[i]: frame i -> REF pixels, for anchored frames
def shot_of(i): return max(k for k in range(len(CUTS) - 1) if CUTS[k] <= i)
k_ref = shot_of(REF)
s0, s1 = CUTS[k_ref], CUTS[k_ref + 1]
for i in range(s0, s1): T[i] = np.linalg.inv(G[REF]) @ G[i]
todo = [k for k in range(len(CUTS) - 1) if k != k_ref]
while todo:
    best = (0, None, None, None)
    for k in todo:
        for c in range(CUTS[k], CUTS[k + 1], 5):
            for r in sorted(T)[::6]:
                H, n = H_between(c, r)
                if H is not None and n > best[0]: best = (n, k, c, (H, r))
    n, k, c, (H, r) = best
    print(f'anchor shot {k + 1} via frame {c} -> {r}, inliers {n}', flush=True)
    to_ref_c = T[r] @ H
    for i in range(CUTS[k], CUTS[k + 1]):
        T[i] = to_ref_c @ np.linalg.inv(G[c]) @ G[i]
    todo.remove(k)

# 3. plane (world X, Y) -> REF pixels, assuming REF is fronto-parallel
s = TITLE_PX[2] / OUR_TITLE[2]                 # px per world unit
P2R = np.array([[s, 0, TITLE_PX[0] - s * OUR_TITLE[0]],
                [0, -s, TITLE_PX[1] + s * OUR_TITLE[1]],
                [0, 0, 1]])

def frame_plane_H(i):
    return np.linalg.inv(T[i]) @ P2R            # plane -> frame i

def focal_from_H(H):
    # zero-skew, square pixels, principal point at centre; solve |r1|=|r2| and r1.r2=0 for f
    K0 = np.array([[1, 0, Wd / 2], [0, 1, Hd / 2], [0, 0, 1.0]])
    h = np.linalg.inv(K0) @ H
    h1, h2 = h[:, 0], h[:, 1]
    fs = []
    d1 = h1[0] * h2[0] + h1[1] * h2[1]
    if abs(h1[2] * h2[2]) > 1e-12:
        f2 = -d1 / (h1[2] * h2[2]); fs.append(f2)
    den = h1[2] ** 2 - h2[2] ** 2
    if abs(den) > 1e-12:
        f2 = -((h1[0] ** 2 + h1[1] ** 2) - (h2[0] ** 2 + h2[1] ** 2)) / den; fs.append(f2)
    fs = [np.sqrt(x) for x in fs if x > 0]
    return fs

Hs = {i: frame_plane_H(i) for i in range(N)}
est = []
for i in range(N):
    for f in focal_from_H(Hs[i]):
        if 200 < f < 5000: est.append(f)
f = float(np.median(est)) if est else 800.0
print('focal estimates: median', f, 'n', len(est), 'p25/p75', np.percentile(est, 25) if est else None, np.percentile(est, 75) if est else None)
K = np.array([[f, 0, Wd / 2], [0, f, Hd / 2], [0, 0, 1.0]])
fov = float(np.degrees(2 * np.arctan(Hd / 2 / f)))

def pose(H):
    M = np.linalg.inv(K) @ H
    lam = 2.0 / (np.linalg.norm(M[:, 0]) + np.linalg.norm(M[:, 1]))
    r1, r2, t = M[:, 0] * lam, M[:, 1] * lam, M[:, 2] * lam
    if t[2] < 0: r1, r2, t = -r1, -r2, -t     # plane must be in front of the camera
    R = np.column_stack([r1, r2, np.cross(r1, r2)])
    U, _, Vt = np.linalg.svd(R); R = U @ Vt
    C = -R.T @ t                                # camera centre in world
    # OpenCV camera (x right, y down, z forward) -> three.js (x right, y up, looks -z)
    Rw = R.T @ np.diag([1, -1, -1])
    q = rot_to_quat(Rw)
    return C, q

def rot_to_quat(m):
    tr = m[0, 0] + m[1, 1] + m[2, 2]
    if tr > 0:
        S = np.sqrt(tr + 1.0) * 2; w = 0.25 * S; x = (m[2, 1] - m[1, 2]) / S; y = (m[0, 2] - m[2, 0]) / S; z = (m[1, 0] - m[0, 1]) / S
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        S = np.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2; w = (m[2, 1] - m[1, 2]) / S; x = 0.25 * S; y = (m[0, 1] + m[1, 0]) / S; z = (m[0, 2] + m[2, 0]) / S
    elif m[1, 1] > m[2, 2]:
        S = np.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2; w = (m[0, 2] - m[2, 0]) / S; x = (m[0, 1] + m[1, 0]) / S; y = 0.25 * S; z = (m[1, 2] + m[2, 1]) / S
    else:
        S = np.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2; w = (m[1, 0] - m[0, 1]) / S; x = (m[0, 2] + m[2, 0]) / S; y = (m[1, 2] + m[2, 1]) / S; z = 0.25 * S
    return [float(x), float(y), float(z), float(w)]

frames = []
for i in range(N):
    C, q = pose(Hs[i])
    frames.append({'p': [float(v) for v in C], 'q': q})
json.dump({'fps': 25, 'fov': fov, 'cuts': CUTS, 'frames': frames}, open(OUT, 'w'))
print('fov', fov)
for i in [0, 50, 98, 99, 150, 202, 203, 250, 295, 296, 350, 391, 392, 410, 430, 460, 500, 549]:
    print(i, np.round(frames[i]['p'], 2))

# 4. smooth the per-frame poses inside each shot (frame-to-frame SIFT chaining jitters a little)
from scipy.ndimage import gaussian_filter1d
P = np.array([fr['p'] for fr in frames]); Q = np.array([fr['q'] for fr in frames])
for i in range(1, N):                                  # keep quaternion signs continuous
    if np.dot(Q[i], Q[i - 1]) < 0: Q[i] = -Q[i]
for s0, s1 in zip(CUTS[:-1], CUTS[1:]):
    P[s0:s1] = gaussian_filter1d(P[s0:s1], 2.0, axis=0, mode='nearest')
    Q[s0:s1] = gaussian_filter1d(Q[s0:s1], 2.0, axis=0, mode='nearest')
Q /= np.linalg.norm(Q, axis=1, keepdims=True)
for i in range(N):
    frames[i] = {'p': [round(float(v), 5) for v in P[i]], 'q': [round(float(v), 6) for v in Q[i]]}
json.dump({'fps': 25, 'fov': round(fov, 4), 'cuts': CUTS, 'frames': frames}, open(OUT, 'w'))
print('smoothed and wrote', OUT)
