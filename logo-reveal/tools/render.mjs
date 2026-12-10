// Render the scene frame by frame in headless Chromium, then assemble with ffmpeg.
//   node tools/render.mjs                       -> out/infinite_signature_reveal.mp4
//   node tools/render.mjs --stills 2,6.5,9 ...  -> out/stills/*.jpg (quick look)
//   options: --w 1920 --h 1080 --fps 25 --shots 1,2 (render only some shots)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// playwright is pre-installed globally in this environment; plain require() finds it via NODE_PATH
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 1920), H = +arg('h', 1080), FPS = +arg('fps', 25);
const OUT = path.join(ROOT, 'out');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff': 'font/woff' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${port}/web/index.html?render&w=${W}&h=${H}`);
await page.evaluate(() => window.ready);
const SHOTS = await page.evaluate(() => window.SHOTS);
const XF = await page.evaluate(() => window.XF);

async function grab(i, t, file) {
  const b64 = await page.evaluate(([i, t]) => { window.renderShot(i, t); return document.querySelector('canvas').toDataURL('image/jpeg', 0.95).split(',')[1]; }, [i, t]);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
}
const shotAt = (t) => { let i = 0; SHOTS.forEach((s, j) => { if (t >= s.t0) i = j; }); return i; };

const stills = arg('stills');
if (stills) {
  fs.mkdirSync(path.join(OUT, 'stills'), { recursive: true });
  for (const t of stills.split(',').map(Number)) {
    const f = path.join(OUT, 'stills', `t${t.toFixed(2).padStart(5, '0')}.jpg`);
    const s = Date.now(); await grab(shotAt(t), t, f); console.log(f, Date.now() - s, 'ms');
  }
} else {
  const only = arg('shots') ? arg('shots').split(',').map((n) => +n - 1) : SHOTS.map((_, i) => i);
  for (const i of only) {
    const s = SHOTS[i], dir = path.join(OUT, 'frames', `shot${i + 1}`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const n = Math.round((s.t1 - s.t0) * FPS), t0 = Date.now();
    for (let f = 0; f < n; f++) await grab(i, s.t0 + f / FPS, path.join(dir, `${String(f).padStart(4, '0')}.jpg`));
    console.log(`shot ${i + 1}: ${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', path.join(OUT, `shot${i + 1}.mp4`)]);
  }
  // dissolve the shots together
  const inputs = SHOTS.flatMap((_, i) => ['-i', path.join(OUT, `shot${i + 1}.mp4`)]);
  let chain = '', prev = '[0:v]', acc = SHOTS[0].t1 - SHOTS[0].t0;
  for (let i = 1; i < SHOTS.length; i++) {
    const offset = (acc - XF).toFixed(3), label = i === SHOTS.length - 1 ? '[v]' : `[x${i}]`;
    chain += `${prev}[${i}:v]xfade=transition=fade:duration=${XF}:offset=${offset}${label};`;
    acc += (SHOTS[i].t1 - SHOTS[i].t0) - XF; prev = label;
  }
  const final = path.join(OUT, 'infinite_signature_reveal.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', chain.slice(0, -1), '-map', '[v]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', final]);
  console.log('wrote', final);
}
await browser.close(); server.close();
