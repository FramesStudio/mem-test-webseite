/* =====================================================================
   MEM · Neubau-Welt: „Vom Grundriss bis zum ersten Licht."
   Ein Bungalow als helles Architekturmodell auf Planpapier. Beim Scrollen
   zeichnet sich der Grundriss (leuchtende Zeichenstifte), die Wände wachsen
   aus dem Plan, graue Leerrohre laufen in den Installationszonen vom
   Zählerschrank in jeden Raum, das Kabel wird eingezogen, die Sicherungen
   klappen um und eine Energiewelle läuft durchs Haus bis in jede Dose.
   Dann Glasfaser, Netzwerk, Licht, Dach und Abend.
   Zwei Modi:
   - Seite (neubau.html): Fortschritt aus der Scrollposition (#bauphasen)
   - Tür (index.html): Fortschritt per Hover (Grundriss ↔ fertiges Haus)
   Leistung: Leitungen eines Netzes sind ein einziges Mesh, Dosen und
   Symbole sind instanziert, Schatten werden nur bei Bewegung neu
   berechnet und ohne Änderung wird gar nicht gezeichnet.
   ===================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';
import { quality } from './quality.js';

const root = document.documentElement;
const reduced = root.classList.contains('reduced');
const $ = (s, c = document) => c.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const pop = (t) => { t = clamp(t); if (t <= 0) return 0; const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const memNow = () => (window.__memClock != null ? window.__memClock : performance.now());

/* ── Konstanten zum Tunen ─────────────────────────── */
const CFG = {
  paper: '#EDF2F5',      // Planpapier (muss zu --nb-paper in worlds.css passen)
  night: '#0A1621',      // Abendhimmel im letzten Kapitel
  ink: '#2B5772',        // Tusche des Grundrisses
  wall: '#F3F7F9',       // Wände des Modells
  pipe: '#8EA1AE',       // Leerrohr (grau, gewellt)
  power: '#2F86BD',      // eingezogenes Stromkabel
  powerHot: '#C4EDFF',   // Lichtpunkt, Energiewelle und Impulse
  data: '#4FBBE6',       // Netzwerkkabel
  dataHot: '#E8FAFF',
  fiber: '#36C8F4',      // Glasfaser
  warm: '#FFC57A',       // Licht in den Räumen
  wallH: 2.75,           // Raumhöhe
  zone: 2.58,            // obere Installationszone (Strom)
  zoneData: 2.47,        // obere Installationszone (Daten)
  ceil: 2.7,             // Deckenauslässe
  bend: 0.12,            // Biegeradius der Leerrohre
  rP: 0.03, rD: 0.024,   // Rohrradien Strom / Daten
  smooth: 0.085,         // Glättung des Scrollfortschritts
  doorIdle: 0.27,        // Tür: Ruhezustand (Grundriss mit Symbolen)
  doorBuilt: 0.81,       // Tür: Zustand beim Hover (Haus fertig, Licht an)
  doorBuild: 0.27,       // Tür: Fortschritt pro Sekunde beim Aufbauen (~2 s)
  doorUnbuild: 0.6,      // … beim Zurückfallen in den Grundriss
  introDur: 2.8,         // Sekunden, bis sich der Grundriss gezeichnet hat
};

/* ── Grundriss: Bungalow 12 × 9 m ─────────────────────
   Wand: [Achse, Lage, von, bis, Dicke, Öffnungen [von, bis, Brüstung, Sturz], Aufschlagrichtung der Türen] */
const WH = CFG.wallH, T = 0.3, t = 0.12;
const WIN = [0.9, 2.3], DOOR = [0, 2.1];
const WALLS = [
  ['x', -4.35, -6, 6, T, [[-4.8, -3.0, ...WIN], [-0.9, 0.1, 1.4, 2.3], [2.6, 4.4, ...WIN]], 1],
  ['x', 4.35, -6, 6, T, [[-5.2, -4.1, ...WIN], [-2.7, -1.7, ...DOOR], [0.0, 5.0, 0, 2.45]], -1],
  ['z', -5.85, -4.2, 4.2, T, [[-3.2, -1.8, ...WIN], [2.6, 3.6, ...WIN]], 1],
  ['z', 5.85, -4.2, 4.2, T, [[-3.3, -1.7, ...WIN], [0.6, 2.8, 0.45, 2.45]], -1],
  ['x', -0.5, -5.7, 5.7, t, [[-3.3, -2.5, ...DOOR], [-1.8, -1.0, ...DOOR], [1.6, 2.4, ...DOOR]], -1],
  ['z', -2.0, -4.2, -0.56, t, [], 1],
  ['z', 1.0, -4.2, -0.56, t, [], 1],
  ['z', -3.6, -0.44, 4.2, t, [[0.2, 1.0, ...DOOR], [2.6, 3.4, ...DOOR]], -1],
  ['x', 1.9, -5.7, -3.66, t, [], 1],
  ['z', -0.8, -0.44, 4.2, t, [[0.4, 2.6, 0, 2.3]], 1],
];
const ROOMS = [['Wohnen · Essen · Kochen', 2.5, 2.05], ['Schlafen', -3.9, -2.4], ['Bad', -0.5, -2.4], ['Kind', 3.4, -2.4], ['HWR', -4.65, 0.55], ['Arbeiten', -4.65, 3.05], ['Flur', -2.2, 1.7]];

/* ── Elektro ──
   Jede Trasse hat ihre eigene Steigleitung aus dem Zählerschrank, alle laufen mit Abstand
   nebeneinander in der oberen Installationszone. Abgang: [x, Höhe, z, Normale, Art]
   Art: o = Steckdose, s = Schalter/KNX-Taster, d = Netzwerkdose */
const Z = CFG.zone, ZD = CFG.zoneData, CL = CFG.ceil, ZT = 1.87;
const POWER = [
  { pts: [[-5.63, ZT, 0.52], [-5.63, Z, 0.52], [-5.63, Z, -4.15], [-2.25, Z, -4.15]], drops: [[-5.665, 0.3, -1.25, 'x+', 'o'], [-5.665, 0.3, -3.7, 'x+', 'o'], [-2.6, 0.3, -4.165, 'z+', 'o']] },
  { pts: [[-5.63, ZT, 0.98], [-5.63, Z, 0.98], [-5.63, Z, 4.15], [-0.3, Z, 4.15]], drops: [[-5.665, 0.3, 1.55, 'x+', 'o'], [-5.665, 0.3, 2.25, 'x+', 'o'], [-3.9, 0.3, 4.165, 'z-', 'o'], [-1.45, 1.05, 4.165, 'z-', 's'], [-0.45, 0.3, 4.165, 'z-', 'o']] },
  { pts: [[-5.56, ZT, 0.67], [-5.56, Z, 0.67], [-5.56, Z, -0.62], [5.4, Z, -0.62]], drops: [[-3.45, 1.05, -0.595, 'z-', 's'], [-0.85, 1.05, -0.595, 'z-', 's'], [0.35, 1.1, -0.595, 'z-', 'o'], [1.45, 1.05, -0.595, 'z-', 's'], [4.6, 0.3, -0.595, 'z-', 'o']] },
  { pts: [[-5.5, ZT, 0.83], [-5.5, Z, 0.83], [-5.5, Z, -0.38], [5.64, Z, -0.38], [5.64, Z, 3.9]], drops: [[-2.35, 1.05, -0.405, 'z+', 's'], [2.9, 1.1, -0.405, 'z+', 'o'], [3.7, 1.1, -0.405, 'z+', 'o'], [4.5, 1.1, -0.405, 'z+', 'o'], [5.665, 0.3, 0.35, 'x-', 'o'], [5.665, 0.3, 3.3, 'x-', 'o']] },
  // Deckenauslässe
  { from: 0, pts: [[-3.9, Z, -4.15], [-3.9, CL, -4.15], [-3.9, CL, -2.4]], light: [[-3.9, -2.4]] },
  { from: 2, pts: [[-0.5, Z, -0.62], [-0.5, CL, -0.62], [-0.5, CL, -2.4]], light: [[-0.5, -2.4]] },
  { from: 2, pts: [[3.4, Z, -0.62], [3.4, CL, -0.62], [3.4, CL, -2.4]], light: [[3.4, -2.4]] },
  { from: 1, pts: [[-5.63, Z, 1.05], [-5.63, CL, 1.05], [-4.65, CL, 1.05]], light: [[-4.65, 1.05]] },
  { from: 1, pts: [[-5.63, Z, 3.05], [-5.63, CL, 3.05], [-4.65, CL, 3.05]], light: [[-4.65, 3.05]] },
  { from: 3, pts: [[-2.2, Z, -0.38], [-2.2, CL, -0.38], [-2.2, CL, 3.0]], light: [[-2.2, 0.9], [-2.2, 3.0]] },
  { from: 3, pts: [[1.4, Z, -0.38], [1.4, CL, -0.38], [1.4, CL, 3.25]], light: [[1.4, 1.2], [1.4, 3.2]] },
  { from: 3, pts: [[4.2, Z, -0.38], [4.2, CL, -0.38], [4.2, CL, 3.25]], light: [[4.2, 1.2], [4.2, 3.2]] },
];
const NSX = -4.7;
const DATA = [
  { pts: [[NSX, 1.88, -0.3], [NSX, ZD, -0.3]] },
  { from: 0, pts: [[NSX, ZD, -0.3], [-5.42, ZD, -0.3], [-5.42, ZD, 2.05]], drops: [[-5.665, 0.3, 2.05, 'x+', 'd']] },
  { from: 0, pts: [[NSX, ZD, -0.3], [5.5, ZD, -0.3], [5.5, ZD, 3.7]], drops: [[5.665, 0.3, 3.7, 'x-', 'd'], [-0.55, 0.3, -0.405, 'z+', 'd']] },
  { from: 0, pts: [[NSX, ZD, -0.3], [NSX, ZD, -0.7], [4.3, ZD, -0.7]], drops: [[4.3, 0.3, -0.595, 'z-', 'd']] },
  { from: 3, pts: [[NSX, ZD, -0.7], [-5.42, ZD, -0.7], [-5.42, ZD, -1.0]], drops: [[-5.665, 0.3, -1.0, 'x+', 'd']] },
];
// Glasfaser: von der Straße, außen am Sockel hoch, durch die Wand in den Hauswirtschaftsraum, zum Netzwerkschrank
const FIBER = [[-12, -0.2, 0.05], [-6.42, -0.2, 0.05], [-6.42, 0.36, 0.05], [-5.3, 0.36, 0.05], [-5.3, 0.36, -0.3], [-4.86, 0.36, -0.3], [-4.86, 1.36, -0.3]];

/* ── Shader ── */
const CABLE_VS = /* glsl */`
attribute float aT; attribute float aS;
uniform float uInflate;
varying float vT; varying float vS; varying vec3 vN; varying vec3 vW;
void main(){
  vT = aT; vS = aS;
  vec4 w = modelMatrix * vec4(position + normal * uInflate, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
// Leerrohr (grau, gewellt) → eingezogenes Kabel → Energiewelle → Impulse
const CABLE_FS = /* glsl */`
uniform vec3 uPipe; uniform vec3 uCol; uniform vec3 uHot;
uniform float uLay; uniform float uPull; uniform float uWave; uniform float uTime; uniform float uFlow; uniform float uGlow; uniform float uRib; uniform float uDash;
varying float vT; varying float vS; varying vec3 vN; varying vec3 vW;
void main(){
  if (vT > uLay) discard;
  bool front = gl_FrontFacing;
  vec3 N = normalize(vN); if (!front) N = -N;
  vec3 Vd = normalize(cameraPosition - vW);
  float diff = 0.58 + 0.42 * max(dot(N, normalize(vec3(-0.35, 1.0, 0.45))), 0.0);
  float rim = pow(1.0 - clamp(abs(dot(N, Vd)), 0.0, 1.0), 2.2);
  float rib = 0.5 + 0.5 * sin(vS * uRib);
  float pulled = step(vT, uPull);
  vec3 pipe = uPipe * diff * (0.8 + 0.2 * rib) + vec3(rim * 0.14);
  vec3 cable = uCol * diff * (0.9 + 0.1 * rib) * (1.0 + uGlow * 0.9) + uCol * rim * 0.45;
  if (uDash > 0.5) cable *= 0.84 + 0.16 * step(0.5, fract(vS * 2.5));
  vec3 c = mix(pipe, cable, pulled);
  float layHead = (1.0 - smoothstep(0.0, 0.01, uLay - vT)) * step(uLay, 0.999);
  float pullHead = (1.0 - smoothstep(0.0, 0.035, uPull - vT)) * pulled * step(uPull, 0.999);
  float wave = exp(-pow((vT - uWave) * 22.0, 2.0)) * step(0.0005, uWave) * pulled;
  float pulse = pow(fract(vT * 7.0 - uTime * 0.42), 14.0) * uFlow * pulled;
  c = mix(c, vec3(1.0), layHead * 0.3);
  c = mix(c, uHot, clamp(pullHead * 1.1 + wave * 1.25 + pulse * 0.8, 0.0, 1.0));
  if (!front) c *= 0.42;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;
// Weicher Schein um eingezogene Kabel (Fresnel), vor allem am Abend sichtbar
const HALO_FS = /* glsl */`
uniform vec3 uCol; uniform float uA; uniform float uPull; uniform float uLay;
varying float vT; varying float vS; varying vec3 vN; varying vec3 vW;
void main(){
  if (vT > uPull || vT > uLay) discard;
  vec3 Vd = normalize(cameraPosition - vW);
  float f = pow(1.0 - clamp(abs(dot(normalize(vN), Vd)), 0.0, 1.0), 1.5);
  gl_FragColor = vec4(uCol, f * uA);
  #include <colorspace_fragment>
}
`;
// Funken, Zeichenstifte, Kontaktblitze: ein Punkte-Mesh für alles
const SPARK_VS = /* glsl */`
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
uniform float uScale;
varying float vA; varying vec3 vC;
void main(){
  vA = aAlpha; vC = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 256.0);
  gl_Position = projectionMatrix * mv;
}
`;
const SPARK_FS = /* glsl */`
varying float vA; varying vec3 vC;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float g = pow(1.0 - d, 1.8);
  vec3 c = mix(vC, vec3(1.0), pow(1.0 - d, 7.0) * 0.85);
  gl_FragColor = vec4(c, g * vA);
  #include <colorspace_fragment>
}
`;
const GROUND_VS = /* glsl */`
varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const GROUND_FS = /* glsl */`
uniform vec3 uBg; uniform vec3 uLine; uniform float uLineA; uniform float uFar;
varying vec3 vW;
float grid(vec2 g){ vec2 f = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-4)); return 1.0 - min(min(f.x, f.y), 1.0); }
void main(){
  vec2 p = vW.xz;
  float l1 = grid(p * 2.0) * 0.32 + grid(p) * 0.55 + grid(p / 5.0) * 1.0;
  float d = length(vW - cameraPosition);
  float fade = 1.0 - smoothstep(uFar * 0.35, uFar, d);
  vec3 c = mix(uBg, uLine, clamp(l1 * uLineA * fade, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;
const CONE_VS = /* glsl */`
varying float vY;
void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const CONE_FS = /* glsl */`
uniform vec3 uCol; uniform float uA;
varying float vY;
void main(){ float a = pow(vY, 1.6) * uA; gl_FragColor = vec4(uCol, a);
  #include <colorspace_fragment>
}
`;

function radialTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}

/* ── Rohr-Geometrie: gerundete Biegungen, Parallel-Transport (kein Verdrehen), geschlossene Enden ── */
function roundPath(pts, rb) {
  const out = [];
  const push = (p) => { if (!out.length || out[out.length - 1].distanceToSquared(p) > 1e-10) out.push(p.clone()); };
  push(pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d1 = new THREE.Vector3().subVectors(b, a), d2 = new THREE.Vector3().subVectors(c, b);
    const l1 = d1.length(), l2 = d2.length(); d1.normalize(); d2.normalize();
    const r = Math.min(rb, l1 * 0.45, l2 * 0.45);
    if (d1.dot(d2) > 0.9995 || r < 1e-3) { push(b); continue; }
    const p0 = b.clone().addScaledVector(d1, -r), p2 = b.clone().addScaledVector(d2, r);
    push(p0);
    const n = 9;
    for (let k = 1; k < n; k++) { const s = k / n, u = 1 - s; push(new THREE.Vector3(u * u * p0.x + 2 * u * s * b.x + s * s * p2.x, u * u * p0.y + 2 * u * s * b.y + s * s * p2.y, u * u * p0.z + 2 * u * s * b.z + s * s * p2.z)); }
    push(p2);
  }
  push(pts[pts.length - 1]);
  return out;
}
function makeBuilder() { return { pos: [], nor: [], t: [], s: [], idx: [] }; }
function addTube(B, pts, r, t0, t1, radial = 10) {
  const n = pts.length; if (n < 2) return null;
  const S = new Float32Array(n);
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + pts[i].distanceTo(pts[i - 1]);
  const L = S[n - 1] || 1;
  const Tg = [], Nm = [], Bn = [];
  for (let i = 0; i < n; i++) Tg.push(new THREE.Vector3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize());
  const ref = Math.abs(Tg[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  Nm.push(new THREE.Vector3().crossVectors(Tg[0], ref).normalize());
  const ax = new THREE.Vector3();
  for (let i = 1; i < n; i++) {
    const nv = Nm[i - 1].clone(); ax.crossVectors(Tg[i - 1], Tg[i]); const l = ax.length();
    if (l > 1e-6) nv.applyAxisAngle(ax.divideScalar(l), Math.acos(clamp(Tg[i - 1].dot(Tg[i]), -1, 1)));
    nv.addScaledVector(Tg[i], -nv.dot(Tg[i])).normalize();
    Nm.push(nv);
  }
  for (let i = 0; i < n; i++) Bn.push(new THREE.Vector3().crossVectors(Tg[i], Nm[i]).normalize());
  const base = B.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const tt = t0 + (S[i] / L) * (t1 - t0);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const nx = Nm[i].x * ca + Bn[i].x * sa, ny = Nm[i].y * ca + Bn[i].y * sa, nz = Nm[i].z * ca + Bn[i].z * sa;
      B.pos.push(pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r); B.nor.push(nx, ny, nz); B.t.push(tt); B.s.push(S[i]);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = base + i * radial + j, b = base + i * radial + ((j + 1) % radial), c = base + (i + 1) * radial + j, d = base + (i + 1) * radial + ((j + 1) % radial);
    B.idx.push(a, b, c, b, d, c);
  }
  addCap(B, pts[0], Tg[0].clone().negate(), Nm[0], Bn[0], r, t0, 0, radial);
  addCap(B, pts[n - 1], Tg[n - 1], Nm[n - 1], Bn[n - 1], r, t1, S[n - 1], radial);
  return { pts, S, L, t0, t1 };
}
function addCap(B, c, dir, nA, nB, r, tt, s, radial) {
  const base = B.pos.length / 3, rings = 3;
  for (let k = 0; k <= rings; k++) {
    const phi = (k / rings) * Math.PI / 2, cr = Math.cos(phi), sr = Math.sin(phi);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const nx = (nA.x * ca + nB.x * sa) * cr + dir.x * sr, ny = (nA.y * ca + nB.y * sa) * cr + dir.y * sr, nz = (nA.z * ca + nB.z * sa) * cr + dir.z * sr;
      B.pos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r); B.nor.push(nx, ny, nz); B.t.push(tt); B.s.push(s);
    }
  }
  const P = (i) => V(B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]), Nn = (i) => V(B.nor[i * 3], B.nor[i * 3 + 1], B.nor[i * 3 + 2]);
  for (let k = 0; k < rings; k++) for (let j = 0; j < radial; j++) {
    const a = base + k * radial + j, b = base + k * radial + ((j + 1) % radial), cc = base + (k + 1) * radial + j, d = base + (k + 1) * radial + ((j + 1) % radial);
    [[a, b, cc], [b, d, cc]].forEach(([i0, i1, i2]) => {
      const fn = new THREE.Vector3().subVectors(P(i1), P(i0)).cross(new THREE.Vector3().subVectors(P(i2), P(i0)));
      if (fn.lengthSq() < 1e-14) return;
      if (fn.dot(Nn(i0).add(Nn(i1)).add(Nn(i2))) < 0) B.idx.push(i0, i2, i1); else B.idx.push(i0, i1, i2);
    });
  }
}
function finishGeo(B) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(B.t, 1));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(B.s, 1));
  g.setIndex(B.idx); g.computeBoundingSphere();
  return g;
}
// Punkt auf einem Pfad bei Länge l
function pointAt(rec, l, out) {
  const S = rec.S, n = S.length;
  if (l <= 0) return out.copy(rec.pts[0]);
  if (l >= S[n - 1]) return out.copy(rec.pts[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= l) lo = m; else hi = m; }
  const f = (l - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
  return out.lerpVectors(rec.pts[lo], rec.pts[hi], f);
}

/* ============================ Szene ============================ */
export function createNeubau(canvas, opts = {}) {
  if (!canvas) return null;
  const door = opts.door || null;            // Element der Tür (Startseite)
  const pin = opts.section || null;          // #bauphasen (Neubau-Seite)
  const tagHost = opts.tags || null;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  quality.register(renderer);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // nur neu berechnen, wenn sich etwas bewegt

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  const C = (h) => new THREE.Color(h);
  const PAPER = C(CFG.paper), NIGHT = C(CFG.night), INK = C(CFG.ink), WALL = C(CFG.wall), BLACK = C('#000000');
  const bg = PAPER.clone();
  scene.background = bg;

  // Licht: helles Atelier, später Abend
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9e4ec, 1.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(-9, 16, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const HEMI_DAY = C('#ffffff'), HEMI_NIGHT = C('#6f8fb0'), SUN_DAY = C('#ffffff'), SUN_NIGHT = C('#9cb8d8');
  const GROUND_DAY = C('#d9e4ec'), GROUND_NIGHT = C('#0b1824'), LINE_DAY = C('#9FB7C7'), LINE_NIGHT = C('#2A4558');
  const PLINTH_DAY = C('#F8FBFC'), PLINTH_NIGHT = C('#9fb2c0'), DISP_OFF = C('#1B3A4F'), DISP_ON = C('#8FD3F5'), EDGE_X = C('#7FB3D6');

  // Planpapier mit Raster, Schatten als eigene Ebene darüber
  const groundU = { uBg: { value: PAPER.clone() }, uLine: { value: LINE_DAY.clone() }, uLineA: { value: 0.55 }, uFar: { value: 46 } };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShaderMaterial({ uniforms: groundU, vertexShader: GROUND_VS, fragmentShader: GROUND_FS }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.245; scene.add(ground);
  const shadowMat = new THREE.ShadowMaterial({ color: 0x0e2638, opacity: 0.12 });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.y = -0.24; shadowPlane.receiveShadow = true; scene.add(shadowPlane);

  // Sockel (Bodenplatte des Modells)
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xF8FBFC, roughness: 0.95, emissive: 0xffffff, emissiveIntensity: 0.32 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.24, 9.5), plinthMat);
  plinth.position.y = -0.12; plinth.receiveShadow = true; plinth.castShadow = true; scene.add(plinth);
  plinth.add(new THREE.LineSegments(new THREE.EdgesGeometry(plinth.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.22 })));

  /* ── Wände ── */
  const house = new THREE.Group(); scene.add(house);
  const wallsG = new THREE.Group(); house.add(wallsG);
  const wallMat = new THREE.MeshStandardMaterial({ color: WALL.clone(), roughness: 0.9, emissive: INK.clone() });
  const edgeMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xBCD2DE, roughness: 0.15, transparent: true, opacity: 0.28, emissive: C(CFG.warm), emissiveIntensity: 0, depthWrite: false });
  const pieces = [], lintels = [], glasses = [], doorArcs = [], boxesAABB = [];
  const arcMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0 });
  WALLS.forEach(([ax, c, a, b, th, ops, swing]) => {
    const parts = [];
    let cur = a;
    ops.slice().sort((p, q) => p[0] - q[0]).forEach(([o0, o1, lo, hi]) => {
      if (o0 > cur) parts.push({ a: cur, b: o0, y0: 0, y1: WH, th, kind: 'wall' });
      const isDoor = lo === 0 && hi <= 2.1, isWin = th === T && !isDoor;
      if (lo > 0) parts.push({ a: o0, b: o1, y0: 0, y1: lo, th: th * 0.42, kind: 'sill' });
      parts.push({ a: o0, b: o1, y0: hi, y1: WH, th, kind: 'lintel' });
      if (isWin) parts.push({ a: o0, b: o1, y0: lo, y1: hi, th: 0.03, kind: 'glass' });
      if (isDoor) doorArcs.push({ ax, c, a: o0, b: o1, th, swing });
      cur = o1;
    });
    if (b > cur) parts.push({ a: cur, b, y0: 0, y1: WH, th, kind: 'wall' });
    parts.forEach((p) => {
      const len = p.b - p.a, h = p.y1 - p.y0;
      const geo = new THREE.BoxGeometry(len, h, p.th); geo.translate(len / 2, h / 2, 0);
      const m = new THREE.Mesh(geo, p.kind === 'glass' ? glassMat : wallMat);
      const dir = ax === 'x' ? V(1, 0, 0) : V(0, 0, 1);
      if (ax === 'x') m.position.set(p.a, p.y0, c); else { m.rotation.y = -Math.PI / 2; m.position.set(c, p.y0, p.a); }
      if (p.kind !== 'glass') {
        m.castShadow = true; m.receiveShadow = true;
        m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
        // Hülle für die Erkennung von Wanddurchführungen
        const h2 = p.th / 2;
        boxesAABB.push(ax === 'x' ? { min: V(p.a, p.y0, c - h2), max: V(p.b, p.y1, c + h2) } : { min: V(c - h2, p.y0, p.a), max: V(c + h2, p.y1, p.b) });
      }
      wallsG.add(m);
      const rec = { m, kind: p.kind, d: 0, start: m.position.clone(), dir, len };
      if (p.kind === 'lintel') lintels.push(rec); else if (p.kind === 'glass') glasses.push(rec); else pieces.push(rec);
    });
  });
  // Reihenfolge beim Zeichnen: außen zuerst, dann innen
  pieces.forEach((p, i) => { p.d = (i / pieces.length) * 0.62; });

  // Türanschläge (Viertelkreis + Türblatt) im Grundriss
  doorArcs.forEach(({ ax, c, a, b, th, swing }) => {
    const r = b - a, n = 18, pts = [];
    const off = (swing * th) / 2;
    const P = (u, w) => (ax === 'x' ? V(u, 0.012, c + w) : V(c + w, 0.012, u));
    pts.push(P(a, off)); pts.push(P(a, off + swing * r));
    for (let i = 0; i <= n; i++) { const ang = (i / n) * Math.PI / 2; pts.push(P(a + Math.sin(ang) * r, off + swing * Math.cos(ang) * r)); }
    house.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), arcMat));
  });

  // Maßketten
  const dimMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0 });
  const dimPts = [];
  const dimLine = (x0, z0, x1, z1, tx, tz) => { dimPts.push(V(x0, 0.01, z0), V(x1, 0.01, z1)); [[x0, z0], [x1, z1]].forEach(([x, z]) => { dimPts.push(V(x - tx * 0.18, 0.01, z - tz * 0.18), V(x + tx * 0.18, 0.01, z + tz * 0.18)); }); };
  dimLine(-6, 5.55, 6, 5.55, 0.5, 0.5); dimLine(-7.05, -4.5, -7.05, 4.5, 0.5, 0.5);
  const dims = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(dimPts), dimMat); dims.position.y = -0.23; scene.add(dims);

  /* ── Leitungen: ein Mesh je Netz ── */
  const toV = (p) => V(p[0], p[1], p[2]);
  const pathLen = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); return L; };
  const proj = (pts, q, out) => {
    let best = Infinity, dist = 0, acc = 0;
    const ab = new THREE.Vector3(), aq = new THREE.Vector3(), pr = new THREE.Vector3();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]; ab.subVectors(b, a); const L = ab.length();
      const k = L > 0 ? clamp(aq.subVectors(q, a).dot(ab) / (L * L)) : 0;
      pr.copy(a).addScaledVector(ab, k); const d = pr.distanceToSquared(q);
      if (d < best) { best = d; dist = acc + k * L; if (out) out.copy(pr); }
      acc += L;
    }
    return dist;
  };
  const NORM = { 'x+': V(1, 0, 0), 'x-': V(-1, 0, 0), 'z+': V(0, 0, 1), 'z-': V(0, 0, -1) };
  const paths = [], boxes = [], grommets = [], lights = [], knx = [];

  // Wanddurchführungen: wo ein gerades Stück eine Wand ganz durchquert, sitzt vorn und hinten ein Ring
  function findGrommets(raw, s0, total, net, r) {
    let acc = 0;
    for (let i = 1; i < raw.length; i++) {
      const a = raw[i - 1], b = raw[i], d = new THREE.Vector3().subVectors(b, a), L = d.length();
      if (L < 1e-4) continue;
      boxesAABB.forEach((bx) => {
        let t0 = 0, t1 = 1;
        for (const k of ['x', 'y', 'z']) {
          if (Math.abs(d[k]) < 1e-9) { if (a[k] < bx.min[k] || a[k] > bx.max[k]) { t0 = 2; break; } continue; }
          let ta = (bx.min[k] - a[k]) / d[k], tb = (bx.max[k] - a[k]) / d[k];
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        }
        if (t0 > 0.0001 && t1 < 0.9999 && t1 > t0) {
          const dir = d.clone().normalize();
          [t0, t1].forEach((tt) => grommets.push({ p: a.clone().addScaledVector(d, tt), dir, t: (s0 + acc + tt * L) / total, net, r }));
        }
      });
      acc += L;
    }
  }

  function buildNet(defs, net, r) {
    const nodes = defs.map((d) => ({ ...d, P: d.pts.map(toV) }));
    nodes.forEach((n) => { n.s = n.from == null ? 0 : nodes[n.from].s + proj(nodes[n.from].P, n.P[0]); n.L = pathLen(n.P); });
    // Abgänge vorbereiten: vom Pfad (ggf. kurzer Versatz zur Wand) senkrecht zur Dose
    const drops = [];
    nodes.forEach((n) => (n.drops || []).forEach(([x, y, z, nk, k]) => {
      const nv = NORM[nk], q = V(x, n.P[n.P.length - 1].y, z), top = new THREE.Vector3();
      const s0 = n.s + proj(n.P, q, top);
      const wall = V(x + nv.x * 0.012, top.y, z + nv.z * 0.012);
      const raw = [top];
      if (Math.hypot(wall.x - top.x, wall.z - top.z) > 0.03) raw.push(wall.clone());
      raw.push(V(wall.x, y + (y < top.y ? 0.05 : -0.05), wall.z));
      drops.push({ raw, s0, L: pathLen(raw), x, y, z, nv, k });
    }));
    let total = 0;
    nodes.forEach((n) => { total = Math.max(total, n.s + n.L); });
    drops.forEach((d) => { total = Math.max(total, d.s0 + d.L); });
    const B = makeBuilder();
    nodes.forEach((n) => {
      const rec = addTube(B, roundPath(n.P, CFG.bend), r, n.s / total, (n.s + n.L) / total);
      if (rec) { rec.net = net; paths.push(rec); }
      findGrommets(n.P, n.s, total, net, r);
      (n.light || []).forEach(([x, z]) => lights.push({ x, z }));
    });
    drops.forEach((d) => {
      const t0 = d.s0 / total, t1 = (d.s0 + d.L) / total;
      const rec = addTube(B, roundPath(d.raw, CFG.bend * 0.6), r * 0.92, t0, t1);
      if (rec) { rec.net = net; paths.push(rec); }
      const pos = V(d.x + d.nv.x * 0.012, d.y, d.z + d.nv.z * 0.012);
      boxes.push({ pos, n: d.nv, kind: d.k, t: t1, net });
      if (d.k === 's') knx.push({ pos: V(d.x + d.nv.x * 0.05, d.y + 0.026, d.z + d.nv.z * 0.05) });
    });
    return finishGeo(B);
  }
  const pipeU = (col, hot, dash) => ({ uPipe: { value: C(CFG.pipe) }, uCol: { value: C(col) }, uHot: { value: C(hot) }, uLay: { value: 0 }, uPull: { value: 0 }, uWave: { value: 0 }, uTime: { value: 0 }, uFlow: { value: 0 }, uGlow: { value: 0 }, uRib: { value: 92 }, uDash: { value: dash }, uInflate: { value: 0 } });
  const powerU = pipeU(CFG.power, CFG.powerHot, 0), dataU = pipeU(CFG.data, CFG.dataHot, 1), fiberU = pipeU(CFG.fiber, '#F0FCFF', 0);
  fiberU.uPipe.value = C(CFG.fiber); fiberU.uRib.value = 0;
  const cableMat = (u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: CABLE_VS, fragmentShader: CABLE_FS, side: THREE.DoubleSide });
  const haloMat = (u, col) => new THREE.ShaderMaterial({ uniforms: { uCol: { value: C(col) }, uA: { value: 0 }, uPull: u.uPull, uLay: u.uLay, uInflate: { value: 0.02 } }, vertexShader: CABLE_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false });
  const powerGeo = buildNet(POWER, 'power', CFG.rP);
  const dataGeo = buildNet(DATA, 'data', CFG.rD);
  const fB = makeBuilder(), fRec = addTube(fB, roundPath(FIBER.map(toV), 0.16), 0.024, 0, 1); fRec.net = 'fiber'; paths.push(fRec);
  findGrommets(FIBER.map(toV), 0, pathLen(FIBER.map(toV)), 'fiber', 0.024);
  const fiberGeo = finishGeo(fB);
  const powerMesh = new THREE.Mesh(powerGeo, cableMat(powerU)), dataMesh = new THREE.Mesh(dataGeo, cableMat(dataU)), fiberMesh = new THREE.Mesh(fiberGeo, cableMat(fiberU));
  const powerHalo = new THREE.Mesh(powerGeo, haloMat(powerU, '#8FD3F5')), dataHalo = new THREE.Mesh(dataGeo, haloMat(dataU, '#B5ECFF')), fiberHalo = new THREE.Mesh(fiberGeo, haloMat(fiberU, '#9FE7FF'));
  [powerHalo, dataHalo, fiberHalo].forEach((m) => { m.renderOrder = 6; });
  house.add(powerMesh, dataMesh, fiberMesh, powerHalo, dataHalo, fiberHalo);

  // Ringe an den Wanddurchführungen (instanziert)
  const gromGeo = new THREE.TorusGeometry(1, 0.32, 8, 22);
  const gromMesh = new THREE.InstancedMesh(gromGeo, new THREE.MeshStandardMaterial({ color: 0x7F93A1, roughness: 0.5, metalness: 0.2 }), Math.max(1, grommets.length));
  gromMesh.count = grommets.length; house.add(gromMesh);
  const Zax = V(0, 0, 1), Yax = V(0, 1, 0), q4 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), sc3 = new THREE.Vector3(), p3 = new THREE.Vector3();
  grommets.forEach((g) => { g.q = new THREE.Quaternion().setFromUnitVectors(Zax, g.dir); g.s = -1; });

  // Unterputzdosen und Abdeckungen (instanziert)
  const boxGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.05, 16);
  const plateGeo = new THREE.BoxGeometry(0.088, 0.088, 0.012);
  const boxMesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), boxes.length);
  const plateMesh = new THREE.InstancedMesh(plateGeo, new THREE.MeshStandardMaterial({ color: 0xFBFCFD, roughness: 0.45 }), boxes.length);
  const COL_BOX_P = C('#3C8EC0'), COL_BOX_D = C('#4FBBE6');
  boxes.forEach((b, i) => { b.qBox = new THREE.Quaternion().setFromUnitVectors(Yax, b.n); b.qPlate = new THREE.Quaternion().setFromUnitVectors(Zax, b.n); b.sb = -1; b.sp = -1; boxMesh.setColorAt(i, b.net === 'data' ? COL_BOX_D : COL_BOX_P); });
  boxMesh.instanceColor.needsUpdate = true; house.add(boxMesh, plateMesh);

  // Symbole im Grundriss (instanziert je Art)
  const symDefs = { o: new THREE.RingGeometry(0.05, 0.085, 24), s: new THREE.PlaneGeometry(0.12, 0.12), d: new THREE.CircleGeometry(0.095, 3) };
  const symMatP = new THREE.MeshBasicMaterial({ color: C(CFG.power), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const symMatD = new THREE.MeshBasicMaterial({ color: C('#3E9CC7'), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const symMesh = {}, symList = { o: [], s: [], d: [] };
  boxes.forEach((b) => symList[b.kind].push(b));
  Object.keys(symDefs).forEach((k) => {
    const g = symDefs[k].clone(); g.rotateX(-Math.PI / 2);
    const m = new THREE.InstancedMesh(g, k === 'd' ? symMatD : symMatP, Math.max(1, symList[k].length)); m.count = symList[k].length; m.renderOrder = 2;
    symMesh[k] = m; house.add(m);
  });
  let lastSym = -1;

  // KNX-Taster: kleine blaue LED
  const ledGeo = new THREE.SphereGeometry(0.012, 8, 6);
  const ledMat = new THREE.MeshBasicMaterial({ color: C('#5FC0F0'), toneMapped: false, transparent: true, opacity: 0 });
  const knxMesh = new THREE.InstancedMesh(ledGeo, ledMat, Math.max(1, knx.length)); knxMesh.count = knx.length;
  knx.forEach((k, i) => { m4.makeTranslation(k.pos.x, k.pos.y, k.pos.z); knxMesh.setMatrixAt(i, m4); }); house.add(knxMesh);

  /* ── Zählerschrank ── */
  const ZSZ = 0.75;
  const zs = new THREE.Group(); zs.position.set(-5.7, 0, ZSZ); house.add(zs);
  const metal = new THREE.MeshStandardMaterial({ color: 0xE6ECEF, roughness: 0.45, metalness: 0.25 });
  const inner = new THREE.MeshStandardMaterial({ color: 0xCCD6DC, roughness: 0.7 });
  const modMat = new THREE.MeshStandardMaterial({ color: 0xF9FBFC, roughness: 0.5 });
  const zsBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.32, 0.82), metal); zsBody.position.set(0.11, 1.2, 0); zsBody.castShadow = true; zs.add(zsBody);
  zsBody.add(new THREE.LineSegments(new THREE.EdgesGeometry(zsBody.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.35 })));
  const zsBack = new THREE.Mesh(new THREE.BoxGeometry(0.005, 1.22, 0.74), inner); zsBack.position.set(0.222, 1.2, 0); zs.add(zsBack);
  const zsLedMat = new THREE.MeshBasicMaterial({ color: C('#5FC0F0'), toneMapped: false, transparent: true, opacity: 0 });
  const levers = [], ledPos = [];
  [0.72, 0.98, 1.24].forEach((y, row) => {
    let zc = -0.33;
    const mods = row === 0 ? [0.14, 0.14, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07] : [0.14, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07];
    mods.forEach((w) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, w - 0.006), modMat); m.position.set(0.215, y, zc + w / 2); zs.add(m);
      levers.push({ x: 0.24, y: y - 0.012, z: zc + w / 2, w });
      ledPos.push(V(0.243, y + 0.034, zc + w / 2 + (w > 0.1 ? 0.035 : 0)));
      zc += w;
    });
  });
  const leverGeo = new THREE.BoxGeometry(0.034, 0.012, 0.018); leverGeo.translate(0.017, 0, 0);
  const leverMesh = new THREE.InstancedMesh(leverGeo, new THREE.MeshStandardMaterial({ color: 0x2F5C78, roughness: 0.5 }), levers.length); zs.add(leverMesh);
  const zsLedMesh = new THREE.InstancedMesh(ledGeo, zsLedMat, ledPos.length);
  ledPos.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); zsLedMesh.setMatrixAt(i, m4); }); zs.add(zsLedMesh);
  let lastLever = -1;
  // Zähler oben mit Display
  const meter = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.2), modMat); meter.position.set(0.21, 1.56, -0.18); zs.add(meter);
  const dispMat = new THREE.MeshBasicMaterial({ color: DISP_OFF.clone(), toneMapped: false });
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), dispMat); disp.rotation.y = Math.PI / 2; disp.position.set(0.241, 1.6, -0.18); zs.add(disp);
  const meter2 = meter.clone(); meter2.position.z = 0.12; zs.add(meter2);
  const disp2 = disp.clone(); disp2.position.z = 0.12; zs.add(disp2);
  // Tür mit Scharnier an der Südkante
  const zsHinge = new THREE.Group(); zsHinge.position.set(0.225, 1.2, 0.41); zs.add(zsHinge);
  const zsDoor = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.3, 0.81), metal); zsDoor.position.set(0.009, 0, -0.405); zsDoor.castShadow = true; zsHinge.add(zsDoor);
  zsDoor.add(new THREE.LineSegments(new THREE.EdgesGeometry(zsDoor.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.35 })));
  const zsGlow = new THREE.PointLight(0x8FD3F5, 0, 2.6, 2); zsGlow.position.set(0.7, 1.2, 0); zs.add(zsGlow);
  const ZS_FRONT = V(-5.42, 1.2, ZSZ);

  /* ── Netzwerkschrank ── */
  const nsG = new THREE.Group(); nsG.position.set(NSX, 0, -0.44); house.add(nsG);
  const nsMat = new THREE.MeshStandardMaterial({ color: 0x55697A, roughness: 0.55, metalness: 0.2 });
  const nsBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.24), nsMat); nsBody.position.set(0, 1.62, 0.12); nsBody.castShadow = true; nsG.add(nsBody);
  const nsLedMat = new THREE.MeshBasicMaterial({ color: C('#7FE0B5'), toneMapped: false, transparent: true, opacity: 0 });
  const nsLed = new THREE.InstancedMesh(ledGeo, nsLedMat, 8);
  for (let i = 0; i < 8; i++) { m4.makeTranslation(-0.19 + i * 0.054, 1.66, 0.245); nsLed.setMatrixAt(i, m4); } nsG.add(nsLed);
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.01), new THREE.MeshStandardMaterial({ color: 0x1C252C })); patch.position.set(0, 1.56, 0.242); nsG.add(patch);
  const NS_FRONT = V(NSX, 1.62, -0.18);

  /* ── Licht ── */
  const tex = radialTex();
  const fixtureMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.4, emissive: C(CFG.warm), emissiveIntensity: 0 });
  const fixtureGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24);
  const coneGeo = new THREE.CylinderGeometry(0.16, 1.05, CL - 0.03, 32, 1, true);
  const poolGeo = new THREE.PlaneGeometry(2.8, 2.8);
  lights.forEach((L) => {
    const f = new THREE.Mesh(fixtureGeo, fixtureMat); f.position.set(L.x, CL, L.z); house.add(f);
    const cu = { uCol: { value: C(CFG.warm) }, uA: { value: 0 } };
    const cone = new THREE.Mesh(coneGeo, new THREE.ShaderMaterial({ uniforms: cu, vertexShader: CONE_VS, fragmentShader: CONE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.set(L.x, (CL - 0.03) / 2, L.z); cone.renderOrder = 5; house.add(cone);
    const pm = new THREE.MeshBasicMaterial({ map: tex, color: C(CFG.warm), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const pool = new THREE.Mesh(poolGeo, pm); pool.rotation.x = -Math.PI / 2; pool.position.set(L.x, 0.016, L.z); pool.renderOrder = 4; house.add(pool);
    Object.assign(L, { f, cu, pm, cone, pool, on: 0 });
  });

  // Lichtschein vor den großen Fenstern (nur am Abend)
  const spillMat = new THREE.MeshBasicMaterial({ map: tex, color: C(CFG.warm), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const spills = [];
  [[2.5, 6.1, 7.5, 3.6], [-4.65, 5.6, 2.6, 2.4], [7.4, 1.7, 3.2, 3.8], [-7.3, -2.5, 2.4, 2.4], [-7.3, 3.1, 2.4, 2.2]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), spillMat); m.rotation.x = -Math.PI / 2; m.position.set(x, -0.235, z); m.renderOrder = 3; m.visible = false; scene.add(m); spills.push(m);
  });

  /* ── Dach (kommt zuletzt) ── */
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xF5F8FA, roughness: 0.9, transparent: true, opacity: 1 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.3, 9.6), roofMat);
  roof.castShadow = true; roof.receiveShadow = true; roof.visible = false; scene.add(roof);
  roof.add(new THREE.LineSegments(new THREE.EdgesGeometry(roof.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.4 })));

  /* ── Funken, Zeichenstifte und Kontaktblitze (ein Punkte-Mesh) ── */
  const MAXP = 720;
  const spPos = new Float32Array(MAXP * 3), spSize = new Float32Array(MAXP), spAlpha = new Float32Array(MAXP), spCol = new Float32Array(MAXP * 3);
  const spGeo = new THREE.BufferGeometry();
  const aP = new THREE.BufferAttribute(spPos, 3).setUsage(THREE.DynamicDrawUsage), aSz = new THREE.BufferAttribute(spSize, 1).setUsage(THREE.DynamicDrawUsage), aAl = new THREE.BufferAttribute(spAlpha, 1).setUsage(THREE.DynamicDrawUsage), aCo = new THREE.BufferAttribute(spCol, 3).setUsage(THREE.DynamicDrawUsage);
  spGeo.setAttribute('position', aP); spGeo.setAttribute('aSize', aSz); spGeo.setAttribute('aAlpha', aAl); spGeo.setAttribute('aColor', aCo);
  spGeo.boundingSphere = new THREE.Sphere(V(0, 0, 0), 40);
  const spU = { uScale: { value: 600 } };
  const sparks = new THREE.Points(spGeo, new THREE.ShaderMaterial({ uniforms: spU, vertexShader: SPARK_VS, fragmentShader: SPARK_FS, transparent: true, depthWrite: false }));
  sparks.renderOrder = 9; sparks.frustumCulled = false; scene.add(sparks);
  let spN = 0;
  const emit = (x, y, z, size, alpha, col) => { if (spN >= MAXP || alpha < 0.01) return; const i = spN++; spPos[i * 3] = x; spPos[i * 3 + 1] = y; spPos[i * 3 + 2] = z; spSize[i] = size; spAlpha[i] = alpha; spCol[i * 3] = col.r; spCol[i * 3 + 1] = col.g; spCol[i * 3 + 2] = col.b; };
  const COL_PEN = C('#2F86BD'), COL_PIPE = C('#AEBDC8'), COL_POWER = C('#2F9AD6'), COL_DATA = C('#36B4E6'), COL_FIBER = C('#1FC0F2'), COL_ZS = C('#4FB3E6');

  /* ── Beschriftungen im Bild ── */
  const TAGS = [];
  if (tagHost) {
    const mk = (text, pos, a, b, cls) => { const el = document.createElement('div'); el.className = 'nbtag ' + (cls || ''); const s = document.createElement('span'); s.textContent = text; el.appendChild(s); tagHost.appendChild(el); TAGS.push({ el, pos, a, b, shown: false, x: -1, y: -1 }); };
    ROOMS.forEach(([n, x, z]) => mk(n, V(x, 0.05, z), -1, 0.305, 'nbtag--room'));
    mk('12,00 m', V(0, -0.2, 5.55), -1, 0.3, 'nbtag--dim');
    mk('9,00 m', V(-7.05, -0.2, 0), -1, 0.3, 'nbtag--dim nbtag--rot');
    mk('Leerrohr', V(-5.63, Z, -2.6), 0.385, 0.5);
    mk('Unterputzdose', V(-5.66, 0.3, -3.7), 0.4, 0.5);
    mk('Wanddurchführung', V(-2.0, Z, -0.62), 0.41, 0.5);
    mk('Zählerschrank', V(-5.45, 1.95, ZSZ), 0.52, 0.645);
    mk('FI-Schutzschalter', V(-5.47, 0.98, 0.55), 0.55, 0.645);
    mk('Glasfaser-Hausanschluss', V(-8.6, -0.15, 0.05), 0.675, 0.81);
    mk('Netzwerkschrank', V(NSX, 1.95, -0.2), 0.69, 0.81);
    mk('KNX-Taster', V(-2.35, 1.1, -0.4), 0.73, 0.81);
    mk('Netzwerkdose', V(5.62, 0.36, 3.7), 0.71, 0.81);
  }

  /* ── Kamera ── */
  const CH = (pin && pin.dataset.chapters ? pin.dataset.chapters.split(',').map(Number) : [0.25, 0.42, 0.58, 0.75, 0.92]);
  const POSES = [
    { pos: V(0.4, 25, 7.4), tgt: V(0.4, 0, -0.35), sx: 0.21 },      // Hero: Draufsicht
    { pos: V(2.0, 23.5, 13.2), tgt: V(0.2, 0, -0.2), sx: 0.19 },     // 1 Planung
    { pos: V(-14.5, 14.5, 18), tgt: V(0.6, 0.5, 0.3), sx: 0.2 },     // 2 Rohinstallation
    { pos: V(-2.9, 5.5, 2.9), tgt: V(-5.5, 1.15, 0.72), sx: 0.17 },  // 3 Zählerschrank
    { pos: V(12.5, 18.5, 16.5), tgt: V(0.4, 0.2, 0.2), sx: 0.19 },   // 4 Netzwerk & Licht
    { pos: V(-17, 5.8, 20.5), tgt: V(0.8, 1.1, 0.4), sx: 0.17 },     // 5 Übergabe
    { pos: V(-12.5, 13.5, 17.5), tgt: V(0.6, 0.6, 0.2), sx: 0.17 },  // Röntgenblick zum Schluss
  ];
  const KEYS = [{ p: 0, i: 0 }, { p: 0.09, i: 0 }];
  CH.forEach((c, n) => { KEYS.push({ p: c - 0.035, i: n + 1 }, { p: c + 0.035, i: n + 1 }); });
  KEYS.push({ p: 1.0, i: 6 }, { p: 1.01, i: 6 });
  const DOOR_POSE = { pos: V(-15.5, 21, 21), tgt: V(0.4, 0.8, 0.3), sx: 0.25 };
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), tA = new THREE.Vector3(), tmp = new THREE.Vector3();
  function poseAt(P, outPos, outTgt) {
    let k = 0; while (k < KEYS.length - 2 && P > KEYS[k + 1].p) k++;
    const a = KEYS[k], b = KEYS[k + 1];
    const f = a.i === b.i ? 0 : easeIO(clamp((P - a.p) / (b.p - a.p)));
    const A = POSES[a.i], Bp = POSES[b.i];
    outPos.lerpVectors(A.pos, Bp.pos, f); outTgt.lerpVectors(A.tgt, Bp.tgt, f);
    // Auf dem Weg leicht anheben, damit die Kamera nicht durch Wände fährt
    outPos.y += Math.sin(f * Math.PI) * (a.i === 2 || Bp === POSES[3] ? 2.2 : 0.8);
    return lerp(A.sx, Bp.sx, f);
  }

  /* ── Größe ── */
  let W = 0, H = 0, sized = true;
  const resize = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    if (w === W && Math.abs(h - H) < 2 && W) return;
    W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 40 : 32; camera.updateProjectionMatrix(); sized = true;
  };
  resize(); addEventListener('resize', resize);

  /* ── Zustand ── */
  let P = door ? CFG.doorIdle : reduced ? 0.8 : 0, intro = reduced ? 1 : 0, introAt = null, hover = false, autoBuilt = false;
  let px = 0, py = 0, tpx = 0, tpy = 0, shown = true;
  let lastP = -1, lastPx = 9, lastPy = 9, lastPR = 0, lastShadow = '', lastBoxKey = -1, lastClip = '';
  const startIntro = () => { if (introAt == null) introAt = memNow() / 1000; };
  if (window.__memIntro) startIntro();
  addEventListener('mem:intro', startIntro);
  if (!reduced) addEventListener('pointermove', (e) => { tpx = e.clientX / innerWidth - 0.5; tpy = e.clientY / innerHeight - 0.5; }, { passive: true });
  if (door) addEventListener('mem:door', (e) => { hover = e.detail === 'nb'; });

  function scrollP() {
    if (!pin) return 0;
    const r = pin.getBoundingClientRect(), end = r.bottom + scrollY - innerHeight;
    return clamp(scrollY / Math.max(1, end));
  }
  // Zeitfenster der Ereignisse (Seite) bzw. auf der Tür in eine kürzere Folge gerafft
  const c = CH;
  const W8 = door ? {
    sym: [0.2, 0.26], rise: [0.32, 0.44], lay: [0.38, 0.5], pull: [0.45, 0.56], open: [0.5, 0.58], lever: [0.55, 0.6], wave: [0.585, 0.665], flow: [0.62, 0.68],
    fiber: [0.6, 0.66], data: [0.63, 0.72], light: 0.7, cover: [0.74, 0.8],
  } : {
    sym: [c[0] - 0.07, c[0] - 0.02], rise: [c[1] - 0.11, c[1] - 0.045], lay: [c[1] - 0.06, c[1] + 0.01], pull: [c[1] - 0.005, c[1] + 0.06],
    open: [c[2] - 0.075, c[2] - 0.035], lever: [c[2] - 0.04, c[2] - 0.008], wave: [c[2] - 0.008, c[2] + 0.05], flow: [c[2] + 0.03, c[2] + 0.06],
    fiber: [c[3] - 0.095, c[3] - 0.055], data: [c[3] - 0.06, c[3] - 0.005], light: c[3] - 0.005, cover: [c[4] - 0.09, c[4] - 0.05],
  };
  const win = (k, v) => sstep(W8[k][0], W8[k][1], v);

  function update(dt, time) {
    // Sichtbarkeit
    let clip = null;
    if (door) {
      const cr = canvas.getBoundingClientRect(), dr = door.getBoundingClientRect();
      const x0 = Math.max(cr.left, dr.left), x1 = Math.min(cr.right, dr.right), y0 = Math.max(cr.top, dr.top, 0), y1 = Math.min(cr.bottom, dr.bottom, innerHeight);
      if (x1 - x0 < 1 || y1 - y0 < 1) return;
      clip = [x0 - cr.left, cr.bottom - y1, x1 - x0, y1 - y0];
    } else if (pin) {
      const r = pin.getBoundingClientRect();
      const vis = r.bottom > 0;
      if (vis !== shown) { shown = vis; canvas.style.visibility = vis ? '' : 'hidden'; if (tagHost) tagHost.style.visibility = vis ? '' : 'hidden'; lastP = -1; }
      if (!vis) return;
    }
    resize();

    // Fortschritt
    if (introAt != null) intro = reduced ? 1 : clamp((time - introAt) / CFG.introDur);
    if (door) {
      if (!reduced && !autoBuilt && !matchMedia('(hover: hover)').matches && intro >= 1) { autoBuilt = true; setTimeout(() => (hover = true), 400); }
      const target = hover ? CFG.doorBuilt : CFG.doorIdle;
      if (reduced || window.__memSnap) P = target;
      else { const d = target - P, st = dt * (hover ? CFG.doorBuild : CFG.doorUnbuild); P += Math.abs(d) <= st ? d : Math.sign(d) * st; }
    } else if (!reduced) {
      const p = scrollP(), k = window.__memSnap ? 1 : 1 - Math.pow(1 - CFG.smooth, dt * 60);
      P += (p - P) * k; if (Math.abs(p - P) < 1e-5) P = p;
    }
    const pk = 1 - Math.pow(0.95, dt * 60);
    px += (tpx - px) * pk; py += (tpy - py) * pk;

    // Grundriss zeichnen, Symbole, Beschriftung
    const rise = win('rise', P);
    const planInk = 1 - sstep(0, 0.35, rise);
    const r = Math.max(0.006, easeIO(rise));
    wallsG.scale.y = r;
    const k = sstep(0, 0.4, rise);
    wallMat.color.lerpColors(BLACK, WALL, k); wallMat.emissive.lerpColors(INK, BLACK, k);
    pieces.forEach((p) => { const s = easeOut(clamp((intro - p.d) / 0.38)); p.m.scale.x = Math.max(0.0001, s); p.m.visible = s > 0.001; p.s = s; });
    const lintelOn = sstep(0.7, 0.95, rise);
    lintels.forEach((p) => { p.m.visible = lintelOn > 0.01; p.m.scale.set(1, Math.max(0.001, lintelOn), 1); });
    glasses.forEach((p) => { p.m.visible = rise > 0.9; });
    edgeMat.opacity = 0.5 * k;
    const symIn = win('sym', P);
    const symA = symIn * (1 - sstep(0.05, 0.4, rise)) * clamp(intro * 1.6 - 0.6);
    symMatP.opacity = symA; symMatD.opacity = symA * 0.95;
    const symKey = Math.round(symIn * 400);
    if (symKey !== lastSym) {
      lastSym = symKey;
      Object.keys(symMesh).forEach((kk) => symList[kk].forEach((b, i) => {
        const f = clamp(symIn * 1.3 - (i % 9) * 0.03), s = Math.max(0.0001, pop(f));
        p3.set(b.pos.x + b.n.x * 0.24, 0.014, b.pos.z + b.n.z * 0.24); sc3.set(s, s, s);
        q4.identity(); if (kk === 'd') q4.setFromAxisAngle(Yax, b.n.x !== 0 ? (b.n.x > 0 ? 0 : Math.PI) : (b.n.z > 0 ? -Math.PI / 2 : Math.PI / 2));
        m4.compose(p3, q4, sc3); symMesh[kk].setMatrixAt(i, m4);
      }));
      Object.values(symMesh).forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    }
    arcMat.opacity = clamp(intro * 1.4 - 0.4) * 0.7 * planInk;
    dimMat.opacity = clamp(intro * 1.4 - 0.5) * 0.6 * planInk;

    // Technik erscheint erst, wenn die Wände stehen
    const tech = easeOut(sstep(0.82, 1, rise));
    zs.visible = nsG.visible = tech > 0.001; zs.scale.set(1, Math.max(0.001, tech), 1); nsG.scale.set(1, Math.max(0.001, tech), 1);
    const fixIn = door ? sstep(0.68, 0.74, P) : sstep(c[3] - 0.04, c[3] - 0.01, P);
    lights.forEach((L) => { L.f.visible = fixIn > 0.001; L.f.scale.setScalar(Math.max(0.001, pop(fixIn))); });

    // Leerrohre, Kabel, Welle, Impulse
    const lay = win('lay', P), pull = win('pull', P), wave = win('wave', P), flow = win('flow', P) * (reduced ? 0 : 1);
    const tF = win('fiber', P), tD = win('data', P);
    powerU.uLay.value = lay * 1.001; powerU.uPull.value = pull * 1.001; powerU.uWave.value = wave > 0 && wave < 1 ? wave * 1.12 : 0;
    dataU.uLay.value = lay * 1.001; dataU.uPull.value = tD * 1.001; dataU.uWave.value = 0;
    fiberU.uLay.value = fiberU.uPull.value = tF * 1.001;
    powerU.uTime.value = dataU.uTime.value = fiberU.uTime.value = time;
    powerU.uFlow.value = flow; dataU.uFlow.value = sstep(0.95, 1, tD) * (reduced ? 0 : 1); fiberU.uFlow.value = sstep(0.9, 1, tF) * (reduced ? 0 : 0.8);
    gromMesh.visible = rise > 0.95;

    // Dosen (mit dem Leerrohr) und Abdeckungen (Feininstallation)
    const cover = win('cover', P);
    const boxKey = Math.round(lay * 2000) + Math.round(tD * 2000) * 7 + Math.round(cover * 500) * 131 + Math.round(rise * 50) * 977;
    if (boxKey !== lastBoxKey) {
      lastBoxKey = boxKey;
      boxes.forEach((b, i) => {
        const s = Math.max(0.0001, pop(clamp((lay - b.t + 0.004) / 0.05)));
        if (Math.abs(s - b.sb) > 1e-4) { b.sb = s; sc3.set(s, s, s); m4.compose(b.pos, b.qBox, sc3); boxMesh.setMatrixAt(i, m4); boxMesh.instanceMatrix.needsUpdate = true; }
        const sp = Math.max(0.0001, pop(clamp(cover * 1.6 - (i % 7) * 0.08)));
        if (Math.abs(sp - b.sp) > 1e-4) { b.sp = sp; p3.copy(b.pos).addScaledVector(b.n, 0.03); sc3.set(sp, sp, sp); m4.compose(p3, b.qPlate, sc3); plateMesh.setMatrixAt(i, m4); plateMesh.instanceMatrix.needsUpdate = true; }
      });
      grommets.forEach((g, i) => {
        const tt = g.net === 'fiber' ? tF : lay;
        const s = Math.max(0.0001, pop(clamp((tt - g.t + 0.01) / 0.05))) * g.r * 1.75;
        if (Math.abs(s - g.s) > 1e-5) { g.s = s; sc3.set(s, s, s); m4.compose(g.p, g.q, sc3); gromMesh.setMatrixAt(i, m4); gromMesh.instanceMatrix.needsUpdate = true; }
      });
    }

    // Zählerschrank: Tür auf, Sicherungen klappen nacheinander um, Lichtblitz, dann läuft die Welle
    const open = win('open', P) * (door ? 1 : 1 - sstep(c[4] - 0.07, c[4] - 0.03, P) * 0.9);
    zsHinge.rotation.y = -easeOut(open) * 1.85;
    const lev = win('lever', P);
    const levKey = Math.round(lev * 600);
    if (levKey !== lastLever) {
      lastLever = levKey;
      levers.forEach((l, i) => {
        const f = clamp(lev * (levers.length + 4) / levers.length - i / levers.length * 0.9 * 1.0);
        q4.setFromAxisAngle(Zax, lerp(-0.62, 0.62, easeOut(clamp(f * 1.6)))); p3.set(l.x, l.y, l.z); sc3.set(1, 1, Math.min(1, l.w / 0.07));
        m4.compose(p3, q4, sc3); leverMesh.setMatrixAt(i, m4);
      });
      leverMesh.instanceMatrix.needsUpdate = true;
    }
    const zsOn = sstep(0.6, 1, lev);
    zsLedMat.opacity = zsOn * (0.75 + 0.25 * Math.sin(time * 3.1));
    const burst = sstep(0, 0.15, wave) * (1 - sstep(0.1, 0.5, wave));
    zsGlow.intensity = zsOn * open * 1.4 + burst * 5;
    dispMat.color.lerpColors(DISP_OFF, DISP_ON, zsOn);
    nsLedMat.opacity = sstep(0.4, 1, tD) * (0.6 + 0.4 * Math.sin(time * 9.0));

    // Licht
    let anyOn = 0;
    lights.forEach((L, i) => {
      const a = W8.light + i * (door ? 0.004 : 0.0045), on = sstep(a, a + (door ? 0.03 : 0.025), P);
      // kurzes Flackern beim Einschalten
      L.on = on * (on > 0 && on < 1 ? 0.75 + 0.25 * Math.sin(on * 31) : 1); anyOn = Math.max(anyOn, on);
    });
    ledMat.opacity = sstep(0.0, 0.6, anyOn);

    // Abend + Dach (nur auf der Seite)
    const dusk = door ? 0 : sstep(c[4] - 0.08, c[4] - 0.005, P);
    // Röntgenblick: Dach und Wände werden durchscheinend, das leuchtende Leitungsnetz bleibt
    const xray = door ? 0 : sstep(c[4] + 0.02, c[4] + 0.07, P);
    const xOn = xray > 0.002;
    if (wallMat.transparent !== xOn) { wallMat.transparent = xOn; wallMat.depthWrite = !xOn; wallMat.needsUpdate = true; }
    wallMat.opacity = 1 - 0.74 * xray;
    edgeMat.color.lerpColors(INK, EDGE_X, xray);
    const roofIn = door ? 0 : sstep(c[4] - 0.075, c[4] - 0.015, P);
    roof.visible = roofIn > 0.001;
    roof.position.set(0, lerp(10.5, WH + 0.15, easeOut(roofIn)), 0);
    roofMat.opacity = clamp(roofIn * 3) * (1 - 0.82 * xray); roofMat.depthWrite = xray < 0.05;
    const dim = door ? anyOn * 0.18 : anyOn * 0.28 * (1 - dusk);
    bg.lerpColors(PAPER, NIGHT, Math.max(dusk, dim * 0.22));
    groundU.uBg.value.copy(bg);
    groundU.uLine.value.lerpColors(LINE_DAY, LINE_NIGHT, dusk);
    groundU.uLineA.value = lerp(0.55, 0.5, dusk);
    hemi.intensity = lerp(1.35, 0.42, dusk) * (1 - dim); hemi.color.lerpColors(HEMI_DAY, HEMI_NIGHT, dusk); hemi.groundColor.lerpColors(GROUND_DAY, GROUND_NIGHT, dusk);
    sun.intensity = lerp(2.1, 0.55, dusk) * (1 - dim * 0.8); sun.color.lerpColors(SUN_DAY, SUN_NIGHT, dusk);
    shadowMat.opacity = lerp(0.12, 0.3, dusk);
    plinthMat.color.lerpColors(PLINTH_DAY, PLINTH_NIGHT, dusk * 0.6); plinthMat.emissiveIntensity = 0.32 * (1 - dusk);
    fixtureMat.emissiveIntensity = anyOn * (1.2 + dusk * 1.5);
    lights.forEach((L) => { L.cu.uA.value = L.on * lerp(0.42, 0.3, dusk); L.pm.opacity = L.on * lerp(0.95, 0.85, dusk); L.cone.visible = L.pool.visible = L.on > 0.001; });
    glassMat.emissiveIntensity = dusk * 1.25 * anyOn * (1 - 0.6 * xray); glassMat.opacity = lerp(0.28, 0.75, dusk * anyOn) * (1 - 0.65 * xray);
    spillMat.opacity = dusk * anyOn * 0.55; spills.forEach((m) => { m.visible = spillMat.opacity > 0.001; });
    powerU.uGlow.value = dusk * 0.9 + burst * 0.6; dataU.uGlow.value = dusk * 0.8; fiberU.uGlow.value = dusk;
    powerHalo.material.uniforms.uA.value = Math.min(0.75, 0.12 * flow + dusk * 0.55 + burst * 0.45);
    dataHalo.material.uniforms.uA.value = 0.16 * sstep(0.95, 1, tD) + dusk * 0.5;
    fiberHalo.material.uniforms.uA.value = 0.35 * tF + dusk * 0.4;
    powerHalo.visible = powerHalo.material.uniforms.uA.value > 0.005 && pull > 0;
    dataHalo.visible = dataHalo.material.uniforms.uA.value > 0.005 && tD > 0;
    fiberHalo.visible = fiberHalo.material.uniforms.uA.value > 0.005 && tF > 0;
    edgeMat.opacity *= lerp(1, 0.55, dusk); edgeMat.opacity = Math.max(edgeMat.opacity, 0.55 * xray);
    powerU.uGlow.value += xray * 0.6; dataU.uGlow.value += xray * 0.5;
    powerHalo.material.uniforms.uA.value = Math.min(0.85, powerHalo.material.uniforms.uA.value + xray * 0.25);

    // Kamera
    let sx;
    if (door) { camPos.copy(DOOR_POSE.pos); camTgt.copy(DOOR_POSE.tgt); sx = DOOR_POSE.sx; }
    else sx = poseAt(reduced ? CH[3] : P, camPos, camTgt);
    // Prüfhilfe: window.__nbCam = { pos: [x, y, z], tgt: [x, y, z] } setzt eine feste Kamera
    if (window.__nbCam) { camPos.fromArray(window.__nbCam.pos); camTgt.fromArray(window.__nbCam.tgt); sx = 0; }
    const portrait = W / H < 0.8;
    let shiftX, shiftY;
    if (portrait) { tmp.subVectors(camPos, camTgt).multiplyScalar(door ? 1.75 : lerp(1.85, 1.55, sstep(0.07, 0.2, P))); camPos.copy(camTgt).add(tmp); shiftX = 0; shiftY = door ? -0.2 : lerp(-0.2, 0.13, sstep(0.07, 0.2, P)); }
    else { shiftX = sx; shiftY = door ? 0.02 : 0; }
    camPos.x += px * (door ? 0.8 : 1.1); camPos.y -= py * 0.6;
    camera.position.copy(camPos); camera.lookAt(camTgt);
    camera.setViewOffset(W, H, -W * shiftX, H * shiftY, W, H);

    // Funken & Co.
    spN = 0;
    if (!reduced) {
      // Zeichenstifte: am wachsenden Ende jeder Wandlinie
      if (intro > 0 && intro < 1) pieces.forEach((p) => { if (p.s > 0.01 && p.s < 0.985) { p3.copy(p.start).addScaledVector(p.dir, p.len * p.s); emit(p3.x, 0.03, p3.z, 0.8, 0.95 * (1 - Math.pow(p.s, 6)), COL_PEN); emit(p3.x, 0.03, p3.z, 0.28, 1, COL_PEN); } });
      // Spitzen der Leerrohre, eingezogene Kabel und Glasfaser
      paths.forEach((rec) => {
        const u = rec.net === 'fiber' ? tF : null;
        const layT = rec.net === 'fiber' ? -1 : lay, pullT = rec.net === 'power' ? pull : rec.net === 'data' ? tD : u;
        if (layT > rec.t0 && layT < rec.t1) { pointAt(rec, (layT - rec.t0) / (rec.t1 - rec.t0) * rec.L, p3); emit(p3.x, p3.y, p3.z, 0.16, 0.85, COL_PIPE); }
        if (pullT > rec.t0 && pullT < rec.t1) {
          const l = (pullT - rec.t0) / (rec.t1 - rec.t0) * rec.L, col = rec.net === 'fiber' ? COL_FIBER : rec.net === 'data' ? COL_DATA : COL_POWER;
          pointAt(rec, l, p3); emit(p3.x, p3.y, p3.z, rec.net === 'fiber' ? 0.62 : 0.5, 1, col);
          for (let j = 1; j <= 6 && l - j * 0.075 > 0; j++) { pointAt(rec, l - j * 0.075, p3); emit(p3.x, p3.y, p3.z, 0.36 - j * 0.04, 0.55 * (1 - j / 7), col); }
        }
      });
      // Kontaktblitz an jeder Dose, sobald die Energiewelle (bzw. das Netzwerkkabel) ankommt
      boxes.forEach((b) => {
        const w = b.net === 'data' ? tD : wave;
        const pr = (w * (b.net === 'data' ? 1 : 1.12) - b.t) / 0.07;
        if (pr > 0 && pr < 1) { p3.copy(b.pos).addScaledVector(b.n, 0.06); emit(p3.x, p3.y, p3.z, 0.2 + pr * 0.9, Math.pow(1 - pr, 1.4) * 0.95, b.net === 'data' ? COL_DATA : COL_POWER); }
      });
      // Lichtblitz am Zählerschrank
      if (burst > 0.01) emit(ZS_FRONT.x, ZS_FRONT.y, ZS_FRONT.z, 0.8 + 2.6 * sstep(0, 0.5, wave), burst * 0.9, COL_ZS);
      // Glasfaser kommt am Netzwerkschrank an
      const fa = (tF - 0.97) / 0.03;
      if (fa > 0 && fa < 1) emit(NS_FRONT.x, NS_FRONT.y, NS_FRONT.z, 0.5 + fa * 1.4, (1 - fa) * 0.9, COL_FIBER);
    }
    if (spN || sparks.geometry.drawRange.count) {
      spGeo.setDrawRange(0, spN);
      aP.needsUpdate = aSz.needsUpdate = aAl.needsUpdate = aCo.needsUpdate = true;
    }
    spU.uScale.value = (H * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));

    // Beschriftungen (nur bewegen, wenn sich etwas ändert)
    if (TAGS.length) {
      TAGS.forEach((tg) => {
        const vis = (tg.a < 0 ? intro > 0.85 : P >= tg.a) && P < tg.b;
        if (vis) {
          tA.copy(tg.pos).project(camera);
          const x = (tA.x * 0.5 + 0.5) * W, y = (-tA.y * 0.5 + 0.5) * H;
          const inView = tA.z < 1 && x > 8 && x < W - 8 && y > 60 && y < H - 8;
          if (Math.abs(x - tg.x) > 0.3 || Math.abs(y - tg.y) > 0.3) { tg.x = x; tg.y = y; tg.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; }
          if (inView !== tg.shown) { tg.shown = inView; tg.el.classList.toggle('is-on', inView); }
        } else if (tg.shown) { tg.shown = false; tg.el.classList.remove('is-on'); }
      });
    }

    // Nur zeichnen, wenn sich etwas geändert hat oder etwas animiert ist
    const pr = renderer.getPixelRatio();
    const clipKey = clip ? clip.map((v) => v.toFixed(0)).join(',') : '';
    const animating = !reduced && (intro < 1 || spN > 0 || flow > 0.001 || zsOn > 0.001 || tD > 0.001 || tF > 0.001 || anyOn > 0.001);
    const changed = Math.abs(P - lastP) > 1e-6 || Math.abs(px - lastPx) > 2e-5 || Math.abs(py - lastPy) > 2e-5 || pr !== lastPR || sized || clipKey !== lastClip;
    if (!animating && !changed) return;
    lastP = P; lastPx = px; lastPy = py; lastPR = pr; sized = false; lastClip = clipKey;
    const shadowKey = rise.toFixed(4) + '|' + roofIn.toFixed(4) + '|' + open.toFixed(3) + '|' + tech.toFixed(3) + '|' + (intro < 1 ? intro.toFixed(3) : 1);
    if (shadowKey !== lastShadow) { lastShadow = shadowKey; renderer.shadowMap.needsUpdate = true; }
    if (clip) { renderer.setScissorTest(true); renderer.setScissor(clip[0], clip[1], clip[2], clip[3]); }
    renderer.render(scene, camera);
  }
  try { renderer.compile(scene, camera); } catch (_) {}
  return { update, get progress() { return P; } };
}

/* ============================ Start ============================ */
(function boot() {
  const page = root.dataset.page;
  if (page !== 'nb' && page !== 'start') return;
  let ok = false;
  try { const cv = document.createElement('canvas'); ok = !!(cv.getContext('webgl2') || cv.getContext('webgl')); } catch (_) {}
  // Reduzierte Bewegung auf der Neubau-Seite: Kapitel als normale Liste, ohne 3D
  if (!ok || (page === 'nb' && reduced)) { root.classList.add('no-nbgl'); return; }
  let sc = null;
  try {
    if (page === 'nb') sc = createNeubau($('#nb-gl'), { section: $('#bauphasen'), tags: $('#nb-tags') });
    else sc = createNeubau($('#nb-gl'), { door: $('.door--nb') });
  } catch (e) { console.warn('[mem:neubau]', e); }
  if (!sc) { root.classList.add('no-nbgl'); return; }
  root.classList.add('nbgl');
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    quality.tick(now);
    try { sc && sc.update(dt, now / 1000); } catch (e) { console.warn('[mem:neubau]', e); sc = null; }
  };
  (window.__memFrames = window.__memFrames || []).push(frame);
  window.__memTick = (ms) => { window.__memClock = ms; window.__memFrames.forEach((f) => f(ms)); };
  const loop = (now) => { if (!document.hidden && window.__memClock == null) frame(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  requestAnimationFrame(() => requestAnimationFrame(() => dispatchEvent(new CustomEvent('mem:nb-ready'))));
})();
