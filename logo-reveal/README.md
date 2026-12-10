# INFINITE SIGNATURE — 3D gold logo reveal

A 22 s, 1920×1080, 25 fps motion-graphics logo reveal in the style of the sample
(`Contoh.mp4`): the logo extruded as polished gold/silver 3D letters on a cracked
teal plaster wall, filmed by a moving camera in six shots joined by dissolves,
ending on a front-on hold.

## How it is built

| Step | File | What it does |
|---|---|---|
| Logo → vectors | `tools/masks.py` | Splits `source/logo.jpg` into gold and silver layers (4× upscale, smoothed threshold). The tagline is too soft in the JPEG to trace, so it is set in Michroma at the same box. `potrace` turns the masks into `assets/gold.svg` / `assets/white.svg`. |
| Wall texture | `tools/wall.py` | Procedural, seamless cracked plaster: color, normal and roughness maps. |
| 3D scene | `web/scene.js` | three.js: extruded logo (gold face + darker gold sides, silver SIGNATURE), soft key-light shadows, moving light sweep, floating dust, depth of field, bloom, teal/gold grade, vignette, grain. Camera shots are in the `SHOTS` table. |
| Render | `tools/render.mjs` | Drives headless Chromium frame by frame, encodes each shot, dissolves them with ffmpeg `xfade`. |

## Usage

```bash
npm install
npm run assets                       # only if the logo changes (needs potrace, numpy, scipy, pillow)
node tools/render.mjs --stills 2,9.5,21.9   # quick look -> out/stills/
node tools/render.mjs                # full video -> out/infinite_signature_reveal.mp4
node tools/render.mjs --shots 6      # re-render one shot (then run the full command to re-join)
```

Realtime preview: serve this folder (`python3 -m http.server`) and open `/web/index.html`.

Software WebGL takes about 6 s per 1080p frame, so a full render is about an hour.
