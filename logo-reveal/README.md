# INFINITE SIGNATURE — 3D gold logo reveal

A 22 s, 1920×1080, 25 fps motion-graphics logo reveal in the style of the sample
(`Contoh.mp4`): the logo extruded as polished gold/silver 3D letters on a cracked
teal plaster wall. The camera follows the sample's own camera path (same angles,
moves and hard cuts at 3.96 / 8.12 / 11.84 / 15.68 s), recovered from the sample
by feature tracking, and ends on the same front-on hold.

## How it is built

| Step | File | What it does |
|---|---|---|
| Logo → vectors | `tools/masks.py` | Splits `source/logo.jpg` into gold and silver layers (4× upscale, smoothed threshold). The tagline is too soft in the JPEG to trace, so it is set in Michroma at the same box. `potrace` turns the masks into `assets/gold.svg` / `assets/white.svg`. |
| Marble theme | `tools/wall_marble.py` | Dark navy marble with gold and silver veins (seamless) for `?theme=marble` / `--theme marble`. |
| Wall texture | `tools/wall.py` | Procedural, seamless cracked plaster with peeled damask wallpaper, faint number scribbles and line-art: color, normal and roughness maps. |
| Camera path | `tools/track_camera.py` | SIFT homographies of the sample's wall plane, chained within each shot and anchored to the frontal frame, decomposed into one camera pose per frame → `assets/camera_track.json`. `tools/check_track.py` draws our logo boxes through that camera over the sample frames to verify. |
| 3D scene | `web/scene.js` | three.js: extruded logo (gold face + darker gold sides, silver SIGNATURE), top key light with letter shadows, near-black letter sides, faint dust, light depth of field, cyan-grey grade with a yellow-green light leak, vignette, grain. The camera plays `assets/camera_track.json` (`?notrack` falls back to the hand-made `SHOTS`). |
| Render | `tools/render.mjs` | Drives headless Chromium frame by frame over the 22 s timeline and encodes with ffmpeg. `--compare sample.mp4` tiles stills under the sample's frames. |

## Usage

```bash
npm install
npm run assets                       # only if the logo changes (needs potrace, numpy, scipy, pillow)
node tools/render.mjs --stills 2,9.5,21.9   # quick look -> out/stills/
node tools/render.mjs                # full video -> out/infinite_signature_reveal.mp4
node tools/render.mjs --theme marble # dark marble background -> out/marble/infinite_signature_reveal.mp4
node tools/render.mjs --w 640 --h 360 --stills 1,9,21 --compare Contoh.mp4   # side-by-side check
# re-track the camera (frames = the sample at 960x540, gray, 0001.png...):
python3 -I tools/track_camera.py frames/ assets/camera_track.json
```

Realtime preview: serve this folder (`python3 -m http.server`) and open `/web/index.html`.

Software WebGL takes about 6 s per 1080p frame, so a full render is about an hour.

## Flyer ending (19–25 s)

```
python3 tools/flyer_segment.py source/flyer_friday_18dec.png out/flyer   # 6 s camera move
tools/join_flyer.sh out/infinite_signature_reveal.mp4 out/flyer/flyer_segment.mp4 out/INFINITE_SIGNATURE_reveal_flyer.mp4
```
The flyer shot starts tight on the address panel, pans bottom-left → bottom-right,
then pulls back to the whole flyer; it dissolves in from the logo reveal at 19 s.
