// INFINITE SIGNATURE – 3D gold logo reveal on a cracked plaster wall.
// Open web/index.html through a static server for a realtime preview;
// tools/render.mjs drives window.renderShot() frame by frame for the final video.
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const q = new URLSearchParams(location.search);
const W = +q.get('w') || 1920, H = +q.get('h') || 1080;
const RENDER_MODE = q.has('render');

// ---------------------------------------------------------------- shots
// Times are seconds on the global 22 s timeline. Each shot overlaps the next
// by XF seconds; the dissolve itself is done by ffmpeg (xfade) after rendering.
// from/to: camera position, look: look-at target, roll in degrees.
export const XF = 0.4;
export const SHOTS = [
  { t0: 0.0, t1: 4.4, from: [-7.6, -1.6, 3.4], to: [-3.2, -1.2, 3.1], lookFrom: [-3.4, 1.25, 0], lookTo: [0.8, 1.25, 0],
    roll: [-6, -3], fov: 34, aperture: 0.010, sweep: [-9, 2], fadeIn: 0.8 },
  { t0: 4.0, t1: 8.0, from: [7.2, 2.6, 4.3], to: [5.0, 1.6, 4.7], lookFrom: [0.6, 1.0, 0], lookTo: [-1.6, 0.7, 0],
    roll: [5, 2], fov: 36, aperture: 0.012, sweep: [8, -4] },
  { t0: 7.6, t1: 11.6, from: [5.6, -5.4, 8.8], to: [3.4, -4.0, 8.4], lookFrom: [0.6, -0.2, 0], lookTo: [-0.2, 0.1, 0],
    roll: [3, 1], fov: 38, aperture: 0.006, sweep: [6, -6] },
  { t0: 11.2, t1: 15.2, from: [-7.4, -4.4, 9.6], to: [-3.6, -2.6, 10.6], lookFrom: [-0.4, -0.3, 0], lookTo: [0.2, -0.2, 0],
    roll: [-4, -2], fov: 36, aperture: 0.005, sweep: [-7, 5] },
  { t0: 14.8, t1: 17.6, from: [-3.2, -3.4, 3.3], to: [-0.6, -3.0, 3.6], lookFrom: [-0.6, -0.75, 0], lookTo: [1.6, -0.65, 0],
    roll: [-7, -4], fov: 34, aperture: 0.012, sweep: [-5, 4] },
  { t0: 17.2, t1: 22.0, from: [0.7, -0.6, 14.6], to: [0.0, -0.05, 12.6], lookFrom: [0.1, -0.05, 0], lookTo: [0.0, 0.0, 0],
    roll: [1.2, 0], fov: 35, aperture: 0.003, sweep: [-12, 12], sweepWindow: [0.25, 0.75] },
];
export const DURATION = 22.0;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05090a);
scene.fog = new THREE.FogExp2(0x0b1414, 0.018); // far wall falls off into darkness
const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.7;

// ---------------------------------------------------------------- wall
const texLoader = new THREE.TextureLoader();
const loadTex = (url, srgb) => new Promise((res, rej) => texLoader.load(url, (t) => {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  res(t);
}, undefined, rej));

async function buildWall() {
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTex('../assets/wall_color.jpg', true),
    loadTex('../assets/wall_normal.jpg', false),
    loadTex('../assets/wall_rough.jpg', false),
  ]);
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap, normalScale: new THREE.Vector2(1.6, 1.6),
    metalness: 0.0, envMapIntensity: 0.10, color: 0x93a8a8,
  });
  // big enough that no grazing camera ever sees its edge; the maps are seamless tiles
  for (const t of [map, normalMap, roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 8); t.offset.set(-0.5, -0.5); }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(224, 140), mat);
  wall.receiveShadow = true;
  scene.add(wall);
}

// ---------------------------------------------------------------- logo
// The SVGs are traced at 4x the 720x467 source; 200 svg px = 1 world unit.
const PX = 1 / 200;
const CENTER = { x: 360 * 4, y: 256 * 4 };

const goldFace = new THREE.MeshPhysicalMaterial({
  color: 0xf4c868, metalness: 1, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.18, envMapIntensity: 1.35,
});
const goldSide = new THREE.MeshPhysicalMaterial({
  color: 0xc08a34, metalness: 1, roughness: 0.34, envMapIntensity: 1.1,
});
const silverFace = new THREE.MeshPhysicalMaterial({
  color: 0xe9edf2, metalness: 1, roughness: 0.2, clearcoat: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 1.3,
});
const silverSide = new THREE.MeshPhysicalMaterial({
  color: 0xa9b0b8, metalness: 1, roughness: 0.3, envMapIntensity: 1.1,
});

// extrusion settings per part, in svg px
const PARTS = {
  title:     { depth: 62, bevel: 5,   mats: [goldFace, goldSide] },
  signature: { depth: 30, bevel: 1.6, mats: [silverFace, silverSide] },
  ornament:  { depth: 26, bevel: 1.4, mats: [goldFace, goldSide] },
  tagline:   { depth: 20, bevel: 1.0, mats: [goldFace, goldSide] },
};
function partFor(file, cy) {
  if (file === 'white') return 'signature';
  if (cy < 240 * 4) return 'title';
  if (cy < 328 * 4) return 'ornament';
  return 'tagline';
}

async function buildLogo() {
  const logo = new THREE.Group();
  // flip svg's y-down into world y-up; three flips face winding for negative scale
  logo.scale.set(PX, -PX, PX);
  logo.position.set(-CENTER.x * PX, CENTER.y * PX, 0);
  for (const file of ['gold', 'white']) {
    const text = await (await fetch(`../assets/${file}.svg`)).text();
    const data = new SVGLoader().parse(text);
    const buckets = {};
    for (const path of data.paths) {
      for (const shape of SVGLoader.createShapes(path)) {
        const pts = shape.getPoints(4);
        let cy = 0; for (const p of pts) cy += p.y; cy /= pts.length;
        (buckets[partFor(file, cy)] ||= []).push(shape);
      }
    }
    for (const [part, shapes] of Object.entries(buckets)) {
      const cfg = PARTS[part];
      const geo = new THREE.ExtrudeGeometry(shapes, {
        depth: cfg.depth, bevelEnabled: true, bevelThickness: cfg.bevel, bevelSize: cfg.bevel,
        bevelSegments: 3, curveSegments: 10,
      });
      geo.translate(0, 0, cfg.bevel); // back face sits on the wall
      const mesh = new THREE.Mesh(geo, cfg.mats);
      mesh.castShadow = true; mesh.receiveShadow = true;
      logo.add(mesh);
    }
  }
  scene.add(logo);
}

// ---------------------------------------------------------------- lights
scene.add(new THREE.HemisphereLight(0xbfe4e0, 0x1a2624, 0.22));

const key = new THREE.DirectionalLight(0xfff0d6, 3.6);
key.position.set(-6.5, 8.5, 10);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
Object.assign(key.shadow.camera, { left: -11, right: 11, top: 7, bottom: -7, near: 1, far: 40 });
key.shadow.radius = 5;
key.shadow.blurSamples = 16;
key.shadow.bias = -0.0004;
scene.add(key);

const fill = new THREE.DirectionalLight(0x8fd2d6, 0.55);
fill.position.set(9, -3, 7);
scene.add(fill);

const sweep = new THREE.SpotLight(0xffe0aa, 0, 0, 0.22, 1.0, 0);
sweep.position.set(0, 3.5, 9);
scene.add(sweep, sweep.target);

// ---------------------------------------------------------------- dust
function makeDust() {
  const N = 1400;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,240,210,1)'); grd.addColorStop(0.35, 'rgba(255,240,210,0.35)'); grd.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const rand = mulberry32(42);
  const base = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    base[i * 3] = (rand() - 0.5) * 30; base[i * 3 + 1] = (rand() - 0.5) * 18; base[i * 3 + 2] = 0.3 + rand() * 9;
    seed[i] = rand() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  const mat = new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(c), size: 0.045, transparent: true, opacity: 0.55,
    depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff2dc,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData = { base, seed, N };
  scene.add(pts);
  return pts;
}
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function updateDust(pts, t) {
  const { base, seed, N } = pts.userData;
  const p = pts.geometry.attributes.position.array;
  for (let i = 0; i < N; i++) {
    const s = seed[i];
    p[i * 3]     = base[i * 3]     + 0.18 * t + 0.25 * Math.sin(t * 0.4 + s);
    p[i * 3 + 1] = base[i * 3 + 1] + 0.06 * t + 0.2 * Math.sin(t * 0.33 + s * 1.7);
    p[i * 3 + 2] = base[i * 3 + 2] + 0.15 * Math.sin(t * 0.27 + s * 0.6);
  }
  pts.geometry.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------- post
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(1);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.005, maxblur: 0.012 });
composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fade: { value: 1 }, res: { value: new THREE.Vector2(W, H) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float fade; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p*vec2(443.897,441.423)); p += dot(p, p.yx+19.19); return fract((p.x+p.y)*p.x); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(c * vec3(0.90,1.03,1.05) + vec3(0.0,0.010,0.014), c * vec3(1.04,1.0,0.92), smoothstep(0.25,0.85,l)); // teal shadows, warm highlights
      c = smoothstep(vec3(-0.03), vec3(1.04), c);                       // gentle s-curve
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.8);
      c *= 1.0 - dot(d,d) * 1.3;                         // vignette
      c += (hash(vUv*res + fract(time*7.13)*97.0) - 0.5) * 0.045;       // film grain
      gl_FragColor = vec4(c * fade, 1.0);
    }`,
});
composer.addPass(grade);

// ---------------------------------------------------------------- animation
let dust;
const V = (a) => new THREE.Vector3(...a);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = Math.min(1, Math.max(0, k)); const s = k * k * (3 - 2 * k); return lerp(k, s, 0.45); };

function applyShot(i, t) {
  const s = SHOTS[i];
  const k = ease((t - s.t0) / (s.t1 - s.t0));
  camera.position.copy(V(s.from).lerp(V(s.to), k));
  const look = V(s.lookFrom).lerp(V(s.lookTo), k);
  camera.fov = s.fov; camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
  camera.rotateZ(THREE.MathUtils.degToRad(lerp(s.roll[0], s.roll[1], k)));

  bokeh.uniforms.focus.value = camera.position.distanceTo(look);
  bokeh.uniforms.aperture.value = s.aperture;

  // light sweep across the letters
  const [w0, w1] = s.sweepWindow || [0, 1];
  const sk = Math.min(1, Math.max(0, ((t - s.t0) / (s.t1 - s.t0) - w0) / (w1 - w0)));
  const sx = lerp(s.sweep[0], s.sweep[1], sk);
  sweep.position.set(sx, 3.5, 9);
  sweep.target.position.set(sx * 0.55, 0.2, 0);
  sweep.intensity = 5.5 * Math.sin(Math.PI * sk);

  key.intensity = 3.6 * (1 + 0.025 * Math.sin(t * 9.1) * Math.sin(t * 3.7)); // faint flicker
  updateDust(dust, t);

  let fade = 1;
  if (s.fadeIn) fade = Math.min(1, (t - s.t0) / s.fadeIn);
  grade.uniforms.fade.value = fade * fade;
  grade.uniforms.time.value = t;
}

function shotAt(t) { let i = 0; for (let j = 0; j < SHOTS.length; j++) if (t >= SHOTS[j].t0) i = j; return i; }

window.renderShot = (i, t) => { applyShot(i, t); composer.render(); };
window.SHOTS = SHOTS; window.DURATION = DURATION; window.XF = XF;

window.ready = (async () => {
  await Promise.all([buildWall(), buildLogo()]);
  dust = makeDust();
  return true;
})();

if (!RENDER_MODE) {
  const hud = document.getElementById('hud');
  window.ready.then(() => {
    const start = performance.now();
    const loop = () => {
      const t = ((performance.now() - start) / 1000) % DURATION;
      const i = shotAt(t);
      window.renderShot(i, t);
      hud.textContent = `t=${t.toFixed(2)}s shot ${i + 1}`;
      requestAnimationFrame(loop);
    };
    loop();
  });
}
