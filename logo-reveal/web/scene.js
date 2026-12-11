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
// Camera plan copied from the sample: hard cuts at 3.96 / 8.12 / 11.84 / 15.68 s.
// The camera mostly sits below the logo looking up, so the dark under-sides of the
// letters show. from/to: camera position, look: look-at target, roll in degrees,
// ease: 'linear' | 'inout' | 'out' (fast start, long settle).
export const SHOTS = [
  // 1. close, below-right, title running down to the right, slow creep
  { t0: 0.00, t1: 3.96, from: [4.6, -2.6, 3.3], to: [3.6, -2.3, 3.1], lookFrom: [-0.6, 1.35, 0], lookTo: [-1.3, 1.3, 0],
    roll: [-17, -15], fov: 40, aperture: 0.004, ease: 'linear' },
  // 2. grazing along the wall from the lower left, tracking right, letters rising
  { t0: 3.96, t1: 8.12, from: [-10.5, -3.4, 1.7], to: [-6.8, -3.0, 1.9], lookFrom: [-2.4, 1.0, 0], lookTo: [1.6, 0.6, 0],
    roll: [13, 10], fov: 42, aperture: 0.006, ease: 'linear' },
  // 3. from below, logo in the upper half, drifting right and easing back
  { t0: 8.12, t1: 11.84, from: [-1.8, -7.2, 6.4], to: [1.4, -6.8, 7.4], lookFrom: [-0.8, 0.2, 0], lookTo: [0.4, 0.1, 0],
    roll: [7, 6], fov: 40, aperture: 0.003, ease: 'linear' },
  // 4. wide, oblique from the lower left, logo tilted, slow push
  { t0: 11.84, t1: 15.68, from: [-8.0, -10.0, 13.5], to: [-6.6, -8.6, 12.2], lookFrom: [0.2, -0.1, 0], lookTo: [0.1, -0.1, 0],
    roll: [16, 15], fov: 38, aperture: 0.002, ease: 'linear' },
  // 5. starts tight on the title from below-right, pulls out and swings to the front
  { t0: 15.68, t1: 18.40, from: [4.2, -1.5, 1.9], to: [0.2, -3.4, 15.0], lookFrom: [1.2, 1.5, 0], lookTo: [0.0, 0.05, 0],
    roll: [-22, 0], fov: 40, aperture: 0.002, ease: 'out' },
  // 6. front, slightly from below, nearly locked off
  { t0: 18.40, t1: 22.00, from: [0.2, -3.4, 15.0], to: [0.05, -3.2, 14.6], lookFrom: [0.0, 0.05, 0], lookTo: [0.0, 0.05, 0],
    roll: [0, 0], fov: 40, aperture: 0.0015, ease: 'linear' },
];
export const DURATION = 22.0;

// ---------------------------------------------------------------- theme
// ?theme=stone (default, like the sample) or ?theme=marble (dark navy marble, gold veins)
const THEMES = {
  stone: {
    tex: 'wall', wallColor: 0xc4d2d0, normalScale: 2.2, wallEnv: 0.10, sky: 0x5d6e6c, fog: 0.004,
    sat: 0.66, tint: [0.90, 1.02, 1.04], lift: [0.015, 0.035, 0.04], leak: [0.42, 0.46, 0.12], layer: 0.75,
  },
  marble: {
    tex: 'marble', wallColor: 0x3a4152, normalScale: 0.5, wallEnv: 0.25, glow: 0.85, sky: 0x060a12, fog: 0.022,
    sat: 0.9, tint: [0.96, 0.98, 1.06], lift: [0.004, 0.008, 0.02], leak: [0.55, 0.36, 0.10], layer: 0.35,
  },
};
const THEME = THEMES[q.get('theme')] || THEMES.stone;
// ?style=v3: the earlier cut (thinner letters, closer ending push, no extra animated effects)
// ?style=v3bg: the v3 cut plus the animated background (moving wall, breathing light, flowing vein shimmer)
const STYLE = q.get('style') || '';
const V3 = STYLE.startsWith('v3');
const BGFX = !V3 || STYLE === 'v3bg';
const SHIMMER = STYLE === 'v3bg' && THEME.glow ? 2.0 : 0;   // light flowing along the marble's gold veins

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
scene.background = new THREE.Color(THEME.sky);
scene.fog = new THREE.FogExp2(THEME.sky, THEME.fog); // far wall falls off into darkness
const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.55;

// ---------------------------------------------------------------- wall
const texLoader = new THREE.TextureLoader();
const loadTex = (url, srgb) => new Promise((res, rej) => texLoader.load(url, (t) => {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  res(t);
}, undefined, rej));

let wallMat = null;
const WALL_TIME = { value: 0 };
async function buildWall() {
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTex(`../assets/${THEME.tex}_color.jpg`, true),
    loadTex(`../assets/${THEME.tex}_normal.jpg`, false),
    loadTex(`../assets/${THEME.tex}_rough.jpg`, false),
  ]);
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap, normalScale: new THREE.Vector2(THEME.normalScale, THEME.normalScale),
    metalness: 0.0, envMapIntensity: THEME.wallEnv, color: THEME.wallColor,
  });
  if (THEME.glow) {            // marble: the stone's own colour (navy + gold veins) shows through any lighting
    mat.emissiveMap = map; mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = THEME.glow;
  }
  // big enough that no grazing camera ever sees its edge; the maps are seamless tiles
  for (const t of [map, normalMap, roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(43, 43); t.offset.set(-0.5, -0.5); }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WALL_TIME;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          float a = fract(sin(dot(i, vec2(127.1,311.7)))*43758.5453), b = fract(sin(dot(i+vec2(1,0), vec2(127.1,311.7)))*43758.5453);
          float c = fract(sin(dot(i+vec2(0,1), vec2(127.1,311.7)))*43758.5453), d = fract(sin(dot(i+vec2(1,1), vec2(127.1,311.7)))*43758.5453);
          return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec4 texA = texture2D(map, vMapUv);
        vec4 texB = texture2D(map, vMapUv + vec2(0.371, 0.613));          // another part of the tile
        vec2 wp = vMapUv * 0.35;
        float n = vnoise(wp + vec2(uTime*0.07, -uTime*0.05)) * 0.65 + vnoise(wp*2.3 - uTime*0.11) * 0.35;
        float m = smoothstep(0.48, 0.62, n + 0.12*sin(uTime*0.9));
        vec4 tex = mix(texA, texB * vec4(1.08, 1.1, 1.1, 1.0), m * ${(BGFX ? (STYLE === 'v3bg' ? Math.max(THEME.layer, 0.6) : THEME.layer) : 0).toFixed(2)});
        diffuseColor *= tex;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float gv = clamp((texA.r - texA.b) * 3.0, 0.0, 1.0);                    // gold veins only
          vec2 fp = vMapUv * 3.0;
          float band = vnoise(fp + vec2(uTime*0.45, uTime*0.12)) * 0.6 + vnoise(fp*2.1 - vec2(uTime*0.3, -uTime*0.2)) * 0.4;
          float flow = smoothstep(0.55, 0.85, band);
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.32) * gv * flow * ${SHIMMER.toFixed(2)};
        }`);
  };
  wall.receiveShadow = true;
  scene.add(wall);
  wallMat = mat;
}

// ---------------------------------------------------------------- logo
// The SVGs are traced at 4x the 720x467 source; 200 svg px = 1 world unit.
const PX = 1 / 200;
const CENTER = { x: 360 * 4, y: 256 * 4 };
const LOGO_SCALE = 1.25, LOGO_Y = 0.1;

const goldFace = new THREE.MeshPhysicalMaterial({
  color: 0xeab84c, emissive: 0xc8962e, emissiveIntensity: 0, metalness: 1, roughness: 0.32, clearcoat: 0.15, clearcoatRoughness: 0.3, envMapIntensity: 1.2,
});
const goldSide = new THREE.MeshPhysicalMaterial({
  color: 0x2c2d22, metalness: 0.55, roughness: 0.5, envMapIntensity: 0.45,
});
const silverFace = new THREE.MeshPhysicalMaterial({
  color: 0xe9edf2, emissive: 0xdfe6ee, emissiveIntensity: 0, metalness: 1, roughness: 0.2, clearcoat: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 1.3,
});
const silverSide = new THREE.MeshPhysicalMaterial({
  color: 0x2a2f31, metalness: 0.55, roughness: 0.5, envMapIntensity: 0.45,
});

// extrusion settings per part, in svg px
const D = V3 ? [84, 40, 34, 26] : [170, 85, 70, 56];
const PARTS = {
  title:     { depth: D[0], bevel: 4,   mats: [goldFace, goldSide] },
  signature: { depth: D[1], bevel: 1.6, mats: [silverFace, silverSide] },
  ornament:  { depth: D[2], bevel: 1.4, mats: [goldFace, goldSide] },
  tagline:   { depth: D[3], bevel: 1.0, mats: [goldFace, goldSide] },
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
  // LOGO_SCALE / LOGO_Y: our logo is wide and short, the sample's is tall (ornaments above
  // and below), so it is enlarged a little and centred where the sample's logo sits.
  const S = PX * LOGO_SCALE;
  logo.scale.set(S, -S, PX);
  logo.position.set(-CENTER.x * S, CENTER.y * S + LOGO_Y, 0);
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
scene.add(new THREE.HemisphereLight(0xc6e6e4, 0x0e1817, 0.18));

const key = new THREE.DirectionalLight(0xf6f2e4, 4.2);
key.position.set(-2.5, 10, 7.5);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
Object.assign(key.shadow.camera, { left: -11, right: 11, top: 7, bottom: -7, near: 1, far: 40 });
key.shadow.radius = 3;
key.shadow.blurSamples = 16;
key.shadow.bias = -0.0004;
scene.add(key);

// soft frontal light: keeps the gold faces bright when the camera is square-on (final hold)
const front = new THREE.DirectionalLight(0xffdc9a, 1.1);
front.position.set(1.5, 2.5, 12);
scene.add(front);

// gold glints: a small warm point light glides across just in front of the letters
const glint = new THREE.PointLight(0xffe6b0, 0, 6, 2);
scene.add(glint);

const fill = new THREE.DirectionalLight(0x9fd8d8, 0.35);
fill.position.set(6, 2, 9);
scene.add(fill);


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
    map: new THREE.CanvasTexture(c), size: 0.035, transparent: true, opacity: 0.22,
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
const bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.005, maxblur: 0.004 });
composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.14, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fade: { value: 1 }, breathe: { value: 1 }, leakAmt: { value: 0.55 }, leakPos: { value: new THREE.Vector2(1.05, -0.08) }, res: { value: new THREE.Vector2(W, H) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float fade; uniform float breathe; uniform float leakAmt; uniform vec2 leakPos; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p*vec2(443.897,441.423)); p += dot(p, p.yx+19.19); return fract((p.x+p.y)*p.x); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, ${THEME.sat.toFixed(2)});                                          // a bit desaturated
      c = c * vec3(${THEME.tint.join(',')}) + vec3(${THEME.lift.join(',')});          // cyan-grey cast, lifted blacks
      c = smoothstep(vec3(-0.02), vec3(1.06), c);                         // soft s-curve
      // yellow-green light leak from the bottom-right corner, breathing slowly
      c *= breathe;                                                       // slow light breathing
      vec2 lp = leakPos;
      float leak = exp(-dot((vUv - lp)*vec2(1.0,1.4), (vUv - lp)*vec2(1.0,1.4)) * 2.6) * leakAmt;
      c = c + vec3(${THEME.leak.join(',')}) * leak;
      c = mix(c, c * vec3(1.02, 1.04, 0.8), clamp(leak, 0.0, 1.0));
      // darker top edge + vignette
      c *= mix(0.72, 1.0, smoothstep(1.0, 0.62, vUv.y));
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.8);
      c *= 1.0 - dot(d,d) * 1.1;
      c += (hash(vUv*res + fract(time*7.13)*97.0) - 0.5) * 0.045;       // film grain
      gl_FragColor = vec4(c * fade, 1.0);
    }`,
});
composer.addPass(grade);

// ---------------------------------------------------------------- animation
let dust;
const V = (a) => new THREE.Vector3(...a);
const lerp = (a, b, k) => a + (b - a) * k;
const EASE = {
  linear: (k) => k,
  inout: (k) => k * k * (3 - 2 * k),
  out: (k) => 1 - Math.pow(1 - k, 3.2),
};
const clamp01 = (k) => Math.min(1, Math.max(0, k));

// Camera path recovered from the sample video (tools/track_camera.py): one pose
// per frame at 25 fps. When it is loaded it drives the camera; SHOTS is the
// hand-made fallback.
let TRACK = null;
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3();
function applyTrack(t) {
  const F = TRACK.frames, x = t * TRACK.fps;
  const i0 = Math.min(F.length - 1, Math.floor(x)), i1 = Math.min(F.length - 1, i0 + 1);
  const cut = TRACK.cuts.includes(i1);              // never blend across a cut
  const k = cut ? 0 : x - i0;
  _p0.fromArray(F[i0].p); _p1.fromArray(F[i1].p);
  _q0.fromArray(F[i0].q); _q1.fromArray(F[i1].q);
  camera.position.copy(_p0.lerp(_p1, k));
  camera.quaternion.copy(_q0.slerp(_q1, k));
  const ek = endK(t);
  if (ek > 0) {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (fwd.z < -1e-3) {
      const hit = camera.position.clone().addScaledVector(fwd, -camera.position.z / fwd.z);
      camera.position.lerp(hit, END.push * ek);
    }
  }
  camera.fov = TRACK.fov; camera.updateProjectionMatrix();
  // focus on the wall point at the centre of the frame
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const d = dir.z < -1e-3 ? -camera.position.z / dir.z : 10;
  bokeh.uniforms.focus.value = Math.min(40, d);
  bokeh.uniforms.aperture.value = 0.0008;
}

// Ending: from ~17.8 s the camera eases closer and the letters are lifted off a
// calmer, darker wall so INFINITE SIGNATURE / ULTRA LOUNGE & KTV read clearly.
const END = { t0: 17.8, t1: 19.0, push: V3 ? 0.2 : 0.12, goldGlow: 0.32, silverGlow: 0.55, frontBoost: 0.55, wallDim: 0.45 };
function endK(t) { const k = clamp01((t - END.t0) / (END.t1 - END.t0)); return k * k * (3 - 2 * k); }

// ---- animated effects, matched to the sample: breathing light, pulsing leak, glints
const wave = (t, a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.7) * 0.6 + Math.sin(t * c + 4.1) * 0.35) / 1.95;
function animateFx(t) {
  if (!BGFX) {                                // v3 look: steady light, gently drifting leak, no glints
    grade.uniforms.breathe.value = 1; grade.uniforms.leakAmt.value = 0.55; glint.intensity = 0;
    grade.uniforms.leakPos.value.set(1.05 + 0.04 * Math.sin(t * 0.7), -0.08 + 0.05 * Math.sin(t * 0.45));
    return;
  }
  WALL_TIME.value = t;
  grade.uniforms.breathe.value = 1.0 + 0.07 * wave(t, 1.3, 2.9, 0.7);
  const pulse = 0.5 + 0.5 * wave(t, 0.9, 0.37, 1.7);                       // 0..1
  grade.uniforms.leakAmt.value = 0.15 + 0.95 * pulse * pulse;
  grade.uniforms.leakPos.value.set(1.02 + 0.08 * Math.sin(t * 0.41), -0.06 + 0.10 * Math.sin(t * 0.53 + 1.0));
  // glint passes: every 3.2 s a highlight runs left -> right across the letters
  const ph = (t % 3.2) / 3.2;
  glint.position.set(-9 + 18 * ph, 1.4 + 0.6 * Math.sin(t * 1.7), 1.6);
  glint.intensity = V3 ? 0 : 14 * Math.sin(Math.PI * Math.min(1, ph * 1.1)) ** 2;   // v3bg: background only
}

function applyShot(i, t) {
  if (TRACK) applyTrack(t);
  else {
    const s = SHOTS[i];
    const k = EASE[s.ease || 'linear'](clamp01((t - s.t0) / (s.t1 - s.t0)));
    camera.position.copy(V(s.from).lerp(V(s.to), k));
    const look = V(s.lookFrom).lerp(V(s.lookTo), k);
    camera.fov = s.fov; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    camera.rotateZ(THREE.MathUtils.degToRad(lerp(s.roll[0], s.roll[1], k)));
    bokeh.uniforms.focus.value = camera.position.distanceTo(look);
    bokeh.uniforms.aperture.value = s.aperture;
  }

  key.intensity = 4.2 * (1 + 0.025 * Math.sin(t * 9.1) * Math.sin(t * 3.7)); // faint flicker
  updateDust(dust, t);

  const ek = endK(t);
  goldFace.emissiveIntensity = END.goldGlow * ek;
  silverFace.emissiveIntensity = END.silverGlow * ek;
  front.intensity = 1.1 + END.frontBoost * ek;
  if (wallMat) wallMat.color.setHex(THEME.wallColor).multiplyScalar(1 - END.wallDim * ek);

  grade.uniforms.fade.value = 1;
  grade.uniforms.time.value = t;
  animateFx(t);
}

function shotAt(t) { let i = 0; for (let j = 0; j < SHOTS.length; j++) if (t >= SHOTS[j].t0) i = j; return i; }

window.renderShot = (i, t) => { applyShot(i, t); composer.render(); };
window.SHOTS = SHOTS; window.DURATION = DURATION;

window.ready = (async () => {
  await Promise.all([buildWall(), buildLogo()]);
  if (!q.has('notrack')) {
    const r = await fetch('../assets/camera_track.json');
    if (r.ok) TRACK = await r.json();
  }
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
