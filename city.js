/* AI-офис 3D — «Офис 3D агентов» (макро-уровень).
   Визуал по референсу: вода, светлая плитка, газоны, дороги; высотки с процедурными
   текстурами стекла (сетка окон, отражение неба, огни), криволинейный «Парус»,
   закрученная «Эволюция», медный «Меркурий», близнецы со шпилем, белые короны,
   ротонда. Офисные башни кликабельны. */
(() => {
  'use strict';
  const canvas = document.getElementById('city-canvas');
  if (!canvas || !window.THREE) return;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvas.clientWidth || 900, canvas.clientHeight || 640, false);
  if (renderer.outputEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (renderer.toneMapping !== undefined) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x86aecb);
  scene.fog = new THREE.Fog(0x86aecb, 150, 470);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 900);

  const hemi = new THREE.HemisphereLight(0xeaf2fa, 0x8e959c, 0.30);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff3e2, 1.55);
  sun.position.set(52, 92, 44);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 320;
  sun.shadow.camera.left = -85;
  sun.shadow.camera.right = 85;
  sun.shadow.camera.top = 85;
  sun.shadow.camera.bottom = -85;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbfd6ea, 0.12);
  fill.position.set(-34, 44, -30);
  scene.add(fill);

  // окружение, небо и пресеты времени суток
  const SKY_W = 512, SKY_H = 256;
  const PRESETS = {
    day: {
      skyTop: '#5f9bd1', skyMid: '#a7c9e5', skyHor: '#e4edf4', skyBottom: '#7f9fb8',
      fog: '#86aecb', fogNear: 150, fogFar: 470,
      sun: '#fff3e2', sunInt: 1.55, sunPos: [52, 92, 44],
      hemiSky: '#eaf2fa', hemiGround: '#8e959c', hemiInt: 0.30,
      fill: '#bfd6ea', fillInt: 0.12,
      exposure: 0.92, windowGlow: 0.10, glassGlow: 0.06,
      lamp: '#cfe4ff', beams: false, stars: 0.0, clouds: 0.55,
      cars: 0.0, aviation: 0.3, foam: 0.34, reflLamp: 0.55, reflTower: 0.30,
      water: '#ffffff', waterRough: 0.12, waterEnv: 0.75, fx: 0.26, drone: 0.4
    },
    golden: {
      skyTop: '#4f7fb5', skyMid: '#e7b47f', skyHor: '#ffd9a6', skyBottom: '#b07a58',
      fog: '#d8a982', fogNear: 140, fogFar: 450,
      sun: '#ffb765', sunInt: 1.75, sunPos: [-78, 30, -34],
      hemiSky: '#ffd9b0', hemiGround: '#7a6a60', hemiInt: 0.28,
      fill: '#9fb3d6', fillInt: 0.10,
      exposure: 0.96, windowGlow: 0.28, glassGlow: 0.05,
      lamp: '#ffe0b0', beams: false, stars: 0.0, clouds: 0.75,
      cars: 0.35, aviation: 0.5, foam: 0.34, reflLamp: 0.8, reflTower: 0.5,
      water: '#ffe3c4', waterRough: 0.14, waterEnv: 0.85, fx: 0.32, drone: 0.5
    },
    dusk: {
      skyTop: '#1e2c55', skyMid: '#4a4f86', skyHor: '#c98a86', skyBottom: '#2c3350',
      fog: '#514a6a', fogNear: 120, fogFar: 430,
      sun: '#ff8f6b', sunInt: 0.55, sunPos: [-88, 10, -20],
      hemiSky: '#8f9fd0', hemiGround: '#4a4a5c', hemiInt: 0.26,
      fill: '#7c8fc4', fillInt: 0.10,
      exposure: 0.98, windowGlow: 0.62, glassGlow: 0.04,
      lamp: '#ffd9a6', beams: true, stars: 0.35, clouds: 0.55,
      cars: 0.85, aviation: 0.85, foam: 0.32, reflLamp: 0.95, reflTower: 0.75,
      water: '#c9b0cc', waterRough: 0.16, waterEnv: 0.85, fx: 0.42, drone: 0.8
    },
    night: {
      skyTop: '#060d1c', skyMid: '#0d1830', skyHor: '#1c2a46', skyBottom: '#070d18',
      fog: '#0a1220', fogNear: 120, fogFar: 420,
      sun: '#9fb6e8', sunInt: 0.22, sunPos: [38, 78, -46],
      hemiSky: '#31456a', hemiGround: '#141a24', hemiInt: 0.22,
      fill: '#5a6e9a', fillInt: 0.06,
      exposure: 1.0, windowGlow: 1.15, glassGlow: 0.02,
      lamp: '#ffe3a8', beams: true, stars: 1.0, clouds: 0.28,
      cars: 1.0, aviation: 1.0, foam: 0.28, reflLamp: 1.0, reflTower: 0.95,
      water: '#7d92bd', waterRough: 0.18, waterEnv: 0.8, fx: 0.55, drone: 1.0
    }
  };

  const shaderShared = { fresnel: { value: 0.45 }, sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.35) } };
  const sunDirWorld = new THREE.Vector3(52, 92, 44);

  function sunSpot(kind) {
    if (kind === 'golden') return { x: SKY_W * 0.20, y: SKY_H * 0.455 };
    if (kind === 'dusk') return { x: SKY_W * 0.21, y: SKY_H * 0.49 };
    if (kind === 'night') return { x: SKY_W * 0.67, y: SKY_H * 0.24 };
    return { x: SKY_W * 0.78, y: SKY_H * 0.17 };
  }

  function makeSkyBase(kind) {
    const P = PRESETS[kind] || PRESETS.day;
    const cv = document.createElement('canvas'); cv.width = SKY_W; cv.height = SKY_H;
    const g = cv.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, SKY_H);
    grd.addColorStop(0, P.skyTop);
    grd.addColorStop(0.40, P.skyMid);
    grd.addColorStop(0.50, P.skyHor);
    grd.addColorStop(0.56, P.skyHor);
    grd.addColorStop(0.72, P.skyBottom);
    grd.addColorStop(1, P.skyBottom);
    g.fillStyle = grd; g.fillRect(0, 0, SKY_W, SKY_H);
    if (P.stars > 0) {
      for (let i = 0; i < 280; i++) {
        const x = Math.random() * SKY_W, y = Math.random() * SKY_H * 0.46;
        const a = (0.22 + Math.random() * 0.7) * P.stars;
        g.fillStyle = 'rgba(228,238,255,' + a.toFixed(3) + ')';
        const r = Math.random() < 0.12 ? 1.6 : 0.7 + Math.random() * 0.6;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    }
    if (kind === 'night' || kind === 'dusk') {
      const cn = kind === 'night' ? 5 : 2;
      g.strokeStyle = 'rgba(200,220,255,' + (kind === 'night' ? 0.28 : 0.14) + ')';
      g.lineWidth = 1;
      for (let cc = 0; cc < cn; cc++) {
        let px = Math.random() * SKY_W, py = Math.random() * SKY_H * 0.36;
        g.beginPath(); g.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
          px += (Math.random() - 0.35) * 46; py += (Math.random() - 0.5) * 26;
          g.lineTo(px, py);
          g.fillStyle = 'rgba(235,242,255,0.85)'; g.beginPath(); g.arc(px, py, 1.4, 0, Math.PI * 2); g.fill();
        }
        g.stroke();
      }
      const mm = sunSpot(kind);
      const mr = kind === 'night' ? 13 : 9;
      g.fillStyle = 'rgba(236,242,255,0.92)'; g.beginPath(); g.arc(mm.x, mm.y, mr, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(20,30,52,0.85)'; g.beginPath(); g.arc(mm.x + mr * 0.5, mm.y - mr * 0.15, mr * 0.92, 0, Math.PI * 2); g.fill();
    }
    if (kind === 'night') {
      for (let ai = 0; ai < 3; ai++) {
        const ax = SKY_W * (0.2 + ai * 0.24), aw = 90 + ai * 30, ah = 60;
        const agr = g.createLinearGradient(0, SKY_H * 0.12, 0, SKY_H * 0.12 + ah);
        agr.addColorStop(0, 'rgba(120,255,190,0)'); agr.addColorStop(0.45, 'rgba(120,255,190,0.18)'); agr.addColorStop(0.75, 'rgba(170,140,255,0.12)'); agr.addColorStop(1, 'rgba(120,255,190,0)');
        g.fillStyle = agr; g.beginPath(); g.ellipse(ax, SKY_H * 0.12 + ah * 0.5, aw, ah * 0.5, 0, 0, Math.PI * 2); g.fill();
      }
    }
    const sp = sunSpot(kind);
    const rg = g.createRadialGradient(sp.x, sp.y, 2, sp.x, sp.y, 96);
    if (kind === 'night') {
      rg.addColorStop(0, 'rgba(228,238,255,0.92)');
      rg.addColorStop(0.10, 'rgba(200,216,250,0.50)');
      rg.addColorStop(0.42, 'rgba(150,175,230,0.12)');
      rg.addColorStop(1, 'rgba(150,175,230,0)');
    } else if (kind === 'golden' || kind === 'dusk') {
      rg.addColorStop(0, 'rgba(255,238,196,0.95)');
      rg.addColorStop(0.16, 'rgba(255,186,118,0.62)');
      rg.addColorStop(0.52, 'rgba(255,152,92,0.20)');
      rg.addColorStop(1, 'rgba(255,152,92,0)');
    } else {
      rg.addColorStop(0, 'rgba(255,252,240,0.92)');
      rg.addColorStop(0.32, 'rgba(255,250,235,0.35)');
      rg.addColorStop(1, 'rgba(255,250,235,0)');
    }
    g.fillStyle = rg; g.fillRect(0, 0, SKY_W, SKY_H);
    const hz = g.createLinearGradient(0, SKY_H * 0.46, 0, SKY_H * 0.62);
    hz.addColorStop(0, 'rgba(255,255,255,0)');
    hz.addColorStop(0.5, 'rgba(255,255,255,' + (kind === 'night' ? 0.045 : 0.16) + ')');
    hz.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hz; g.fillRect(0, SKY_H * 0.44, SKY_W, SKY_H * 0.2);
    return cv;
  }

  function makeSkyClouds(kind) {
    const P = PRESETS[kind] || PRESETS.day;
    const cv = document.createElement('canvas'); cv.width = SKY_W; cv.height = SKY_H;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, SKY_W, SKY_H);
    const ccol = kind === 'golden' ? '255,226,196' : (kind === 'dusk' ? '224,196,214' : (kind === 'night' ? '140,162,200' : '255,255,255'));
    const nClouds = Math.round(8 + 12 * P.clouds);
    for (let i = 0; i < nClouds; i++) {
      const cx = Math.random() * SKY_W;
      const cy = SKY_H * (0.15 + Math.random() * 0.33);
      const cw = 44 + Math.random() * 96;
      const ch = 8 + Math.random() * 16;
      const alpha = (0.10 + Math.random() * 0.24) * P.clouds;
      for (let k = 0; k < 5; k++) {
        const px = cx + (Math.random() - 0.5) * cw, py = cy + (Math.random() - 0.5) * ch;
        const rr = 10 + Math.random() * 26;
        const cg = g.createRadialGradient(px, py, 1, px, py, rr);
        cg.addColorStop(0, 'rgba(' + ccol + ',' + alpha.toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(' + ccol + ',0)');
        g.fillStyle = cg; g.beginPath(); g.arc(px, py, rr, 0, Math.PI * 2); g.fill();
      }
    }
    return cv;
  }

  const skyBaseCanvases = {}, skyCloudCanvases = {}, skyFullCanvases = {};
  const skyTexCache = {}, skyCloudTexCache = {}, envCache = {};
  let pmrem = null, skyMat = null, cloudMat = null, cloudMesh = null, skyMesh = null;

  function getSkyBaseCanvas(kind) {
    return skyBaseCanvases[kind] || (skyBaseCanvases[kind] = makeSkyBase(kind));
  }
  function getSkyCloudCanvas(kind) {
    return skyCloudCanvases[kind] || (skyCloudCanvases[kind] = makeSkyClouds(kind));
  }
  function getSkyFullCanvas(kind) {
    if (!skyFullCanvases[kind]) {
      const a = getSkyBaseCanvas(kind), b = getSkyCloudCanvas(kind);
      const cv = document.createElement('canvas'); cv.width = SKY_W; cv.height = SKY_H;
      const g = cv.getContext('2d');
      g.drawImage(a, 0, 0);
      g.drawImage(b, 0, 0);
      skyFullCanvases[kind] = cv;
    }
    return skyFullCanvases[kind];
  }

  function getSkyTex(kind) {
    if (!skyTexCache[kind]) {
      const tex = new THREE.CanvasTexture(getSkyBaseCanvas(kind));
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
      if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      skyTexCache[kind] = tex;
    }
    return skyTexCache[kind];
  }
  function getCloudTex(kind) {
    if (!skyCloudTexCache[kind]) {
      const tex = new THREE.CanvasTexture(getSkyCloudCanvas(kind));
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
      if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      skyCloudTexCache[kind] = tex;
    }
    return skyCloudTexCache[kind];
  }
  function getEnv(kind) {
    if (!envCache[kind]) {
      try {
        if (!pmrem) { pmrem = new THREE.PMREMGenerator(renderer); try { pmrem.compileEquirectangularShader(); } catch (e) {} }
        const eq = new THREE.CanvasTexture(getSkyFullCanvas(kind));
        eq.mapping = THREE.EquirectangularReflectionMapping;
        if (eq.encoding !== undefined) eq.encoding = THREE.sRGBEncoding;
        envCache[kind] = pmrem.fromEquirectangular(eq).texture;
        eq.dispose();
      } catch (e) { envCache[kind] = null; }
    }
    return envCache[kind];
  }

  let cubeCam = null, cubeRT = null;
  function getCubeEnv(kind) {
    if (cubeEnvCache[kind]) return cubeEnvCache[kind];
    try {
      if (!cubeRT) cubeRT = new THREE.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      if (!cubeCam) { cubeCam = new THREE.CubeCamera(0.5, 900, cubeRT); cubeCam.position.set(0, 34, 26); scene.add(cubeCam); }
      cubeCam.update(renderer, scene);
      if (!pmrem) { pmrem = new THREE.PMREMGenerator(renderer); try { pmrem.compileEquirectangularShader(); } catch (e) {} }
      const tex = pmrem.fromCubemap(cubeRT.texture).texture;
      cubeEnvCache[kind] = tex;
      return tex;
    } catch (e) { return null; }
  }

  function applySky(kind) {
    const P = PRESETS[kind] || PRESETS.day;
    if (skyMat) { skyMat.map = getSkyTex(kind); skyMat.needsUpdate = true; }
    if (cloudMat) { cloudMat.map = getCloudTex(kind); cloudMat.needsUpdate = true; }
    let env = null;
    try { if (quality !== 'low' && world && world.children && world.children.length) env = getCubeEnv(kind); } catch (e) { env = null; }
    if (!env) env = getEnv(kind);
    if (env) scene.environment = env;
    scene.background.set(P.fog);
    scene.fog.color.set(P.fog);
    scene.fog.near = P.fogNear;
    scene.fog.far = P.fogFar;
  }

  (function setupSky() {
    try {
      skyMat = new THREE.MeshBasicMaterial({ map: getSkyTex('day'), side: THREE.BackSide, fog: false, depthWrite: false });
      skyMesh = new THREE.Mesh(new THREE.SphereGeometry(830, 32, 20), skyMat);
      skyMesh.renderOrder = -10;
      scene.add(skyMesh);
      cloudMat = new THREE.MeshBasicMaterial({ map: getCloudTex('day'), side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, opacity: 0.95 });
      cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(822, 32, 20), cloudMat);
      cloudMesh.renderOrder = -9;
      scene.add(cloudMesh);
      applySky('day');
    } catch (e) { /* без неба */ }
  })();

  // --------------------------------------------------------------- мир
  const world = new THREE.Group();
  scene.add(world);
  const hitMeshes = [];
  let data = [];
  let pickCb = null;
  let night = false;
  let glowMats = [];
  let glassMats = [];
  let animated = [];     // материалы с анимацией текстуры (вода)
  const towers = {};
  let towerGroups = [];
  let facadeMats = [];       // материалы фасадов (эмиссия окон по времени суток)
  let aviation = [];         // красные маячки на шпилях
  let steamPuffs = [];       // пар из решёток
  let drones = [];           // дроны-огни
  let birds = [];            // птицы
  let timePreset = 'day';
  let lastDayPreset = 'day';
  let post = {};             // ссылки на объекты сцены для пресетов и анимации
  let pulseRings = [];       // пульс активности у башен
  let elevators = [];        // огоньки лифтов в стёклах
  let hoverRing = null, hoverCb = null, lastHover = null;
  let cubeEnvCache = {};
  let weatherKind = 'clear';
  let pedBodyGeo = null, pedHeadGeo = null, pedHeadMat = null;
  let audioCtx = null, ambGain = null, ambSrc = null;
  let tourOn = false, tourIdx = 0, tourTimer = 0;
  let blendState = null;
  let quality = 'high';
  let statusMap = {};
  let viewCb = null;
  let umbrellas = [], umbGeo = null, umbMat = null;
  let sunGlareEl = null;
  let season = 'summer';
  let theme = 'home';
  let themeTreeCols = ['#3f8a50', '#4a9a58', '#357a46'];
  let treeCanopies = [], winterCaps = [], winterGroup = null, roadMats = [];
  let fireworkBursts = [], reactSprites = [];
  let guestSprites = new Map();
  let shootTimer = 0, shooters = [];

  const KIND_ICON = {
    'юристы': '⚖️', 'разработка': '💻', 'маркетинг': '📣', 'финансы': '💰',
    'hr': '🤝', 'дизайн': '🎨', 'поддержка': '🎧', 'аналитика': '📊',
    'продажи': '🤝', 'закупки': '📦'
  };

  // Палитра из референса
  const PAL = {
    water: '#3c76a2',
    plaza: '#b4bbc2',
    curb: '#e6e9ec',
    road: '#60666e',
    lawn: '#6f7d3b',
    lawn2: '#82913f',
    white: '#e6eaee',
    light: '#d5dade',
    steel: '#9aa5ae',
    glassDark: '#3d4f5c',
    glassGray: '#465a6e',
    glassBlue: '#374d63',
    glassTeal: '#2a7078',
    glassTeal2: '#1f6574',
    glassGreen: '#2e7f55',
    copper: '#a84a1e',
    copper2: '#d87a42',
    darkTower: '#434d58',
    lowDark: '#434e59',
    crown: '#f1f3f5'
  };

  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  function mixHex(a, b, t) {
    const A = parseInt(String(a).slice(1), 16), B = parseInt(String(b).slice(1), 16);
    const ar = (A >> 16) & 255, ag = (A >> 8) & 255, ab = A & 255;
    const br = (B >> 16) & 255, bg = (B >> 8) & 255, bb = B & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
  }

  function makeCanvasTex(w, h, draw, repeat) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    draw(g, w, h);
    const tex = new THREE.CanvasTexture(cv);
    if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    if (repeat) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat[0], repeat[1]); }
    return tex;
  }

  // Текстура стеклянного фасада: градиент неба, сетка этажей и стоек, «зажжённые» окна
  function facadeTex(baseHex, opts) {
    opts = opts || {};
    const rows = opts.rows || 28;
    const cols = opts.cols || 10;
    const style = opts.style === undefined ? 0 : (opts.style | 0);
    const lcv = document.createElement('canvas');
    lcv.width = 256; lcv.height = 512;
    const lg = lcv.getContext('2d');
    lg.fillStyle = '#000'; lg.fillRect(0, 0, 256, 512);
    const tex = makeCanvasTex(256, 512, function (g, w, h) {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, mixHex(baseHex, '#e6f2fb', 0.42));
      grd.addColorStop(0.32, mixHex(baseHex, '#cfe4f4', 0.16));
      grd.addColorStop(0.7, baseHex);
      grd.addColorStop(1, mixHex(baseHex, '#141d28', 0.45));
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      // мягкие отражения (облака/солнце) и тёмные пятна по всей высоте
      for (let b = 0; b < 5; b++) {
        const bx = Math.random() * w, by = Math.random() * h;
        const br = 40 + Math.random() * 75;
        const rg = g.createRadialGradient(bx, by, 4, bx, by, br);
        rg.addColorStop(0, 'rgba(235,245,255,0.15)');
        rg.addColorStop(1, 'rgba(235,245,255,0)');
        g.fillStyle = rg; g.fillRect(0, 0, w, h);
      }
      for (let b = 0; b < 4; b++) {
        const bx = Math.random() * w, by = Math.random() * h;
        const br = 45 + Math.random() * 65;
        const rg = g.createRadialGradient(bx, by, 4, bx, by, br);
        rg.addColorStop(0, 'rgba(10,20,30,0.13)');
        rg.addColorStop(1, 'rgba(10,20,30,0)');
        g.fillStyle = rg; g.fillRect(0, 0, w, h);
      }
      g.globalAlpha = 0.08;
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 8; i++) g.fillRect(0, ((i * 67) % 512), w, 7 + (i % 3) * 5);
      g.globalAlpha = 1;
      const rh = h / rows;
      const cw = w / cols;
      // неоднородность панелей: часть стёкол светлее/темнее
      for (let pr = 0; pr < rows; pr++) {
        for (let pc = 0; pc < cols; pc++) {
          if (Math.random() < 0.3) {
            g.fillStyle = Math.random() < 0.55
              ? 'rgba(220,236,250,' + (0.05 + Math.random() * 0.1) + ')'
              : 'rgba(10,22,34,' + (0.06 + Math.random() * 0.1) + ')';
            g.fillRect(pc * cw + cw * 0.08, pr * rh + rh * 0.1, cw * 0.84, rh * 0.8);
          }
        }
      }
      // тёмные швы между панелями (толщина зависит от типа фасада)
      g.strokeStyle = 'rgba(8,18,28,0.32)';
      g.lineWidth = Math.max(1, rh * (style === 1 ? 0.22 : (style === 2 ? 0.08 : 0.1)));
      for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(0, r * rh + rh * 0.14); g.lineTo(w, r * rh + rh * 0.14); g.stroke(); }
      g.lineWidth = Math.max(1, cw * (style === 2 ? 0.2 : (style === 1 ? 0.05 : 0.09)));
      for (let c2 = 0; c2 <= cols; c2++) { g.beginPath(); g.moveTo(c2 * cw + cw * 0.5, 0); g.lineTo(c2 * cw + cw * 0.5, h); g.stroke(); }
      // тип 1: тёмные межэтажные пояса; тип 2: сильные вертикальные рёбра
      if (style === 1) {
        g.fillStyle = 'rgba(12,22,34,0.42)';
        for (let r = 0; r <= rows; r++) g.fillRect(0, r * rh - rh * 0.06, w, rh * 0.2);
      }
      if (style === 2) {
        g.fillStyle = 'rgba(10,20,32,0.3)';
        for (let c2 = 0; c2 <= cols; c2++) g.fillRect(c2 * cw + cw * 0.42, 0, cw * 0.16, h);
      }
      // тип 3: крупные панели с диагональным бликом
      if (style === 3) {
        const sh = g.createLinearGradient(0, 0, w, h);
        sh.addColorStop(0, 'rgba(255,255,255,0)');
        sh.addColorStop(0.42, 'rgba(235,245,255,0.16)');
        sh.addColorStop(0.5, 'rgba(255,255,255,0.24)');
        sh.addColorStop(0.58, 'rgba(235,245,255,0.12)');
        sh.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = sh; g.fillRect(0, 0, w, h);
      }
      // светлые переплёты
      const hFrame = style === 1 ? 0.26 : (style === 2 ? 0.13 : (style === 3 ? 0.1 : 0.17));
      const vFrame = style === 2 ? 0.24 : (style === 1 ? 0.07 : (style === 3 ? 0.1 : 0.14));
      g.strokeStyle = 'rgba(246,249,252,0.66)';
      g.lineWidth = Math.max(1, rh * hFrame);
      for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(0, r * rh); g.lineTo(w, r * rh); g.stroke(); }
      g.strokeStyle = 'rgba(240,244,248,' + (style === 2 ? 0.85 : (style === 1 ? 0.3 : 0.42)) + ')';
      g.lineWidth = Math.max(1, cw * vFrame);
      for (let c2 = 0; c2 <= cols; c2++) { g.beginPath(); g.moveTo(c2 * cw, 0); g.lineTo(c2 * cw, h); g.stroke(); }
      const lit = opts.lit === undefined ? 0.08 : opts.lit;
      for (let r2 = 0; r2 < rows; r2++) {
        for (let c3 = 0; c3 < cols; c3++) {
          if (Math.random() < lit) {
            g.fillStyle = 'rgba(255,238,196,' + (0.22 + Math.random() * 0.34) + ')';
            g.fillRect(c3 * cw + cw * 0.16, r2 * rh + rh * 0.24, cw * 0.68, rh * 0.54);
          }
        }
      }
      // жалюзи/шторы и лёгкая глубина окон
      for (let r5 = 0; r5 < rows; r5++) {
        for (let c6 = 0; c6 < cols; c6++) {
          const x0 = c6 * cw + cw * 0.16, y0 = r5 * rh + rh * 0.24, ww = cw * 0.68, hh = rh * 0.54;
          if (Math.random() < 0.16) {
            const bh = hh * (0.25 + Math.random() * 0.55);
            g.fillStyle = 'rgba(24,34,46,' + (0.22 + Math.random() * 0.2).toFixed(2) + ')';
            g.fillRect(x0, y0, ww, bh);
            for (let l = 1; l < 4; l++) { g.fillStyle = 'rgba(210,225,240,0.06)'; g.fillRect(x0, y0 + bh * l / 4, ww, Math.max(1, bh * 0.06)); }
          } else if (Math.random() < 0.10) {
            g.fillStyle = 'rgba(225,235,245,' + (0.10 + Math.random() * 0.12).toFixed(2) + ')';
            g.fillRect(x0, y0, ww * (0.18 + Math.random() * 0.2), hh);
          }
          g.fillStyle = 'rgba(6,14,22,0.35)'; g.fillRect(x0, y0, ww, Math.max(1, rh * 0.06));
          g.fillStyle = 'rgba(6,14,22,0.25)'; g.fillRect(x0, y0, Math.max(1, cw * 0.05), hh);
        }
      }
      // силуэты людей и мониторов в части окон (лёгкая «жизнь» за стеклом)
      for (let r6 = 0; r6 < rows; r6++) {
        for (let c7 = 0; c7 < cols; c7++) {
          if (Math.random() < 0.11) {
            const x0 = c7 * cw + cw * 0.16, y0 = r6 * rh + rh * 0.24, ww = cw * 0.68, hh = rh * 0.54;
            g.fillStyle = 'rgba(8,16,24,0.42)';
            g.fillRect(x0 + ww * 0.10, y0 + hh * 0.55, ww * 0.36, hh * 0.32);
            g.beginPath(); g.arc(x0 + ww * 0.68, y0 + hh * 0.42, hh * 0.15, 0, Math.PI * 2); g.fill();
            g.fillRect(x0 + ww * 0.55, y0 + hh * 0.55, ww * 0.26, hh * 0.35);
          }
        }
      }
      // карта ночных огней: тёплые/холодные окна, редкие тёмные этажи, светлый холл внизу
      const litP = opts.nightLit === undefined ? 0.30 : opts.nightLit;
      for (let r4 = 0; r4 < rows; r4++) {
        const floorDark = Math.random() < 0.07;
        for (let c5 = 0; c5 < cols; c5++) {
          const p = Math.random();
          if (floorDark && p > 0.18) continue;
          if (p < litP) {
            const warm = Math.random() < 0.72;
            const a = 0.30 + Math.random() * 0.55;
            lg.fillStyle = warm
              ? 'rgba(255,' + (168 + Math.floor(Math.random() * 62)) + ',' + (82 + Math.floor(Math.random() * 78)) + ',' + a.toFixed(2) + ')'
              : 'rgba(' + (176 + Math.floor(Math.random() * 50)) + ',' + (214 + Math.floor(Math.random() * 30)) + ',255,' + (a * 0.85).toFixed(2) + ')';
            lg.fillRect(c5 * cw + cw * 0.16, r4 * rh + rh * 0.24, cw * 0.68, rh * 0.54);
          }
        }
      }
      const lob = lg.createLinearGradient(0, h * 0.86, 0, h);
      lob.addColorStop(0, 'rgba(255,214,150,0)');
      lob.addColorStop(1, 'rgba(255,214,150,0.35)');
      lg.fillStyle = lob; lg.fillRect(0, h * 0.86, w, h * 0.14);
    });
    tex.lightsCanvas = lcv;
    return tex;
  }

  function stdMat(hex, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: C(hex),
      roughness: rough === undefined ? 0.85 : rough,
      metalness: metal || 0,
      envMapIntensity: 0.22
    });
  }

  function glassMat(hex, metal, rough, em) {
    const col = C(hex);
    const m = new THREE.MeshStandardMaterial({
      color: col,
      metalness: metal === undefined ? 0.5 : metal,
      roughness: rough === undefined ? 0.16 : rough,
      emissive: col.clone().multiplyScalar(em === undefined ? 0.06 : em),
      emissiveIntensity: 1,
      envMapIntensity: 0.85
    });
    glassMats.push(m);
    return m;
  }

  // стеклянный фасад с текстурой (сетка окон и отражения)
  let glassNrm = null;
  function getGlassNormal() {
    if (glassNrm) return glassNrm;
    glassNrm = makeCanvasTex(128, 128, function (g, w, h) {
      g.fillStyle = '#8080ff'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        const y = (i + 0.5) * h / 8;
        g.fillStyle = '#7a86ff'; g.fillRect(0, y - 2, w, 4);
        g.fillStyle = '#867aff'; g.fillRect(0, y + 3, w, 2);
      }
      for (let i = 0; i < 4; i++) {
        const x = (i + 0.5) * w / 4;
        g.fillStyle = '#8a80ff'; g.fillRect(x - 2, 0, 4, h);
        g.fillStyle = '#7680ff'; g.fillRect(x + 3, 0, 2, h);
      }
    });
    glassNrm.encoding = THREE.LinearEncoding;
    glassNrm.wrapS = THREE.RepeatWrapping;
    glassNrm.wrapT = THREE.RepeatWrapping;
    return glassNrm;
  }

  function towerMat(hex, rows, cols, opts) {
    opts = opts || {};
    const style = (opts.style === undefined) ? ((((rows || 26) * 31 + (cols || 10) * 17 + String(hex || '').length * 13) % 4)) : opts.style;
    const tex = facadeTex(hex, { rows: rows || 26, cols: cols || 10, lit: opts.lit, style: style });
    const lights = new THREE.CanvasTexture(tex.lightsCanvas);
    if (lights.encoding !== undefined) lights.encoding = THREE.sRGBEncoding;
    lights.wrapS = THREE.RepeatWrapping; lights.wrapT = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: getGlassNormal(),
      normalScale: new THREE.Vector2(0.3, 0.3),
      metalness: opts.metal === undefined ? 0.55 : opts.metal,
      roughness: opts.rough === undefined ? 0.13 : opts.rough,
      envMapIntensity: 1.05,
      roughnessMap: getGrimeTex(),
      roughness: 0.62,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: lights,
      emissiveIntensity: (PRESETS[timePreset] || PRESETS.day).windowGlow
    });
    try {
      m.onBeforeCompile = function (shader) {
        shader.uniforms.uFresnel = shaderShared.fresnel;
        shader.uniforms.uSunDir = shaderShared.sunDir;
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float uFresnel;\nuniform vec3 uSunDir;\nvoid main() {');
        shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\n\t{\n\t\tvec3 Vd = normalize(vViewPosition);\n\t\tvec3 Nd = normalize(normal);\n\t\tfloat fr = pow(1.0 - clamp(dot(Nd, Vd), 0.0, 1.0), 3.0);\n\t\tvec3 Ld = normalize(uSunDir);\n\t\tfloat sp = pow(max(dot(reflect(-Ld, Nd), Vd), 0.0), 48.0);\n\t\tgl_FragColor.rgb += fr * uFresnel * vec3(0.55, 0.72, 0.9) + sp * (0.30 + uFresnel * 0.8);\n\t}');
      };
      m.customProgramCacheKey = function () { return 'facade-fresnel-v1'; };
    } catch (e) { /* без fresnel */ }
    facadeMats.push({ mat: m, lights: lights });
    return m;
  }

  function basicMat(hex, opacity) {
    const opt = { color: C(hex) };
    if (opacity !== undefined) { opt.transparent = true; opt.opacity = opacity; }
    return new THREE.MeshBasicMaterial(opt);
  }

  function addBox(parent, w, h, d, x, yBase, z, material) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, yBase + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function addCyl(parent, rTop, rBot, h, x, yBase, z, material, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg || 20), material);
    m.position.set(x, yBase + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function mkGroup(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0.3, z);
    world.add(g);
    towerGroups.push(g);
    return g;
  }

  function labelSprite(title, sub, color) {
    const w = 640, h = 200;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(12,22,34,0.86)';
    g.strokeStyle = color || '#9fd4ff';
    g.lineWidth = 6;
    const pad = 26, bw = w - pad * 2, bh = h - pad * 2;
    g.beginPath();
    const r = 28;
    g.moveTo(pad + r, pad);
    g.arcTo(pad + bw, pad, pad + bw, pad + bh, r);
    g.arcTo(pad + bw, pad + bh, pad, pad + bh, r);
    g.arcTo(pad, pad + bh, pad, pad, r);
    g.arcTo(pad, pad, pad + bw, pad, r);
    g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = '#f2f7fc';
    g.font = 'bold 58px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(title.slice(0, 18), w / 2, h / 2 - 26);
    g.fillStyle = color || '#9fd4ff';
    g.font = 'bold 40px "Segoe UI", Arial, sans-serif';
    g.fillText(sub, w / 2, h / 2 + 44);
    const tex = new THREE.CanvasTexture(c);
    if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(11.0, 3.44, 1);
    return sp;
  }

  function clearWorld() {
    while (world.children.length) {
      const ch = world.children.pop();
      world.remove(ch);
    }
    hitMeshes.length = 0;
    glowMats = []; glassMats = []; animated = []; towerGroups = [];
    facadeMats = []; aviation = []; steamPuffs = []; drones = []; post = {};
    pulseRings = []; elevators = []; hoverRing = null; lastHover = null; cubeEnvCache = {}; birds = []; umbrellas = []; blendState = null;
    treeCanopies = []; winterCaps = []; winterGroup = null; roadMats = []; fireworkBursts = []; reactSprites = []; guestSprites = new Map(); shooters = [];
    Object.keys(towers).forEach(function (k) { delete towers[k]; });
  }

  // --------------------------------------------------------------- приёмы
  function bands(g, w, d, x, z, ys, hgt, hex, matNew) {
    const m = matNew || stdMat(hex || PAL.white, 0.6, 0.15);
    ys.forEach(function (y) { addBox(g, w + 0.16, hgt || 0.35, d + 0.16, x, y, z, m); });
  }

  function corners(g, w, d, x, z, yBase, h, hex, thick) {
    const m = stdMat(hex || PAL.white, 0.55, 0.2);
    const t = thick || 0.22;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      addBox(g, t, h, t, x + s[0] * w / 2, yBase, z + s[1] * d / 2, m);
    });
  }

  // корона-«рама» со сквозными проёмами: стойки, рамы и перекладины, без тёмных вставок
  function crownFrame(g, w, d, x, z, yTop, hex) {
    const m = stdMat(hex || PAL.crown, 0.45, 0.25);
    const hC = 2.0, t = 0.36;
    // угловые стойки
    corners(g, w, d, x, z, yTop, hC, hex || PAL.crown, 0.42);
    // верхняя и нижняя рамы
    addBox(g, w + 0.3, 0.32, d + 0.3, x, yTop + hC - 0.1, z, m);
    addBox(g, w + 0.3, 0.3, d + 0.3, x, yTop + 0.1, z, m);
    // промежуточные стойки и перекладины на каждой грани — 4 сквозных проёма на грань
    [-1, 1].forEach(function (s) {
      // грани ±z
      addBox(g, t, hC, t, x - w * 0.22, yTop, z + s * d / 2, m);
      addBox(g, t, hC, t, x + w * 0.22, yTop, z + s * d / 2, m);
      addBox(g, w * 0.44, 0.22, 0.14, x, yTop + hC * 0.5, z + s * (d / 2 + 0.02), m);
      // грани ±x
      addBox(g, t, hC, t, x + s * w / 2, yTop, z - d * 0.22, m);
      addBox(g, t, hC, t, x + s * w / 2, yTop, z + d * 0.22, m);
      addBox(g, 0.14, 0.22, d * 0.44, x + s * (w / 2 + 0.02), yTop + hC * 0.5, z, m);
    });
    return yTop + hC + 0.12;
  }

  function spire(g, x, z, yBase, h, rad) {
    addCyl(g, 0.04, rad || 0.14, h, x, yBase, z, stdMat(PAL.steel, 0.3, 0.7), 8);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), basicMat(PAL.crown));
    beacon.position.set(x, yBase + h + 0.1, z);
    g.add(beacon);
    try {
      const mat = new THREE.SpriteMaterial({ map: getGlowTex(), color: 0xff4433, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, yBase + h + 0.45, z);
      sp.scale.set(2.0, 2.0, 1);
      g.add(sp);
      aviation.push({ sprite: sp, phase: Math.random() * Math.PI * 2 });
    } catch (e) { /* без маячка */ }
  }

  // мягкая контактная тень под башней (дополняет солнечную)
  let blobTex = null;
  function blobShadow(g, x, z, size) {
    if (!blobTex) {
      blobTex = makeCanvasTex(128, 128, function (gc, w, h) {
        const rg = gc.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        rg.addColorStop(0, 'rgba(10,16,22,0.42)');
        rg.addColorStop(0.55, 'rgba(10,16,22,0.2)');
        rg.addColorStop(1, 'rgba(10,16,22,0)');
        gc.fillStyle = rg; gc.fillRect(0, 0, w, h);
      });
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.47, z);
    g.add(m);
    return m;
  }

  // мягкое AO-пятно на площади
  let aoTex = null;
  function softBlob(parent, x, z, sx, sz, op) {
    if (!aoTex) {
      aoTex = makeCanvasTex(128, 128, function (gc, w, h) {
        const rg = gc.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        rg.addColorStop(0, 'rgba(8,14,20,0.9)');
        rg.addColorStop(0.5, 'rgba(8,14,20,0.42)');
        rg.addColorStop(1, 'rgba(8,14,20,0)');
        gc.fillStyle = rg; gc.fillRect(0, 0, w, h);
      });
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: op === undefined ? 0.3 : op, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.475, z);
    parent.add(m);
    return m;
  }

  // --------------------------------------------------------------- башни
  // мелкие надстройки на крыше
  function roofBits(g, x, z, yTop, w, d) {
    addBox(g, w * 0.5, 0.55, d * 0.45, x - w * 0.14, yTop, z, stdMat(PAL.steel, 0.6, 0.25));
    addBox(g, w * 0.28, 0.8, d * 0.28, x + w * 0.16, yTop, z + d * 0.1, stdMat('#7a8794', 0.6, 0.25));
  }

  // скошенная крыша-клин (прямоугольное основание, верхняя кромка у одной стороны)
  function wedgeRoof(g, w, d, h, x, yBase, z, material, dir) {
    const s = dir === -1 ? -1 : 1;
    const xl = s * (-w / 2), xh = s * (w / 2);
    const hd = d / 2;
    const A = [xl, 0, -hd], B = [xh, 0, -hd], C = [xh, 0, hd], D = [xl, 0, hd];
    const E = [xh, h, -hd], F = [xh, h, hd];
    const v = [];
    function tri(a, b2, c2) { v.push(a[0], a[1], a[2], b2[0], b2[1], b2[2], c2[0], c2[1], c2[2]); }
    tri(A, D, F); tri(A, F, E);
    tri(A, B, E);
    tri(D, C, F);
    tri(B, C, F); tri(B, F, E);
    tri(A, B, C); tri(A, C, D);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, yBase, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  }

  // входной портик у башни (навес, стеклянный вход, две колонны)
  function portico(g, w, d) {
    const cw = Math.min(w * 0.6, 5.2);
    addBox(g, cw, 0.3, 1.7, 0, 3.55, d / 2 + 0.75, stdMat(PAL.crown, 0.5, 0.2));
    addBox(g, Math.min(w * 0.48, 4.0), 2.35, 0.12, 0, 1.2, d / 2 + 0.07, glassMat('#22313f', 0.3, 0.2, 0.06));
    [-1, 1].forEach(function (s) {
      addBox(g, 0.22, 2.6, 0.22, s * Math.min(w * 0.27, 2.3), 1.2, d / 2 + 1.45, stdMat(PAL.crown, 0.5, 0.2));
    });
  }

  // «Эволюция» — белая закрученная спираль с тёмным стеклом
  function bEvolution(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 18);
    addBox(g, 7.0, 1.2, 7.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    addBox(g, 6.1, 0.5, 6.1, 0, 1.2, 0, stdMat(PAL.crown, 0.5, 0.2));
    const white = stdMat(PAL.white, 0.45, 0.15);
    const glass = towerMat(PAL.glassDark, 4, 8, { lit: 0.05 });
    const slices = 21, sh = 0.85, baseY = 1.7;
    for (let k = 0; k < slices; k++) {
      const size = 4.6 - k * 0.045;
      const rot = k * 0.105;
      const slabW = new THREE.Mesh(new THREE.BoxGeometry(size + 0.34, sh * 0.34, size + 0.34), white);
      slabW.position.y = baseY + sh * (k + 0.17);
      slabW.rotation.y = rot;
      slabW.castShadow = true;
      g.add(slabW);
      const sl = new THREE.Mesh(new THREE.BoxGeometry(size, sh * 0.66, size), glass);
      sl.position.y = baseY + sh * (k + 0.67);
      sl.rotation.y = rot + 0.05;
      sl.castShadow = true;
      g.add(sl);
      // белая спиральная лента по углу
      const half = size / 2 + 0.2;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      [[1, 1], [-1, -1]].forEach(function (sg) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.66, sh * 1.1, 0.66), white);
        fin.position.set(sg[0] * half * (cr - sr), baseY + sh * (k + 0.5), sg[1] * half * (sr + cr));
        fin.rotation.y = rot + Math.PI / 4;
        fin.castShadow = true;
        g.add(fin);
      });
    }
    const topY = baseY + sh * slices;
    addBox(g, 2.8, 1.2, 2.8, 0, topY, 0, white);
    addBox(g, 2.0, 1.0, 2.0, 0, topY + 1.2, 0, white);
    addCyl(g, 0.1, 0.6, 1.8, 0, topY + 2.2, 0, white, 16);
    spire(g, 0, 0, topY + 4.0, 2.6, 0.09);
    portico(g, 7.0, 7.0);
    return { g: g, top: topY + 6.6, lx: 0, lz: 0, w: 4.5 };
  }

  // Криволинейный «Парус» — серповидная башня: выпуклый стеклянный фасад, белые рёбра и пояса
  function bSail(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 19);
    addBox(g, 11.0, 1.2, 9.8, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    addBox(g, 6.5, 0.35, 2.0, 0, 1.2, 4.6, stdMat(PAL.crown, 0.5, 0.2));
    const H = 21.0, R_out = 4.6, R_in = 3.8, off = -0.8, A = 1.2;
    // выпуклый фасад к зрителю
    const matOut = towerMat(PAL.glassTeal, 36, 14, { metal: 0.52, rough: 0.12, lit: 0.06 });
    matOut.side = THREE.DoubleSide;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(R_out, R_out, H, 44, 1, true, -A, A * 2), matOut);
    outer.position.set(0, 1.2 + H / 2, 0);
    outer.castShadow = true;
    g.add(outer);
    // вогнутая задняя часть
    const matIn = towerMat(PAL.glassTeal, 36, 12, { metal: 0.5, rough: 0.14, lit: 0.05 });
    matIn.side = THREE.DoubleSide;
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(R_in, R_in, H, 36, 1, true, Math.PI - 0.94, 1.88), matIn);
    inner.position.set(0, 1.2 + H / 2, off);
    inner.castShadow = true;
    g.add(inner);
    // торцевые стенки
    const sideMat = glassMat(PAL.glassTeal, 0.5, 0.16, 0.08);
    sideMat.side = THREE.DoubleSide;
    [-1, 1].forEach(function (s) {
      const px = s * R_out * Math.sin(A), pz = R_out * Math.cos(A);
      const ix = s * R_in * Math.sin(0.94), iz = off - R_in * Math.cos(0.94);
      const mx = (px + ix) / 2, mz = (pz + iz) / 2;
      const len = Math.sqrt(Math.pow(px - ix, 2) + Math.pow(pz - iz, 2));
      const ang = Math.atan2(px - ix, pz - iz);
      const wall = addBox(g, 0.3, H, len, mx, 1.2, mz, sideMat);
      wall.rotation.y = ang;
    });
    // белые стойки по выпуклому фасаду
    const rib = stdMat(PAL.white, 0.5, 0.2);
    for (let i = 0; i <= 12; i++) {
      const a = -A + (A * 2 * i) / 12;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, H + 0.4, 0.26), rib);
      post.position.set(Math.sin(a) * (R_out + 0.07), 1.2 + H / 2, Math.cos(a) * (R_out + 0.07));
      post.rotation.y = a;
      post.castShadow = true;
      g.add(post);
    }
    // белые пояса по выпуклому фасаду
    [0.24, 0.56, 0.88].forEach(function (f) {
      const yy = 1.2 + H * f;
      for (let i = 0; i <= 16; i++) {
        const a = -A + (A * 2 * i) / 16;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.28), rib);
        seg.position.set(Math.sin(a) * (R_out + 0.11), yy, Math.cos(a) * (R_out + 0.11));
        seg.rotation.y = a;
        g.add(seg);
      }
    });
    // верхний белый пояс
    for (let i = 0; i <= 18; i++) {
      const a = -A + (A * 2 * i) / 18;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.36), rib);
      seg.position.set(Math.sin(a) * (R_out + 0.13), 1.2 + H, Math.cos(a) * (R_out + 0.13));
      seg.rotation.y = a;
      g.add(seg);
    }
    // крыша-полумесяц
    try {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, R_out, -Math.PI / 2, Math.PI * 1.5, false);
      sh.absarc(0, off, R_in, -Math.PI / 2, -Math.PI * 2.5, true);
      const capGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false, curveSegments: 28 });
      capGeo.rotateX(Math.PI / 2);
      const cap = new THREE.Mesh(capGeo, stdMat(PAL.crown, 0.5, 0.2));
      cap.position.set(0, 1.2 + H + 0.5, 0);
      cap.castShadow = true;
      g.add(cap);
    } catch (e) { /* без крыши-полумесяца */ }
    spire(g, 0, 0, 1.2 + H + 0.5, 2.6, 0.1);
    return { g: g, top: 1.2 + H + 4.4, lx: 0, lz: 0, w: 4.6 };
  }

  // Серая синеватая башня: ступени, белые тяги, корона
  function bGrayTower(x, z, h) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 18);
    addBox(g, 6.6, 1.2, 6.6, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = h || 26.0;
    addBox(g, 4.6, hh, 4.6, 0, 1.2, 0, towerMat(PAL.glassGray, 34, 9, { lit: 0.06 }));
    corners(g, 4.6, 4.6, 0, 0, 1.2, hh, PAL.white, 0.24);
    bands(g, 4.6, 4.6, 0, 0, [1.2 + hh * 0.70, 1.2 + hh * 0.78, 1.2 + hh * 0.86], 0.55, PAL.white);
    const y1 = 1.2 + hh;
    addBox(g, 3.8, 3.2, 3.8, 0, y1, 0, towerMat(PAL.glassGray, 6, 7, { lit: 0.05 }));
    corners(g, 3.8, 3.8, 0, 0, y1, 3.2, PAL.white, 0.22);
    const y2 = y1 + 3.2;
    addBox(g, 3.0, 1.4, 3.0, 0, y2, 0, stdMat(PAL.crown, 0.5, 0.25));
    crownFrame(g, 3.0, 3.0, 0, 0, y2 + 1.4, PAL.crown);
    spire(g, 0, 0, y2 + 3.6, 4.2, 0.1);
    portico(g, 6.6, 6.6);
    return { g: g, top: y2 + 7.8, lx: 0, lz: 0, w: 4.6 };
  }

  // Серебристая башня: ступени, открытая белая корона, шпиль
  function bSilver(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 18);
    addBox(g, 6.2, 1.2, 6.2, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = 25.5;
    addBox(g, 4.4, hh, 4.4, 0, 1.2, 0, towerMat('#8ea2b2', 34, 9, { lit: 0.05 }));
    corners(g, 4.4, 4.4, 0, 0, 1.2, hh, PAL.white, 0.3);
    const rib = stdMat(PAL.white, 0.5, 0.2);
    [-1, 1].forEach(function (s) {
      addBox(g, 0.2, hh, 0.2, s * 1.4, 1.2, 2.24, rib);
      addBox(g, 0.2, hh, 0.2, s * 1.4, 1.2, -2.24, rib);
      addBox(g, 0.2, hh, 0.2, 2.24, 1.2, s * 1.4, rib);
      addBox(g, 0.2, hh, 0.2, -2.24, 1.2, s * 1.4, rib);
    });
    const y1 = 1.2 + hh;
    addBox(g, 3.7, 3.0, 3.7, 0, y1, 0, towerMat('#8ea2b2', 6, 7, { lit: 0.05 }));
    corners(g, 3.7, 3.7, 0, 0, y1, 3.0, PAL.white, 0.22);
    const y2 = y1 + 3.0;
    addBox(g, 2.8, 1.3, 2.8, 0, y2, 0, stdMat(PAL.crown, 0.5, 0.25));
    crownFrame(g, 2.8, 2.8, 0, 0, y2 + 1.3, PAL.crown);
    addCyl(g, 1.7, 1.7, 0.4, 0, y2 + 2.9, 0, stdMat('#6f8094', 0.5, 0.3), 20);
    spire(g, 0, 0, y2 + 3.3, 3.2, 0.1);
    portico(g, 6.2, 6.2);
    return { g: g, top: y2 + 6.7, lx: 0, lz: 0, w: 4.4 };
  }

  // «Меркурий» — медная башня со ступенями, поясами, скошенной крышей и шпилем
  function bCopper(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 20);
    addBox(g, 8.2, 1.2, 8.2, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const copper = towerMat(PAL.copper, 34, 8, { metal: 0.4, rough: 0.22, lit: 0.06 });
    const copper2 = stdMat(PAL.copper2, 0.45, 0.25);
    addBox(g, 5.6, 8.0, 5.6, -0.7, 1.2, 0.7, copper);
    bands(g, 5.6, 5.6, -0.7, 0.7, [3.6, 6.0], 0.3, null, copper2);
    const hh = 22.0;
    addBox(g, 4.6, hh, 4.6, 0.4, 1.2, 0, copper);
    for (let k = 0; k < 15; k++) bands(g, 4.6, 4.6, 0.4, 0, [2.4 + k * 1.36], 0.32, null, copper2);
    const cf = stdMat(PAL.copper2, 0.4, 0.3);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      addBox(g, 0.26, hh, 0.26, 0.4 + s[0] * 2.3, 1.2, s[1] * 2.3, cf);
    });
    addBox(g, 1.2, 19.0, 4.72, -1.7, 1.2, 0, towerMat('#7f8e9b', 28, 4, { lit: 0.05 }));
    corners(g, 4.6, 4.6, 0.4, 0, 1.2, hh, PAL.white, 0.24);
    const topY = 1.2 + hh;
    addBox(g, 4.9, 0.35, 4.9, 0.4, topY, 0, stdMat(PAL.white, 0.45, 0.25));
    const roofMat = towerMat('#4b6f8f', 5, 7, { metal: 0.5, rough: 0.15, lit: 0.04 });
    roofMat.side = THREE.DoubleSide;
    wedgeRoof(g, 4.6, 4.6, 3.0, 0.4, topY + 0.35, 0, roofMat, 1);
    addBox(g, 0.34, 0.34, 4.9, 0.4 + 2.3, topY + 0.35 + 3.0, 0, stdMat(PAL.white, 0.45, 0.25));
    addBox(g, 0.34, 0.34, 4.9, 0.4 - 2.3, topY + 0.35, 0, stdMat(PAL.white, 0.45, 0.25));
    spire(g, 0.4 + 1.9, 0, topY + 0.35 + 3.0, 2.6, 0.1);
    addBox(g, 3.4, 12.0, 3.4, 2.8, 1.2, -2.8, copper);
    corners(g, 3.4, 3.4, 2.8, -2.8, 1.2, 12.0, PAL.white, 0.2);
    addBox(g, 2.6, 1.0, 2.6, 2.8, 13.2, -2.8, stdMat(PAL.crown, 0.5, 0.25));
    return { g: g, top: topY + 6.2, lx: 0.4, lz: 0, w: 4.6 };
  }

  // «Федерация»: две бирюзовые башни, у высокой — шпиль
  function bTealTall(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 23);
    addBox(g, 10.8, 1.2, 7.6, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = 29.0;
    addBox(g, 4.6, hh, 4.6, -2.0, 1.2, 0, towerMat(PAL.glassTeal2, 38, 9, { lit: 0.07 }));
    corners(g, 4.6, 4.6, -2.0, 0, 1.2, hh, PAL.white, 0.26);
    bands(g, 4.6, 4.6, -2.0, 0, [1.2 + hh * 0.55, 1.2 + hh * 0.78, 1.2 + hh * 0.92], 0.4, PAL.white);
    const topY = 1.2 + hh;
    addBox(g, 3.5, 1.6, 3.5, -2.0, topY, 0, stdMat(PAL.crown, 0.5, 0.25));
    crownFrame(g, 3.5, 3.5, -2.0, 0, topY + 1.6, PAL.crown);
    spire(g, -2.0, 0, topY + 3.9, 5.2, 0.16);
    const h2 = 21.5;
    addBox(g, 3.6, h2, 3.6, 2.6, 1.2, 0, towerMat(PAL.glassTeal2, 28, 7, { lit: 0.07 }));
    corners(g, 3.6, 3.6, 2.6, 0, 1.2, h2, PAL.white, 0.22);
    bands(g, 3.6, 3.6, 2.6, 0, [1.2 + h2 * 0.6, 1.2 + h2 * 0.85], 0.36, PAL.white);
    const t2 = 1.2 + h2;
    addBox(g, 2.8, 1.4, 2.8, 2.6, t2, 0, stdMat(PAL.crown, 0.5, 0.25));
    crownFrame(g, 2.8, 2.8, 2.6, 0, t2 + 1.4, PAL.crown);
    spire(g, 2.6, 0, t2 + 3.4, 2.4, 0.1);
    // переход между башнями
    addBox(g, 0.95, 1.1, 2.6, 0.55, 13.6, 0, stdMat(PAL.crown, 0.5, 0.2));
    addBox(g, 0.6, 0.7, 2.2, 0.55, 13.8, 0, glassMat('#2b4c60', 0.4, 0.2, 0.06));
    // белые рёбра на фасадах
    const frib = stdMat(PAL.white, 0.5, 0.2);
    [{ tx: -2.0, tw: 4.6, h: 29.0 }, { tx: 2.6, tw: 3.6, h: 21.5 }].forEach(function (t) {
      [-1, 1].forEach(function (s) {
        addBox(g, 0.18, t.h, 0.18, t.tx + s * t.tw * 0.24, 1.2, t.tw / 2 + 0.04, frib);
        addBox(g, 0.18, t.h, 0.18, t.tx + s * t.tw * 0.24, 1.2, -t.tw / 2 - 0.04, frib);
        addBox(g, 0.18, t.h, 0.18, t.tx + t.tw / 2 + 0.04, 1.2, s * t.tw * 0.24, frib);
        addBox(g, 0.18, t.h, 0.18, t.tx - t.tw / 2 - 0.04, 1.2, s * t.tw * 0.24, frib);
      });
    });
    portico(g, 8.0, 7.6);
    return { g: g, top: topY + 9.2, lx: -2.0, lz: 0, w: 4.6 };
  }

  // Зелёная стеклянная башня в белом каркасе
  function bGreen(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 18);
    addBox(g, 6.4, 1.2, 6.4, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = 24.0;
    addBox(g, 4.4, hh, 4.4, 0, 1.2, 0, towerMat(PAL.glassGreen, 32, 9, { lit: 0.07 }));
    corners(g, 4.4, 4.4, 0, 0, 1.2, hh, PAL.white, 0.34);
    bands(g, 4.4, 4.4, 0, 0, [6.2, 11.2, 16.2, 1.2 + hh - 1.6], 0.44, PAL.white);
    const topY = 1.2 + hh;
    addBox(g, 3.6, 1.4, 3.6, 0, topY, 0, stdMat(PAL.crown, 0.5, 0.25));
    crownFrame(g, 3.6, 3.6, 0, 0, topY + 1.4, PAL.crown);
    spire(g, 0, 0, topY + 3.4, 2.0, 0.09);
    portico(g, 6.4, 6.4);
    return { g: g, top: topY + 5.6, lx: 0, lz: 0, w: 4.4 };
  }

  // Тёмная башня-близнец с белой короной
  function bDarkTwin(x, z, h) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 16);
    addBox(g, 6.0, 1.2, 6.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = h || 21.0;
    addBox(g, 4.2, hh, 4.2, 0, 1.2, 0, towerMat(PAL.darkTower, 30, 8, { lit: 0.05 }));
    corners(g, 4.2, 4.2, 0, 0, 1.2, hh, '#b9c2ca', 0.2);
    bands(g, 4.2, 4.2, 0, 0, [1.2 + hh - 3.0], 0.6, PAL.crown);
    const topY = 1.2 + hh;
    addBox(g, 3.2, 1.5, 3.2, 0, topY, 0, stdMat('#6e7a86', 0.5, 0.25));
    crownFrame(g, 3.2, 3.2, 0, 0, topY + 1.5, PAL.crown);
    spire(g, 0, 0, topY + 3.7, 2.6, 0.09);
    portico(g, 6.0, 6.0);
    return { g: g, top: topY + 6.4, lx: 0, lz: 0, w: 4.2 };
  }

  // Синевато-серая башня с белыми поясами (при spire=true — со шпилем)
  function bBlueTower(x, z, h, withSpire) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 17);
    addBox(g, 6.2, 1.2, 6.2, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = h || 27.0;
    addBox(g, 4.4, hh, 4.4, 0, 1.2, 0, towerMat(PAL.glassBlue, 36, 9, { lit: 0.07 }));
    corners(g, 4.4, 4.4, 0, 0, 1.2, hh, PAL.white, 0.2);
    const ys = [];
    for (let k = 1; k <= 6; k++) ys.push(1.2 + (hh * k) / 6.6);
    bands(g, 4.4, 4.4, 0, 0, ys, 0.55, PAL.crown);
    const topY = 1.2 + hh;
    addBox(g, 3.4, 1.5, 3.4, 0, topY, 0, stdMat('#6f8094', 0.5, 0.3));
    crownFrame(g, 3.4, 3.4, 0, 0, topY + 1.5, PAL.crown);
    if (withSpire) spire(g, 0, 0, topY + 3.7, 5.0, 0.16);
    portico(g, 6.2, 6.2);
    return { g: g, top: topY + (withSpire ? 8.8 : 3.9), lx: 0, lz: 0, w: 4.4 };
  }

  // Низкая тёмная башня с белой короной
  function bLowDark(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 14);
    addBox(g, 5.8, 1.2, 5.8, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = 9.5;
    addBox(g, 4.4, hh, 4.4, 0, 1.2, 0, towerMat(PAL.lowDark, 14, 8, { lit: 0.06 }));
    corners(g, 4.4, 4.4, 0, 0, 1.2, hh, '#c3ccd3', 0.2);
    addBox(g, 3.4, 1.4, 3.4, 0, 1.2 + hh, 0, stdMat('#6e7a86', 0.5, 0.25));
    crownFrame(g, 3.4, 3.4, 0, 0, 1.2 + hh + 1.4, PAL.crown);
    spire(g, 0, 0, 1.2 + hh + 3.6, 2.2, 0.09);
    portico(g, 5.8, 5.8);
    return { g: g, top: 1.2 + hh + 5.9, lx: 0, lz: 0, w: 4.4 };
  }

  // Белый подиум с рядами окон, козырьком и надстройками
  function bWhitePodium(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 20);
    const tex = makeCanvasTex(256, 128, function (gc, w, h) {
      gc.fillStyle = '#e4e7ea'; gc.fillRect(0, 0, w, h);
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        const y = h * (r + 0.2) / rows;
        gc.fillStyle = 'rgba(70,84,98,0.82)';
        gc.fillRect(8, y, w - 16, h / rows * 0.42);
        gc.fillStyle = 'rgba(190,204,214,0.5)';
        for (let c = 0; c < 16; c++) gc.fillRect(8 + c * (w - 16) / 16, y, 4, h / rows * 0.42);
      }
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.05, envMapIntensity: 0.2 });
    addBox(g, 12.5, 4.2, 8.5, 0, 0, 0, mat);
    addBox(g, 12.9, 0.5, 8.9, 0, 4.2, 0, stdMat(PAL.crown, 0.55, 0.2));
    addBox(g, 8.0, 0.3, 2.0, 0, 1.2, 5.1, stdMat(PAL.crown, 0.5, 0.2));
    roofBits(g, 0, 0, 4.7, 5.0, 4.0);
    addBox(g, 2.0, 1.1, 2.0, 3.2, 4.7, 1.0, stdMat(PAL.steel, 0.6, 0.2));
    return { g: g, top: 6.2, lx: 0, lz: 0, w: 6.0 };
  }

  // Белое ступенчатое здание с окнами и надстройками
  function bWhiteStepped(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 22);
    const body = stdMat(PAL.light, 0.78, 0.05);
    const tiers = [[10.5, 3.6, 7.0], [8.5, 3.0, 6.0], [6.0, 2.4, 5.0]];
    let yBase = 0;
    tiers.forEach(function (tr) {
      const w = tr[0], h = tr[1], d = tr[2];
      addBox(g, w, h, d, 0, yBase, 0, body);
      addBox(g, w + 0.4, 0.28, d + 0.4, 0, yBase + h, 0, stdMat(PAL.crown, 0.6, 0.15));
      const rows = Math.max(1, Math.floor(h / 1.05));
      const win = basicMat('#5c6a78', 0.92);
      for (let r = 0; r < rows; r++) {
        const yy = yBase + 0.55 + r * 1.05;
        [-1, 1].forEach(function (s) {
          const pl = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, 0.34), win);
          pl.position.set(0, yy, s * (d / 2 + 0.02));
          if (s < 0) pl.rotation.y = Math.PI;
          g.add(pl);
          const ps = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.86, 0.34), win);
          ps.rotation.y = s * Math.PI / 2;
          ps.position.set(s * (w / 2 + 0.02), yy, 0);
          g.add(ps);
        });
      }
      yBase += h;
    });
    roofBits(g, 0, 0, yBase + 0.3, 4.0, 3.0);
    spire(g, 0.8, 0, yBase + 1.1, 2.6, 0.08);
    return { g: g, top: yBase + 3.7, lx: 0, lz: 0, w: 4.6 };
  }

  // Круглая стеклянная ротонда с белыми рёбрами и фиалом
  function bDome(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 20);
    addBox(g, 12.0, 1.0, 12.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    addBox(g, 11.2, 0.4, 11.2, 0, 0, 0, stdMat(PAL.crown, 0.6, 0.15));
    addCyl(g, 5.0, 5.0, 2.6, 0, 1.0, 0, glassMat(PAL.glassDark, 0.4, 0.22, 0.08), 32);
    const rib = stdMat(PAL.white, 0.5, 0.2);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), rib);
      r.position.set(Math.sin(a) * 5.02, 2.3, Math.cos(a) * 5.02);
      g.add(r);
    }
    const domeMat = glassMat(PAL.glassDark, 0.45, 0.2, 0.08);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(5.0, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(0, 3.6, 0);
    dome.scale.set(1, 0.82, 1);
    dome.castShadow = true;
    g.add(dome);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (let k = 0; k < 6; k++) {
        const t0 = (k / 6) * Math.PI / 2, t1 = ((k + 1) / 6) * Math.PI / 2;
        const r0 = Math.cos(t0) * 5.0, y0 = Math.sin(t0) * 5.0 * 0.82;
        const r1 = Math.cos(t1) * 5.0, y1 = Math.sin(t1) * 5.0 * 0.82;
        const rMid = (r0 + r1) / 2, yMid = (y0 + y1) / 2;
        const len = Math.sqrt(Math.pow(r1 - r0, 2) + Math.pow(y1 - y0, 2));
        const tilt = Math.atan2(r1 - r0, y0 - y1);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.15, len, 0.1), rib);
        seg.position.set(Math.sin(a) * rMid, 3.6 + yMid, Math.cos(a) * rMid);
        seg.rotation.y = a;
        seg.rotation.x = -tilt;
        g.add(seg);
      }
    }
    addCyl(g, 0.55, 0.75, 1.1, 0, 3.6 + 4.1, 0, rib, 12);
    spire(g, 0, 0, 3.6 + 5.2, 2.4, 0.12);
    return { g: g, top: 3.6 + 4.2 + 4.2, lx: 0, lz: 0, w: 5.2 };
  }

  // дополнительная башня
  function bGeneric(x, z) {
    const g = mkGroup(x, z);
    blobShadow(g, 0, 0, 16);
    addBox(g, 6.0, 1.2, 6.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const hh = 18.0;
    addBox(g, 4.2, hh, 4.2, 0, 1.2, 0, towerMat(PAL.glassBlue, 26, 8, { lit: 0.06 }));
    corners(g, 4.2, 4.2, 0, 0, 1.2, hh, PAL.white, 0.22);
    bands(g, 4.2, 4.2, 0, 0, [1.2 + hh - 2.2], 0.5, PAL.crown);
    const topY = 1.2 + hh;
    crownFrame(g, 3.2, 3.2, 0, 0, topY, PAL.crown);
    spire(g, 0, 0, topY + 2.6, 2.2, 0.08);
    portico(g, 6.0, 6.0);
    return { g: g, top: topY + 5.2, lx: 0, lz: 0, w: 4.2 };
  }

  // слоты: 9 офисных + декор
  const OFFICE_SLOTS = 10;   // 10 башен на страну = 10 офисов-помещений
  const SLOTS = [
    { fn: function (x, z) { return bEvolution(x, z); }, x: -43, z: 19 },
    { fn: bSail, x: -34, z: 6 },
    { fn: function (x, z) { return bGrayTower(x, z, 25.0); }, x: -27, z: -6 },
    { fn: bCopper, x: -14, z: 6 },
    { fn: bTealTall, x: -6, z: -6 },
    { fn: bGreen, x: 2.8, z: -3.0 },
    { fn: function (x, z) { return bDarkTwin(x, z, 21.0); }, x: 7.5, z: -10.5 },
    { fn: function (x, z) { return bBlueTower(x, z, 27.0, false); }, x: 22, z: -8 },
    { fn: bLowDark, x: 36, z: -3 },
    { fn: bSilver, x: -19, z: -10 },
    { fn: function (x, z) { return bDarkTwin(x, z, 18.0); }, x: 13, z: -6.5 },
    { fn: function (x, z) { return bBlueTower(x, z, 24.0, true); }, x: 28.5, z: -3.5 },
    { fn: bGeneric, x: -52, z: -4 },
    { fn: bGeneric, x: 42, z: -10 },
    { fn: bWhitePodium, x: 10.5, z: 4.5 },
    { fn: bWhiteStepped, x: 39, z: 6 }
  ];
  const EXTRA_POS = [
    { x: -61, z: 0 }, { x: 40, z: 37 }, { x: -36, z: -6 }, { x: 20, z: 37 }
  ];

  // ============================================================ тематические города (Китай, США, Франция, Испания)
  function tSphere(parent, r, x, y, z, mat, sx, sy, sz) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
    m.position.set(x, y, z); m.scale.set(sx || 1, sy || 1, sz || 1); m.castShadow = true; parent.add(m); return m;
  }
  function tRot(parent, geo, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function tBeam(g, x0, y0, z0, x1, y1, z1, thick, mat) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    const m = new THREE.Mesh(new THREE.BoxGeometry(thick, len, thick), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    m.castShadow = true; g.add(m); return m;
  }
  function tPlinth(g, w, hex) { addBox(g, w, 1.2, w, 0, 0, 0, stdMat(hex || PAL.light, 0.8, 0.05)); }

  // ------------------------------------------------------------------ КИТАЙ
  function bCnShanghai(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 20); tPlinth(g, 8.2);
    const glass = towerMat('#3a8aa3', 4, 8, { lit: 0.07 });
    const glass2 = towerMat('#2d6f8a', 4, 8, { lit: 0.06 });
    const white = stdMat('#e8edf2', 0.42, 0.2);
    const slices = 25, sh = 1.12, baseY = 1.7;
    for (let k = 0; k < slices; k++) {
      const size = 5.0 - k * 0.06;
      const rot = k * 0.095;
      const sl = new THREE.Mesh(new THREE.BoxGeometry(size, sh * 0.86, size), k % 2 ? glass : glass2);
      sl.position.y = baseY + sh * (k + 0.5); sl.rotation.y = rot; sl.castShadow = true; g.add(sl);
      if (k % 4 === 0) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(size + 0.34, 0.2, size + 0.34), white);
        band.position.y = baseY + sh * k + 0.12; band.rotation.y = rot; g.add(band);
      }
    }
    const topY = baseY + sh * slices;
    addBox(g, 3.4, 0.35, 3.4, 0, topY, 0, white);
    addCyl(g, 1.15, 1.55, 1.25, 0, topY + 0.35, 0, glassMat('#3a8aa3', 0.5, 0.16, 0.1), 16);
    spire(g, 0, 0, topY + 1.6, 1.8, 0.08);
    addBox(g, 4.2, 0.26, 0.12, 0, 5.4, 3.0, basicMat('#d9453c'));
    return { g: g, top: topY + 3.6, lx: 0, lz: 0, w: 5.0 };
  }

  function bCnSwfc(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.6);
    const glass = towerMat('#2f607f', 26, 9, { lit: 0.06 });
    const white = stdMat('#dfe6ec', 0.4, 0.35);
    const baseY = 1.2, n = 19, sh = 1.12;
    for (let k = 0; k < n; k++) {
      const size = 5.15 - k * 0.04;
      addBox(g, size, sh * 0.96, size, 0, baseY + sh * k, 0, glass);
      if (k % 5 === 0) addBox(g, size + 0.2, 0.16, size + 0.2, 0, baseY + sh * k, 0, white);
    }
    const topY = baseY + sh * n;
    // «проём-штопор»: две стойки и верхняя перемычка, сквозь которые видно небо
    addBox(g, 1.0, 5.2, 3.4, -1.95, topY, 0, white);
    addBox(g, 1.0, 5.2, 3.4, 1.95, topY, 0, white);
    addBox(g, 4.9, 0.9, 3.4, 0, topY + 5.2, 0, white);
    addBox(g, 3.3, 0.35, 3.4, 0, topY + 0.2, 0, stdMat('#2f607f', 0.35, 0.3));
    // наклонная верхняя кромка
    tRot(g, new THREE.BoxGeometry(2.6, 0.35, 3.6), white, -0.6, topY + 6.3, 0, 0, 0, -0.12);
    tRot(g, new THREE.BoxGeometry(1.7, 0.32, 3.6), white, 0.85, topY + 6.72, 0, 0, 0, -0.12);
    spire(g, 1.2, 0, topY + 6.9, 1.4, 0.06);
    return { g: g, top: topY + 8.4, lx: 0, lz: 0, w: 5.15 };
  }

  function bCnJinMao(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.2);
    const glass = towerMat('#346a82', 18, 8, { lit: 0.06 });
    const steel = stdMat('#d7dfe6', 0.4, 0.35);
    let y = 1.2;
    // затухающие ярусы-«пагода» с карнизами
    const tiers = [4.8, 4.35, 3.9, 3.45, 3.0, 2.55, 2.1, 1.7];
    for (let k = 0; k < tiers.length; k++) {
      const s = tiers[k]; const h = 2.6 - k * 0.08;
      addBox(g, s, h, s, 0, y, 0, glass);
      addBox(g, s + 0.72, 0.22, s + 0.72, 0, y + h, 0, steel);
      addBox(g, s + 0.34, 0.18, s + 0.34, 0, y + h + 0.22, 0, stdMat('#2c5a70', 0.5, 0.3));
      y += h + 0.42;
    }
    addCyl(g, 0.5, 0.95, 1.2, 0, y, 0, steel, 12);
    spire(g, 0, 0, y + 1.2, 2.4, 0.09);
    return { g: g, top: y + 3.8, lx: 0, lz: 0, w: 4.8 };
  }

  function bCnPearl(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 16); tPlinth(g, 6.6);
    const steel = stdMat('#d7dfe6', 0.4, 0.35);
    const pink = glassMat('#c8447c', 0.45, 0.12, 0.16);
    const baseY = 1.2;
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2 + 0.5;
      addCyl(g, 0.42, 0.54, 7.4, Math.cos(a) * 1.55, baseY, Math.sin(a) * 1.55, steel, 10);
    }
    addCyl(g, 0.5, 0.72, 22.0, 0, baseY, 0, steel, 14);
    tSphere(g, 2.05, 0, baseY + 7.6, 0, pink);
    tSphere(g, 1.48, 0, baseY + 15.4, 0, pink);
    tSphere(g, 0.56, 0, baseY + 19.9, 0, glassMat('#e06a94', 0.4, 0.12, 0.2));
    for (let k = 0; k < 4; k++) addCyl(g, 0.78 + k * 0.03, 0.9 + k * 0.03, 0.16, 0, baseY + 4.2 + k * 1.6, 0, steel, 14);
    addCyl(g, 0.09, 0.3, 6.6, 0, baseY + 20.5, 0, steel, 8);
    spire(g, 0, 0, baseY + 27.0, 1.4, 0.06);
    return { g: g, top: baseY + 29.8, lx: 0, lz: 0, w: 4.7 };
  }

  function bCnZun(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.6);
    const glass = towerMat('#356f8c', 30, 8, { lit: 0.06 });
    const steel = stdMat('#dfe6ec', 0.4, 0.35);
    const baseY = 1.2, H = 27, n = 24;
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const w = 4.3 + Math.pow(Math.abs(t - 0.5) * 2, 1.6) * 1.0;
      addBox(g, w, H / n + 0.04, w, 0, baseY + k * H / n, 0, glass);
      if (k % 6 === 0) addBox(g, w + 0.24, 0.2, w + 0.24, 0, baseY + k * H / n, 0, steel);
    }
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { addBox(g, 0.16, H, 0.16, s[0] * 2.1, baseY, s[1] * 2.1, steel); });
    addBox(g, 5.5, 0.36, 5.5, 0, baseY + H, 0, steel);
    addCyl(g, 0.15, 0.42, 1.6, 0, baseY + H + 0.36, 0, steel, 10);
    spire(g, 0, 0, baseY + H + 1.96, 1.6, 0.07);
    return { g: g, top: baseY + H + 3.6, lx: 0, lz: 0, w: 4.6 };
  }

  function bCnCanton(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 17); tPlinth(g, 6.8);
    const steel = stdMat('#cfd9e2', 0.35, 0.45);
    const baseY = 1.2, H = 21.5, rings = 9;
    function radAt(t) { return (1.0 + Math.pow(Math.abs(t - 0.42), 1.35) * 2.4) * 1.45; }
    for (let k = 0; k <= rings; k++) {
      const t = k / rings; const r = radAt(t);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.16, 20, 1, true), steel);
      ring.position.set(0, baseY + t * H, 0); ring.castShadow = true; g.add(ring);
    }
    for (let s = 0; s < 12; s++) {
      const a = s / 12 * Math.PI * 2;
      for (let k = 0; k < rings; k++) {
        const t0 = k / rings, t1 = (k + 1) / rings;
        const r0 = radAt(t0), r1 = radAt(t1);
        tBeam(g, Math.cos(a) * r0, baseY + t0 * H, Math.sin(a) * r0, Math.cos(a) * r1, baseY + t1 * H, Math.sin(a) * r1, 0.15, steel);
      }
    }
    addCyl(g, 2.5, 2.8, 0.7, 0, baseY + H, 0, steel, 20);
    addCyl(g, 0.26, 0.52, 6.0, 0, baseY + H + 0.7, 0, steel, 10);
    addCyl(g, 0.09, 0.2, 3.0, 0, baseY + H + 6.7, 0, steel, 8);
    try {
      const rw = radAt(0.42) * 1.01;
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(rw, rw, 0.24, 24, 1, true), basicMat('#ff7a5c'));
      glow.position.set(0, baseY + 0.42 * H, 0); g.add(glow);
    } catch (e) { /* ignore */ }
    return { g: g, top: baseY + H + 9.8, lx: 0, lz: 0, w: 4.8 };
  }

  function bCnCctv(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 23);
    addBox(g, 12.6, 1.2, 7.6, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const glass = towerMat('#33566e', 14, 7, { lit: 0.05 });
    const white = stdMat('#dfe6ec', 0.42, 0.35);
    addBox(g, 9.8, 2.0, 5.4, 0, 1.2, 0, glass);
    tRot(g, new THREE.BoxGeometry(2.8, 10.8, 5.4), glass, -4.0, 7.0, 0, 0, 0, -0.17);
    tRot(g, new THREE.BoxGeometry(2.8, 10.8, 5.4), glass, 4.0, 7.0, 0, 0, 0, 0.17);
    addBox(g, 9.6, 2.6, 5.4, 0, 11.9, 0, glass);
    [[-5.3, 1.2], [5.3, 1.2]].forEach(function (p) {
      addBox(g, 0.28, 12.4, 0.28, p[0], 1.2, 2.75, white);
      addBox(g, 0.28, 12.4, 0.28, p[0], 1.2, -2.75, white);
    });
    addBox(g, 10.9, 0.28, 0.3, 0, 14.3, 2.76, white);
    addBox(g, 10.9, 0.28, 0.3, 0, 14.3, -2.76, white);
    addBox(g, 10.9, 0.28, 5.6, 0, 14.6, 0, white);
    addBox(g, 11.4, 0.24, 5.8, 0, 1.2, 0, white);
    return { g: g, top: 15.6, lx: 0, lz: 0, w: 9.5 };
  }

  function bCnTaipei(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.8);
    const glass = towerMat('#3a8a8f', 10, 8, { lit: 0.06 });
    const steel = stdMat('#dfe6ec', 0.4, 0.35);
    let y = 1.2;
    for (let k = 0; k < 6; k++) {
      const s = 4.1 - k * 0.17;
      addBox(g, s, 3.0, s, 0, y, 0, glass);
      addBox(g, s + 1.15, 0.78, s + 1.15, 0, y + 3.0, 0, stdMat('#2f6f7e', 0.5, 0.25));
      addBox(g, s + 0.95, 0.2, s + 0.95, 0, y + 3.78, 0, steel);
      y += 4.0;
    }
    addBox(g, 2.2, 1.6, 2.2, 0, y, 0, glass);
    spire(g, 0, 0, y + 1.6, 3.2, 0.08);
    return { g: g, top: y + 5.0, lx: 0, lz: 0, w: 4.2 };
  }

  function bCnGeneric(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 17); tPlinth(g, 7.2);
    const hex = Math.abs((x + z) | 0) % 2 ? '#37758f' : '#2e6680';
    const hh = 16 + (Math.abs((x * 7 + z * 3) | 0) % 6);
    addBox(g, 4.0, hh, 4.0, 0, 1.2, 0, towerMat(hex, 22, 8, { lit: 0.06 }));
    for (let k = 0; k < 4; k++) bands(g, 4.0, 4.0, 0, 0, [1.2 + 3.2 + k * 4.2], 0.24, null, stdMat('#dfe6ec', 0.45, 0.3));
    addBox(g, 4.5, 0.32, 4.5, 0, 1.2 + hh, 0, stdMat('#dfe6ec', 0.45, 0.3));
    addBox(g, 2.4, 1.0, 2.4, 0, 1.2 + hh + 0.32, 0, stdMat('#c73f36', 0.6, 0.2));
    return { g: g, top: 1.2 + hh + 1.7, lx: 0, lz: 0, w: 4.0 };
  }

  function bCnLow(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 22);
    addBox(g, 9.6, 1.2, 6.8, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    addBox(g, 8.4, 4.6, 5.4, 0, 1.2, 0, towerMat('#3a7c93', 6, 10, { lit: 0.06 }));
    // традиционная многоярусная крыша-пагода
    addBox(g, 9.4, 0.3, 6.4, 0, 5.8, 0, stdMat('#d7dfe6', 0.4, 0.3));
    addBox(g, 8.4, 0.9, 5.4, 0, 6.1, 0, stdMat('#a33a30', 0.55, 0.15));
    addBox(g, 7.0, 0.8, 4.2, 0, 7.0, 0, stdMat('#b84338', 0.55, 0.15));
    addBox(g, 5.2, 0.5, 3.0, 0, 7.8, 0, stdMat('#8f3128', 0.55, 0.15));
    addBox(g, 3.4, 0.26, 0.12, 0, 2.6, 2.78, basicMat('#f0c24a'));
    return { g: g, top: 8.6, lx: 0, lz: 0, w: 8.4 };
  }

  // ------------------------------------------------------------------ США
  function bUsEmpire(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 8.2);
    const stone = towerMat('#d9d3c4', 12, 7, { lit: 0.05, style: 1 });
    const stone2 = stdMat('#c9c2b0', 0.7, 0.08);
    const steel = stdMat('#c3ccd4', 0.35, 0.5);
    const baseY = 1.2;
    const tiers = [[5.6, 5.2], [4.7, 5.0], [3.8, 4.6], [3.0, 4.0], [2.2, 3.4]];
    let y = baseY;
    for (let k = 0; k < tiers.length; k++) {
      const s = tiers[k][0], h = tiers[k][1];
      addBox(g, s, h, s, 0, y, 0, stone);
      addBox(g, s + 0.28, 0.22, s + 0.28, 0, y + h, 0, stone2);
      corners(g, s, s, 0, 0, y, h, '#e9e4d8', 0.2);
      y += h;
    }
    // корона и шпиль
    addBox(g, 1.8, 1.2, 1.8, 0, y, 0, stone2);
    addCyl(g, 0.34, 0.72, 2.6, 0, y + 1.2, 0, steel, 12);
    spire(g, 0, 0, y + 3.8, 3.2, 0.08);
    addBox(g, 4.2, 0.28, 0.14, 0, 5.6, 3.0, basicMat('#f0d58a'));
    return { g: g, top: y + 8.2, lx: 0, lz: 0, w: 5.2 };
  }

  function bUsChrysler(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.6);
    const stone = towerMat('#c9c6bd', 16, 7, { lit: 0.05, style: 2 });
    const steel = metalSteel();
    const baseY = 1.2;
    addBox(g, 5.4, 7.4, 5.4, 0, baseY, 0, stone);
    corners(g, 5.4, 5.4, 0, 0, baseY, 7.4, '#e4e0d6', 0.22);
    addBox(g, 4.2, 14.2, 4.2, 0, baseY + 7.4, 0, stone);
    corners(g, 4.2, 4.2, 0, 0, baseY + 7.4, 14.2, '#e9e5da', 0.2);
    // корона: сужающиеся гранёные ярусы + «солнечные» лучи
    let y = baseY + 21.6;
    const crown = [[2.2, 1.6, 0.5], [1.75, 1.35, 0.55], [1.3, 1.0, 0.6], [0.85, 0.55, 0.6]];
    for (let k = 0; k < crown.length; k++) {
      addCyl(g, crown[k][1], crown[k][0], crown[k][2], 0, y, 0, steel, 8);
      y += crown[k][2];
    }
    for (let a = 0; a < 8; a++) {
      const ang = a / 8 * Math.PI * 2;
      tRot(g, new THREE.BoxGeometry(0.16, 2.6, 0.5), steel, Math.cos(ang) * 0.85, baseY + 21.6 + 0.75, Math.sin(ang) * 0.85, 0, -ang, 0.42);
    }
    spire(g, 0, 0, y, 2.4, 0.07);
    addBox(g, 4.2, 0.26, 0.14, 0, 5.2, 2.76, basicMat('#f2d792'));
    return { g: g, top: y + 3.4, lx: 0, lz: 0, w: 5.0 };
  }

  function bUsWtc(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 20);
    addBox(g, 8.6, 1.2, 8.6, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    addBox(g, 5.6, 2.6, 5.6, 0, 1.2, 0, stdMat('#9aa3ab', 0.6, 0.25));
    const glass = towerMat('#4f7fa8', 26, 8, { lit: 0.06 });
    const white = stdMat('#e4eaf0', 0.35, 0.35);
    const baseY = 3.8, n = 21, sh = 1.02;
    for (let k = 0; k < n; k++) {
      const s = 5.5 - k * 0.09;
      addBox(g, s, sh * 0.97, s, 0, baseY + sh * k, 0, glass);
    }
    const topY = baseY + sh * n;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      addBox(g, 0.2, n * sh, 0.2, s[0] * 1.85, baseY, s[1] * 1.85, white);
    });
    addBox(g, 4.2, 0.34, 4.2, 0, topY, 0, white);
    addCyl(g, 0.2, 0.62, 2.0, 0, topY + 0.34, 0, white, 12);
    spire(g, 0, 0, topY + 2.3, 5.0, 0.07);
    return { g: g, top: topY + 7.6, lx: 0, lz: 0, w: 5.5 };
  }

  function bUs432(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 17); tPlinth(g, 6.8);
    const white = stdMat('#e7e4dc', 0.6, 0.1);
    const baseY = 1.2, H = 28.5, n = 28;
    for (let k = 0; k < n; k++) {
      const h = H / n;
      addBox(g, 3.5, h * 0.82, 3.5, 0, baseY + k * h, 0, towerMat(k % 2 ? '#cfccc3' : '#d8d5cc', 2, 3, { lit: 0.03 }));
      addBox(g, 3.8, h * 0.18, 3.8, 0, baseY + k * h + h * 0.82, 0, white);
    }
    const topY = baseY + H;
    // открытые технические этажи наверху
    addBox(g, 3.1, 1.8, 3.1, 0, topY, 0, white);
    addBox(g, 2.2, 1.6, 2.2, 0, topY + 1.8, 0, white);
    addCyl(g, 0.1, 0.22, 2.0, 0, topY + 3.4, 0, stdMat('#c3ccd4', 0.4, 0.5), 8);
    return { g: g, top: topY + 5.6, lx: 0, lz: 0, w: 3.8 };
  }

  function bUsWillis(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 21); tPlinth(g, 8.6);
    const glass = towerMat('#3a444e', 22, 8, { lit: 0.05 });
    const dark = stdMat('#2d353d', 0.6, 0.3);
    const white = stdMat('#d9e0e6', 0.42, 0.35);
    const baseY = 1.2;
    // «связка труб»: три уступа
    addBox(g, 6.4, 11.0, 6.4, 0, baseY, 0, glass);
    addBox(g, 5.2, 9.0, 5.2, 0, baseY + 11.0, 0, glass);
    addBox(g, 4.0, 7.2, 4.0, 0, baseY + 20.0, 0, glass);
    for (let k = 0; k < 4; k++) {
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
        const w = k === 0 ? 3.2 : (k === 1 ? 2.6 : 2.0);
        addBox(g, 0.18, 11 + k * 0, 0.18, s[0] * (w - 0.08), baseY + (k === 0 ? 0 : 0), s[1] * (w - 0.08), white);
      });
      break;
    }
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      addBox(g, 0.18, 11.0, 0.18, s[0] * 3.12, baseY, s[1] * 3.12, white);
      addBox(g, 0.18, 9.0, 0.18, s[0] * 2.52, baseY + 11.0, s[1] * 2.52, white);
      addBox(g, 0.18, 7.2, 0.18, s[0] * 1.92, baseY + 20.0, s[1] * 1.92, white);
    });
    addBox(g, 4.6, 0.3, 4.6, 0, baseY + 27.2, 0, white);
    addBox(g, 3.2, 0.4, 3.2, 0, baseY + 27.5, 0, dark);
    // две антенны
    addCyl(g, 0.07, 0.16, 4.6, -1.2, baseY + 27.9, 0, white, 8);
    addCyl(g, 0.07, 0.16, 4.6, 1.2, baseY + 27.9, 0, white, 8);
    return { g: g, top: baseY + 32.6, lx: 0, lz: 0, w: 6.4 };
  }

  function bUsTransamerica(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19);
    addBox(g, 9.2, 1.2, 7.6, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const white = stdMat('#e9e7e1', 0.55, 0.1);
    addBox(g, 7.6, 3.2, 5.2, 0, 1.2, 0, white);
    addBox(g, 3.0, 4.8, 4.0, -3.6, 1.2, 0, white);
    addBox(g, 3.0, 4.8, 4.0, 3.6, 1.2, 0, white);
    const pyr = tRot(g, new THREE.ConeGeometry(4.1, 21.5, 4), white, 0, 1.2 + 3.2 + 10.75, 0, 0, Math.PI / 4, 0);
    addBox(g, 1.5, 2.2, 1.5, 0, 25.8, 0, white);
    spire(g, 0, 0, 27.8, 3.4, 0.07);
    return { g: g, top: 31.4, lx: 0, lz: 0, w: 5.2 };
  }

  function bUsBank(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.6);
    const glass = towerMat('#6a5a48', 26, 9, { lit: 0.05 });
    const white = stdMat('#d9d4c8', 0.5, 0.2);
    const baseY = 1.2;
    addBox(g, 5.0, 20.0, 5.0, 0, baseY, 0, glass);
    corners(g, 5.0, 5.0, 0, 0, baseY, 20.0, '#e3ded2', 0.22);
    // ступенчатая круглая корона
    addCyl(g, 1.7, 2.2, 2.2, 0, baseY + 20.0, 0, glass, 16);
    addCyl(g, 1.2, 1.7, 1.6, 0, baseY + 22.2, 0, white, 16);
    addCyl(g, 0.7, 1.2, 1.2, 0, baseY + 23.8, 0, glass, 16);
    addBox(g, 5.4, 0.3, 5.4, 0, baseY + 20.0, 0, white);
    spire(g, 0, 0, baseY + 25.0, 2.6, 0.07);
    return { g: g, top: baseY + 28.2, lx: 0, lz: 0, w: 5.0 };
  }

  function bUsGeneric(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.4);
    const hh = 16 + (Math.abs((x * 5 + z * 9) | 0) % 7);
    const hex = Math.abs((x + z) | 0) % 2 ? '#4a6a86' : '#3c5670';
    addBox(g, 4.1, hh, 4.1, 0, 1.2, 0, towerMat(hex, 22, 8, { lit: 0.05 }));
    addBox(g, 4.6, 0.3, 4.6, 0, 1.2 + hh, 0, stdMat('#d9d4c8', 0.5, 0.25));
    addBox(g, 3.0, 1.2, 3.0, 0, 1.2 + hh + 0.3, 0, stdMat('#3c4a58', 0.6, 0.3));
    for (let k = 0; k < 3; k++) bands(g, 4.1, 4.1, 0, 0, [1.2 + 4 + k * 4.4], 0.22, null, stdMat('#c9c4b8', 0.5, 0.25));
    return { g: g, top: 1.2 + hh + 1.7, lx: 0, lz: 0, w: 4.1 };
  }

  function bUsLow(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 22);
    addBox(g, 10.2, 1.2, 7.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const stone = towerMat('#d6cfbe', 6, 10, { lit: 0.04, style: 1 });
    addBox(g, 7.6, 5.2, 5.4, 0, 1.2, 0, stone);
    // «утюг»: клиновидный выступ
    tRot(g, new THREE.BoxGeometry(2.6, 5.2, 5.4), stone, 0, 1.2 + 2.6, 0, 0, Math.PI / 4, 0);
    addBox(g, 8.4, 0.4, 6.0, 0, 6.4, 0, stdMat('#c7bfae', 0.55, 0.15));
    addBox(g, 8.0, 0.5, 5.8, 0, 6.8, 0, stdMat('#8f8a80', 0.6, 0.2));
    addBox(g, 7.2, 0.22, 0.14, 0, 3.4, 2.74, basicMat('#e8c170'));
    return { g: g, top: 7.6, lx: 0, lz: 0, w: 8.0 };
  }

  function metalSteel() { return stdMat('#cfd6dc', 0.28, 0.65); }

  // ------------------------------------------------------------------ ФРАНЦИЯ
  function bFrEiffel(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 24);
    addBox(g, 9.6, 1.0, 9.6, 0, 0, 0, stdMat('#c9c2b2', 0.8, 0.05));
    const iron = stdMat('#6a5442', 0.55, 0.35);
    const iron2 = stdMat('#7c6450', 0.5, 0.4);
    const baseY = 1.0;
    // четыре опоры, сходящиеся кверху
    const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    legs.forEach(function (s) {
      tBeam(g, s[0] * 2.55, baseY, s[1] * 2.55, s[0] * 1.65, baseY + 7.0, s[1] * 1.65, 0.62, iron);
      tBeam(g, s[0] * 1.65, baseY + 7.0, s[1] * 1.65, s[0] * 0.78, baseY + 16.4, s[1] * 0.78, 0.46, iron);
      tBeam(g, s[0] * 0.78, baseY + 16.4, s[1] * 0.78, s[0] * 0.34, baseY + 25.6, s[1] * 0.34, 0.28, iron2);
    });
    // ярусы-площадки
    [[7.0, 5.0, 0.5], [16.4, 3.3, 0.42], [25.6, 2.0, 0.36]].forEach(function (p) {
      addBox(g, p[1], p[2], p[1], 0, baseY + p[0], 0, iron2);
      addBox(g, p[1] + 0.5, 0.16, p[1] + 0.5, 0, baseY + p[0] + p[2], 0, iron);
    });
    // ажурные пояса и диагонали
    [3.6, 10.4, 13.4, 20.6, 23.0].forEach(function (yy) {
      const w = yy < 7 ? 4.6 : (yy < 16.4 ? 2.8 : 1.3);
      addBox(g, w * 2, 0.14, w * 2, 0, baseY + yy, 0, iron);
    });
    // арка между опорами
    for (let a = 0; a < 2; a++) {
      const zz = a ? 2.0 : -2.0;
      for (let k = 0; k < 6; k++) {
        const t0 = k / 6, t1 = (k + 1) / 6;
        const ang0 = Math.PI * t0, ang1 = Math.PI * t1;
        tBeam(g, -2.0 * Math.cos(ang0), baseY + 0.9 + 3.4 * Math.sin(ang0), zz, -2.0 * Math.cos(ang1), baseY + 0.9 + 3.4 * Math.sin(ang1), zz, 0.16, iron);
        tBeam(g, 2.0 * Math.cos(ang0), baseY + 0.9 + 3.4 * Math.sin(ang0), zz, 2.0 * Math.cos(ang1), baseY + 0.9 + 3.4 * Math.sin(ang1), zz, 0.16, iron);
      }
    }
    // верхняя башенка и антенна
    addBox(g, 1.5, 1.4, 1.5, 0, baseY + 26.0, 0, iron2);
    addCyl(g, 0.1, 0.42, 3.4, 0, baseY + 27.4, 0, iron, 10);
    spire(g, 0, 0, baseY + 30.6, 1.6, 0.06);
    return { g: g, top: baseY + 33.0, lx: 0, lz: 0, w: 6.0 };
  }

  function bFrGrandeArche(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 23);
    addBox(g, 11.4, 1.2, 8.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const white = stdMat('#e7e3da', 0.55, 0.12);
    const glass = glassMat('#7a96ad', 0.5, 0.18, 0.05);
    const baseY = 1.2;
    // левая и правая «стены» с проёмом посередине
    addBox(g, 2.9, 10.2, 4.4, -3.4, baseY, 0, white);
    addBox(g, 2.9, 10.2, 4.4, 3.4, baseY, 0, white);
    // верхний и нижний мосты
    addBox(g, 9.7, 2.5, 4.4, 0, baseY + 7.7, 0, white);
    addBox(g, 7.0, 1.2, 4.2, 0, baseY, 0, white);
    // стеклянные вставки внутри проёма
    addBox(g, 3.9, 6.5, 0.3, 0, baseY + 1.2, -2.0, glass);
    addBox(g, 9.4, 0.22, 4.5, 0, baseY + 10.2, 0, stdMat('#d4d0c6', 0.55, 0.15));
    addBox(g, 9.2, 0.6, 4.4, 0, baseY + 10.42, 0, glass);
    return { g: g, top: baseY + 11.6, lx: 0, lz: 0, w: 7.2 };
  }

  function bFrMontparnasse(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19);
    addBox(g, 8.6, 1.2, 7.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const dark = towerMat('#3b3835', 34, 8, { lit: 0.04 });
    const rib = stdMat('#2c2a28', 0.5, 0.35);
    const baseY = 1.2;
    addBox(g, 5.4, 26.4, 3.8, 0, baseY, 0, dark);
    for (let k = 0; k < 4; k++) addBox(g, 0.22, 26.4, 3.86, -2.2 + k * 1.47, baseY, 0, rib);
    corners(g, 5.4, 3.8, 0, 0, baseY, 26.4, '#57504a', 0.22);
    addBox(g, 5.6, 0.34, 4.0, 0, baseY + 26.4, 0, rib);
    addBox(g, 4.2, 1.4, 2.8, 0, baseY + 26.74, 0, stdMat('#4a4642', 0.55, 0.3));
    addBox(g, 1.2, 1.2, 1.2, 1.6, baseY + 28.14, 0, stdMat('#5a5550', 0.55, 0.3));
    return { g: g, top: baseY + 29.8, lx: 0, lz: 0, w: 5.4 };
  }

  function bFrTourFirst(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.8);
    const glass = towerMat('#3f6f82', 8, 10, { lit: 0.06 });
    const white = stdMat('#e3e8ec', 0.42, 0.25);
    const baseY = 1.7, slices = 23, sh = 1.08;
    for (let k = 0; k < slices; k++) {
      const size = 4.8 - k * 0.035;
      const rot = k * 0.062;
      const sl = new THREE.Mesh(new THREE.BoxGeometry(size, sh * 0.88, size), glass);
      sl.position.y = baseY + sh * (k + 0.5); sl.rotation.y = rot; sl.castShadow = true; g.add(sl);
      if (k % 5 === 0) { const bd = new THREE.Mesh(new THREE.BoxGeometry(size + 0.26, 0.18, size + 0.26), white); bd.position.y = baseY + sh * k + 0.1; bd.rotation.y = rot; g.add(bd); }
    }
    const topY = baseY + sh * slices;
    addBox(g, 3.2, 0.36, 3.2, 0, topY, 0, white);
    addCyl(g, 0.14, 0.42, 1.8, 0, topY + 0.36, 0, white, 10);
    spire(g, 0, 0, topY + 2.2, 1.8, 0.07);
    return { g: g, top: topY + 4.0, lx: 0, lz: 0, w: 4.8 };
  }

  function bFrHekla(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.8);
    const glass = towerMat('#5a8aa6', 20, 9, { lit: 0.06 });
    const white = stdMat('#e6ebef', 0.42, 0.25);
    const baseY = 1.2;
    addBox(g, 5.2, 10.0, 4.8, 0, baseY, 0, glass);
    addBox(g, 4.3, 8.2, 4.2, 0, baseY + 10.0, 0, glass);
    addBox(g, 3.3, 6.4, 3.6, 0, baseY + 18.2, 0, glass);
    addBox(g, 5.5, 0.28, 5.1, 0, baseY + 10.0, 0, white);
    addBox(g, 4.6, 0.28, 4.5, 0, baseY + 18.2, 0, white);
    addBox(g, 3.6, 0.34, 3.9, 0, baseY + 24.6, 0, white);
    addBox(g, 2.2, 1.2, 2.4, 0, baseY + 24.94, 0, stdMat('#c9d2d9', 0.5, 0.3));
    spire(g, 0, 0, baseY + 26.14, 1.4, 0.06);
    return { g: g, top: baseY + 27.8, lx: 0, lz: 0, w: 5.2 };
  }

  function bFrMajunga(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.4);
    const glass = towerMat('#3e6a80', 26, 8, { lit: 0.05 });
    const white = stdMat('#e4e9ed', 0.42, 0.25);
    const baseY = 1.2;
    addBox(g, 4.6, 22.0, 4.2, 0, baseY, 0, glass);
    for (let k = 0; k < 8; k++) addBox(g, 4.8, 0.3, 4.4, 0, baseY + 2.2 + k * 2.6, 0, white);
    addBox(g, 4.9, 0.4, 4.5, 0, baseY + 22.0, 0, white);
    addBox(g, 3.6, 1.4, 3.4, 0, baseY + 22.4, 0, stdMat('#c6cfd6', 0.5, 0.3));
    addBox(g, 2.4, 1.0, 2.4, 0, baseY + 23.8, 0, glassMat('#3e6a80', 0.5, 0.18, 0.06));
    return { g: g, top: baseY + 25.4, lx: 0, lz: 0, w: 4.6 };
  }

  function bFrHaussmann(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 23);
    addBox(g, 9.6, 1.0, 7.2, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const cream = towerMat('#d8cdb8', 6, 10, { lit: 0.04, style: 1 });
    const cream2 = stdMat('#e2d8c4', 0.65, 0.08);
    const zinc = stdMat('#5d6673', 0.5, 0.25);
    const baseY = 1.0;
    addBox(g, 8.2, 1.4, 5.2, 0, baseY, 0, stdMat('#a99c86', 0.7, 0.05)); // первый этаж-магазины
    addBox(g, 8.0, 4.6, 5.0, 0, baseY + 1.4, 0, cream);
    // балконы-пояса
    [baseY + 2.6, baseY + 4.1, baseY + 5.5].forEach(function (yy) { addBox(g, 8.3, 0.12, 5.3, 0, yy, 0, stdMat('#4b4a48', 0.5, 0.4)); });
    addBox(g, 8.5, 0.26, 5.5, 0, baseY + 6.0, 0, cream2);
    // мансарда
    addBox(g, 7.8, 1.1, 4.8, 0, baseY + 6.26, 0, zinc);
    addBox(g, 6.8, 0.7, 4.0, 0, baseY + 7.36, 0, zinc);
    addBox(g, 5.4, 0.35, 3.0, 0, baseY + 8.06, 0, stdMat('#4d5560', 0.55, 0.25));
    // трубы
    [-2.6, 0, 2.6].forEach(function (xx) { addBox(g, 0.5, 1.2, 0.5, xx, baseY + 7.1, 1.2, stdMat('#8f8578', 0.7, 0.05)); });
    return { g: g, top: baseY + 9.0, lx: 0, lz: 0, w: 8.2 };
  }

  function bFrArc(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 21);
    addBox(g, 8.6, 0.9, 5.0, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const stone = stdMat('#dcd5c5', 0.62, 0.08);
    const stone2 = stdMat('#cfc7b5', 0.62, 0.08);
    const baseY = 0.9;
    addBox(g, 2.4, 6.2, 3.2, -2.7, baseY, 0, stone);
    addBox(g, 2.4, 6.2, 3.2, 2.7, baseY, 0, stone);
    addBox(g, 7.8, 2.0, 3.2, 0, baseY + 6.2, 0, stone);
    addBox(g, 8.2, 0.3, 3.5, 0, baseY + 8.2, 0, stone2);
    addBox(g, 7.4, 0.3, 3.4, 0, baseY + 5.9, 0, stone2);
    addBox(g, 8.4, 0.26, 3.4, 0, baseY + 3.4, 0, stone2);
    addBox(g, 3.0, 0.5, 0.2, 0, baseY + 5.5, 1.64, stone2);
    return { g: g, top: baseY + 8.9, lx: 0, lz: 0, w: 7.8 };
  }

  function bFrGeneric(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.4);
    const hh = 15 + (Math.abs((x * 3 + z * 7) | 0) % 7);
    const hex = Math.abs((x + z) | 0) % 2 ? '#4d738c' : '#3f627b';
    addBox(g, 4.1, hh, 4.1, 0, 1.2, 0, towerMat(hex, 20, 8, { lit: 0.05 }));
    for (let k = 0; k < 4; k++) bands(g, 4.1, 4.1, 0, 0, [1.2 + 3 + k * 3.6], 0.26, null, stdMat('#e4e9ed', 0.45, 0.25));
    addBox(g, 4.6, 0.34, 4.6, 0, 1.2 + hh, 0, stdMat('#e4e9ed', 0.45, 0.25));
    addBox(g, 2.8, 1.0, 2.8, 0, 1.2 + hh + 0.34, 0, stdMat('#5d6673', 0.55, 0.25));
    return { g: g, top: 1.2 + hh + 1.5, lx: 0, lz: 0, w: 4.1 };
  }

  // ------------------------------------------------------------------ ИСПАНИЯ
  function bEsCristal(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.8);
    const glass = towerMat('#2f7d82', 5, 9, { lit: 0.06 });
    const glass2 = towerMat('#276a70', 5, 9, { lit: 0.05 });
    const white = stdMat('#e8ecef', 0.42, 0.2);
    const baseY = 1.7, slices = 22, sh = 1.06;
    for (let k = 0; k < slices; k++) {
      const size = 4.75 - k * 0.03;
      const rot = k * 0.064;
      const sl = new THREE.Mesh(new THREE.BoxGeometry(size, sh * 0.86, size), k % 2 ? glass : glass2);
      sl.position.y = baseY + sh * (k + 0.5); sl.rotation.y = rot; sl.castShadow = true; g.add(sl);
      if (k % 5 === 0) { const bd = new THREE.Mesh(new THREE.BoxGeometry(size + 0.26, 0.18, size + 0.26), white); bd.position.y = baseY + sh * k + 0.1; bd.rotation.y = rot; g.add(bd); }
    }
    const topY = baseY + sh * slices;
    addBox(g, 3.2, 0.34, 3.2, 0, topY, 0, white);
    // скошенная «кристальная» кровля
    wedgeRoof(g, 3.0, 3.0, 1.8, 0, topY + 0.34, 0, glassMat('#2f7d82', 0.5, 0.15, 0.1), 1);
    addBox(g, 0.5, 0.5, 0.5, 1.0, topY + 2.0, 0, white);
    spire(g, 0.4, 0, topY + 1.2, 1.8, 0.07);
    return { g: g, top: topY + 3.6, lx: 0, lz: 0, w: 4.7 };
  }

  function bEsKio(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 23);
    addBox(g, 10.6, 1.2, 6.2, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const glass = towerMat('#3f6f8c', 22, 8, { lit: 0.06 });
    const steel = stdMat('#e2e7ea', 0.4, 0.35);
    const tilt = 0.19, H = 19.5, w = 3.9, baseY = 1.2;
    [-1, 1].forEach(function (s) {
      const cx = s * 2.65, cy = baseY + H / 2 + 0.5;
      // башни наклонены друг к другу (как Puerta de Europa)
      tRot(g, new THREE.BoxGeometry(w, H, 4.2), glass, cx, cy, 0, 0, 0, s * tilt);
      [-1, 1].forEach(function (d) {
        tRot(g, new THREE.BoxGeometry(0.26, H, 0.3), steel, cx, cy, d * 2.12, 0, 0, s * tilt);
      });
      [-1, 1].forEach(function (d) {
        tRot(g, new THREE.BoxGeometry(0.3, H, 0.26), steel, cx + d * (w / 2 - 0.1), cy, 0, 0, 0, s * tilt);
      });
      const topX = cx - s * Math.sin(tilt) * (H / 2);
      const topY = baseY + H + 0.7;
      addBox(g, 2.8, 0.5, 3.2, topX, topY, 0, steel);
      addCyl(g, 0.07, 0.14, 3.0, topX, topY + 0.5, 0, steel, 8);
    });
    return { g: g, top: baseY + H + 4.4, lx: 0, lz: 0, w: 6.6 };
  }

  function bEsCepsa(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 20); tPlinth(g, 8.4);
    const glass = towerMat('#3a6f8a', 24, 8, { lit: 0.06 });
    const white = stdMat('#e6eaee', 0.42, 0.25);
    const baseY = 1.2;
    addBox(g, 3.5, 23.0, 3.5, -1.6, baseY, 0, glass);
    addBox(g, 3.1, 18.0, 3.1, 1.8, baseY, 0.4, glass);
    [-1, 1].forEach(function (s) { addBox(g, 0.18, 23.0, 3.55, -1.6 + s * 1.7, baseY, 0, white); });
    addBox(g, 4.0, 0.32, 4.0, -1.6, baseY + 23.0, 0, white);
    addBox(g, 3.5, 0.3, 3.5, 1.8, baseY + 18.0, 0.4, white);
    addBox(g, 2.2, 1.2, 2.2, -1.6, baseY + 23.32, 0, stdMat('#c8d0d6', 0.5, 0.3));
    addBox(g, 1.8, 0.9, 1.8, 1.8, baseY + 18.3, 0.4, stdMat('#c8d0d6', 0.5, 0.3));
    return { g: g, top: baseY + 25.4, lx: 0, lz: 0, w: 5.2 };
  }

  function bEsPwc(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.6);
    const dark = towerMat('#33414d', 26, 8, { lit: 0.05 });
    const white = stdMat('#e7ebee', 0.42, 0.25);
    const baseY = 1.2;
    addBox(g, 4.5, 22.4, 4.2, 0, baseY, 0, dark);
    for (let k = 0; k < 9; k++) addBox(g, 4.7, 0.26, 4.4, 0, baseY + 2.4 + k * 2.4, 0, white);
    addBox(g, 4.8, 0.4, 4.5, 0, baseY + 22.4, 0, white);
    addBox(g, 3.4, 1.6, 3.2, 0, baseY + 22.8, 0, stdMat('#2c3944', 0.55, 0.3));
    addBox(g, 2.2, 1.2, 2.2, 0, baseY + 24.4, 0, dark);
    return { g: g, top: baseY + 26.2, lx: 0, lz: 0, w: 4.5 };
  }

  function bEsPicasso(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.4);
    const glass = towerMat('#3d4a54', 22, 8, { lit: 0.04 });
    const white = stdMat('#dfe4e8', 0.42, 0.3);
    const baseY = 1.2;
    addBox(g, 4.5, 20.0, 4.5, 0, baseY, 0, glass);
    corners(g, 4.5, 4.5, 0, 0, baseY, 20.0, '#e6eaee', 0.24);
    for (let k = 0; k < 4; k++) bands(g, 4.5, 4.5, 0, 0, [baseY + 4 + k * 4.6], 0.3, null, white);
    addBox(g, 4.8, 0.36, 4.8, 0, baseY + 20.0, 0, white);
    addBox(g, 3.6, 2.0, 3.6, 0, baseY + 20.36, 0, glass);
    addBox(g, 2.6, 1.6, 2.6, 0, baseY + 22.36, 0, glass);
    addBox(g, 2.9, 0.3, 2.9, 0, baseY + 23.96, 0, white);
    return { g: g, top: baseY + 24.8, lx: 0, lz: 0, w: 4.5 };
  }

  function bEsGlories(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.4);
    const glass = glassMat('#3b6f9a', 0.5, 0.14, 0.08);
    const red = stdMat('#cf4a3a', 0.45, 0.2);
    const gold = stdMat('#dba33c', 0.45, 0.25);
    const baseY = 1.2, r = 2.3, H = 15.5;
    addCyl(g, r, r, H, 0, baseY, 0, glass, 24);
    // цветные пояса-акценты
    for (let k = 0; k < 6; k++) {
      const m = k % 2 ? red : gold;
      addCyl(g, r + 0.03, r + 0.03, 0.22, 0, baseY + 2.2 + k * 2.3, 0, m, 24);
    }
    // «пуля»-купол
    tSphere(g, r, 0, baseY + H, 0, red, 1, 0.72, 1);
    tSphere(g, r * 0.86, 0, baseY + H + 0.9, 0, glassMat('#3b6f9a', 0.5, 0.14, 0.08), 1, 0.6, 1);
    addCyl(g, 0.16, 0.5, 1.8, 0, baseY + H + 1.9, 0, stdMat('#d9dfe4', 0.4, 0.4), 12);
    addCyl(g, 0.06, 0.15, 2.4, 0, baseY + H + 3.7, 0, stdMat('#d9dfe4', 0.4, 0.4), 8);
    return { g: g, top: baseY + H + 6.4, lx: 0, lz: 0, w: 4.8 };
  }

  function bEsSagrada(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 21);
    addBox(g, 8.4, 1.4, 6.2, 0, 0, 0, stdMat('#c9b998', 0.75, 0.05));
    const sand = stdMat('#d9c39a', 0.72, 0.06);
    const sand2 = stdMat('#c9ae80', 0.72, 0.06);
    const baseY = 1.4;
    addBox(g, 6.0, 6.6, 4.4, 0, baseY, 0, sand);
    addBox(g, 4.4, 2.0, 3.6, 0, baseY + 6.6, 0, sand);
    // портал с арками
    addBox(g, 3.8, 0.4, 1.6, 0, baseY + 3.6, 2.7, sand2);
    addBox(g, 0.5, 4.4, 1.2, -1.5, baseY, 2.72, sand2);
    addBox(g, 0.5, 4.4, 1.2, 1.5, baseY, 2.72, sand2);
    tSphere(g, 0.7, 0, baseY + 4.4, 2.75, sand2, 1, 1.1, 0.5);
    // шпили: четыре по углам и центральный
    const towers = [
      [-1.7, -1.2, 15.5, 0.95], [1.7, -1.2, 15.5, 0.95], [-1.7, 1.2, 13.5, 0.9], [1.7, 1.2, 13.5, 0.9], [0, 0, 22.0, 1.2]
    ];
    towers.forEach(function (t) {
      const bx = t[0], bz = t[1], hh = t[2], rr = t[3];
      const y0 = baseY + (bz === 0 ? 8.6 : 6.6);
      addCyl(g, 0.16, rr, hh, bx, y0, bz, sand, 12);
      // «ёлочка»-выступы на шпиле
      for (let k = 1; k <= 3; k++) addCyl(g, 0.1, rr * (1 - k * 0.2), 0.4, bx, y0 + hh * (k / 4), bz, sand2, 12);
      // крест / навершие
      addBox(g, 0.16, 1.0, 0.16, bx, y0 + hh + 0.2, bz, stdMat('#c9a23c', 0.4, 0.5));
      addBox(g, 0.6, 0.16, 0.16, bx, y0 + hh + 0.7, bz, stdMat('#c9a23c', 0.4, 0.5));
    });
    // маленькие башенки фасада
    [[-2.4, 2.2], [2.4, 2.2]].forEach(function (p) { addCyl(g, 0.12, 0.5, 7.0, p[0], baseY, p[1], sand, 10); addBox(g, 0.35, 0.3, 0.35, p[0], baseY + 7.2, p[1], sand2); });
    return { g: g, top: baseY + 32.4, lx: 0, lz: 0, w: 5.4 };
  }

  function bEsSevilla(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 19); tPlinth(g, 7.4);
    const glass = towerMat('#5a6f78', 26, 9, { lit: 0.05 });
    const white = stdMat('#e6eaee', 0.42, 0.3);
    const baseY = 1.2, H = 20.5;
    addCyl(g, 2.55, 2.75, H, 0, baseY, 0, glass, 18);
    for (let k = 0; k < 5; k++) addCyl(g, 2.62, 2.64, 0.24, 0, baseY + 3 + k * 3.8, 0, white, 18);
    addCyl(g, 2.6, 2.6, 0.4, 0, baseY + H, 0, white, 18);
    // скошенная корона
    wedgeRoof(g, 3.8, 3.8, 2.2, 0, baseY + H + 0.4, 0, glassMat('#5a6f78', 0.5, 0.16, 0.06), 1);
    addCyl(g, 0.1, 0.4, 2.2, 0.4, baseY + H + 0.9, 0, white, 8);
    spire(g, 0.4, 0, baseY + H + 3.0, 1.2, 0.06);
    return { g: g, top: baseY + H + 5.0, lx: 0, lz: 0, w: 5.2 };
  }

  function bEsGeneric(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 18); tPlinth(g, 7.4);
    const hh = 15 + (Math.abs((x * 7 + z * 5) | 0) % 7);
    const hex = Math.abs((x + z) | 0) % 2 ? '#c9b99a' : '#d6c7a8';
    addBox(g, 4.2, hh, 4.2, 0, 1.2, 0, towerMat(hex, 20, 8, { lit: 0.04 }));
    for (let k = 0; k < 4; k++) addBox(g, 4.5, 0.16, 4.5, 0, 1.2 + 3 + k * 3.4, 0, stdMat('#f0ece2', 0.55, 0.1));
    addBox(g, 4.7, 0.36, 4.7, 0, 1.2 + hh, 0, stdMat('#b55a3c', 0.6, 0.12));
    addBox(g, 2.8, 0.9, 2.8, 0, 1.2 + hh + 0.36, 0, stdMat('#d6c7a8', 0.6, 0.1));
    return { g: g, top: 1.2 + hh + 1.4, lx: 0, lz: 0, w: 4.2 };
  }

  function bEsLow(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 22);
    addBox(g, 10.0, 1.1, 6.8, 0, 0, 0, stdMat(PAL.light, 0.8, 0.05));
    const white = towerMat('#e2d8c4', 6, 9, { lit: 0.04, style: 1 });
    addBox(g, 8.2, 5.4, 5.2, 0, 1.1, 0, white);
    // терракотовая крыша
    addBox(g, 8.7, 0.3, 5.7, 0, 6.5, 0, stdMat('#b55a3c', 0.65, 0.1));
    addBox(g, 8.0, 0.7, 5.0, 0, 6.5, 0, stdMat('#a8502f', 0.65, 0.12));
    addBox(g, 6.6, 0.55, 4.0, 0, 7.2, 0, stdMat('#9a482a', 0.65, 0.12));
    // балконы
    [1.9, 3.6, 5.2].forEach(function (yy) { addBox(g, 8.5, 0.12, 1.4, 0, 1.9 + (yy - 1.9) + 0.0, 2.55, stdMat('#5d5145', 0.5, 0.4)); });
    for (let k = 0; k < 4; k++) addBox(g, 0.5, 1.0, 0.5, -3 + k * 2, 7.4, 1.0, stdMat('#8f7a62', 0.7, 0.05));
    return { g: g, top: 8.6, lx: 0, lz: 0, w: 8.2 };
  }

  // ------------------------------------------------------------------ раскладка тематических городов по слотам
  const THEME_SLOTS = (function () {
    const P = SLOTS.map(function (s) { return [s.x, s.z]; });
    function mk(list) {
      return list.map(function (fn, i) { return { fn: fn, x: P[i][0], z: P[i][1] }; });
    }
    return {
      home: SLOTS,
      russia: SLOTS,
      china: mk([
        bCnShanghai, bCnSwfc, bCnJinMao, bCnPearl, bCnZun, bCnCctv,
        bCnTaipei, bCnCanton, bCnLow, bCnGeneric, bCnGeneric, bCnGeneric,
        bCnGeneric, bCnGeneric, bCnLow, bCnGeneric
      ]),
      usa: mk([
        bUsEmpire, bUsChrysler, bUsWtc, bUs432, bUsWillis, bUsTransamerica,
        bUsBank, bUsGeneric, bUsLow, bUsGeneric, bUsGeneric, bUsGeneric,
        bUsGeneric, bUsGeneric, bUsLow, bUsGeneric
      ]),
      france: mk([
        bFrTourFirst, bFrEiffel, bFrMontparnasse, bFrGrandeArche, bFrHekla, bFrMajunga,
        bFrHaussmann, bFrGeneric, bFrArc, bFrGeneric, bFrGeneric, bFrGeneric,
        bFrGeneric, bFrGeneric, bFrHaussmann, bFrGeneric
      ]),
      spain: mk([
        bEsCristal, bEsKio, bEsCepsa, bEsPwc, bEsPicasso, bEsGlories,
        bEsSevilla, bEsSagrada, bEsLow, bEsGeneric, bEsGeneric, bEsGeneric,
        bEsGeneric, bEsGeneric, bEsLow, bEsGeneric
      ])
    };
  })();


  // ===== тематические города: офисные башни, достопримечательности, доп. офисы, палитры
  function tSlot(fn, x, z, name) { return { fn: fn, x: x, z: z, name: name || '' }; }
  function namedHomeSlots(names) {
    return SLOTS.slice(0, OFFICE_SLOTS).map(function (s, i) { return { fn: s.fn, x: s.x, z: s.z, name: names[i] || '' }; });
  }
  const THEME_OFFICE_SLOTS = {
    home: SLOTS.slice(0, 12).map(function (s) { return { fn: s.fn, x: s.x, z: s.z, name: '' }; }),
    russia: namedHomeSlots(['Эволюция', 'Парус', 'Башня на Набережной', 'Меркурий', 'Федерация', 'Евразия', 'Империя', 'ОКО', 'Северная башня', 'Башня 2000', 'Город столиц', 'Башня «Санкт-Петербург»']),
    china: [
      tSlot(bCnShanghai, -52, -19, 'Шанхайская башня'), tSlot(bCnSwfc, -36, -19, 'Шанхайский ВФЦ'),
      tSlot(bCnJinMao, -20, -19, 'Цзинь Мао'), tSlot(bCnZun, -4, -19, 'China Zun'),
      tSlot(bCnCctv, 14, -19, 'CCTV «петля»'), tSlot(bCnTaipei, 32, -19, 'Тайбэй 101'),
      tSlot(bCnGeneric, -46, -5, 'Китайская башня'), tSlot(bCnGeneric, -32, -5, 'Китайская башня'),
      tSlot(bCnGeneric, -18, -5, 'Китайская башня'), tSlot(bCnGeneric, -4, -5, 'Китайская башня'),
      tSlot(bCnGeneric, 12, -5, 'Китайская башня'), tSlot(bCnGeneric, 28, -5, 'Китайская башня')
    ],
    usa: [
      tSlot(bUsEmpire, -52, -19, 'Эмпайр-стейт'), tSlot(bUsChrysler, -37, -19, 'Крайслер-билдинг'),
      tSlot(bUsWtc, -22, -19, 'One WTC'), tSlot(bUs432, -7, -19, '432 Park Avenue'),
      tSlot(bUsWillis, 10, -19, 'Уиллис-тауэр'), tSlot(bUsTransamerica, 27, -19, 'Трансамерика'),
      tSlot(bUsBank, 42, -19, 'US Bank Tower'),
      tSlot(bUsGeneric, -46, -5, 'Небоскрёб'), tSlot(bUsGeneric, -30, -5, 'Небоскрёб'),
      tSlot(bUsGeneric, -14, -5, 'Небоскрёб'), tSlot(bUsGeneric, 2, -5, 'Небоскрёб'),
      tSlot(bUsGeneric, 18, -5, 'Небоскрёб')
    ],
    france: [
      tSlot(bFrTourFirst, -54, -19, 'Tour First'), tSlot(bFrMontparnasse, -40, -19, 'Tour Montparnasse'),
      tSlot(bFrHekla, -26, -19, 'Tour Hekla'), tSlot(bFrMajunga, -12, -19, 'Tour Majunga'),
      tSlot(bFrGeneric, -52, -5, 'Башня Дефанс'), tSlot(bFrGeneric, -38, -5, 'Башня Дефанс'),
      tSlot(bFrGeneric, -24, -5, 'Башня Дефанс'), tSlot(bFrHaussmann, -9, -5, 'Османский дом'),
      tSlot(bFrGeneric, 6, -5, 'Башня Дефанс'), tSlot(bFrHaussmann, 20, -5, 'Османский дом'),
      tSlot(bFrGeneric, 34, -5, 'Башня Дефанс'), tSlot(bFrGeneric, 46, -5, 'Башня Дефанс')
    ],
    spain: [
      tSlot(bEsCristal, -46, -19, 'Torre de Cristal'), tSlot(bEsCepsa, -32, -19, 'Torre Cepsa'),
      tSlot(bEsPwc, -18, -19, 'Torre PwC'), tSlot(bEsPicasso, -4, -19, 'Torre Picasso'),
      tSlot(bEsKio, 18, -19, 'Puerta de Europa'), tSlot(bEsGeneric, 42, -19, 'Башня Испании'),
      tSlot(bEsGlories, -48, -5, 'Torre Glòries'), tSlot(bEsSevilla, -34, -5, 'Torre Sevilla'),
      tSlot(bEsGeneric, -20, -5, 'Башня Испании'), tSlot(bEsGeneric, -6, -5, 'Башня Испании'),
      tSlot(bEsGeneric, 8, -5, 'Башня Испании'), tSlot(bEsGeneric, 22, -5, 'Башня Испании')
    ]
  };

  // v56: в каждой стране (теме) — ровно 10 офисных башен
  Object.keys(THEME_OFFICE_SLOTS).forEach(function (k) { THEME_OFFICE_SLOTS[k] = THEME_OFFICE_SLOTS[k].slice(0, OFFICE_SLOTS); });

  const THEME_LANDMARKS = {
    home: [], russia: [],
    china: [
      { fn: bCnPearl, x: -45, z: 38.8, name: 'Жемчужина Востока' },
      { fn: bCnLow, x: 4, z: 38.6, name: 'Павильон-пагода' },
      { fn: bCnCanton, x: 22, z: 46.4, name: 'Кантонская башня' }
    ],
    usa: [
      { fn: bUsLiberty, x: -45, z: 38.8, name: 'Статуя Свободы' },
      { fn: bUsLow, x: 24, z: 46.6, name: 'Флэтайрон' }
    ],
    france: [
      { fn: bFrEiffel, x: 4, z: 39.2, name: 'Эйфелева башня' },
      { fn: bFrArc, x: -45, z: 39.0, name: 'Триумфальная арка' },
      { fn: bFrGrandeArche, x: 24, z: 46.6, name: 'Арка Дефанс' }
    ],
    spain: [
      { fn: bEsSagrada, x: 4, z: 39.4, name: 'Саграда Фамилия' },
      { fn: bEsLow, x: -45, z: 38.8, name: 'Терракотовый дом' },
      { fn: bEsLow, x: 24, z: 46.5, name: 'Испанский дом' }
    ]
  };

  const THEME_EXTRA = { china: bCnGeneric, usa: bUsGeneric, france: bFrGeneric, spain: bEsGeneric, russia: bGeneric, home: bGeneric };
  const THEME_EXTRA_NAMES = {
    china: ['Китайская башня', 'Китайская башня', 'Китайская башня', 'Китайская башня'],
    usa: ['Небоскрёб', 'Небоскрёб', 'Небоскрёб', 'Небоскрёб'],
    france: ['Башня Дефанс', 'Башня Дефанс', 'Башня Дефанс', 'Башня Дефанс'],
    spain: ['Башня Испании', 'Башня Испании', 'Башня Испании', 'Башня Испании'],
    russia: ['Башня', 'Башня', 'Подиум', 'Ступенчатая башня'], home: []
  };
  const EXTRA_POS_THEME = [{ x: -62, z: -14 }, { x: -62, z: 2 }, { x: 50, z: -14 }, { x: 50, z: 2 }];

  // палитры и «настроение» городов (газоны, дороги, вода, деревья, фоновые корпуса)
  const THEME_SCENE = {
    home: {}, russia: {},
    china: {
      lawn: '#5f7f46', lawn2: '#789552', road: '#5a6068', curb: '#efeae0', plaza: '#b3b6b4',
      water1: '#3d76a0', water2: '#336a92', tree: ['#3f8a50', '#4a9a58', '#e08aa8'],
      block1: '#b8bfc6', block2: '#8ea4ae', blocks: ['#aeb9c3', '#9fb0bd', '#c0c7cf', '#a8b6c2']
    },
    usa: {
      lawn: '#6d8150', lawn2: '#84975c', road: '#555a61', curb: '#eef0f2', plaza: '#b7bac0',
      water1: '#3a6c99', water2: '#2f5f8a', tree: ['#3f8a50', '#4a9a58', '#57a866'],
      block1: '#b3b9c0', block2: '#8f9aa4', blocks: ['#b7bcc3', '#9aa4ae', '#a9b3bd', '#8f9aa5']
    },
    france: {
      lawn: '#6f8348', lawn2: '#879a5a', road: '#61666c', curb: '#f0ece3', plaza: '#c3c1bb',
      water1: '#3f6f98', water2: '#35648d', tree: ['#56824a', '#658f52', '#73a05e'],
      block1: '#d6cbb6', block2: '#c9bda7', blocks: ['#d9cdb8', '#cfc3ad', '#c5b8a2', '#ddd2be']
    },
    spain: {
      lawn: '#8a8a52', lawn2: '#a09a5e', road: '#6b6358', curb: '#f2e7d3', plaza: '#d2c3a4',
      water1: '#3a759c', water2: '#2f638a', tree: ['#6f8f4a', '#86a050', '#d98a2b'],
      block1: '#e0d2b4', block2: '#d0bb9a', blocks: ['#e3d5b8', '#d8c4a4', '#cbb08d', '#dccdaf']
    }
  };

  // Статуя Свободы (США) — достопримечательность, не офис
  function bUsLiberty(x, z) {
    const g = mkGroup(x, z); blobShadow(g, 0, 0, 9);
    const stone = stdMat('#cfc8b8', 0.7, 0.05);
    const green = stdMat('#5f9e86', 0.55, 0.2);
    addBox(g, 3.4, 0.8, 3.4, 0, 0.3, 0, stone);
    addBox(g, 2.4, 1.7, 2.4, 0, 1.1, 0, stone);
    addBox(g, 2.8, 0.3, 2.8, 0, 2.8, 0, stdMat('#bdb5a4', 0.6, 0.1));
    // фигура в одеянии
    addCyl(g, 0.42, 0.78, 2.9, 0, 3.1, 0, green, 12);
    addCyl(g, 0.3, 0.42, 0.7, 0, 6.0, 0, green, 10);
    tSphere(g, 0.36, 0, 7.0, 0, green);
    // корона с лучами
    for (let k = 0; k < 5; k++) {
      const a = (k - 2) * 0.55;
      tRot(g, new THREE.BoxGeometry(0.09, 0.55, 0.09), green, Math.sin(a) * 0.34, 7.42, Math.cos(a) * 0.1, 0.2, 0, -a);
    }
    // поднятая рука с факелом
    tRot(g, new THREE.BoxGeometry(0.2, 1.5, 0.2), green, 0.62, 7.0, 0.05, 0, 0, -0.42);
    addBox(g, 0.16, 0.5, 0.16, 0.98, 7.55, 0.05, stdMat('#c9a23c', 0.4, 0.5));
    tSphere(g, 0.2, 0.98, 8.18, 0.05, glassMat('#ffb347', 0.3, 0.15, 0.5));
    // скрижаль в другой руке
    tRot(g, new THREE.BoxGeometry(0.14, 0.8, 0.5), green, -0.55, 5.6, 0.25, 0, 0, 0.35);
    return { g: g, top: 8.8, lx: 0, lz: 0, w: 2.8 };
  }

  function addOffice(res, it, x, z, bName) {
    let towerRingMat = null;
    const g = res.g;
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3.8, 20, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x9fd4ff, transparent: true, opacity: 0.06,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      }));
    beam.position.set(res.lx, res.top * 0.55 + 8, res.lz);
    beam.visible = night;
    g.add(beam);

    const dots = [];
    const cnt = Math.max(2, Math.min(it.size || 3, 8));
    if (!pedBodyGeo) {
      pedBodyGeo = new THREE.BoxGeometry(0.42, 1.05, 0.26);
      pedHeadGeo = new THREE.SphereGeometry(0.16, 8, 8);
      pedHeadMat = new THREE.MeshBasicMaterial({ color: 0xe8c9a8 });
    }
    const shirtCols = ['#e8eaee', '#3d6ea8', '#c25b4a', '#4d7a54', '#d8b25a', '#6c5b9e', '#2f3a46', '#b7758f'];
    for (let p = 0; p < cnt; p++) {
      const person = new THREE.Group();
      const shirt = new THREE.MeshBasicMaterial({ color: new THREE.Color(shirtCols[(p + Math.floor(Math.random() * 8)) % shirtCols.length]) });
      const body = new THREE.Mesh(pedBodyGeo, shirt);
      body.position.y = 0.62;
      person.add(body);
      const head = new THREE.Mesh(pedHeadGeo, pedHeadMat);
      head.position.y = 1.36;
      person.add(head);
      try {
        if (!umbGeo) {
          umbGeo = new THREE.ConeGeometry(0.62, 0.24, 8);
          umbMat = new THREE.MeshBasicMaterial({ color: 0x2f3a46 });
        }
        const umb = new THREE.Mesh(umbGeo, umbMat);
        umb.position.y = 1.78;
        umb.visible = false;
        person.add(umb);
        umbrellas.push(umb);
      } catch (e) { /* без зонта */ }
      person.userData.phase = Math.random() * Math.PI * 2;
      person.userData.radius = 4.4 + Math.random() * 2.4;
      person.userData.speed = 0.25 + Math.random() * 0.35;
      person.userData.ox = res.lx;
      person.userData.oz = res.lz;
      g.add(person);
      dots.push(person);
    }

    // вывеска у входа, пульс активности и огонёк лифта
    try {
      const gm = basicMat('#cfe4ff'); glowMats.push(gm);
      addBox(g, res.w * 0.72, 0.26, 0.12, res.lx, 4.2, res.lz + res.w * 0.54, gm);
      const ringMat = new THREE.MeshBasicMaterial({ map: getRingTex(), color: 0x8fd8ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      towerRingMat = ringMat;
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(res.lx, 0.42, res.lz);
      g.add(ring);
      pulseRings.push({ mesh: ring, mat: ringMat, phase: Math.random() * 3, period: 3.4 + Math.random() * 1.6 });
      const el = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: 0xffe2ac, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
      el.scale.set(0.9, 1.9, 1);
      el.position.set(res.lx + res.w * 0.28, 6, res.lz + res.w * 0.5 + 0.06);
      g.add(el);
      elevators.push({ sprite: el, x: res.lx + res.w * 0.28, z: res.lz + res.w * 0.5 + 0.06, y0: 5.0, y1: Math.max(8, res.top - 3.5), speed: 0.9 + Math.random() * 0.7, phase: Math.random() * 6 });
    } catch (e) { /* декор */ }

    const hw = Math.max(res.w * 2.3 + 2.5, 9);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(hw, res.top + 2, hw),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.set(res.lx, (res.top + 2) / 2, res.lz);
    hit.userData.pickId = it.id;
    g.add(hit);
    hitMeshes.push(hit);

    let labTitle = bName ? bName : ((it.icon || '') + ' ' + (it.name || 'Офис'));
    let labSub = bName ? String(it.name || 'офис') : ((it.size || 0) + ' агентов');
    if (window.AI_I18N && AI_I18N.getLang && AI_I18N.getLang() === 'en') {
      labTitle = AI_I18N.t(labTitle);
      labSub = bName ? AI_I18N.t(labSub) : ((it.size || 0) + ' agents');
    }
    const lab = labelSprite(labTitle, labSub, '#9fd4ff');
    lab.scale.set(9.2, 2.88, 1);
    lab.position.set(res.lx, res.top + 2.3, res.lz);
    g.add(lab);

    // логотип-вывеска с названием офиса на фасаде
    try {
      const scv = document.createElement('canvas'); scv.width = 256; scv.height = 64;
      const sg = scv.getContext('2d');
      sg.fillStyle = 'rgba(10,18,28,0.84)'; sg.fillRect(0, 0, 256, 64);
      sg.fillStyle = '#4cc9b0'; sg.fillRect(0, 57, 256, 7);
      sg.fillStyle = '#eef6ff'; sg.font = 'bold 25px Segoe UI, Arial'; sg.textAlign = 'center'; sg.textBaseline = 'middle';
      let nm = String(bName || it.name || 'Офис');
      if (nm.length > 16) nm = nm.slice(0, 15) + '…';
      sg.fillText(nm, 128, 29);
      const stex = new THREE.CanvasTexture(scv);
      if (stex.encoding !== undefined) stex.encoding = THREE.sRGBEncoding;
      const spn = new THREE.Mesh(new THREE.PlaneGeometry(res.w * 1.14, res.w * 0.285), new THREE.MeshBasicMaterial({ map: stex, transparent: true }));
      spn.position.set(res.lx, Math.max(6, res.top - 4.4), res.lz + res.w * 0.5 + 0.08);
      g.add(spn);
    } catch (e) { /* без логотипа */ }

    // снежная шапка на крыше (сезон «Зима»)
    try {
      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(res.w + 0.3, 0.24, res.w + 0.3), new THREE.MeshStandardMaterial({ color: 0xf2f6fa, roughness: 0.9, metalness: 0 }));
      snowCap.position.set(res.lx, res.top + 0.12, res.lz);
      snowCap.visible = false;
      g.add(snowCap);
      winterCaps.push(snowCap);
    } catch (e) { /* ignore */ }

    g.userData = { dots: dots, beam: beam };
    towers[it.id] = { x: x, z: z, top: res.top, w: res.w, g: g, ringMat: towerRingMat };
  }

  // рёбра и пояса у прямоугольных башен (добавляют геометрию силуэту)
  function decorateTower(g, res, idx) {
    try {
      const w = res.w, top = res.top;
      const ribMat = stdMat(PAL.steel, 0.35, 0.65);
      const bandMat = stdMat(PAL.crown, 0.5, 0.25);
      const h = Math.max(4, top - 4.0);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
        addBox(g, 0.17, h, 0.17, res.lx + s[0] * (w / 2 + 0.04), 2.0, res.lz + s[1] * (w / 2 + 0.04), ribMat);
      });
      [0.30, 0.56, 0.80].forEach(function (k, n) {
        addBox(g, w + 0.3 + n * 0.12, 0.28, w + 0.3 + n * 0.12, res.lx, top * k, res.lz, bandMat);
      });
      // карниз и «уступ» под короной
      addBox(g, w + 0.62, 0.36, w + 0.62, res.lx, top * 0.93, res.lz, bandMat);
      addBox(g, w + 0.95, 0.22, w + 0.95, res.lx, top * 0.93 + 0.36, res.lz, ribMat);
      addBox(g, w * 0.35, 0.9, 0.12, res.lx, Math.max(6, top - 5.6), res.lz + w / 2 + 0.16, stdMat(PAL.steel, 0.4, 0.5));
    } catch (e) { /* декор */ }
  }

  // --------------------------------------------------------------- атмосфера: текстуры и помощники
  let glowTex = null, softTex = null;
  function getGlowTex() {
    if (glowTex) return glowTex;
    glowTex = makeCanvasTex(64, 64, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      const rg = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
      rg.addColorStop(0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.32, 'rgba(255,255,255,0.55)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    });
    if (glowTex.encoding !== undefined) glowTex.encoding = THREE.sRGBEncoding;
    return glowTex;
  }
  function getSoftTex() {
    if (softTex) return softTex;
    softTex = makeCanvasTex(128, 128, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        const x = w * (0.32 + Math.random() * 0.36), y = h * (0.34 + Math.random() * 0.32);
        const rr = 28 + Math.random() * 30;
        const rg = g.createRadialGradient(x, y, 2, x, y, rr);
        rg.addColorStop(0, 'rgba(255,255,255,0.34)');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
      }
    });
    if (softTex.encoding !== undefined) softTex.encoding = THREE.sRGBEncoding;
    return softTex;
  }

  let ringTex = null;
  function getRingTex() {
    if (ringTex) return ringTex;
    ringTex = makeCanvasTex(128, 128, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(150,220,255,0.95)'; g.lineWidth = 7;
      g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(150,220,255,0.3)'; g.lineWidth = 2;
      g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 18, 0, Math.PI * 2); g.stroke();
    });
    if (ringTex.encoding !== undefined) ringTex.encoding = THREE.sRGBEncoding;
    return ringTex;
  }

  let grimeTex = null;
  function getGrimeTex() {
    if (grimeTex) return grimeTex;
    grimeTex = makeCanvasTex(128, 256, function (g, w, h) {
      g.fillStyle = '#2e2e2e'; g.fillRect(0, 0, w, h);
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(40,40,40,0.9)');
      grd.addColorStop(0.62, 'rgba(70,70,70,0.75)');
      grd.addColorStop(0.9, 'rgba(128,128,128,0.9)');
      grd.addColorStop(1, 'rgba(150,150,150,0.95)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) {
        const x = Math.random() * w, y = Math.random() * h, len = 12 + Math.random() * 60;
        g.strokeStyle = 'rgba(170,170,170,' + (0.06 + Math.random() * 0.12).toFixed(2) + ')';
        g.lineWidth = 1 + Math.random() * 2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 8, y + len); g.stroke();
      }
      for (let i = 0; i < 30; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 4 + Math.random() * 14;
        const rg = g.createRadialGradient(x, y, 1, x, y, r);
        rg.addColorStop(0, 'rgba(120,120,120,0.22)'); rg.addColorStop(1, 'rgba(120,120,120,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    });
    if (grimeTex.encoding !== undefined) grimeTex.encoding = THREE.LinearEncoding;
    return grimeTex;
  }

  let waterNrmTex = null;
  function getWaterNormal() {
    if (waterNrmTex) return waterNrmTex;
    waterNrmTex = makeCanvasTex(128, 128, function (g, w, h) {
      g.fillStyle = '#8080ff'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        const rx = 6 + Math.random() * 16, ry = 1.5 + Math.random() * 3.5;
        g.fillStyle = 'rgba(160,160,255,' + (0.10 + Math.random() * 0.18).toFixed(2) + ')';
        g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(96,96,255,' + (0.08 + Math.random() * 0.14).toFixed(2) + ')';
        g.beginPath(); g.ellipse(x, y + ry + 2, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2); g.fill();
      }
    }, [9, 9]);
    if (waterNrmTex.encoding !== undefined) waterNrmTex.encoding = THREE.LinearEncoding;
    return waterNrmTex;
  }

  let birdTex = null;
  function getBirdTex() {
    if (birdTex) return birdTex;
    birdTex = makeCanvasTex(64, 32, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(38,46,56,0.95)'; g.lineWidth = 3.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(4, 18); g.quadraticCurveTo(18, 6, 32, 16); g.quadraticCurveTo(46, 6, 60, 18); g.stroke();
    });
    if (birdTex.encoding !== undefined) birdTex.encoding = THREE.sRGBEncoding;
    return birdTex;
  }

  function roundedLoop(x1, x2, z1, z2, r) {
    const pts = [];
    const step = 2.2;
    function line(ax, az, bx, bz) {
      const d = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(d / step));
      for (let i = 0; i < n; i++) pts.push({ x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n });
    }
    function arc(cx, cz, a0, a1) {
      const n = Math.max(3, Math.round(Math.abs(a1 - a0) * r / step));
      for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r }); }
    }
    line(x1 + r, z1, x2 - r, z1);
    arc(x2 - r, z1 + r, -Math.PI / 2, 0);
    line(x2, z1 + r, x2, z2 - r);
    arc(x2 - r, z2 - r, 0, Math.PI / 2);
    line(x2 - r, z2, x1 + r, z2);
    arc(x1 + r, z2 - r, Math.PI / 2, Math.PI);
    line(x1, z2 - r, x1, z1 + r);
    arc(x1 + r, z1 + r, Math.PI, Math.PI * 1.5);
    pts.push({ x: pts[0].x, z: pts[0].z });
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    return { pts: pts, cum: cum, total: cum[cum.length - 1] };
  }

  function sampleLoop(loop, s) {
    const total = loop.total;
    const d = ((s % total) + total) % total;
    let lo = 0, hi = loop.pts.length - 1;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (loop.cum[mid] <= d) lo = mid; else hi = mid; }
    const a = loop.pts[lo], b = loop.pts[hi];
    const seg = Math.max(0.0001, loop.cum[hi] - loop.cum[lo]);
    const k = Math.min(1, Math.max(0, (d - loop.cum[lo]) / seg));
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, tx: (b.x - a.x) / seg, tz: (b.z - a.z) / seg };
  }

  function makeCarLights() {
    const glow = getGlowTex();
    const headMat = new THREE.SpriteMaterial({ map: glow, color: 0xfff0cf, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const tailMat = new THREE.SpriteMaterial({ map: glow, color: 0xff4a2c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const root = new THREE.Group();
    const cars = [];
    const carCols = ['#e9edf1', '#2f3a46', '#b23a2e', '#3d6ea8', '#d8b25a', '#4d7a54', '#8a93a0', '#c7ced6'];
    const colMats = carCols.map(function (h) { return new THREE.MeshStandardMaterial({ color: C(h), roughness: 0.45, metalness: 0.35, envMapIntensity: 0.4 }); });
    const darkMat = new THREE.MeshStandardMaterial({ color: C('#202832'), roughness: 0.7, metalness: 0.1 });
    const carGlass = new THREE.MeshStandardMaterial({ color: C('#24313e'), roughness: 0.2, metalness: 0.55, envMapIntensity: 0.8 });
    const bodyGeo = new THREE.BoxGeometry(2.0, 0.42, 0.98);
    const cabGeo = new THREE.BoxGeometry(1.12, 0.36, 0.86);
    const wheelGeo = new THREE.BoxGeometry(0.34, 0.3, 0.18);
    const loops = [
      { loop: roundedLoop(-68, 56, -28, 58, 10), count: 11, speed: [5.5, 8.5] },
      { loop: roundedLoop(-58, 44, 13, 31, 9), count: 5, speed: [3.6, 5.2] }
    ];
    loops.forEach(function (cfg) {
      for (let i = 0; i < cfg.count; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const lane = dir > 0 ? -1.05 : 1.05;
        const car = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, colMats[Math.floor(Math.random() * colMats.length)]);
        body.position.y = 0.5; body.castShadow = true; car.add(body);
        const cab = new THREE.Mesh(cabGeo, carGlass);
        cab.position.set(-0.12, 0.84, 0); car.add(cab);
        [[0.62, 0.46], [0.62, -0.46], [-0.62, 0.46], [-0.62, -0.46]].forEach(function (w) {
          const wh = new THREE.Mesh(wheelGeo, darkMat);
          wh.position.set(w[0], 0.18, w[1]); car.add(wh);
        });
        const head = new THREE.Sprite(headMat); head.scale.set(1.3, 1.3, 1); head.position.set(1.05, 0.52, 0); car.add(head);
        const tail = new THREE.Sprite(tailMat); tail.scale.set(0.8, 0.8, 1); tail.position.set(-1.05, 0.52, 0); car.add(tail);
        root.add(car);
        cars.push({ cart: car, loop: cfg.loop, s: Math.random() * cfg.loop.total, speed: cfg.speed[0] + Math.random() * (cfg.speed[1] - cfg.speed[0]), dir: dir, lane: lane });
      }
    });
    root.position.y = 0.58;
    world.add(root);
    post.carsGroup = root; post.carHeadMat = headMat; post.carTailMat = tailMat; post.cars = cars;
  }

  // --------------------------------------------------------------- сборка города
  function build(items) {
    clearWorld();
    goal.tx = 0; goal.tz = VIEW.tz; tx = 0; tz = VIEW.tz; flying = false;
    data = Array.isArray(items) && items.length ? items : [{ id: 'main', name: 'Основной офис', size: 3 }];
    const n = data.length;
    const TH = THEME_SCENE[theme] || {};
    themeTreeCols = TH.tree || ['#3f8a50', '#4a9a58', '#357a46'];

    // ===== вода с текстурой ряби
    const wtex = makeCanvasTex(512, 512, function (g, w, h) {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, TH.water1 || '#437ca8');
      grd.addColorStop(1, TH.water2 || '#386e99');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 520; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        const lw = 10 + Math.random() * 34;
        g.strokeStyle = 'rgba(205,228,246,' + (0.025 + Math.random() * 0.06) + ')';
        g.lineWidth = 0.8 + Math.random() * 1.1;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + lw / 2, y - 2 + Math.random() * 4, x + lw, y);
        g.stroke();
      }
      for (let i = 0; i < 40; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        g.fillStyle = 'rgba(20,44,70,' + (0.03 + Math.random() * 0.05) + ')';
        g.beginPath(); g.ellipse(x, y, 24 + Math.random() * 46, 3 + Math.random() * 6, 0, 0, Math.PI * 2); g.fill();
      }
    }, [10, 10]);
    const wmat = new THREE.MeshStandardMaterial({ map: wtex, normalMap: getWaterNormal(), normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.12, metalness: 0.35, envMapIntensity: 0.75 });
    post.waterMat = wmat; post.waterNrmTex = wmat.normalMap;
    animated.push({ tex: wtex, sx: 0.00016, sy: 0.00008 });
    const WY = -1.32;                       // уровень воды ниже платформы — виден «берег»
    const XL = -78, XR = 64, ZN = -38, ZS = 66;
    const XC = (XL + XR) / 2, ZC = (ZN + ZS) / 2, LW = XR - XL, LD = ZS - ZN;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), wmat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, WY, 0);
    world.add(water);
    post.waterMesh = water;
    try { makeMirror(WY); } catch (e) { post.mirror = null; }

    // отражение берега у кромки воды: мягкая тёмная полоса, гаснущая вглубь (без «перевёрнутых» башен)
    const shoreTexV = makeCanvasTex(64, 64, function (g, w, h) {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(12,26,42,0)');
      grd.addColorStop(1, 'rgba(12,26,42,0.5)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    const nBand = new THREE.Mesh(new THREE.PlaneGeometry(LW + 0.6, 6.2),
      new THREE.MeshBasicMaterial({ map: shoreTexV, transparent: true, depthWrite: false, opacity: 0.85 }));
    nBand.rotation.x = -Math.PI / 2;
    nBand.position.set(XC, WY + 0.004, ZN - 3.1);
    world.add(nBand);
    const sBand = new THREE.Mesh(new THREE.PlaneGeometry(LW + 0.6, 6.2),
      new THREE.MeshBasicMaterial({ map: shoreTexV, transparent: true, depthWrite: false, opacity: 0.7 }));
    sBand.rotation.x = -Math.PI / 2;
    sBand.rotation.z = Math.PI;
    sBand.position.set(XC, WY + 0.004, ZS + 3.1);
    world.add(sBand);
    const shoreTexU = makeCanvasTex(64, 64, function (g, w, h) {
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(12,26,42,0.5)');
      grd.addColorStop(1, 'rgba(12,26,42,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    const eBand = new THREE.Mesh(new THREE.PlaneGeometry(6.2, LD + 0.6),
      new THREE.MeshBasicMaterial({ map: shoreTexU, transparent: true, depthWrite: false, opacity: 0.85 }));
    eBand.rotation.x = -Math.PI / 2;
    eBand.position.set(XR + 3.1, WY + 0.004, ZC);
    world.add(eBand);
    // светлая полоса от белого парапета у самой кромки воды
    const shoreLightV = makeCanvasTex(64, 64, function (g, w, h) {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(235,244,252,0)');
      grd.addColorStop(1, 'rgba(235,244,252,0.42)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    const nLight = new THREE.Mesh(new THREE.PlaneGeometry(LW + 0.6, 1.8),
      new THREE.MeshBasicMaterial({ map: shoreLightV, transparent: true, depthWrite: false, opacity: 0.7 }));
    nLight.rotation.x = -Math.PI / 2;
    nLight.position.set(XC, WY + 0.006, ZN - 0.9);
    world.add(nLight);
    const shoreLightU = makeCanvasTex(64, 64, function (g, w, h) {
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(235,244,252,0.42)');
      grd.addColorStop(1, 'rgba(235,244,252,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    const eLight = new THREE.Mesh(new THREE.PlaneGeometry(1.8, LD + 0.6),
      new THREE.MeshBasicMaterial({ map: shoreLightU, transparent: true, depthWrite: false, opacity: 0.7 }));
    eLight.rotation.x = -Math.PI / 2;
    eLight.position.set(XR + 0.9, WY + 0.006, ZC);
    world.add(eLight);

    // ===== остров: расширенная платформа, берег виден над водой
    addBox(world, LW + 4.6, 0.55, LD + 4.6, XC, -1.8, ZC, stdMat('#b6bdc4', 0.82, 0.03));   // нижняя ступень-берег
    addBox(world, LW, 3.8, LD, XC, -3.8, ZC, stdMat('#9aa1a9', 0.88, 0.02));                // стенка острова
    addBox(world, LW + 0.5, 0.22, LD + 0.5, XC, -1.36, ZC, stdMat('#727b84', 0.9, 0.02));   // тёмная полоса у воды
    const plazaTex = makeCanvasTex(512, 512, function (g, w, h) {
      g.fillStyle = TH.plaza || '#aab2b9'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(150,158,166,0.35)'; g.lineWidth = 2;
      for (let i = 0; i <= 8; i++) {
        const p = (i / 8) * w;
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke();
      }
      for (let i = 0; i < 300; i++) {
        g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '90,98,106') + ',' + (0.03 + Math.random() * 0.05) + ')';
        g.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 26, 4 + Math.random() * 16);
      }
    }, [9.6, 6.9]);
    const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.2 });
    addBox(world, LW, 0.32, LD, XC, 0.0, ZC, plazaMat);
    addBox(world, LW + 0.6, 0.2, LD + 0.6, XC, 0.14, ZC, stdMat(PAL.curb, 0.7, 0.05));
    // белый парапет по краю острова
    const par = stdMat('#eef1f3', 0.55, 0.15);
    addBox(world, LW + 0.2, 0.6, 0.42, XC, 0.3, ZN + 0.2, par);
    addBox(world, LW + 0.2, 0.6, 0.42, XC, 0.3, ZS - 0.2, par);
    addBox(world, 0.42, 0.6, LD - 0.8, XL + 0.2, 0.3, ZC, par);
    addBox(world, 0.42, 0.6, LD - 0.8, XR - 0.2, 0.3, ZC, par);

    // ===== газоны
    function lawnShape(w, d, cut) {
      const s = new THREE.Shape();
      const hw = w / 2, hd = d / 2, cc = cut || 1.6;
      s.moveTo(-hw + cc, -hd);
      s.lineTo(hw - cc, -hd);
      s.lineTo(hw, -hd + cc);
      s.lineTo(hw, hd - cc);
      s.lineTo(hw - cc, hd);
      s.lineTo(-hw + cc, hd);
      s.lineTo(-hw, hd - cc);
      s.lineTo(-hw, -hd + cc);
      s.closePath();
      return s;
    }
    function lawn(x, z, w, d, ang) {
      const grp = new THREE.Group();
      grp.position.set(x, 0, z);
      if (ang) grp.rotation.y = ang;
      world.add(grp);
      const curbMat = stdMat(PAL.curb, 0.75, 0.05); curbMat.side = THREE.DoubleSide;
      const cur = new THREE.Mesh(new THREE.ExtrudeGeometry(lawnShape(w + 0.8, d + 0.8, 2.0), { depth: 0.14, bevelEnabled: false }), curbMat);
      cur.rotation.x = Math.PI / 2; cur.position.y = 0.46; cur.receiveShadow = true; grp.add(cur);
      const grnMat = stdMat(TH.lawn || PAL.lawn, 0.95, 0); grnMat.side = THREE.DoubleSide;
      const gre = new THREE.Mesh(new THREE.ExtrudeGeometry(lawnShape(w, d, 1.6), { depth: 0.14, bevelEnabled: false }), grnMat);
      gre.rotation.x = Math.PI / 2; gre.position.y = 0.52; gre.receiveShadow = true; grp.add(gre);
      const stripe = stdMat(TH.lawn2 || PAL.lawn2, 0.95, 0);
      const cnt = Math.max(1, Math.floor(d / 3.2));
      for (let k = 0; k < cnt; k++) addBox(grp, w * 0.78, 0.14, 1.2, 0, 0.50, -d / 2 + 1.8 + k * 3.2, stripe);
    }
    lawn(-45, 38.5, 20, 11);
    lawn(-12, 22, 16, 7, -0.24);
    lawn(18, 22, 14, 6.5, -0.14);
    lawn(4, 38, 12, 8);
    lawn(-31, 39, 14, 8);
    // внешний пояс: газоны за кольцевой дорогой и у новых краёв платформы
    if (theme === 'home' || theme === 'russia') {
      lawn(-30, -21, 18, 7);
      lawn(14, -21, 18, 7);
    }
    lawn(-14, 46, 18, 7);
    lawn(22, 46, 16, 7);
    lawn(-48, 49, 12, 7);
    lawn(-46, 61.9, 46, 3.6);
    lawn(24, 61.9, 46, 3.6);
    lawn(-74, 25, 3.6, 6);
    lawn(60.9, 8, 3.6, 8);
    lawn(60.9, 30, 3.8, 26);

    // ===== дороги-кольцо: два прямых участка и плавные повороты по краям
    const mark = basicMat('#e8eaec', 0.85);
    function road(x, z, w, d) {
      addBox(world, w + 1.1, 0.2, d + 1.1, x, 0.32, z, stdMat(TH.curb || PAL.curb, 0.75, 0.05));
      const rm = stdMat(TH.road || PAL.road, 0.92, 0);
      roadMats.push(rm);
      addBox(world, w, 0.22, d, x, 0.36, z, rm);
    }
    function roadArc(cx, cz, r, a0, a1, width) {
      const N = 14;
      const curbM = stdMat(TH.curb || PAL.curb, 0.75, 0.05);
      const roadM = stdMat(TH.road || PAL.road, 0.92, 0);
      roadMats.push(roadM);
      for (let i = 0; i < N; i++) {
        const b0 = a0 + (a1 - a0) * i / N;
        const b1 = a0 + (a1 - a0) * (i + 1) / N;
        const bm = (b0 + b1) / 2;
        const len = Math.abs(b1 - b0) * r + 0.35;
        const px = cx + Math.cos(bm) * r, pz = cz + Math.sin(bm) * r;
        const c1 = addBox(world, width + 1.1, 0.2, len, px, 0.32, pz, curbM); c1.rotation.y = -bm;
        const c2 = addBox(world, width, 0.22, len, px, 0.36, pz, roadM); c2.rotation.y = -bm;
      }
      const steps = Math.max(2, Math.round(Math.abs(a1 - a0) * r / 4.2));
      for (let i = 0; i < steps; i++) {
        const a = a0 + (a1 - a0) * (i + 0.5) / steps;
        const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
        const dsh = addBox(world, 0.16, 0.05, 1.9, px, 0.58, pz, mark); dsh.rotation.y = -a;
      }
    }
    // прямые участки (от x=-49 до x=35), замкнутые дугами r=9
    road(-7, 13, 84, 4.6);
    road(-7, 31, 84, 5.0);
    roadArc(-49, 22, 9, Math.PI / 2, Math.PI * 1.5, 4.6);
    roadArc(35, 22, 9, -Math.PI / 2, Math.PI / 2, 4.6);
    for (let x = -47; x <= 33; x += 4.2) {
      addBox(world, 1.9, 0.05, 0.16, x, 0.58, 13, mark);
      addBox(world, 1.9, 0.05, 0.16, x, 0.58, 31, mark);
    }
    // пешеходные переходы «зебра»
    function zebra(x, z) {
      for (let i = 0; i < 5; i++) addBox(world, 0.5, 0.05, 3.6, x - 1.0 + i * 0.5, 0.60, z, mark);
    }
    [-32, 0, 32].forEach(function (x) { zebra(x, 13); zebra(x, 31); });
    function zebraArc(cx, cz, r, a) {
      const tx = -Math.sin(a), tz = Math.cos(a);
      for (let i = -2; i <= 2; i++) {
        const px = cx + Math.cos(a) * r + tx * i * 0.55;
        const pz = cz + Math.sin(a) * r + tz * i * 0.55;
        const st = addBox(world, 4.0, 0.05, 0.5, px, 0.60, pz, mark);
        st.rotation.y = -a;
      }
    }
    zebraArc(-49, 22, 9, Math.PI - 0.45);
    zebraArc(35, 22, 9, 0.45);
    // внешнее кольцо дорог (обрамляет расширенную платформу)
    road(-6, -28, 104, 4.6);
    road(-6, 58, 104, 4.6);
    road(-68, 15, 4.6, 66);
    road(56, 15, 4.6, 66);
    roadArc(-58, -18, 10, Math.PI, Math.PI * 1.5, 4.6);
    roadArc(46, -18, 10, -Math.PI / 2, 0, 4.6);
    roadArc(46, 48, 10, 0, Math.PI / 2, 4.6);
    roadArc(-58, 48, 10, Math.PI / 2, Math.PI, 4.6);
    for (let x = -56; x <= 44; x += 4.2) {
      addBox(world, 1.9, 0.05, 0.16, x, 0.58, -28, mark);
      addBox(world, 1.9, 0.05, 0.16, x, 0.58, 58, mark);
    }
    for (let z = -16; z <= 46; z += 4.2) {
      addBox(world, 0.16, 0.05, 1.9, -68, 0.58, z, mark);
      addBox(world, 0.16, 0.05, 1.9, 56, 0.58, z, mark);
    }
    function zebraV(x, z) {
      for (let i = 0; i < 5; i++) addBox(world, 3.6, 0.05, 0.5, x, 0.60, z - 1.0 + i * 0.5, mark);
    }
    [-24, 16].forEach(function (x) { zebra(x, -28); zebra(x, 58); });
    [-2, 28].forEach(function (z) { zebraV(-68, z); zebraV(56, z); });
    // фонари вдоль дорог (мягкие контактные тени под ними)
    function lamp(x, z) {
      addCyl(world, 0.07, 0.09, 2.7, x, 0.3, z, stdMat(PAL.steel, 0.4, 0.5), 8);
      addBox(world, 0.6, 0.16, 0.3, x, 2.95, z, stdMat(PAL.crown, 0.4, 0.2));
      softBlob(world, x, z, 1.7, 1.7, 0.28);
      const gm = basicMat('#cfe4ff');
      glowMats.push(gm);
      addBox(world, 0.52, 0.07, 0.24, x, 2.88, z, gm);
    }
    for (let x = -45; x <= 25; x += 10) { lamp(x, 15.7); lamp(x, 28.2); }
    // фонари внешнего кольца
    for (let x = -52; x <= 32; x += 12) { lamp(x, -25.1); lamp(x, 55.1); }
    [-12, 2, 16, 30, 44].forEach(function (z) { lamp(-65.2, z); lamp(53.2, z); });

    // ===== ротонда (только в домашнем городе и Москва-Сити; в других городах на этом месте парк)
    if (theme === 'home' || theme === 'russia') bDome(-47, 31);

    // низкие корпуса (как на рендере): серебристый холл у меди и стеклянный павильон у воды
    function lowBuilding(x, z, w, d, h, hex, rows) {
      const grp = new THREE.Group();
      grp.position.set(x, 0.3, z);
      world.add(grp);
      addBox(grp, w, h, d, 0, 0, 0, stdMat(hex, 0.72, 0.12));
      const n = rows || Math.max(2, Math.floor(h / 1.1));
      const band = stdMat(PAL.crown, 0.55, 0.2);
      for (let r = 0; r <= n; r++) {
        addBox(grp, w + 0.14, 0.22, d + 0.14, 0, (h * r) / n - 0.06, 0, band);
      }
      addBox(grp, w + 0.5, 0.3, d + 0.5, 0, h, 0, band);
      const win = basicMat('#5d6c7a', 0.85);
      for (let r = 0; r < n; r++) {
        const yy = (h * (r + 0.5)) / n;
        [-1, 1].forEach(function (s) {
          const pw = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, h / n * 0.45), win);
          pw.position.set(0, yy, s * (d / 2 + 0.05));
          if (s < 0) pw.rotation.y = Math.PI;
          grp.add(pw);
          const ps = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.86, h / n * 0.45), win);
          ps.rotation.y = s * Math.PI / 2;
          ps.position.set(s * (w / 2 + 0.05), yy, 0);
          grp.add(ps);
        });
      }
      addBox(grp, w * 0.38, 0.7, d * 0.36, -w * 0.14, h + 0.3, 0, stdMat(PAL.steel, 0.6, 0.25));
      addBox(grp, w * 0.22, 0.5, d * 0.22, w * 0.18, h + 0.3, d * 0.12, stdMat('#7a8794', 0.6, 0.25));
      softBlob(world, x, z, w * 1.5, d * 1.9, 0.28);
    }
    lowBuilding(-22.5, 0.5, 6.5, 4.4, 4.8, TH.block1 || '#b7c0c9', 4);
    lowBuilding(0.8, -11.4, 6.5, 3.8, 3.6, TH.block2 || '#8ea4ae', 3);
    // фоновые корпуса по внешнему периметру — придают платформе глубину
    const outerBlocks = [
      [-62, -33.2, 9, 4.5, 4.2, '#b7c0c9'], [-48, -33.2, 10, 4.5, 5.2, '#9fb0bd'],
      [-33, -33.2, 8, 4.5, 4.0, '#c2c8cf'], [-14, -33.2, 12, 4.5, 6.0, '#a8b4be'],
      [6, -33.2, 10, 4.5, 4.6, '#b0b9c2'], [26, -33.2, 12, 4.5, 5.4, '#9aa8b4'],
      [44, -33.2, 10, 4.5, 4.4, '#bcc3ca'], [57, -33.2, 7, 4.5, 3.8, '#a2aeba'],
      [-74.2, -8, 4.4, 9, 4.6, '#b4bdc6'], [-74.2, 14, 4.4, 9, 5.4, '#9daebc'], [-74.2, 36, 4.4, 9, 4.2, '#bfc6cd'],
      [60.9, -10, 4.2, 9, 4.4, '#b2bcc5']
    ];
    outerBlocks.forEach(function (b, bi) {
      const hex = (TH.blocks && TH.blocks[bi % TH.blocks.length]) || b[5];
      lowBuilding(b[0], b[1], b[2], b[3], b[4], hex, Math.max(2, Math.round(b[4] / 1.1)));
    });

    // ===== парк с деревьями по краю платформы
    function makeTree(x, z, s) {
      const sc = s || 1;
      const grp = new THREE.Group();
      grp.position.set(x, 0.3, z);
      world.add(grp);
      addCyl(grp, 0.10 * sc, 0.16 * sc, 1.5 * sc, 0, 0, 0, stdMat('#5b4632', 0.9, 0), 7);
      const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.95 * sc, 9, 7), stdMat(themeTreeCols[0], 0.9, 0));
      c1.position.set(0, 2.0 * sc, 0); c1.scale.set(1, 0.9, 1); c1.castShadow = true; grp.add(c1);
      const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.70 * sc, 9, 7), stdMat(themeTreeCols[1], 0.9, 0));
      c2.position.set(0.45 * sc, 2.55 * sc, 0.2 * sc); c2.castShadow = true; grp.add(c2);
      const c3 = new THREE.Mesh(new THREE.SphereGeometry(0.62 * sc, 8, 6), stdMat(themeTreeCols[2], 0.9, 0));
      c3.position.set(-0.4 * sc, 2.35 * sc, -0.25 * sc); c3.castShadow = true; grp.add(c3);
      try {
        [c1, c2, c3].forEach(function (cm) { treeCanopies.push({ m: cm.material, base: cm.material.color.clone() }); });
      } catch (e) { /* ignore */ }
      softBlob(world, x, z, 2.2 * sc, 2.2 * sc, 0.26);
    }
    let treeSeed = 7;
    function treeRnd() { treeSeed = (treeSeed * 16807) % 2147483647; return (treeSeed - 1) / 2147483646; }
    function parkTree(x, z, s) { makeTree(x, z, s || (0.85 + treeRnd() * 0.3)); }
    // южная аллея (передний план): дорожка, два ряда деревьев, скамейки
    addBox(world, 118, 0.08, 1.2, -5, 0.31, 64.7, stdMat('#c6ccd2', 0.8, 0.03));
    for (let i = 0; i < 9; i++) parkTree(-66 + i * 5.0, 61.2 + (i % 2) * 1.1, 0.85 + treeRnd() * 0.3);
    for (let i = 0; i < 9; i++) parkTree(4 + i * 5.2, 61.2 + (i % 2) * 1.1, 0.85 + treeRnd() * 0.3);
    parkTree(-18.5, 62.0, 0.95); parkTree(-4.5, 62.0, 0.95);
    [-40, 0, 40].forEach(function (x) { bench(x, 64.7); });
    // восточный парк
    for (let i = 0; i < 7; i++) parkTree(60.2 + (i % 2) * 1.2, 18.6 + i * 3.7);
    parkTree(60.9, 6.5); parkTree(60.9, 10.2);
    bench(60.9, 15.3);
    // западный край: деревья в разрывах корпусов
    [-22, -17, 6, 23, 27, 46, 52].forEach(function (z) { parkTree(-74.2, z, 0.9); });
    // северный край: деревья в разрывах фоновых корпусов
    [-55.2, -41.2, -38.8, -25.5, -22.5, -6.5, -1.5, 13.5, 17.5, 35.5, 51.2].forEach(function (x) { parkTree(x, -33.2, 0.95); });
    // деревья на внешних газонах
    if (theme === 'home' || theme === 'russia') [[-34, -21], [-26, -21], [10, -21], [18, -21]].forEach(function (pt) { parkTree(pt[0], pt[1], 0.9); });
    [[-18, 46], [-10, 46], [-50, 49], [-46, 49]].forEach(function (pt) { parkTree(pt[0], pt[1], 0.9); });
    if (theme === 'china' || theme === 'usa' || theme === 'france' || theme === 'spain') {
      // передние парки: деревья вокруг достопримечательностей
      for (let i = 0; i < 5; i++) parkTree(-58 + i * 4.4, 34.3, 0.85 + treeRnd() * 0.2);
      for (let i = 0; i < 4; i++) parkTree(12 + i * 3.6, 50.8, 0.85 + treeRnd() * 0.2);
      parkTree(-58, 44.5, 0.9); parkTree(-34, 44.5, 0.9);
    }

    // ===== квартал: офисные башни темы, достопримечательности (без офисов), доп. офисы
    const isHomeLike = (theme === 'home' || theme === 'russia');
    const themeOffices = THEME_OFFICE_SLOTS[theme] || THEME_OFFICE_SLOTS.home;
    const demoOneTower = n <= 1;
    themeOffices.forEach(function (slot, i) {
      if (demoOneTower && i > 0) return;
      const office = (i < OFFICE_SLOTS && i < n) ? data[i] : null;
      const res = slot.fn(slot.x, slot.z);
      if (office) {
        if (isHomeLike && [2, 5, 6, 7, 8, 9, 10, 11].indexOf(i) >= 0) decorateTower(res.g, res, i);
        addOffice(res, office, slot.x, slot.z, slot.name || '');
      }
    });
    if (isHomeLike && !demoOneTower) {
      // декор-башни домашнего города (слоты 12..15)
      for (let i = OFFICE_SLOTS; i < SLOTS.length; i++) { try { SLOTS[i].fn(SLOTS[i].x, SLOTS[i].z); } catch (e) { /* ignore */ } }
    } else if (!isHomeLike) {
      // достопримечательности: без офиса, без людей и без клика — только подпись
      (THEME_LANDMARKS[theme] || []).forEach(function (lm) {
        try {
          const res = lm.fn(lm.x, lm.z);
          const lab = labelSprite(lm.name, 'достопримечательность', '#ffd27a');
          lab.scale.set(9.2, 2.88, 1);
          lab.position.set(res.lx || 0, (res.top || 10) + 2.3, res.lz || 0);
          res.g.add(lab);
        } catch (e) { /* ignore */ }
      });
    }
    const extraFn = THEME_EXTRA[theme] || bGeneric;
    const extraNames = THEME_EXTRA_NAMES[theme] || [];
    for (let i = OFFICE_SLOTS; i < n; i++) {
      const pos = isHomeLike
        ? (EXTRA_POS[i - OFFICE_SLOTS] || { x: -40 + (i - OFFICE_SLOTS) * 14, z: 40 })
        : EXTRA_POS_THEME[(i - OFFICE_SLOTS) % EXTRA_POS_THEME.length];
      const res = extraFn(pos.x, pos.z);
      addOffice(res, data[i], pos.x, pos.z, extraNames[i - OFFICE_SLOTS] || '');
    }

    // прибрежные фонари и их отблески в воде
    const reflTex = makeCanvasTex(64, 256, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      const rg = g.createRadialGradient(w / 2, h * 0.28, 2, w / 2, h * 0.28, h * 0.78);
      rg.addColorStop(0, 'rgba(255,244,210,0.55)');
      rg.addColorStop(0.5, 'rgba(255,244,210,0.16)');
      rg.addColorStop(1, 'rgba(255,244,210,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    });
    const reflMat = new THREE.MeshBasicMaterial({ map: reflTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
    post.reflLampMat = reflMat;
    function shoreLamp(x, z, dir) {
      addCyl(world, 0.08, 0.11, 3.1, x, 0.3, z, stdMat(PAL.steel, 0.4, 0.5), 8);
      addBox(world, 0.62, 0.18, 0.32, x, 3.35, z, stdMat(PAL.crown, 0.4, 0.2));
      softBlob(world, x, z, 1.9, 1.9, 0.3);
      const gm = basicMat('#cfe4ff');
      glowMats.push(gm);
      addBox(world, 0.54, 0.08, 0.26, x, 3.27, z, gm);
      const refl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 7.0), reflMat);
      if (dir === 'n') {
        refl.rotation.set(-Math.PI / 2, 0, 0);
        refl.position.set(x, WY + 0.03, z - 3.6);
      } else if (dir === 's') {
        refl.rotation.set(-Math.PI / 2, 0, 0);
        refl.position.set(x, WY + 0.03, z + 3.6);
      } else if (dir === 'w') {
        refl.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        refl.position.set(x - 3.6, WY + 0.03, z);
      } else {
        refl.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        refl.position.set(x + 3.6, WY + 0.03, z);
      }
      world.add(refl);
    }
    for (let x = -70; x <= 58; x += 12) { shoreLamp(x, -36.6, 'n'); shoreLamp(x, 65.1, 's'); }
    [-24, -12, 0, 12, 24, 36, 48].forEach(function (z) { shoreLamp(63.45, z, 'e'); shoreLamp(-77.2, z, 'w'); });
    // скамейки вдоль дорог
    function bench(x, z) {
      addBox(world, 1.7, 0.16, 0.55, x, 0.72, z, stdMat('#b9bfc5', 0.7, 0.1));
      addBox(world, 1.7, 0.5, 0.12, x, 0.88, z - 0.28, stdMat('#b9bfc5', 0.7, 0.1));
      [-0.7, 0.7].forEach(function (dx) { addBox(world, 0.14, 0.42, 0.5, x + dx, 0.3, z, stdMat(PAL.steel, 0.5, 0.3)); });
      softBlob(world, x, z, 2.8, 1.5, 0.3);
    }
    [-45, -35, -25, 0, 10, 20].forEach(function (x) { bench(x, 16.3); bench(x, 27.6); });
    [-40, -20, 0, 20, 40].forEach(function (x) { bench(x, 52.5); });

    // мелкие белые объекты
    const wm = stdMat(PAL.crown, 0.6, 0.15);
    addBox(world, 4.0, 1.4, 3.0, -52, 0.3, 8, wm);
    addBox(world, 3.2, 1.0, 3.0, -22, 0.3, 9.5, wm);
    addBox(world, 3.2, 1.0, 3.0, 7, 0.3, 9.5, wm);
    addBox(world, 4.0, 1.2, 3.0, 26, 0.3, 9.5, wm);

    // ===== атмосфера: огни машин, пена, отражения, пар, дроны
    makeCarLights();

    // пена у борта (анимированная)
    const foamTex = makeCanvasTex(256, 64, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * w, y = h * (0.3 + Math.random() * 0.38);
        const lw = 8 + Math.random() * 28;
        g.strokeStyle = 'rgba(240,248,255,' + (0.16 + Math.random() * 0.36).toFixed(2) + ')';
        g.lineWidth = 0.8 + Math.random() * 1.3;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lw / 2, y - 1.4 + Math.random() * 2.8, x + lw, y); g.stroke();
      }
    }, [10, 1]);
    const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.32 });
    const foamN = new THREE.Mesh(new THREE.PlaneGeometry(LW + 0.6, 2.8), foamMat);
    foamN.rotation.x = -Math.PI / 2; foamN.position.set(XC, WY + 0.02, ZN - 1.2); world.add(foamN);
    const foamS = new THREE.Mesh(new THREE.PlaneGeometry(LW + 0.6, 2.8), foamMat);
    foamS.rotation.set(-Math.PI / 2, 0, Math.PI); foamS.position.set(XC, WY + 0.02, ZS + 1.2); world.add(foamS);
    post.foamMat = foamMat; post.foamTex = foamTex;

    // мягкие отражения башен на воде: цветные световые полосы (не зеркальные клоны)
    post.reflTowerMats = [];
    for (let i = 0; i < n; i++) {
      const it = data[i];
      const tr = it && towers[it.id];
      if (!tr) continue;
      const col = it.color || '#7fa6c4';
      const rtex = makeCanvasTex(64, 128, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, 'rgba(255,255,255,0)');
        grd.addColorStop(0.4, 'rgba(255,255,255,0.16)');
        grd.addColorStop(0.8, 'rgba(255,255,255,0.45)');
        grd.addColorStop(1, 'rgba(255,255,255,0.72)');
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 26; k++) {
          const y = Math.random() * h;
          g.fillStyle = 'rgba(0,0,0,' + (0.18 + Math.random() * 0.35).toFixed(2) + ')';
          g.fillRect(0, y, w, 1 + Math.random() * 2.5);
        }
      });
      rtex.wrapS = THREE.RepeatWrapping;
      const mat = new THREE.MeshBasicMaterial({ map: rtex, color: new THREE.Color(col), transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const len = 12 + Math.random() * 4, wd = 5.5 + Math.random() * 3.5;
      const rm = new THREE.Mesh(new THREE.PlaneGeometry(wd, len), mat);
      rm.rotation.x = -Math.PI / 2;
      rm.position.set(tr.x, WY + 0.015, ZN - 1.4 - len / 2);
      world.add(rm);
      post.reflTowerMats.push({ mat: mat, phase: Math.random() * 6.28 });
    }

    // пар из уличных решёток
    const steamTex = getSoftTex();
    [[26, 0.9, 57.6], [-44, 0.9, -26.6]].forEach(function (v) {
      for (let k = 0; k < 4; k++) {
        const sm = new THREE.SpriteMaterial({ map: steamTex, color: 0xdfe8f2, transparent: true, opacity: 0, depthWrite: false });
        const sp = new THREE.Sprite(sm);
        sp.position.set(v[0], v[1], v[2]);
        world.add(sp);
        steamPuffs.push({ sprite: sp, x: v[0], y: v[1], z: v[2], phase: k / 4 + Math.random() * 0.08, speed: 0.10 + Math.random() * 0.04, rise: 5.5 + Math.random() * 2.5, spread: 1.4, alpha: 0.16 + Math.random() * 0.08, s0: 2.2, s1: 5.5 });
      }
    });

    // редкие дроны-огни
    const glow = getGlowTex();
    [[0, 30, 0, 52, 0.10, 0xffe0a8], [-20, 36, 20, 44, 0.075, 0x9fd4ff], [24, 27, -10, 38, 0.13, 0xffd0a0]].forEach(function (d, idx) {
      const mat = new THREE.SpriteMaterial({ map: glow, color: d[5], transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
      const sp = new THREE.Sprite(mat); sp.scale.set(1.6, 1.6, 1); world.add(sp);
      drones.push({ sprite: sp, cx: d[0], cy: d[1], cz: d[2], r: d[3], speed: d[4], phase: idx * 2.1, base: 1.5 });
    });

    // вертолёт над городом
    try {
      const heli = new THREE.Group();
      const hMat = new THREE.MeshStandardMaterial({ color: C('#d9dee3'), roughness: 0.45, metalness: 0.35, envMapIntensity: 0.5 });
      const hDark = new THREE.MeshStandardMaterial({ color: C('#39434d'), roughness: 0.6, metalness: 0.25 });
      const hBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 0.8), hMat); heli.add(hBody);
      const hTail = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 0.16), hDark); hTail.position.set(-1.65, 0.2, 0); heli.add(hTail);
      const hFin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.08), hDark); hFin.position.set(-2.55, 0.42, 0); heli.add(hFin);
      const hRotor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.18), hDark); hRotor.position.y = 0.52; heli.add(hRotor);
      const hSkid = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 1.0), hDark); hSkid.position.y = -0.42; heli.add(hSkid);
      const hLamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff4a3a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      hLamp.position.set(-2.5, 0.5, 0); hLamp.scale.set(1.2, 1.2, 1); heli.add(hLamp);
      heli.position.set(0, 42, 0);
      world.add(heli);
      post.heli = { grp: heli, rotor: hRotor, lamp: hLamp, r: 56, speed: 0.085, phase: 0.6 };
    } catch (e) { /* без вертолёта */ }

    // птицы
    try {
      const bMat = new THREE.SpriteMaterial({ map: getBirdTex(), transparent: true, opacity: 0.75, depthWrite: false });
      for (let i = 0; i < 7; i++) {
        const sp = new THREE.Sprite(bMat);
        sp.scale.set(1.5, 0.8, 1);
        world.add(sp);
        birds.push({ sprite: sp, r: 34 + Math.random() * 38, h: 26 + Math.random() * 14, speed: 0.14 + Math.random() * 0.08, phase: Math.random() * Math.PI * 2, cx: -6 + Math.random() * 20, cz: 6 + Math.random() * 20 });
      }
    } catch (e) { /* без птиц */ }

    // цветы у скамеек
    try {
      const fGeo = new THREE.SphereGeometry(0.11, 5, 5);
      const fMats = [0xf2c94c, 0xe07a6a, 0xd98fc0, 0xf4f4f4, 0xf08a3c].map(function (h) { return new THREE.MeshBasicMaterial({ color: h }); });
      [[-45, 16.9], [-35, 16.9], [-25, 16.9], [0, 16.9], [10, 16.9], [20, 16.9], [-40, 52.9], [0, 52.9], [40, 52.9], [-40, 64.2], [0, 64.2], [40, 64.2], [-30, 27.9], [20, 27.9]].forEach(function (b, bi) {
        for (let k = 0; k < 7; k++) {
          const fl = new THREE.Mesh(fGeo, fMats[(bi + k) % fMats.length]);
          fl.position.set(b[0] - 0.9 + Math.random() * 1.8, 0.72 + Math.random() * 0.22, b[1] - 0.5 + Math.random() * 0.9);
          world.add(fl);
        }
      });
    } catch (e) { /* без цветов */ }

    // дождь и снег (переключаются кнопками)
    try {
      const nR = 900, rpos = new Float32Array(nR * 3);
      for (let i = 0; i < nR; i++) { rpos[i * 3] = -85 + Math.random() * 165; rpos[i * 3 + 1] = 1 + Math.random() * 75; rpos[i * 3 + 2] = -50 + Math.random() * 125; }
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
      const rMat = new THREE.PointsMaterial({ color: 0xbcd6f2, size: 0.34, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true });
      const rain = new THREE.Points(rg, rMat); rain.visible = false; world.add(rain); post.rain = rain;
      const nS = 700, spos = new Float32Array(nS * 3);
      for (let i = 0; i < nS; i++) { spos[i * 3] = -85 + Math.random() * 165; spos[i * 3 + 1] = 1 + Math.random() * 60; spos[i * 3 + 2] = -50 + Math.random() * 125; }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
      const sMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
      const snow = new THREE.Points(sg, sMat); snow.visible = false; world.add(snow); post.snow = snow;
    } catch (e) { /* без осадков */ }

    // лужи (мокрая погода)
    try {
      const pgroup = new THREE.Group();
      const pMat = new THREE.MeshStandardMaterial({ color: 0x2f3c4a, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.4, transparent: true, opacity: 0.72 });
      [[-30, 31.8, 3.2, 1.4], [10, 12.2, 2.6, 1.2], [30, 57.2, 3.4, 1.5], [-60, 40, 2.8, 1.3], [-50, 10, 2.4, 1.1], [40, 20, 2.6, 1.2], [0, 48, 3.0, 1.3], [20, 31.8, 2.4, 1.1], [-40, 57.2, 2.8, 1.2], [48, 36, 2.6, 1.2], [-20, 40, 3.0, 1.2], [22, 20, 2.4, 1.0]].forEach(function (p) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(1, 19), pMat);
        m.rotation.x = -Math.PI / 2;
        m.scale.set(p[2], p[3], 1);
        m.position.set(p[0], 0.615, p[1]);
        pgroup.add(m);
      });
      pgroup.visible = false;
      world.add(pgroup);
      post.puddles = pgroup;
    } catch (e) { post.puddles = null; }

    // катер с кильватером на воде
    try {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.7, 1.7), new THREE.MeshStandardMaterial({ color: C('#e8eef4'), roughness: 0.4, metalness: 0.2 }));
      hull.position.y = 0.25; boat.add(hull);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 1.3), new THREE.MeshStandardMaterial({ color: C('#3d5a78'), roughness: 0.5, metalness: 0.2 }));
      deck.position.set(-0.4, 0.78, 0); boat.add(deck);
      const bl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff0c8, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      bl.position.set(1.9, 0.8, 0); bl.scale.set(1.1, 1.1, 1); boat.add(bl);
      boat.position.set(-60, WY + 0.32, ZN - 12);
      world.add(boat);
      post.boat = { grp: boat, z: ZN - 12, y: WY + 0.32, x0: -78, x1: 60, speed: 3.4, t0: Math.random() * 40 };
      post.wake = [];
      for (let i = 0; i < 5; i++) {
        const wm = new THREE.Mesh(new THREE.PlaneGeometry(1.2 + i * 0.5, 0.8 + i * 0.35), new THREE.MeshBasicMaterial({ color: 0xdfeefc, transparent: true, opacity: 0.34 - i * 0.055, depthWrite: false, side: THREE.DoubleSide }));
        wm.rotation.x = -Math.PI / 2;
        wm.position.set(-70 - i * 1.4, WY + 0.02, ZN - 12);
        world.add(wm); post.wake.push(wm);
      }
    } catch (e) { post.boat = null; post.wake = []; }

    // подсветка башни при наведении
    try {
      const hm = new THREE.MeshBasicMaterial({ map: getRingTex(), color: 0x9fe8ff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      hoverRing = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), hm);
      hoverRing.rotation.x = -Math.PI / 2;
      hoverRing.position.y = 0.5;
      hoverRing.visible = false;
      world.add(hoverRing);
    } catch (e) { hoverRing = null; }

    // прожекторы с крыш (сумерки/ночь)
    try {
      post.skyBeams = [];
      [0, 4, 7].forEach(function (idx, k) {
        const it = data[idx]; const tr = it && towers[it.id]; if (!tr) return;
        const len = 115;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1, len, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xa8dcff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        cone.position.set(tr.x, tr.top + len * 0.46, tr.z);
        cone.rotation.z = 0.34 + k * 0.2;
        world.add(cone);
        post.skyBeams.push({ mesh: cone, mat: cone.material, phase: k * 2.1, baseZ: cone.rotation.z, speed: 0.22 + k * 0.07 });
      });
    } catch (e) { post.skyBeams = []; }

    // зимний декор: ёлка на площади и гирлянды между башнями
    try {
      winterGroup = new THREE.Group();
      const xmas = new THREE.Group();
      const pine = new THREE.MeshStandardMaterial({ color: C('#1f6b3a'), roughness: 0.85, metalness: 0 });
      [[2.4, 3.2, 1.6], [1.8, 2.6, 3.0], [1.2, 2.2, 4.3]].forEach(function (cc) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(cc[0], cc[1], 12), pine);
        cone.position.y = cc[2]; cone.castShadow = true; xmas.add(cone);
      });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.0, 8), new THREE.MeshStandardMaterial({ color: C('#5b4632'), roughness: 0.9 }));
      trunk.position.y = 0.5; xmas.add(trunk);
      const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: 0xffe08a, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
      star.position.y = 5.9; star.scale.set(2.4, 2.4, 1); xmas.add(star);
      const bulbCols = [0xff5a4a, 0xffd45a, 0x6ad0ff, 0x8dff7a, 0xff7ad9];
      for (let bi = 0; bi < 36; bi++) {
        const y = 1.2 + Math.random() * 3.8;
        const rr = Math.max(0.3, 2.3 - (y - 1.2) * 0.42);
        const aa = Math.random() * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), new THREE.MeshBasicMaterial({ color: bulbCols[bi % bulbCols.length] }));
        b.position.set(Math.cos(aa) * rr, y, Math.sin(aa) * rr); xmas.add(b);
      }
      xmas.position.set(-14, 0.62, 44);
      winterGroup.add(xmas);
      const gCols = [0xffd45a, 0xff6a5a, 0x7de0ff, 0x9dff86];
      [[0, 3], [3, 4], [4, 5], [5, 7], [7, 11]].forEach(function (pr, pi) {
        const ia = data[pr[0]], ib = data[pr[1]];
        const ta = ia && towers[ia.id], tb = ib && towers[ib.id];
        if (!ta || !tb) return;
        for (let k = 0; k <= 18; k++) {
          const u = k / 18;
          const x = ta.x + (tb.x - ta.x) * u;
          const z = ta.z + (tb.z - ta.z) * u;
          const y = (ta.top + tb.top) * 0.5 - 2.5 - Math.sin(Math.PI * u) * 4.5;
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: gCols[(k + pi) % gCols.length], transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
          sp.position.set(x, y, z); sp.scale.set(1.35, 1.35, 1);
          winterGroup.add(sp);
        }
      });
      winterGroup.visible = false;
      world.add(winterGroup);
    } catch (e) { winterGroup = null; }

    // объёмные облака-спрайты высоко над городом
    try {
      const cgrp = new THREE.Group();
      const cs = getSoftTex();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
        const rr = 120 + Math.random() * 70;
        const cm = new THREE.SpriteMaterial({ map: cs, color: 0xffffff, transparent: true, opacity: 0.34, depthWrite: false, fog: false });
        const sp = new THREE.Sprite(cm);
        sp.scale.set(46 + Math.random() * 34, 22 + Math.random() * 12, 1);
        sp.position.set(Math.cos(a) * rr, 62 + Math.random() * 26, Math.sin(a) * rr - 10);
        cgrp.add(sp);
      }
      world.add(cgrp);
      post.clouds3d = cgrp;
    } catch (e) { post.clouds3d = null; }

    // падающие звёзды
    try {
      shooters = [];
      for (let i = 0; i < 3; i++) {
        const sm = new THREE.SpriteMaterial({ map: getGlowTex(), color: 0xeaf2ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        const sp = new THREE.Sprite(sm);
        sp.scale.set(5.5, 0.85, 1);
        sp.material.rotation = -0.6;
        sp.position.set(0, -100, 0);
        world.add(sp);
        shooters.push({ sprite: sp, active: false, t0: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
      }
      post.shooters = shooters;
    } catch (e) { shooters = []; }

    // god rays: световые шахты на закате/в сумерках
    try {
      post.godRays = [];
      const rayMatBase = { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false };
      for (let k = 0; k < 5; k++) {
        const mat = new THREE.MeshBasicMaterial(Object.assign({ color: k % 2 ? 0xffd9a0 : 0xffc890 }, rayMatBase));
        const geo = new THREE.PlaneGeometry(5 + k * 1.4, 95 + k * 8);
        const m = new THREE.Mesh(geo, mat);
        const ang = -2.35 - k * 0.22;
        const rr = 105 + k * 6;
        m.position.set(Math.cos(ang) * rr, 56 + k * 4, Math.sin(ang) * rr);
        m.rotation.y = -ang + Math.PI / 2;
        m.rotation.z = 0.34;
        m.renderOrder = 1;
        world.add(m);
        post.godRays.push({ mesh: m, mat: mat, phase: k * 1.7, base: 0.1 + k * 0.012 });
      }
    } catch (e) { post.godRays = []; }

    applyTimePreset(timePreset, true);
    try { applyStatusVisuals(); } catch (e) { /* статусы */ }
    try { setSeason(season); } catch (e) { /* сезон */ }
    try { applyLogos(); } catch (e) { /* логотипы */ }
  }

  // --------------------------------------------------------------- камера и ввод
  const VIEW = { theta: 0.34, phi: 0.62, dist: 138, ty: 15, tz: 8 };
  let theta = VIEW.theta, phi = VIEW.phi, dist = VIEW.dist, targetY = VIEW.ty;
  let tx = 0, tz = VIEW.tz;
  const goal = { theta: theta, phi: phi, dist: dist, tx: 0, tz: VIEW.tz };
  let goalTy = VIEW.ty;
  const CAM_VIEWS = {
    overview: VIEW,
    embankment: { theta: 0.12, phi: 0.74, dist: 96, ty: 14, tz: 46 },
    park: { theta: -0.62, phi: 0.78, dist: 80, ty: 10, tz: 42 },
    top: { theta: 0.34, phi: 1.18, dist: 168, ty: 12, tz: 8 },
    east: { theta: 1.05, phi: 0.72, dist: 102, ty: 16, tz: 12 }
  };
  const TOUR = ['overview', 'embankment', 'east', 'park', 'top'];
  function setViewPreset(name) {
    const v = CAM_VIEWS[name] || VIEW;
    autoSpin = name === 'overview';
    flying = false;
    goal.theta = v.theta; goal.phi = v.phi; goal.dist = v.dist;
    goal.tx = v.tx || 0; goal.tz = v.tz === undefined ? VIEW.tz : v.tz;
    goalTy = v.ty === undefined ? VIEW.ty : v.ty;
    tourTimer = 0;
    if (viewCb) { try { viewCb(name || 'overview'); } catch (e) { /* ignore */ } }
  }
  function setTour(on) {
    tourOn = !!on; tourTimer = 0;
    if (tourOn) { tourIdx = 0; setViewPreset(TOUR[0]); }
    else { autoSpin = true; }
  }
  let flying = false, flyTimer = 0;
  let dragging = false, moved = 0, lastX = 0, lastY = 0, autoSpin = true;

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
    autoSpin = false;
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const ray = new THREE.Raycaster();
      ray.setFromCamera({ x: nx, y: ny }, camera);
      const hits = ray.intersectObjects(hitMeshes, false);
      const hid = (hits.length && hits[0].object.userData.pickId) ? hits[0].object.userData.pickId : null;
      if (hid !== lastHover) {
        lastHover = hid;
        canvas.style.cursor = hid ? 'pointer' : 'grab';
        if (hoverRing) {
          if (hid && towers[hid]) { hoverRing.visible = true; hoverRing.position.set(towers[hid].x, 0.5, towers[hid].z); }
          else hoverRing.visible = false;
        }
        if (hoverCb) { try { hoverCb(hid); } catch (err) { /* ignore */ } }
      }
      return;
    }
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    goal.theta -= dx * 0.005;
    goal.phi = Math.max(0.35, Math.min(1.25, goal.phi - dy * 0.004));
  });
  canvas.addEventListener('pointerleave', () => {
    if (dragging) return;
    if (lastHover !== null) {
      lastHover = null;
      canvas.style.cursor = 'grab';
      if (hoverRing) hoverRing.visible = false;
      if (hoverCb) { try { hoverCb(null); } catch (err) { /* ignore */ } }
    }
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    if (moved < 6 && pickCb) {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const ray = new THREE.Raycaster();
      ray.setFromCamera({ x: nx, y: ny }, camera);
      const hits = ray.intersectObjects(hitMeshes, false);
      if (hits.length && hits[0].object.userData.pickId) {
        try { pickCb(hits[0].object.userData.pickId); } catch (err) { /* ignore */ }
      }
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    goal.dist = Math.max(34, Math.min(190, goal.dist + e.deltaY * 0.09));
  }, { passive: false });


  // --------------------------------------------------------------- цикл
  let raf = 0, active = false, lastT = 0, prevFrameMs = 0;

  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const nowMs = performance.now();
    const t = (nowMs - lastT) / 1000;
    const dt = Math.min(0.06, prevFrameMs ? (nowMs - prevFrameMs) / 1000 : 0.016);
    prevFrameMs = nowMs;

    if (autoSpin && !dragging) goal.theta += 0.0004;

    const kk = flying ? 0.13 : 0.08;
    theta += (goal.theta - theta) * kk;
    phi += (goal.phi - phi) * kk;
    dist += (goal.dist - dist) * kk;
    tx += (goal.tx - tx) * kk;
    tz += (goal.tz - tz) * kk;
    targetY += (goalTy - targetY) * kk;
    if (tourOn) {
      tourTimer += dt;
      if (tourTimer > 7) { tourIdx = (tourIdx + 1) % TOUR.length; setViewPreset(TOUR[tourIdx]); tourTimer = 0; }
    }

    const cx = Math.sin(theta) * Math.cos(phi) * dist;
    const cy = Math.sin(phi) * dist + targetY;
    const cz = Math.cos(theta) * Math.cos(phi) * dist;
    camera.position.set(tx + cx, cy, tz + cz);
    camera.lookAt(tx, targetY, tz);

    // рябь на воде
    for (let i = 0; i < animated.length; i++) {
      const a = animated[i];
      if (a.tex && a.tex.offset) { a.tex.offset.x += a.sx; a.tex.offset.y += a.sy; }
    }

    // человечки у офисных башен
    world.children.forEach((g) => {
      const u = g.userData;
      if (!u || !u.dots) return;
      u.dots.forEach((d) => {
        const ph = d.userData.phase + t * d.userData.speed;
        const ox = d.userData.ox || 0, oz = d.userData.oz || 0;
        const bob = Math.abs(Math.sin(ph * 2.4)) * 0.035;
        d.position.set(ox + Math.cos(ph) * d.userData.radius, 0.02 + bob, oz + Math.sin(ph) * d.userData.radius);
        d.rotation.y = -ph;
      });
    });

    // ===== атмосфера: облака, пена, машины, маячки, отражения, пар, дроны
    const P = PRESETS[timePreset] || PRESETS.day;
    if (cloudMesh) cloudMesh.rotation.y += dt * 0.006;
    if (post.foamTex && post.foamTex.offset) post.foamTex.offset.x += dt * 0.018;
    if (post.reflLampMat) post.reflLampMat.opacity = P.reflLamp * (0.86 + 0.14 * Math.sin(t * 1.7));
    if (post.cars && post.cars.length) {
      for (let i = 0; i < post.cars.length; i++) {
        const cc = post.cars[i];
        cc.s += cc.speed * cc.dir * dt;
        const pt = sampleLoop(cc.loop, cc.s);
        const nx = -pt.tz, nz = pt.tx;
        const px = pt.x + nx * cc.lane, pz = pt.z + nz * cc.lane;
        cc.cart.position.set(px, 0, pz);
        cc.cart.rotation.y = Math.atan2(-pt.tz, pt.tx);
      }
    }
    for (let i = 0; i < aviation.length; i++) {
      const b = aviation[i];
      const k = Math.pow(Math.max(0, Math.sin(t * 2.0 + b.phase)), 8);
      b.sprite.material.opacity = P.aviation * (0.18 + 0.82 * k);
      const sc = 1.5 + 1.9 * k;
      b.sprite.scale.set(sc, sc, 1);
    }
    if (post.reflTowerMats) {
      for (let i = 0; i < post.reflTowerMats.length; i++) {
        const r = post.reflTowerMats[i];
        r.mat.opacity = P.reflTower * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.8 + r.phase)));
      }
    }
    for (let i = 0; i < steamPuffs.length; i++) {
      const sp = steamPuffs[i];
      const u = ((t * sp.speed + sp.phase) % 1 + 1) % 1;
      sp.sprite.position.set(sp.x + Math.sin(t * 0.5 + sp.phase * 7) * sp.spread * u, sp.y + u * sp.rise, sp.z + Math.cos(t * 0.43 + sp.phase * 5) * sp.spread * u);
      sp.sprite.material.opacity = sp.alpha * Math.sin(Math.PI * u);
      const sc = sp.s0 + u * sp.s1;
      sp.sprite.scale.set(sc, sc, 1);
    }
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const ang = t * d.speed + d.phase;
      d.sprite.position.set(d.cx + Math.cos(ang) * d.r, d.cy + Math.sin(t * 0.7 + d.phase) * 2.4, d.cz + Math.sin(ang) * d.r);
      const bl = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 3.1 + d.phase * 2)), 4);
      d.sprite.material.opacity = P.drone * (0.3 + 0.7 * bl) * 0.8;
      const dsc = d.base * (0.8 + 0.5 * bl);
      d.sprite.scale.set(dsc, dsc, 1);
    }

    // лучи-прожекторы с крыш
    if (post.skyBeams) {
      const bOp = P.beams ? (timePreset === 'night' ? 0.22 : 0.11) : 0;
      for (let i = 0; i < post.skyBeams.length; i++) {
        const sb = post.skyBeams[i];
        sb.mesh.rotation.y = t * sb.speed + sb.phase;
        sb.mesh.rotation.z = sb.baseZ + Math.sin(t * 0.3 + sb.phase) * 0.18;
        sb.mat.opacity = bOp * (0.75 + 0.25 * Math.sin(t * 0.9 + sb.phase));
      }
    }
    // пульс активности у башен
    for (let i = 0; i < pulseRings.length; i++) {
      const pr = pulseRings[i];
      const u = ((t / pr.period + pr.phase) % 1 + 1) % 1;
      const sc = (3.4 + u * 9.5) / 7;
      pr.mesh.scale.set(sc, sc, 1);
      pr.mat.opacity = 0.34 * (1 - u) * (0.55 + 0.45 * Math.min(1, P.windowGlow + 0.2));
    }
    // огоньки лифтов
    for (let i = 0; i < elevators.length; i++) {
      const e = elevators[i];
      const u = Math.sin(t * e.speed + e.phase) * 0.5 + 0.5;
      e.sprite.position.set(e.x, e.y0 + (e.y1 - e.y0) * u, e.z);
      e.sprite.material.opacity = 0.16 + 0.3 * (0.5 + 0.5 * Math.sin(t * e.speed * 2 + e.phase));
    }
    // вертолёт
    if (post.heli) {
      const h = post.heli;
      const ang = t * h.speed + h.phase;
      h.grp.position.set(Math.cos(ang) * h.r, 42 + Math.sin(t * 0.7) * 2.2, Math.sin(ang) * h.r - 6);
      h.grp.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
      h.rotor.rotation.y += dt * 26;
      if (h.lamp) h.lamp.material.opacity = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 4.2)), 6);
    }
    // птицы
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const a = t * b.speed + b.phase;
      b.sprite.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(t * 0.6 + b.phase) * 2.2, b.cz + Math.sin(a) * b.r);
      b.sprite.material.opacity = 0.7;
    }
    // вода: вторая рябь (нормали)
    if (post.waterNrmTex && post.waterNrmTex.offset) {
      post.waterNrmTex.offset.x += dt * 0.012;
      post.waterNrmTex.offset.y -= dt * 0.008;
    }
    // осадки
    if (weatherKind === 'rain' && post.rain) {
      post.rain.visible = true;
      const arr = post.rain.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 46 * dt;
        arr[i] -= 5 * dt;
        if (arr[i + 1] < 0.4) { arr[i + 1] = 74; arr[i] = -85 + Math.random() * 165; arr[i + 2] = -50 + Math.random() * 125; }
        if (arr[i] < -86) arr[i] += 166;
      }
      post.rain.geometry.attributes.position.needsUpdate = true;
      if (timePreset === 'night' || timePreset === 'dusk') {
        post.flashNext = (post.flashNext === undefined ? 5 : post.flashNext) - dt;
        if (post.flashNext <= 0) {
          post.flashNext = 6 + Math.random() * 9;
          const fel = document.getElementById('city-flash');
          if (fel) {
            fel.style.opacity = '0.45';
            setTimeout(function () { fel.style.opacity = '0'; }, 90);
            setTimeout(function () { fel.style.opacity = '0.28'; }, 190);
            setTimeout(function () { fel.style.opacity = '0'; }, 320);
          }
        }
      }
    } else if (post.rain) { post.rain.visible = false; }
    if (weatherKind === 'snow' && post.snow) {
      post.snow.visible = true;
      const sarr = post.snow.geometry.attributes.position.array;
      for (let i = 0; i < sarr.length; i += 3) {
        sarr[i + 1] -= 2.8 * dt;
        sarr[i] += Math.sin(t * 0.8 + i * 0.7) * dt * 1.4;
        if (sarr[i + 1] < 0.4) { sarr[i + 1] = 60; sarr[i] = -85 + Math.random() * 165; sarr[i + 2] = -50 + Math.random() * 125; }
      }
      post.snow.geometry.attributes.position.needsUpdate = true;
    } else if (post.snow) { post.snow.visible = false; }

    // подсветка башни при наведении
    if (hoverRing && hoverRing.visible) hoverRing.material.opacity = 0.62 + 0.22 * Math.sin(t * 4.2);

    // катер и кильватер
    if (post.boat) {
      const b = post.boat;
      const len = b.x1 - b.x0;
      const u = ((t * b.speed + b.t0) % len + len) % len;
      const bx = b.x0 + u;
      b.grp.position.set(bx, b.y + Math.sin(t * 1.7) * 0.05, b.z);
      b.grp.rotation.z = Math.sin(t * 1.3) * 0.03;
      if (post.wake) post.wake.forEach(function (wm, i) {
        wm.position.set(bx - 4.2 - i * 2.0, b.y - 0.3, b.z + Math.sin(t * 2.2 + i) * 0.16);
        wm.material.opacity = (0.32 - i * 0.052) * (0.8 + 0.2 * Math.sin(t * 3 + i));
      });
    }

    // взмахи птиц
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const fl = 0.72 + 0.28 * Math.sin(t * 9 + b.phase * 3);
      b.sprite.scale.set(1.5, 0.8 * fl, 1);
    }

    // блик солнца/луны на экране
    try {
      if (!sunGlareEl) sunGlareEl = document.getElementById('city-sun');
      const ge = sunGlareEl || document.getElementById('city-sun');
      if (ge) {
        const dir = new THREE.Vector3(P.sunPos[0], P.sunPos[1], P.sunPos[2]).normalize();
        const p = camera.position.clone().add(dir.clone().multiplyScalar(600)).project(camera);
        const op = timePreset === 'golden' ? 0.8 : (timePreset === 'day' ? 0.4 : (timePreset === 'dusk' ? 0.45 : 0.22));
        if (p.z < 1 && p.x > -1.25 && p.x < 1.25 && p.y > -1.25 && p.y < 1.25) {
          ge.style.left = ((p.x * 0.5 + 0.5) * 100).toFixed(2) + '%';
          ge.style.top = ((1 - (p.y * 0.5 + 0.5)) * 100).toFixed(2) + '%';
          ge.style.opacity = String(op);
        } else { ge.style.opacity = '0'; }
      }
    } catch (e) { /* блик */ }

    // плавная смена пресета
    if (blendState) {
      const k = Math.min(1, (performance.now() - blendState.t0) / blendState.dur);
      const e = k * k * (3 - 2 * k);
      const f = blendState.from, to = blendState.to;
      applyValues({
        sun: f.sun.clone().lerp(to.sun, e), sunInt: f.sunInt + (to.sunInt - f.sunInt) * e,
        sunPos: [f.sunPos[0] + (to.sunPos[0] - f.sunPos[0]) * e, f.sunPos[1] + (to.sunPos[1] - f.sunPos[1]) * e, f.sunPos[2] + (to.sunPos[2] - f.sunPos[2]) * e],
        hemiSky: f.hemiSky.clone().lerp(to.hemiSky, e), hemiGround: f.hemiGround.clone().lerp(to.hemiGround, e), hemiInt: f.hemiInt + (to.hemiInt - f.hemiInt) * e,
        fill: f.fill.clone().lerp(to.fill, e), fillInt: f.fillInt + (to.fillInt - f.fillInt) * e,
        fog: f.fog.clone().lerp(to.fog, e), fogNear: f.fogNear + (to.fogNear - f.fogNear) * e, fogFar: f.fogFar + (to.fogFar - f.fogFar) * e,
        exposure: f.exposure + (to.exposure - f.exposure) * e, windowGlow: f.windowGlow + (to.windowGlow - f.windowGlow) * e,
        fresnel: f.fresnel + (to.fresnel - f.fresnel) * e,
        water: f.water.clone().lerp(to.water, e), waterRough: f.waterRough + (to.waterRough - f.waterRough) * e, waterEnv: f.waterEnv + (to.waterEnv - f.waterEnv) * e,
        lamp: f.lamp.clone().lerp(to.lamp, e)
      });
      if (k >= 1) { blendState = null; try { applyWeatherVisuals(); } catch (err) {} }
    }

    // солнце в пространстве камеры для бликов на стекле
    try { shaderShared.sunDir.value.copy(sunDirWorld).transformDirection(camera.matrixWorldInverse); } catch (e) {}
    // лёгкое «дыхание» окон (только без перехода)
    if (!blendState && timePreset !== 'day') {
      const wf = 1 + 0.025 * Math.sin(t * 1.3);
      facadeMats.forEach(function (f) { if (f && f.mat) f.mat.emissiveIntensity = P.windowGlow * wf; });
    }

    // облачка сообщений над башнями
    if (post.bubbles && post.bubbles.length) {
      for (let i = post.bubbles.length - 1; i >= 0; i--) {
        const b = post.bubbles[i];
        const age = (nowMs - b.t0) / 1000;
        if (age > 8) {
          if (b.sprite && b.sprite.parent) b.sprite.parent.remove(b.sprite);
          post.bubbles.splice(i, 1);
          continue;
        }
        b.sprite.position.y = b.y0 + age * 0.55;
        b.sprite.material.opacity = age < 0.4 ? age / 0.4 : Math.max(0, 1 - (age - 6.4) / 1.6);
      }
    }

    // god rays
    if (post.godRays) {
      for (let i = 0; i < post.godRays.length; i++) {
        const gr = post.godRays[i];
        gr.mat.opacity = (timePreset === 'golden' ? 0.11 : (timePreset === 'dusk' ? 0.08 : 0)) * (0.7 + 0.3 * Math.sin(t * 0.5 + gr.phase));
        gr.mesh.rotation.z = 0.34 + Math.sin(t * 0.12 + gr.phase) * 0.05;
      }
    }
    // салют
    if (fireworkBursts.length) {
      const nowMs2 = nowMs;
      for (let i = fireworkBursts.length - 1; i >= 0; i--) {
        const b = fireworkBursts[i];
        const age = nowMs2 - b.t0;
        if (age > b.dur) {
          if (b.pts.parent) b.pts.parent.remove(b.pts);
          try { b.geo.dispose(); b.pts.material.dispose(); } catch (e) {}
          fireworkBursts.splice(i, 1);
          continue;
        }
        const k = age / b.dur;
        const pos = b.geo.attributes.position.array;
        for (let j = 0; j < pos.length; j += 3) {
          b.vel[j + 1] -= 9 * dt;
          pos[j] += b.vel[j] * dt; pos[j + 1] += b.vel[j + 1] * dt; pos[j + 2] += b.vel[j + 2] * dt;
        }
        b.geo.attributes.position.needsUpdate = true;
        b.pts.material.opacity = Math.max(0, 1 - k * k);
        b.pts.material.size = 0.85 * (1 - k * 0.45);
      }
    }
    // реакции-эмодзи
    if (reactSprites.length) {
      for (let i = reactSprites.length - 1; i >= 0; i--) {
        const r = reactSprites[i];
        const age = (nowMs - r.t0) / 1000;
        if (age > r.dur / 1000) {
          if (r.sprite.parent) r.sprite.parent.remove(r.sprite);
          reactSprites.splice(i, 1);
          continue;
        }
        r.sprite.position.set(r.x + Math.sin(age * 2.4 + r.x) * 1.3, r.y0 + age * 3.4, r.z + Math.cos(age * 2.0 + r.z) * 0.8);
        r.sprite.material.opacity = age < 0.3 ? age / 0.3 : Math.max(0, 1 - (age - 2.9) / 1.3);
      }
    }
    // аватары гостей на площади
    if (guestSprites.size) {
      let gi = 0;
      guestSprites.forEach(function (sp) {
        const a = (sp.userData.ph || 0) + t * 0.16 + gi * 0.6;
        sp.position.set(-4 + Math.cos(a) * 20, 1.15 + Math.sin(t * 2.2 + a) * 0.18, 38 + Math.sin(a) * 11);
        sp.material.opacity = 0.55 + 0.35 * Math.sin(t * 2 + a);
        gi++;
      });
    }
    // 3D-облака плывут
    if (post.clouds3d) post.clouds3d.rotation.y += dt * 0.006;
    // падающие звёзды
    if (post.shooters && post.shooters.length && P.stars > 0.2) {
      shootTimer -= dt;
      if (shootTimer <= 0) {
        shootTimer = 3.5 + Math.random() * 6;
        const s = post.shooters.find(function (x) { return !x.active; });
        if (s) {
          s.active = true; s.t0 = performance.now();
          s.x = -60 + Math.random() * 60; s.y = 95 + Math.random() * 25; s.z = -70 + Math.random() * 60;
          s.vx = 34 + Math.random() * 18; s.vy = -22 - Math.random() * 8; s.vz = 12 + Math.random() * 8;
          s.sprite.material.opacity = 0.95;
        }
      }
      post.shooters.forEach(function (s) {
        if (!s.active) return;
        const age = (performance.now() - s.t0) / 1000;
        if (age > 0.85) { s.active = false; s.sprite.material.opacity = 0; s.sprite.position.set(0, -100, 0); return; }
        s.sprite.position.set(s.x + s.vx * age, s.y + s.vy * age, s.z + s.vz * age);
        s.sprite.material.opacity = Math.max(0, 0.95 * (1 - age / 0.85));
      });
    } else if (post.shooters) {
      post.shooters.forEach(function (s) { if (s.active) { s.active = false; s.sprite.material.opacity = 0; s.sprite.position.set(0, -100, 0); } });
    }

    if (post.mirror && quality !== 'low') { try { renderMirror(); } catch (e) { /* mirror */ } }
    renderer.render(scene, camera);
  }

  function setActive(on) {
    active = !!on;
    if (active) {
      theta = VIEW.theta; phi = VIEW.phi; dist = VIEW.dist;
      tx = 0; tz = VIEW.tz;
      goal.theta = VIEW.theta; goal.phi = VIEW.phi; goal.dist = VIEW.dist;
      goal.tx = 0; goal.tz = VIEW.tz; goalTy = VIEW.ty;
      flying = false; autoSpin = true;
      resize();
      lastT = performance.now();
      if (!raf) frame();
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function normFresnel(kind) { return kind === 'golden' ? 0.60 : (kind === 'day' ? 0.42 : (kind === 'dusk' ? 0.28 : 0.14)); }
  function envScaleFor(kind) { return kind === 'night' ? 0.55 : (kind === 'dusk' ? 0.8 : 1.05); }

  function targetValues(kind) {
    const P = PRESETS[kind] || PRESETS.day;
    return {
      sun: new THREE.Color(P.sun), sunInt: P.sunInt, sunPos: P.sunPos.slice(),
      hemiSky: new THREE.Color(P.hemiSky), hemiGround: new THREE.Color(P.hemiGround), hemiInt: P.hemiInt,
      fill: new THREE.Color(P.fill), fillInt: P.fillInt,
      fog: new THREE.Color(P.fog), fogNear: P.fogNear, fogFar: P.fogFar,
      exposure: P.exposure, windowGlow: P.windowGlow, fresnel: normFresnel(kind),
      water: new THREE.Color(P.water), waterRough: P.waterRough, waterEnv: P.waterEnv,
      lamp: new THREE.Color(P.lamp)
    };
  }
  function liveValues(kind) {
    const P = PRESETS[kind] || PRESETS.day;
    return {
      sun: sun.color.clone(), sunInt: sun.intensity, sunPos: [sun.position.x, sun.position.y, sun.position.z],
      hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(), hemiInt: hemi.intensity,
      fill: fill.color.clone(), fillInt: fill.intensity,
      fog: scene.fog.color.clone(), fogNear: scene.fog.near, fogFar: scene.fog.far,
      exposure: renderer.toneMapping !== undefined ? renderer.toneMappingExposure : P.exposure,
      windowGlow: (facadeMats.length && facadeMats[0] && facadeMats[0].mat) ? facadeMats[0].mat.emissiveIntensity : P.windowGlow,
      fresnel: shaderShared.fresnel.value,
      water: post.waterMat ? post.waterMat.color.clone() : new THREE.Color(P.water),
      waterRough: post.waterMat ? post.waterMat.roughness : P.waterRough,
      waterEnv: post.waterMat ? post.waterMat.envMapIntensity : P.waterEnv,
      lamp: glowMats.length ? glowMats[0].color.clone() : new THREE.Color(P.lamp)
    };
  }
  function applyValues(v) {
    sun.color.copy(v.sun); sun.intensity = v.sunInt; sun.position.set(v.sunPos[0], v.sunPos[1], v.sunPos[2]);
    hemi.color.copy(v.hemiSky); hemi.groundColor.copy(v.hemiGround); hemi.intensity = v.hemiInt;
    fill.color.copy(v.fill); fill.intensity = v.fillInt;
    scene.fog.color.copy(v.fog); scene.fog.near = v.fogNear; scene.fog.far = v.fogFar;
    scene.background.copy(v.fog);
    if (renderer.toneMapping !== undefined) renderer.toneMappingExposure = v.exposure;
    shaderShared.fresnel.value = v.fresnel;
    sunDirWorld.set(v.sunPos[0], v.sunPos[1], v.sunPos[2]);
    facadeMats.forEach(function (f) { if (f && f.mat) f.mat.emissiveIntensity = v.windowGlow; });
    glowMats.forEach(function (m) { m.color.copy(v.lamp); });
    if (post.waterMat) {
      post.waterMat.color.copy(v.water);
      post.waterMat.roughness = v.waterRough;
      post.waterMat.envMapIntensity = v.waterEnv;
    }
  }

  function applyWeatherVisuals() {
    try {
      const P = PRESETS[timePreset] || PRESETS.day;
      const rain = weatherKind === 'rain';
      if (post.puddles) post.puddles.visible = rain;
      for (let i = 0; i < umbrellas.length; i++) umbrellas[i].visible = rain;
      const es = envScaleFor(timePreset) * (rain ? 1.3 : 1);
      facadeMats.forEach(function (f) {
        if (!f || !f.mat) return;
        f.mat.envMapIntensity = es;
        f.mat.roughness = rain ? 0.36 : 0.62;
      });
      if (post.waterMat) {
        post.waterMat.roughness = P.waterRough * (rain ? 0.55 : 1);
        post.waterMat.envMapIntensity = P.waterEnv * (rain ? 1.15 : 1);
      }
      roadMats.forEach(function (m) {
        if (!m) return;
        m.roughness = rain ? 0.32 : 0.92;
        m.envMapIntensity = rain ? 0.9 : 0.22;
      });
      if (post.mirror && post.mirrorMat) {
        const base = timePreset === 'night' ? 0.55 : (timePreset === 'dusk' ? 0.48 : (timePreset === 'golden' ? 0.42 : 0.34));
        post.mirrorMat.uniforms.opacity.value = Math.min(0.8, base + (rain ? 0.12 : 0));
        post.mirror.visible = quality !== 'low';
      }
    } catch (e) { /* ignore */ }
  }

  function applyTimePreset(kind, instant) {
    const name = PRESETS[kind] ? kind : 'day';
    const P = PRESETS[name];
    timePreset = name;
    if (name !== 'night') lastDayPreset = name;
    night = name === 'night';
    applySky(name);
    glassMats.forEach(function (m) { if (m) m.emissiveIntensity = Math.max(0.25, P.glassGlow / 0.06); });
    world.children.forEach(function (g) {
      const u = g.userData;
      if (u && u.beam) u.beam.visible = P.beams;
    });
    if (post.reflLampMat) post.reflLampMat.opacity = P.reflLamp;
    if (post.foamMat) post.foamMat.opacity = P.foam;
    if (post.carHeadMat) {
      post.carHeadMat.opacity = P.cars;
      post.carTailMat.opacity = P.cars;
      if (post.carsGroup) post.carsGroup.visible = true;
    }
    const fx = document.getElementById('city-fx');
    if (fx) fx.style.opacity = String(P.fx);
    applyWeatherVisuals();
    if (instant || !facadeMats.length) {
      blendState = null;
      applyValues(targetValues(name));
      return;
    }
    blendState = { from: liveValues(name), to: targetValues(name), t0: performance.now(), dur: 2400 };
  }

  function setTimePreset(kind) { applyTimePreset(kind); }
  function getTimePreset() { return timePreset; }

  function setNight(on) {
    if (on) applyTimePreset('night');
    else applyTimePreset(lastDayPreset || 'day');
  }

  function setSeason(s) {
    season = ['summer', 'autumn', 'winter'].indexOf(s) >= 0 ? s : 'summer';
    const autumn = new THREE.Color(C('#d98a2b'));
    const winter = new THREE.Color(C('#cfe0e4'));
    treeCanopies.forEach(function (t) {
      if (!t || !t.m) return;
      t.m.color.copy(t.base);
      if (season === 'autumn') t.m.color.lerp(autumn, 0.62);
      else if (season === 'winter') t.m.color.lerp(winter, 0.55);
    });
    for (let i = 0; i < winterCaps.length; i++) winterCaps[i].visible = season === 'winter';
    if (winterGroup) winterGroup.visible = season === 'winter';
    return season;
  }
  function getSeason() { return season; }

  function setTheme(key) {
    const k = (key && THEME_SLOTS[key]) ? key : 'home';
    if (k === theme) return theme;
    theme = k;
    if (active && data) {
      try { build(data); } catch (e) { /* ignore */ }
      try { applyWeatherVisuals(); } catch (e) { /* ignore */ }
    }
    return theme;
  }

  function fireworks(count) {
    const n = Math.max(1, Math.min(6, count || 3));
    const cols = [0xffd45a, 0xff6a5a, 0x7de0ff, 0x9dff86, 0xff8ad9, 0xffffff];
    for (let b = 0; b < n; b++) {
      const N = 110;
      const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
      const cx = -34 + Math.random() * 68, cy = 18 + Math.random() * 12, cz = 4 + Math.random() * 32;
      for (let i = 0; i < N; i++) {
        pos[i * 3] = cx; pos[i * 3 + 1] = cy; pos[i * 3 + 2] = cz;
        const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), sp = 6 + Math.random() * 12;
        vel[i * 3] = Math.sin(ph) * Math.cos(th) * sp; vel[i * 3 + 1] = Math.cos(ph) * sp; vel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ color: cols[b % cols.length], size: 0.85, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const pts = new THREE.Points(geo, mat);
      world.add(pts);
      fireworkBursts.push({ pts: pts, vel: vel, t0: performance.now(), dur: 2700, geo: geo });
    }
    return n;
  }

  function react(emoji) {
    try {
      const e = String(emoji || '👍').slice(0, 4);
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 96;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, 96, 96);
      g.font = '72px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e, 48, 52);
      const tex = new THREE.CanvasTexture(cv);
      if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
      sp.scale.set(2.6, 2.6, 1); sp.renderOrder = 30;
      const tx = -36 + Math.random() * 72, tz = -4 + Math.random() * 34;
      sp.position.set(tx, 14 + Math.random() * 8, tz);
      world.add(sp);
      reactSprites.push({ sprite: sp, t0: performance.now(), dur: 4200, x: tx, y0: 14, z: tz });
    } catch (e) { /* ignore */ }
  }

  function guestHash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function setGuests(ids) {
    try {
      const arr = Array.isArray(ids) ? ids.slice(0, 30) : [];
      const keep = {};
      arr.forEach(function (id) {
        const key = String(id);
        keep[key] = true;
        let sp = guestSprites.get(key);
        if (!sp) {
          const col = new THREE.Color().setHSL((guestHash(key) % 360) / 360, 0.7, 0.62);
          const mat = new THREE.SpriteMaterial({ map: getGlowTex(), color: col, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
          sp = new THREE.Sprite(mat);
          sp.scale.set(1.7, 1.7, 1);
          sp.userData.ph = (guestHash(key) % 628) / 100;
          world.add(sp);
          guestSprites.set(key, sp);
        }
      });
      guestSprites.forEach(function (sp, key) {
        if (!keep[key]) { if (sp.parent) sp.parent.remove(sp); guestSprites.delete(key); }
      });
    } catch (e) { /* ignore */ }
  }

  function setWeather(kind) {
    weatherKind = ['clear', 'rain', 'snow'].indexOf(kind) >= 0 ? kind : 'clear';
    if (post.rain) post.rain.visible = weatherKind === 'rain';
    if (post.snow) post.snow.visible = weatherKind === 'snow';
    if (weatherKind === 'rain') post.flashNext = 6;
    applyWeatherVisuals();
    return weatherKind;
  }
  function getWeather() { return weatherKind; }

  function setQuality(q) {
    quality = (q === 'low' || q === 'medium') ? q : 'high';
    const cap = quality === 'high' ? 2 : (quality === 'medium' ? 1.5 : 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    const shadows = quality !== 'low';
    if (renderer.shadowMap) renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows;
    if (post.mirror) post.mirror.visible = quality !== 'low';
    if (quality === 'low') { cubeEnvCache = {}; try { applySky(timePreset); } catch (e) {} }
    if (active) resize();
    return quality;
  }
  function getQuality() { return quality; }

  function applyStatusVisuals() {
    post.statusSprites = post.statusSprites || {};
    const keys = Object.keys(statusMap || {});
    const gs = towers;
    Object.keys(post.statusSprites).forEach(function (k) {
      const sp = post.statusSprites[k];
      if (sp && sp.parent) sp.parent.remove(sp);
    });
    post.statusSprites = {};
    // цвета колец
    Object.keys(gs).forEach(function (id) {
      const tr = gs[id];
      if (!tr || !tr.ringMat) return;
      const st = statusMap[id];
      tr.ringMat.color.setHex(st ? ((st.working || 0) > 0 ? 0x7dffa8 : 0xffc36b) : 0x8fd8ff);
    });
    keys.forEach(function (id) {
      const tr = gs[id];
      const st = statusMap[id];
      if (!tr || !st || !tr.g) return;
      const head = (st.working || 0) > 0 ? ('⚙ в работе: ' + st.working) : ('⏳ в очереди: ' + (st.queued || 0));
      const sub = st.title ? String(st.title).slice(0, 44) : '';
      try {
        const sp = labelSprite(head, sub, (st.working || 0) > 0 ? '#9fe6b0' : '#ffd08a');
        sp.scale.set(8.2, 2.5, 1);
        sp.position.set(tr.x, tr.top + 5.1, tr.z);
        tr.g.add(sp);
        post.statusSprites[id] = sp;
      } catch (e) { /* ignore */ }
    });
  }
  function setStatus(map) {
    statusMap = (map && typeof map === 'object') ? map : {};
    try { applyStatusVisuals(); } catch (e) { /* ignore */ }
    return true;
  }

  // облачко сообщения над башней офиса
  function pingOffice(id, text) {
    try {
      const tr = towers[id];
      if (!tr || !text) return;
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 112;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, 512, 112);
      g.fillStyle = 'rgba(12,20,30,0.9)';
      g.beginPath(); g.moveTo(24, 8); g.lineTo(488, 8); g.quadraticCurveTo(504, 8, 504, 24); g.lineTo(504, 74); g.quadraticCurveTo(504, 90, 488, 90); g.lineTo(270, 90); g.lineTo(240, 108); g.lineTo(230, 90); g.lineTo(24, 90); g.quadraticCurveTo(8, 90, 8, 74); g.lineTo(8, 24); g.quadraticCurveTo(8, 8, 24, 8); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(134,176,106,0.85)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#9fe6b0'; g.font = 'bold 20px Segoe UI, Arial'; g.textBaseline = 'top';
      let s = String(text).replace(/\s+/g, ' ').trim();
      if (s.length > 82) s = s.slice(0, 81) + '…';
      const words = s.split(' '); let line = '', lines = [];
      for (let i = 0; i < words.length; i++) {
        const test = (line + ' ' + words[i]).trim();
        if (g.measureText(test).width > 460 && line) { lines.push(line); line = words[i]; } else line = test;
        if (lines.length >= 2) break;
      }
      if (line && lines.length < 2) lines.push(line);
      lines.slice(0, 2).forEach(function (ln, i) { g.fillText(ln, 28, 18 + i * 28); });
      const tex = new THREE.CanvasTexture(cv);
      if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(13, 2.85, 1);
      sp.position.set(tr.x, tr.top + 8.2, tr.z);
      sp.renderOrder = 20;
      const parent = tr.g || world;
      parent.add(sp);
      post.bubbles = post.bubbles || [];
      post.bubbles.push({ sprite: sp, t0: performance.now(), y0: tr.top + 8.2 });
      if (post.bubbles.length > 6) {
        const old = post.bubbles.shift();
        if (old && old.sprite && old.sprite.parent) old.sprite.parent.remove(old.sprite);
      }
    } catch (e) { /* ignore */ }
  }

  function setAmbient(on) {
    try {
      if (on) {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          audioCtx = new AC();
          const len = audioCtx.sampleRate * 2;
          const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
          const d = buf.getChannelData(0);
          let last = 0;
          for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; d[i] = last * 3.0; }
          ambSrc = audioCtx.createBufferSource(); ambSrc.buffer = buf; ambSrc.loop = true;
          const lp = audioCtx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
          ambGain = audioCtx.createGain(); ambGain.gain.value = 0.0;
          ambSrc.connect(lp); lp.connect(ambGain); ambGain.connect(audioCtx.destination);
          ambSrc.start();
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
        ambGain.gain.cancelScheduledValues(audioCtx.currentTime);
        ambGain.gain.linearRampToValueAtTime(0.06, audioCtx.currentTime + 0.8);
        return true;
      }
      if (audioCtx && ambGain) {
        ambGain.gain.cancelScheduledValues(audioCtx.currentTime);
        ambGain.gain.linearRampToValueAtTime(0.0, audioCtx.currentTime + 0.4);
      }
      return false;
    } catch (e) { return false; }
  }

  function snapshot() {
    try { renderer.render(scene, camera); return canvas.toDataURL('image/png'); } catch (e) { return ''; }
  }

  function exportVideo(ms) {
    return new Promise(function (resolve, reject) {
      try {
        if (!canvas.captureStream || !window.MediaRecorder) return reject(new Error('no MediaRecorder'));
        // рисуем кадр WebGL + субтитр на 2D-холсте и пишем его
        const ow = 1280, oh = 720;
        const oc = document.createElement('canvas'); oc.width = ow; oc.height = oh;
        const og = oc.getContext('2d');
        const subs = [
          'AI-офис 3D — город ИИ-агентов',
          '10 офисов: в каждом до 8 агентов и свой тим-лид',
          'Дождь, снег, закат и ночные огни — один клик',
          'Попробуйте демо: ofis3d.netlify.app'
        ];
        let stop = false;
        const t0 = performance.now();
        let raf2 = 0;
        const draw = function () {
          if (stop) return;
          raf2 = requestAnimationFrame(draw);
          try {
            og.fillStyle = '#0b1220'; og.fillRect(0, 0, ow, oh);
            const sw = canvas.width || 1, sh = canvas.height || 1;
            const scale = Math.max(ow / sw, oh / sh);
            const dw = sw * scale, dh = sh * scale;
            og.drawImage(canvas, (ow - dw) / 2, (oh - dh) / 2, dw, dh);
            const el = (performance.now() - t0) / 1000;
            const idx = Math.min(subs.length - 1, Math.floor(el / 2.2));
            og.font = 'bold 30px Segoe UI, Arial';
            og.textAlign = 'center';
            const tw = og.measureText(subs[idx]).width + 44;
            og.fillStyle = 'rgba(8,14,22,0.78)';
            og.fillRect((ow - tw) / 2, oh - 86, tw, 50);
            og.fillStyle = '#eaf3fb';
            og.fillText(subs[idx], ow / 2, oh - 52);
            og.fillStyle = 'rgba(255,255,255,0.8)';
            og.font = '17px Segoe UI, Arial';
            og.textAlign = 'left';
            og.fillText('AI-ОФИС 3D', 26, 38);
          } catch (e) { /* ignore */ }
        };
        draw();
        const stream = oc.captureStream(30);
        const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        let mime = '';
        for (let i = 0; i < types.length; i++) { if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(types[i])) { mime = types[i]; break; } }
        const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks = [];
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () { stop = true; cancelAnimationFrame(raf2); resolve(new Blob(chunks, { type: mime || 'video/webm' })); };
        rec.start();
        autoSpin = true; flying = false; tourOn = true; tourTimer = 0;
        setTimeout(function () { try { rec.stop(); } catch (e) { stop = true; cancelAnimationFrame(raf2); reject(e); } }, ms || 8000);
      } catch (e) { reject(e); }
    });
  }

  // planar-отражение воды
  function makeMirror(WY) {
    try {
      const rt = new THREE.WebGLRenderTarget(512, 512, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
      rt.texture.encoding = THREE.sRGBEncoding;
      const vcam = new THREE.PerspectiveCamera();
      const tm = new THREE.Matrix4();
      const mat = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: rt.texture }, textureMatrix: { value: tm }, opacity: { value: 0.4 } },
        vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUvProj; void main() { vUvProj = textureMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D tDiffuse; uniform float opacity; varying vec4 vUvProj; void main() { vec2 uv = vUvProj.xy / max(0.0001, vUvProj.w); uv = clamp(uv, 0.001, 0.999); vec3 c = texture2D(tDiffuse, uv).rgb; float d = length(uv - 0.5); float a = opacity * smoothstep(0.72, 0.42, d); gl_FragColor = vec4(c, a); }',
        transparent: true, depthWrite: false
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, WY + 0.012, 0);
      mesh.renderOrder = 3;
      world.add(mesh);
      post.mirror = mesh; post.mirrorRT = rt; post.mirrorCam = vcam; post.mirrorTex = tm; post.mirrorMat = mat; post.mirrorWY = WY;
    } catch (e) { post.mirror = null; }
  }
  function renderMirror() {
    const M = post.mirror, vc = post.mirrorCam, tm = post.mirrorTex, WY = post.mirrorWY;
    if (!M || !vc || !tm) return;
    const normal = new THREE.Vector3(0, 1, 0);
    const reflPos = new THREE.Vector3(0, WY, 0);
    const camPos = camera.position.clone();
    const view = reflPos.clone().sub(camPos).reflect(normal).negate().add(reflPos);
    const rot = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const lookAt = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(camPos);
    const target = reflPos.clone().sub(lookAt).reflect(normal).negate().add(reflPos);
    vc.position.copy(view);
    vc.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    vc.lookAt(target);
    vc.near = camera.near; vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(vc.projectionMatrix); tm.multiply(vc.matrixWorldInverse); tm.multiply(M.matrixWorld);
    const water = post.waterMesh;
    const wVis = water ? water.visible : false, mVis = M.visible;
    if (water) water.visible = false;
    M.visible = false;
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(post.mirrorRT);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevRT);
    if (water) water.visible = wVis;
    M.visible = mVis;
  }

  // логотипы на башнях
  let logoMap = {};
  function applyLogos() {
    Object.keys(logoMap).forEach(function (id) {
      const tr = towers[id];
      if (!tr || !tr.g || !tr.w) return;
      if (tr.logoMesh) { try { tr.g.remove(tr.logoMesh); } catch (e) {} tr.logoMesh = null; }
      const url = logoMap[id];
      if (!url) return;
      try {
        const img = new Image();
        img.onload = function () {
          try {
            const tex = new THREE.Texture(img);
            tex.needsUpdate = true;
            if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
            const ww = tr.w * 1.25, hh = ww * 0.42;
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
            mesh.position.set(tr.x, Math.max(7, tr.top - 6.6), tr.z + tr.w * 0.5 + 0.16);
            tr.g.add(mesh);
            tr.logoMesh = mesh;
          } catch (e) { /* ignore */ }
        };
        img.src = url;
      } catch (e) { /* ignore */ }
    });
  }
  function setLogo(officeId, dataUrl) {
    if (!officeId) return false;
    if (dataUrl) logoMap[officeId] = String(dataUrl); else delete logoMap[officeId];
    try { applyLogos(); } catch (e) { /* ignore */ }
    return true;
  }

  // 360°-панорама (4 направления, склейка в 4096x1024)
  function panorama() {
    try {
      const W = 1024, H = 1024;
      const rt = new THREE.WebGLRenderTarget(W, H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
      rt.texture.encoding = THREE.sRGBEncoding;
      const cam = new THREE.PerspectiveCamera(70, 1, 0.1, 900);
      cam.position.set(0, 26, 18);
      const out = document.createElement('canvas');
      out.width = W * 4; out.height = H;
      const octx = out.getContext('2d');
      const buf = new Uint8Array(W * H * 4);
      const prevRT = renderer.getRenderTarget();
      const prevVis = post.mirror ? post.mirror.visible : false;
      if (post.mirror) post.mirror.visible = false;
      for (let k = 0; k < 4; k++) {
        cam.rotation.set(0, k * Math.PI / 2, 0);
        cam.updateMatrixWorld();
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, cam);
        renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
        const img = octx.createImageData(W, H);
        for (let y = 0; y < H; y++) {
          const srcRow = (H - 1 - y) * W * 4;
          const dstRow = y * W * 4;
          img.data.set(buf.subarray(srcRow, srcRow + W * 4), dstRow);
        }
        octx.putImageData(img, k * W, 0);
      }
      renderer.setRenderTarget(prevRT);
      if (post.mirror) post.mirror.visible = prevVis;
      try { rt.dispose(); } catch (e) {}
      return out.toDataURL('image/png');
    } catch (e) { return ''; }
  }

  window.addEventListener('resize', () => { if (active) resize(); });

  function posFor(id) {
    if (towers[id]) return { x: towers[id].x, z: towers[id].z };
    const i = Math.max(0, data.findIndex(function (d) { return d.id === id; }));
    const homeLike = (theme === 'home' || theme === 'russia');
    if (i >= OFFICE_SLOTS) {
      const pos = homeLike ? (EXTRA_POS[i - OFFICE_SLOTS] || { x: -40 + (i - OFFICE_SLOTS) * 14, z: 40 }) : EXTRA_POS_THEME[(i - OFFICE_SLOTS) % EXTRA_POS_THEME.length];
      return { x: pos.x, z: pos.z };
    }
    const arr = THEME_OFFICE_SLOTS[theme] || THEME_OFFICE_SLOTS.home;
    const slot = arr[i % arr.length];
    return { x: slot.x, z: slot.z };
  }

  function flyTo(id, done) {
    const p = posFor(id);
    const top = (towers[id] && towers[id].top) || 24;
    autoSpin = false;
    flying = true;
    goal.tx = p.x;
    goal.tz = p.z;
    goal.dist = 30 + top * 0.3;
    goal.phi = 0.62;
    clearTimeout(flyTimer);
    if (typeof done === 'function') {
      flyTimer = setTimeout(function () {
        try { done(); } catch (e) { /* ignore */ }
      }, 820);
    }
  }

  window.AIRoomCity = {
    setData(items) { build(items); },
    setNight(on) { setNight(on); },
    setTimePreset(kind) { setTimePreset(kind); },
    getTimePreset() { return getTimePreset(); },
    setWeather(kind) { return setWeather(kind); },
    getWeather() { return getWeather(); },
    setQuality(q) { return setQuality(q); },
    getQuality() { return getQuality(); },
    setStatus(map) { return setStatus(map); },
    pingOffice(id, text) { pingOffice(id, text); },
    onView(cb) { viewCb = typeof cb === 'function' ? cb : null; },
    setSeason(s) { return setSeason(s); },
    getSeason() { return getSeason(); },
    setTheme(k) { return setTheme(k); },
    getTheme() { return theme; },
    fireworks(n) { return fireworks(n); },
    react(emoji) { react(emoji); },
    setGuests(ids) { setGuests(ids); },
    setLogo(id, dataUrl) { return setLogo(id, dataUrl); },
    buildingName(id, index) {
      const i = (typeof index === 'number' && index >= 0) ? index : Math.max(0, data.findIndex(function (d) { return d.id === id; }));
      if (i >= OFFICE_SLOTS) {
        const names = THEME_EXTRA_NAMES[theme] || [];
        return names[i - OFFICE_SLOTS] || '';
      }
      const arr = THEME_OFFICE_SLOTS[theme] || THEME_OFFICE_SLOTS.home;
      const slot = arr[i];
      return (slot && slot.name) || '';
    },
    panorama() { return panorama(); },
    setAmbient(on) { return setAmbient(on); },
    snapshot() { return snapshot(); },
    exportVideo(ms) { return exportVideo(ms); },
    setViewPreset(name) { setViewPreset(name); },
    setTour(on) { setTour(on); },
    onHover(cb) { hoverCb = typeof cb === 'function' ? cb : null; },
    setActive(on) { setActive(on); },
    onPick(cb) { pickCb = typeof cb === 'function' ? cb : null; },
    flyTo(id, done) { flyTo(id, done); },
    overview() {
      theta = VIEW.theta; phi = VIEW.phi; dist = VIEW.dist; tx = 0; tz = VIEW.tz;
      goal.theta = VIEW.theta; goal.phi = VIEW.phi; goal.dist = VIEW.dist; goal.tx = 0; goal.tz = VIEW.tz;
      goalTy = VIEW.ty; targetY = VIEW.ty;
      autoSpin = true; flying = false;
    },
    buildingPos(id) {
      const p = posFor(id);
      const top = (towers[id] && towers[id].top) || 20;
      const v = new THREE.Vector3(p.x, top * 0.55, p.z).project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z < 1
      };
    },
    resize() { if (active) resize(); }
  };
})();
