import * as THREE from '../vendor/three/three.module.min.js';
import { RoomEnvironment } from '../vendor/three/addons/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../vendor/three/addons/RoundedBoxGeometry.js';
import { quality } from './quality.js';

const root = document.documentElement;
const reduced = root.classList.contains('reduced');
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const isMobile = () => innerWidth < 900;
// Testuhr: window.__memTick(ms) rendert ein Bild zu einer festen Zeit (nur für Prüfungen, sonst performance.now)
const memNow = () => (window.__memClock != null ? window.__memClock : performance.now());
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ── Konstanten zum Tunen ─────────────────────────── */
const CFG = {
  sunStart: -0.075,      // Sonnenhöhe (Sinus) vor dem Aufgang
  sunEnd: 0.072,         // Sonnenhöhe nach dem Intro (Scheibe komplett über den Bäumen)
  sunRise: 7.5,          // Sekunden für den Sonnenaufgang
  sunR: 0.042,           // Sonnenradius in Bogenmaß (muss zu R im Shader passen)
  sunX: 0.24,            // seitlicher Versatz der Sonne
  tilt: -1.2,            // Neigung der Modultische (Grad, negativ = zur Sonne)
  gap: 0.3,              // Schichtabstand in der Explosionsansicht (7 Schichten)
  smooth: 0.09,          // Glättung der Scrollwerte
  camEase: 2.2,          // Trägheit der Hauskamera
  amber: '#7CC0DE',   // Akzent (helle CI-Farbe) für Linien und Kabel im Modul
};

/* ============================ GLSL ============================ */
const SKY = /* glsl */`
uniform vec3 uSun; uniform float uDay; uniform float uDim; uniform float uTime;
float h11(float p){ return fract(sin(p * 127.1) * 43758.5453); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(float x){ float i = floor(x); float f = fract(x); return mix(h11(i), h11(i + 1.0), f * f * (3.0 - 2.0 * f)); }
vec3 horizonCol(vec3 d){
  vec2 a = normalize(d.xz + 1e-5); vec2 b = normalize(uSun.xz + 1e-5);
  float toward = max(dot(a, b), 0.0);
  vec3 near = vec3(0.26, 0.62, 1.0); vec3 far = vec3(0.035, 0.085, 0.15);
  return mix(far, near, pow(toward, 7.0)) * (0.28 + 0.72 * uDay);
}
vec3 skyCol(vec3 d){
  float el = d.y;
  vec3 hor = horizonCol(d);
  vec2 a = normalize(d.xz + 1e-5); vec2 b = normalize(uSun.xz + 1e-5);
  float toward = max(dot(a, b), 0.0);
  vec3 mid = vec3(0.014, 0.045, 0.095) * (0.6 + 0.4 * uDay);
  vec3 zen = vec3(0.003, 0.010, 0.022);
  vec3 c = mix(hor, mid, smoothstep(0.0, 0.10, el));
  c = mix(c, zen, smoothstep(0.07, 0.62, el));
  // schmales, leuchtendes Band über dem Horizont
  c += vec3(0.30, 0.66, 1.0) * exp(-max(el, 0.0) * max(el, 0.0) * 1200.0) * pow(toward, 2.5) * 0.24 * (0.2 + 0.8 * uDay);
  // ── Die Sonne: Scheibe mit hellem Kern, Strahlenkranz und weitem Leuchten ──
  float cs = clamp(dot(d, uSun), -1.0, 1.0);
  float ang = acos(cs);
  float dayk = 0.3 + 0.7 * uDay;
  c += vec3(0.16, 0.42, 0.95) * exp(-ang * 4.0) * 0.16 * dayk;
  c += vec3(0.25, 0.60, 1.00) * exp(-ang * 9.0) * 0.55 * dayk;
  c += vec3(0.45, 0.80, 1.00) * exp(-ang * 30.0) * 1.1;
  vec3 t1 = normalize(cross(uSun, vec3(0.0, 1.0, 0.0)) + 1e-5); vec3 t2 = cross(t1, uSun);
  float ra = atan(dot(d, t2), dot(d, t1));
  float rays = pow(0.5 + 0.5 * sin(ra * 16.0 + sin(ra * 5.0 + uTime * 0.12) * 1.8), 7.0) * 0.8
             + pow(0.5 + 0.5 * sin(ra * 9.0 - uTime * 0.07 + 1.3), 10.0) * 0.6;
  float rayFall = exp(-ang * 5.5) * smoothstep(0.040, 0.075, ang);
  c += vec3(0.35, 0.72, 1.0) * rays * rayFall * 0.42 * dayk;
  float R = 0.042;
  float disc = 1.0 - smoothstep(R - 0.003, R + 0.0015, ang);
  float lim = 1.0 - clamp(ang / R, 0.0, 1.0);
  vec3 sunC = vec3(0.30, 0.82, 2.2) + vec3(0.9, 1.0, 1.15) * pow(lim, 1.6) * 1.4;
  c = mix(c, sunC, disc);
  float az = atan(d.x, -d.z);
  float mask = smoothstep(0.32, 0.62, vn(az * 7.0));
  float tl = 0.0022 + vn(az * 31.0) * 0.0014 + mask * (0.005 + vn(az * 95.0) * 0.0042 + vn(az * 270.0) * 0.0024);
  float k = smoothstep(tl + 0.0007, tl - 0.0007, el);
  c = mix(c, hor * 0.035 + vec3(0.003, 0.007, 0.013), k);
  return c;
}
`;
const SKY_VS = /* glsl */`
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }
`;
const SKY_FS = /* glsl */`
varying vec3 vDir;
void main(){
  vec3 c = skyCol(normalize(vDir)) * uDim;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;
const WORLD_VS = /* glsl */`
varying vec3 vWorld;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const GROUND_FS = /* glsl */`
varying vec3 vWorld;
void main(){
  vec3 v = vWorld - cameraPosition; float dist = length(v); vec3 vd = v / dist;
  vec3 r = reflect(vd, vec3(0.0, 1.0, 0.0));
  vec3 c = vec3(0.005, 0.0055, 0.007) + skyCol(r) * 0.03;
  float fog = 1.0 - exp(-dist * 0.011);
  c = mix(c, horizonCol(vd) * 0.16 + vec3(0.004), fog);
  gl_FragColor = vec4(c * uDim, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;
const PANEL_VS = /* glsl */`
attribute float aSeed;
varying vec3 vWorld; varying vec3 vN; varying vec3 vON; varying vec2 vUv; varying float vSeed;
void main(){
  mat4 im = mat4(1.0);
  #ifdef USE_INSTANCING
    im = instanceMatrix;
  #endif
  vec4 w = modelMatrix * im * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(im) * normal);
  vON = normal; vUv = uv; vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const PANEL_FS = /* glsl */`
uniform float uFrame; uniform float uGlow; uniform float uAlpha; uniform float uFog; uniform float uSweep; uniform float uSweepOn;
varying vec3 vWorld; varying vec3 vN; varying vec3 vON; varying vec2 vUv; varying float vSeed;
vec3 cellLayer(vec2 uv, float seed){
  // Glas-Glas-Modul mit Halbzellen: 6 Spalten x 18 Reihen, Mittelfuge zwischen oberer und unterer Hälfte
  vec2 g = uv * vec2(6.0, 18.0);
  vec2 id = floor(g); vec2 f = fract(g);
  vec2 fw = max(fwidth(g), vec2(1e-4));
  vec2 dd = min(f, 1.0 - f);
  float inC = smoothstep(0.022, 0.022 + fw.x * 1.2, dd.x) * smoothstep(0.03, 0.03 + fw.y * 1.2, dd.y);
  float fm = fwidth(uv.y) + 1e-5;
  inC *= smoothstep(0.0045, 0.0045 + fm * 1.2, abs(uv.y - 0.5));
  float h = h21(id + seed * 31.7);
  vec3 cell = mix(vec3(0.010, 0.014, 0.032), vec3(0.020, 0.028, 0.058), h);
  float detail = 1.0 - smoothstep(0.04, 0.16, max(fw.x, fw.y));
  // Multi-Busbar: viele feine Drähte längs der Zellreihe
  float bx = abs(fract(f.x * 10.0) - 0.5) / 10.0;
  float bar = 1.0 - smoothstep(0.0035, 0.0035 + fw.x, bx);
  float fy = abs(fract(f.y * 12.0) - 0.5) / 12.0;
  float finger = 1.0 - smoothstep(0.0015, 0.0015 + fw.y, fy);
  vec3 col = mix(vec3(0.016, 0.017, 0.020), cell, inC);
  col += vec3(0.085, 0.09, 0.095) * bar * inC * detail;
  col += vec3(0.02) * finger * inC * detail;
  return col;
}
void main(){
  vec3 V = normalize(vWorld - cameraPosition);
  vec3 N = normalize(vN);
  vec3 base; float gloss; float frameMask = 0.0;
  if (vON.y > 0.5) {
    vec2 uv = vUv;
    vec2 bw = vec2(0.030, 0.018) * uFrame;
    vec2 fwu = fwidth(uv) + 1e-5;
    vec2 e = min(uv, 1.0 - uv);
    float fr = (1.0 - smoothstep(bw.x, bw.x + fwu.x, e.x) * smoothstep(bw.y, bw.y + fwu.y, e.y)) * uFrame;
    vec2 inner = (uv - bw) / (1.0 - 2.0 * bw);
    base = mix(cellLayer(inner, vSeed), vec3(0.20, 0.21, 0.23), fr);
    gloss = mix(1.0, 0.35, fr);
    frameMask = fr;
  } else if (vON.y < -0.5) {
    base = vec3(0.012); gloss = 0.05;
  } else {
    base = vec3(0.16, 0.17, 0.19); gloss = 0.3; frameMask = 1.0;
  }
  vec3 R = reflect(V, N);
  float ct = clamp(dot(-V, N), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - ct, 5.0);
  vec3 col = base * (0.22 + 0.9 * max(dot(N, uSun), 0.0) * (0.3 + 0.7 * uDay));
  col += skyCol(R) * (0.05 + F) * gloss * 1.5;
  float sp = max(dot(R, uSun), 0.0);
  col += vec3(0.55, 0.85, 1.0) * (pow(sp, 1400.0) * 20.0 + pow(sp, 120.0) * 0.8) * gloss * (0.2 + 0.8 * uDay);
  col += vec3(0.25, 0.62, 0.88) * uGlow * (frameMask * 0.9 + 0.012);
  float band = exp(-pow((vWorld.x * 0.11 + 0.5) - (uSweep * 1.5 - 0.25), 2.0) * 70.0) * uSweepOn;
  col += vec3(0.45, 0.82, 1.0) * band * (frameMask * 1.6 + 0.7);
  float dist = length(vWorld - cameraPosition);
  float fog = (1.0 - exp(-dist * 0.011)) * uFog;
  col = mix(col, horizonCol(V) * 0.16 + vec3(0.004), fog);
  gl_FragColor = vec4(col * uDim, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const GLASS_FS = /* glsl */`
uniform float uOpacity;
varying vec3 vWorld; varying vec3 vN;
void main(){
  vec3 V = normalize(vWorld - cameraPosition);
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 R = reflect(V, N);
  float ct = clamp(abs(dot(V, N)), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - ct, 5.0);
  float sp = max(dot(R, uSun), 0.0);
  vec3 spec = vec3(0.6, 0.86, 1.0) * (pow(sp, 900.0) * 14.0 + pow(sp, 80.0) * 0.6);
  vec3 col = skyCol(R) * (0.3 + F) + spec + vec3(0.03, 0.035, 0.045);
  float a = clamp(0.12 + F * 0.65 + dot(spec, vec3(0.33)) * 0.5, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const GRID_FS = /* glsl */`
varying vec3 vWorld;
uniform vec3 uCenter;
void main(){
  vec2 g = vWorld.xz;
  vec2 f1 = abs(fract(g - 0.5) - 0.5) / fwidth(g);
  float l1 = 1.0 - min(min(f1.x, f1.y), 1.0);
  vec2 g5 = g / 5.0; vec2 f5 = abs(fract(g5 - 0.5) - 0.5) / fwidth(g5);
  float l5 = 1.0 - min(min(f5.x, f5.y), 1.0);
  float r = length((g - uCenter.xz) * vec2(0.8, 1.0));
  float fade = 1.0 - smoothstep(5.0, 24.0, r);
  float shadow = smoothstep(8.5, 1.5, length((g - vec2(1.8, 0.0)) * vec2(0.62, 0.9)));
  vec3 c = vec3(0.016, 0.019, 0.026) * (1.0 - shadow * 0.6);
  c += vec3(0.40, 0.44, 0.52) * (l1 * 0.05 + l5 * 0.11) * fade;
  float a = fade * 0.98;
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ============================ Helfer ============================ */
function makeRenderer(canvas, alpha = false) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
  quality.register(r); // Auflösung passt sich der Leistung an (assets/quality.js)
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.95;
  return r;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.55)');
  g.addColorStop(0.45, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const fail = (e) => { if (e) console.warn('[mem:gl]', e); root.classList.add('no-gl'); dispatchEvent(new CustomEvent('mem:gl-fail')); };

/* ============================ Bühne 1: Solarfeld & Modul ============================ */
function createStage(canvas, opts = {}) {
  if (!canvas) return null;
  // Tür-Modus (Startseite): kein Scrollen, Sonnenaufgang per Hover, gezeichnet wird nur der sichtbare Teil der Tür
  const door = opts.door || null;
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 2500);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const sunU = { value: V(0, 0, -1) }, dayU = { value: 0 };
  const timeU = { value: 0 };
  const Uenv = { uSun: sunU, uDay: dayU, uDim: { value: 1 }, uTime: timeU };
  const Umod = { uSun: sunU, uDay: dayU, uDim: { value: 1 }, uTime: timeU };

  // Himmel
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), new THREE.ShaderMaterial({ uniforms: Uenv, vertexShader: SKY_VS, fragmentShader: SKY + SKY_FS, side: THREE.BackSide, depthWrite: false }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  // Boden
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.ShaderMaterial({ uniforms: Uenv, vertexShader: WORLD_VS, fragmentShader: SKY + GROUND_FS }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);

  // Solarfeld (instanziert)
  const mob = isMobile();
  const COLS = mob ? 56 : 92, ROWS = mob ? 16 : 21;
  const panelGeo = new THREE.BoxGeometry(1.0, 0.035, 1.7);
  const sweepU = { uSweep: { value: 0 }, uSweepOn: { value: 0 } };
  const fieldMat = new THREE.ShaderMaterial({ uniforms: { ...Uenv, ...sweepU, uFrame: { value: 1 }, uGlow: { value: 0 }, uAlpha: { value: 1 }, uFog: { value: 1 } }, vertexShader: PANEL_VS, fragmentShader: SKY + PANEL_FS });
  const count = COLS * ROWS * 2;
  const field = new THREE.InstancedMesh(panelGeo, fieldMat, count);
  const seeds = new Float32Array(count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = V(1, 1, 1);
  const tilt = THREE.MathUtils.degToRad(CFG.tilt);
  const HID_R = 5, HID_C = Math.floor(COLS / 2), HID_K = 1;
  let hidIndex = 0; const hidMatrix = new THREE.Matrix4();
  let i = 0;
  for (let r = 0; r < ROWS; r++) {
    const z0 = 8 - r * 4.4;
    for (let c = 0; c < COLS; c++) {
      const x = (c - (COLS - 1) / 2) * 1.04;
      for (let k = 0; k < 2; k++) {
        const lz = (k - 0.5) * 1.73;
        const off = V(0, 0, lz).applyEuler(new THREE.Euler(tilt, 0, 0));
        p.set(x, 1.05 + off.y, z0 + off.z);
        const jitter = r === HID_R && c === HID_C && k === HID_K ? 0 : 1;
        e.set(tilt + (Math.random() - 0.5) * 0.024 * jitter, 0, (Math.random() - 0.5) * 0.018 * jitter);
        q.setFromEuler(e); m4.compose(p, q, one); field.setMatrixAt(i, m4);
        seeds[i] = Math.random();
        if (!jitter) { hidIndex = i; hidMatrix.copy(m4); }
        i++;
      }
    }
  }
  panelGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  field.instanceMatrix.needsUpdate = true; field.frustumCulled = false;
  scene.add(field);

  // Licht für Standard-Materialien (Rahmen, Rückseite)
  scene.add(new THREE.HemisphereLight(0x8fa3c4, 0x050608, 0.35));
  const sunLight = new THREE.DirectionalLight(0xbfe4ff, 1.6); scene.add(sunLight); scene.add(sunLight.target);

  // Das Modul in Schichten
  const mod = new THREE.Group(); mod.visible = false; scene.add(mod);
  const layers = [];
  const edgeMat = () => new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  // lab = Index der Beschriftung (#layers li), mehrere Schichten können eine Beschriftung teilen
  const addLayer = (obj, base, k, edgesFrom, lab) => {
    const em = edgeMat();
    (edgesFrom || [obj]).forEach((m) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), em); m.add(l); });
    obj.position.y = base; mod.add(obj); layers.push({ obj, base, k, em, lab });
  };
  // Glas-Glas-Aufbau von oben nach unten: Frontglas, Folie, Halbzellen, Folie, Rückglas, Rahmen, Anschlussdosen
  const glassMat = new THREE.ShaderMaterial({ uniforms: { ...Umod, uOpacity: { value: 1 } }, vertexShader: PANEL_VS, fragmentShader: SKY + GLASS_FS, transparent: true, depthWrite: false });
  const rearMat = new THREE.ShaderMaterial({ uniforms: { ...Umod, uOpacity: { value: 0.8 } }, vertexShader: PANEL_VS, fragmentShader: SKY + GLASS_FS, transparent: true, depthWrite: false });
  const evaMat = new THREE.MeshBasicMaterial({ color: 0xdde6f0, transparent: true, opacity: 0.06, depthWrite: false });
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.005, 1.67), glassMat); front.renderOrder = 5;
  addLayer(front, 0.019, 4, null, 0);
  const evaTop = new THREE.Mesh(new THREE.BoxGeometry(0.955, 0.002, 1.655), evaMat); evaTop.renderOrder = 4;
  addLayer(evaTop, 0.0145, 3, null, 1);
  const cellsMat = new THREE.ShaderMaterial({ uniforms: { ...Umod, uFrame: { value: 0 }, uGlow: { value: 0 }, uAlpha: { value: 1 }, uFog: { value: 0.6 } }, vertexShader: PANEL_VS, fragmentShader: SKY + PANEL_FS });
  const cells = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.004, 1.65), cellsMat);
  addLayer(cells, 0.011, 2, null, 2);
  const evaBot = new THREE.Mesh(new THREE.BoxGeometry(0.955, 0.002, 1.655), evaMat); evaBot.renderOrder = 3;
  addLayer(evaBot, 0.0075, 1, null, 1);
  const rear = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.005, 1.67), rearMat); rear.renderOrder = 2;
  addLayer(rear, 0.003, 0, null, 3);
  const frame = new THREE.Group(), alu = new THREE.MeshStandardMaterial({ color: 0xc3c8cf, roughness: 0.3, metalness: 0.92 });
  const fw = 0.028, fh = 0.032, bars = [];
  [[1.0, fh, fw, 0, 0.85 - fw / 2], [1.0, fh, fw, 0, -0.85 + fw / 2], [fw, fh, 1.7 - 2 * fw, 0.5 - fw / 2, 0], [fw, fh, 1.7 - 2 * fw, -0.5 + fw / 2, 0]]
    .forEach(([w, h, d, x, z]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), alu); m.position.set(x, 0, z); frame.add(m); bars.push(m); });
  addLayer(frame, 0.006, -1, bars, 4);
  // Drei flache Anschlussdosen in der Modulmitte (typisch für Halbzellen-Module), Kabel aus den äußeren Dosen
  const jb = new THREE.Group(), jbMat = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.6 }), jbBoxes = [];
  const JB_X = 0.3;
  [-JB_X, 0, JB_X].forEach((x) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.018, 0.065), jbMat); b.position.x = x; jb.add(b); jbBoxes.push(b); });
  const cableMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(CFG.amber), toneMapped: false });
  [-1, 1].forEach((s) => {
    const curve = new THREE.CatmullRomCurve3([V((JB_X + 0.03) * s, 0, 0.03), V((JB_X + 0.08) * s, -0.01, 0.16), V((JB_X + 0.15) * s, -0.03, 0.42)]);
    jb.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.007, 6), cableMat));
  });
  addLayer(jb, -0.024, -2, jbBoxes, 5);

  // Beschriftung der Schichten (DOM + SVG-Linien)
  const labelEls = $$('#layers li'), svg = $('#leaders'), countEl = $('#layer-count');
  const NS = 'http://www.w3.org/2000/svg';
  const leaders = labelEls.map(() => {
    const l = document.createElementNS(NS, 'line'), c = document.createElementNS(NS, 'circle');
    c.setAttribute('r', '3.5'); svg.appendChild(l); svg.appendChild(c); return { l, c };
  });
  const labelLayer = [0, 1, 2, 3, 4, 5].map((n) => layers.find((L) => L.lab === n).obj);
  const anchorLocal = [0, 1, 2, 3, 4, 5].map((n) => (n === 5 ? V(JB_X + 0.03, 0, 0) : V(0.5, 0, 0.32 - n * 0.06)));
  let labelRects = [];
  const pin = $('.module__pin');
  const measureLabels = () => {
    if (!pin) return;
    const pr = pin.getBoundingClientRect();
    labelRects = labelEls.map((li) => { const r = li.getBoundingClientRect(); return { x: r.left - pr.left, y: r.top - pr.top + 9 }; });
  };

  // Elemente für die Scroll-Messung
  const heroEl = $('.hero'), modEl = $('.module');
  const camPath = new THREE.CatmullRomCurve3([V(0, 3.0, 14), V(0.2, 6.6, 4.5), V(-1.0, 11.5, -5)]);
  const tgtPath = new THREE.CatmullRomCurve3([V(1.6, -3.0, -60), V(1.0, -3.2, -50), V(0.2, -4.0, -40)]);
  const startPos = new THREE.Vector3(), startQuat = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  hidMatrix.decompose(startPos, startQuat, tmpS);
  const MC = V(0.6, 6.8, -11.5);
  const presQuat = new THREE.Quaternion(), presEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), modPos = new THREE.Vector3(), modTgt = new THREE.Vector3();
  const sunDir = new THREE.Vector3();

  let sunSent = false;
  let doorHover = false, sweepAt = -10, autoRise = false;
  if (door) addEventListener('mem:door', (e) => { const h = e.detail === 'pv'; if (h && !doorHover) sweepAt = memNow() / 1000; doorHover = h; });
  let Q = 0, M = 0, I = reduced ? 1 : 0, introAt = null, px = 0, py = 0, tpx = 0, tpy = 0, shown = true, hidden = false, activeLayer = -1, lastOpacity = 1;
  const startIntro = () => { if (introAt == null) introAt = performance.now() / 1000; };
  if (window.__memIntro) startIntro();
  addEventListener('mem:intro', startIntro);
  if (!reduced) addEventListener('pointermove', (ev) => { tpx = ev.clientX / innerWidth - 0.5; tpy = ev.clientY / innerHeight - 0.5; }, { passive: true });

  let W = 0, H = 0;
  const resize = () => {
    const w = door ? canvas.clientWidth || innerWidth : innerWidth, h = door ? canvas.clientHeight || innerHeight : innerHeight;
    if (w === W && Math.abs(h - H) < (door ? 2 : 120) && W) return;
    W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 52 : 38; camera.updateProjectionMatrix(); sunSent = false;
    measureLabels();
  };
  resize(); addEventListener('resize', resize);
  try { renderer.compile(scene, camera); } catch (_) {}
  addEventListener('mem:layout', () => setTimeout(() => { measureLabels(); }, 100));
  document.fonts && document.fonts.ready.then(() => setTimeout(measureLabels, 50));

  function update(dt, t) {
    let clip = null, q = 0, m = 0;
    if (door) {
      const cr = canvas.getBoundingClientRect(), dr = door.getBoundingClientRect();
      const x0 = Math.max(cr.left, dr.left), x1 = Math.min(cr.right, dr.right), y0 = Math.max(cr.top, dr.top, 0), y1 = Math.min(cr.bottom, dr.bottom, innerHeight);
      if (x1 - x0 < 1 || y1 - y0 < 1) return;
      resize();
      clip = [x0 - cr.left, cr.bottom - y1, x1 - x0, y1 - y0];
    } else {
      const hr = heroEl.getBoundingClientRect(), mr = modEl.getBoundingClientRect(), vh = innerHeight;
      if (mr.bottom <= 0) { if (shown) { canvas.style.visibility = 'hidden'; shown = false; } return; }
      if (!shown) { canvas.style.visibility = ''; shown = true; resize(); }
      q = reduced ? 0 : clamp(-hr.top / Math.max(1, mr.top - hr.top));
      m = reduced ? 0 : clamp(-mr.top / Math.max(1, mr.height - vh));
    }
    const k = reduced || window.__memSnap ? 1 : 1 - Math.pow(1 - CFG.smooth, dt * 60);
    Q += (q - Q) * k; M += (m - M) * k;
    if (Math.abs(q - Q) < 1e-4) Q = q;
    if (Math.abs(m - M) < 1e-4) M = m;
    if (door) {
      // Ruhe: Sonne halb über dem Horizont. Hover: ganz hinauf, Lichtband läuft übers Feld
      if (!reduced && !autoRise && introAt != null && !matchMedia('(hover: hover)').matches && t - introAt > 1.2) { autoRise = true; doorHover = true; sweepAt = t; }
      const target = introAt == null ? 0 : doorHover ? 1 : 0.3;
      if (reduced || window.__memSnap) I = target; else { const d = target - I, st = dt * (doorHover ? 0.55 : 0.4); I += Math.abs(d) <= st ? d : Math.sign(d) * st; }
      const sw = (t - sweepAt) / 2.2;
      sweepU.uSweep.value = -1 + sw * 3; sweepU.uSweepOn.value = !reduced && sw >= 0 && sw < 1 ? Math.sin(sw * Math.PI) : 0;
    } else if (introAt != null && !reduced) I = clamp((t - introAt) / CFG.sunRise);
    px += (tpx - px) * (1 - Math.pow(1 - 0.05, dt * 60)); py += (tpy - py) * (1 - Math.pow(1 - 0.05, dt * 60));

    // Sonne
    timeU.value = t;
    const el = lerp(CFG.sunStart, CFG.sunEnd, easeOut(I)) + Q * 0.03;
    const portrait = innerWidth / innerHeight < 0.8;
    sunDir.set(portrait ? 0.07 : door ? -0.2 : CFG.sunX, 0, -1).normalize().multiplyScalar(Math.sqrt(1 - el * el)); sunDir.y = el; sunDir.normalize();
    sunU.value.copy(sunDir);
    if (!door && !sunSent && t > 1.5 && (I >= 1 || reduced) && Q < 0.002) { sunSent = true; tmpS.copy(sunDir).multiplyScalar(600).add(camera.position).project(camera); window.__memSunPx = { x: tmpS.x * 0.5 + 0.5, y: -tmpS.y * 0.5 + 0.5, r: Math.tan(CFG.sunR) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.5, w: innerWidth, h: innerHeight }; dispatchEvent(new CustomEvent('mem:sun')); }
    dayU.value = sstep(-0.05, 0.05, el);
    sunLight.position.copy(sunDir).multiplyScalar(50).add(MC); sunLight.target.position.copy(MC);
    sunLight.intensity = 0.4 + 1.4 * dayU.value;

    // Kamera vor dem Modul
    camPath.getPoint(Q, tmpA); tgtPath.getPoint(Q, tmpB);
    if (portrait) tmpB.y -= 8.9 * (1 - Q * 0.6);
    // Modul-Phase
    const w1 = easeIO(sstep(0.0, 0.3, M));
    const mob = isMobile();
    const off = mob ? V(2.7, 3.4, 8.2) : V(3.2, 2.5, 5.7);
    const swing = (M - 0.5) * 0.6;
    modPos.copy(MC).add(V(off.x * Math.cos(swing) + off.z * Math.sin(swing), off.y, off.z * Math.cos(swing) - off.x * Math.sin(swing)));
    modTgt.copy(MC).add(mob ? V(0, -0.2, 0) : V(-0.62, -0.05, 0));
    camPos.lerpVectors(tmpA, modPos, w1); camTgt.lerpVectors(tmpB, modTgt, w1);
    // leichte Zeiger-Parallaxe
    camPos.x += px * 0.7; camPos.y -= py * 0.35;
    camera.position.copy(camPos); camera.lookAt(camTgt);
    sky.position.copy(camera.position);

    // Feld abdunkeln, wenn das Modul die Bühne übernimmt
    Uenv.uDim.value = lerp(1, 0.2, sstep(0.04, 0.32, M));

    // Modul heben, drehen, zerlegen
    const active = !door && M > 0.002;
    if (active !== hidden) {
      hidden = active;
      field.setMatrixAt(hidIndex, active ? new THREE.Matrix4().makeScale(0, 0, 0) : hidMatrix);
      field.instanceMatrix.needsUpdate = true; mod.visible = active;
    }
    if (active) {
      const rise = easeIO(sstep(0.03, 0.32, M));
      mod.position.lerpVectors(startPos, MC, rise);
      presEuler.set(0.34 + Math.sin(t * 0.5) * 0.015, -0.7 + 1.0 * sstep(0.25, 1.0, M), 0.04);
      presQuat.setFromEuler(presEuler);
      mod.quaternion.slerpQuaternions(startQuat, presQuat, rise);
      const g = CFG.gap * easeIO(sstep(0.28, 0.52, M)) * (1 - easeIO(sstep(0.86, 0.97, M)));
      const gn = g / CFG.gap;
      const idx = M < 0.46 ? -1 : Math.min(5, Math.floor((M - 0.46) / 0.38 * 6));
      layers.forEach((L, n) => {
        L.obj.position.y = L.base + L.k * g;
        L.em.opacity = (L.lab === idx ? 0.95 : 0.3) * sstep(0.08, 0.4, gn);
        L.em.color.set(L.lab === idx ? CFG.amber : 0xffffff);
      });
      glassMat.uniforms.uOpacity.value = 1;
      cellsMat.uniforms.uGlow.value = idx === 2 ? 0.25 : 0;

      // Beschriftungen
      if (activeLayer !== idx) { activeLayer = idx; labelEls.forEach((li, n) => li.classList.toggle('is-active', n === idx)); if (countEl) countEl.textContent = String(Math.max(0, idx + 1)).padStart(2, '0'); }
      const lvis = sstep(0.3, 0.42, M) * (1 - sstep(0.86, 0.93, M));
      mod.updateMatrixWorld(true);
      const rect = pin.getBoundingClientRect();
      labelEls.forEach((li, n) => {
        let o;
        if (mob) o = (n === Math.max(0, idx) ? 1 : 0) * lvis;
        else o = lvis * sstep(0.3 + n * 0.02, 0.4 + n * 0.02, M);
        li.style.opacity = o.toFixed(3);
        const L = leaders[n];
        if (mob || o < 0.01) { L.l.style.opacity = 0; L.c.style.opacity = 0; return; }
        const layer = labelLayer[n];
        tmpA.copy(anchorLocal[n]); tmpA.y = 0; layer.localToWorld(tmpA); tmpA.project(camera);
        const ax = (tmpA.x * 0.5 + 0.5) * rect.width, ay = (-tmpA.y * 0.5 + 0.5) * rect.height;
        const lr = labelRects[n] || { x: rect.width * 0.75, y: rect.height * 0.5 };
        L.l.setAttribute('x1', ax.toFixed(1)); L.l.setAttribute('y1', ay.toFixed(1));
        L.l.setAttribute('x2', (lr.x - 14).toFixed(1)); L.l.setAttribute('y2', lr.y.toFixed(1));
        L.c.setAttribute('cx', ax.toFixed(1)); L.c.setAttribute('cy', ay.toFixed(1));
        L.l.style.opacity = o; L.c.style.opacity = o;
        L.l.classList.toggle('is-active', n === idx); L.c.classList.toggle('is-active', n === idx);
      });
    } else if (!door && activeLayer !== -2 && !reduced) {
      activeLayer = -2; labelEls.forEach((li) => (li.style.opacity = 0)); leaders.forEach((L) => { L.l.style.opacity = 0; L.c.style.opacity = 0; });
    }

    // Ausblenden am Ende der Modul-Szene
    const op = 1 - sstep(0.93, 0.995, M);
    if (Math.abs(op - lastOpacity) > 0.002) { canvas.style.opacity = op.toFixed(3); lastOpacity = op; }
    if (op <= 0.001) return;
    if (clip) { renderer.setScissorTest(true); renderer.setScissor(clip[0], clip[1], clip[2], clip[3]); }
    renderer.render(scene, camera);
  }
  return { update };
}

/* ============================ Bühne 2: Haus als helles Architekturmodell ============================ */
const FLOW_VS = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const TRAIL_VS = /* glsl */`
attribute float aAge; uniform float uScale; varying float vA;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.0, uScale * (1.0 - aAge * 0.85) / -mv.z); vA = pow(1.0 - aAge, 1.8); gl_Position = projectionMatrix * mv; }
`;
const TRAIL_FS = /* glsl */`
uniform vec3 uColor; uniform float uOpacity; varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5); float g = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(uColor * (0.7 + 1.2 * g * g), g * vA * uOpacity); }
`;
const FLOW_FS = /* glsl */`
uniform float uTime; uniform float uLevel; uniform float uLen; uniform float uSpeed; uniform float uGap;
uniform vec3 uBase; uniform vec3 uHot;
varying vec2 vUv;
void main(){
  float s = vUv.x * uLen;
  float ph = fract((s - uTime * uSpeed) / uGap);
  float pulse = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.36, ph));
  vec3 col = mix(uBase, uHot, pulse);
  gl_FragColor = vec4(col, uLevel * (0.55 + 0.45 * pulse));
  #include <colorspace_fragment>
}
`;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData = { c, x, draw };
  return t;
}
const rr = (x, X, Y, W, H, R) => { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); };

function createHouse(canvas) {
  if (!canvas) return null;
  const renderer = makeRenderer(canvas, true);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 300);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xf4faff, 0xc6dceb, 0.8));
  const sun = new THREE.DirectionalLight(0xeef6ff, 2.3);
  sun.position.set(-9, 18, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  sun.target.position.set(2, 0, 1); scene.add(sun, sun.target);

  const PETROL = new THREE.Color('#36617E'), ACCENT = new THREE.Color('#4093B6');
  const comps = {};
  const comp = (n) => comps[n] || (comps[n] = { lines: [], solids: [], hl: 0 });
  const mat = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: o.r ?? 0.85, metalness: o.m ?? 0, envMapIntensity: o.env ?? 0.55 });
  // Grundton des Modells: kühles Weiß
  const add = (name, geo, pos, o = {}) => {
    const c = comp(name);
    const m = o.mat || mat(o.color ?? 0xF2F7FA, o);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.copy(pos);
    if (o.rot) mesh.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
    mesh.castShadow = o.cast !== false; mesh.receiveShadow = true;
    (o.parent || scene).add(mesh);
    if (!o.mat || o.hl) c.solids.push(m);
    if (o.edges !== false) {
      const base = o.edgeOpacity ?? 0.22;
      const em = new THREE.LineBasicMaterial({ color: PETROL.clone(), transparent: true, opacity: base, depthWrite: false });
      em.userData.base = base;
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, o.threshold ?? 25), em));
      c.lines.push(em);
    }
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const rbox = (w, h, d, r = 0.04) => new RoundedBoxGeometry(w, h, d, 3, r);
  const plane = (w, h, m) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);

  /* ── Grundstück ── */
  add('site', rbox(25, 0.3, 19, 0.12), V(2.6, -0.16, 1.6), { color: 0xF6FAFD, edgeOpacity: 0.1, threshold: 40, cast: false });
  add('site', box(4.5, 0.02, 9.2), V(7.65, 0.0, 4.6), { color: 0xDCE8F0, edges: false, cast: false });
  add('site', box(1.3, 0.02, 4.4), V(-1.4, 0.0, 6.2), { color: 0xDCE8F0, edges: false, cast: false });
  [[-8.4, 4.6, 0.8], [-7.8, -4.4, 0.95], [-6.4, 8.8, 0.65], [12.4, -6.6, 0.7]].forEach(([x, z, s]) => {
    add('site', new THREE.CylinderGeometry(0.05, 0.07, 1.2 * s, 8), V(x, 0.6 * s, z), { color: 0xA9B5AD, edges: false });
    add('site', new THREE.IcosahedronGeometry(0.85 * s, 1), V(x, 1.55 * s, z), { color: 0xBCD4D6, edges: false, r: 0.95 });
  });

  /* ── Haus als Schnittmodell: Unterteil bleibt, Oberteil (Deckel) hebt ab ── */
  const CUT = 1.4, UP = 3.2 - CUT;
  const lid = new THREE.Group(); scene.add(lid);
  const LID = { parent: lid };
  add('house', box(10.4, 0.22, 8.4), V(0, -0.1, 0), { color: 0xE3EDF3 });
  add('house', box(10, CUT, 0.18), V(0, CUT / 2, -3.91));
  add('house', box(0.18, CUT, 8), V(-4.91, CUT / 2, 0));
  add('house', box(0.18, CUT, 8), V(4.91, CUT / 2, 0));
  add('house', box(0.12, CUT, 7.64), V(0.2, CUT / 2, 0));
  add('house', box(0.12, CUT, 7.64), V(2.6, CUT / 2, 0));
  add('lid', box(10, UP, 0.18), V(0, CUT + UP / 2, -3.91), LID);
  add('lid', box(0.18, UP, 8), V(-4.91, CUT + UP / 2, 0), LID);
  add('lid', box(0.18, UP, 8), V(4.91, CUT + UP / 2, 0), LID);
  add('lid', box(0.12, UP, 7.64), V(0.2, CUT + UP / 2, 0), LID);
  add('lid', box(0.12, UP, 7.64), V(2.6, CUT + UP / 2, 0), LID);
  add('lid', box(9.64, 0.08, 7.64), V(0, 3.24, 0), LID);
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe0ea, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.2 });
  const g1 = add('glass', box(9.64, CUT, 0.04), V(0, CUT / 2, 3.98), { mat: glassMat, edgeOpacity: 0.35, cast: false });
  const g2 = add('lid', box(9.64, UP, 0.04), V(0, CUT + UP / 2, 3.98), { ...LID, mat: glassMat, edgeOpacity: 0.35, cast: false });
  g1.renderOrder = 3; g2.renderOrder = 3;
  const gable = new THREE.BufferGeometry();
  gable.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -4.0, 0, 0, 4.0, 0, 3.05, 0], 3)); gable.computeVertexNormals();
  const gableMat = mat(0xF2F7FA); gableMat.side = THREE.DoubleSide; comp('lid').solids.push(gableMat);
  add('lid', gable, V(-4.91, 3.2, 0), { ...LID, mat: gableMat });
  add('lid', gable.clone(), V(4.91, 3.2, 0), { ...LID, mat: gableMat });
  const ang = Math.atan2(3.05, 4.45), len = Math.hypot(4.45, 3.05);
  const roofF = new THREE.Group(); roofF.position.set(0, 3.2 + 3.05 / 2, 4.45 / 2); roofF.rotation.x = ang; lid.add(roofF);
  const roofB = new THREE.Group(); roofB.position.set(0, 3.2 + 3.05 / 2, -4.45 / 2); roofB.rotation.x = -ang; lid.add(roofB);
  add('lid', box(10.9, 0.16, len), V(0, 0, 0), { parent: roofF, color: 0xB7CAD6 });
  add('lid', box(10.9, 0.16, len), V(0, 0, 0), { parent: roofB, color: 0xB7CAD6 });

  // PV-Module auf dem Dach (gleicher Shader wie im Solarfeld)
  const pvU = { uSun: { value: V(0.3, 0.75, 0.6).normalize() }, uDay: { value: 1 }, uDim: { value: 1.25 }, uFrame: { value: 1 }, uGlow: { value: 0 }, uAlpha: { value: 1 }, uFog: { value: 0 }, uSweep: { value: 0 }, uSweepOn: { value: 0 } };
  const pvGeo = new THREE.BoxGeometry(1.0, 0.035, 1.7);
  const pv = new THREE.InstancedMesh(pvGeo, new THREE.ShaderMaterial({ uniforms: pvU, vertexShader: PANEL_VS, fragmentShader: SKY + PANEL_FS, transparent: true }), 16);
  const pvSeeds = new Float32Array(16); let pi = 0; const pm = new THREE.Matrix4();
  for (let k = 0; k < 2; k++) for (let c = 0; c < 8; c++) { pm.makeTranslation((c - 3.5) * 1.06, 0.11, -0.92 + k * 1.76); pv.setMatrixAt(pi, pm); pvSeeds[pi] = Math.random(); pi++; }
  pvGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(pvSeeds, 1));
  roofF.add(pv); comp('pv');

  /* ── Räume ── */
  [[-2.34, 4.96, 0xE3EDF3], [1.4, 2.28, 0xE7F0F5], [3.74, 2.16, 0xDDE9F0]].forEach(([x, w, c]) => add('floor', box(w, 0.02, 7.64), V(x, 0.02, 0), { color: c, edges: false, cast: false }));
  const F = { color: 0xD5E4EE, edgeOpacity: 0.26, threshold: 30 };
  add('furn', rbox(2.4, 0.42, 0.95, 0.07), V(-2.6, 0.24, -2.95), F);
  add('furn', rbox(2.4, 0.5, 0.22, 0.06), V(-2.6, 0.62, -3.4), F);
  add('furn', rbox(1.1, 0.32, 0.6, 0.04), V(-2.6, 0.19, -1.55), F);
  add('furn', rbox(1.7, 0.05, 0.92, 0.02), V(-2.6, 0.76, 2.1), F);
  [[-3.35, 1.73], [-1.85, 1.73], [-3.35, 2.47], [-1.85, 2.47]].forEach(([x, z]) => add('furn', box(0.05, 0.72, 0.05), V(x, 0.38, z), { ...F, edges: false }));
  add('furn', rbox(2.1, 0.9, 0.62, 0.03), V(1.4, 0.47, -3.45), F);
  add('furn', rbox(1.3, 0.9, 0.7, 0.03), V(1.4, 0.47, -0.8), F);

  /* ── Wechselrichter ── */
  const inv = new THREE.Group(); inv.position.set(3.25, 0.98, -3.69); scene.add(inv);
  add('inverter', rbox(0.5, 0.62, 0.2, 0.05), V(0, 0, 0), { parent: inv, color: 0xEDF0F2, r: 0.5 });
  const invScreen = plane(0.2, 0.1, new THREE.MeshBasicMaterial({ color: 0x17262f })); invScreen.position.set(0, 0.13, 0.102); inv.add(invScreen);
  const invLed = plane(0.14, 0.014, new THREE.MeshBasicMaterial({ color: ACCENT, toneMapped: false })); invLed.position.set(0, 0.13, 0.103); inv.add(invLed);
  for (let i = 0; i < 5; i++) { const fin = add('inverter', box(0.02, 0.5, 0.16), V(-0.27, -0.02, 0), { parent: inv, color: 0xD5DCE0, edges: false }); fin.position.z = -0.06 + i * 0.03; fin.position.x = -0.26; fin.scale.z = 0.12; }

  /* ── Stromspeicher mit Ladeanzeige ── */
  const bat = new THREE.Group(); bat.position.set(4.25, 0.67, -3.55); scene.add(bat);
  add('battery', rbox(0.68, 1.3, 0.32, 0.07), V(0, 0, 0), { parent: bat, color: 0xFFFFFF, r: 0.45 });
  const track = plane(0.05, 0.9, new THREE.MeshBasicMaterial({ color: 0xDCE3E7 })); track.position.set(0.22, -0.08, 0.162); bat.add(track);
  const lvlGeo = new THREE.PlaneGeometry(0.05, 0.9); lvlGeo.translate(0, 0.45, 0);
  const lvl = new THREE.Mesh(lvlGeo, new THREE.MeshBasicMaterial({ color: ACCENT, toneMapped: false })); lvl.position.set(0.22, -0.53, 0.163); bat.add(lvl);
  const batTex = canvasTex(192, 120, () => {});
  const drawBat = (pct) => { const { x } = batTex.userData; x.fillStyle = '#132530'; x.fillRect(0, 0, 192, 120); x.fillStyle = '#8CC4DC'; x.font = '600 50px Helvetica, Arial, sans-serif'; x.textAlign = 'center'; x.fillText(pct + ' %', 96, 70); x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '500 18px Helvetica, Arial, sans-serif'; x.fillText('Ladestand', 96, 100); batTex.needsUpdate = true; };
  const batScreen = plane(0.24, 0.15, new THREE.MeshBasicMaterial({ map: batTex, toneMapped: false })); batScreen.position.set(-0.1, 0.38, 0.162); bat.add(batScreen);

  /* ── Zählerschrank (Tür offen, Sicherungsreihen sichtbar) ── */
  const zs = new THREE.Group(); zs.position.set(2.75, 0.78, -2.2); zs.rotation.y = Math.PI / 2; scene.add(zs);
  add('meter', rbox(0.86, 1.16, 0.16, 0.03), V(0, 0, 0), { parent: zs, color: 0xF7F8F9, r: 0.5 });
  const inner = plane(0.78, 1.06, new THREE.MeshStandardMaterial({ color: 0xE1E7EA, roughness: 0.9 })); inner.position.set(0, 0, 0.082); zs.add(inner);
  const breakerGeo = new RoundedBoxGeometry(0.058, 0.13, 0.05, 2, 0.008), toggleGeo = new THREE.BoxGeometry(0.02, 0.035, 0.02);
  const brk = new THREE.InstancedMesh(breakerGeo, mat(0xFFFFFF, { r: 0.4 }), 40), tog = new THREE.InstancedMesh(toggleGeo, mat(0xffffff, { r: 0.5 }), 40);
  brk.castShadow = true; let bi = 0; const bm = new THREE.Matrix4();
  [0.36, 0.12, -0.12, -0.36].forEach((y, row) => {
    const rail = plane(0.74, 0.03, new THREE.MeshStandardMaterial({ color: 0xB9C2C8, metalness: 0.6, roughness: 0.4 })); rail.position.set(0, y, 0.085); zs.add(rail);
    const startI = row === 0 ? 4 : 0;
    for (let i = startI; i < 10; i++) { const x = -0.31 + i * 0.069; bm.makeTranslation(x, y, 0.11); brk.setMatrixAt(bi, bm); bm.makeTranslation(x, y + 0.025, 0.14); tog.setMatrixAt(bi, bm); bi++; }
  });
  brk.count = bi; tog.count = bi; zs.add(brk, tog);
  const meterBox = add('meter', rbox(0.24, 0.2, 0.06, 0.01), V(-0.2, 0.36, 0.115), { parent: zs, color: 0xEDEFF1, edgeOpacity: 0.3 });
  const lcd = plane(0.14, 0.06, new THREE.MeshBasicMaterial({ color: 0x9fd0e4, toneMapped: false })); lcd.position.set(0, 0.04, 0.031); meterBox.add(lcd);
  const hinge = new THREE.Group(); hinge.position.set(0.43, 0, 0.08); hinge.rotation.y = 1.8; zs.add(hinge);
  add('meter', rbox(0.86, 1.16, 0.025, 0.01), V(-0.43, 0, 0), { parent: hinge, color: 0xF7F8F9, r: 0.5 });

  /* ── Steckdosen und Schalter ── */
  [-3.6, -1.2, 1.3].forEach((x) => add('wiring', rbox(0.1, 0.1, 0.02, 0.012), V(x, 0.36, -3.81), { color: 0xFFFFFF, edgeOpacity: 0.4 }));
  [-1.5, 1.6].forEach((z) => add('wiring', rbox(0.02, 0.1, 0.1, 0.012), V(-4.81, 1.05, z), { color: 0xFFFFFF, edgeOpacity: 0.4 }));

  /* ── Smart Home: KNX-Panel, Licht, Jalousie ── */
  const knxTex = canvasTex(320, 200, (x, w, h) => {
    x.fillStyle = '#0f1f29'; x.fillRect(0, 0, w, h);
    const tiles = [['Licht', true], ['Jalousie', false], ['Szene', false], ['Heizung', false]];
    tiles.forEach(([t, on], i) => { const X = 14 + (i % 2) * 150, Y = 14 + Math.floor(i / 2) * 90; rr(x, X, Y, 142, 80, 12); x.fillStyle = on ? '#4093B6' : 'rgba(255,255,255,.1)'; x.fill(); x.fillStyle = '#fff'; x.font = '500 22px Helvetica, Arial, sans-serif'; x.fillText(t, X + 14, Y + 48); });
  });
  const knx = new THREE.Group(); knx.position.set(-0.9, 1.08, -3.81); scene.add(knx);
  add('knx', rbox(0.28, 0.19, 0.025, 0.01), V(0, 0, 0), { parent: knx, color: 0xFFFFFF, edgeOpacity: 0.4 });
  const knxScreen = plane(0.24, 0.15, new THREE.MeshBasicMaterial({ map: knxTex, toneMapped: false })); knxScreen.position.set(0, 0, 0.014); knx.add(knxScreen);
  const glowTex = glowTexture();
  const lampDefs = [V(-2.6, 2.2, -1.5), V(-2.6, 2.2, 2.1), V(1.4, 2.2, -0.8)];
  const lamps = lampDefs.map((p) => {
    const m = mat(0xB4C6D2, { r: 0.4 }); m.emissive = new THREE.Color(0x4FB6EE); m.emissiveIntensity = 0; m.userData.lamp = true;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x4FB6EE, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); pool.rotation.x = -Math.PI / 2; pool.position.set(p.x, 0.045, p.z); scene.add(pool);
    add('lamps', new THREE.CylinderGeometry(0.05, 0.24, 0.18, 32, 1, false), p, { mat: m, hl: true, edgeOpacity: 0.3, threshold: 40 });
    add('lid', new THREE.CylinderGeometry(0.006, 0.006, 3.24 - p.y, 6), V(p.x, (3.24 + p.y) / 2 + 0.09, p.z), { ...LID, color: 0x9aa6ad, edges: false, cast: false });
    const light = new THREE.PointLight(0x9fd8ff, 0, 7, 1.6); light.position.copy(p).add(V(0, -0.2, 0)); scene.add(light);
    return { m, light, pool, lv: 0 };
  });
  const blinds = new THREE.Group(); blinds.position.set(-2.4, 0, 3.9); scene.add(blinds);
  add('blinds', box(4.7, 0.05, 0.08), V(0, 1.36, 0), { parent: blinds, color: 0xC9D2D7, edgeOpacity: 0.3 });
  const slats = [];
  for (let i = 0; i < 11; i++) { const s = add('blinds', box(4.6, 0.012, 0.075), V(0, 1.3 - i * 0.112, 0), { parent: blinds, color: 0xE4E9EC, edges: false }); s.visible = false; slats.push(s); }

  /* ── Wallbox und E-Auto ── */
  const WBZ = 2.95; // Wallbox vorn an der Hauswand, frei sichtbar zwischen Carport-Pfeiler und Auto
  const wb = new THREE.Group(); wb.position.set(5.08, 1.05, WBZ); wb.rotation.y = Math.PI / 2; scene.add(wb);
  add('wallbox', rbox(0.3, 0.42, 0.12, 0.04), V(0, 0, 0), { parent: wb, color: 0xFFFFFF, r: 0.4 });
  const wbFace = plane(0.22, 0.3, new THREE.MeshStandardMaterial({ color: 0x1b2833, roughness: 0.2, metalness: 0.3 })); wbFace.position.set(0, 0, 0.061); wb.add(wbFace);
  const ringMat = new THREE.MeshBasicMaterial({ color: ACCENT, toneMapped: false, transparent: true });
  const wbRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 40), ringMat); wbRing.position.set(0, 0.05, 0.064); wb.add(wbRing);
  const cableCurve = new THREE.CatmullRomCurve3([V(5.13, 0.85, WBZ), V(5.5, 0.08, WBZ + 0.1), V(6.25, 0.07, 2.45), V(6.62, 0.6, 1.78)]);
  add('wallbox', new THREE.TubeGeometry(cableCurve, 48, 0.026, 8), V(0, 0, 0), { color: 0x2A3238, edges: false, r: 0.6 });
  const car = new THREE.Group(); car.position.set(7.65, 0, 0.45); scene.add(car);
  const prof = [[-2.15, 0.32], [2.12, 0.32], [2.18, 0.55], [2.1, 0.78], [1.05, 0.95], [0.28, 1.4], [-1.05, 1.44], [-1.85, 1.08], [-2.14, 0.98], [-2.2, 0.55]];
  const shape = new THREE.Shape(); shape.moveTo(prof[0][0], prof[0][1]); prof.slice(1).forEach((p) => shape.lineTo(p[0], p[1])); shape.closePath();
  const CW = 1.7;
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: CW, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 4, curveSegments: 8 });
  bodyGeo.rotateY(-Math.PI / 2); bodyGeo.translate(CW / 2, 0, 0);
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x36617E, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1 });
  add('car', bodyGeo, V(0, 0, 0), { parent: car, mat: paint, hl: true, edgeOpacity: 0.12, threshold: 35 });
  const win = [[1.03, 0.99], [0.31, 1.385], [-1.0, 1.415], [-1.8, 1.09], [-1.93, 1.0]];
  const wShape = new THREE.Shape(); wShape.moveTo(win[0][0], win[0][1]); win.slice(1).forEach((p) => wShape.lineTo(p[0], p[1])); wShape.closePath();
  const winGeo = new THREE.ExtrudeGeometry(wShape, { depth: CW + 0.18, bevelEnabled: false }); winGeo.rotateY(-Math.PI / 2); winGeo.translate((CW + 0.18) / 2, 0, 0);
  add('car', winGeo, V(0, 0, 0), { parent: car, mat: new THREE.MeshPhysicalMaterial({ color: 0x1a2630, roughness: 0.08, metalness: 0.3, envMapIntensity: 1.3 }), edges: false });
  [[-0.86, 1.36], [0.86, 1.36], [-0.86, -1.3], [0.86, -1.3]].forEach(([x, z]) => {
    add('car', new THREE.CylinderGeometry(0.34, 0.34, 0.24, 28), V(x, 0.34, z), { parent: car, rot: [0, 0, Math.PI / 2], color: 0x22282d, edges: false, r: 0.9 });
    add('car', new THREE.CylinderGeometry(0.2, 0.2, 0.25, 20), V(x, 0.34, z), { parent: car, rot: [0, 0, Math.PI / 2], color: 0xC9D0D5, edges: false, r: 0.3, m: 0.7 });
  });
  const headMats = [], WHITE = new THREE.Color(0xffffff);
  [-0.55, 0.55].forEach((x) => {
    const h = plane(0.34, 0.07, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); headMats.push(h.material); h.position.set(x, 0.74, 2.215); h.rotation.x = -0.25; car.add(h);
    const tl = plane(0.34, 0.06, new THREE.MeshBasicMaterial({ color: 0xc23b3b })); tl.position.set(x, 0.9, -2.235); tl.rotation.y = Math.PI; car.add(tl);
  });

  /* ── Carport ── */
  [[5.55, -3.7], [9.75, -3.7], [5.55, 3.85], [9.75, 3.85]].forEach(([x, z]) => add('carport', box(0.14, 2.6, 0.14), V(x, 1.3, z)));
  add('carport', box(4.6, 0.16, 8.0), V(7.65, 2.68, 0.08), { color: 0xF2F7FA });

  /* ── Netzwerk & Glasfaser ── */
  add('fiber', rbox(0.36, 0.45, 0.26, 0.04), V(3.6, 0.22, 8.6), { color: 0xC6CED3 });
  const rack = new THREE.Group(); rack.position.set(3.75, 0.52, 2.55); scene.add(rack);
  add('rack', rbox(0.56, 1.0, 0.56, 0.03), V(0, 0, 0), { parent: rack, color: 0x2B333A, r: 0.5, edgeOpacity: 0.35 });
  const rackTex = canvasTex(160, 280, (x, w, h) => {
    x.fillStyle = '#1d2329'; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) { const Y = 24 + r * 62; x.fillStyle = '#2f383f'; x.fillRect(10, Y, 140, 40); for (let i = 0; i < 8; i++) { x.fillStyle = '#11161a'; x.fillRect(16 + i * 16.5, Y + 8, 12, 12); x.fillStyle = i % 3 === 0 ? '#5fc2ee' : '#3d6e86'; x.fillRect(18 + i * 16.5, Y + 26, 8, 4); } }
  });
  const rackFace = plane(0.5, 0.92, new THREE.MeshBasicMaterial({ map: rackTex, toneMapped: false })); rackFace.position.set(0, 0, 0.282); rack.add(rackFace);
  const ap = add('ap', new THREE.CylinderGeometry(0.17, 0.19, 0.05, 32), V(0.2, CUT + 0.03, 0.6), { color: 0xFFFFFF, threshold: 40 });
  const rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.23, 48), new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); r.rotation.x = -Math.PI / 2; r.position.set(0.2, CUT + 0.06, 0.6); scene.add(r); return r; });

  /* ── Energiefluss als Leitungen mit wandernden Lichtimpulsen ── */
  const flows = [];
  const tube = (key, curve, r = 0.028, hot = '#1F9BD9', base = '#36617E', speed = 1.5, gap = 0.75) => {
    const L = curve.getLength();
    const m = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uLen: { value: L }, uSpeed: { value: speed }, uGap: { value: gap }, uBase: { value: new THREE.Color(base) }, uHot: { value: new THREE.Color(hot) } }, vertexShader: FLOW_VS, fragmentShader: FLOW_FS, transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(L * 16)), r, 8, false), m);
    mesh.renderOrder = 6; scene.add(mesh); flows.push({ key, m, lv: 0 });
  };
  const poly = (pts) => { const p = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) p.add(new THREE.LineCurve3(V(...pts[i]), V(...pts[i + 1]))); return p; };
  const spline = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'catmullrom', 0.3);
  tube('pv', spline([[-3.4, 5.22, 1.95], [-0.5, 4.95, 2.37], [2.5, 4.44, 3.11], [4.55, 3.8, 4.15], [5.06, 3.2, 4.15], [5.06, 1.6, 4.05], [5.06, 1.0, 3.4]]), 0.04);
  tube('solar', poly([[3.25, 3.2, -3.6], [3.25, 1.3, -3.6]]), 0.032);
  tube('batt', spline([[3.25, 0.68, -3.58], [3.4, 0.22, -3.5], [3.9, 0.2, -3.42], [4.02, 0.42, -3.38]]));
  tube('board', spline([[3.02, 0.95, -3.58], [2.82, 0.85, -3.05], [2.84, 0.8, -2.66]]));
  tube('ev', spline([[2.84, 0.5, -2.2], [3.4, 0.1, -1.5], [4.7, 0.1, 1.6], [4.98, 0.9, 2.95]]));
  tube('cable', cableCurve, 0.034);
  [[[2.84, 1.25, -2.2], [2.84, 1.32, -3.0], [2.84, 1.32, -3.79], [-4.79, 1.32, -3.79], [-4.79, 1.32, 3.4]], [[-3.6, 1.32, -3.79], [-3.6, 0.42, -3.79]], [[-1.2, 1.32, -3.79], [-1.2, 0.42, -3.79]], [[1.3, 1.32, -3.79], [1.3, 0.42, -3.79]], [[-4.79, 1.32, -1.5], [-4.79, 1.11, -1.5]], [[-4.79, 1.32, 1.6], [-4.79, 1.11, 1.6]]].forEach((pts) => tube('wires', poly(pts), 0.022));
  tube('light', spline([[2.84, 1.2, -2.2], [1.0, 1.9, -2.8], [-0.9, 1.2, -3.78]]), 0.022);
  tube('light', spline([[-0.9, 1.2, -3.78], [-1.9, 2.15, -2.7], [-2.6, 2.32, -1.5]]), 0.022);
  tube('light', spline([[-2.6, 2.32, -1.5], [-2.7, 2.6, 0.3], [-2.6, 2.32, 2.1]]), 0.022);
  tube('light', spline([[-0.9, 1.2, -3.78], [0.4, 2.1, -2.0], [1.4, 2.32, -0.8]]), 0.022);
  tube('fiber', spline([[3.6, 0.06, 8.45], [3.62, 0.05, 6.2], [3.7, 0.05, 4.4], [3.75, 0.05, 3.4], [3.76, 0.22, 2.9], [3.76, 0.5, 2.86]]), 0.03, '#26B3F2', '#8DBCD2', 2.4, 0.55);
  tube('lan', spline([[3.75, 1.03, 2.55], [2.2, 1.7, 1.7], [0.25, 1.48, 0.6]]), 0.022, '#26B3F2', '#8DBCD2', 2.0, 0.6);

  /* ── Schritte: Kamera, Hervorhebung, Fluss, Beschriftung ── */
  const D2R = Math.PI / 180;
  const orbit = (tx, ty, tz, az, el, dist) => [V(tx + dist * Math.sin(az * D2R) * Math.cos(el * D2R), ty + dist * Math.sin(el * D2R), tz + dist * Math.cos(az * D2R) * Math.cos(el * D2R)), V(tx, ty, tz)];
  const STEPS = [
    { cam: orbit(1.6, 2.4, 1.0, 30, 22, 33), hit: V(-0.4, 5.0, 2.3), hl: ['pv'], flows: { pv: 1 }, tags: [['Solarmodule', V(-0.8, 5.8, 1.9)], ['Leitung zum Wechselrichter', V(5.1, 2.3, 4.1)]] },
    { cam: orbit(3.7, 0.7, -3.0, 12, 30, 12), hit: V(4.25, 0.95, -3.4), hl: ['battery', 'inverter'], flows: { solar: 1, batt: 1, board: 0.5 }, lid: 1, tags: [['Stromspeicher', V(4.4, 2.05, -3.45), 'bat'], ['Wechselrichter', V(3.1, 1.85, -3.6)]] },
    { cam: orbit(6.0, 0.9, 2.2, 72, 15, 12.5), hit: V(5.12, 1.05, 2.95), hl: ['wallbox', 'car'], flows: { ev: 1, cable: 1 }, lid: 1, tags: [['Wallbox', V(5.1, 1.45, 2.95)], ['E-Auto lädt', V(7.65, 1.75, 0.6)]] },
    { cam: orbit(2.2, 0.6, -2.4, 30, 38, 12), hit: V(2.84, 0.85, -2.2), hl: ['meter', 'wiring'], flows: { wires: 1, board: 0.6 }, lid: 1, tags: [['Zählerschrank', V(2.82, 1.5, -2.2)], ['Strom fürs ganze Haus', V(-1.2, 0.62, -3.7)]] },
    { cam: orbit(-1.3, 0.9, -0.2, -26, 36, 15.5), hit: V(-2.6, 2.15, -1.5), hl: ['lamps', 'knx', 'blinds'], flows: { light: 1 }, lights: 1, lid: 1, tags: [['Licht', V(-2.6, 2.55, -1.5)], ['KNX-Panel', V(-0.9, 1.32, -3.75)], ['Jalousie', V(-4.0, 1.5, 3.95)]] },
    { cam: orbit(2.8, 0.5, 4.0, 28, 34, 18), hit: V(3.75, 0.85, 2.85), hl: ['rack', 'fiber', 'ap'], flows: { fiber: 1, lan: 1 }, lid: 1, tags: [['Glasfaser-Hausanschluss', V(3.6, 0.75, 8.6)], ['Netzwerkschrank', V(3.75, 1.25, 2.55)], ['WLAN', V(0.2, 1.75, 0.6)]] },
  ];
  let step = window.__memStep ?? 0, stepAt = -100, lightsSwitch = window.__memLights ?? true, battLevel = 0.45, shownPct = -1, lift = 0, blindLv = 0, door = 0, flash = 0, togLit = -1;
  const camP = STEPS[step].cam[0].clone(), camT = STEPS[step].cam[1].clone();
  comps.lid.solids.forEach((m) => { m.transparent = true; });

  /* ── Energiestoß: Komet mit Schweif, Nacht-Moment, Einschlag, Ringe, Funken ── */
  const SURGE = { charge: 0.3, start: 0.18, travel: 1.07, impact: 1.25, settle: 0.75 };
  const sv = { kind: 'sun', impactT: 1.25, from: V(0, 0, 0), to: V(0, 0, 0), ctrl: V(0, 0, 0), camP: V(0, 0, 0), camT: V(0, 0, 0), pos: V(0, 0, 0), hit: true, at: -100 };
  const bez = (u, out) => { const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; return out.set(sv.from.x * a + sv.ctrl.x * b + sv.to.x * c, sv.from.y * a + sv.ctrl.y * b + sv.to.y * c, sv.from.z * a + sv.ctrl.z * b + sv.to.z * c); };
  const addSprite = (color, scale, order, tex = glowTex) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false })); s.scale.setScalar(scale); s.renderOrder = order; scene.add(s); return s; };
  const head = addSprite(0x5FC0F0, 2.1, 21), core = addSprite(0xffffff, 0.7, 22);
  const TN = 46, trailPos = new Float32Array(TN * 3), trailAge = new Float32Array(TN);
  for (let i = 0; i < TN; i++) trailAge[i] = i / (TN - 1);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('aAge', new THREE.BufferAttribute(trailAge, 1));
  const trailMat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 400 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#6FC8F4') } }, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const trail = new THREE.Points(trailGeo, trailMat); trail.frustumCulled = false; trail.renderOrder = 20; scene.add(trail);
  const ringTex = canvasTex(256, 256, (x, w, h) => { const g = x.createRadialGradient(128, 128, 70, 128, 128, 126); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(160,222,252,.0)'); g.addColorStop(0.86, 'rgba(210,242,255,1)'); g.addColorStop(1, 'rgba(95,192,240,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const shock = addSprite(0x8FD3F5, 1, 18, ringTex);
  const pillarTex = canvasTex(64, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(160,222,252,.75)'); g.addColorStop(1, 'rgba(95,192,240,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = x.createLinearGradient(0, 0, w, 0); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.5, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = r; x.fillRect(0, 0, w, h);
  });
  const pillar = addSprite(0x8FD3F5, 1, 17, pillarTex); pillar.center.set(0.5, 0);
  const waves = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 80), new THREE.MeshBasicMaterial({ color: 0x3FA9E0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 7; scene.add(m); return m; });
  const SP = 44, spPos = new Float32Array(SP * 3), spVel = new Float32Array(SP * 3);
  const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 0.5, map: glowTex, color: 0x8FD8FA, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  sparks.frustumCulled = false; sparks.renderOrder = 19; scene.add(sparks);
  const nightEl = $('#stage-night');
  const togDark = new THREE.Color(0x2a333a), togOn = new THREE.Color(0x3FA9E0);
  for (let i = 0; i < tog.count; i++) tog.setColorAt(i, togDark);
  hinge.rotation.y = 0;

  const sunEl = $('#stage-sun');
  let sunCx = 0, sunCy = 0, started = false, fovSet = false;
  const measureSun = () => { if (!sunEl) return; const cs = getComputedStyle(sunEl); sunCx = parseFloat(cs.left); sunCy = parseFloat(cs.top); };
  const hitAt = (i, l, out) => { out.copy(STEPS[i].hit); if (out.y > 3.0) { out.y += l * 6.2; out.z -= l * 0.6; } return out; };
  const tagHost = $('#tags');
  const tagEls = [0, 1, 2].map(() => { const d = document.createElement('div'); d.className = 'tag'; tagHost.appendChild(d); return d; });
  let tagStep = -1;
  const stageEl = canvas.parentElement;
  let W = 0, H = 0, resizeHook = null;
  const resize = () => {
    const w = stageEl.clientWidth, h = stageEl.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h;
    if (w < 900) camera.setViewOffset(w, h, 0, h * 0.2, w, h); else camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
    camera.updateProjectionMatrix(); measureSun(); if (resizeHook) resizeHook();
  };
  addEventListener('resize', resize);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), camDesired = new THREE.Vector3();
  const camFor = (i, out) => out.copy(STEPS[i].cam[0]).sub(STEPS[i].cam[1]).multiplyScalar(W / H < 0.6 ? 1.75 : W / H < 0.85 ? 1.35 : 1).add(STEPS[i].cam[1]);
  try { resize(); camera.position.copy(camP); camera.lookAt(camT); renderer.compile(scene, camera); } catch (_) {}
  drawBat(Math.round(battLevel * 100));
  let leNow = 0;

  /* ── Energiestoß je Leistung: jede Leistung hat ihren eigenen Auftritt über den ganzen Bildschirm ──
     sun    Photovoltaik: Lichtstrahlen fallen aus der Sonne aufs Dach, danach glitzern die Module
     charge Stromspeicher: Energie wird aus dem ganzen Bild eingesaugt, verdichtet und Balken für Balken eingeladen
     drive  E-Mobilität: Lichtstreifen wie bei hohem Tempo schießen zur Wallbox, Scheinwerfer-Flare, Ladering pulsiert
     bolt   Elektroinstallation: Blitze tasten sich zum Zählerschrank, Einschlag mit Doppelblitz, Lichtbögen und Funken
     grid   Smart Home & KNX: Partikel ordnen sich zum Raster, Leiterbahnen routen zum Bauteil, eine Welle schaltet alles an
     fiber  Netzwerk & Glasfaser: Lichtpakete rasen durch ein Faserbündel zum Netzwerkschrank, danach WLAN-Wellen
     Timing bis zum Einschlag: IMPACT_T (Sekunden). 3D-Begleitung pro Art: K3. */
  const KIND = ['sun', 'charge', 'drive', 'bolt', 'grid', 'fiber'];
  const IMPACT_T = { sun: 1.25, charge: 1.3, drive: 1.0, bolt: 1.05, grid: 1.25, fiber: 1.1 };
  const K3 = {
    pillar: { sun: 1, charge: 1, bolt: 1 }, waves: { sun: 1 }, sparks: { sun: 1, bolt: 1 },
    flash: { sun: 0.5, charge: 0.55, drive: 0.6, bolt: 0.95, grid: 0.45, fiber: 0.5 },
    fov: { sun: -4, charge: -7, drive: 7, bolt: -3, grid: -4, fiber: -5 },
    settle: { sun: 0.9, charge: 1.7, drive: 1.1, bolt: 1.5, grid: 1.7, fiber: 1.5 },
  };
  const fxCan = $('#stage-fx'), fxc = fxCan ? fxCan.getContext('2d') : null;
  let fxDpr = 1, fxDirty = false, fxSeed = -1;
  const SMALL = innerWidth < 900, PN = SMALL ? 560 : 1200, TAU = Math.PI * 2, rnd = Math.random;
  const px = new Float32Array(PN), py = new Float32Array(PN), qx = new Float32Array(PN), qy = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN);
  const pb = new Float32Array(PN), pa = new Float32Array(PN), pc = new Float32Array(PN), pd = new Float32Array(PN), on = new Uint8Array(PN), lv = new Uint8Array(PN);
  const FS = { burst: false, key: -1, bolts: [], arcs: [], traces: [], strands: [], gs: 40, nA: 0 };
  const sizeFx = () => { if (!fxCan) return; fxDpr = Math.min(devicePixelRatio || 1, 1.25); fxCan.width = Math.round(W * fxDpr); fxCan.height = Math.round(H * fxDpr); };
  const C_W = '255,255,255', C_L = '190,234,253', C_M = '143,211,245', C_A = '95,192,240';
  const rgba = (rgb, a) => 'rgba(' + rgb + ',' + Math.min(1, Math.max(0, a)).toFixed(3) + ')';

  // Bausteine: weiches Leuchten, feiner Ring, waagerechter Lichtstreifen, Partikel als Lichtstriche
  const fxGlow = (x, y, r, a) => {
    if (a < 0.003 || r < 1) return;
    const g = fxc.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(C_W, a)); g.addColorStop(0.3, rgba(C_M, a * 0.5)); g.addColorStop(1, rgba(C_A, 0));
    fxc.fillStyle = g;
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r), y1 = Math.min(H, y + r);
    if (x1 > x0 && y1 > y0) fxc.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  const fxRing = (x, y, r, a, w = 1.2) => {
    if (a < 0.003 || r < 1) return;
    fxc.beginPath(); fxc.arc(x, y, r, 0, TAU);
    fxc.strokeStyle = rgba(C_A, a * 0.22); fxc.lineWidth = w * 6; fxc.stroke();
    fxc.strokeStyle = rgba(C_L, a); fxc.lineWidth = w; fxc.stroke();
  };
  const fxFlare = (x, y, len, a, sy = 0.028) => {
    if (a < 0.003) return;
    fxc.save(); fxc.translate(x, y); fxc.scale(1, sy);
    const g = fxc.createRadialGradient(0, 0, 0, 0, 0, len);
    g.addColorStop(0, rgba(C_W, a)); g.addColorStop(0.25, rgba(C_M, a * 0.45)); g.addColorStop(1, rgba(C_A, 0));
    fxc.fillStyle = g; fxc.fillRect(-len, -len, len * 2, len * 2); fxc.restore();
  };
  const BUCK = [[0, 0.45, 0.32], [0.45, 0.8, 0.6], [0.8, 1.01, 1]];
  const fxSegs = (life, wide = 4.5, thin = 1.3) => {
    if (life < 0.003) return;
    for (let b = 0; b < 3; b++) {
      const [lo, hi, br] = BUCK[b];
      fxc.beginPath();
      for (let i = 0; i < PN; i++) {
        if (!on[i] || pb[i] < lo || pb[i] >= hi) continue;
        const x = px[i], y = py[i];
        if (x < -80 || y < -80 || x > W + 80 || y > H + 80) continue;
        fxc.moveTo(qx[i], qy[i]); fxc.lineTo(x + 0.01, y);
      }
      fxc.strokeStyle = rgba(C_A, 0.22 * br * life); fxc.lineWidth = wide; fxc.stroke();
      fxc.strokeStyle = rgba(C_L, 0.85 * br * life); fxc.lineWidth = thin; fxc.stroke();
    }
  };
  // Partikel aus einem Punkt ausstoßen und frei weiterfliegen lassen
  const fxEmit = (cx, cy, n, s0, s1, a0 = 0, spread = TAU) => {
    const sc = Math.min(W, H) / 820;
    for (let i = 0; i < PN; i++) {
      if (i >= n) { on[i] = 0; continue; }
      const a = a0 + (rnd() - 0.5) * spread, sp = (s0 + Math.pow(rnd(), 1.6) * (s1 - s0)) * sc, r0 = rnd() * 10;
      px[i] = qx[i] = cx + Math.cos(a) * r0; py[i] = qy[i] = cy + Math.sin(a) * r0;
      pvx[i] = Math.cos(a) * sp; pvy[i] = Math.sin(a) * sp; on[i] = 1;
    }
    FS.burst = true;
  };
  const fxMove = (h, drag, grav, tailK) => {
    const dr = Math.exp(-h * drag);
    for (let i = 0; i < PN; i++) {
      if (!on[i]) continue;
      pvx[i] *= dr; pvy[i] = pvy[i] * dr + grav * h;
      px[i] += pvx[i] * h; py[i] += pvy[i] * h;
      qx[i] = px[i] - pvx[i] * tailK; qy[i] = py[i] - pvy[i] * tailK;
    }
  };
  // Blitz per Mittelpunktverschiebung, mit Verästelungen
  const fxBolt = (x0, y0, x1, y1, depth, rough = 0.42) => {
    let p = [x0, y0, x1, y1];
    for (let d = 0; d < depth; d++) {
      const n = [p[0], p[1]];
      for (let j = 0; j < p.length - 2; j += 2) {
        const ax = p[j], ay = p[j + 1], bx = p[j + 2], by = p[j + 3], l = Math.hypot(bx - ax, by - ay) || 1, o = (rnd() - 0.5) * rough * l;
        n.push((ax + bx) / 2 - ((by - ay) / l) * o, (ay + by) / 2 + ((bx - ax) / l) * o, bx, by);
      }
      p = n;
    }
    return p;
  };
  const fxBranchy = (x0, y0, x1, y1, depth, a) => {
    const main = fxBolt(x0, y0, x1, y1, depth), out = [{ p: main, a, w: 1 }];
    const nb = 1 + Math.floor(rnd() * 3), segs = main.length / 2 - 1;
    for (let b = 0; b < nb; b++) {
      const k = 2 * Math.floor((0.2 + rnd() * 0.5) * segs), bx = main[k], by = main[k + 1];
      const ang = Math.atan2(y1 - by, x1 - bx) + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6), len = Math.hypot(x1 - bx, y1 - by) * (0.2 + rnd() * 0.3);
      out.push({ p: fxBolt(bx, by, bx + Math.cos(ang) * len, by + Math.sin(ang) * len, Math.max(3, depth - 2)), a: a * 0.55, w: 0.6 });
    }
    return out;
  };
  const fxDrawBolts = (list, a) => {
    if (a < 0.003) return;
    fxc.lineJoin = 'round';
    list.forEach((b) => {
      fxc.beginPath(); fxc.moveTo(b.p[0], b.p[1]);
      for (let j = 2; j < b.p.length; j += 2) fxc.lineTo(b.p[j], b.p[j + 1]);
      const k = b.a * a;
      fxc.strokeStyle = rgba(C_A, 0.16 * k); fxc.lineWidth = 12 * b.w; fxc.stroke();
      fxc.strokeStyle = rgba(C_M, 0.5 * k); fxc.lineWidth = 3.4 * b.w; fxc.stroke();
      fxc.strokeStyle = rgba(C_W, 0.95 * k); fxc.lineWidth = 1.2 * b.w + 0.3; fxc.stroke();
    });
  };
  const edgePt = (side) => (side === 0 ? [rnd() * W, -20] : side === 1 ? [W + 20, rnd() * H] : side === 2 ? [rnd() * W, H + 20] : [-20, rnd() * H]);
  // Glasfaser: ein Faserband schwingt vom linken Bildrand herein und läuft im Bauteil spitz zusammen
  const bz = (a, b, c, d, u) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
  const bzd = (a, b, c, d, u) => { const v = 1 - u; return 3 * v * v * (b - a) + 6 * v * u * (c - b) + 3 * u * u * (d - c); };
  const SPT = [0, 0];
  const strandPt = (k, u, cx, cy) => {
    // Handy: Band kommt von oben links, weil unten die Textkarte liegt
    const yb = SMALL ? -H * 0.02 : H * 1.02, x0 = -40, y0 = SMALL ? H * 0.12 : H * 0.8, x1 = x0 + (cx - x0) * 0.35, y1 = yb, x2 = x0 + (cx - x0) * 0.78, y2 = yb + (cy - yb) * 0.8;
    const bx = bz(x0, x1, x2, cx, u), by = bz(y0, y1, y2, cy, u), dx = bzd(x0, x1, x2, cx, u), dy = bzd(y0, y1, y2, cy, u), l = Math.hypot(dx, dy) || 1;
    const o = FS.strands[k], w = Math.min(W, H) * 0.17 * Math.pow(1 - u, 0.9) + 1, wob = Math.sin(u * 9 + k * 1.7) * Math.min(W, H) * 0.006 * (1 - u);
    SPT[0] = bx - (dy / l) * (o * w + wob); SPT[1] = by + (dx / l) * (o * w + wob); return SPT;
  };
  // Leiterbahn im Raster: Punkt bei Länge L (in Rasterzellen)
  const TPT = [0, 0];
  const tracePt = (tr, L, cx, cy, s) => {
    let acc = 0;
    for (let j = 1; j < tr.pts.length; j++) {
      const a = tr.pts[j - 1], b = tr.pts[j], l = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      if (acc + l >= L) { const f = l ? (L - acc) / l : 0; TPT[0] = cx + (a[0] + (b[0] - a[0]) * f) * s; TPT[1] = cy + (a[1] + (b[1] - a[1]) * f) * s; return TPT; }
      acc += l;
    }
    TPT[0] = cx; TPT[1] = cy; return TPT;
  };

  function fxSeedKind(kind, cx, cy) {
    FS.burst = false; FS.key = -1; FS.bolts = []; FS.arcs = [];
    const minD = Math.min(W, H), maxD = Math.hypot(W, H);
    for (let i = 0; i < PN; i++) { pb[i] = rnd(); on[i] = 1; pvx[i] = pvy[i] = 0; }
    if (kind === 'sun') {
      FS.nA = (PN * 0.5) | 0;
      for (let i = 0; i < PN; i++) { pa[i] = rnd() + rnd() - 1; pd[i] = rnd() * 0.6; pc[i] = 0.6 + rnd() * 0.8; }
    } else if (kind === 'charge') {
      for (let i = 0; i < PN; i++) { pa[i] = rnd() * TAU; pc[i] = maxD * (0.18 + 0.6 * Math.sqrt(rnd())); pd[i] = rnd() * 0.4; pvx[i] = (rnd() - 0.5) * 1.6; }
    } else if (kind === 'drive') {
      FS.nA = (PN * 0.75) | 0;
      for (let i = 0; i < PN; i++) { pvx[i] = -W * (0.4 - 0.62 * rnd()); pvy[i] = -H * 0.15 + rnd() * H * 1.3; pa[i] = (rnd() - 0.5) * minD * 0.07; pd[i] = rnd() * 0.5; }
    } else if (kind === 'bolt') {
      for (let i = 0; i < PN; i++) { px[i] = qx[i] = rnd() * W; py[i] = qy[i] = rnd() * H; }
    } else if (kind === 'grid') {
      const s = Math.sqrt((W * H) / PN) * 1.22; FS.gs = s;
      const c0 = -Math.ceil(cx / s) - 2, c1 = Math.ceil((W - cx) / s) + 2, r0 = -Math.ceil(cy / s) - 2, r1 = Math.ceil((H - cy) / s) + 2;
      let i = 0;
      for (let ci = c0; ci <= c1; ci++) for (let ri = r0; ri <= r1; ri++) {
        if (i >= PN) break;
        const a = rnd() * TAU, r = minD * (0.04 + 0.3 * rnd());
        pa[i] = ci * s; pc[i] = ri * s; pvx[i] = Math.cos(a) * r; pvy[i] = Math.sin(a) * r;
        pd[i] = 0.02 + rnd() * 0.3 + (Math.hypot(pa[i], pc[i]) / maxD) * 0.2; i++;
      }
      for (; i < PN; i++) on[i] = 0;
      FS.traces = [];
      for (let k = 0, nT = SMALL ? 6 : 10; k < nT; k++) {
        const side = k % 4;
        let ci = side === 1 ? c1 - 2 : side === 3 ? c0 + 2 : Math.round(c0 + 2 + rnd() * (c1 - c0 - 4));
        let ri = side === 0 ? r0 + 2 : side === 2 ? r1 - 2 : Math.round(r0 + 2 + rnd() * (r1 - r0 - 4));
        const pts = [[ci, ri]]; let axis = side % 2 === 0 ? 1 : 0, len = 0, guard = 0;
        while ((ci || ri) && guard++ < 40) {
          const v = axis ? ri : ci;
          if (v) { const st = -Math.sign(v) * Math.min(Math.abs(v), 1 + Math.floor(rnd() * 5)); if (axis) ri += st; else ci += st; len += Math.abs(st); pts.push([ci, ri]); }
          axis = 1 - axis;
        }
        FS.traces.push({ pts, len: Math.max(1, len), d: 0.25 + rnd() * 0.35 });
      }
    } else if (kind === 'fiber') {
      const nS = SMALL ? 14 : 22; FS.strands = [];
      for (let k = 0; k < nS; k++) FS.strands.push((k / (nS - 1) - 0.5) * 2 + (rnd() - 0.5) * 0.04);
      FS.nA = SMALL ? 200 : 420;
      for (let i = 0; i < PN; i++) { pa[i] = i % nS; pd[i] = rnd(); pc[i] = 0.7 + rnd() * 0.6; }
    }
  }

  const FX = {};
  // Photovoltaik: parallele Lichtstrahlen aus der Sonne, danach Glanz und Glitzern auf den Modulen
  FX.sun = (ts, ex, h, cx, cy, t, EX) => {
    const c = fxc, minD = Math.min(W, H), maxD = Math.hypot(W, H);
    if (ex < 0) {
      const sx = sunCx || W * 0.64, sy = sunCy || H * 0.22;
      let dx = cx - sx, dy = cy - sy; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy, ny = dx, sS = minD * 0.42, sE = minD * 0.16;
      for (let i = 0; i < PN; i++) {
        on[i] = 0; if (i >= FS.nA) continue;
        const e = (ts - 0.12 - pd[i]) / 0.52; if (e <= 0 || e >= 1) continue;
        const e1 = e * e, e0 = Math.max(0, e - 0.2 * pc[i]), e0s = e0 * e0, o = pa[i];
        const Sx = sx + nx * o * sS - dx * L * 0.1, Sy = sy + ny * o * sS - dy * L * 0.1, Ex = cx + nx * o * sE, Ey = cy + ny * o * sE;
        px[i] = Sx + (Ex - Sx) * e1; py[i] = Sy + (Ey - Sy) * e1; qx[i] = Sx + (Ex - Sx) * e0s; qy[i] = Sy + (Ey - Sy) * e0s; on[i] = 1;
      }
      fxSegs(Math.min(1, ts / 0.3), 4, 1.1);
      fxGlow(cx, cy, minD * 0.12, 0.5 * clamp((ts - 0.6) / (EX - 0.6)));
      return;
    }
    if (!FS.burst) { for (let i = 0; i < PN; i++) { pa[i] = (rnd() - 0.5) * minD * 0.5; pc[i] = (rnd() - 0.5) * minD * 0.16; pd[i] = rnd() * 1.1; pvx[i] = 4 + rnd() * 10; } FS.burst = true; }
    fxGlow(cx, cy, minD * 0.4, 0.75 * Math.pow(1 - clamp(ex / 0.9), 2));
    fxFlare(cx, cy, maxD * 0.5, 0.8 * Math.pow(1 - clamp(ex / 1.0), 2), 0.022);
    for (let i = 0, nG = SMALL ? 40 : 80; i < nG; i++) {
      const u = (ex - pd[i]) / 0.45; if (u <= 0 || u >= 1) continue;
      const s = Math.sin(u * Math.PI), a = s * (0.5 + 0.5 * pb[i]), r = pvx[i] * (0.6 + 0.4 * s), x = cx + pa[i], y = cy + pc[i];
      c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r * 0.7); c.lineTo(x, y + r * 0.7);
      c.strokeStyle = rgba(C_A, 0.3 * a); c.lineWidth = 3; c.stroke();
      c.strokeStyle = rgba(C_W, 0.95 * a); c.lineWidth = 1; c.stroke();
    }
  };
  // Stromspeicher: Implosion statt Explosion, dann lädt die Energie Balken für Balken
  FX.charge = (ts, ex, h, cx, cy, t, EX) => {
    const c = fxc, minD = Math.min(W, H), maxD = Math.hypot(W, H);
    if (ex < 0) {
      for (let i = 0; i < PN; i++) {
        const e = clamp((ts - pd[i]) / (EX - pd[i])), f = e * e * e, f0 = Math.pow(Math.max(0, e - 0.04 - 0.1 * e), 3);
        const r = pc[i] * (1 - f), r0 = pc[i] * (1 - f0), wob = Math.sin(t * 0.9 + pb[i] * 9) * 0.05 * (1 - f);
        const a = pa[i] + pvx[i] * f + wob, a0 = pa[i] + pvx[i] * f0 + wob;
        px[i] = cx + Math.cos(a) * r; py[i] = cy + Math.sin(a) * r; qx[i] = cx + Math.cos(a0) * r0; qy[i] = cy + Math.sin(a0) * r0;
        on[i] = r > 3 ? 1 : 0;
      }
      fxSegs(Math.min(1, ts / 0.3));
      for (let n = 0; n < 3; n++) { const k = clamp((ts - 0.2 - n * 0.28) / 0.7); if (k > 0 && k < 1) fxRing(cx, cy, maxD * 0.5 * (1 - k * k), Math.sin(k * Math.PI) * 0.4, 1); }
      const g = clamp((ts - 0.35) / (EX - 0.35));
      fxGlow(cx, cy, minD * (0.03 + 0.08 * g), 0.95 * g * (0.8 + 0.2 * Math.sin(t * (12 + 30 * g))));
      return;
    }
    const fade = 1 - clamp((ex - 1.5) / 0.8);
    fxGlow(cx, cy, minD * 0.3, 0.9 * Math.pow(1 - clamp(ex / 0.5), 2));
    const N = 5, bw = minD * 0.13, bh = Math.max(4, minD * 0.017), gap = bh * 0.85, base = cy + (N * (bh + gap) - gap) / 2;
    for (let n = 0; n < N; n++) {
      const y = base - (n + 1) * bh - n * gap, kn = ex - (0.12 + n * 0.17);
      const a = (kn < 0 ? 0.12 * clamp(ex / 0.12) : 0.55 + 0.45 * Math.exp(-kn * 5)) * fade;
      c.fillStyle = rgba(C_A, a * 0.28); c.fillRect(cx - bw / 2 - bh, y - bh * 0.6, bw + bh * 2, bh * 2.2);
      c.fillStyle = rgba(kn < 0 ? C_M : C_L, a); c.beginPath();
      if (c.roundRect) c.roundRect(cx - bw / 2, y, bw, bh, bh / 2); else c.rect(cx - bw / 2, y, bw, bh);
      c.fill();
      if (kn >= 0 && kn < 0.7) fxFlare(cx, y + bh / 2, maxD * (0.12 + 0.6 * easeOut(kn / 0.7)), 0.6 * (1 - kn / 0.7) * fade, 0.01);
    }
    const kr = clamp((ex - 0.9) / 0.9);
    if (kr > 0 && kr < 1) { fxRing(cx, cy, minD * (0.1 + 0.55 * easeOut(kr)), 0.7 * (1 - kr), 1.4); fxGlow(cx, cy, minD * 0.2, 0.4 * (1 - kr)); }
  };
  // E-Mobilität: Tempo-Lichtstreifen laufen in der Wallbox zusammen, Scheinwerfer-Flare, Ladering pulsiert, Streifen schießen davon
  FX.drive = (ts, ex, h, cx, cy, t, EX) => {
    const minD = Math.min(W, H), maxD = Math.hypot(W, H);
    if (ex < 0) {
      for (let i = 0; i < PN; i++) {
        on[i] = 0; if (i >= FS.nA) continue;
        const e = (ts - pd[i]) / (EX - pd[i]); if (e <= 0 || e >= 1) continue;
        const e0 = Math.max(0, e - 0.1 - 0.3 * e * e), x0 = pvx[i], y0 = pvy[i], ty = cy + pa[i] * (1 - e);
        px[i] = x0 + (cx - x0) * Math.pow(e, 1.6); py[i] = y0 + (ty - y0) * Math.pow(e, 1.25);
        qx[i] = x0 + (cx - x0) * Math.pow(e0, 1.6); qy[i] = y0 + (ty - y0) * Math.pow(e0, 1.25); on[i] = 1;
      }
      fxSegs(1, 3.5, 1.1);
      const g = clamp(ts / EX);
      fxGlow(cx, cy, minD * 0.07, 0.6 * g); fxRing(cx, cy, minD * 0.04, 0.5 * g * (0.7 + 0.3 * Math.sin(t * 14)), 1.4);
      return;
    }
    if (!FS.burst) fxEmit(cx, cy, (PN * 0.6) | 0, 700, 3400, 0, 0.5);
    fxMove(h, 0.5, 0, 0.05);
    fxSegs(Math.pow(1 - clamp(ex / 1.3), 1.3), 3.5, 1.1);
    const kf = 1 - clamp(ex / 1.1);
    fxFlare(cx, cy, maxD * 0.8, 0.95 * Math.pow(kf, 1.6), 0.02);
    fxFlare(cx, cy, maxD * 0.95, 0.9 * Math.pow(kf, 2.2), 0.005);
    fxGlow(cx, cy, minD * 0.22, 0.85 * Math.pow(1 - clamp(ex / 0.45), 2));
    for (let n = 0; n < 3; n++) { const k = clamp((ex - 0.08 - n * 0.24) / 0.7); if (k > 0 && k < 1) fxRing(cx, cy, minD * (0.03 + 0.2 * easeOut(k)), 0.85 * (1 - k), 2); }
  };
  // Elektroinstallation: knisternde Luft, Blitze tasten sich heran, Doppelblitz, Lichtbögen, fallende Funken
  FX.bolt = (ts, ex, h, cx, cy, t, EX) => {
    const c = fxc, minD = Math.min(W, H), maxD = Math.hypot(W, H);
    const key = Math.floor(ts / (ex < 0 ? 0.075 : 0.05)), regen = key !== FS.key;
    if (regen) FS.key = key;
    if (ex < 0) {
      const g = clamp(ts / EX), pull = g * g * 520;
      for (let i = 0; i < PN; i++) {
        if (i >= PN * 0.4) { on[i] = 0; continue; }
        const dx = cx - px[i], dy = cy - py[i], d = Math.hypot(dx, dy) + 1;
        qx[i] = px[i]; qy[i] = py[i];
        px[i] += (dx / d) * pull * h + (rnd() - 0.5) * 6; py[i] += (dy / d) * pull * h + (rnd() - 0.5) * 6;
        on[i] = rnd() < 0.55 && d > 8 ? 1 : 0;
      }
      fxSegs(Math.min(1, ts / 0.25) * (0.6 + 0.4 * g), 3, 1);
      if (regen) {
        FS.bolts = [];
        for (let b = 0, n = 1 + Math.floor(g * 3.2); b < n; b++) {
          if (rnd() > 0.3 + 0.65 * g) continue;
          const [x0, y0] = edgePt(rnd() < 0.5 ? 0 : rnd() < 0.5 ? 1 : 3), reach = 0.3 + 0.62 * g * (0.7 + 0.3 * rnd()), off = minD * 0.12 * (1 - g);
          FS.bolts.push(...fxBranchy(x0, y0, x0 + (cx - x0) * reach + (rnd() - 0.5) * off, y0 + (cy - y0) * reach + (rnd() - 0.5) * off, SMALL ? 6 : 7, 0.45 + 0.55 * g));
        }
      }
      fxDrawBolts(FS.bolts, 1);
      fxGlow(cx, cy, minD * (0.03 + 0.06 * g), 0.8 * g * (0.6 + 0.4 * rnd()));
      return;
    }
    if (!FS.burst) { fxEmit(cx, cy, (PN * 0.28) | 0, 250, 1500, -Math.PI / 2, Math.PI * 1.6); FS.bolts = []; FS.key = -1; }
    if (ex < 0.42) {
      if (regen || !FS.bolts.length) { FS.bolts = []; for (let b = 0; b < 3; b++) FS.bolts.push(...fxBranchy(cx + (b - 1) * W * 0.22 + (rnd() - 0.5) * W * 0.1, -20, cx, cy, SMALL ? 7 : 8, 1)); }
      fxDrawBolts(FS.bolts, ex < 0.07 ? 1 : ex < 0.11 ? 0.15 : ex < 0.2 ? 0.9 : Math.max(0, 1 - (ex - 0.2) / 0.22) * 0.7);
    }
    const fl = ex < 0.06 ? 1 - ex / 0.06 : ex > 0.11 && ex < 0.17 ? 0.7 * (1 - (ex - 0.11) / 0.06) : 0;
    if (fl > 0) { c.fillStyle = rgba(C_L, 0.42 * fl); c.fillRect(0, 0, W, H); }
    fxGlow(cx, cy, maxD * 0.45, 0.7 * Math.pow(1 - clamp(ex / 0.6), 2));
    const ka = 1 - clamp((ex - 0.2) / 1.4);
    if (ex > 0.15 && ka > 0) {
      if (regen || !FS.arcs.length) {
        FS.arcs = [];
        for (let b = 0, n = 3 + Math.floor(rnd() * 3); b < n; b++) {
          const a0 = rnd() * TAU, a1 = a0 + (rnd() - 0.5) * 2.4, r0 = minD * (0.02 + rnd() * 0.06), r1 = minD * (0.07 + rnd() * 0.13);
          FS.arcs.push({ p: fxBolt(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, 4, 0.6), a: 0.8, w: 0.7 });
        }
      }
      fxDrawBolts(FS.arcs, ka);
      fxGlow(cx, cy, minD * 0.09, 0.5 * ka * (0.6 + 0.4 * rnd()));
    }
    fxMove(h, 1.1, (1500 * minD) / 820, 0.028);
    fxSegs(Math.pow(1 - clamp(ex / 1.6), 1.2), 3.5, 1.2);
  };
  // Smart Home & KNX: Ordnung aus dem Chaos – Raster, Leiterbahnen, Aktivierungswelle, Befehle laufen zurück zu den Geräten
  FX.grid = (ts, ex, h, cx, cy, t, EX) => {
    const c = fxc, minD = Math.min(W, H), maxD = Math.hypot(W, H), s = FS.gs;
    const fade = ex < 0 ? Math.min(1, ts / 0.25) : 1 - clamp((ex - 1.4) / 0.9);
    const kw = clamp(ex / 1.7), r = ex < 0 ? -1 : (1 - (1 - kw) * (1 - kw)) * maxD;
    for (let i = 0; i < PN; i++) {
      if (!on[i]) continue;
      const e = easeOut(clamp((ts - pd[i]) / 0.55));
      px[i] = cx + pa[i] + pvx[i] * (1 - e); py[i] = cy + pc[i] + pvy[i] * (1 - e);
      let b = 0.34 + 0.25 * (1 - e);
      if (r >= 0) { const d = Math.hypot(pa[i], pc[i]), w = (d - r) / (s * 1.8); b += Math.exp(-w * w) * 1.1 + (d < r ? 0.3 * (1 - kw) : 0); }
      else if (pb[i] > 0.985) b += 0.5 * (0.5 + 0.5 * Math.sin(t * 9 + pb[i] * 400));
      b *= fade;
      lv[i] = b < 0.05 ? 0 : b < 0.3 ? 1 : b < 0.6 ? 2 : b < 0.95 ? 3 : 4;
    }
    if (r >= 0 && fade > 0) {
      c.beginPath();
      for (let i = 0; i < PN; i++) { if (!on[i] || Math.abs(Math.hypot(pa[i], pc[i]) - r) > s * 1.6) continue; const x = px[i], y = py[i]; c.moveTo(x, y); c.lineTo(x + s, y); c.moveTo(x, y); c.lineTo(x, y + s); }
      c.strokeStyle = rgba(C_M, 0.3 * fade); c.lineWidth = 1; c.stroke();
    }
    for (let L = 1; L <= 4; L++) {
      const z = [0, 1.7, 2.1, 2.7, 3.6][L];
      c.beginPath();
      for (let i = 0; i < PN; i++) if (on[i] && lv[i] === L) c.rect(px[i] - z / 2, py[i] - z / 2, z, z);
      c.fillStyle = rgba(L > 2 ? C_W : C_L, [0, 0.35, 0.6, 0.85, 1][L]); c.fill();
    }
    const ta = ex < 0 ? 1 : 1 - clamp((ex - 0.6) / 1.0);
    if (ta > 0) FS.traces.forEach((tr) => {
      const p = ex < 0 ? clamp((ts - tr.d) / 0.6) : 1; if (p <= 0) return;
      const target = p * tr.len; let acc = 0;
      c.beginPath(); c.moveTo(cx + tr.pts[0][0] * s, cy + tr.pts[0][1] * s);
      for (let j = 1; j < tr.pts.length; j++) {
        const a = tr.pts[j - 1], b = tr.pts[j], l = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
        if (acc + l >= target) { const f = l ? (target - acc) / l : 0; c.lineTo(cx + (a[0] + (b[0] - a[0]) * f) * s, cy + (a[1] + (b[1] - a[1]) * f) * s); break; }
        acc += l; c.lineTo(cx + b[0] * s, cy + b[1] * s);
      }
      c.strokeStyle = rgba(C_A, 0.25 * ta); c.lineWidth = 5; c.stroke();
      c.strokeStyle = rgba(C_L, 0.9 * ta); c.lineWidth = 1.3; c.stroke();
      if (ex < 0 && p < 1) { const hp = tracePt(tr, target, cx, cy, s); fxGlow(hp[0], hp[1], 16, 0.95); }
      if (ex >= 0) { const k = clamp((ex - 0.05 - tr.d * 0.3) / 0.7); if (k > 0 && k < 1) { const hp = tracePt(tr, (1 - k) * tr.len, cx, cy, s); fxGlow(hp[0], hp[1], 14, 0.9 * ta); } }
    });
    if (ex < 0) { const g = clamp((ts - 0.5) / (EX - 0.5)); fxGlow(cx, cy, minD * (0.03 + 0.04 * g), 0.8 * g); return; }
    fxGlow(cx, cy, minD * 0.22, 0.85 * Math.pow(1 - clamp(ex / 0.5), 2));
    for (let n = 0; n < 2; n++) { const k = clamp((ex - n * 0.15) / 0.9); if (k < 1) fxRing(cx, cy, minD * (0.02 + 0.22 * easeOut(k)), 0.8 * (1 - k), 1); }
  };
  // Netzwerk & Glasfaser: Faserbündel vom Bildrand, Lichtpakete beschleunigen, danach WLAN-Wellen und Datenpakete in alle Richtungen
  FX.fiber = (ts, ex, h, cx, cy, t, EX) => {
    const c = fxc, minD = Math.min(W, H), maxD = Math.hypot(W, H), nS = FS.strands.length;
    const sa = ex < 0 ? clamp(ts / 0.5) : 1, sf = ex < 0 ? 1 : 1 - clamp(ex / 1.1);
    if (sf > 0) {
      c.beginPath();
      for (let k = 0; k < nS; k++) for (let j = 0; j <= 40; j++) { const p = strandPt(k, (j / 40) * sa, cx, cy); if (j) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
      const boost = ex < 0 ? 0 : 0.6 * sf * sf;
      c.strokeStyle = rgba(C_A, (0.12 + boost * 0.6) * sf); c.lineWidth = 3; c.stroke();
      c.strokeStyle = rgba(C_L, (0.3 + boost) * sf); c.lineWidth = 0.7; c.stroke();
    }
    if (ex < 0) {
      const g = clamp(ts / EX), sp = 0.45 + 1.4 * g * g;
      for (let i = 0; i < PN; i++) {
        on[i] = 0; if (i >= FS.nA) continue;
        const u = (pd[i] + ts * pc[i] * sp) % 1; if (u > sa) continue;
        const k = pa[i] | 0; let p = strandPt(k, u, cx, cy); px[i] = p[0]; py[i] = p[1];
        p = strandPt(k, Math.max(0, u - 0.04 - 0.07 * g), cx, cy); qx[i] = p[0]; qy[i] = p[1]; on[i] = 1;
      }
      fxSegs(1, 5, 1.6);
      fxGlow(cx, cy, minD * (0.03 + 0.05 * g), 0.8 * g);
      return;
    }
    if (!FS.burst) fxEmit(cx, cy, FS.nA, 400, 1300);
    fxMove(h, 0.35, 0, 0.022);
    fxSegs(1 - clamp(ex / 1.5), 3.5, 1.2);
    fxGlow(cx, cy, minD * 0.25, 0.85 * Math.pow(1 - clamp(ex / 0.5), 2));
    for (let n = 0; n < 5; n++) {
      const k = clamp((ex - n * 0.17) / 1.5); if (k <= 0 || k >= 1) continue;
      if (n % 2) { c.setLineDash([2, 10]); c.lineDashOffset = -t * 40; }
      fxRing(cx, cy, minD * 0.03 + easeOut(k) * maxD * 0.75, Math.pow(1 - k, 1.3) * 0.75, n % 2 ? 1.6 : 1.1);
      c.setLineDash([]);
    }
  };

  function fxFrame(dt, ts, kind, EX, cx, cy, t) {
    const c = fxc; if (!c) return;
    if (ts < -0.05 || ts > EX + 2.4) { if (fxDirty) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, fxCan.width, fxCan.height); fxDirty = false; } return; }
    if (fxSeed !== stepAt) { fxSeed = stepAt; fxSeedKind(kind, cx, cy); }
    fxDirty = true;
    c.setTransform(fxDpr, 0, 0, fxDpr, 0, 0); c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    if (ts >= 0 && FX[kind]) FX[kind](ts, ts - EX, Math.min(dt, 0.05), cx, cy, t, EX);
    c.globalCompositeOperation = 'source-over';
  }

  resizeHook = sizeFx;
  // Startet den Energiestoß zur Leistung i (Photovoltaik direkt aus der Sonne)
  function startSurge(i, fromSun, delay = 0) {
    const now = memNow() / 1000;
    const inTransit = now - stepAt < sv.impactT && !sv.hit;
    if (fromSun) {
      tmp.set((sunCx / W) * 2 - 1, -((sunCy / H) * 2 - 1), 0.5).unproject(camera).sub(camera.position).normalize();
      sv.from.copy(camera.position).addScaledVector(tmp, 11);
    } else if (inTransit) sv.from.copy(sv.pos);
    else hitAt(step, leNow, sv.from);
    step = i; stepAt = now + delay; sv.hit = false;
    sv.kind = fromSun ? 'sun' : KIND[i]; sv.impactT = IMPACT_T[sv.kind];
    if (sunEl) sunEl.classList.toggle('is-up', i === 0);
    hitAt(i, STEPS[i].lid ? 1 : 0, sv.to);
    const d = sv.from.distanceTo(sv.to);
    sv.ctrl.copy(sv.from).add(sv.to).multiplyScalar(0.5); sv.ctrl.y += d * 0.42 + 1.4;
    sv.camP.copy(camera.position); sv.camT.copy(camT); sv.pos.copy(sv.from);
    if (fromSun && sunEl) setTimeout(() => { sunEl.classList.remove('is-pulse'); void sunEl.offsetWidth; sunEl.classList.add('is-pulse'); }, delay * 1000);
  }
  function impact(t) {
    sv.hit = true; sv.at = t; flash = 1;
    if (step === 1) battLevel = 0.12;
    for (let i = 0; i < SP; i++) {
      const a = Math.random() * Math.PI * 2, up = 0.35 + Math.random() * 0.9, sp = 2.2 + Math.random() * 3.2;
      spPos[i * 3] = sv.to.x; spPos[i * 3 + 1] = sv.to.y; spPos[i * 3 + 2] = sv.to.z;
      spVel[i * 3] = Math.cos(a) * sp; spVel[i * 3 + 1] = up * sp; spVel[i * 3 + 2] = Math.sin(a) * sp;
    }
  }
  addEventListener('mem:step', (e) => { const i = e.detail; if (!started) { step = i; return; } if (i === step) return; if (reduced) { step = i; stepAt = memNow() / 1000 - 10; sv.hit = true; return; } const sunDown = sunEl && !sunEl.classList.contains('is-up'); if (i === 0) startSurge(0, true, sunDown ? 0.9 : 0); else startSurge(i, false); });
  addEventListener('mem:lights', (e) => { lightsSwitch = e.detail; });

  function update(dt, t) {
    const sr = stageEl.getBoundingClientRect();
    if (sr.bottom < -50 || sr.top > innerHeight + 50) return;
    resize();
    if (!started) {
      started = true; camera.position.copy(camP); camera.lookAt(camT);
      measureSun(); sizeFx();
      if (reduced) { stepAt = t - 10; sv.hit = true; if (sunEl) sunEl.classList.toggle('is-up', step === 0); } else if (step === 0) startSurge(0, true, 1.1); else startSurge(step, false, 0.15);
    }
    const S = STEPS[step], since = t - stepAt, snap = reduced || window.__memSnap, fx = !reduced;
    const after = since - sv.impactT;
    const open = !fx || sv.hit;

    // Komet entlang eines Bogens; Schweif als Punkte hinter dem Kopf
    const uRaw = clamp((since - SURGE.start) / SURGE.travel), u = easeIO(uRaw);
    if (fx && since >= 0 && !sv.hit) bez(u, sv.pos);
    const cometOn = fx && sv.kind === 'sun' && since > SURGE.start - 0.05 && !sv.hit;
    const ho = head.material.opacity + ((cometOn ? 1 : 0) - head.material.opacity) * (1 - Math.exp(-dt * (cometOn ? 16 : 7)));
    head.material.opacity = ho; core.material.opacity = ho;
    head.position.copy(sv.pos); core.position.copy(sv.pos); head.scale.setScalar(2.0 + 0.35 * Math.sin(t * 24));
    for (let k = 0; k < TN; k++) { bez(easeIO(clamp(uRaw - k * 0.011)), tmp2); trailPos[k * 3] = tmp2.x; trailPos[k * 3 + 1] = tmp2.y; trailPos[k * 3 + 2] = tmp2.z; }
    trailGeo.attributes.position.needsUpdate = true;
    trailMat.uniforms.uOpacity.value = ho;
    trailMat.uniforms.uScale.value = (H * 0.5) / Math.tan(camera.fov * Math.PI / 360) * renderer.getPixelRatio() * 0.6;
    if (fx && !sv.hit && since >= sv.impactT) impact(t);

    // Nacht-Moment: das Modell dunkelt ab, nur die Energie leuchtet
    let night = 0;
    if (fx && since > 0) night = since < SURGE.charge ? since / SURGE.charge : !sv.hit ? 1 : Math.max(0, 1 - (t - sv.at) / K3.settle[sv.kind]);
    const ae = sv.hit ? t - sv.at : -1;
    const flashE = fx && ae >= 0 ? K3.flash[sv.kind] * Math.exp(-ae * 4.5) : 0;
    renderer.toneMappingExposure = 1 - 0.84 * easeIO(night) + flashE;
    if (nightEl) nightEl.style.opacity = (easeIO(night) * 0.95).toFixed(3);

    // Kamera fliegt mit dem Energiestoß zur nächsten Leistung
    camFor(step, camDesired);
    if (!reduced) { camDesired.x += Math.sin(t * 0.2) * 0.35; camDesired.y += Math.sin(t * 0.25) * 0.15; }
    if (fx && !sv.hit && since > 0 && !snap) {
      const e = easeIO(clamp(since / sv.impactT));
      camera.position.lerpVectors(sv.camP, camDesired, e);
      tmp.lerpVectors(sv.camT, S.cam[1], e).lerp(sv.pos, 0.3 * Math.sin(Math.PI * e));
      camP.copy(camera.position); camT.copy(tmp); camera.lookAt(tmp);
      camera.fov = 30 + K3.fov[sv.kind] * Math.sin(Math.PI * e); camera.updateProjectionMatrix(); fovSet = true;
    } else {
      if (fovSet) { camera.fov = 30; camera.updateProjectionMatrix(); fovSet = false; }
      const kc = snap ? 1 : 1 - Math.exp(-dt * CFG.camEase);
      camP.lerp(camDesired, kc); camT.lerp(S.cam[1], kc);
      camera.position.copy(camP); camera.lookAt(camT);
      // Elektro: kurzer Ruck beim Blitzeinschlag
      if (fx && sv.kind === 'bolt' && ae >= 0 && ae < 0.45 && !snap) { const sh = 0.14 * (1 - ae / 0.45); camera.position.x += (Math.random() - 0.5) * sh; camera.position.y += (Math.random() - 0.5) * sh; }
    }

    // Hervorhebung erst nach dem Einschlag
    flash *= Math.exp(-dt * 2.0);
    const ka = 1 - Math.exp(-dt * 4);
    Object.entries(comps).forEach(([n, c]) => {
      const on = open && S.hl.includes(n);
      c.hl += ((on ? 1 : 0) - c.hl) * (snap ? 1 : ka);
      c.lines.forEach((m) => { m.color.copy(PETROL).lerp(ACCENT, c.hl); m.opacity = m.userData.base + (0.95 - m.userData.base) * c.hl; });
      const fl = on ? flash : 0;
      c.solids.forEach((m) => { if (m.emissive && !m.userData.lamp) m.emissive.copy(ACCENT).multiplyScalar(c.hl * 0.1 + fl * 0.6); });
    });
    pvU.uGlow.value = comps.pv.hl * (0.55 + 0.25 * Math.sin(t * 2.2));
    // Solarmodule: Lichtwelle über das Dach
    pvU.uSweep.value = step === 0 && open ? clamp(ae / 1.5) : 0;
    pvU.uSweepOn.value = step === 0 && fx && ae >= 0 && ae < 1.7 ? 1 : 0;

    // Deckel hebt ab, sobald es ins Innere geht
    lift += ((S.lid ? 1 : 0) - lift) * (snap ? 1 : 1 - Math.exp(-dt * 2.4));
    const le = easeIO(clamp(lift)), lidA = 1 - le * 0.88; leNow = le;
    lid.position.set(0, le * 6.2, le * -0.6);
    comps.lid.solids.forEach((m) => { m.opacity = lidA; m.depthWrite = lidA > 0.95; });
    comps.lid.lines.forEach((m) => { m.opacity = m.userData.base * (0.3 + 0.7 * lidA); });
    pvU.uAlpha.value = 0.25 + 0.75 * lidA;
    pv.material.depthWrite = lidA > 0.95;
    glassMat.opacity = 0.22 * (0.4 + 0.6 * lidA);

    // Bauteile „öffnen" sich nach dem Einschlag
    const pop = (k) => 1 + 0.08 * Math.sin(clamp(k) * Math.PI);
    // Speicher: lädt sichtbar hoch
    if (step === 1 && open && !reduced) battLevel = Math.min(0.96, battLevel + dt * 0.34);
    bat.scale.setScalar(step === 1 && fx && ae >= 0 ? pop(ae / 0.6) : 1);
    lvl.scale.y = Math.max(0.02, battLevel);
    const pct = Math.round(battLevel * 100); if (pct !== shownPct) { shownPct = pct; drawBat(pct); }
    // Wallbox und Auto: Ring blitzt, Auto federt, Scheinwerfer leuchten
    const wk = step === 2 && fx && ae >= 0 ? clamp(ae / 0.8) : 1;
    car.position.y = step === 2 ? 0.08 * Math.sin(wk * Math.PI * 2) * (1 - wk) : 0;
    wb.scale.setScalar(step === 2 && fx && ae >= 0 ? pop(ae / 0.5) : 1);
    ringMat.opacity = step === 2 && open ? 0.7 + 0.3 * Math.sin(t * 4) : 0.85;
    headMats.forEach((m) => m.color.copy(WHITE).lerp(ACCENT, step === 2 ? flash : 0));
    // Zählerschrank: Tür schwingt auf, Sicherungen schalten nacheinander
    if (step === 3 && open) door = fx ? 1.8 * easeOutBack(clamp(ae / 0.9)) : 1.8;
    else door += (0 - door) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    hinge.rotation.y = door;
    const lit = step === 3 && open ? Math.floor((fx ? clamp((ae - 0.35) / 0.9) : 1) * tog.count) : 0;
    if (lit !== togLit) { togLit = lit; for (let i = 0; i < tog.count; i++) tog.setColorAt(i, i < lit ? togOn : togDark); tog.instanceColor.needsUpdate = true; }
    // Netzwerkschrank: fährt hoch
    rack.scale.setScalar(step === 5 && fx && ae >= 0 ? pop(ae / 0.6) : 1);
    rings.forEach((r, n) => { const ph = (t * 0.55 + n / 3) % 1; r.scale.setScalar(1 + ph * 6); r.material.opacity = (step === 5 && open ? 1 : 0) * (1 - ph) * 0.7; });
    // Licht und Jalousie (Smart Home)
    const aL = open ? (fx ? ae : 10) : -1;
    lamps.forEach((L, n) => {
      const want = S.lights && lightsSwitch && aL > 0.15 + n * 0.3 ? 1 : 0;
      L.lv += (want - L.lv) * (snap ? 1 : 1 - Math.exp(-dt * 6));
      L.light.intensity = L.lv * 5.0; L.m.emissiveIntensity = L.lv * 3.2; L.pool.material.opacity = L.lv * 0.85;
    });
    const blindWant = S.lights && lightsSwitch && aL > 0 ? clamp((aL - 0.5) / 2.2) * 0.75 : 0;
    blindLv += (blindWant - blindLv) * (snap ? 1 : 1 - Math.exp(-dt * 3));
    slats.forEach((s, i) => { s.visible = i < Math.round(blindLv * slats.length); });

    // Energiefluss in den Leitungen startet mit dem Einschlag
    const kf = snap ? 1 : 1 - Math.exp(-dt * 3);
    flows.forEach((f) => { f.lv += ((open ? S.flows[f.key] || 0 : 0) - f.lv) * kf; f.m.uniforms.uLevel.value = f.lv; f.m.uniforms.uTime.value = reduced ? 0 : t; });

    // Einschlag: Lichtsäule, Schockwelle, Ringe am Boden, Funken
    const k1 = ae >= 0 ? clamp(ae / 1.0) : 1;
    pillar.position.set(sv.to.x, Math.max(0, sv.to.y - 0.7), sv.to.z);
    pillar.scale.set(0.9 + 0.8 * (1 - k1), 7.5 * (0.25 + 0.75 * easeOut(k1)), 1);
    pillar.material.opacity = fx && ae >= 0 && K3.pillar[sv.kind] ? Math.pow(1 - k1, 1.4) * 0.95 : 0;
    const k2 = ae >= 0 ? clamp(ae / 0.9) : 1;
    shock.position.copy(sv.to); shock.scale.setScalar(0.6 + easeOut(k2) * 6.5);
    shock.material.opacity = fx && sv.kind === 'sun' && ae >= 0 ? (1 - k2) : 0;
    waves.forEach((w, n) => {
      const k = ae >= 0 ? clamp((ae - n * 0.14) / 1.2) : 1;
      w.position.set(sv.to.x, 0.06, sv.to.z); w.scale.setScalar(0.3 + easeOut(k) * 7.5);
      w.material.opacity = fx && K3.waves[sv.kind] && ae >= n * 0.14 ? (1 - k) * 0.4 : 0;
    });
    if (fx && ae >= 0 && ae < 1.4) {
      for (let i = 0; i < SP; i++) { spVel[i * 3 + 1] -= 7 * dt; spPos[i * 3] += spVel[i * 3] * dt; spPos[i * 3 + 1] = Math.max(0.05, spPos[i * 3 + 1] + spVel[i * 3 + 1] * dt); spPos[i * 3 + 2] += spVel[i * 3 + 2] * dt; }
      spGeo.attributes.position.needsUpdate = true;
      sparks.material.opacity = K3.sparks[sv.kind] ? 1 - clamp(ae / 1.4) : 0;
    } else sparks.material.opacity = 0;

    renderer.render(scene, camera);

    // Energie-Explosion als Overlay über dem Zielbauteil
    if (fx) { tmp.copy(sv.to).project(camera); fxFrame(dt, since, sv.kind, sv.impactT, (tmp.x * 0.5 + 0.5) * W, (-tmp.y * 0.5 + 0.5) * H, t); }

    // Beschriftungen erscheinen nach dem Einschlag
    if (tagStep !== step) { tagStep = step; tagEls.forEach((el) => el.classList.remove('is-on')); }
    const placed = [];
    tagEls.forEach((el, n) => {
      const def = S.tags[n];
      if (!def) { el.classList.remove('is-on'); return; }
      tmp.copy(def[1]); if (tmp.y > 3.0) { tmp.y += le * 6.2; tmp.z -= le * 0.6; }
      tmp.project(camera);
      const x = (tmp.x * 0.5 + 0.5) * W, y = (-tmp.y * 0.5 + 0.5) * H;
      const label = def[2] === 'bat' ? def[0] + '|' + pct : def[0];
      if (el._l !== label) {
        // Nur Text-Knoten, kein HTML: sicher auch unter Trusted Types
        if (def[2] === 'bat') { const b = document.createElement('b'); b.textContent = pct + ' %'; el.replaceChildren(def[0] + ' ', b); } else el.textContent = def[0];
        el._l = label; el._w = el.offsetWidth; el._h = el.offsetHeight;
      }
      let tx = Math.min(W - (el._w || 120) - 8, Math.max(8, x - 10)), ty = y - 34;
      placed.forEach((q) => { if (tx < q.x + q.w + 6 && tx + el._w > q.x - 6 && Math.abs(ty - q.y) < el._h + 6) ty = q.y + el._h + 6; });
      placed.push({ x: tx, y: ty, w: el._w || 120 });
      el.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0)';
      const show = open && (fx ? ae > 0.3 + n * 0.18 : true);
      el.classList.toggle('is-on', show && tmp.z < 1 && x > 0 && x < W && y > 0 && y < H);
    });
  }
  return { update };
}


/* ============================ Footer: realistische Sonne (gleicher Shader wie im Hero) ============================ */
function createFootSun(canvas) {
  if (!canvas) return null;
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const U = { uSun: { value: V(0, -0.03, -1).normalize() }, uDay: { value: 0.6 }, uDim: { value: 1 }, uTime: { value: 0 }, uAspect: { value: 2 }, uFov: { value: 0.12 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: SKY + `
uniform float uAspect; uniform float uFov; varying vec2 vUv;
void main(){
  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y) * uFov;
  vec3 c = skyCol(normalize(vec3(p.x, p.y + 0.0004, -1.0))) * uDim;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
}` });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const anchor = $('#foot-sun'), host = canvas.parentElement;
  let W = 0, H = 0, el = -0.035, day = 0.5;
  function update(dt, t) {
    const r = host.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (w !== W || h !== H) { W = w; H = h; renderer.setSize(w, h, false); U.uAspect.value = w / h; U.uFov.value = w < 700 ? 0.2 : 0.155; }
    const lit = anchor && anchor.classList.contains('is-lit');
    const k = reduced ? 1 : 1 - Math.exp(-dt * 0.9);
    el += ((lit ? 0.032 : -0.012) - el) * k; day += ((lit ? 1 : 0.55) - day) * k;
    U.uSun.value.set(0, Math.sin(el), -Math.cos(el)); U.uDay.value = day; U.uTime.value = t;
    renderer.render(scene, cam);
  }
  return { update };
}
/* ============================ Start ============================ */
(function boot() {
  let ok = false;
  try { const c = document.createElement('canvas'); ok = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) {}
  if (!ok) return fail();
  // Seite: start = Startseite mit zwei Türen, pv = Photovoltaik, nb = Neubau (dort nur die Footer-Sonne, das Haus kommt aus neubau.js)
  const page = root.dataset.page || 'pv';
  let stage = null, house = null, foot = null;
  if (page === 'start') { try { stage = createStage($('#stage-gl'), { door: $('.door--pv') }); } catch (e) { console.warn('[mem:stage]', e); } }
  if (page === 'pv') {
    try { stage = createStage($('#stage-gl')); } catch (e) { console.warn('[mem:stage]', e); }
    try { house = createHouse($('#house-gl')); } catch (e) { console.warn('[mem:house]', e); }
  }
  try { foot = createFootSun($('#foot-sky')); } catch (e) { console.warn('[mem:foot]', e); }
  if (page === 'pv' && !stage && !house) return fail();
  if (stage || (page !== 'pv' && foot)) root.classList.add('gl'); else root.classList.add('no-gl');
  dispatchEvent(new CustomEvent('mem:layout'));
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    quality.tick(now);
    try { stage && stage.update(dt, now / 1000); } catch (e) { console.warn('[mem:stage]', e); stage = null; }
    try { house && house.update(dt, now / 1000); } catch (e) { console.warn('[mem:house]', e); house = null; }
    try { foot && foot.update(dt, now / 1000); } catch (e) { console.warn('[mem:foot]', e); foot = null; }
  };
  const loop = (now) => { if (!document.hidden && window.__memClock == null) frame(now); requestAnimationFrame(loop); };
  (window.__memFrames = window.__memFrames || []).push(frame);
  window.__memTick = (ms) => { window.__memClock = ms; window.__memFrames.forEach((f) => f(ms)); };
  requestAnimationFrame(loop);
  requestAnimationFrame(() => requestAnimationFrame(() => dispatchEvent(new CustomEvent('mem:gl-ready'))));
})();

