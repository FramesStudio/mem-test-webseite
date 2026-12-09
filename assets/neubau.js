/* =====================================================================
   MEM · Neubau-Welt: „Vom Grundriss bis zum ersten Licht."
   Ein Bungalow als helles Architekturmodell auf Planpapier. Beim Scrollen
   zeichnet sich der Grundriss, die Wände wachsen aus dem Plan, Leitungen
   laufen in den Installationszonen vom Zählerschrank in jeden Raum,
   Netzwerk und Glasfaser folgen, dann geht das Licht an und es wird Abend.
   Zwei Modi:
   - Seite (neubau.html): Fortschritt aus der Scrollposition (#bauphasen)
   - Tür (index.html): Fortschritt per Hover (Grundriss ↔ fertiges Haus)
   ===================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';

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
  paper: '#EDF2F5',      // Planpapier (muss zu --nb-paper in neubau.css passen)
  night: '#0A1621',      // Abendhimmel im letzten Kapitel
  ink: '#2B5772',        // Tusche des Grundrisses
  wall: '#F3F7F9',       // Wände des Modells
  power: '#2F86BD',      // Stromleitungen
  powerHot: '#A6E2FF',   // Lichtpunkt an der Leitungsspitze und Energie-Impulse
  data: '#5C8DA8',       // Netzwerkleitungen
  fiber: '#3CC6F2',      // Glasfaser
  warm: '#FFC57A',       // Licht in den Räumen
  wallH: 2.75,           // Raumhöhe
  zone: 2.58,            // obere Installationszone (Strom)
  zoneData: 2.47,        // obere Installationszone (Daten)
  ceil: 2.7,             // Deckenauslässe
  smooth: 0.085,         // Glättung des Scrollfortschritts
  doorIdle: 0.27,        // Tür: Ruhezustand (Grundriss mit Symbolen)
  doorBuilt: 0.81,       // Tür: Zustand beim Hover (Haus fertig, Licht an)
  doorRate: 1.9,         // Tür: Tempo des Auf- und Abbaus
  introDur: 2.6,         // Sekunden, bis sich der Grundriss gezeichnet hat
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

/* ── Elektro: Trassen auf Zonenhöhe, Abgänge zu Dosen, Deckenauslässe ──
   Abgang: [x, Höhe, z, Normale, Art]  Art: o = Steckdose, s = Schalter/Taster, d = Netzwerkdose */
const Z = CFG.zone, ZD = CFG.zoneData, CL = CFG.ceil;
const ZS = V(-5.59, 0, 0.75);           // Zählerschrank (Mitte der Front, Wand West im HWR)
const NS = V(-4.7, 0, -0.3);            // Netzwerkschrank (Wand Nord im HWR)
const POWER = [
  { pts: [[-5.59, 1.86, 0.75], [-5.59, Z, 0.75]] },
  { from: 0, pts: [[-5.64, Z, 0.75], [-5.64, Z, -4.16], [-2.25, Z, -4.16]], drops: [[-5.665, 0.3, -1.25, 'x+', 'o'], [-5.665, 0.3, -3.7, 'x+', 'o'], [-2.6, 0.3, -4.165, 'z+', 'o']] },
  { from: 0, pts: [[-5.62, Z, 0.75], [-5.62, Z, 4.16], [-0.3, Z, 4.16]], drops: [[-5.665, 0.3, 1.55, 'x+', 'o'], [-5.665, 0.3, 2.25, 'x+', 'o'], [-3.9, 0.3, 4.165, 'z-', 'o'], [-1.45, 1.05, 4.165, 'z-', 's'], [-0.45, 0.3, 4.165, 'z-', 'o']] },
  { from: 0, pts: [[-5.6, Z, 0.75], [-5.6, Z, -0.6], [5.4, Z, -0.6]], drops: [[-3.45, 1.05, -0.595, 'z-', 's'], [-0.85, 1.05, -0.595, 'z-', 's'], [0.35, 1.1, -0.595, 'z-', 'o'], [1.45, 1.05, -0.595, 'z-', 's'], [4.6, 0.3, -0.595, 'z-', 'o']] },
  { from: 0, pts: [[-5.56, Z, 0.75], [-5.56, Z, -0.4], [5.66, Z, -0.4], [5.66, Z, 3.9]], drops: [[-2.35, 1.05, -0.405, 'z+', 's'], [2.9, 1.1, -0.405, 'z+', 'o'], [3.7, 1.1, -0.405, 'z+', 'o'], [4.5, 1.1, -0.405, 'z+', 'o'], [5.665, 0.3, 0.35, 'x-', 'o'], [5.665, 0.3, 3.3, 'x-', 'o']] },
  // Deckenauslässe
  { from: 1, pts: [[-3.9, Z, -4.16], [-3.9, CL, -4.16], [-3.9, CL, -2.4]], light: [[-3.9, -2.4]] },
  { from: 3, pts: [[-0.5, Z, -0.6], [-0.5, CL, -0.6], [-0.5, CL, -2.4]], light: [[-0.5, -2.4]] },
  { from: 3, pts: [[3.4, Z, -0.6], [3.4, CL, -0.6], [3.4, CL, -2.4]], light: [[3.4, -2.4]] },
  { from: 2, pts: [[-5.62, Z, 1.05], [-5.62, CL, 1.05], [-4.65, CL, 1.05]], light: [[-4.65, 1.05]] },
  { from: 2, pts: [[-5.62, Z, 3.05], [-5.62, CL, 3.05], [-4.65, CL, 3.05]], light: [[-4.65, 3.05]] },
  { from: 4, pts: [[-2.2, Z, -0.4], [-2.2, CL, -0.4], [-2.2, CL, 3.0]], light: [[-2.2, 0.9], [-2.2, 3.0]] },
  { from: 4, pts: [[1.4, Z, -0.4], [1.4, CL, -0.4], [1.4, CL, 3.25]], light: [[1.4, 1.2], [1.4, 3.2]] },
  { from: 4, pts: [[4.2, Z, -0.4], [4.2, CL, -0.4], [4.2, CL, 3.25]], light: [[4.2, 1.2], [4.2, 3.2]] },
];
const DATA = [
  { pts: [[-4.7, 1.9, -0.31], [-4.7, ZD, -0.31]] },
  { from: 0, pts: [[-4.7, ZD, -0.33], [-5.52, ZD, -0.33], [-5.52, ZD, 2.0]], drops: [[-5.665, 0.3, 2.0, 'x+', 'd']] },
  { from: 0, pts: [[-4.7, ZD, -0.31], [5.52, ZD, -0.31], [5.52, ZD, 3.7]], drops: [[5.665, 0.3, 3.7, 'x-', 'd'], [-0.6, 0.3, -0.405, 'z+', 'd']] },
  { from: 0, pts: [[-4.7, ZD, -0.31], [-4.7, ZD, -0.68], [4.3, ZD, -0.68]], drops: [[4.3, 0.3, -0.595, 'z-', 'd'], [-1.2, 0.3, -0.595, 'z-', 'd']] },
  { from: 3, pts: [[-4.7, ZD, -0.68], [-5.52, ZD, -0.68], [-5.52, ZD, -1.0]], drops: [[-5.665, 0.3, -1.0, 'x+', 'd']] },
];
const FIBER = [[-11.5, -0.2, 0.05], [-6.3, -0.2, 0.05], [-5.52, 0.03, 0.05], [-5.2, 0.03, 0.05], [-5.2, 0.03, -0.2], [-4.85, 0.03, -0.2], [-4.85, 1.3, -0.2]];

/* ── Shader ── */
const CABLE_VS = /* glsl */`
attribute float aT;
varying float vT; varying vec3 vN;
void main(){ vT = aT; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }
`;
const CABLE_FS = /* glsl */`
uniform vec3 uCol; uniform vec3 uHot; uniform float uDraw; uniform float uTime; uniform float uFlow; uniform float uGlow; uniform float uDash;
varying float vT; varying vec3 vN;
void main(){
  if (vT > uDraw) discard;
  float head = (1.0 - smoothstep(0.0, 0.035, uDraw - vT)) * step(uDraw, 0.995);
  float pulse = pow(fract(vT * 7.0 - uTime * 0.42), 14.0) * uFlow;
  float shade = 0.72 + 0.28 * max(dot(normalize(vN), normalize(vec3(-0.35, 1.0, 0.45))), 0.0);
  vec3 c = uCol * shade * (1.0 + uGlow * 0.9);
  if (uDash > 0.5) c *= 0.82 + 0.18 * step(0.5, fract(vT * 90.0));
  c = mix(c, uHot, clamp(head * 1.1 + pulse * (0.75 + uGlow * 0.25), 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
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

/* ============================ Szene ============================ */
export function createNeubau(canvas, opts = {}) {
  if (!canvas) return null;
  const door = opts.door || null;            // Element der Tür (Startseite)
  const pin = opts.section || null;          // #bauphasen (Neubau-Seite)
  const hero = opts.hero || null;
  const tagHost = opts.tags || null;
  const mob = () => innerWidth < 900;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mob() ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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
  const PLINTH_DAY = C('#F8FBFC'), PLINTH_NIGHT = C('#9fb2c0'), DISP_OFF = C('#1B3A4F'), DISP_ON = C('#8FD3F5');

  // Planpapier mit Raster, Schatten als eigene Ebene darüber
  const groundU = { uBg: { value: PAPER.clone() }, uLine: { value: C('#9FB7C7') }, uLineA: { value: 0.55 }, uFar: { value: 46 } };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShaderMaterial({ uniforms: groundU, vertexShader: GROUND_VS, fragmentShader: GROUND_FS }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.245; scene.add(ground);
  const shadowMat = new THREE.ShadowMaterial({ color: 0x0e2638, opacity: 0.12 });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.y = -0.24; shadowPlane.receiveShadow = true; scene.add(shadowPlane);

  // Sockel (Bodenplatte des Modells)
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xF8FBFC, roughness: 0.95, emissive: 0xffffff, emissiveIntensity: 0.32 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.24, 9.5), plinthMat);
  plinth.position.y = -0.12; plinth.receiveShadow = true; plinth.castShadow = true; scene.add(plinth);
  const plinthEdge = new THREE.LineSegments(new THREE.EdgesGeometry(plinth.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.22 }));
  plinth.add(plinthEdge);

  /* ── Wände ── */
  const house = new THREE.Group(); scene.add(house);
  const wallsG = new THREE.Group(); house.add(wallsG);
  const wallMat = new THREE.MeshStandardMaterial({ color: WALL.clone(), roughness: 0.9, emissive: INK.clone() });
  const edgeMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xBCD2DE, roughness: 0.15, transparent: true, opacity: 0.28, emissive: C(CFG.warm), emissiveIntensity: 0, depthWrite: false });
  const pieces = [], lintels = [], glasses = [], doorArcs = [];
  const arcMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0 });
  WALLS.forEach(([ax, c, a, b, th, ops, swing], wi) => {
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
      if (ax === 'x') m.position.set(p.a, p.y0, c); else { m.rotation.y = -Math.PI / 2; m.position.set(c, p.y0, p.a); }
      if (p.kind !== 'glass') {
        m.castShadow = true; m.receiveShadow = true;
        m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
      }
      wallsG.add(m);
      const rec = { m, kind: p.kind, wi, d: 0 };
      if (p.kind === 'lintel') lintels.push(rec); else if (p.kind === 'glass') glasses.push(rec); else pieces.push(rec);
    });
  });
  // Reihenfolge beim Zeichnen: außen zuerst, dann innen
  pieces.forEach((p, i) => { p.d = (i / pieces.length) * 0.62; });

  // Türanschläge (Viertelkreis + Türblatt) im Grundriss
  const arcGroup = new THREE.Group(); house.add(arcGroup);
  doorArcs.forEach(({ ax, c, a, b, th, swing }) => {
    const r = b - a, n = 18, pts = [];
    const off = (swing * th) / 2;
    const P = (u, w) => (ax === 'x' ? V(u, 0.012, c + w) : V(c + w, 0.012, u));
    pts.push(P(a, off)); pts.push(P(a, off + swing * r));
    for (let i = 0; i <= n; i++) { const ang = (i / n) * Math.PI / 2; pts.push(P(a + Math.sin(ang) * r, off + swing * Math.cos(ang) * r)); }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    arcGroup.add(new THREE.Line(geo, arcMat));
  });

  // Maßketten
  const dimMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0 });
  const dimPts = [];
  const dimLine = (x0, z0, x1, z1, tx, tz) => { dimPts.push(V(x0, 0.01, z0), V(x1, 0.01, z1)); [[x0, z0], [x1, z1]].forEach(([x, z]) => { dimPts.push(V(x - tx * 0.18, 0.01, z - tz * 0.18), V(x + tx * 0.18, 0.01, z + tz * 0.18)); }); };
  dimLine(-6, 5.55, 6, 5.55, 0.5, 0.5); dimLine(-7.05, -4.5, -7.05, 4.5, 0.5, 0.5);
  const dims = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(dimPts), dimMat); dims.position.y = -0.23; scene.add(dims);

  /* ── Leitungen ── */
  const tubesU = (col, hot, dash) => ({ uCol: { value: C(col) }, uHot: { value: C(hot) }, uDraw: { value: 0 }, uTime: { value: 0 }, uFlow: { value: 0 }, uGlow: { value: 0 }, uDash: { value: dash } });
  const powerU = tubesU(CFG.power, CFG.powerHot, 0), dataU = tubesU(CFG.data, '#D2F1FF', 1), fiberU = tubesU(CFG.fiber, '#E6FAFF', 0);
  const cableMat = (u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: CABLE_VS, fragmentShader: CABLE_FS });
  const powerMat = cableMat(powerU), dataMat = cableMat(dataU), fiberMat = cableMat(fiberU);

  const toV = (p) => V(p[0], p[1], p[2]);
  const pathLen = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); return L; };
  // Abstand eines Punkts entlang eines Pfads (Projektion auf das nächste Segment)
  const along = (pts, q) => {
    let best = Infinity, dist = 0, acc = 0;
    const ab = new THREE.Vector3(), aq = new THREE.Vector3(), pr = new THREE.Vector3();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]; ab.subVectors(b, a); const L = ab.length();
      const k = L > 0 ? clamp(aq.subVectors(q, a).dot(ab) / (L * L)) : 0;
      pr.copy(a).addScaledVector(ab, k); const d = pr.distanceTo(q);
      if (d < best) { best = d; dist = acc + k * L; }
      acc += L;
    }
    return dist;
  };
  const tubeFor = (pts, r, t0, t1, mat) => {
    const path = new THREE.CurvePath();
    for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    const L = pathLen(pts);
    const geo = new THREE.TubeGeometry(path, Math.max(8, Math.ceil(L / 0.06)), r, 6, false);
    const uv = geo.attributes.uv, aT = new Float32Array(uv.count);
    for (let i = 0; i < uv.count; i++) aT[i] = t0 + uv.getX(i) * (t1 - t0);
    geo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    const m = new THREE.Mesh(geo, mat); m.castShadow = false; house.add(m); return m;
  };
  const NORM = { 'x+': V(1, 0, 0), 'x-': V(-1, 0, 0), 'z+': V(0, 0, 1), 'z-': V(0, 0, -1) };
  const boxes = [], symbols = [], lights = [], knx = [];
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x3C8EC0, roughness: 0.6 });
  const dataBoxMat = new THREE.MeshStandardMaterial({ color: 0x5C8DA8, roughness: 0.6 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xFBFCFD, roughness: 0.45 });
  const boxGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.05, 14);
  const plateGeo = new THREE.BoxGeometry(0.085, 0.085, 0.012);
  const symMatP = new THREE.MeshBasicMaterial({ color: C(CFG.power), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const symMatD = new THREE.MeshBasicMaterial({ color: C(CFG.data), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const symGeo = { o: new THREE.RingGeometry(0.05, 0.085, 24), s: new THREE.PlaneGeometry(0.12, 0.12), d: new THREE.CircleGeometry(0.095, 3) };
  const ledMat = new THREE.MeshBasicMaterial({ color: C('#5FC0F0'), toneMapped: false, transparent: true, opacity: 0 });
  const ledGeo = new THREE.SphereGeometry(0.012, 8, 6);

  function buildNet(defs, mat, r, kind) {
    const nodes = defs.map((d) => ({ ...d, P: d.pts.map(toV) }));
    nodes.forEach((n) => {
      if (n.from == null) { n.s = 0; return; }
      const parent = nodes[n.from];
      n.s = parent.s + along(parent.P, n.P[0]);
    });
    let total = 0;
    nodes.forEach((n) => {
      n.L = pathLen(n.P); total = Math.max(total, n.s + n.L);
      (n.drops || []).forEach((dp) => { const q = V(dp[0], n.P[0].y, dp[2]); total = Math.max(total, n.s + along(n.P, q) + (n.P[0].y - dp[1])); });
    });
    nodes.forEach((n) => {
      tubeFor(n.P, r, n.s / total, (n.s + n.L) / total, mat);
      (n.drops || []).forEach(([x, y, z, nk, k]) => {
        const nv = NORM[nk];
        const top = V(x, n.P[0].y, z); const s0 = n.s + along(n.P, top);
        // Leitung vom Pfad senkrecht hinunter zur Dose
        const yEnd = y + 0.045;
        const len = Math.abs(n.P[0].y - yEnd);
        // Projektionspunkt auf dem Pfad (gleiche x/z wie auf der Trasse)
        const proj = projectOn(n.P, top);
        const dropPts = [proj, V(proj.x, yEnd, proj.z)];
        tubeFor(dropPts, r * 0.9, s0 / total, (s0 + len) / total, mat);
        const tEnd = (s0 + len) / total;
        // Unterputzdose
        const bx = new THREE.Mesh(boxGeo, k === 'd' ? dataBoxMat : boxMat);
        bx.position.set(x + nv.x * 0.012, y, z + nv.z * 0.012);
        bx.rotation.set(nv.z !== 0 ? Math.PI / 2 : 0, 0, nv.x !== 0 ? Math.PI / 2 : 0);
        bx.scale.setScalar(0.0001); house.add(bx);
        // Abdeckung (Feininstallation)
        const pl = new THREE.Mesh(plateGeo, plateMat);
        pl.position.set(x + nv.x * 0.04, y, z + nv.z * 0.04);
        if (nv.x !== 0) pl.rotation.y = Math.PI / 2;
        pl.scale.setScalar(0.0001); pl.castShadow = false; house.add(pl);
        let led = null;
        if (k === 's') { led = new THREE.Mesh(ledGeo, ledMat); led.position.set(x + nv.x * 0.05, y + 0.025, z + nv.z * 0.05); house.add(led); knx.push({ led, x, y, z }); }
        boxes.push({ bx, pl, t: tEnd, kind, net: kind === 'd' ? 'data' : 'power' });
        // Symbol im Grundriss
        const sm = new THREE.Mesh(symGeo[k], k === 'd' ? symMatD : symMatP);
        sm.rotation.x = -Math.PI / 2; if (k === 'd') sm.rotation.z = Math.PI / 2 * (nv.x !== 0 ? (nv.x > 0 ? 0 : 2) : (nv.z > 0 ? 1 : 3));
        sm.position.set(x + nv.x * 0.24, 0.014, z + nv.z * 0.24); house.add(sm); symbols.push(sm);
      });
      (n.light || []).forEach(([x, z]) => lights.push({ x, z }));
    });
    return total;
  }
  function projectOn(pts, q) {
    let best = Infinity; const out = new THREE.Vector3(), ab = new THREE.Vector3(), aq = new THREE.Vector3(), pr = new THREE.Vector3();
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; ab.subVectors(b, a); const L2 = ab.lengthSq(); const k = L2 > 0 ? clamp(aq.subVectors(q, a).dot(ab) / L2) : 0; pr.copy(a).addScaledVector(ab, k); const d = pr.distanceToSquared(q); if (d < best) { best = d; out.copy(pr); } }
    return out;
  }
  buildNet(POWER, powerMat, 0.024, 'power');
  buildNet(DATA, dataMat, 0.018, 'data');
  tubeFor(FIBER.map(toV), 0.03, 0, 1, fiberMat);

  /* ── Zählerschrank ── */
  const zs = new THREE.Group(); zs.position.set(-5.7, 0, ZS.z); house.add(zs);
  const metal = new THREE.MeshStandardMaterial({ color: 0xE6ECEF, roughness: 0.45, metalness: 0.25 });
  const inner = new THREE.MeshStandardMaterial({ color: 0xCCD6DC, roughness: 0.7 });
  const modMat = new THREE.MeshStandardMaterial({ color: 0xF9FBFC, roughness: 0.5 });
  const zsBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.32, 0.82), metal); zsBody.position.set(0.11, 1.2, 0); zsBody.castShadow = true; zs.add(zsBody);
  zsBody.add(new THREE.LineSegments(new THREE.EdgesGeometry(zsBody.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.35 })));
  const zsBack = new THREE.Mesh(new THREE.BoxGeometry(0.005, 1.22, 0.74), inner); zsBack.position.set(0.222, 1.2, 0); zs.add(zsBack);
  const zsLeds = [];
  const zsLedMat = new THREE.MeshBasicMaterial({ color: C('#5FC0F0'), toneMapped: false, transparent: true, opacity: 0 });
  [0.72, 0.98, 1.24].forEach((y, row) => {
    let zc = -0.33;
    const mods = row === 0 ? [0.14, 0.14, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07] : [0.14, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07];
    mods.forEach((w, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, w - 0.006), modMat); m.position.set(0.215, y, zc + w / 2); zs.add(m);
      if (i % 2 === 0 || w > 0.1) { const l = new THREE.Mesh(ledGeo, zsLedMat); l.position.set(0.245, y + 0.035, zc + w / 2); zs.add(l); zsLeds.push(l); }
      zc += w;
    });
  });
  // Zähler oben mit Display
  const meter = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.2), modMat); meter.position.set(0.21, 1.56, -0.18); zs.add(meter);
  const dispMat = new THREE.MeshBasicMaterial({ color: C('#1B3A4F'), toneMapped: false });
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), dispMat); disp.rotation.y = Math.PI / 2; disp.position.set(0.241, 1.6, -0.18); zs.add(disp);
  const meter2 = meter.clone(); meter2.position.z = 0.12; zs.add(meter2);
  // Tür mit Scharnier an der Südkante
  const zsHinge = new THREE.Group(); zsHinge.position.set(0.225, 1.2, 0.41); zs.add(zsHinge);
  const zsDoor = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.3, 0.81), metal); zsDoor.position.set(0.009, 0, -0.405); zsDoor.castShadow = true; zsHinge.add(zsDoor);
  zsDoor.add(new THREE.LineSegments(new THREE.EdgesGeometry(zsDoor.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.35 })));
  const zsGlow = new THREE.PointLight(0x8FD3F5, 0, 2.2, 2); zsGlow.position.set(0.6, 1.2, 0); zs.add(zsGlow);

  /* ── Netzwerkschrank ── */
  const nsG = new THREE.Group(); nsG.position.set(NS.x, 0, -0.44); house.add(nsG);
  const nsMat = new THREE.MeshStandardMaterial({ color: 0x55697A, roughness: 0.55, metalness: 0.2 });
  const nsBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.24), nsMat); nsBody.position.set(0, 1.62, 0.12); nsBody.castShadow = true; nsG.add(nsBody);
  const nsLeds = [];
  const nsLedMat = new THREE.MeshBasicMaterial({ color: C('#7FE0B5'), toneMapped: false, transparent: true, opacity: 0 });
  for (let i = 0; i < 8; i++) { const l = new THREE.Mesh(ledGeo, nsLedMat); l.position.set(-0.19 + i * 0.054, 1.66, 0.285); nsG.add(l); nsLeds.push(l); }
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.01), new THREE.MeshStandardMaterial({ color: 0x1C252C })); patch.position.set(0, 1.56, 0.282); nsG.add(patch);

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
    Object.assign(L, { f, cu, pm, on: 0 });
  });

  // Lichtschein vor den großen Fenstern (nur am Abend)
  const spillMat = new THREE.MeshBasicMaterial({ map: tex, color: C(CFG.warm), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  [[2.5, 6.1, 7.5, 3.6], [-4.65, 5.6, 2.6, 2.4], [7.4, 1.7, 3.2, 3.8], [-7.3, -2.5, 2.4, 2.4], [-7.3, 3.1, 2.4, 2.2]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), spillMat); m.rotation.x = -Math.PI / 2; m.position.set(x, -0.235, z); m.renderOrder = 3; scene.add(m);
  });

  /* ── Dach (kommt zuletzt) ── */
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xF5F8FA, roughness: 0.9, transparent: true, opacity: 1 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.3, 9.6), roofMat);
  roof.castShadow = true; roof.receiveShadow = true; roof.visible = false; scene.add(roof);
  const roofEdge = new THREE.LineSegments(new THREE.EdgesGeometry(roof.geometry), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.4 })); roof.add(roofEdge);

  /* ── Beschriftungen im Bild ── */
  const TAGS = [];
  if (tagHost) {
    const mk = (text, pos, a, b, cls) => { const el = document.createElement('div'); el.className = 'nbtag ' + (cls || ''); const s = document.createElement('span'); s.textContent = text; el.appendChild(s); tagHost.appendChild(el); TAGS.push({ el, pos, a, b, shown: false }); };
    ROOMS.forEach(([n, x, z]) => mk(n, V(x, 0.05, z), -1, 0.305, 'nbtag--room'));
    mk('12,00 m', V(0, -0.2, 5.55), -1, 0.3, 'nbtag--dim');
    mk('9,00 m', V(-7.05, -0.2, 0), -1, 0.3, 'nbtag--dim nbtag--rot');
    mk('Installationszone', V(-5.62, Z, -2.6), 0.385, 0.5);
    mk('Unterputzdose', V(-5.66, 0.3, -3.7), 0.42, 0.5);
    mk('Zählerschrank', V(-5.45, 1.95, 0.75), 0.52, 0.645);
    mk('FI-Schutzschalter', V(-5.47, 0.98, 0.55), 0.545, 0.645);
    mk('Glasfaser-Hausanschluss', V(-8.6, -0.15, 0.05), 0.675, 0.81);
    mk('Netzwerkschrank', V(-4.7, 1.95, -0.2), 0.69, 0.81);
    mk('KNX-Taster', V(-2.35, 1.1, -0.4), 0.73, 0.81);
    mk('Netzwerkdose', V(5.62, 0.36, 3.7), 0.71, 0.81);
  }

  /* ── Kamera ── */
  const CH = (pin && pin.dataset.chapters ? pin.dataset.chapters.split(',').map(Number) : [0.25, 0.42, 0.58, 0.75, 0.92]);
  const POSES = [
    { pos: V(0.4, 25, 7.4), tgt: V(0.4, 0, -0.35), sx: 0.21 },      // Hero: Draufsicht
    { pos: V(2.0, 23.5, 13.2), tgt: V(0.2, 0, -0.2), sx: 0.19 },     // 1 Planung
    { pos: V(-14.5, 14.5, 18), tgt: V(0.6, 0.5, 0.3), sx: 0.2 },    // 2 Rohinstallation
    { pos: V(-2.9, 5.5, 2.9), tgt: V(-5.5, 1.15, 0.72), sx: 0.17 },  // 3 Zählerschrank
    { pos: V(12.5, 18.5, 16.5), tgt: V(0.4, 0.2, 0.2), sx: 0.19 },   // 4 Netzwerk & Licht
    { pos: V(-17, 5.8, 20.5), tgt: V(0.8, 1.1, 0.4), sx: 0.17 },     // 5 Übergabe
  ];
  const KEYS = [{ p: 0, i: 0 }, { p: 0.09, i: 0 }];
  CH.forEach((c, n) => { KEYS.push({ p: c - 0.035, i: n + 1 }, { p: c + 0.035, i: n + 1 }); });
  KEYS.push({ p: 1.01, i: 5 });
  const DOOR_POSE = { pos: V(-15.5, 21, 21), tgt: V(0.4, 0.8, 0.3), sx: 0.25 };
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), tA = new THREE.Vector3(), tB = new THREE.Vector3(), tmp = new THREE.Vector3();
  let shiftX = 0, shiftY = 0;
  function poseAt(P, outPos, outTgt) {
    let k = 0; while (k < KEYS.length - 2 && P > KEYS[k + 1].p) k++;
    const a = KEYS[k], b = KEYS[k + 1];
    const f = a.i === b.i ? 0 : easeIO(clamp((P - a.p) / (b.p - a.p)));
    const A = POSES[a.i], B = POSES[b.i];
    outPos.lerpVectors(A.pos, B.pos, f); outTgt.lerpVectors(A.tgt, B.tgt, f);
    // Auf dem Weg leicht anheben, damit die Kamera nicht durch Wände fährt
    outPos.y += Math.sin(f * Math.PI) * (a.i === 2 || b.i === 3 ? 2.2 : 0.8);
    return lerp(A.sx, B.sx, f);
  }

  /* ── Größe ── */
  let W = 0, H = 0;
  const resize = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    if (w === W && Math.abs(h - H) < 2 && W) return;
    W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 40 : 32; camera.updateProjectionMatrix();
  };
  resize(); addEventListener('resize', resize);

  /* ── Zustand ── */
  let P = door ? CFG.doorIdle : reduced ? 0.8 : 0, intro = reduced ? 1 : 0, introAt = null, doorTarget = CFG.doorIdle, hover = false, autoBuilt = false;
  let px = 0, py = 0, tpx = 0, tpy = 0, shown = true, lastClip = '';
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

  function update(dt, time) {
    // Sichtbarkeit
    let clip = null;
    if (door) {
      const cr = canvas.getBoundingClientRect(), dr = door.getBoundingClientRect();
      const x0 = Math.max(cr.left, dr.left), x1 = Math.min(cr.right, dr.right), y0 = Math.max(cr.top, dr.top), y1 = Math.min(cr.bottom, dr.bottom, innerHeight);
      if (x1 - x0 < 1 || y1 - y0 < 1 || cr.bottom < 0) return;
      clip = [x0 - cr.left, cr.bottom - y1, x1 - x0, y1 - y0];
    } else if (pin) {
      const r = pin.getBoundingClientRect();
      const vis = r.bottom > 0;
      if (vis !== shown) { shown = vis; canvas.style.visibility = vis ? '' : 'hidden'; if (tagHost) tagHost.style.visibility = vis ? '' : 'hidden'; }
      if (!vis) return;
    }
    resize();

    // Fortschritt
    if (introAt != null) intro = reduced ? 1 : clamp((time - introAt) / CFG.introDur);
    if (door) {
      if (!reduced && !autoBuilt && !matchMedia('(hover: hover)').matches && intro >= 1) { autoBuilt = true; setTimeout(() => (hover = true), 500); }
      doorTarget = hover ? CFG.doorBuilt : CFG.doorIdle;
      if (reduced || window.__memSnap) P = doorTarget;
      else { const d = doorTarget - P, step = CFG.doorRate * dt * (hover ? 0.42 : 0.7); P += Math.abs(d) <= step ? d : Math.sign(d) * step; }
    } else if (!reduced) {
      const p = scrollP(), k = window.__memSnap ? 1 : 1 - Math.pow(1 - CFG.smooth, dt * 60);
      P += (p - P) * k; if (Math.abs(p - P) < 1e-4) P = p;
    }
    px += (tpx - px) * (1 - Math.pow(0.95, dt * 60)); py += (tpy - py) * (1 - Math.pow(0.95, dt * 60));

    const c = CH;
    // Grundriss zeichnen (Intro), Symbole, Beschriftung
    const planInk = 1 - sstep(c[1] - 0.12, c[1] - 0.05, P);
    const rise = door ? sstep(0.32, 0.47, P) : sstep(c[1] - 0.11, c[1] - 0.03, P);
    const r = Math.max(0.006, easeIO(rise));
    wallsG.scale.y = r;
    const k = sstep(0, 0.4, rise);
    wallMat.color.lerpColors(BLACK, WALL, k); wallMat.emissive.lerpColors(INK, BLACK, k);
    edgeMat.opacity = lerp(0.0, 0.5, k) + (1 - k) * 0.0;
    pieces.forEach((p) => { const s = easeOut(clamp((intro - p.d) / 0.38)); p.m.scale.x = Math.max(0.0001, s); p.m.visible = s > 0.001; });
    const lintelOn = sstep(0.7, 0.95, rise);
    lintels.forEach((p) => { p.m.visible = lintelOn > 0.01; p.m.scale.set(1, Math.max(0.001, lintelOn), 1); });
    glasses.forEach((p) => { p.m.visible = rise > 0.9; });
    // Technik erscheint erst, wenn die Wände stehen
    const tech = easeOut(sstep(0.82, 1, rise));
    zs.visible = nsG.visible = tech > 0.001; zs.scale.set(1, Math.max(0.001, tech), 1); nsG.scale.set(1, Math.max(0.001, tech), 1);
    const fixIn = door ? sstep(0.68, 0.74, P) : sstep(c[3] - 0.04, c[3] - 0.01, P);
    lights.forEach((L) => { L.f.visible = fixIn > 0.001; L.f.scale.setScalar(Math.max(0.001, pop(fixIn))); });
    const symIn = door ? sstep(0.2, 0.26, P) : sstep(c[0] - 0.07, c[0] - 0.02, P);
    const symA = symIn * (1 - sstep(0.05, 0.4, rise)) * clamp(intro * 1.6 - 0.6);
    symMatP.opacity = symA; symMatD.opacity = symA * 0.95;
    symbols.forEach((s, i) => { const f = clamp(symIn * 1.3 - (i % 9) * 0.03); s.scale.setScalar(Math.max(0.0001, pop(f))); });
    arcMat.opacity = clamp(intro * 1.4 - 0.4) * 0.7 * planInk;
    dimMat.opacity = clamp(intro * 1.4 - 0.5) * 0.6 * planInk;

    // Leitungen
    const tP = door ? sstep(0.4, 0.58, P) : sstep(c[1] - 0.045, c[1] + 0.05, P);
    const tD = door ? sstep(0.6, 0.74, P) : sstep(c[3] - 0.065, c[3] + 0.0, P);
    const tF = door ? sstep(0.58, 0.66, P) : sstep(c[3] - 0.095, c[3] - 0.05, P);
    powerU.uDraw.value = tP * 1.001; dataU.uDraw.value = tD * 1.001; fiberU.uDraw.value = tF * 1.001;
    powerU.uTime.value = dataU.uTime.value = fiberU.uTime.value = time;
    const flow = door ? sstep(0.56, 0.64, P) : sstep(c[2] - 0.03, c[2] + 0.01, P);
    powerU.uFlow.value = flow * (reduced ? 0 : 1); dataU.uFlow.value = sstep(0.95, 1, tD) * (reduced ? 0 : 1); fiberU.uFlow.value = sstep(0.9, 1, tF) * (reduced ? 0 : 0.8);
    boxes.forEach((b) => {
      const tt = b.net === 'data' ? tD : tP;
      b.bx.scale.setScalar(Math.max(0.0001, tt >= b.t - 0.002 ? pop(clamp((tt - b.t + 0.002) / 0.05)) : 0));
    });
    const cover = door ? sstep(0.74, 0.8, P) : sstep(c[4] - 0.09, c[4] - 0.05, P);
    boxes.forEach((b, i) => { const f = clamp(cover * 1.6 - (i % 7) * 0.08); b.pl.scale.setScalar(Math.max(0.0001, pop(f))); });

    // Zählerschrank
    const open = door ? sstep(0.5, 0.6, P) : sstep(c[2] - 0.07, c[2] - 0.02, P) * (1 - sstep(c[4] - 0.07, c[4] - 0.03, P) * 0.9);
    zsHinge.rotation.y = -easeOut(open) * 1.85;
    const zsOn = door ? sstep(0.55, 0.62, P) : sstep(c[2] - 0.025, c[2] + 0.02, P);
    zsLedMat.opacity = zsOn * (0.75 + 0.25 * Math.sin(time * 3.1));
    zsGlow.intensity = zsOn * open * 1.6;
    dispMat.color.lerpColors(DISP_OFF, DISP_ON, zsOn);
    nsLedMat.opacity = sstep(0.4, 1, tD) * (0.6 + 0.4 * Math.sin(time * 9.0));

    // Licht
    const lightA = door ? 0.74 : c[3] - 0.01;
    let anyOn = 0;
    lights.forEach((L, i) => {
      const on = door ? sstep(lightA + i * 0.004, lightA + 0.03 + i * 0.004, P) : sstep(lightA + i * 0.0045, lightA + 0.025 + i * 0.0045, P);
      L.on = on; anyOn = Math.max(anyOn, on);
    });
    knx.forEach((s) => { s.led.material.opacity = sstep(0.0, 0.6, anyOn); });
    ledMat.opacity = sstep(0.0, 0.6, anyOn);

    // Abend + Dach (nur auf der Seite)
    const dusk = door ? 0 : sstep(c[4] - 0.08, c[4] - 0.005, P);
    const roofIn = door ? 0 : sstep(c[4] - 0.075, c[4] - 0.015, P);
    roof.visible = roofIn > 0.001;
    roof.position.set(0, lerp(10.5, WH + 0.15, easeOut(roofIn)), 0);
    roofMat.opacity = clamp(roofIn * 3);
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
    lights.forEach((L) => { L.cu.uA.value = L.on * lerp(0.42, 0.3, dusk); L.pm.opacity = L.on * lerp(0.95, 0.85, dusk); });
    glassMat.emissiveIntensity = dusk * 1.25 * anyOn;
    spillMat.opacity = dusk * anyOn * 0.55; glassMat.opacity = lerp(0.28, 0.75, dusk * anyOn);
    powerU.uGlow.value = dusk * 0.9; dataU.uGlow.value = dusk * 0.8; fiberU.uGlow.value = dusk;
    edgeMat.opacity *= lerp(1, 0.55, dusk);

    // Kamera
    let sx;
    if (door) { camPos.copy(DOOR_POSE.pos); camTgt.copy(DOOR_POSE.tgt); sx = DOOR_POSE.sx; }
    else sx = poseAt(reduced ? CH[3] : P, camPos, camTgt);
    const portrait = W / H < 0.8;
    if (portrait) { tmp.subVectors(camPos, camTgt).multiplyScalar(door ? 1.75 : lerp(1.85, 1.55, sstep(0.07, 0.2, P))); camPos.copy(camTgt).add(tmp); shiftX = 0; shiftY = door ? -0.2 : lerp(-0.2, 0.13, sstep(0.07, 0.2, P)); }
    else { shiftX = sx; shiftY = door ? 0.02 : 0; }
    camPos.x += px * (door ? 0.8 : 1.1); camPos.y -= py * 0.6;
    camera.position.copy(camPos); camera.lookAt(camTgt);
    camera.setViewOffset(W, H, -W * shiftX, H * shiftY, W, H);

    // Beschriftungen
    if (TAGS.length) {
      TAGS.forEach((tg) => {
        const vis = (tg.a < 0 ? intro > 0.85 : P >= tg.a) && P < tg.b;
        if (vis) {
          tA.copy(tg.pos).project(camera);
          const x = (tA.x * 0.5 + 0.5) * W, y = (-tA.y * 0.5 + 0.5) * H;
          const inView = tA.z < 1 && x > 8 && x < W - 8 && y > 60 && y < H - 8;
          tg.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
          if (inView !== tg.shown) { tg.shown = inView; tg.el.classList.toggle('is-on', inView); }
        } else if (tg.shown) { tg.shown = false; tg.el.classList.remove('is-on'); }
      });
    }

    if (clip) {
      const key = clip.map((v) => v.toFixed(0)).join(',');
      renderer.setScissorTest(true); renderer.setScissor(clip[0], clip[1], clip[2], clip[3]);
      if (key !== lastClip) lastClip = key;
    }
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
  try { const c = document.createElement('canvas'); ok = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) {}
  // Reduzierte Bewegung auf der Neubau-Seite: Kapitel als normale Liste, ohne 3D
  if (!ok || (page === 'nb' && reduced)) { root.classList.add('no-nbgl'); return; }
  let sc = null;
  try {
    if (page === 'nb') sc = createNeubau($('#nb-gl'), { section: $('#bauphasen'), hero: $('.nbhero'), tags: $('#nb-tags') });
    else sc = createNeubau($('#nb-gl'), { door: $('.door--nb') });
  } catch (e) { console.warn('[mem:neubau]', e); }
  if (!sc) { root.classList.add('no-nbgl'); return; }
  root.classList.add('nbgl');
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    try { sc && sc.update(dt, now / 1000); } catch (e) { console.warn('[mem:neubau]', e); sc = null; }
  };
  (window.__memFrames = window.__memFrames || []).push(frame);
  window.__memTick = (ms) => { window.__memClock = ms; window.__memFrames.forEach((f) => f(ms)); };
  const loop = (now) => { if (!document.hidden && window.__memClock == null) frame(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  requestAnimationFrame(() => requestAnimationFrame(() => dispatchEvent(new CustomEvent('mem:nb-ready'))));
})();
