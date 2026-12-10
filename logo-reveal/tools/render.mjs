// Render the scene frame by frame in headless Chromium, then assemble with ffmpeg.
//   node tools/render.mjs                       -> out/infinite_signature_reveal.mp4
//   node tools/render.mjs --stills 2,6.5,9 ...  -> out/stills/*.jpg (quick look)
//   node tools/render.mjs --w 640 --h 360 --stills 1,5 --compare sample.mp4  -> out/compare.jpg
//   options: --theme stone|marble (marble renders into out/marble/) --w 1920 --h 1080 --fps 25 --from 17.5 (re-render only the tail)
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
const THEME = arg('theme', 'stone');
const STYLE = arg('style', '');
const OUT = path.join(ROOT, 'out', (THEME === 'stone' ? '' : THEME) + (STYLE ? '_' + STYLE : ''));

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
await page.goto(`http://localhost:${port}/web/index.html?render&w=${W}&h=${H}&theme=${THEME}&style=${STYLE}`);
await page.evaluate(() => window.ready);
const SHOTS = await page.evaluate(() => window.SHOTS);
const DURATION = await page.evaluate(() => window.DURATION);

async function grab(i, t, file) {
  const b64 = await page.evaluate(([i, t]) => { window.renderShot(i, t); return document.querySelector('canvas').toDataURL('image/jpeg', 0.95).split(',')[1]; }, [i, t]);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
}
const shotAt = (t) => { let i = 0; SHOTS.forEach((s, j) => { if (t >= s.t0 - 1e-6) i = j; }); return i; };

const stills = arg('stills');
const compare = arg('compare');   // path to the sample video: tile ours under the sample at each time
if (stills) {
  const dir = path.join(OUT, 'stills');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const times = stills.split(',').map(Number);
  for (const t of times) {
    const f = path.join(dir, `t${t.toFixed(2).padStart(5, '0')}.jpg`);
    const s = Date.now(); await grab(shotAt(t), t, f); console.log(f, Date.now() - s, 'ms');
    if (compare) {
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', compare, '-frames:v', '1', '-vf', `scale=${W}:${H}`, path.join(dir, `ref${t.toFixed(2).padStart(5, '0')}.jpg`)]);
    }
  }
  if (compare) {
    const cols = times.map((t) => t.toFixed(2).padStart(5, '0'));
    const ins = cols.flatMap((c) => ['-i', path.join(dir, `ref${c}.jpg`), '-i', path.join(dir, `t${c}.jpg`)]);
    const n = cols.length * 2;
    const layout = cols.flatMap((_, k) => [`${k * W}_0`, `${k * W}_${H}`]).join('|');
    execFileSync('ffmpeg', ['-y', '-v', 'error', ...ins, '-filter_complex', `xstack=inputs=${n}:layout=${layout}`, path.join(OUT, 'compare.jpg')]);
    console.log('wrote', path.join(OUT, 'compare.jpg'), '(top: sample, bottom: ours)');
  }
} else {
  // one continuous timeline; shots change with hard cuts, like the sample
  // --from <seconds>: keep the frames already rendered before that time, redo the rest
  const dir = path.join(OUT, 'frames');
  const from = Math.round(+arg('from', 0) * FPS);
  if (!from) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const n = Math.round(DURATION * FPS), t0 = Date.now();
  for (let f = from; f < n; f++) {
    const t = f / FPS;
    await grab(shotAt(t), t, path.join(dir, `${String(f).padStart(4, '0')}.jpg`));
    if (f % 25 === 0) console.log(`frame ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  const final = path.join(OUT, 'infinite_signature_reveal.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', final]);
  console.log('wrote', final);
}
await browser.close(); server.close();
