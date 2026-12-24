/* AI-офис 3D — диорама с агентами
   Зависимость: three.min.js (r149, UMD) рядом с этим файлом. */
(() => {
  'use strict';

  // ---------------------------------------------------------------- renderer
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.86;

  // пиксельный режим: низкое разрешение + пиксельный апскейл (стиль «для соцсетей»)
  let pixelMode = false;
  function applyPixelMode(on) {
    pixelMode = !!on;
    if (canvas) canvas.classList.toggle('pixelated', pixelMode);
    resize();
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1018);
  scene.fog = new THREE.Fog(0x0b1018, 62, 120);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  // ------------------------------------------------------------------ lights
  scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x2a2118, 0.55));

  const sun = new THREE.DirectionalLight(0xfff1d6, 0.95);
  sun.position.set(9, 20, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -24;
  sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.0006;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);

  const LAMPS = [];
  function lamp(x, y, z, color, intensity = 0.55, dist = 11) {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    scene.add(l);
    LAMPS.push(l);
    return l;
  }
  lamp(-7, 2.6, -1.5, 0xffd7a3, 0.5);
  lamp(2.4, 2.6, 3.2, 0xffc79a, 0.45, 9);
  lamp(7.4, 2.4, -3.6, 0xdcefff, 0.5, 9);
  lamp(7.4, 2.2, 3.4, 0xffd9b0, 0.45, 9);

  // ------------------------------------------- ночная атмосфера: частицы и лучи
  const nightFx = new THREE.Group();
  nightFx.visible = false;
  scene.add(nightFx);
  (function buildNightFx() {
    const COUNT = 260;
    const pos = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = 0.6 + Math.random() * 3.4;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffd27a, size: 0.075, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    nightFx.add(pts);
    nightFx.userData.pts = pts;
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffc46b, transparent: true, opacity: 0.045,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    [[-7, -2], [1.5, 3], [8, -4.5], [-3, 4.5], [6, 2.5]].forEach(function (p) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.7, 9.5, 18, 1, true), beamMat);
      cone.position.set(p[0], 4.7, p[1]);
      nightFx.add(cone);
    });
  })();

  // ---------------------------------------------------------------- materials
  const MAT = {};
  const COLOR_INDEX = new Map(); // цвет -> материалы, чтобы перекрашивать тему целиком

  function mat(color, rough = 0.9, metal = 0.0, emissive = 0x000000, ei = 0) {
    const k = color + '|' + rough + '|' + metal + '|' + emissive + '|' + ei;
    if (!MAT[k]) {
      MAT[k] = new THREE.MeshStandardMaterial({
        color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei
      });
      if (!COLOR_INDEX.has(color)) COLOR_INDEX.set(color, []);
      COLOR_INDEX.get(color).push(MAT[k]);
    }
    return MAT[k];
  }

  // Перекрашивает все материалы заданного цвета и переносит их в новый индекс.
  function recolor(from, to) {
    if (from === to) return;
    const list = COLOR_INDEX.get(from) || [];
    list.forEach(m => m.color.setHex(to));
    COLOR_INDEX.delete(from);
    COLOR_INDEX.set(to, (COLOR_INDEX.get(to) || []).concat(list));
  }
  const COL = {
    wall: 0x2a3648, wallTop: 0x3a4a60, dark: 0x1a2130,
    wood: 0x9d6a38, woodDark: 0x6f4522, steel: 0x9aa3ad,
    white: 0xf1f0ec, black: 0x22262c, screen: 0x8fd0ff,
    leaf: 0x3f9b57, leaf2: 0x2e7d45, pot: 0xb4654a,
    sofa: 0xcf6f5c, chair: 0x74818f, rug: 0x2f6fb3
  };

  // ВАРИАНТ ОФИСА: 'modern' (новый светлый) или 'classic' (исходный).
  // Классическая сцена не меняется — при переключении просто не строятся новые объекты.
  const VARIANT_KEY = 'airoom.office.variant';
  const MODERN = (() => {
    try { return localStorage.getItem(VARIANT_KEY) !== 'classic'; } catch (e) { return true; }
  })();
  const MODERN_ROOM = { x: 6.2, z: -3.0, hw: 1.9, hd: 1.3 };

  // РАСПОЛОЖЕНИЕ ОФИСОВ: 'building' — этажи одного здания, 'horizontal' — старые комнаты рядом.
  const LAYOUT_KEY = 'airoom.layout';
  const BUILDING = (() => {
    try { return localStorage.getItem(LAYOUT_KEY) !== 'horizontal'; } catch (e) { return true; }
  })();
  const FLOOR_H = 2.56;

  // ---------------------------------------------------------------- textures
  function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  const woodTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#a97644'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#9d6a3a' : '#b17f4c';
      g.fillRect(0, i * 32, w, 32);
      g.strokeStyle = 'rgba(70,40,18,0.55)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke();
      g.strokeStyle = 'rgba(90,55,25,0.25)'; g.lineWidth = 1;
      for (let j = 0; j < 3; j++) {
        const y = i * 32 + 8 + j * 8;
        g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y - 2, w * 0.6, y + 2, w, y); g.stroke();
      }
      g.strokeStyle = 'rgba(70,40,18,0.45)';
      g.beginPath(); g.moveTo(((i * 97) % w), i * 32); g.lineTo(((i * 97) % w), i * 32 + 32); g.stroke();
    }
  }, 10, 8);

  const tileTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e9e6df'; g.fillRect(0, 0, w, h);
    const s = 64;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      g.fillStyle = ((x / s + y / s) % 2) ? '#e6e2da' : '#eeebe4';
      g.fillRect(x, y, s, s);
      g.strokeStyle = 'rgba(180,175,165,0.75)'; g.lineWidth = 2;
      g.strokeRect(x, y, s, s);
    }
  }, 5, 3);

  const carpetTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2f6fb3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, 4, 3);

  // ------------------------------------------------------------------ helpers
  const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  function put(parent, mesh, x, y, z, cast = true) {
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function group(parent, x = 0, z = 0, ry = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  }

  // Препятствия для навигации: агенты обходят мебель, а не проходят сквозь.
  const OBST = [];
  const ob = (x, z, hx, hz, lvl) => OBST.push({ x, z, hx, hz, lvl: lvl || 0 });
  // ------------------------------------------------------------------- floor
  const R = { xMin: -12, xMax: 12, zMin: -6, zMax: 6 };
  const room = new THREE.Group();
  room.userData.level = 0;
  scene.add(room);

  const FLOORS = [];
  function floorPlane(x0, x1, z0, z1, texture, y = 0) {
    const w = x1 - x0, d = z1 - z0;
    const g = new THREE.PlaneGeometry(w, d);
    const m = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95 });
    FLOORS.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    room.add(mesh);
    return mesh;
  }
  floorPlane(-12, 2, -6, 6, woodTex);
  floorPlane(2, 12, -6, -1, tileTex);
  floorPlane(2, 12, -1, 6, carpetTex);
  // тёмное основание диорамы
  const base = box(26, 0.5, 14, mat(0x121a26, 1));
  base.position.set(0, -0.28, 0);
  base.receiveShadow = true;
  room.add(base);

  // ------------------------------------------------------------------- walls
  const GLASS_MAT = new THREE.MeshStandardMaterial({
    color: 0xcfe6ef, transparent: true, opacity: 0.18, roughness: 0.1, metalness: 0.05,
    side: THREE.DoubleSide
  });
  const GLASS_FRAME = mat(0x39465a, 0.55, 0.35);

  // Стеклянная стена по оси X: от z0 до z1, высотой h
  function glassWallX(x, z0, z1, h = 2.2, parent) {
    const host = parent || room;
    const w = z1 - z0;
    if (w <= 0.05) return;
    const glass = box(0.06, h, w, GLASS_MAT);
    glass.position.set(x, h / 2, (z0 + z1) / 2);
    host.add(glass);
    const top = box(0.1, 0.07, w + 0.05, GLASS_FRAME);
    top.position.set(x, h, (z0 + z1) / 2);
    host.add(top);
    const bot = box(0.12, 0.09, w + 0.05, GLASS_FRAME);
    bot.position.set(x, 0.05, (z0 + z1) / 2);
    host.add(bot);
    // стойки по краям
    [z0, z1].forEach(z => {
      const post = box(0.1, h, 0.1, GLASS_FRAME);
      post.position.set(x, h / 2, z);
      host.add(post);
    });
  }

  // Стеклянная дверь: наличники, верхняя перекладина и приоткрытая створка
  function glassDoor(x, zCenter, openDir = 1, parent) {
    const host = parent || room;
    const h = 2.1, w = 1.25;
    const hingeZ = zCenter - 1.25;

    // наличники по краям проёма
    [zCenter - 1.25, zCenter + 1.25].forEach(z => {
      const post = box(0.11, h + 0.1, 0.11, GLASS_FRAME);
      post.position.set(x, (h + 0.1) / 2, z);
      host.add(post);
    });
    const lintel = box(0.11, 0.1, 2.62, GLASS_FRAME);
    lintel.position.set(x, h + 0.05, zCenter);
    host.add(lintel);
    const threshold = box(0.2, 0.03, 2.6, mat(0x8a8f96, 0.7, 0.2));
    threshold.position.set(x, 0.015, zCenter);
    host.add(threshold);

    // створка на петле
    const g = new THREE.Group();
    g.position.set(x, 0, hingeZ);
    g.rotation.y = 0;   // створка закрыта: читается как стеклянная дверь
    host.add(g);

    const leaf = box(0.05, h - 0.08, w, GLASS_MAT);
    leaf.position.set(0, (h - 0.08) / 2, w / 2);
    g.add(leaf);
    const fr = [
      [0.07, 0.06, w, 0, h - 0.05, w / 2],
      [0.07, 0.08, w, 0, 0.05, w / 2],
      [0.07, h, 0.06, 0, h / 2, 0.03],
      [0.07, h, 0.06, 0, h / 2, w - 0.03]
    ];
    fr.forEach(([bw, bh, bd, px, py, pz]) => {
      const m = box(bw, bh, bd, GLASS_FRAME);
      m.position.set(px, py, pz);
      g.add(m);
    });
    const handle = box(0.05, 0.22, 0.05, mat(0xc8a06a, 0.35, 0.7));
    handle.position.set(-0.07, 1.0, w - 0.12);
    g.add(handle);
  }
  const WALL_H = 2.7, WALL_T = 0.22;
  const wallMat = mat(COL.wall, 0.95);
  const wallTopMat = mat(COL.wallTop, 0.85);

  function wall(x, z, w, d, h = WALL_H) {
    const m = box(w, h, d, wallMat);
    m.position.set(x, h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    room.add(m);
    const cap = box(w + 0.06, 0.08, d + 0.06, wallTopMat);
    cap.position.set(x, h + 0.04, z);
    cap.castShadow = true; cap.receiveShadow = true;
    room.add(cap);
    return m;
  }
  // высоты: дальние стены высокие, ближние — низкие, чтобы видеть комнаты
  const H_HIGH = 2.7, H_LOW = 1.15, H_MID = 1.95;
  // стены офиса с проёмами на все четыре стороны
  wall(-7.35, -6, 9.7, WALL_T, H_HIGH);
  wall(6.15, -6, 12.1, WALL_T, H_HIGH);
  glassWallZ(-6, -12.2, -2.5, 2.2);
  glassWallZ(-6, 0.1, 12.2, 2.2);
  glassDoorZ(-6, -1.2, 1);

  wall(-12, 3.65, WALL_T, 4.7, H_HIGH);
  wall(-12, -3.65, WALL_T, 4.7, H_HIGH);
  glassWallX(-12, -6.2, -1.3, 2.2);
  glassWallX(-12, 1.3, 6.2, 2.2);
  glassDoor(-12, 0, 1);

  wall(12, -3.75, WALL_T, 5.0, H_HIGH);
  wall(12, 3.75, WALL_T, 5.0, H_HIGH);
  glassWallX(12, -6.2, -1.3, 2.2);
  glassWallX(12, 1.3, 6.2, 2.2);
  glassDoor(12, 0, -1);

  wall(-7.35, 6, 9.7, WALL_T, H_LOW);
  wall(6.15, 6, 12.1, WALL_T, H_LOW);
  glassWallZ(6, -12.2, -2.5, 1.15);
  glassWallZ(6, 0.1, 12.2, 1.15);
  glassDoorZ(6, -1.2, -1);
  // перегородка офис / правые зоны, с проёмом
  wall(2, -3.5, WALL_T, 5.2, H_MID);
  wall(2, 4.0, WALL_T, 4.2, H_MID);
  // перегородка кухня / лаунж, с проёмом
  wall(3.6, -1, 3.4, WALL_T, H_MID);
  wall(9.4, -1, 5.4, WALL_T, H_MID);

  // ------------------------------------------------------------------ office
  const office = group(room);

  const MONITORS = []; // мониторы на столах — кликабельные «ПК сотрудника»

  // Экран монитора рисуем как тёмный «редактор/консоль»: синие строки, статус и имя сотрудника.
  function paintMonitorScreen(g, agent, working) {
    const cv = g && g.userData && g.userData.screenCanvas;
    if (!cv) return;
    const c = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#05101c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#0b1b2d'; c.fillRect(0, 0, w, 26);
    c.fillStyle = '#8fc9ff'; c.fillRect(10, 9, 8, 8);
    c.fillStyle = '#7a94b0'; c.fillRect(24, 10, 28, 2); c.fillRect(24, 15, 18, 2);
    c.fillStyle = '#e5f3ff';
    c.font = '600 12px "Segoe UI", Arial, sans-serif';
    c.fillText(agent ? String(agent.cfg.name || 'Сотрудник').slice(0, 18) : 'Свободное место', 34, 17);
    c.fillStyle = agent ? (working ? '#7fe3a8' : '#8fc9ff') : '#425a73';
    c.beginPath(); c.arc(w - 14, 13, 4, 0, Math.PI * 2); c.fill();
    if (agent) {
      c.fillStyle = '#a9c8e6';
      c.font = '11px "Segoe UI", Arial, sans-serif';
      c.fillText(String(agent.cfg.role || '').slice(0, 30), 12, 47);
      c.fillStyle = working ? '#9be8be' : '#86a9cc';
      c.fillText(working ? '● работает' : '○ свободен', 12, 66);
      // декоративные строки «кода»
      const colors = ['#7fbfff', '#9d8cff', '#6fd6c8', '#8ba9c4', '#ffcf7a'];
      const widths = [132, 96, 154, 110, 82];
      let y = 86;
      for (let i = 0; i < 5; i++) {
        c.globalAlpha = 0.65;
        c.fillStyle = colors[i % colors.length];
        const indent = 14 + (i % 2) * 12;
        c.fillRect(indent, y, Math.min(widths[i], w - indent - 18), 4);
        y += 11;
      }
      c.globalAlpha = 1;
    } else {
      c.fillStyle = '#6d88a5';
      c.font = '11px "Segoe UI", Arial, sans-serif';
      c.fillText('стол не занят', 12, 48);
      c.globalAlpha = 0.35;
      c.fillStyle = '#8ba9c4';
      c.fillRect(12, 66, 120, 4); c.fillRect(24, 77, 90, 4); c.fillRect(12, 88, 70, 4);
      c.globalAlpha = 1;
    }
    if (g.userData.screenTexture) g.userData.screenTexture.needsUpdate = true;
  }

  function monitor(x, z, ry, tilt = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = ry;
    const stand = box(0.34, 0.04, 0.2, mat(COL.black, 0.6, 0.3));
    stand.position.y = 0.02; g.add(stand);
    const pole = box(0.07, 0.26, 0.07, mat(COL.black, 0.6, 0.3));
    pole.position.y = 0.15; g.add(pole);
    const body = box(0.86, 0.52, 0.06, mat(COL.black, 0.55, 0.25));
    body.position.y = 0.5; g.add(body);
    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = 256; screenCanvas.height = 144;
    const screenTexture = new THREE.CanvasTexture(screenCanvas);
    if (screenTexture.encoding !== undefined) screenTexture.encoding = THREE.sRGBEncoding;
    const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.44), screenMat);
    screen.position.set(0, 0.5, 0.034);
    g.add(screen);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    screen.castShadow = false;
    g.userData.isMonitor = true;
    g.userData.screenMaterial = screenMat;
    g.userData.screenCanvas = screenCanvas;
    g.userData.screenTexture = screenTexture;
    g.userData.seat = -1;
    paintMonitorScreen(g, null, false);
    MONITORS.push(g);
    office.add(g);
    return { group: g, screen };
  }

  // Монитор конкретного сотрудника: по номеру рабочего места (seat), с запасным поиском рядом.
  function agentMonitor(a) {
    if (!a || !a.cfg) return null;
    if (a.cfg.seat >= 0) {
      const own = MONITORS.find(g => g.userData.seat === a.cfg.seat);
      if (own) return own;
    }
    let best = null, bestD = 1e9;
    MONITORS.forEach(g => {
      const p = new THREE.Vector3();
      g.getWorldPosition(p);
      const d = Math.hypot(a.root.position.x - p.x, a.root.position.z - p.z);
      if (d < bestD) { bestD = d; best = g; }
    });
    return best && bestD < 3.4 ? best : null;
  }

  // Включённый монитор: у работающего сотрудника статус активен, у свободного — спокойный синий.
  function setMonitorWorking(a, working) {
    const g = agentMonitor(a);
    if (!g) return;
    paintMonitorScreen(g, a, working);
  }

  function refreshMonitorStates() {
    const occupied = {};
    agents.forEach(a => {
      const g = agentMonitor(a);
      if (g) { occupied[g.userData.seat] = true; paintMonitorScreen(g, a, !!a.workMode); }
    });
    MONITORS.forEach(g => {
      if (!occupied[g.userData.seat]) paintMonitorScreen(g, null, false);
    });
  }

  function desk(x, z, ry = 0, seatIndex = -1) {
    const g = group(office, x, z, ry);
    const top = box(2.1, 0.09, 1.0, mat(COL.wood, 0.75));
    put(g, top, 0, 0.76, 0);
    const legMat = mat(COL.woodDark, 0.85);
    [[-0.92, -0.4], [0.92, -0.4], [-0.92, 0.4], [0.92, 0.4]].forEach(([lx, lz]) => {
      put(g, box(0.1, 0.72, 0.1, legMat), lx, 0.36, lz);
    });
    put(g, box(0.7, 0.04, 0.34, mat(0x2c3440, 0.8)), 0.1, 0.82, 0.24); // клавиатура
    put(g, box(0.16, 0.05, 0.24, mat(0xd7d2c4, 0.9)), -0.62, 0.83, 0.3); // мышь-подложка
    put(g, box(0.14, 0.16, 0.14, mat(0xf0efe8, 0.85)), -0.82, 0.89, -0.24); // кружка
    put(g, box(0.3, 0.02, 0.42, mat(0xf4f1e4, 0.95)), 0.66, 0.82, -0.2); // бумаги
    const m = monitor(0, -0.26, 0);
    m.group.userData.seat = seatIndex;
    m.group.position.y = 0.805; // подставка ровно на верхней грани столешницы (0.76 + 0.045)
    g.add(m.group);
    return g;
  }

  function chair(x, z, ry = 0) {
    const g = group(office, x, z, ry);
    const m = mat(COL.chair, 0.85);
    put(g, box(0.52, 0.08, 0.5, m), 0, 0.46, 0);
    put(g, box(0.5, 0.42, 0.07, m), 0, 0.68, 0.22);
    put(g, box(0.08, 0.42, 0.08, mat(0x6b7480, 0.7, 0.3)), 0, 0.24, 0);
    put(g, box(0.54, 0.06, 0.54, mat(0x6b7480, 0.7, 0.3)), 0, 0.03, 0);
    return g;
  }

  // сетка на 10 рабочих мест: 2 колонки × 5 рядов
  const DESK_COLS = [-9.0, -4.2];
  const DESK_ROWS = [-4.8, -2.4, 0, 2.4, 4.8];
  const desks = [];
  DESK_ROWS.forEach(z => DESK_COLS.forEach(x => desks.push({ x: x, z: z })));
  desks.forEach((d, i) => desk(d.x, d.z, 0, i));
  desks.forEach(d => chair(d.x, d.z + 0.98));

  // стеллаж с книгами
  function shelf(x, z, ry, w = 1.9) {
    const g = group(office, x, z, ry);
    const body = mat(0xc08a55, 0.8);
    put(g, box(w, 2.2, 0.36, body), 0, 1.1, 0);
    const inner = mat(0x7d532e, 0.9);
    for (let i = 0; i < 4; i++) {
      put(g, box(w - 0.16, 0.05, 0.3, inner), 0, 0.42 + i * 0.5, 0.02);
      const books = 5 + Math.floor(Math.random() * 4);
      let bx = -(w - 0.3) / 2;
      for (let b = 0; b < books; b++) {
        const bw = 0.06 + Math.random() * 0.06;
        const bh = 0.26 + Math.random() * 0.12;
        const cols = [0xd9534f, 0x5bc0de, 0xf0ad4e, 0x5cb85c, 0x8f7bf0, 0xe8e4d8];
        const bk = box(bw, bh, 0.22, mat(cols[(Math.random() * cols.length) | 0], 0.85));
        put(g, bk, bx + bw / 2, 0.45 + i * 0.5 + bh / 2, 0.02);
        bx += bw + 0.012;
        if (bx > (w - 0.3) / 2) break;
      }
    }
    return g;
  }
  shelf(-11.55, -4.4, Math.PI / 2);
  shelf(-11.55, -2.6, Math.PI / 2);
  shelf(-11.55, 3.9, Math.PI / 2);

  // растение
  function plant(x, z, scale = 1, parent) {
    const g = group(parent || office, x, z, Math.random() * 3);
    g.scale.setScalar(scale);
    put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.34, 10), mat(COL.pot, 0.9)), 0, 0.17, 0);
    const leafMat = mat(COL.leaf, 0.85);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random();
      const lf = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.62, 6), i % 2 ? leafMat : mat(COL.leaf2, 0.85));
      lf.position.set(Math.cos(a) * 0.11, 0.6, Math.sin(a) * 0.11);
      lf.rotation.z = Math.cos(a) * 0.5;
      lf.rotation.x = Math.sin(a) * 0.5;
      lf.castShadow = true; lf.receiveShadow = true;
      g.add(lf);
    }
    return g;
  }
  plant(-11.2, 5.1, 1.15); plant(-6.4, 5.4); plant(-1.6, 5.2, 0.95);
  plant(-11.3, -5.2, 0.9); plant(-1.4, -5.3, 1.0);

  // коробки
  (function boxes() {
    const g = group(office, -6.6, -4.9);
    const cm = mat(0xc9a06a, 0.95), tape = mat(0xe0c79a, 0.9);
    [[0, 0.3, 0], [0.7, 0.26, 0.1], [0.35, 0.62, 0.05], [-0.35, 0.22, 0.5]].forEach(([x, y, z]) => {
      const b = box(0.6, 0.6, 0.6, cm); put(g, b, x, y, z);
      put(g, box(0.62, 0.09, 0.1, tape), x, y + 0.24, z);
    });
  })();

  // доска на стене
  (function whiteboard() {
    const g = group(office, -9.6, -5.82);
    put(g, box(3.3, 1.5, 0.07, mat(0xe9e7df, 0.7)), 0, 1.55, 0);
    put(g, box(3.4, 0.09, 0.1, mat(COL.steel, 0.5, 0.4)), 0, 2.32, 0);
    const c = [0xd9534f, 0x5bc0de, 0x5cb85c];
    c.forEach((col, i) => put(g, box(0.5 + Math.random() * 0.6, 0.05, 0.02, mat(col, 0.8)), -0.9 + i * 0.85, 1.8 - i * 0.28, 0.05));
  })();

  // ------------------------------------------------------------------ kitchen
  const kitchen = group(room);
  const counterMat = mat(0xdfdcd4, 0.75), cabMat = mat(0x5b6b7d, 0.85);

  (function kitchenSet() {
    const g = group(kitchen, 5.9, -5.35);
    put(g, box(5.2, 0.9, 0.7, cabMat), 0, 0.45, 0);
    put(g, box(5.3, 0.08, 0.78, counterMat), 0, 0.93, 0);
    // раковина
    put(g, box(0.7, 0.06, 0.46, mat(0xbfc6cc, 0.4, 0.6)), -1.5, 0.98, 0);
    put(g, box(0.06, 0.3, 0.06, mat(0xbfc6cc, 0.4, 0.6)), -1.5, 1.14, -0.2);
    // кофемашина
    const cm = group(g, 0.6, 0.1);
    put(cm, box(0.5, 0.62, 0.42, mat(0x2b3038, 0.6, 0.3)), 0, 1.28, 0);
    put(cm, box(0.34, 0.14, 0.02, mat(0xff9f5a, 0.4, 0, 0xff7a1a, 1.2)), 0, 1.36, 0.22);
    put(cm, box(0.22, 0.1, 0.16, mat(0xcfd4da, 0.5, 0.5)), 0, 1.02, 0.16);
    // чайник и кружки
    put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.24, 12), mat(0xe8e5dc, 0.8)), 1.9, 1.09, 0);
    put(g, box(0.1, 0.12, 0.1, mat(0xf2efe6, 0.85)), 1.55, 1.03, 0.1);
  })();

  // холодильник
  (function fridge() {
    const g = group(kitchen, 10.6, -5.2);
    put(g, box(0.8, 1.9, 0.66, mat(0xd8dde2, 0.55, 0.15)), 0, 0.96, 0);
    put(g, box(0.06, 0.5, 0.05, mat(0x8b939c, 0.5, 0.5)), 0.3, 1.35, 0.35);
  })();

  // торговый автомат
  (function vending() {
    const g = group(kitchen, 3.5, -5.3);
    put(g, box(1.0, 1.9, 0.62, mat(0x3a4453, 0.7, 0.2)), 0, 0.95, 0);
    const glass = box(0.74, 1.1, 0.04, mat(0x1b2530, 0.3, 0, 0x2d6fb0, 0.5));
    put(g, glass, 0, 1.35, 0.33);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      put(g, box(0.1, 0.16, 0.05, mat([0xd9534f, 0xf0ad4e, 0x5cb85c, 0x5bc0de][(r + c) % 4], 0.7)),
        -0.25 + c * 0.17, 1.05 + r * 0.28, 0.35);
    }
    put(g, box(0.7, 0.2, 0.05, mat(0x11161d, 0.6)), 0, 0.45, 0.34);
  })();

  // часы на стене
  const clockHands = (function clock() {
    const g = group(kitchen, 6.2, -5.88);
    put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 24), mat(0xf4f2ea, 0.8)), 0, 1.95, 0).rotation.x = Math.PI / 2;
    const h1 = box(0.03, 0.2, 0.02, mat(0x2b3038, 0.8)); h1.position.set(0, 1.95, 0.02); g.add(h1);
    const h2 = box(0.02, 0.28, 0.02, mat(0x8b3a33, 0.8)); h2.position.set(0, 1.95, 0.03); g.add(h2);
    return [h1, h2];
  })();

  // мусорка
  (function trash() {
    const g = group(kitchen, 9.7, -1.7);
    put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.5, 12), mat(0x59636f, 0.85)), 0, 0.25, 0);
  })();

  // ------------------------------------------------------------------- lounge
  const lounge = group(room);

  // ковёр
  (function rug() {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(7.0, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x3a7ec4, roughness: 0.95 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(7.4, 0.012, 2.5);
    m.receiveShadow = true;
    lounge.add(m);
  })();

  function sofa(x, z, ry = 0, w = 3.0) {
    const g = group(lounge, x, z, ry);
    const m = mat(COL.sofa, 0.9), m2 = mat(0xc4685a, 0.9);
    put(g, box(w, 0.36, 1.1, m), 0, 0.4, 0);
    put(g, box(w, 0.72, 0.24, m2), 0, 0.72, -0.44);
    put(g, box(0.24, 0.62, 1.1, m2), -w / 2 + 0.12, 0.62, 0);
    put(g, box(0.24, 0.62, 1.1, m2), w / 2 - 0.12, 0.62, 0);
    put(g, box(w - 0.4, 0.14, 0.9, mat(0xe8a396, 0.9)), 0, 0.58, 0.05);
    return g;
  }
  sofa(7.4, 5.1, Math.PI, 3.2);   // спинка к стене, сиденье в комнату

  function armchair(x, z, ry) {
    const g = group(lounge, x, z, ry);
    const m = mat(0x3f6f9e, 0.9), m2 = mat(0x355e86, 0.9);
    put(g, box(1.15, 0.34, 1.15, m), 0, 0.38, 0);
    put(g, box(1.15, 0.7, 0.22, m2), 0, 0.7, 0.46);
    put(g, box(0.18, 0.55, 1.1, m2), -0.5, 0.6, 0);
    put(g, box(0.18, 0.55, 1.1, m2), 0.5, 0.6, 0);
    put(g, box(0.85, 0.12, 0.85, mat(0x4d80b0, 0.9)), 0, 0.55, -0.05);
    return g;
  }
  armchair(4.5, 2.6, Math.PI * 0.5);
  armchair(10.3, 2.6, -Math.PI * 0.5);

  // журнальный столик с ноутбуком
  (function table() {
    const g = group(lounge, 7.4, 2.4);
    put(g, box(2.4, 0.1, 1.2, mat(0x8a5a33, 0.75)), 0, 0.5, 0);
    [[-1.0, -0.45], [1.0, -0.45], [-1.0, 0.45], [1.0, 0.45]].forEach(([x, z]) => {
      put(g, box(0.09, 0.5, 0.09, mat(0x6d4526, 0.85)), x, 0.25, z);
    });
    // ноутбук
    const lap = group(g, 0, 0);
    put(lap, box(0.6, 0.03, 0.42, mat(0x2a303a, 0.5, 0.3)), 0, 0.57, 0);
    const scr = box(0.6, 0.4, 0.02, mat(0x1b2530, 0.4));
    scr.position.set(0, 0.76, -0.2); scr.rotation.x = -0.22; lap.add(scr);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x9ad7ff, emissive: 0x2f7fd0, emissiveIntensity: 0.8 }));
    gl.position.set(0, 0.76, -0.185); gl.rotation.x = -0.22; lap.add(gl);
    // книги и кружка
    put(g, box(0.34, 0.06, 0.26, mat(0xd9534f, 0.85)), 0.8, 0.58, 0.2);
    put(g, box(0.28, 0.05, 0.22, mat(0x5cb85c, 0.85)), 0.82, 0.64, 0.2);
    put(g, box(0.12, 0.14, 0.12, mat(0xf4f1e4, 0.85)), -0.75, 0.62, 0.25);
  })();

  // телевизор
  let tvScreenCtx = null, tvScreenTex = null;
  (function tv() {
    const g = group(lounge, 7.4, -0.82);
    put(g, box(2.5, 1.5, 0.09, mat(0x1b2028, 0.6, 0.2)), 0, 1.62, 0);
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 288;
    const cx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.32, 1.32),
      new THREE.MeshBasicMaterial({ map: tex }));
    scr.position.set(0, 1.62, 0.055);
    g.add(scr);
    // содержимое экрана — рисуем в анимации
    tvScreenCtx = cx; tvScreenTex = tex;
    put(g, box(0.7, 0.05, 0.4, mat(0x11151b, 0.7)), 0, 0.86, 0);
  })();

  shelf(2.5, 4.2, -Math.PI / 2, 1.7);
  shelf(11.6, 3.6, Math.PI / 2, 1.7);
  plant(3.0, 5.4, 1.0); plant(11.4, 5.4, 0.95); plant(11.4, -1.6, 0.9); plant(3.1, -1.7, 0.85);

  // торшер
  (function floorLamp() {
    const g = group(lounge, 4.9, 4.9);
    put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.05, 12), mat(0x2a3038, 0.7, 0.3)), 0, 0.02, 0);
    put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8), mat(0x3d444d, 0.6, 0.4)), 0, 0.78, 0);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.34, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xffe3b8, emissive: 0xffc16b, emissiveIntensity: 0.9, side: THREE.DoubleSide }));
    shade.position.y = 1.62;
    g.add(shade);
    const pl = new THREE.PointLight(0xffcf94, 0.5, 6, 2);
    pl.position.set(0, 1.55, 0);
    g.add(pl);
  })();

  // --------------------------------------------------------- кабинет тим-лида
  (function leadCabin() {
    return; // публичная демо-версия: тим-лида и его кабинета нет
    const X0 = 0.35, X1 = 2.0, Z0 = -5.86, Z1 = -3.9;
    const CX = (X0 + X1) / 2;
    const W = X1 - X0;
    const H = 2.15;
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xcfe6ef, transparent: true, opacity: 0.2, roughness: 0.12, metalness: 0.05,
      side: THREE.DoubleSide
    });
    const frameMat = mat(0x39465a, 0.55, 0.35);

    // пол кабинета
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, Z1 - Z0), mat(0x6b5a4a, 0.95));
    fl.rotation.x = -Math.PI / 2;
    fl.position.set(CX, 0.02, (Z0 + Z1) / 2);
    fl.receiveShadow = true;
    office.add(fl);

    // остекление: фронт с дверным проёмом
    function panel(x, z, w, d) {
      const glass = box(w, H, d, glassMat);
      glass.position.set(x, H / 2, z);
      office.add(glass);
      const railTop = box(w + 0.04, 0.07, d + 0.04, frameMat);
      railTop.position.set(x, H, z);
      office.add(railTop);
      const railBot = box(w + 0.04, 0.08, d + 0.04, frameMat);
      railBot.position.set(x, 0.04, z);
      office.add(railBot);
    }
    panel(X0 + 0.1, Z1, 0.2, 0.06);           // простенок слева от входа
    panel(X0, (Z0 + Z1) / 2, 0.06, Z1 - Z0);  // левая стеклянная стена
    // проём-вход: 0.55…1.9 — открытая дверь кабинета
    // стойки каркаса
    [[X0, Z1], [0.55, Z1], [1.9, Z1], [X0, Z0]].forEach(([x, z]) => {
      const post = box(0.08, H, 0.08, frameMat);
      post.position.set(x, H / 2, z);
      office.add(post);
    });

    // мебель внутри
    (function leadDesk() {
      const g = new THREE.Group();
      g.position.set(1.15, 0, -5.35);
      office.add(g);
      put(g, box(1.3, 0.08, 0.7, mat(0x9d6a38, 0.75)), 0, 0.74, 0);
      [[-0.55, -0.26], [0.55, -0.26], [-0.55, 0.26], [0.55, 0.26]].forEach(([lx, lz]) => {
        put(g, box(0.07, 0.7, 0.07, mat(0x6f4522, 0.85)), lx, 0.35, lz);
      });
      put(g, box(0.4, 0.28, 0.03, mat(0x1b2530, 0.4)), 0, 0.92, -0.1);
    })();
    chair(1.15, -4.6);
    // ноутбук и бумаги на столе
    const lap = box(0.4, 0.03, 0.28, mat(0x2a303a, 0.5, 0.3));
    put(office, lap, 1.15, 0.82, -5.25);
    const scr = box(0.4, 0.26, 0.02, mat(0x1b2530, 0.4));
    scr.position.set(1.15, 0.96, -5.38);
    scr.rotation.x = -0.2;
    office.add(scr);
    put(office, box(0.22, 0.02, 0.18, mat(0xf4f1e4, 0.9)), 0.8, 0.82, -5.2);
    // табличка
    const plate = box(1.0, 0.26, 0.04, mat(0xe8e4d8, 0.7));
    plate.position.set(CX, 1.55, Z1 - 0.09);
    office.add(plate);
    const plateText = canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = '#e8e4d8'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#25313f';
      g.font = '700 30px "Segoe UI", system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('ТИМ-ЛИД', w / 2, h / 2 + 11);
    });
    const plateFace = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.22),
      new THREE.MeshBasicMaterial({ map: plateText }));
    plateFace.position.set(CX, 1.55, Z1 - 0.06);
    office.add(plateFace);

    // растение и лампа в кабинете
    plant(1.75, -5.5, 0.55);
    const cabLamp = new THREE.PointLight(0xffe0b0, 0.3, 4, 2);
    cabLamp.position.set(CX, 1.85, -4.8);
    office.add(cabLamp);

    // препятствия кабинета
    ob(X0, (Z0 + Z1) / 2, 0.06, (Z1 - Z0) / 2);
    ob(1.15, -5.35, 0.7, 0.38);
    ob(1.0, Z1, 0.65, 0.08);   // вход в кабинет закрыт для сотрудников
  })();
  // -------------------------------------------------------------------- декор
  (function decorate() {
    const skirt = mat(0x39465a, 0.9);

    // плинтусы по периметру
    [[0, -5.86, 23.8, 0.12], [0, 5.86, 23.8, 0.12],
     [-11.86, 0, 0.12, 12], [11.86, 0, 0.12, 12]].forEach(([x, z, w, d]) => {
      put(office, box(w, 0.15, d, skirt), x, 0.075, z);
    });

    // окна в офисе
    [-6.8, -4.2].forEach(wx => {
      const g = group(office, wx, -5.84);
      put(g, box(2.2, 1.45, 0.05, mat(0xa9c6e2, 0.3, 0.05, 0x7fb0dc, 0.2)), 0, 1.78, 0);
      const frameMat = mat(0xd9dee4, 0.6, 0.2);
      put(g, box(2.34, 0.1, 0.13, frameMat), 0, 2.53, 0);
      put(g, box(2.34, 0.1, 0.13, frameMat), 0, 1.03, 0);
      put(g, box(0.1, 1.6, 0.13, frameMat), -1.12, 1.78, 0);
      put(g, box(0.1, 1.6, 0.13, frameMat), 1.12, 1.78, 0);
      put(g, box(0.07, 1.45, 0.06, frameMat), 0, 1.78, 0.03);
      put(g, box(2.34, 0.07, 0.16, mat(0xbfc6cd, 0.7, 0.1)), 0, 0.99, 0.06);
    });

    // картины и постеры
    function poster(x, y, z, ry, w, h, color) {
      const g = group(office, x, z, ry);
      put(g, box(w, h, 0.05, mat(0x2a3038, 0.7)), 0, y, 0);
      put(g, box(w - 0.1, h - 0.1, 0.03, mat(color, 0.9)), 0, y, 0.04);
      return g;
    }
    poster(-11.84, 1.75, -0.3, Math.PI / 2, 1.1, 0.8, 0x3f6f9e);
    poster(-11.84, 1.75, 3.2, Math.PI / 2, 1.1, 0.8, 0x2f7d52);
    poster(1.84, 1.8, -4.6, -Math.PI / 2, 1.2, 0.9, 0xc07a4a);

    // подвесные лампы
    function pendant(x, z) {
      const g = group(office, x, z);
      put(g, box(0.03, 0.7, 0.03, mat(0x2a3038, 0.7)), 0, 2.45, 0);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 16, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x2f3844, emissive: 0xffd9a0, emissiveIntensity: 0.3, side: THREE.DoubleSide, roughness: 0.6 }));
      shade.position.y = 2.1;
      g.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe0a8, emissiveIntensity: 1.1 }));
      bulb.position.y = 2.03;
      g.add(bulb);
      const l = new THREE.PointLight(0xffdcae, 0.35, 8, 2);
      l.position.y = 2.0;
      g.add(l);
      return g;
    }
    pendant(-9.0, -2.4);
    pendant(-4.2, 2.4);

    // кулер с водой
    (function cooler() {
      const g = group(office, 1.5, -1.2);
      put(g, box(0.44, 1.12, 0.42, mat(0xe8ecef, 0.7)), 0, 0.56, 0);
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.5, 14), mat(0x8fd0e8, 0.25, 0.05, 0x5fa8c8, 0.15));
      bottle.position.y = 1.38;
      g.add(bottle);
      put(g, box(0.1, 0.1, 0.06, mat(0x3f6f9e, 0.7)), 0, 0.72, 0.24);
    })();

    // принтер на тумбе
    (function printer() {
      const g = group(office, 0.5, -2.8);
      put(g, box(0.7, 0.6, 0.55, mat(0x5b6b7d, 0.8)), 0, 0.3, 0);
      put(g, box(0.62, 0.34, 0.46, mat(0xdfe3e7, 0.6)), 0, 0.78, 0);
      put(g, box(0.5, 0.03, 0.3, mat(0xb9c0c7, 0.7)), 0, 0.96, 0.02);
      put(g, box(0.3, 0.02, 0.2, mat(0xf4f1e4, 0.9)), 0, 0.99, 0.06);
    })();

    // вешалка
    (function rack() {
      const g = group(office, 1.3, 4.0);
      put(g, box(0.06, 1.7, 0.06, mat(0x6b7480, 0.6, 0.3)), 0, 0.85, 0);
      put(g, box(0.9, 0.05, 0.05, mat(0x6b7480, 0.6, 0.3)), 0, 1.64, 0);
      put(g, box(0.4, 0.6, 0.12, mat(0x8a5a33, 0.9)), -0.3, 1.3, 0);
      put(g, box(0.36, 0.55, 0.12, mat(0x2f3d4e, 0.9)), 0.02, 1.32, 0);
    })();

    // табуреты у кухонной стойки
    [3.4, 4.4, 5.4].forEach((x, i) => {
      const g = group(kitchen, x, -4.55);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 14), mat(0x8a5a33, 0.8)), 0, 0.62, 0);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), mat(0x6b7480, 0.6, 0.3)), 0, 0.3, 0);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12), mat(0x6b7480, 0.6, 0.3)), 0, 0.02, 0);
    });

    // столик с журналами в лаунже
    (function sideTable() {
      const g = group(lounge, 5.4, 4.6);
      put(g, box(0.8, 0.07, 0.8, mat(0x8a5a33, 0.8)), 0, 0.52, 0);
      [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(([x, z]) => {
        put(g, box(0.06, 0.5, 0.06, mat(0x6d4526, 0.85)), x, 0.26, z);
      });
      put(g, box(0.34, 0.05, 0.26, mat(0xd9534f, 0.85)), 0.05, 0.58, 0);
      put(g, box(0.3, 0.04, 0.22, mat(0x5bc0de, 0.85)), 0.02, 0.63, 0.03);
    })();

    // коврик у входа в офис
    const mat2 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x2b5f8a, roughness: 0.95 }));
    mat2.rotation.x = -Math.PI / 2;
    mat2.position.set(0.4, 0.014, 2.6);
    mat2.receiveShadow = true;
    office.add(mat2);

    // горшечные растения в кадках
    function planter(x, z, s) {
      const g = group(office, x, z, Math.random() * 3);
      g.scale.setScalar(s);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.5, 12), mat(0xa9603f, 0.9)), 0, 0.25, 0);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 12), mat(0x3b2a1e, 0.95)), 0, 0.48, 0);
      const stemMat = mat(0x3f6f42, 0.9);
      for (let i = 0; i < 3; i++) {
        const h = 0.8 + i * 0.35;
        put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, h, 6), stemMat), (i - 1) * 0.1, 0.5 + h / 2, (i % 2) * 0.08);
        for (let k = 0; k < 3; k++) {
          const lf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 6), k % 2 ? mat(COL.leaf, 0.85) : mat(COL.leaf2, 0.85));
          lf.scale.set(1, 0.55, 1);
          lf.position.set((i - 1) * 0.1 + (k - 1) * 0.14, 0.55 + h + Math.random() * 0.2, (i % 2) * 0.08 + (k - 2) * 0.1);
          lf.castShadow = true;
          g.add(lf);
        }
      }
      return g;
    }
    planter(-11.1, -1.2, 1.1);
    planter(-11.1, 4.4, 1.0);
    planter(-6.8, 5.3, 0.95);
    planter(-1.9, -3.4, 0.9);
    planter(0.7, 5.2, 1.05);
    planter(3.0, 0.6, 1.0);
    planter(11.4, 0.8, 1.0);
    planter(5.2, 5.4, 0.9);
    planter(9.0, -2.1, 0.85);

    // свисающие растения на стеллажах
    function hanging(x, y, z) {
      const g = group(office, x, z);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.2, 10), mat(COL.pot, 0.9)), 0, y, 0);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), i % 2 ? mat(COL.leaf, 0.9) : mat(COL.leaf2, 0.9));
        leaf.scale.set(0.7, 1.5, 0.7);
        leaf.position.set(Math.cos(a) * 0.16, y - 0.16 - Math.random() * 0.3, Math.sin(a) * 0.16);
        g.add(leaf);
      }
    }
    hanging(-11.5, 2.35, 3.9);
    hanging(-11.5, 2.35, -2.6);
    hanging(3.2, 2.35, 4.2);
    hanging(10.9, 2.35, 3.6);

    // маленькие растения на столах
    [[-9.0, -4.8], [-4.2, -2.4], [-9.0, 0], [-4.2, 4.8]].forEach(([x, z]) => {
      const g = group(office, x - 0.86, z - 0.28);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.12, 10), mat(0xb4654a, 0.9)), 0, 0.82, 0);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), mat(COL.leaf, 0.85));
      leaf.scale.set(0.8, 1.4, 0.8);
      leaf.position.y = 0.96;
      g.add(leaf);
    });

    // мягкие подушки на диване
    [[6.4, 4.85], [8.4, 4.85]].forEach(([x, z], i) => {
      const cushion = box(0.5, 0.16, 0.5, mat(i ? 0xe8a396 : 0xefc27a, 0.95));
      cushion.rotation.y = 0.3 * (i ? 1 : -1);
      put(lounge, cushion, x, 0.66, z);
    });
  })();
  // ------------------------------------------------------- комнаты вокруг офиса
  // Комнаты стоят по периметру основного офиса и соединяются стеклянными дверями.
  const ANNEX_STYLES = [
    { name: 'Лаборатория', floor: 0x8fb8b0, wall: 0x2e5257, accent: 0x37d0b4, plant: 0x3f9b57 },
    { name: 'Студия', floor: 0xd9a06a, wall: 0x5a3f34, accent: 0xf07a5a, plant: 0x4a8f5a },
    { name: 'Библиотека', floor: 0x7fa06a, wall: 0x2f4a30, accent: 0x9fd07a, plant: 0x2e7d45 },
    { name: 'Мастерская', floor: 0x8f93b0, wall: 0x2c3450, accent: 0x9f8bfa, plant: 0x3f9b57 },
    { name: 'Оранжерея', floor: 0x9fd08a, wall: 0x2f5034, accent: 0x7fe0a0, plant: 0x2e9d55 }
  ];

  const ZONES = [];
  const WINGS = [];

  // слоты: слева, сверху, справа, снизу и ещё два дальше
  const ANNEX_SLOTS = [
    { x0: -21, x1: -12, z0: -4.5, z1: 4.5, doors: ['right', 'left'] },
    { x0: -6, x1: 3, z0: -15, z1: -6, doors: ['bottom'] },
    { x0: 12, x1: 21, z0: -4.5, z1: 4.5, doors: ['left', 'right'] },
    { x0: -6, x1: 3, z0: 6, z1: 15, doors: ['top'] },
    { x0: -30, x1: -21, z0: -4.5, z1: 4.5, doors: ['right'] },
    { x0: 21, x1: 30, z0: -4.5, z1: 4.5, doors: ['left'] }
  ];

  // стеклянная стена вдоль оси X (нормаль по Z)
  function glassWallZ(z, x0, x1, h = 2.2, parent) {
    const host = parent || room;
    const w = x1 - x0;
    if (w <= 0.05) return;
    const glass = box(w, h, 0.06, GLASS_MAT);
    glass.position.set((x0 + x1) / 2, h / 2, z);
    host.add(glass);
    const top = box(w + 0.05, 0.07, 0.1, GLASS_FRAME);
    top.position.set((x0 + x1) / 2, h, z);
    host.add(top);
    const bot = box(w + 0.05, 0.09, 0.12, GLASS_FRAME);
    bot.position.set((x0 + x1) / 2, 0.05, z);
    host.add(bot);
    [x0, x1].forEach(x => {
      const post = box(0.1, h, 0.1, GLASS_FRAME);
      post.position.set(x, h / 2, z);
      host.add(post);
    });
  }

  // стеклянная дверь в стене вдоль X
  function glassDoorZ(z, xCenter, openDir = 1, parent) {
    const host = parent || room;
    const h = 2.1, w = 1.25;
    [xCenter - 1.25, xCenter + 1.25].forEach(x => {
      const post = box(0.11, h + 0.1, 0.11, GLASS_FRAME);
      post.position.set(x, (h + 0.1) / 2, z);
      host.add(post);
    });
    const lintel = box(2.62, 0.1, 0.11, GLASS_FRAME);
    lintel.position.set(xCenter, h + 0.05, z);
    host.add(lintel);
    const threshold = box(2.6, 0.03, 0.2, mat(0x8a8f96, 0.7, 0.2));
    threshold.position.set(xCenter, 0.015, z);
    host.add(threshold);

    const g = new THREE.Group();
    g.position.set(xCenter - 1.25, 0, z);
    g.rotation.y = 0;   // створка закрыта: читается как стеклянная дверь
    host.add(g);
    const leaf = box(w, h - 0.08, 0.05, GLASS_MAT);
    leaf.position.set(w / 2, (h - 0.08) / 2, 0);
    g.add(leaf);
    [
      [w, 0.06, 0.07, w / 2, h - 0.05, 0],
      [w, 0.08, 0.07, w / 2, 0.05, 0],
      [0.06, h, 0.07, 0.03, h / 2, 0],
      [0.06, h, 0.07, w - 0.03, h / 2, 0]
    ].forEach(([bw, bh, bd, px, py, pz]) => {
      const m = box(bw, bh, bd, GLASS_FRAME);
      m.position.set(px, py, pz);
      g.add(m);
    });
    const handle = box(0.05, 0.22, 0.05, mat(0xc8a06a, 0.35, 0.7));
    handle.position.set(w - 0.12, 1.0, 0.07);
    g.add(handle);
  }

  function buildRoom(slot, style, index) {
    const mainDoorSide = () => slot.doors[0];
    const { x0, x1, z0, z1 } = slot;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const root = new THREE.Group();
    root.visible = false;
    scene.add(root);

    const floorMat = new THREE.MeshStandardMaterial({ color: style.floor, roughness: 0.95 });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), floorMat);
    fl.rotation.x = -Math.PI / 2;
    fl.position.set(cx, 0.01, cz);
    fl.receiveShadow = true;
    root.add(fl);

    const wallMatLocal = mat(style.wall, 0.95);
    const capMat = mat(new THREE.Color(style.wall).lerp(new THREE.Color(0xffffff), 0.16).getHex(), 0.8);

    function solidSide(side) {
      let w = 0, d = 0, x = cx, z = cz;
      if (side === 'left') { w = 0.2; d = z1 - z0; x = x0; }
      if (side === 'right') { w = 0.2; d = z1 - z0; x = x1; }
      if (side === 'top') { w = x1 - x0; d = 0.2; z = z0; }
      if (side === 'bottom') { w = x1 - x0; d = 0.2; z = z1; }
      const m = box(w, 2.4, d, wallMatLocal);
      m.position.set(x, 1.2, z);
      m.castShadow = true; m.receiveShadow = true;
      root.add(m);
      const cap = box(w + 0.05, 0.07, d + 0.05, capMat);
      cap.position.set(x, 2.43, z);
      root.add(cap);
      ob(x, z, w / 2, d / 2);
    }

    ['left', 'right', 'top', 'bottom'].forEach(side => {
      if (slot.doors.indexOf(side) === -1) { solidSide(side); return; }
      if (side === 'left' || side === 'right') {
        const x = side === 'left' ? x0 : x1;
        glassWallX(x, z0 + 0.2, cz - 1.25, 2.2, root);
        glassWallX(x, cz + 1.25, z1 - 0.2, 2.2, root);
        glassDoor(x, cz, side === 'left' ? -1 : 1, root);
        ob(x, (z0 + 0.2 + cz - 1.25) / 2, 0.1, (cz - 1.25 - z0 - 0.2) / 2);
        ob(x, (cz + 1.25 + z1 - 0.2) / 2, 0.1, (z1 - 0.2 - cz - 1.25) / 2);
      } else {
        const z = side === 'top' ? z0 : z1;
        glassWallZ(z, x0 + 0.2, cx - 1.25, 2.2, root);
        glassWallZ(z, cx + 1.25, x1 - 0.2, 2.2, root);
        glassDoorZ(z, cx, side === 'top' ? 1 : -1, root);
        ob((x0 + 0.2 + cx - 1.25) / 2, z, (cx - 1.25 - x0 - 0.2) / 2, 0.1);
        ob((cx + 1.25 + x1 - 0.2) / 2, z, (x1 - 0.2 - cx - 1.25) / 2, 0.1);
      }
    });

    // цветной ковёр и акцентная стена — у каждого отдела своя палитра
    const rugW = Math.max(2.2, Math.min(4.2, (x1 - x0) - 2.4));
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(rugW, 2.4),
      new THREE.MeshStandardMaterial({ color: style.accent, roughness: 0.95 })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(cx, 0.025, cz);
    rug.receiveShadow = true;
    root.add(rug);

    const accentWallZ = (mainDoorSide() === 'top') ? z1 - 0.14 : z0 + 0.14;
    const accentPanel = box((x1 - x0) - 1.2, 1.1, 0.05, mat(style.accent, 0.7));
    accentPanel.position.set(cx, 0.95, accentWallZ);
    root.add(accentPanel);

    // пара постеров в цвет отдела
    [-1.1, 1.1].forEach((dx, k) => {
      const frame = box(0.7, 0.5, 0.04, mat(0x2a3038, 0.7));
      frame.position.set(cx + dx, 1.75, accentWallZ + (accentWallZ > cz ? -0.04 : 0.04));
      root.add(frame);
      const canvasArt = box(0.6, 0.4, 0.02, mat(k ? style.accent : 0xf0f3ea, 0.8));
      canvasArt.position.set(cx + dx, 1.75, accentWallZ + (accentWallZ > cz ? -0.07 : 0.07));
      root.add(canvasArt);
    });
    // рабочие места вдоль оси, перпендикулярной входу
    const mainDoor = slot.doors[0];
    const seats = [];
    const wander = [];
    const deskSpots = [];

    if (mainDoor === 'right' || mainDoor === 'left') {
      const dx = mainDoor === 'right' ? x0 + 1.35 : x1 - 1.35;
      const ry = mainDoor === 'right' ? Math.PI / 2 : -Math.PI / 2;
      [-2.7, 0, 2.7].forEach(off => deskSpots.push({ x: dx, z: cz + off, ry: ry }));
    } else {
      const dz = mainDoor === 'bottom' ? z0 + 1.35 : z1 - 1.35;
      const ry = mainDoor === 'bottom' ? 0 : Math.PI;
      [-2.7, 0, 2.7].forEach(off => deskSpots.push({ x: cx + off, z: dz, ry: ry }));
    }

    deskSpots.forEach(spot => {
      const g = new THREE.Group();
      g.position.set(spot.x, 0, spot.z);
      g.rotation.y = spot.ry;
      root.add(g);

      const top = box(1.7, 0.08, 0.85, mat(0x9d6a38, 0.75));
      top.position.y = 0.74; top.castShadow = true; top.receiveShadow = true;
      g.add(top);
      [[-0.72, -0.32], [0.72, -0.32], [-0.72, 0.32], [0.72, 0.32]].forEach(([lx, lz]) => {
        const leg = box(0.08, 0.7, 0.08, mat(0x6f4522, 0.85));
        leg.position.set(lx, 0.35, lz);
        g.add(leg);
      });

      const stand = box(0.3, 0.03, 0.18, mat(0x22262c, 0.6, 0.3));
      stand.position.set(0, 0.79, -0.22); g.add(stand);
      const pole = box(0.06, 0.22, 0.06, mat(0x22262c, 0.6, 0.3));
      pole.position.set(0, 0.9, -0.22); g.add(pole);
      const body = box(0.68, 0.42, 0.05, mat(0x22262c, 0.55, 0.25));
      body.position.set(0, 1.15, -0.22); body.castShadow = true; g.add(body);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x9ad7ff, emissive: style.accent, emissiveIntensity: 0.2 }));
      scr.position.set(0, 1.15, -0.19); g.add(scr);
      g.add(box(0.36, 0.02, 0.2, mat(0x2c3440, 0.8)).translateY(0.79));

      const chairG = new THREE.Group();
      chairG.position.set(spot.x + Math.sin(spot.ry) * 1.0, 0, spot.z + Math.cos(spot.ry) * 1.0);
      chairG.rotation.y = spot.ry;
      root.add(chairG);
      const seat = box(0.46, 0.07, 0.46, mat(0x74818f, 0.85));
      seat.position.y = 0.44; chairG.add(seat);
      const back = box(0.44, 0.4, 0.06, mat(0x74818f, 0.85));
      back.position.set(0, 0.66, 0.2); chairG.add(back);
      [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
        const leg = box(0.05, 0.42, 0.05, mat(0x5b6672, 0.8));
        leg.position.set(lx, 0.21, lz);
        chairG.add(leg);
      });

      ob(spot.x, spot.z, 0.9, 0.42);
      seats.push({ x: chairG.position.x, z: chairG.position.z });
      wander.push({ x: spot.x + Math.sin(spot.ry) * 1.6, z: spot.z + Math.cos(spot.ry) * 1.6 });
    });

    // декор по стилю
    if (index === 1) {
      const g = group(root, cx, cz - 0.2);
      put(g, box(1.4, 1.8, 0.4, mat(0x5b6b7d, 0.8)), 0, 0.9, 0);
      for (let i = 0; i < 3; i++) {
        put(g, new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), mat(0x6fcf97, 0.4, 0, 0x2f8f5a, 0.5)), -0.35 + i * 0.35, 1.05 + i * 0.15, 0.24);
      }
      ob(cx, cz - 0.2, 0.7, 0.2);
    } else if (index === 2) {
      const g = group(root, cx, cz + 0.4);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 20), mat(0xc08a55, 0.8)), 0, 0.52, 0);
      put(g, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 10), mat(0x6f4522, 0.85)), 0, 0.26, 0);
      ob(cx, cz + 0.4, 0.75, 0.75);
      [[-1.2, 0.4], [1.2, 0.4]].forEach(([px, pz]) => {
        const puff = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.4, 14), mat(0xcf6f5c, 0.95));
        puff.position.set(cx + px, 0.2, cz + pz);
        puff.castShadow = true;
        root.add(puff);
        ob(cx + px, cz + pz, 0.34, 0.34);
      });
    } else if (index === 3) {
      [z0 + 1.1, z1 - 1.1].forEach(zz => {
        const g = group(root, x0 + 0.7, zz);
        put(g, box(0.4, 2.0, 1.4, mat(0x8a5a33, 0.85)), 0, 1.0, 0);
        ob(x0 + 0.7, zz, 0.24, 0.75);
      });
    } else if (index === 4) {
      const g = group(root, cx, cz);
      put(g, box(2.4, 0.1, 0.9, mat(0x7a7f8a, 0.8)), 0, 0.9, 0);
      put(g, box(0.12, 0.88, 0.12, mat(0x4a4f58, 0.8)), -1.0, 0.44, 0);
      put(g, box(0.12, 0.88, 0.12, mat(0x4a4f58, 0.8)), 1.0, 0.44, 0);
      ob(cx, cz, 1.25, 0.5);
    } else if (index === 5) {
      [-1.6, 1.6].forEach(dx => {
        const g = group(root, cx + dx, cz);
        put(g, box(1.4, 0.4, 0.8, mat(0x8a5a33, 0.9)), 0, 0.2, 0);
        for (let i = 0; i < 4; i++) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 6), mat(style.accent, 0.85));
          leaf.position.set(-0.5 + i * 0.33, 0.46, 0);
          g.add(leaf);
        }
        ob(cx + dx, cz, 0.75, 0.45);
      });
    }

    // лампа
    (function annexLamp() {
      const lg = new THREE.Group();
      lg.position.set(cx, 0, cz);
      root.add(lg);
      const cord = box(0.03, 0.5, 0.03, mat(0x2a3038, 0.7));
      cord.position.y = 2.15;
      lg.add(cord);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.26, 16, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x3a424c, emissive: 0xffd9a0, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 }));
      shade.position.y = 1.86;
      lg.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe0a8, emissiveIntensity: 1.2 }));
      bulb.position.y = 1.8;
      lg.add(bulb);
      const pl = new THREE.PointLight(0xffd8a8, 0.45, 9, 2);
      pl.position.y = 1.78;
      lg.add(pl);
    })();

    // дополнительные детали: часы, торшер и уникальные предметы для каждого отдела
    (function extraDecor() {
      const wallSide = accentWallZ > cz ? -0.1 : 0.1;

      const clock = new THREE.Group();
      clock.position.set(cx + 0.9, 1.95, accentWallZ + wallSide);
      root.add(clock);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20), mat(0xf4f2ea, 0.8));
      face.rotation.x = Math.PI / 2;
      clock.add(face);
      const hand = box(0.02, 0.13, 0.02, mat(0x2b3038, 0.8));
      hand.position.y = 0.02;
      clock.add(hand);

      const lamp = new THREE.Group();
      lamp.position.set(x0 + 1.0, 0, cz + 1.5);
      root.add(lamp);
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.05, 12), mat(0x2a3038, 0.7, 0.3));
      lamp.add(lampBase);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), mat(0x3d444d, 0.6, 0.4));
      pole.position.y = 0.78;
      lamp.add(pole);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.3, 14, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xffe3b8, emissive: style.accent, emissiveIntensity: 0.6, side: THREE.DoubleSide }));
      shade.position.y = 1.55;
      lamp.add(shade);
      const glow = new THREE.PointLight(style.accent, 0.35, 6, 2);
      glow.position.y = 1.5;
      lamp.add(glow);

      if (index === 1) {
        const cab = new THREE.Group();
        cab.position.set(x1 - 1.0, 0, z0 + 0.9);
        root.add(cab);
        const body = box(0.9, 1.7, 0.4, mat(0xdfe6ea, 0.7));
        body.position.y = 0.85;
        cab.add(body);
        for (let r = 0; r < 3; r++) {
          for (let k = 0; k < 3; k++) {
            const flask = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat(style.accent, 0.4, 0, style.accent, 0.4));
            flask.position.set(-0.25 + k * 0.25, 0.5 + r * 0.45, 0.22);
            cab.add(flask);
          }
        }
        const board = box(1.6, 0.9, 0.05, mat(0xf2f5f3, 0.8));
        board.position.set(cx + 1.2, 1.5, accentWallZ + wallSide);
        root.add(board);
      } else if (index === 2) {
        const easel = new THREE.Group();
        easel.position.set(x0 + 1.7, 0, cz + 1.6);
        root.add(easel);
        const canvas = box(0.9, 1.1, 0.05, mat(0xf6f1e6, 0.9));
        canvas.position.y = 1.1;
        canvas.rotation.x = -0.12;
        easel.add(canvas);
        const paint = box(0.5, 0.4, 0.02, mat(style.accent, 0.9));
        paint.position.set(0.05, 1.15, 0.05);
        paint.rotation.x = -0.12;
        easel.add(paint);
        [-0.4, 0.4].forEach(dx => {
          const leg = box(0.06, 1.1, 0.06, mat(0x8a5a33, 0.85));
          leg.position.set(dx, 0.55, 0.1);
          leg.rotation.z = dx > 0 ? -0.18 : 0.18;
          easel.add(leg);
        });
        const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.4, 14), mat(0xc9a26a, 0.95));
        basket.position.set(x1 - 1.5, 0.2, cz + 1.6);
        root.add(basket);
      } else if (index === 3) {
        for (let s = 0; s < 3; s++) {
          const stack = new THREE.Group();
          stack.position.set(x0 + 1.2 + s * 0.5, 0, cz - 1.0 + s * 0.6);
          root.add(stack);
          for (let b = 0; b < 4; b++) {
            const book = box(0.36, 0.07, 0.26, mat([0xd9534f, 0x5bc0de, 0xf0ad4e, 0x5cb85c][b % 4], 0.9));
            book.position.set(0, 0.04 + b * 0.075, 0);
            stack.add(book);
          }
        }
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat(0x4a7fa8, 0.8));
        globe.position.set(cx + 1.3, 1.0, cz - 0.6);
        root.add(globe);
      } else if (index === 4) {
        const tools = box(1.5, 0.8, 0.05, mat(0x4a4f58, 0.8));
        tools.position.set(cx - 1.1, 1.5, accentWallZ + wallSide);
        root.add(tools);
        for (let t = 0; t < 4; t++) {
          const tool = box(0.06, 0.28 + t * 0.05, 0.03, mat(0xb9c0c7, 0.5, 0.5));
          tool.position.set(cx - 1.5 + t * 0.25, 1.5, accentWallZ + wallSide * 1.5);
          root.add(tool);
        }
        [0, 1].forEach(k => {
          const crate = box(0.55, 0.4, 0.55, mat(0xa97644, 0.9));
          crate.position.set(x1 - 1.5 + k * 0.6, 0.2, cz + 1.2);
          root.add(crate);
        });
      } else if (index === 5) {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 12), mat(0x6f9f7a, 0.7));
        can.position.set(x0 + 1.4, 0.15, cz - 1.2);
        root.add(can);
        for (let h = 0; h < 3; h++) {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.2, 10), mat(0xb4654a, 0.9));
          pot.position.set(cx - 1.6 + h * 1.6, 2.05, cz + 0.8);
          root.add(pot);
          const vines = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), mat(style.accent, 0.85));
          vines.scale.set(1, 1.4, 1);
          vines.position.set(cx - 1.6 + h * 1.6, 1.8, cz + 0.8);
          root.add(vines);
        }
      }
    })();

    plant(x0 + 0.9, z0 + 0.9, 0.85, root);
    plant(x1 - 0.9, z1 - 0.9, 0.95, root);

    const zone = {
      index: index,
      name: style.name,
      root: root,
      seats: seats,
      coffee: null,
      shelves: null,
      chat: [{ x: cx, z: cz + 0.6 }, { x: cx + 1.1, z: cz - 0.6 }],
      sofa: null,
      wander: wander.concat([
        { x: cx, z: cz }, { x: cx - 1.2, z: cz + 1.2 }, { x: cx + 1.2, z: cz - 1.2 }
      ]),
      center: { x: cx, z: cz }
    };
    WINGS.push(root);
    ZONES[index] = zone;
    return zone;
  }

  if (!BUILDING) {
    ANNEX_SLOTS.forEach((slot, i) => buildRoom(slot, ANNEX_STYLES[i % ANNEX_STYLES.length], i + 1));
  }

  const BASE_ZONE = {
    index: 0,
    name: 'Основной офис',
    root: null,
    seats: [],
    coffee: null, sofa: null, shelves: [], chat: [], wander: [],
    center: { x: -1.5, z: 0 }
  };
  ZONES[0] = BASE_ZONE;
  BASE_ZONE.y = 0;

  // ------------------------------------------------------- здание: этажи отделов
  const FLOOR_GROUPS = [];

  function makeFloorSign(level, label) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#20262a';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#7C9A7A';
    ctx.fillRect(0, 0, 14, 128);
    ctx.fillStyle = '#F2EEE3';
    ctx.font = '600 42px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('ЭТАЖ ' + (level + 1), 44, 62);
    if (label) {
      ctx.font = '400 24px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#9FB0A6';
      ctx.fillText(String(label).toUpperCase().slice(0, 18), 46, 98);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.55),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    return sign;
  }

  // ================================================= этажи: планировки отделов
  const ZONE_AREAS = [];
  const navGrids = new Map();
  const MEDIA = {};                 // экран лаунжа по этажам
  const MEDIA_STATES = [
    { key: 'ambient', label: 'Заставка' },
    { key: 'slides', label: 'Презентация' },
    { key: 'race', label: 'Гонки' },
    { key: 'pong', label: 'Пинг-понг' },
    { key: 'tanks', label: 'Танки' }
  ];
  const BRICK_TEX = {};

  function brickTexture(baseHex) {
    if (BRICK_TEX[baseHex]) return BRICK_TEX[baseHex];
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#2b211c';
    g.fillRect(0, 0, 256, 256);
    const base = new THREE.Color(baseHex);
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) ? 32 : 0;
      for (let col = -1; col < 5; col++) {
        const c = base.clone();
        c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.07);
        g.fillStyle = '#' + c.getHexString();
        g.fillRect(col * 64 + off + 2, row * 32 + 2, 60, 28);
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 1.3);
    t.encoding = THREE.sRGBEncoding;
    BRICK_TEX[baseHex] = t;
    return t;
  }

  const WOOD_M = mat(COL.wood, 0.8);
  const WOOD_DARK = mat(COL.woodDark, 0.85);
  const FRAME_M = mat(0xD8D2C4, 0.8);
  const GLASS_ROOM_M = new THREE.MeshStandardMaterial({
    color: 0xcfe4ea, transparent: true, opacity: 0.22, roughness: 0.08, side: THREE.DoubleSide
  });

  // ---- именная табличка на столе
  function floorBadge(g, x, z, index) {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 96;
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.16),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    mesh.position.set(x, 0.87, z + 0.46);
    mesh.rotation.x = -0.35;
    g.add(mesh);
    const holder = box(0.5, 0.04, 0.1, mat(0x2A2F36, 0.7));
    holder.position.set(x, 0.83, z + 0.44);
    g.add(holder);
    return { canvas: cv, tex: tex, index: index };
  }

  function drawBadge(badge, name, role) {
    const ctx = badge.canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 96);
    ctx.fillStyle = '#1F262B';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#7C9A7A';
    ctx.fillRect(0, 0, 8, 96);
    ctx.fillStyle = '#F2EEE3';
    ctx.font = '600 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(name || 'свободно').slice(0, 14), 24, 42);
    ctx.fillStyle = '#93A79C';
    ctx.font = '400 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(role || '').slice(0, 24), 24, 74);
    badge.tex.needsUpdate = true;
  }

  // ---- рабочий стол
  function floorDesk(parent, x, z, lvl, deskIndex, badges) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    parent.add(g);
    const top = box(1.8, 0.08, 0.9, WOOD_M);
    top.position.y = 0.75;
    g.add(top);
    [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]].forEach(([lx, lz]) => {
      const leg = box(0.08, 0.72, 0.08, WOOD_DARK);
      leg.position.set(lx, 0.36, lz);
      g.add(leg);
    });
    const mon = box(0.78, 0.48, 0.05, mat(COL.black, 0.55, 0.25));
    mon.position.set(0, 1.03, -0.28);
    g.add(mon);
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x7fc6ff, emissive: 0x2f7fd0, emissiveIntensity: 0.7, roughness: 0.4 })
    );
    scr.position.set(0, 1.03, -0.25);
    g.add(scr);
    const seat = box(0.5, 0.08, 0.48, mat(COL.chair, 0.85));
    seat.position.set(0, 0.46, 0.9);
    g.add(seat);
    const back = box(0.48, 0.4, 0.07, mat(COL.chair, 0.85));
    back.position.set(0, 0.66, 1.1);
    g.add(back);
    // мелочи на столе
    const kb = box(0.5, 0.02, 0.16, mat(0x2c3440, 0.8));
    kb.position.set(0, 0.8, 0.06);
    g.add(kb);
    const mouse = box(0.07, 0.02, 0.1, mat(0xD7D2C4, 0.9));
    mouse.position.set(0.36, 0.8, 0.04);
    g.add(mouse);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 8), mat(0xF0EFE8, 0.85));
    cup.position.set(-0.62, 0.84, -0.3);
    g.add(cup);
    const papers = box(0.26, 0.015, 0.34, mat(0xF4F1E4, 0.95));
    papers.position.set(0.56, 0.8, 0.06);
    g.add(papers);
    const deskPlant = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), mat(0x4F9A5E, 0.85));
    deskPlant.position.set(-0.76, 0.9, -0.28);
    g.add(deskPlant);
    const deskPot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.08, 8), mat(0xB4654A, 0.85));
    deskPot.position.set(-0.76, 0.82, -0.28);
    g.add(deskPot);
    if (badges) {
      const badge = floorBadge(g, 0, 0, deskIndex);
      drawBadge(badge, 'свободно', '');
      badges.push(badge);
    }
    ob(x, z, 0.9, 0.48, lvl);
  }

  // ---- стеклянная переговорная
  function floorMeetingRoom(parent, lvl, m) {
    const g = new THREE.Group();
    parent.add(g);
    const x0 = m.x - m.w / 2, z0 = m.z - m.d / 2;
    const base = box(m.w, 0.04, m.d, mat(0xE9E3D6, 0.9));
    base.position.set(m.x, 0.02, m.z);
    g.add(base);
    const sides = [
      [m.x - m.w / 2 + 0.03, m.z, 0.06, m.d],
      [m.x + m.w / 2 - 0.03, m.z, 0.06, m.d],
      [m.x, m.z - m.d / 2 + 0.03, m.w, 0.06],
      [m.x, m.z + m.d / 2 - 0.03, m.w, 0.06]
    ];
    sides.forEach(([px, pz, sw, sd]) => {
      const glass = box(sw, 1.95, sd, GLASS_ROOM_M);
      glass.position.set(px, 1.0, pz);
      g.add(glass);
      const top = box(sw + 0.05, 0.06, sd + 0.05, FRAME_M);
      top.position.set(px, 1.98, pz);
      g.add(top);
      const bott = box(sw + 0.05, 0.05, sd + 0.05, FRAME_M);
      bott.position.set(px, 0.05, pz);
      g.add(bott);
    });
    const table = box(m.w - 1.1, 0.07, m.d - 1.3, WOOD_M);
    table.position.set(m.x, 0.73, m.z);
    g.add(table);
    const tx = Math.max(0.6, m.w / 2 - 0.55), tz = Math.max(0.5, m.d / 2 - 0.55);
    [[-tx, 0], [tx, 0]].forEach(([dx, dz]) => {
      [[0, -tz], [0, tz]].forEach(([ex, ez]) => {
        const ch = box(0.42, 0.06, 0.42, mat(0x2A2F36, 0.85));
        ch.position.set(m.x + dx + ex, 0.46, m.z + dz + ez);
        g.add(ch);
        const bk = box(0.42, 0.36, 0.06, mat(0x2A2F36, 0.85));
        bk.position.set(m.x + dx + ex, 0.64, m.z + dz + ez + (ez > 0 ? 0.18 : -0.18));
        g.add(bk);
      });
    });
    const screen = box(1.2, 0.66, 0.04, mat(0x1b1f22, 0.5));
    screen.position.set(m.x, 1.45, z0 + 0.1);
    g.add(screen);
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.58),
      new THREE.MeshStandardMaterial({ color: 0xDCE6E4, emissive: 0xBFD4CF, emissiveIntensity: 0.4, roughness: 0.4 })
    );
    scr.position.set(m.x, 1.45, z0 + 0.13);
    g.add(scr);
    ob(m.x, m.z, m.w / 2 + 0.06, m.d / 2 + 0.06, lvl);
    ZONE_AREAS.push({ lvl: lvl, name: 'Переговорная', x0: x0, x1: m.x + m.w / 2, z0: z0, z1: m.z + m.d / 2 });
  }

  // ---- круглая переговорная капсула
  function floorPod(parent, lvl, p) {
    const g = new THREE.Group();
    parent.add(g);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.05, 8, 28), FRAME_M);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.05, p.z);
    g.add(rim);
    const rim2 = rim.clone();
    rim2.position.y = 1.95;
    g.add(rim2);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 1.9, 32, 1, true), GLASS_ROOM_M);
    wall.position.set(p.x, 1.0, p.z);
    g.add(wall);
    const table = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.45, p.r * 0.45, 0.05, 20), WOOD_M);
    table.position.set(p.x, 0.72, p.z);
    g.add(table);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.72, 10), WOOD_DARK);
    stand.position.set(p.x, 0.36, p.z);
    g.add(stand);
    [-0.55, 0.55].forEach(dx => {
      const ch = box(0.4, 0.32, 0.4, mat(0x2A2F36, 0.85));
      ch.position.set(p.x + dx, 0.16, p.z);
      g.add(ch);
    });
    ob(p.x, p.z, p.r + 0.08, p.r + 0.08, lvl);
    ZONE_AREAS.push({ lvl: lvl, name: 'Капсула', x0: p.x - p.r, x1: p.x + p.r, z0: p.z - p.r, z1: p.z + p.r });
  }

  // ---- лаунж
  function floorLounge(parent, lvl, l) {
    const chairM = mat(COL.chair, 0.95);
    const sofaM = mat(COL.sofa, 0.9);
    const g = new THREE.Group();
    parent.add(g);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 4.2), mat(0xE8E3D7, 0.95));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(l.x, 0.02, l.z + 0.6);
    g.add(rug);
    const sofa = box(3.2, 0.34, 1.0, sofaM);
    sofa.position.set(l.x, 0.38, l.z + 2.2);
    g.add(sofa);
    const sofaBack = box(3.2, 0.66, 0.22, sofaM);
    sofaBack.position.set(l.x, 0.68, l.z + 2.7);
    g.add(sofaBack);
    const table = box(2.2, 0.09, 1.1, WOOD_M);
    table.position.set(l.x, 0.5, l.z);
    g.add(table);
    [[l.x - 2.6, l.z], [l.x + 2.6, l.z]].forEach(([ax, az]) => {
      const ch = box(1.05, 0.32, 1.05, chairM);
      ch.position.set(ax, 0.36, az);
      g.add(ch);
      const bk = box(1.05, 0.48, 0.16, chairM);
      bk.position.set(ax, 0.58, az + 0.44);
      g.add(bk);
    });
    ob(l.x, l.z + 2.2, 1.7, 0.6, lvl);
    ob(l.x, l.z, 1.2, 0.65, lvl);
    ob(l.x - 2.6, l.z, 0.6, 0.6, lvl);
    ob(l.x + 2.6, l.z, 0.6, 0.6, lvl);
    ZONE_AREAS.push({ lvl: lvl, name: 'Зона отдыха', x0: l.x - 3.4, x1: l.x + 3.4, z0: l.z - 1.4, z1: l.z + 3.2 });
  }

  // ---- кухня / кофе-поинт
  function floorKitchen(parent, lvl, c) {
    const g = new THREE.Group();
    parent.add(g);
    const counter = box(2.6, 0.9, 0.7, mat(0xE9E3D6, 0.85));
    counter.position.set(c.x, 0.45, c.z);
    g.add(counter);
    const top = box(2.7, 0.05, 0.78, mat(0xCFC9BC, 0.7));
    top.position.set(c.x, 0.93, c.z);
    g.add(top);
    const mach = box(0.5, 0.55, 0.42, mat(0x2b3038, 0.6, 0.3));
    mach.position.set(c.x + 0.7, 1.23, c.z + 0.02);
    g.add(mach);
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 12), mat(0xE8E5DC, 0.8));
    kettle.position.set(c.x - 0.5, 0.98, c.z);
    g.add(kettle);
    ob(c.x, c.z, 1.36, 0.4, lvl);
    ZONE_AREAS.push({ lvl: lvl, name: 'Кухня', x0: c.x - 1.8, x1: c.x + 1.8, z0: c.z - 1.1, z1: c.z + 1.4 });
  }

  // ---- кирпичная стена с большими окнами
  function floorBrickWall(parent, style) {
    const g = new THREE.Group();
    parent.add(g);
    const brickMat = new THREE.MeshStandardMaterial({ map: brickTexture(style.brick), roughness: 0.95 });
    const wallM = box(25.0, 2.3, 0.14, brickMat);
    wallM.position.set(0, 1.15, -7.02);
    g.add(wallM);
    // большие окна с белыми рамами
    const xs = style.windows === 4 ? [-9.2, -3.1, 3.1, 9.2] : style.windows === 3 ? [-7.8, 0, 7.8] : [-5.6, 5.6];
    xs.forEach((wx, idx) => {
      const frame = box(2.9, 1.85, 0.07, FRAME_M);
      frame.position.set(wx, 1.42, -6.93);
      g.add(frame);
      const inner = box(2.6, 1.6, 0.05, new THREE.MeshStandardMaterial({
        color: 0xBFD8E0, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.05
      }));
      inner.position.set(wx, 1.42, -6.89);
      g.add(inner);
      const vbar = box(0.06, 1.6, 0.06, FRAME_M);
      vbar.position.set(wx, 1.42, -6.86);
      g.add(vbar);
      const hbar = box(2.6, 0.06, 0.06, FRAME_M);
      hbar.position.set(wx, 1.42, -6.86);
      g.add(hbar);
      const sill = box(3.0, 0.07, 0.16, FRAME_M);
      sill.position.set(wx, 0.5, -6.9);
      g.add(sill);
    });
    // вертикальные импосты по бокам
    [-12.6, -10.6, 10.6, 12.6].forEach(sx => {
      const post = box(0.1, 2.25, 0.16, FRAME_M);
      post.position.set(sx, 1.12, -6.98);
      g.add(post);
    });
  }

  // ---- особые предметы отдела

  // дополнительные детали интерьера этажа
  function floorDecor(g, level, style) {
    const accentM = mat(style.accent, 0.85);
    const lightM = mat(0xF2EBDF, 0.8);
    const whiteM = mat(0xF4F1E8, 0.85);

    // мягкий ковёр под рабочими местами
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 11.4), mat(0xEFE8DA, 0.97));
    rug.rotation.x = -Math.PI / 2;
    const colMin = Math.min.apply(null, style.deskCols);
    const colMax = Math.max.apply(null, style.deskCols);
    const rowMin = Math.min.apply(null, style.deskRows);
    const rowMax = Math.max.apply(null, style.deskRows);
    rug.position.set((colMin + colMax) / 2, 0.016, (rowMin + rowMax) / 2);
    rug.scale.set((colMax - colMin + 3.2) / 8.6, (rowMax - rowMin + 3.4) / 11.4, 1);
    g.add(rug);

    // подвесные лампы над столами
    style.deskCols.forEach(x => {
      [style.deskRows[0], style.deskRows[style.deskRows.length - 1]].forEach(z => {
        const cord = box(0.02, 0.55, 0.02, mat(0x8a8f96, 0.6));
        cord.position.set(x, 2.0, z);
        g.add(cord);
        const shade = new THREE.Mesh(
          new THREE.ConeGeometry(0.34, 0.26, 16, 1, true),
          new THREE.MeshStandardMaterial({ color: 0xF2EBDF, emissive: 0xFFD9A8, emissiveIntensity: 0.55, side: THREE.DoubleSide })
        );
        shade.position.set(x, 1.7, z);
        g.add(shade);
      });
    });
    // один общий тёплый свет на этаж
    const roomLight = new THREE.PointLight(0xFFC98A, 0.55, 26, 2);
    roomLight.position.set(-4.0, 2.2, 0);
    g.add(roomLight);

    // лаунж: торшер, книги, часы, плед
    const lx = style.lounge.x, lz = style.lounge.z;
    const lampPole = box(0.05, 1.55, 0.05, mat(0x6E747B, 0.6, 0.3));
    lampPole.position.set(lx - 3.05, 0.82, lz + 1.6);
    g.add(lampPole);
    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.3, 0.32, 16),
      new THREE.MeshStandardMaterial({ color: 0xF2EBDF, emissive: 0xFFD9A8, emissiveIntensity: 0.5 })
    );
    lampShade.position.set(lx - 3.05, 1.66, lz + 1.6);
    g.add(lampShade);
    const lampLight = new THREE.PointLight(0xFFC98A, 0.35, 6, 2);
    lampLight.position.set(lx - 3.05, 1.5, lz + 1.6);
    g.add(lampLight);
    [-0.9, -0.2, 0.5].forEach((off, k) => {
      const book = box(0.34, 0.05, 0.26, mat([0xE0721F, 0x7C9A7A, 0xE7DCC8][k % 3], 0.9));
      book.position.set(lx + 0.15, 0.58 + k * 0.05, lz - 0.1 + off * 0.12);
      g.add(book);
    });
    const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20), mat(0xF4F1E4, 0.7));
    clock.rotation.x = Math.PI / 2;
    clock.position.set(12.85, 1.95, lz + 0.4);
    g.add(clock);
    const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.03, 8, 24), mat(0x2A2F36, 0.6));
    clockRim.position.set(12.85, 1.95, lz + 0.4);
    clockRim.rotation.y = Math.PI / 2;
    g.add(clockRim);
    const plaid = box(0.9, 0.08, 0.7, mat(style.art ? style.art[0] : 0xE7DCC8, 0.95));
    plaid.position.set(lx + 1.1, 0.66, lz + 2.25);
    g.add(plaid);

    // кухня: холодильник, микроволновка, кувшин, стаканы, стойки
    const cx = style.coffee.x, cz = style.coffee.z;
    const fridge = box(0.7, 1.7, 0.62, mat(0xDDE3E6, 0.5, 0.15));
    fridge.position.set(cx + 2.2, 0.85, cz);
    g.add(fridge);
    const fridgeLine = box(0.72, 0.03, 0.64, mat(0xA9B2B8, 0.5, 0.3));
    fridgeLine.position.set(cx + 2.2, 1.18, cz);
    g.add(fridgeLine);
    const micro = box(0.6, 0.36, 0.42, mat(0x2A2F36, 0.6, 0.3));
    micro.position.set(cx - 1.9, 1.18, cz);
    g.add(micro);
    const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.28, 12), mat(0xDCE9EC, 0.3, 0.1));
    jug.position.set(cx - 0.2, 1.1, cz);
    g.add(jug);
    [0xF4F1E4, 0xBFD3E6, 0xE7DCC8].forEach((col, k) => {
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.12, 8), mat(col, 0.6));
      glass.position.set(cx - 0.9 + k * 0.3, 1.03, cz + 0.2);
      g.add(glass);
    });
    [cx - 1.0, cx + 0.2].forEach((sx, k) => {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14), mat(0x2A2F36, 0.8));
      stool.position.set(sx, 0.62, cz + 1.05);
      g.add(stool);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.6, 8), mat(0x8A8F96, 0.5, 0.4));
      leg.position.set(sx, 0.3, cz + 1.05);
      g.add(leg);
    });

    // картины и доски на кирпичной стене между окнами
    const artY = 1.45, artZ = -6.88;
    if (style.key === 'dev') {
      const board = box(2.6, 1.2, 0.05, whiteM);
      board.position.set(-2.0, 1.5, artZ);
      g.add(board);
      for (let i = 0; i < 6; i++) {
        const note = box(0.16, 0.16, 0.01, mat([0xF0C060, 0x7C9A7A, 0xBFD3E6, 0xE0721F][i % 4], 0.9));
        note.position.set(-2.9 + (i % 3) * 0.42, 1.75 - Math.floor(i / 3) * 0.42, artZ + 0.03);
        g.add(note);
      }
    } else if (style.key === 'finance') {
      const board = box(2.2, 1.1, 0.05, whiteM);
      board.position.set(-1.6, 1.5, artZ);
      g.add(board);
    } else if (style.key === 'hr') {
      [[-2.4, 0xB06AC8], [-1.6, 0x7C9A7A]].forEach(([ax, col]) => {
        const fr = box(0.8, 0.6, 0.05, mat(0xD8D2C4, 0.8));
        fr.position.set(ax, artY, artZ);
        g.add(fr);
        const art = box(0.66, 0.46, 0.02, mat(col, 0.85));
        art.position.set(ax, artY, artZ + 0.04);
        g.add(art);
      });
    } else {
      const cols = style.art || [0xE7DCC8, 0xBFD3E6];
      [[-2.6, cols[0]], [-1.8, cols[1 % cols.length]], [-1.0, accentM ? style.accent : cols[0]]].forEach(([ax, col]) => {
        const fr = box(0.62, 0.48, 0.05, mat(0xD8D2C4, 0.8));
        fr.position.set(ax, artY, artZ);
        g.add(fr);
        const art = box(0.5, 0.36, 0.02, mat(col, 0.85));
        art.position.set(ax, artY, artZ + 0.04);
        g.add(art);
      });
    }

    // принтер и сканер в углу
    const px = Math.min.apply(null, style.deskCols) - 2.4;
    const pz = -4.9;
    const printer = box(0.7, 0.5, 0.6, mat(0xD8DDE2, 0.6, 0.15));
    printer.position.set(px, 0.95, pz);
    g.add(printer);
    const printerTop = box(0.72, 0.05, 0.62, mat(0x2A2F36, 0.6, 0.3));
    printerTop.position.set(px, 1.21, pz);
    g.add(printerTop);
    const scanner = box(0.7, 0.12, 0.55, mat(0xE9EDEF, 0.5, 0.1));
    scanner.position.set(px, 0.72, pz - 0.75);
    g.add(scanner);
    const paperTray = box(0.4, 0.08, 0.3, mat(0xF4F1E4, 0.9));
    paperTray.position.set(px + 0.8, 0.9, pz);
    g.add(paperTray);
    ob(px, pz, 0.55, 0.7, level);

    // кулер с водой
    const cooler = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.95, 12), mat(0xDCE9EC, 0.4, 0.05));
    cooler.position.set(px + 1.6, 0.5, pz + 0.2);
    g.add(cooler);
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.4, 12), mat(0x9FD4E4, 0.2, 0.05));
    bottle.position.set(px + 1.6, 1.2, pz + 0.2);
    g.add(bottle);
    ob(px + 1.6, pz + 0.2, 0.25, 0.25, level);

    // доска объявлений
    const notice = box(1.5, 0.95, 0.05, mat(0xC9A45F, 0.85));
    notice.position.set(2.6, 1.5, -6.88);
    g.add(notice);
    [[0, 0xE7DCC8], [0.5, 0xBFD3E6], [-0.5, 0xE0721F]].forEach(([off, col]) => {
      const paperN = box(0.34, 0.3, 0.01, mat(col, 0.95));
      paperN.position.set(2.6 + off, 1.55, -6.84);
      g.add(paperN);
    });

    // телефоны и папки на столах
    style.deskCols.forEach((x, ci) => {
      style.deskRows.forEach((z, ri) => {
        if ((ci + ri) % 2 !== 0) return;
        const phone = box(0.1, 0.03, 0.18, mat(0x2A2F36, 0.6));
        phone.position.set(x + 0.55, 0.81, z - 0.34);
        g.add(phone);
      });
    });

    // дополнительная зелень
    const extraPlants = [
      [Math.min.apply(null, style.deskCols) - 1.5, 4.6, 0.9],
      [Math.max.apply(null, style.deskCols) + 3.4, -4.9, 0.85]
    ];
    extraPlants.forEach(([px, pz, sc]) => plant(px, pz, sc, g));
  }


  // ---- перегородка / стена внутри этажа
  function floorWall(parent, lvl, spec) {
    const g = new THREE.Group();
    parent.add(g);
    const h = spec.h || 2.25;
    const glass = spec.glass;
    const material = glass ? GLASS_ROOM_M : mat(spec.color || 0xE8E4DA, 0.9);
    const body = box(spec.w, h, spec.d, material);
    body.position.set(spec.x, h / 2, spec.z);
    g.add(body);
    const cap = box(spec.w + 0.05, 0.06, spec.d + 0.05, FRAME_M);
    cap.position.set(spec.x, h + 0.03, spec.z);
    g.add(cap);
    if (glass) {
      const bott = box(spec.w + 0.05, 0.06, spec.d + 0.05, FRAME_M);
      bott.position.set(spec.x, 0.04, spec.z);
      g.add(bott);
    }
    ob(spec.x, spec.z, spec.w / 2 + 0.04, spec.d / 2 + 0.04, lvl);
  }

  // ---- стены и перегородки отдела (с проходами)
  function floorWalls(parent, lvl, style) {
    const glass = { glass: true };
    const white = { color: 0xE8E4DA };
    const accent = { color: style.accent };
    const key = style.key;

    if (key === 'legal') {
      // коридор к переговорным: стена с проходом
      floorWall(parent, lvl, { x: 4.2, z: -3.4, w: 0.18, d: 5.2, h: 2.25, ...white });
      floorWall(parent, lvl, { x: 4.2, z: 3.9, w: 0.18, d: 3.6, h: 2.25, ...white });
      floorWall(parent, lvl, { x: 0.6, z: -2.75, w: 7.2, d: 0.18, h: 2.25, ...white });
      floorWall(parent, lvl, { x: -3.6, z: -2.0, w: 0.18, d: 1.6, h: 1.4, ...accent });
    } else if (key === 'dev') {
      // низкие перегородки между рядами столов
      [-7.9, -4.5].forEach(x => {
        floorWall(parent, lvl, { x: x, z: -0.9, w: 0.12, d: 9.2, h: 1.25, color: 0x7C9A7A });
      });
      floorWall(parent, lvl, { x: 4.2, z: -3.4, w: 0.16, d: 5.2, h: 2.25, ...glass });
      floorWall(parent, lvl, { x: 4.2, z: 3.9, w: 0.16, d: 3.6, h: 2.25, ...glass });
      floorWall(parent, lvl, { x: 0.4, z: 5.55, w: 2.4, d: 0.16, h: 2.25, ...white });
    } else if (key === 'marketing') {
      floorWall(parent, lvl, { x: 4.2, z: -3.4, w: 0.18, d: 5.2, h: 2.25, ...accent });
      floorWall(parent, lvl, { x: 4.2, z: 3.9, w: 0.18, d: 3.6, h: 2.25, ...accent });
      floorWall(parent, lvl, { x: -1.0, z: -2.6, w: 0.18, d: 3.4, h: 1.35, color: 0xE0721F });
    } else if (key === 'finance') {
      floorWall(parent, lvl, { x: 4.2, z: -3.4, w: 0.18, d: 5.2, h: 2.25, ...white });
      floorWall(parent, lvl, { x: 4.2, z: 3.9, w: 0.18, d: 3.6, h: 2.25, ...white });
      floorWall(parent, lvl, { x: -0.2, z: -2.9, w: 8.4, d: 0.18, h: 2.25, ...white });
      floorWall(parent, lvl, { x: -4.5, z: -0.4, w: 0.18, d: 2.2, h: 1.3, color: 0x8A8F96 });
    } else if (key === 'design') {
      floorWall(parent, lvl, { x: 4.2, z: -3.4, w: 0.16, d: 5.2, h: 2.25, ...glass });
      floorWall(parent, lvl, { x: 4.2, z: 3.9, w: 0.16, d: 3.6, h: 2.25, ...glass });
      // полустены вокруг студии
      floorWall(parent, lvl, { x: 2.0, z: 1.55, w: 3.6, d: 0.12, h: 1.35, ...accent });
      floorWall(parent, lvl, { x: 2.0, z: 3.75, w: 3.6, d: 0.12, h: 1.35, ...accent });
    } else if (key === 'hr') {
      floorWall(parent, lvl, { x: 4.2, z: -3.4, w: 0.18, d: 5.2, h: 2.25, ...white });
      floorWall(parent, lvl, { x: 4.2, z: 3.9, w: 0.18, d: 3.6, h: 2.25, ...white });
      floorWall(parent, lvl, { x: 1.2, z: -2.9, w: 6.4, d: 0.18, h: 2.25, ...white });
      floorWall(parent, lvl, { x: -1.4, z: 2.0, w: 0.18, d: 3.2, h: 1.4, ...accent });
    }
  }


  // ---- общие предметы на каждом этаже: ТВ, приставка, книжные полки, зелень
  function floorCommonProps(parent, lvl, style) {
    const lx = style.lounge.x, lz = style.lounge.z;

    // медиастена в лаунже: панель, ТВ, консоль, приставка, пуфы
    const mediaWall = box(0.16, 2.2, 3.0, mat(0xE8E4DA, 0.9));
    mediaWall.position.set(12.72, 1.1, lz - 1.1);
    mediaWall.userData.media = lvl;
    parent.add(mediaWall);
    ob(12.72, lz - 1.1, 0.1, 1.5, lvl);

    const tv = box(0.08, 1.05, 1.8, mat(0x1b1f22, 0.5));
    tv.position.set(12.6, 1.5, lz - 1.1);
    parent.add(tv);
    tv.userData.media = lvl;
    const mediaCanvas = document.createElement('canvas');
    mediaCanvas.width = 512;
    mediaCanvas.height = 288;
    const mediaTex = new THREE.CanvasTexture(mediaCanvas);
    mediaTex.encoding = THREE.sRGBEncoding;
    const tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.66, 0.92),
      new THREE.MeshBasicMaterial({ map: mediaTex, side: THREE.DoubleSide })
    );
    tvScreen.position.set(12.54, 1.5, lz - 1.1);
    tvScreen.rotation.y = -Math.PI / 2;
    tvScreen.userData.media = lvl;
    parent.add(tvScreen);
    MEDIA[lvl] = { canvas: mediaCanvas, tex: mediaTex, state: 'ambient' };
    drawMediaScreen(lvl, 'ambient');

    // тумба с приставкой
    const cabinet = box(0.6, 0.55, 2.2, mat(style.key === 'dev' ? 0x2A2F36 : 0xC9A45F, 0.8));
    cabinet.position.set(12.4, 0.28, lz - 1.1);
    cabinet.userData.media = lvl;
    parent.add(cabinet);
    // тумба под ТВ тоже препятствие: иначе агенты заходят/застревают на ней
    ob(12.4, lz - 1.1, 0.34, 1.14, lvl);
    const consoleBox = box(0.42, 0.1, 0.32, mat(0x1B1F22, 0.5));
    consoleBox.position.set(12.35, 0.6, lz - 0.7);
    consoleBox.userData.media = lvl;
    parent.add(consoleBox);
    const consoleLed = box(0.18, 0.02, 0.02, mat(0x5AA9E6, 0.4, 0.1, 0x5AA9E6, 1.0));
    consoleLed.position.set(12.35, 0.66, lz - 0.7);
    parent.add(consoleLed);
    [-0.45, 0.45].forEach(dz => {
      const pad = box(0.1, 0.04, 0.16, mat(0x2A2F36, 0.7));
      pad.position.set(12.35, 0.6, lz - 1.1 + dz);
      parent.add(pad);
    });
    const soundbar = box(0.1, 0.12, 1.2, mat(0x2A2F36, 0.7));
    soundbar.position.set(12.6, 1.0, lz - 1.1);
    parent.add(soundbar);

    // два пуфа перед телевизором
    [lz - 2.5, lz - 3.3].forEach((pz, k) => {
      const puff = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.36, 16), mat([0x7C9A7A, 0xE0721F][k % 2], 0.95));
      puff.position.set(11.4, 0.18, pz);
      parent.add(puff);
      ob(11.4, pz, 0.38, 0.38, lvl);
    });

    // книжные полки у левой стены
    const shelfZ = style.key === 'finance' ? [-4.4, 3.4] : style.key === 'legal' ? [] : [0.6, 3.4];
    shelfZ.forEach(sz => {
      const shelf = box(0.42, 1.95, 1.75, mat(0xC9A45F, 0.8));
      shelf.position.set(-11.45, 0.98, sz);
      parent.add(shelf);
      for (let s = 0; s < 4; s++) {
        const board = box(0.36, 0.04, 1.6, WOOD_DARK);
        board.position.set(-11.42, 0.35 + s * 0.44, sz);
        parent.add(board);
        for (let b = 0; b < 6; b++) {
          const col = [0xBFD3E6, 0xE7DCC8, 0x7C9A7A, 0xB06AC8, 0xE0721F][b % 5];
          const book = box(0.22, 0.26, 0.12, mat(col, 0.9));
          book.position.set(-11.4, 0.5 + s * 0.44, sz - 0.62 + b * 0.23);
          parent.add(book);
        }
      }
      ob(-11.45, sz, 0.3, 0.92, lvl);
    });

    // зелень в разных углах
    const plants = [
      [-11.3, -5.1, 1.0],
      [-11.3, 5.2, 0.9],
      [11.9, -5.2, 0.85],
      [2.4, 5.3, 0.9],
      [5.6, -5.1, 0.8]
    ];
    plants.forEach(([px, pz, sc]) => plant(px, pz, sc, parent));

    // журнальный столик с настолками у медиазоны
    const gameTable = box(0.9, 0.08, 0.6, WOOD_M);
    gameTable.position.set(11.4, 0.4, lz - 4.2);
    parent.add(gameTable);
    [[-0.35, -0.2], [0.35, -0.2], [-0.35, 0.2], [0.35, 0.2]].forEach(([dx, dz]) => {
      const leg = box(0.05, 0.4, 0.05, WOOD_DARK);
      leg.position.set(11.4 + dx, 0.2, lz - 4.2 + dz);
      parent.add(leg);
    });
    [0xE0721F, 0xBFD3E6].forEach((col, k) => {
      const boxGame = box(0.28, 0.06, 0.2, mat(col, 0.9));
      boxGame.position.set(11.4, 0.47, lz - 4.2 + (k ? 0.12 : -0.12));
      parent.add(boxGame);
    });
    ob(11.4, lz - 4.2, 0.5, 0.35, lvl);

    ZONE_AREAS.push({ lvl: lvl, name: 'Медиазона', x0: 10.4, x1: 13.9, z0: lz - 5.8, z1: lz + 2.2 });
  }

  function floorStyleProps(parent, lvl, style) {
    const addShelf = (sx, sz, ry) => {
      const g = new THREE.Group();
      g.position.set(sx, 0, sz);
      g.rotation.y = ry;
      parent.add(g);
      const body = box(1.7, 1.9, 0.4, mat(0xC9A45F, 0.8));
      body.position.y = 0.95;
      g.add(body);
      for (let s = 0; s < 4; s++) {
        const shelf = box(1.55, 0.04, 0.34, WOOD_DARK);
        shelf.position.set(0, 0.35 + s * 0.44, 0.02);
        g.add(shelf);
        for (let b = 0; b < 5; b++) {
          const col = [0xBFD3E6, 0xE7DCC8, 0x7C9A7A, 0xB06AC8][b % 4];
          const book = box(0.2, 0.26, 0.12, mat(col, 0.9));
          book.position.set(-0.55 + b * 0.28, 0.5 + s * 0.44, 0.06);
          g.add(book);
        }
      }
      ob(sx, sz, 0.35, 0.9, lvl);
    };

    const addPanels = cols => {
      cols.forEach((col, k) => {
        const pn = box(0.52, 0.52, 0.05, mat(col, 0.85));
        pn.position.set(-10.0 + k * 0.72, 1.5, -6.9);
        parent.add(pn);
      });
    };

    if (style.key === 'legal') {
      addShelf(-11.3, -4.4, Math.PI / 2);
      addShelf(-11.3, 2.6, Math.PI / 2);
      addPanels([0xBFD3E6, 0xE7DCC8, 0x7C9A7A]);
    } else if (style.key === 'dev') {
      const rack = box(0.9, 1.9, 1.0, mat(0x2A2F36, 0.6, 0.3));
      rack.position.set(11.3, 0.95, 4.6);
      parent.add(rack);
      for (let k = 0; k < 5; k++) {
        const led = box(0.6, 0.05, 0.04, mat(k % 2 ? 0x5AA9E6 : 0x7C9A7A, 0.5, 0.1, k % 2 ? 0x5AA9E6 : 0x7C9A7A, 0.9));
        led.position.set(11.3, 0.5 + k * 0.28, 5.13);
        parent.add(led);
      }
      ob(11.3, 4.6, 0.5, 0.55, lvl);
      addPanels([0x7FC6FF, 0xBFD4CF]);
    } else if (style.key === 'marketing') {
      const cols = [0xE0721F, 0xF0C060, 0x7C9A7A, 0x5AA9E6, 0xB06AC8, 0xE8C79A];
      cols.forEach((col, k) => {
        const pn = box(0.55, 0.55, 0.05, mat(col, 0.85));
        pn.position.set(-10.2 + (k % 3) * 0.7, 1.62 - (k < 3 ? 0 : 0.62), -6.9);
        parent.add(pn);
      });
    } else if (style.key === 'finance') {
      [[-11.3, -0.6], [-11.3, 0.4]].forEach(([sx, sz]) => {
        const cab = box(0.6, 1.3, 1.0, mat(0x8A8F96, 0.8, 0.2));
        cab.position.set(sx, 0.65, sz);
        parent.add(cab);
      });
      ob(-11.3, -0.1, 0.4, 1.2, lvl);
      addPanels([0x7C9A7A, 0xE7DCC8]);
    } else if (style.key === 'design') {
      const table = box(3.4, 0.1, 1.6, WOOD_M);
      table.position.set(1.6, 0.74, 2.6);
      parent.add(table);
      [[-1.4, -0.6], [1.4, -0.6], [-1.4, 0.6], [1.4, 0.6]].forEach(([dx, dz]) => {
        const leg = box(0.1, 0.72, 0.1, WOOD_DARK);
        leg.position.set(1.6 + dx, 0.36, 2.6 + dz);
        parent.add(leg);
      });
      ob(1.6, 2.6, 1.75, 0.85, lvl);
      [0x8F7BF0, 0xF0C060, 0xE0721F, 0x7C9A7A, 0x5AA9E6].forEach((col, k) => {
        const strip = box(0.3, 1.1, 0.05, mat(col, 0.85));
        strip.position.set(-10.0 + k * 0.4, 1.5, -6.9);
        parent.add(strip);
      });
    } else if (style.key === 'hr') {
      addPanels([0xB06AC8, 0x7C9A7A, 0xE7DCC8]);
      [[-11.2, 4.9, 1.0], [-11.2, -5.1, 0.9], [11.6, -5.3, 0.9]].forEach(([px, pz, sc]) => plant(px, pz, sc, parent));
    }
  }


  // ---------------------------------------------------------- зоны концепции
  // Переговорная, две круглые переговорные капсулы, зона отдыха и бар.
  // Препятствия регистрируются один раз — раскладка одинакова на всех этажах.
  const CONCEPT = {
    meet: { x: -1.6, z: -4.35, w: 2.8, d: 2.7 },
    pod1: { x: -1.3, z: 0.2, r: 0.85 },
    pod2: { x: -1.3, z: 2.7, r: 0.85 },
    bar: { x: 10.95, z: 4.7, w: 0.9, d: 2.0 }
  };

  function buildConceptZones(parent) {
    const white = mat(0xEDE9E0, 0.9);
    const glassM = new THREE.MeshStandardMaterial({
      color: 0xd6e9ee, transparent: true, opacity: 0.16, roughness: 0.08, side: THREE.DoubleSide
    });

    // ---- большая стеклянная переговорная
    (function meetRoom() {
      const m = CONCEPT.meet;
      const x0 = m.x - m.w / 2, x1 = m.x + m.w / 2, z0 = m.z - m.d / 2, z1 = m.z + m.d / 2;
      const g = new THREE.Group();
      parent.add(g);
      const floorM = box(m.w, 0.04, m.d, mat(0xE9E3D6, 0.9));
      floorM.position.set(m.x, 0.02, m.z);
      g.add(floorM);
      // стеклянные стены
      [[x0, m.z, 0.05, m.d], [m.x + m.w / 2 - 0.025, m.z, 0.05, m.d]].forEach(([px, pz, sw, sd]) => {
        const glass = box(sw, 1.95, sd, glassM);
        glass.position.set(px, 1.0, pz);
        g.add(glass);
        const top = box(sw + 0.04, 0.06, sd + 0.04, mat(0xD8D2C4, 0.8));
        top.position.set(px, 2.0, pz);
        g.add(top);
      });
      [[m.x, z0, m.w, 0.05], [m.x, z1, m.w, 0.05]].forEach(([px, pz, sw, sd]) => {
        const glass = box(sw, 1.95, sd, glassM);
        glass.position.set(px, 1.0, pz);
        g.add(glass);
        const top = box(sw + 0.04, 0.06, sd + 0.04, mat(0xD8D2C4, 0.8));
        top.position.set(px, 2.0, pz);
        g.add(top);
      });
      // стол и стулья
      const table = box(m.w - 0.6, 0.08, m.d - 0.8, mat(COL.wood, 0.75));
      table.position.set(m.x, 0.74, m.z);
      g.add(table);
      const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      legs.forEach(([sx, sz]) => {
        const leg = box(0.08, 0.72, 0.08, mat(COL.woodDark, 0.85));
        leg.position.set(m.x + sx * (m.w / 2 - 0.4), 0.36, m.z + sz * (m.d / 2 - 0.4));
        g.add(leg);
      });
      [-0.85, 0, 0.85].forEach(dx => {
        const ch = box(0.46, 0.06, 0.46, mat(0x2A2F36, 0.85));
        ch.position.set(m.x + dx, 0.46, m.z + m.d / 2 - 0.45);
        g.add(ch);
        const back = box(0.46, 0.4, 0.06, mat(0x2A2F36, 0.85));
        back.position.set(m.x + dx, 0.66, m.z + m.d / 2 - 0.26);
        g.add(back);
        const ch2 = ch.clone();
        ch2.position.set(m.x + dx, 0.46, m.z - m.d / 2 + 0.45);
        g.add(ch2);
        const back2 = back.clone();
        back2.position.set(m.x + dx, 0.66, m.z - m.d / 2 + 0.26);
        g.add(back2);
      });
      // экран внутри на дальней стене
      const screen = box(1.15, 0.65, 0.05, mat(0x1b1f22, 0.5));
      screen.position.set(m.x + 1.55, 1.45, z0 + 0.06);
      screen.rotation.y = Math.PI / 2;
      g.add(screen);
      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(1.05, 0.57),
        new THREE.MeshStandardMaterial({ color: 0xDCE6E4, emissive: 0xBFD4CF, emissiveIntensity: 0.4, roughness: 0.4 })
      );
      scr.position.set(m.x + 1.59, 1.45, z0 + 0.06);
      scr.rotation.y = Math.PI / 2;
      g.add(scr);
    })();

    // ---- две круглые переговорные капсулы
    [CONCEPT.pod1, CONCEPT.pod2].forEach(pod => {
      const g = new THREE.Group();
      parent.add(g);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(pod.r, 0.045, 8, 28), white);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(pod.x, 0.04, pod.z);
      g.add(rim);
      const rimTop = new THREE.Mesh(new THREE.TorusGeometry(pod.r, 0.04, 8, 28), white);
      rimTop.rotation.x = Math.PI / 2;
      rimTop.position.set(pod.x, 1.95, pod.z);
      g.add(rimTop);
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(pod.r, pod.r, 1.9, 32, 1, true),
        glassM
      );
      wall.position.set(pod.x, 0.98, pod.z);
      g.add(wall);
      const table = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20), mat(0xC9A45F, 0.7));
      table.position.set(pod.x, 0.72, pod.z);
      g.add(table);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.72, 10), mat(0x8A5A33, 0.8));
      stand.position.set(pod.x, 0.36, pod.z);
      g.add(stand);
      [-0.6, 0.6].forEach(dx => {
        const ch = box(0.4, 0.34, 0.4, mat(0xD9621A, 0.85));
        ch.position.set(pod.x + dx, 0.17, pod.z);
        g.add(ch);
      });
    });

    // ---- зона отдыха: пуфы и столик
    [[5.0, 0.4], [5.9, 0.9]].forEach(([px, pz]) => {
      const puff = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.34, 16), mat(0x7C9A7A, 0.95));
      puff.position.set(px, 0.17, pz);
      parent.add(puff);
    });
    const restTable = box(0.9, 0.08, 0.7, mat(COL.wood, 0.8));
    restTable.position.set(5.1, 0.36, 1.45);
    parent.add(restTable);
    [[1.15, 0.3], [1.15, 1.0]].forEach(([lz, off]) => {
      const leg = box(0.06, 0.36, 0.06, mat(COL.woodDark, 0.85));
      leg.position.set(5.1, 0.18, lz + off);
      parent.add(leg);
    });

    // ---- барная стойка с кофемашиной и стульями
    (function barCounter() {
      const b = CONCEPT.bar;
      const counter = box(b.w, 1.05, b.d, mat(0xE9E3D6, 0.85));
      counter.position.set(b.x, 0.52, b.z);
      parent.add(counter);
      const top = box(b.w + 0.08, 0.06, b.d + 0.08, mat(0x2A2F36, 0.7));
      top.position.set(b.x, 1.07, b.z);
      parent.add(top);
      const coffee = box(0.42, 0.5, 0.4, mat(0x2b3038, 0.6, 0.3));
      coffee.position.set(b.x, 1.35, b.z - 0.5);
      parent.add(coffee);
      [0x7C9A7A, 0xE0721F, 0xD8D2C4].forEach((col, k) => {
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.26, 10), mat(col, 0.8));
        bottle.position.set(b.x, 1.22, b.z + 0.2 + k * 0.22);
        parent.add(bottle);
      });
      [b.z - 0.7, b.z, b.z + 0.7].forEach((sz, k) => {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14), mat(0xD9621A, 0.85));
        stool.position.set(b.x - 0.75, 0.62, sz);
        parent.add(stool);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.6, 8), mat(0x8A8F96, 0.5, 0.4));
        leg.position.set(b.x - 0.75, 0.3, sz);
        parent.add(leg);
      });
    })();

    // ---- обеденная зона в кухне: высокие столы со стульями
    [[2.9, -3.6], [4.4, -3.6]].forEach(([tx, tz]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 18), mat(COL.wood, 0.8));
      t.position.set(tx, 1.0, tz);
      parent.add(t);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.0, 10), mat(0x6E747B, 0.6, 0.3));
      stand.position.set(tx, 0.5, tz);
      parent.add(stand);
      [-0.55, 0.55].forEach(dz => {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 14), mat(0x2A2F36, 0.8));
        stool.position.set(tx, 0.6, tz + dz);
        parent.add(stool);
      });
    });
  }



  // кирпичный акцент с большими окнами на первом этаже
  function buildGroundBrickAccent(parent) {
    const g = new THREE.Group();
    parent.add(g);
    const brickMat = new THREE.MeshStandardMaterial({ map: brickTexture(0x8E5A48), roughness: 0.95 });
    const wallM = box(8.6, 2.45, 0.12, brickMat);
    wallM.position.set(-7.6, 1.24, -5.85);
    g.add(wallM);
    [-9.4, -5.8].forEach(wx => {
      const frame = box(2.3, 1.55, 0.06, FRAME_M);
      frame.position.set(wx, 1.35, -5.78);
      g.add(frame);
      const inner = box(2.05, 1.32, 0.04, new THREE.MeshStandardMaterial({
        color: 0xBFD8E0, transparent: true, opacity: 0.5, roughness: 0.15
      }));
      inner.position.set(wx, 1.35, -5.75);
      g.add(inner);
      const vbar = box(0.05, 1.32, 0.05, FRAME_M);
      vbar.position.set(wx, 1.35, -5.72);
      g.add(vbar);
      const hbar = box(2.05, 0.05, 0.05, FRAME_M);
      hbar.position.set(wx, 1.35, -5.72);
      g.add(hbar);
    });
  }

  const FLOOR_LAYOUTS = {
    legal: {
      key: 'legal', name: 'Юристы', accent: 0x5C7FA8, floor: 0xE7E1D3, brick: 0x8E5A48, windows: 3,
      deskCols: [-9.4, -5.8], deskRows: [-4.4, -2.3, -0.2, 1.9],
      rooms: [{ type: 'meet', x: 1.6, z: -4.2, w: 4.0, d: 2.8 }, { type: 'pod', x: 7.2, z: -4.2, r: 1.15 }],
      lounge: { x: 8.6, z: 4.4 }, coffee: { x: 10.6, z: -5.0 }
    },
    dev: {
      key: 'dev', name: 'Разработка', accent: 0x3F8F8A, floor: 0xDFE7E3, brick: 0x6E7B84, windows: 4,
      deskCols: [-9.6, -6.2, -2.8], deskRows: [-4.2, -2.0, 0.2, 2.4],
      rooms: [{ type: 'meet', x: 1.6, z: -4.2, w: 4.0, d: 2.8 }],
      lounge: { x: 8.8, z: 4.4 }, coffee: { x: 10.6, z: -5.0 }
    },
    marketing: {
      key: 'marketing', name: 'Маркетинг', accent: 0xD9732B, floor: 0xF0E3CE, brick: 0xA4633F, windows: 3,
      deskCols: [-9.4, -5.8], deskRows: [-4.2, -2.0, 0.2, 2.2],
      rooms: [{ type: 'pod', x: 1.0, z: -4.4, r: 1.05 }, { type: 'pod', x: 1.0, z: -1.4, r: 1.05 }, { type: 'meet', x: 7.4, z: -4.0, w: 3.6, d: 2.6 }],
      lounge: { x: 8.6, z: 4.2 }, coffee: { x: 10.6, z: -5.0 }
    },
    finance: {
      key: 'finance', name: 'Финансы', accent: 0x6F8A64, floor: 0xE6E9DD, brick: 0x7C6A5A, windows: 2,
      deskCols: [-9.4, -5.8], deskRows: [-4.2, -2.0, 0.2, 2.2],
      rooms: [{ type: 'meet', x: 1.6, z: -4.4, w: 3.4, d: 2.4 }, { type: 'meet', x: 1.4, z: -1.2, w: 2.6, d: 2.2 }],
      lounge: { x: 8.4, z: 4.2 }, coffee: { x: 10.6, z: -5.0 }
    },
    design: {
      key: 'design', name: 'Дизайн', accent: 0x8A6FC0, floor: 0xECE4F0, brick: 0x8A6FA0, windows: 2,
      deskCols: [-9.4, -5.8], deskRows: [-4.4, -2.3, -0.2, 1.9],
      rooms: [{ type: 'pod', x: 7.4, z: -4.4, r: 1.15 }, { type: 'meet', x: 1.4, z: -4.2, w: 3.8, d: 2.6 }],
      lounge: { x: 8.6, z: 4.2 }, coffee: { x: 10.6, z: -5.0 }
    },
    hr: {
      key: 'hr', name: 'HR', accent: 0xA8628F, floor: 0xF1E4EA, brick: 0x9A6478, windows: 3,
      deskCols: [-9.4, -5.8], deskRows: [-4.2, -2.0, 0.2, 2.2],
      rooms: [{ type: 'meet', x: 4.4, z: -4.4, w: 3.2, d: 2.4 }, { type: 'meet', x: 4.4, z: -1.3, w: 2.8, d: 2.2 }],
      lounge: { x: 8.8, z: 3.2 }, coffee: { x: 10.6, z: -5.0 }
    }
  };

  const FLOOR_STYLE_KEYS = Object.keys(FLOOR_LAYOUTS);

  function styleIndexOf(styleKey) {
    const idx = FLOOR_STYLE_KEYS.indexOf(String(styleKey || ''));
    return idx >= 0 ? idx : -1;
  }

  // пересобрать этаж под выбранный стиль отдела
  function buildFloorByStyle(level, styleKey) {
    let idx = styleIndexOf(styleKey);
    if (idx < 0) idx = (level - 1) % FLOOR_STYLE_KEYS.length;
    // снять препятствия и зоны этого этажа
    for (let i = OBST.length - 1; i >= 0; i--) {
      if (OBST[i].lvl === level) OBST.splice(i, 1);
    }
    navGrids.delete(level);
    for (let i = ZONE_AREAS.length - 1; i >= 0; i--) {
      if (ZONE_AREAS[i].lvl === level) ZONE_AREAS.splice(i, 1);
    }
    const old = FLOOR_GROUPS[level - 1];
    if (old) {
      old.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      if (old.parent) old.parent.remove(old);
    }
    const built = buildFloor(level, idx);
    built.group.userData.style = FLOOR_STYLE_KEYS[idx];
    built.group.visible = false;
    FLOOR_GROUPS[level - 1] = built.group;
    ZONES[level] = Object.assign({
      index: level,
      name: built.style.name,
      root: built.group,
      y: level * FLOOR_H
    }, built.anchors);
    return built.group;
  }

  function buildFloor(level, styleIndex) {
    const style = FLOOR_LAYOUTS[Object.keys(FLOOR_LAYOUTS)[styleIndex % 6]];
    const g = new THREE.Group();
    g.position.y = level * FLOOR_H;
    g.visible = false;
    g.userData.level = level;
    scene.add(g);

    const white = mat(0xDBD6CA, 0.95);

    // плита
    (function slab() {
      const r = 3.2, w = 26.6, d = 14.6;
      const s = new THREE.Shape();
      s.moveTo(-w / 2 + r, -d / 2);
      s.lineTo(w / 2 - r, -d / 2);
      s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
      s.lineTo(w / 2, d / 2 - r);
      s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
      s.lineTo(-w / 2 + r, d / 2);
      s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
      s.lineTo(-w / 2, -d / 2 + r);
      s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: false });
      const slabMesh = new THREE.Mesh(geo, mat(0xCBC4B7, 0.95));
      slabMesh.rotation.x = -Math.PI / 2;
      slabMesh.position.y = -0.26;
      slabMesh.receiveShadow = true;
      g.add(slabMesh);

      const floorM = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.9, d - 0.9), mat(style.floor, 0.92));
      floorM.rotation.x = -Math.PI / 2;
      floorM.position.y = 0.012;
      floorM.receiveShadow = true;
      g.add(floorM);

      [d / 2 - 0.05, -d / 2 + 0.05].forEach(pz => {
        const trim = box(w - 0.7, 0.16, 0.12, mat(style.accent, 0.8));
        trim.position.set(0, -0.1, pz);
        g.add(trim);
      });
    })();

    // боковые стеклянные стены + окна на кирпичной
    (function shell() {
      const H = 0.8, GH = 1.5;
      [[-13.1, 0.16, 14.2, 0.05, 14.2], [13.1, 0.16, 14.2, 0.05, 14.2]].forEach(
        ([px, wallW, wallD, glassW, glassD]) => {
          const wallM = box(wallW, H, wallD, white);
          wallM.position.set(px, H / 2, 0);
          g.add(wallM);
          const glass = box(glassW, GH, glassD, GLASS_ROOM_M);
          glass.position.set(px, H + GH / 2, 0);
          g.add(glass);
          const top = box(glassW + 0.05, 0.06, glassD, FRAME_M);
          top.position.set(px, H + GH, 0);
          g.add(top);
          // импосты как у больших окон
          [-5.2, -2.6, 0, 2.6, 5.2].forEach(zz => {
            const bar = box(0.06, GH, 0.06, FRAME_M);
            bar.position.set(px, H + GH / 2, zz);
            g.add(bar);
          });
        });
      // передняя сторона: низкий парапет + стекло
      [[0, 7.1, 26.4, 0.16, 26.4, 0.05]].forEach(([px, pz, wallW, wallD, glassW, glassD]) => {
        const wallM = box(wallW, H, wallD, white);
        wallM.position.set(px, H / 2, pz);
        g.add(wallM);
        const glass = box(glassW, GH, glassD, GLASS_ROOM_M);
        glass.position.set(px, H + GH / 2, pz);
        g.add(glass);
        const top = box(glassW, 0.06, glassD + 0.05, FRAME_M);
        top.position.set(px, H + GH, pz);
        g.add(top);
      });
    })();

    floorBrickWall(g, style);

    // рабочая зона
    const deskBadges = [];
    let deskNo = 0;
    style.deskCols.forEach(x => style.deskRows.forEach(z => {
      floorDesk(g, x, z, level, deskNo++, deskBadges);
    }));
    // переговорные
    style.rooms.forEach(rm => {
      if (rm.type === 'meet') floorMeetingRoom(g, level, rm);
      else floorPod(g, level, rm);
    });
    floorLounge(g, level, style.lounge);
    floorKitchen(g, level, style.coffee);
    floorStyleProps(g, level, style);
    floorWalls(g, level, style);
    floorCommonProps(g, level, style);
    floorDecor(g, level, style);

    ZONE_AREAS.push({ lvl: level, name: 'Рабочая зона', x0: -12.2, x1: Math.max(...style.deskCols) + 2.2, z0: -5.8, z1: 5.8 });

    const sign = makeFloorSign(level, style.name);
    sign.position.set(0, 1.35, 7.02);
    g.add(sign);

    // якоря для агентов
    const seats = [];
    style.deskCols.forEach(x => style.deskRows.forEach(z => seats.push({ x: x, z: z + 1.05 })));
    const anchors = {
      badges: deskBadges,
      seats: seats,
      coffee: { x: style.coffee.x - 0.9, z: style.coffee.z + 0.9 },
      sofa: [{ x: style.lounge.x - 1.2, z: style.lounge.z + 2.2 }, { x: style.lounge.x + 1.2, z: style.lounge.z + 2.2 }],
      shelves: [{ x: Math.min(...style.deskCols) - 1.4, z: 0 }],
      media: { x: 11.4, z: style.lounge.z - 2.9 },
      chat: [{ x: -2.0, z: 3.2 }, { x: -2.0, z: 1.6 }],
      wander: [{ x: -2.4, z: 1.2 }, { x: 0.6, z: 3.8 }, { x: 0.4, z: -0.8 }, { x: 5.6, z: 5.2 }],
      center: { x: -2.0, z: 0 }
    };
    return { group: g, anchors: anchors, style: style };
  }

    if (BUILDING) {
    // до 16 отдельных этажей-офисов; остальные строятся по требованию (лениво)
    for (let lvl = 1; lvl <= 16; lvl++) {
      FLOOR_GROUPS.push(null);
      if (lvl === 1) buildFloorByStyle(lvl, FLOOR_STYLE_KEYS[(lvl - 1) % FLOOR_STYLE_KEYS.length]);
    }
  }

  // -------------------------------------------------------------------- agents
  const TEAM_CFG = [
    { name: 'Архитектор', role: 'архитектура и технические решения', shirt: 0x4cc9b0, pants: 0x2e3f56, hair: 0x1b1b1f, skin: 0xe8b999 },
    { name: 'Кодер', role: 'разработка и рефакторинг', shirt: 0xef6f6c, pants: 0x2b3240, hair: 0x2a2118, skin: 0xf0c9a8 },
    { name: 'Аналитик', role: 'анализ данных и метрики', shirt: 0x8f7bf0, pants: 0x31384a, hair: 0xd6d6e0, skin: 0xe6b48f },
    { name: 'Ревьюер', role: 'код-ревью и качество', shirt: 0x5aa9e6, pants: 0x2a3140, hair: 0x8a5a2b, skin: 0xf2cba6 },
    { name: 'Тестировщик', role: 'тесты и проверка гипотез', shirt: 0xf0b357, pants: 0x3a3040, hair: 0x2b2b2b, skin: 0xd9a37a },
    { name: 'DevOps', role: 'инфраструктура и деплой', shirt: 0x6fcf97, pants: 0x27403a, hair: 0x3a2b1f, skin: 0xe0b48c },
    { name: 'Дизайнер', role: 'интерфейсы и визуал', shirt: 0xe57fd0, pants: 0x3a2740, hair: 0x1f1f24, skin: 0xf0c9a8 },
    { name: 'Дата-инженер', role: 'данные и пайплайны', shirt: 0x58c8d6, pants: 0x263a44, hair: 0x4a3520, skin: 0xe6b48f },
    { name: 'Техписатель', role: 'документация и тексты', shirt: 0xc9a227, pants: 0x3a3520, hair: 0x2b2b2b, skin: 0xf2cba6 },
    { name: 'Секьюрити', role: 'безопасность и аудит', shirt: 0xef8b5a, pants: 0x40291f, hair: 0x1b1b1f, skin: 0xd9a37a }
  ];

  function makeLabel(name, color) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 160;
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(1.95, 0.61, 1);
    sprite.renderOrder = 20;

    let curName = name, curColor = color, curStatus = 'думает';

    function draw(status) {
      if (status !== undefined) curStatus = status;
      ctx.clearRect(0, 0, 512, 160);
      ctx.fillStyle = 'rgba(12,17,26,0.86)';
      const r = 34;
      ctx.beginPath();
      ctx.moveTo(16 + r, 18);
      ctx.arcTo(496, 18, 496, 142, r);
      ctx.arcTo(496, 142, 16, 142, r);
      ctx.arcTo(16, 142, 16, 18, r);
      ctx.arcTo(16, 18, 496, 18, r);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 3; ctx.stroke();

      ctx.fillStyle = '#' + curColor.toString(16).padStart(6, '0');
      ctx.beginPath(); ctx.arc(60, 62, 12, 0, Math.PI * 2); ctx.fill();

      ctx.font = '600 30px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#9fb0c6';
      ctx.fillText(curName, 86, 73);

      ctx.font = '600 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(curStatus, 46, 126);
      tex.needsUpdate = true;
    }
    return {
      sprite, draw,
      setName(n) { curName = n; draw(); },
      setColor(c) { curColor = c; draw(); }
    };
  }

  function limb(r, h, material) {
    const pivot = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, h, 8), material);
    m.position.y = -h / 2;
    m.castShadow = true; m.receiveShadow = true;
    pivot.add(m);
    return pivot;
  }

  buildConceptZones(room);
  buildGroundBrickAccent(room);
  ZONE_AREAS.push(
    { lvl: 0, name: 'Рабочая зона', x0: -12.2, x1: 2, z0: -5.8, z1: 5.8 },
    { lvl: 0, name: 'Кухня', x0: 2, x1: 12.2, z0: -5.8, z1: -1 },
    { lvl: 0, name: 'Зона отдыха', x0: 2, x1: 12.2, z0: -1, z1: 5.8 },
    { lvl: 0, name: 'Бар', x0: CONCEPT.bar.x - 0.7, x1: CONCEPT.bar.x + 0.7, z0: CONCEPT.bar.z - 1.2, z1: CONCEPT.bar.z + 1.2 },
    { lvl: 0, name: 'Переговорная', x0: CONCEPT.meet.x - CONCEPT.meet.w / 2, x1: CONCEPT.meet.x + CONCEPT.meet.w / 2,
      z0: CONCEPT.meet.z - CONCEPT.meet.d / 2, z1: CONCEPT.meet.z + CONCEPT.meet.d / 2 },
    { lvl: 0, name: 'Капсула', x0: CONCEPT.pod1.x - CONCEPT.pod1.r, x1: CONCEPT.pod1.x + CONCEPT.pod1.r,
      z0: CONCEPT.pod1.z - CONCEPT.pod1.r, z1: CONCEPT.pod1.z + CONCEPT.pod1.r },
    { lvl: 0, name: 'Капсула', x0: CONCEPT.pod2.x - CONCEPT.pod2.r, x1: CONCEPT.pod2.x + CONCEPT.pod2.r,
      z0: CONCEPT.pod2.z - CONCEPT.pod2.r, z1: CONCEPT.pod2.z + CONCEPT.pod2.r }
  );

  // --------------------------------------------------------------- навигация


  (function registerObstacles() {
    // зоны концепции
    ob(CONCEPT.meet.x, CONCEPT.meet.z, CONCEPT.meet.w / 2 + 0.05, CONCEPT.meet.d / 2 + 0.05);
    ob(CONCEPT.pod1.x, CONCEPT.pod1.z, CONCEPT.pod1.r + 0.1, CONCEPT.pod1.r + 0.1);
    ob(CONCEPT.pod2.x, CONCEPT.pod2.z, CONCEPT.pod2.r + 0.1, CONCEPT.pod2.r + 0.1);
    ob(CONCEPT.bar.x, CONCEPT.bar.z, CONCEPT.bar.w / 2 + 0.1, CONCEPT.bar.d / 2 + 0.1);
    ob(5.5, 0.9, 0.8, 0.8);
    desks.forEach(d => ob(d.x, d.z, 1.05, 0.45));
    [-4.4, -2.6, 3.9].forEach(z => ob(-11.55, z, 0.22, 0.95));
    ob(5.9, -5.35, 2.6, 0.36);
    ob(10.6, -5.2, 0.42, 0.35);
    ob(3.5, -5.3, 0.52, 0.33);
    ob(9.7, -1.7, 0.24, 0.24);
    ob(1.5, -1.2, 0.26, 0.24);
    ob(0.5, -2.8, 0.37, 0.29);
    ob(1.3, 4.0, 0.12, 0.12);
    ob(7.4, 5.1, 1.6, 0.55);
    ob(4.5, 2.6, 0.6, 0.6);
    ob(10.3, 2.6, 0.6, 0.6);
    ob(7.4, 2.4, 1.25, 0.62);
    ob(5.4, 4.6, 0.42, 0.42);
    ob(4.9, 4.9, 0.28, 0.28);
    // стены и перегородки
    ob(-7.35, -6, 4.85, 0.16); ob(6.15, -6, 6.05, 0.16);
    ob(-7.35, 6, 4.85, 0.16); ob(6.15, 6, 6.05, 0.16);
    ob(-12, 3.65, 0.16, 2.35); ob(-12, -3.65, 0.16, 2.35);
    ob(12, -3.75, 0.16, 2.5); ob(12, 3.75, 0.16, 2.5);
    ob(2, -3.5, 0.16, 2.6); ob(2, 4.0, 0.16, 2.1);
    ob(3.6, -1, 1.7, 0.16); ob(9.4, -1, 2.7, 0.16);
  })();


  // ==================================================== современный офис (v2)
  // Светлый офис: округлый подиум, белые рамы, стеклянная переговорка,
  // оранжевые диваны, тиловые кресла, зелень и подвесные лампы.
  // Включается только если MODERN — классический офис остаётся как был.
  function buildModernOffice() {
    (function plinth() {
      const r = 3.4, w = 27.2, d = 15.6;
      const s = new THREE.Shape();
      s.moveTo(-w / 2 + r, -d / 2);
      s.lineTo(w / 2 - r, -d / 2);
      s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
      s.lineTo(w / 2, d / 2 - r);
      s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
      s.lineTo(-w / 2 + r, d / 2);
      s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
      s.lineTo(-w / 2, -d / 2 + r);
      s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: false });
      const plinthMesh = new THREE.Mesh(geo, mat(0xE7E1D3, 0.95));
      plinthMesh.rotation.x = -Math.PI / 2;
      plinthMesh.position.y = -0.30;
      plinthMesh.receiveShadow = true;
      room.add(plinthMesh);

      recolor(0x121a26, 0xDDD6C7);   // основание диорамы → светлый камень
      recolor(0x39465a, 0xD8D2C4);   // рамы стекла → белые
      recolor(0x5b6b7d, 0xE9E3D6);   // кухонные шкафы → светлые
      recolor(0xc4685a, 0xD4550F);   // диван: оранжевая спинка
      recolor(0xe8a396, 0xE07C36);   // диван: подушки
      recolor(0x3f6f9e, 0x4E7F86);   // кресла → тил
      recolor(0x355e86, 0x3E6D74);
      recolor(0x4d80b0, 0x5C9096);
    })();

    // единый светлый дубовый пол: закрывает старые текстуры и синий ковёр
    (function lightFloor() {
      const oakTex = canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = '#D9BA8C';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) {
          g.fillStyle = i % 2 ? '#D2B177' : '#E1C69B';
          g.fillRect(0, i * (h / 8), w, h / 8);
          g.strokeStyle = 'rgba(122, 92, 56, 0.16)';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(0, i * (h / 8));
          g.lineTo(w, i * (h / 8));
          g.stroke();
        }
      }, 9, 5);
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(23.7, 11.7),
        new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.9 })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0.03, 0);
      m.receiveShadow = true;
      room.add(m);
    })();

    // светлый ковёр в лаунже поверх прежнего синего
    (function loungeRug() {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(7.2, 4.6),
        new THREE.MeshStandardMaterial({ color: 0xE8E3D7, roughness: 0.96 })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(7.4, 0.045, 2.5);
      m.receiveShadow = true;
      room.add(m);
    })();

    // медиастена в лаунже + рамки на стене
    (function mediaWall() {
      const g = new THREE.Group();
      room.add(g);
      const tv = box(2.45, 1.4, 0.08, mat(0x1b1f22, 0.5));
      tv.position.set(11.86, 1.62, 4.4);
      tv.rotation.y = -Math.PI / 2;
      g.add(tv);
      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(2.3, 1.26),
        new THREE.MeshStandardMaterial({ color: 0xDCE6E4, emissive: 0xBFD4CF, emissiveIntensity: 0.45, roughness: 0.35 })
      );
      scr.position.set(11.8, 1.62, 4.4);
      scr.rotation.y = -Math.PI / 2;
      g.add(scr);
      const console2 = box(0.42, 0.42, 2.2, mat(0xC79B66, 0.75));
      console2.position.set(11.72, 0.22, 4.4);
      g.add(console2);
      ob(11.72, 4.4, 0.35, 1.2);
      [[-10.6, 0xE0721F], [-3.6, 0x4E7F86]].forEach(([fx, tint]) => {
        const fr = box(0.9, 1.2, 0.05, mat(0xD8D2C4, 0.75));
        fr.position.set(fx, 1.75, -5.8);
        g.add(fr);
        const art = box(0.74, 1.04, 0.02, mat(tint, 0.8));
        art.position.set(fx, 1.75, -5.76);
        g.add(art);
      });
    })();

    // подвесные лампы над столами
    [[-9, -2.4], [-9, 2.4], [-4.2, 0]].forEach(([lx, lz]) => {
      const g = new THREE.Group();
      room.add(g);
      const cord = box(0.02, 0.7, 0.02, mat(0x8a8f96, 0.6));
      cord.position.set(lx, 2.4, lz);
      g.add(cord);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.38, 0.3, 18, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xF2EBDF, emissive: 0xFFD9A8, emissiveIntensity: 0.5, side: THREE.DoubleSide })
      );
      shade.position.set(lx, 1.98, lz);
      g.add(shade);
      const light = new THREE.PointLight(0xFFC98A, 0.42, 8, 2);
      light.position.set(lx, 1.9, lz);
      g.add(light);
    });

    // зелень по периметру
    [[-11.2, -5.3, 1.15], [-11.2, 5.2, 1.0], [11.2, 5.3, 1.2],
     [2.7, -5.3, 0.9], [-2.2, 5.4, 0.95], [11.1, -0.3, 1.05]].forEach(([px, pz, sc]) => {
      plant(px, pz, sc, room);
      ob(px, pz, 0.42, 0.42);
    });

    // пуфы в лаунже
    [[8.9, 1.4], [9.9, 1.8]].forEach(([px, pz]) => {
      const puff = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.36, 18), mat(0xE0721F, 0.9));
      puff.position.set(px, 0.18, pz);
      puff.castShadow = true;
      puff.receiveShadow = true;
      room.add(puff);
      ob(px, pz, 0.4, 0.4);
    });
  }


  if (MODERN) buildModernOffice();

  const NAV = { cell: 0.3, x0: -34, x1: 34, z0: -18, z1: 18 };
  const NAV_W = Math.ceil((NAV.x1 - NAV.x0) / NAV.cell);
  const NAV_H = Math.ceil((NAV.z1 - NAV.z0) / NAV.cell);
  const AGENT_R = 0.22;
  const NAV_PAD = 0.22;

  // сетка проходимости строится отдельно для каждого этажа
  function buildNavFor(level) {
    const c = NAV.cell;
    const grid = new Uint8Array(NAV_W * NAV_H);
    const obs = [];
    for (let k = 0; k < OBST.length; k++) {
      if ((OBST[k].lvl || 0) === level) obs.push(OBST[k]);
    }
    for (let ix = 0; ix < NAV_W; ix++) {
      const x = NAV.x0 + (ix + 0.5) * c;
      for (let iz = 0; iz < NAV_H; iz++) {
        const z = NAV.z0 + (iz + 0.5) * c;
        let blocked = 0;
        for (let k = 0; k < obs.length; k++) {
          const o = obs[k];
          if (Math.abs(x - o.x) < o.hx + NAV_PAD && Math.abs(z - o.z) < o.hz + NAV_PAD) { blocked = 1; break; }
        }
        grid[iz * NAV_W + ix] = blocked;
      }
    }
    navGrids.set(level, grid);
    return grid;
  }

  function navGridFor(level) {
    const l = level || 0;
    return navGrids.has(l) ? navGrids.get(l) : buildNavFor(l);
  }

  const navIndex = (x, z) => {
    const ix = Math.floor((x - NAV.x0) / NAV.cell);
    const iz = Math.floor((z - NAV.z0) / NAV.cell);
    if (ix < 0 || iz < 0 || ix >= NAV_W || iz >= NAV_H) return -1;
    return iz * NAV_W + ix;
  };
  const navFree = (i, level) => i >= 0 && navGridFor(level)[i] === 0;

  function nearestFree(i, level) {
    if (navFree(i, level)) return i;
    const ix0 = i % NAV_W, iz0 = (i / NAV_W) | 0;
    for (let r = 1; r <= 6; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const j = (iz0 + dz) * NAV_W + (ix0 + dx);
          if (navFree(j, level)) return j;
        }
      }
    }
    return -1;
  }

  function lineFree(x1, z1, x2, z2, level) {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(dist / 0.25));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (blockedAt(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, level)) return false;
    }
    return true;
  }

  // ближайшая свободная точка возле цели: агенты не пытаются войти в мебель
  function freeSpotNear(x, z, radius, level) {
    if (!blockedAt(x, z, level)) return { x: x, z: z };
    const step = 0.35;
    const rMax = radius || 1.6;
    let best = null;
    let bestD = Infinity;
    for (let r = step; r <= rMax; r += step) {
      const n = Math.max(8, Math.round(r * 18));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (blockedAt(px, pz, level)) continue;
        const d = Math.hypot(px - x, pz - z);
        if (d < bestD) { bestD = d; best = { x: px, z: pz }; }
      }
      if (best) return best;
    }
    return { x: x, z: z };
  }

  function findPath(sx, sz, tx, tz, level) {
    navGridFor(level);
    let start = nearestFree(navIndex(sx, sz), level);
    let goal = nearestFree(navIndex(tx, tz), level);
    if (start < 0 || goal < 0) return null;
    // если цель оказалась по другую сторону стены — считаем её недостижимой
    const goalX = NAV.x0 + ((goal % NAV_W) + 0.5) * NAV.cell;
    const goalZ = NAV.z0 + (((goal / NAV_W) | 0) + 0.5) * NAV.cell;
    if (Math.hypot(goalX - tx, goalZ - tz) > 0.6) return null;
    if (start === goal) return [{ x: tx, z: tz }];

    const gScore = new Map([[start, 0]]);
    const fScore = new Map([[start, 0]]);
    const came = new Map();
    const closed = new Set();
    const open = [start];

    const heuristic = i => {
      const ax = i % NAV_W, az = (i / NAV_W) | 0;
      const bx = goal % NAV_W, bz = (goal / NAV_W) | 0;
      return Math.hypot(ax - bx, az - bz);
    };
    fScore.set(start, heuristic(start));

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

    while (open.length) {
      let best = 0;
      for (let k = 1; k < open.length; k++) {
        if ((fScore.get(open[k]) || Infinity) < (fScore.get(open[best]) || Infinity)) best = k;
      }
      const cur = open.splice(best, 1)[0];
      if (cur === goal) {
        const cells = [cur];
        let node = cur;
        while (came.has(node)) { node = came.get(node); cells.push(node); }
        cells.reverse();
        const pts = cells.map(i => ({
          x: NAV.x0 + ((i % NAV_W) + 0.5) * NAV.cell,
          z: NAV.z0 + (((i / NAV_W) | 0) + 0.5) * NAV.cell
        }));
        const out = [];
        let anchorX = sx, anchorZ = sz;
        for (let k = 0; k < pts.length; k++) {
          const isLast = k === pts.length - 1;
          if (isLast || !lineFree(anchorX, anchorZ, pts[k + 1].x, pts[k + 1].z, level)) {
            out.push(pts[k]);
            anchorX = pts[k].x; anchorZ = pts[k].z;
          }
        }
        out.push({ x: tx, z: tz });
        return out;
      }
      closed.add(cur);
      const cx = cur % NAV_W, cz = (cur / NAV_W) | 0;

      for (let d = 0; d < dirs.length; d++) {
        const nx = cx + dirs[d][0], nz = cz + dirs[d][1];
        if (nx < 0 || nz < 0 || nx >= NAV_W || nz >= NAV_H) continue;
        const ni = nz * NAV_W + nx;
        if (!navFree(ni, level) || closed.has(ni)) continue;
        if (dirs[d][0] !== 0 && dirs[d][1] !== 0) {
          if (!navFree(cz * NAV_W + nx, level) || !navFree(nz * NAV_W + cx, level)) continue;
        }
        const step = dirs[d][0] !== 0 && dirs[d][1] !== 0 ? 1.414 : 1;
        const tentative = (gScore.get(cur) || 0) + step;
        if (tentative < (gScore.get(ni) || Infinity)) {
          came.set(ni, cur);
          gScore.set(ni, tentative);
          fScore.set(ni, tentative + heuristic(ni));
          if (!open.includes(ni)) open.push(ni);
        }
      }
    }
    return null;
  }

  function blockedAt(x, z, level) {
    const l = level || 0;
    for (let i = 0; i < OBST.length; i++) {
      const o = OBST[i];
      if ((o.lvl || 0) !== l) continue;
      if (Math.abs(x - o.x) < o.hx + AGENT_R && Math.abs(z - o.z) < o.hz + AGENT_R) return true;
    }
    return false;
  }
  function rotateDir(dx, dz, a) {
    const cs = Math.cos(a), sn = Math.sin(a);
    return [dx * cs - dz * sn, dx * sn + dz * cs];
  }

  // лёгкая тканевая текстура для одежды
  const FABRIC_TEX = (() => {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 4) {
      g.fillStyle = 'rgba(160,160,160,0.055)';
      g.fillRect(i, 0, 1, 64);
      g.fillRect(0, i, 64, 1);
    }
    for (let i = 0; i < 140; i++) {
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(Math.random() * 64, Math.random() * 64, 2, 1);
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 4);
    t.encoding = THREE.sRGBEncoding;
    return t;
  })();

  class Agent {
    constructor(cfg, index) {
      this.cfg = cfg;
      this.index = index;
      this.level = cfg.zone || 0;
      this.root = new THREE.Group();
      this.root.position.set(-6, 0, 0);
      this.root.userData.level = cfg.zone || 0;
      this.root.userData.agent = index;
      scene.add(this.root);

      const shirt = new THREE.MeshStandardMaterial({ color: cfg.shirt, roughness: 0.92, map: FABRIC_TEX });
      this.shirtMat = shirt;
      const shirtDark = new THREE.MeshStandardMaterial({
        color: new THREE.Color(cfg.shirt).multiplyScalar(0.82), roughness: 0.94, map: FABRIC_TEX
      });
      const pants = mat(cfg.pants, 0.9);
      const skin = mat(cfg.skin, 0.72);
      const hairM = mat(cfg.hair, 0.92);
      const shoe = mat(0x22262c, 0.8);
      const idx = (typeof index === 'number') ? index : 0;

      this.heightScale = 0.94 + (idx % 5) * 0.03;
      this.buildScale = 0.95 + ((idx * 7) % 5) * 0.025;

      this.body = new THREE.Group();
      this.body.scale.set(this.buildScale, this.heightScale, this.buildScale);
      this.root.add(this.body);

      // контактная тень под ногами
      (function contactShadow(agent) {
        const cv = document.createElement('canvas');
        cv.width = 64; cv.height = 64;
        const g = cv.getContext('2d');
        const grd = g.createRadialGradient(32, 32, 4, 32, 32, 30);
        grd.addColorStop(0, 'rgba(0,0,0,0.42)');
        grd.addColorStop(0.6, 'rgba(0,0,0,0.18)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        const tex = new THREE.CanvasTexture(cv);
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(0.62, 0.42),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
        );
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.015;
        agent.root.add(m);
      })(this);

      // таз
      this.hips = new THREE.Group();
      this.hips.position.y = 0.84;
      this.body.add(this.hips);

      // ---- ноги: бедро → колено → стопа
      const makeLeg = (side) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.115, 0, 0);
        const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.26, 4, 8), pants);
        thigh.position.y = -0.2;
        thigh.castShadow = true;
        hip.add(thigh);
        const knee = new THREE.Group();
        knee.position.y = -0.41;
        hip.add(knee);
        const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.26, 4, 8), pants);
        shin.position.y = -0.195;
        shin.castShadow = true;
        knee.add(shin);
        const ankle = new THREE.Group();
        ankle.position.y = -0.41;
        knee.add(ankle);
        const foot = box(0.13, 0.07, 0.25, shoe);
        foot.position.set(0, 0.04, 0.055);
        foot.castShadow = true;
        ankle.add(foot);
        const sole = box(0.14, 0.025, 0.27, mat(0x15181c, 0.9));
        sole.position.set(0, 0.012, 0.055);
        ankle.add(sole);
        return { hip, knee, ankle };
      };
      const legL = makeLeg(-1), legR = makeLeg(1);
      this.hips.add(legL.hip, legR.hip);
      this.thighL = legL.hip; this.kneeL = legL.knee; this.ankleL = legL.ankle;
      this.thighR = legR.hip; this.kneeR = legR.knee; this.ankleR = legR.ankle;
      this.legL = this.thighL; this.legR = this.thighR;

      // ---- торс
      this.spine = new THREE.Group();
      this.hips.add(this.spine);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.28, 5, 12), shirt);
      torso.position.y = 0.27;
      torso.castShadow = true;
      torso.receiveShadow = true;
      this.spine.add(torso);
      this.torso = torso;
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.06, 14), mat(0x2b3038, 0.8));
      belt.position.y = 0.02;
      this.spine.add(belt);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.06, 12, 1, true), shirtDark);
      collar.position.y = 0.47;
      this.spine.add(collar);

      // ---- руки: плечо → локоть → кисть
      const makeArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.235, 0.44, 0);
        shoulder.rotation.z = side * 0.06;
        const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), shirt);
        deltoid.position.y = -0.022;
        deltoid.scale.set(1, 0.85, 0.95);
        deltoid.castShadow = true;
        shoulder.add(deltoid);
        const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.19, 4, 8), shirt);
        upper.position.y = -0.14;
        upper.castShadow = true;
        shoulder.add(upper);
        const elbow = new THREE.Group();
        elbow.position.y = -0.29;
        shoulder.add(elbow);
        const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8), shirtDark);
        fore.position.y = -0.12;
        fore.castShadow = true;
        elbow.add(fore);
        const wrist = new THREE.Group();
        wrist.position.y = -0.26;
        elbow.add(wrist);
        const hand = new THREE.Group();
        hand.position.y = -0.02;
        wrist.add(hand);
        const palm = box(0.058, 0.085, 0.032, skin);
        palm.position.y = -0.04;
        palm.castShadow = true;
        hand.add(palm);
        hand.fingers = [];
        for (let f = 0; f < 4; f++) {
          const finger = box(0.011, 0.048, 0.014, skin);
          finger.position.set(-0.021 + f * 0.014, -0.095, 0.004);
          finger.rotation.x = 0.12;
          hand.add(finger);
          hand.fingers.push(finger);
        }
        const thumb = box(0.014, 0.04, 0.016, skin);
        thumb.position.set(side > 0 ? 0.032 : -0.032, -0.06, 0.014);
        thumb.rotation.z = side > 0 ? -0.7 : 0.7;
        hand.add(thumb);
        return { shoulder, elbow, wrist, hand };
      };
      const armL = makeArm(-1), armR = makeArm(1);
      this.spine.add(armL.shoulder, armR.shoulder);
      this.armL = armL.shoulder; this.armR = armR.shoulder;
      this.elbowL = armL.elbow; this.elbowR = armR.elbow;
      this.handL = armL.wrist; this.handR = armR.wrist;
      this.fingersL = armL.hand.fingers; this.fingersR = armR.hand.fingers;

      // ---- шея и голова
      this.neck = new THREE.Group();
      this.neck.position.y = 0.56;
      this.spine.add(this.neck);
      const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.14, 10), skin);
      neckMesh.position.y = 0.02;
      this.neck.add(neckMesh);

      this.head = new THREE.Group();
      this.head.position.y = 0.18;
      this.head.scale.setScalar(0.9);
      this.neck.add(this.head);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 14), skin);
      skull.scale.set(1, 1.08, 0.96);
      skull.castShadow = true;
      this.head.add(skull);
      [-1, 1].forEach(s => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), skin);
        ear.position.set(s * 0.162, 0.005, 0);
        ear.scale.set(0.45, 1, 0.8);
        this.head.add(ear);
      });
      // глаза
      [-1, 1].forEach(s => {
        const white = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat(0xF4F2EC, 0.5));
        white.position.set(s * 0.062, 0.025, 0.126);
        white.scale.set(1, 1, 0.45);
        this.head.add(white);
        const iris = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), mat(0x4A5A66, 0.4));
        iris.position.set(s * 0.062, 0.022, 0.143);
        this.head.add(iris);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), mat(0x101010, 0.4));
        pupil.position.set(s * 0.062, 0.022, 0.152);
        this.head.add(pupil);
        const brow = box(0.062, 0.016, 0.014, hairM);
        brow.position.set(s * 0.062, 0.07, 0.146);
        brow.rotation.z = s * 0.06;
        this.head.add(brow);
        // веко: тонкая полоска, при моргании закрывает глаз
        const lid = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), skin);
        lid.position.set(s * 0.062, 0.032, 0.128);
        lid.scale.set(1, 0.06, 0.85);
        this.head.add(lid);
        (this.eyelids = this.eyelids || []).push(lid);
      });
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), skin);
      nose.position.set(0, 0.002, 0.152);
      nose.scale.set(0.8, 1.15, 0.9);
      this.head.add(nose);
      const mouth = box(0.058, 0.011, 0.012, mat(0x9A5A55, 0.7));
      mouth.position.set(0, -0.055, 0.15);
      this.head.add(mouth);
      this.mouth = mouth;

      // ---- волосы: варианты
      const hairStyle = idx % 6;
      if (hairStyle === 0) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.172, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), hairM);
        cap.position.y = 0.05;
        cap.castShadow = true;
        this.head.add(cap);
      } else if (hairStyle === 1) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.174, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.41), hairM);
        cap.position.y = 0.048;
        this.head.add(cap);
        const fringe = box(0.23, 0.05, 0.05, hairM);
        fringe.position.set(0.02, 0.115, 0.128);
        fringe.rotation.z = -0.18;
        this.head.add(fringe);
      } else if (hairStyle === 2) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.173, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), hairM);
        cap.position.y = 0.046;
        this.head.add(cap);
        const longHair = box(0.26, 0.26, 0.09, hairM);
        longHair.position.set(0, -0.06, -0.12);
        longHair.castShadow = true;
        this.head.add(longHair);
      } else if (hairStyle === 3) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.172, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), hairM);
        cap.position.y = 0.044;
        this.head.add(cap);
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), hairM);
        bun.position.set(0, 0.1, -0.15);
        bun.castShadow = true;
        this.head.add(bun);
      } else if (hairStyle === 5) {
        const afro = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), hairM);
        afro.position.y = 0.045;
        afro.scale.set(1.05, 0.95, 1.05);
        afro.castShadow = true;
        this.head.add(afro);
      }
      // пряди поверх причёски — мягкий силуэт вместо «шара»
      if (hairStyle !== 3 && hairStyle !== 4) {
        for (let h = 0; h < 3; h++) {
          const strand = box(0.13 - h * 0.015, 0.012, 0.1, hairM);
          strand.position.set((h - 1) * 0.045, 0.118 + h * 0.006, 0.015);
          strand.rotation.z = (h - 1) * 0.4;
          strand.rotation.x = -0.55;
          this.head.add(strand);
        }
      }

      // борода / усы у части сотрудников
      if (idx % 7 === 2 || hairStyle === 4) {
        const beard = box(0.16, 0.1, 0.06, hairM);
        beard.position.set(0, -0.11, 0.1);
        beard.rotation.x = 0.12;
        this.head.add(beard);
      }

      // очки у части сотрудников
      if (idx % 4 === 1) {
        const glassM = new THREE.MeshStandardMaterial({ color: 0x9FD8FF, transparent: true, opacity: 0.4, roughness: 0.2 });
        [-1, 1].forEach(s => {
          const lens = new THREE.Mesh(new THREE.CircleGeometry(0.052, 12), glassM);
          lens.position.set(s * 0.062, 0.03, 0.172);
          this.head.add(lens);
        });
        const bridge = box(0.03, 0.012, 0.01, mat(0x2b3038, 0.6));
        bridge.position.set(0, 0.03, 0.173);
        this.head.add(bridge);
      }

      // одежда: галстук / жилет с бейджем / бейдж-пропуск
      if (idx % 3 === 0) {
        const knot = box(0.042, 0.05, 0.03, mat(0xB9463F, 0.8));
        knot.position.set(0, 0.435, 0.178);
        this.spine.add(knot);
        const tie = box(0.055, 0.23, 0.018, mat(0xD9534F, 0.8));
        tie.position.set(0, 0.3, 0.176);
        this.spine.add(tie);
      } else if (idx % 3 === 1) {
        const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.205, 0.3, 12, 1, true), mat(0x2F3D4E, 0.85));
        vest.position.y = 0.26;
        this.spine.add(vest);
        const badge = box(0.07, 0.07, 0.02, mat(0x6FCF97, 0.4, 0, 0x2F8F5A, 0.4));
        badge.position.set(0.1, 0.36, 0.19);
        this.spine.add(badge);
      } else {
        const lanyard = box(0.04, 0.22, 0.012, mat(0x2b3038, 0.7));
        lanyard.position.set(0, 0.3, 0.2);
        lanyard.rotation.z = 0.06;
        this.spine.add(lanyard);
        const card = box(0.09, 0.06, 0.01, mat(0xF4F1E4, 0.9));
        card.position.set(0.03, 0.22, 0.2);
        this.spine.add(card);
      }

      // скрытый объект (совместимость)
      this.held = new THREE.Group();
      this.held.visible = false;
      this.hips.add(this.held);

      const lb = makeLabel(cfg.name, cfg.shirt);
      this.label = lb;
      this.label.sprite.position.y = 2.16;
      this.root.add(lb.sprite);
      this.label.draw('думает');

      this.state = 'idle';
      this.timer = 0;
      this.route = [];
      this.onArrive = null;
      this.speed = 1.35 + Math.random() * 0.25;
      this.phase = Math.random() * 10;
      this.status = 'думает';
      this.carryPhase = 0;
      this.stuckEvents = 0;
      this.lastTarget = null;
      this.workMode = false;
      this.workStep = '';
      this.workRing = null;
    }

    setStatus(text) {
      if (this.status !== text) {
        this.status = text;
        this.label.draw(text);
      }
    }

    setWorking(text) {
      this.workMode = true;
      setMonitorWorking(this, true);
      if (!this.workRing) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.50, 0.64, 36),
          new THREE.MeshBasicMaterial({ color: 0xa8e88a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.05;
        this.root.add(ring);
        this.workRing = ring;
        // значок «печатает» над головой
        const cv = document.createElement('canvas');
        cv.width = 128; cv.height = 128;
        const g2 = cv.getContext('2d');
        g2.clearRect(0, 0, 128, 128);
        g2.fillStyle = 'rgba(12,20,16,0.85)';
        g2.beginPath(); g2.arc(64, 64, 52, 0, Math.PI * 2); g2.fill();
        g2.strokeStyle = 'rgba(168,232,138,0.95)'; g2.lineWidth = 6; g2.stroke();
        g2.fillStyle = '#c9f0b6';
        g2.font = 'bold 62px "Segoe UI", Arial, sans-serif';
        g2.textAlign = 'center'; g2.textBaseline = 'middle';
        g2.fillText('⌨', 64, 62);
        const tex = new THREE.CanvasTexture(cv);
        if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
        const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
        badge.scale.set(0.62, 0.62, 1);
        badge.position.set(0, 2.52, 0);
        this.root.add(badge);
        this.workBadge = badge;
      }
      this.workRing.visible = true;
      if (this.workBadge) this.workBadge.visible = true;
      this.workStep = String(text || 'работает').slice(0, 34);
      this.setStatus(this.workStep);
      const zone = ZONES[this.cfg.zone] || ZONES[0];
      const raw = (this.cfg.seat >= 0 && zone.seats[this.cfg.seat]) ? zone.seats[this.cfg.seat] : null;
      if (!raw) {
        this.pose('type');
        this.state = 'act';
        this.timer = 1e9;
        this.next = () => {};
        return;
      }
      const seat = freeSpotNear(raw.x, raw.z, 1.0, this.level);
      const path = buildRoute(this.root.position, { x: seat.x, z: seat.z });
      this.timer = 1e9;
      this.next = () => {};
      this.goTo(path, () => {
        this.pose('type');
        this.root.rotation.y = Math.PI;
        this.state = 'act';
        this.timer = 1e9;
        this.next = () => {};
        this.setStatus(this.workStep);
      });
    }

    clearWorking() {
      if (!this.workMode) return;
      this.workMode = false;
      setMonitorWorking(this, false);
      if (this.workRing) this.workRing.visible = false;
      if (this.workBadge) this.workBadge.visible = false;
      this.workStep = '';
      this.workStatus = '';
      this.timer = 0.4;
      this.state = 'idle';
      this.next = () => decide(this);
    }

    goTo(points, onArrive) {
      const target = points[points.length - 1];
      const path = this.ignoreObstacles ? [{ x: target.x, z: target.z }] : findPath(this.root.position.x, this.root.position.z, target.x, target.z, this.level);
      if (!path) {
        // цель недостижима: встаём на свободную клетку и сразу передумываем
        navGridFor(this.level);
        const free = nearestFree(navIndex(this.root.position.x, this.root.position.z), this.level);
        if (free >= 0) {
          this.root.position.x = NAV.x0 + ((free % NAV_W) + 0.5) * NAV.cell;
          this.root.position.z = NAV.z0 + (((free / NAV_W) | 0) + 0.5) * NAV.cell;
        }
        this.route = [];
        this.state = 'act';
        this.timer = 0.35;
        this.onArrive = null;
        this.next = () => decide(this);
        this.setStatus('думает');
        return;
      }
      this.route = path;
      this.lastTarget = { x: target.x, z: target.z };
      this.onArrive = onArrive;
      this.state = 'walk';
      this.held.visible = false;
    }

    pose(mode) {
      this.poseMode = mode;
    }

    animateRig(dt) {
      const pxNow = this.root.position.x, pzNow = this.root.position.z;
      if (!this._animLast) this._animLast = { x: pxNow, z: pzNow };
      const movedDist = Math.hypot(pxNow - this._animLast.x, pzNow - this._animLast.z);
      this._animLast.x = pxNow;
      this._animLast.z = pzNow;
      if (!this.animState) {
        this.animState = {
          thighL: 0, thighR: 0, kneeL: 0.04, kneeR: 0.04,
          armL: 0.05, armR: 0.05, elbowL: 0.1, elbowR: 0.1,
          spine: 0, headX: 0, headY: 0, bob: 0, hipsY: 0, sway: 0,
          phase: Math.random() * 6.28
        };
      }
      const S = this.animState;
      const mode = this.poseMode || 'stand';
      let tgt;
      if (this.state === 'walk') {
        S.phase += movedDist * 8.6 + dt * 0.9;
        const s = Math.sin(S.phase), c = Math.cos(S.phase);
        tgt = {
          thighL: -s * 0.68, thighR: s * 0.68,
          kneeL: Math.max(0, s) * 1.05 + 0.06,
          kneeR: Math.max(0, -s) * 1.05 + 0.06,
          armL: s * 0.58, armR: -s * 0.58,
          elbowL: 0.3 + Math.max(0, s) * 0.35,
          elbowR: 0.3 + Math.max(0, -s) * 0.35,
          spine: 0.09, headX: 0.02, headY: Math.sin(S.phase * 0.45) * 0.1,
          bob: Math.abs(c) * 0.042, hipsY: 0, sway: Math.sin(S.phase) * 0.05
        };
      } else if (mode === 'type') {
        tgt = {
          thighL: -1.5, thighR: -1.5, kneeL: 1.4, kneeR: 1.4,
          armL: -0.85 + Math.sin(this.phase * 2.2) * 0.05,
          armR: -0.85 + Math.sin(this.phase * 2.2 + 1.8) * 0.05,
          elbowL: -1.15, elbowR: -1.15,
          spine: 0.16, headX: 0.22, headY: Math.sin(this.phase * 0.25) * 0.1,
          bob: 0, hipsY: -0.4, sway: 0
        };
      } else if (mode === 'sit' || mode === 'rest') {
        const rest = mode === 'rest';
        tgt = {
          thighL: -1.5, thighR: -1.5, kneeL: 1.35, kneeR: 1.35,
          armL: rest ? -0.35 : 0.1, armR: rest ? -0.35 : 0.1,
          elbowL: rest ? 0.55 : 0.3, elbowR: rest ? 0.55 : 0.3,
          spine: rest ? -0.14 : 0.03, headX: rest ? -0.06 : 0.04,
          headY: Math.sin(this.phase * 0.3) * 0.18,
          bob: 0, hipsY: -0.4, sway: 0
        };
      } else {
        tgt = {
          thighL: 0.02, thighR: -0.02, kneeL: 0.05, kneeR: 0.05,
          armL: 0.06 + Math.sin(this.phase * 0.8) * 0.03,
          armR: -0.06 + Math.sin(this.phase * 0.8 + 0.8) * 0.03,
          elbowL: 0.14, elbowR: 0.14,
          spine: 0.015, headX: Math.sin(this.phase * 0.35) * 0.05,
          headY: Math.sin(this.phase * 0.27) * 0.45,
          bob: 0, hipsY: 0, sway: Math.sin(this.phase * 0.5) * 0.02
        };
      }
      const k = Math.min(1, dt * 9);
      Object.keys(tgt).forEach(key => { S[key] += (tgt[key] - S[key]) * k; });

      this.thighL.rotation.x = S.thighL;
      this.thighR.rotation.x = S.thighR;
      this.kneeL.rotation.x = S.kneeL;
      this.kneeR.rotation.x = S.kneeR;
      this.armL.rotation.x = S.armL;
      this.armR.rotation.x = S.armR;
      this.elbowL.rotation.x = S.elbowL;
      this.elbowR.rotation.x = S.elbowR;
      this.spine.rotation.x = S.spine;
      this.spine.rotation.z = S.sway;
      this.head.rotation.x = S.headX;
      this.head.rotation.y = S.headY;
      this.hips.position.y = 0.84 + S.hipsY;
      this.body.position.y = S.bob;

      // стопы держим ровно (компенсация сгиба колена)
      this.ankleL.rotation.x = -(S.thighL + S.kneeL) * 0.92;
      this.ankleR.rotation.x = -(S.thighR + S.kneeR) * 0.92;

      // моргание
      this.blinkTimer = (this.blinkTimer || 2) - dt;
      if (this.blinkTimer <= 0) {
        this.blinkPhase = 0.13;
        this.blinkTimer = 2.4 + Math.random() * 3.4;
      }
      let lidClose = 0;
      if (this.blinkPhase > 0) { this.blinkPhase -= dt; lidClose = 1; }
      if (this.eyelids) {
        this.eyelids.forEach(l => { l.scale.y = 0.06 + lidClose * 0.9; });
      }

      // речь: шевелим губами в разговоре
      const talking = this.state === 'act' && /обсужд|спор|идей|делится|говорит|поздрав|рассказ/.test(this.status || '');
      if (this.mouth) {
        const open = talking ? Math.abs(Math.sin(this.phase * 7.5)) * 1.9 : 0;
        this.mouth.scale.y = 1 + open;
        this.mouth.scale.z = 1 + open * 0.4;
      }

      // пальцы: печать по столу
      if (this.fingersL && this.fingersR) {
        const typing = mode === 'type';
        this.fingersL.forEach((f, i) => {
          f.rotation.x = 0.12 + (typing ? Math.abs(Math.sin(this.phase * 9 + i * 1.7)) * 0.55 : 0);
        });
        this.fingersR.forEach((f, i) => {
          f.rotation.x = 0.12 + (typing ? Math.abs(Math.sin(this.phase * 9 + 1.1 + i * 1.7)) * 0.55 : 0);
        });
      }

      // дыхание
      const breathe = 1 + Math.sin(this.phase * 1.1) * 0.008;
      this.spine.scale.y = breathe;
    }

    update(dt, t, dtReal) {
      if (this.workMode) {
        this.setStatus(this.workStep || 'печатает');
        if (this.workRing) {
          const k = 0.5 + 0.5 * Math.sin(t * 3.4);
          this.workRing.material.opacity = 0.45 + 0.55 * k;
          this.workRing.scale.setScalar(0.96 + 0.12 * k);
        }
        if (this.workBadge) {
          this.workBadge.position.y = 2.52 + Math.sin(t * 2.6) * 0.05;
        }
      } else if (this.workStatus) this.setStatus(this.workStatus);
      this.phase += dt * 6;
      this.animateRig(dt);

      if (this.state === 'walk' && this.route.length) {
        const target = this.route[0];
        const dx = target.x - this.root.position.x;
        const dz = target.z - this.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.18) {
          if (!blockedAt(target.x, target.z, this.level)) {
            this.root.position.x = target.x;
            this.root.position.z = target.z;
          }
          this.route.shift();
          if (!this.route.length) {
            this.state = 'act';
            if (this.onArrive) this.onArrive();
          }
        } else {
          const step = Math.min(dist, this.speed * dt);
          const baseX = dx / dist, baseZ = dz / dist;
          const angles = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.9, -1.9];
          let moved = false;
          for (let i = 0; i < angles.length; i++) {
            const d2 = rotateDir(baseX, baseZ, angles[i]);
            const nx = this.root.position.x + d2[0] * step;
            const nz = this.root.position.z + d2[1] * step;
            if (this.ignoreObstacles || !blockedAt(nx, nz, this.level)) {
              this.root.position.x = nx;
              this.root.position.z = nz;
              moved = true;
              break;
            }
          }
          if (!moved && dist < 0.6) {
            const spot = freeSpotNear(target.x, target.z, 0.9, this.level);
            if (!blockedAt(spot.x, spot.z, this.level)) {
              this.root.position.x = spot.x;
              this.root.position.z = spot.z;
            }
            this.route = [];
            this.state = 'act';
            if (this.onArrive) this.onArrive();
            return;
          }
          if (!moved) {
            // застряли — сбрасываем маршрут, решение примет следующее действие
            this.stuck = (this.stuck || 0) + dt;
            if (this.stuck > 1.2) {
              this.stuck = 0;
              this.stuckEvents = (this.stuckEvents || 0) + 1;
              try {
                (window.__stuckLog = window.__stuckLog || []).push({
                  n: this.cfg.name, lvl: this.level, x: Math.round(this.root.position.x * 100) / 100,
                  z: Math.round(this.root.position.z * 100) / 100,
                  tx: this.lastTarget ? this.lastTarget.x : null, tz: this.lastTarget ? this.lastTarget.z : null,
                  route: (this.route || []).length
                });
                if (window.__stuckLog.length > 200) window.__stuckLog.shift();
              } catch (e) {}
              // Если сотрудник стоит внутри препятствия или застрял несколько раз —
              // выталкиваем его на ближайшую свободную клетку и строим маршрут заново.
              if (this.stuckEvents >= 3 || blockedAt(this.root.position.x, this.root.position.z, this.level)) {
                navGridFor(this.level);
                const freeCell = nearestFree(navIndex(this.root.position.x, this.root.position.z), this.level);
                if (freeCell >= 0) {
                  this.root.position.x = NAV.x0 + ((freeCell % NAV_W) + 0.5) * NAV.cell;
                  this.root.position.z = NAV.z0 + (((freeCell / NAV_W) | 0) + 0.5) * NAV.cell;
                }
                this.stuckEvents = 0;
                if (this.lastTarget) {
                  const rebuiltAfterFree = findPath(this.root.position.x, this.root.position.z, this.lastTarget.x, this.lastTarget.z, this.level);
                  if (rebuiltAfterFree && rebuiltAfterFree.length) {
                    this.route = rebuiltAfterFree;
                    this.state = 'walk';
                    return;
                  }
                }
                this.route = [];
                this.state = 'act';
                this.timer = 0.2;
                this.onArrive = null;
                this.next = () => decide(this);
                this.setStatus('думает');
                return;
              }
              // 1) пробуем обойти: перескакиваем к следующей точке маршрута
              if (this.route && this.route.length > 1) {
                this.route.shift();
                return;
              }
              // 2) пробуем перестроить маршрут к последней цели
              if (this.lastTarget) {
                const rebuilt = findPath(this.root.position.x, this.root.position.z,
                  this.lastTarget.x, this.lastTarget.z, this.level);
                if (rebuilt && rebuilt.length) {
                  this.route = rebuilt;
                  this.state = 'walk';
                  return;
                }
              }
              // 3) цель недостижима — встаём на свободное и передумываем
              const freeHere = nearestFree(navIndex(this.root.position.x, this.root.position.z), this.level);
              if (freeHere >= 0) {
                this.root.position.x = NAV.x0 + ((freeHere % NAV_W) + 0.5) * NAV.cell;
                this.root.position.z = NAV.z0 + (((freeHere / NAV_W) | 0) + 0.5) * NAV.cell;
              }
              this.stuckCount = (this.stuckCount || 0) + 1;
              this.route = [];
              this.state = 'act';
              this.timer = 0.4;
              this.onArrive = null;
              this.next = () => decide(this);
              this.setStatus('думает');
              if (this.stuckCount > 2) {
                // если застрял трижды — переносим на ближайшую свободную клетку
                this.stuckCount = 0;
                navGridFor(this.level);
                const free = nearestFree(navIndex(this.root.position.x, this.root.position.z), this.level);
                if (free >= 0) {
                  this.root.position.x = NAV.x0 + ((free % NAV_W) + 0.5) * NAV.cell;
                  this.root.position.z = NAV.z0 + (((free / NAV_W) | 0) + 0.5) * NAV.cell;
                }
              }
              return;
            }
          } else {
            this.stuck = 0;
          }
          const want = Math.atan2(dx, dz);
          let diff = want - this.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.root.rotation.y += diff * Math.min(1, dt * 10);

        }
        return;
      }

      if (this.state === 'act') {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'idle';
          this.pose('stand');
          this.head.rotation.set(0, 0, 0);
          this.body.rotation.z = 0;
          this.held.visible = false;
          if (this.next) this.next();
        }
      }
    }
  }

  const NAME_POOL = {
    work: ['пишет код', 'проектирует API', 'чинит баг', 'пишет тесты', 'анализирует логи', 'рефакторит модуль'],
    coffee: ['пьёт кофе', 'наливает чай'],
    game: ['играет в приставку', 'проходит уровень', 'гоняет на джойстике', 'рубится в игру', 'смотрит заставку'],
    rest: ['отдыхает', 'смотрит в окно', 'думает о вечном'],
    read: ['изучает документацию', 'читает статью'],
    chat: ['обсуждает задачу', 'спорит о архитектуре', 'делится идеей'],
    wander: ['думает', 'прогуливается']
  };
  const rnd = a => a[(Math.random() * a.length) | 0];

  // точки
  const P = {
    seats: desks.map(d => ({ x: d.x, z: d.z + 0.98 })),
    coffee: { x: 4.7, z: -4.55 },
    kitchenDoor: { x: 5.2, z: -1.6 },
    loungeDoor: { x: 2.7, z: 0.0 },
    sofaSeats: [{ x: 6.5, z: 4.9 }, { x: 8.3, z: 4.9 }],
    armchairs: [{ x: 4.6, z: 2.6 }, { x: 10.2, z: 2.6 }],
    shelves: [{ x: -10.9, z: -2.4 }, { x: 3.2, z: 4.2 }, { x: 10.9, z: 3.6 }],
    chatPoints: [{ x: -6.6, z: -1.2 }, { x: -6.9, z: 1.0 }, { x: 6.4, z: 0.4 }],
    wander: [{ x: -6.6, z: 0.2 }, { x: -2.0, z: 4.2 }, { x: -1.8, z: -4.4 },
             { x: 6.8, z: -2.6 }, { x: 7.6, z: 0.4 }, { x: 5.6, z: 5.0 }]
  };

  BASE_ZONE.seats = P.seats;
  BASE_ZONE.coffee = P.coffee;
  BASE_ZONE.sofa = P.sofaSeats;
  BASE_ZONE.shelves = P.shelves;
  BASE_ZONE.chat = P.chatPoints;
  BASE_ZONE.wander = P.wander;
  BASE_ZONE.center = { x: -1.5, z: 0 };

  // у каждого этажа свои якоря из его планировки (не перезаписываем их базовыми)
  let agents = [];

  function clearTeam() {
    agents.forEach(a => scene.remove(a.root));
    agents = [];
    if (leadAgent) { scene.remove(leadAgent.root); leadAgent = null; }
  }

  // у каждого отдела своя команда: имена и цвета хранятся отдельно
  const PERSONAL = [
    'Артём', 'Лиза', 'Игорь', 'Марина', 'Павел', 'Настя', 'Роман', 'Ольга', 'Денис', 'Кира',
    'Максим', 'Юля', 'Сергей', 'Вера', 'Тимур', 'Алиса', 'Глеб', 'Нина', 'Егор', 'Лена',
    'Влад', 'Соня', 'Кирилл', 'Даша', 'Антон', 'Полина', 'Никита', 'Аня', 'Фёдор', 'Мила'
  ];

  let activeOfficeKey = 'main';
  let CUSTOM = {};

  function keyHash(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  function loadCustom(key) {
    try {
      const raw = localStorage.getItem('airoom.agents.' + key);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) { /* приватный режим */ }
    return {};
  }

  CUSTOM = loadCustom(activeOfficeKey);

  function persistAgents() {
    try { localStorage.setItem('airoom.agents.' + activeOfficeKey, JSON.stringify(CUSTOM)); } catch (e) { /* приватный режим */ }
  }

  const SURNAMES = ['К.', 'Л.', 'М.', 'П.', 'С.', 'Т.', 'В.', 'Н.', 'Р.', 'Д.'];

  function defaultNameFor(officeKey, index) {
    const h = keyHash(officeKey);
    const first = PERSONAL[(h + index * 3) % PERSONAL.length];
    const last = SURNAMES[(h >>> 3) % SURNAMES.length];
    return first + ' ' + last;
  }
  const LEAD_CFG = {
    name: 'Тим-лид', role: 'ставит задачи', shirt: 0x2f6f8f, pants: 0x22262c,
    hair: 0x2a2118, skin: 0xe8b999, seat: -1, zone: 0, isLead: true
  };
  const LEAD_SEAT = { x: 1.15, z: -4.6 };
  let leadAgent = null;
  let activeZone = 0;


  // обновить именные таблички на столах этажа
  function refreshFloorBadges(level) {
    const zone = ZONES[level];
    if (!zone || !zone.badges) return;
    zone.badges.forEach((badge, i) => {
      const agent = agents[i];
      if (agent) drawBadge(badge, agent.cfg.name, agent.cfg.role);
      else drawBadge(badge, 'свободно', '');
    });
  }

  function spawnTeam(n, withLead, zoneIndex) {
    withLead = false; // публичная демо-версия: тим-лид отключён
    const zi = typeof zoneIndex === 'number' ? zoneIndex : activeZone;
    activeZone = zi;
    clearTeam();
    const zone = ZONES[zi] || ZONES[0];
    const size = Math.max(0, Math.min(n, TEAM_CFG.length));
    for (let i = 0; i < size; i++) {
      const tpl = TEAM_CFG[i];
      const custom = CUSTOM[i] || {};
      const cfg = {
        name: custom.n || defaultNameFor(activeOfficeKey, i), role: custom.r || tpl.role,
        shirt: (typeof custom.c === 'number') ? custom.c : tpl.shirt,
        pants: tpl.pants,
        hair: tpl.hair, skin: tpl.skin, zone: zi,
        seat: i < zone.seats.length ? i : -1
      };
      agents.push(new Agent(cfg, i));
    }
    if (withLead) {
      leadAgent = new Agent(Object.assign({}, LEAD_CFG), 'lead');
      leadAgent.cfg.zone = zi;
      leadAgent.ignoreObstacles = true;
    }
    seedTeam();
    refreshMonitorStates();
    refreshFloorBadges(zi);
    if (typeof rebuildAgentRows === 'function') rebuildAgentRows();
  }

  function zoneOf(p) {
    if (p.x < 2) return 'office';
    return p.z < -1 ? 'kitchen' : 'lounge';
  }

  function buildRoute(from, to) {
    const zf = zoneOf(from), zt = zoneOf(to);
    if (zf === zt) return [to];
    const pts = [];
    if (zf === 'office' && zt !== 'office') {
      pts.push({ x: -1.2, z: 0 }, { x: 2.8, z: 0 });
      if (zt === 'kitchen') pts.push({ x: 6.0, z: -1.6 });
    } else if (zf !== 'office' && zt === 'office') {
      if (zf === 'kitchen') pts.push({ x: 6.0, z: -1.6 });
      pts.push({ x: 2.8, z: 0 }, { x: -1.2, z: 0 });
    } else {
      pts.push({ x: 6.0, z: -1.6 }, { x: 6.0, z: 0.6 });
    }
    pts.push(to);
    return pts;
  }

  // Свободный сотрудник НИКОГДА не сидит за столом «как будто работает»:
  // он ходит, пьёт кофе, отдыхает, общается. За столом и с печатью — только при задаче.
  function decide(agent) {
    if (agent.workMode) return;
    const zone = ZONES[agent.cfg.zone] || ZONES[0];
    const r = Math.random();
    const after = (setup) => () => {
      setup();
      agent.timer = 8 + Math.random() * 14;
      agent.state = 'act';
      agent.next = () => decide(agent);
    };

    // 1) главное занятие свободного — прогулка по нескольким точкам (видно, что двигается)
    if (r < 0.34) {
      const pts = [];
      const n = 2 + ((Math.random() * 2) | 0);
      for (let i = 0; i < n; i++) {
        const w = rnd(zone.wander);
        pts.push(freeSpotNear(w.x, w.z, 1.2));
      }
      agent.goTo(pts, after(() => {
        agent.pose('stand');
        agent.setStatus('гуляет по офису');
        agent.timer = 3 + Math.random() * 4;
      }));
      agent.setStatus('гуляет');
      return;
    }

    // 2) приставка
    if (zone.media && Math.random() < 0.12) {
      const mRaw = zone.media;
      const spot = freeSpotNear(mRaw.x + (Math.random() - 0.5) * 0.7, mRaw.z + (Math.random() - 0.5) * 0.6, 0.9, agent.level);
      agent.goTo([spot], after(() => {
        agent.pose('rest');
        agent.root.rotation.y = Math.PI / 2;
        agent.setStatus(rnd(NAME_POOL.game));
        agent.timer = 8 + Math.random() * 8;
      }));
      agent.setStatus('идёт к приставке');
      return;
    }

    if (r < 0.48 && zone.coffee) {
      const c = freeSpotNear(zone.coffee.x + (Math.random() - 0.5) * 0.5, zone.coffee.z + 0.12, 1.0);
      agent.goTo([c], after(() => {
        agent.pose('stand');
        agent.root.rotation.y = Math.PI;
        agent.setStatus(rnd(NAME_POOL.coffee));
        agent.timer = 5 + Math.random() * 6;
      }));
      agent.setStatus('идёт за кофе');
    } else if (r < 0.6 && zone.sofa && zone.sofa.length) {
      const sRaw = rnd(zone.sofa);
      const s = freeSpotNear(sRaw.x, sRaw.z, 1.2);
      agent.goTo([s], after(() => {
        agent.pose('rest');
        agent.root.rotation.y = Math.PI;
        agent.setStatus(rnd(NAME_POOL.rest));
      }));
      agent.setStatus('идёт отдыхать');
    } else if (r < 0.72 && zone.shelves && zone.shelves.length) {
      const shRaw = rnd(zone.shelves);
      const sh = freeSpotNear(shRaw.x, shRaw.z, 1.1);
      agent.goTo([sh], after(() => {
        agent.pose('stand');
        agent.setStatus(rnd(NAME_POOL.read));
      }));
      agent.setStatus('идёт к стеллажу');
    } else if (r < 0.86 && zone.chat && zone.chat.length) {
      const cpRaw = rnd(zone.chat);
      const cp = freeSpotNear(cpRaw.x, cpRaw.z, 1.1);
      agent.goTo([cp], after(() => {
        agent.pose('stand');
        agent.setStatus(rnd(NAME_POOL.chat));
      }));
      agent.setStatus('идёт поговорить');
    } else {
      const wRaw = rnd(zone.wander);
      const w = freeSpotNear(wRaw.x, wRaw.z, 1.1);
      agent.goTo([w], after(() => {
        agent.pose('stand');
        agent.setStatus(rnd(NAME_POOL.wander));
        agent.timer = 4 + Math.random() * 5;
      }));
      agent.setStatus('прогуливается');
    }
  }
  // стартовые позиции
  function seedTeam() {
    agents.forEach((a, i) => {
      const zone = ZONES[a.cfg.zone] || ZONES[0];
      const baseLevelY = zone.y || 0;
      const w = rnd(zone.wander);
      const spot = freeSpotNear(w.x, w.z, 1.2) || w;
      a.root.position.set(spot.x, baseLevelY, spot.z);
      a.root.rotation.y = Math.random() * Math.PI * 2;
      a.pose('stand');
      a.setStatus('гуляет');
      a.timer = 1.2 + i * 0.5;
      a.state = 'act';
      a.next = () => decide(a);
    });

    if (leadAgent) {
      const lz = ZONES[leadAgent.cfg.zone] || ZONES[0];
      leadAgent.root.position.set(LEAD_SEAT.x, lz.y || 0, LEAD_SEAT.z);
      leadAgent.root.rotation.y = Math.PI;
      leadAgent.pose('type');
      leadAgent.setStatus('следит за задачами');
      leadAgent.state = 'act';
      leadAgent.timer = 14;
      leadAgent.next = () => decideLead();
    }
  }

  function decideLead() {
    const a = leadAgent;
    if (!a) return;
    const points = [
      { x: 0.8, z: -4.4 }, { x: 1.6, z: -5.2 }, { x: 1.7, z: -4.2 }, LEAD_SEAT
    ];
    const target = points[(Math.random() * points.length) | 0];
    a.goTo([target], () => {
      if (target.x === LEAD_SEAT.x && target.z === LEAD_SEAT.z) {
        a.pose('type');
        a.root.rotation.y = Math.PI;
        a.setStatus('смотрит задачи');
      } else {
        a.pose('stand');
        a.root.rotation.y = Math.PI * 0.75;
        a.setStatus('думает о плане');
      }
      a.timer = 10 + Math.random() * 12;
      a.state = 'act';
      a.next = () => decideLead();
    });
  }

  // -------------------------------------------------------------------- camera
  const CAM = { az: -0.62, pol: 0.8, dist: 23, target: new THREE.Vector3(0, 0.6, 0) };
  let camLock = null;
  const goal = { az: CAM.az, pol: CAM.pol, dist: CAM.dist, target: CAM.target.clone() };

  // приблизить камеру к сотруднику (клик по нему)
  function focusAgentByRoot(a, dist) {
    if (!a || !a.root) return null;
    const zone = ZONES[a.cfg.zone] || ZONES[0];
    const y = zone.y || 0;
    const p = a.root.position;
    goal.target.set(p.x, y + 0.95, p.z);
    goal.dist = Math.max(6, Math.min(14, dist || 8.5));
    goal.pol = 0.95;
    return { x: p.x, y: y, z: p.z };
  }
  let dragging = false, lastX = 0, lastY = 0;

  canvas.addEventListener('pointerdown', e => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    goal.az -= (e.clientX - lastX) * 0.006;
    goal.pol = Math.max(0.18, Math.min(1.42, goal.pol - (e.clientY - lastY) * 0.004));
    lastX = e.clientX; lastY = e.clientY;
  });
  canvas.addEventListener('pointerup', e => {
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    goal.dist = Math.max(7, Math.min(46, goal.dist * (1 + Math.sign(e.deltaY) * 0.09)));
  }, { passive: false });

  document.querySelectorAll('[data-view-cam]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-view-cam]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const v = btn.getAttribute('data-view-cam');
      const zone = ZONES[activeZone] || ZONES[0];
      const yBase = zone.y || 0;
      const center = zone.center || { x: -2, z: 0 };
      const coffee = zone.coffee || { x: 6.6, z: -3.2 };
      const sofa = (zone.sofa && zone.sofa[0]) || { x: 7.2, z: 2.4 };
      const presets = {
        all: {
          az: -0.62, pol: 0.82, dist: BUILDING ? 23 + activeZone * 3 : 23 + activeZone * 5,
          t: [center.x / 2, Math.max(0.8, yBase * 0.6 + 0.8), 0]
        },
        office: { az: -0.95, pol: 0.86, dist: 16, t: [center.x - 2, yBase + 0.9, 0] },
        kitchen: { az: -0.5, pol: 0.95, dist: 12, t: [coffee.x, yBase + 1.0, coffee.z] },
        lounge: { az: 0.25, pol: 0.9, dist: 14, t: [sofa.x, yBase + 0.8, sofa.z] }
      }[v];
      if (!presets) return;
      goal.az = presets.az; goal.pol = presets.pol; goal.dist = presets.dist;
      goal.target.set(presets.t[0], presets.t[1], presets.t[2]);
    });
  });

  let paused = false, speed = 1;
  const btnPause = document.getElementById('pause');
  const btnSpeed = document.getElementById('speed');
  const btnLabels = document.getElementById('labels');
  let labelsOn = true;

  btnPause.addEventListener('click', () => {
    paused = !paused;
    btnPause.textContent = paused ? '▶ Продолжить' : '⏸ Пауза';
    btnPause.classList.toggle('on', paused);
  });
  if (btnSpeed) btnSpeed.addEventListener('click', () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    btnSpeed.textContent = 'Скорость ×' + speed;
  });
  btnLabels.addEventListener('click', () => {
    labelsOn = !labelsOn;
    agents.forEach(a => { a.label.sprite.visible = labelsOn; });
    btnLabels.classList.toggle('on', !labelsOn);
  });

  // ---------------------------------------------------------------- UI panel
  const list = document.getElementById('agent-list');
  let rows = [];

  function rebuildAgentRows() {
    rows = [];
    if (!list) return;
    list.innerHTML = '';
    agents.forEach(a => {
      const row = document.createElement('div');
      row.className = 'agent';
      row.innerHTML = '<span class="dot" style="background:#' + a.cfg.shirt.toString(16).padStart(6, '0') + '"></span>' +
        '<span class="an">' + a.cfg.name + '</span><span class="as">—</span>';
      list.appendChild(row);
      rows.push({ row, dot: row.querySelector('.dot'), status: row.querySelector('.as') });
    });
    const counter = document.getElementById('team-count');
    if (counter) counter.textContent = agents.length;
    agents.forEach(a => { if (a.label && a.label.sprite) a.label.sprite.visible = labelsOn; });
  }

  // -------------------------------------------------------------------- theme
  const DEFAULT_THEME = {
    preset: 'warm',
    wall: 0x2a3648, wallCap: 0x3a4a60,
    wood: 0x9d6a38, woodDark: 0x6f4522,
    sofa: 0xcf6f5c, chair: 0x74818f,
    floorTint: 0xffffff,
    bg: 0x0b1018,
    exposure: 0.86,
    warmth: 0.65,
    lampIntensity: 0.5
  };

  const PRESETS = {
    warm: {
      preset: 'warm', label: 'Тёплая классика',
      wall: 0x2a3648, wallCap: 0x3a4a60, wood: 0x9d6a38, woodDark: 0x6f4522,
      sofa: 0xcf6f5c, chair: 0x74818f, floorTint: 0xffffff,
      bg: 0x0b1018, exposure: 0.86, warmth: 0.65, lampIntensity: 0.5
    },
    night: {
      preset: 'night', label: 'Ночной офис',
      wall: 0x1c2534, wallCap: 0x28344a, wood: 0x7d562f, woodDark: 0x4f3418,
      sofa: 0x8b4a3f, chair: 0x53606e, floorTint: 0x8fa0c0,
      bg: 0x05080f, exposure: 0.55, warmth: 0.35, lampIntensity: 1.15
    },
    loft: {
      preset: 'loft', label: 'Лофт-бетон',
      wall: 0x454b52, wallCap: 0x565e66, wood: 0x8a6034, woodDark: 0x5b3d1f,
      sofa: 0x9c6b4a, chair: 0x4d5257, floorTint: 0xc9c2b6,
      bg: 0x12161a, exposure: 0.9, warmth: 0.5, lampIntensity: 0.6
    },
    pastel: {
      preset: 'pastel', label: 'Пастель',
      wall: 0x8b9bb5, wallCap: 0x9dabc2, wood: 0xc79a6a, woodDark: 0xa87a4e,
      sofa: 0xf0a0a8, chair: 0xb9c6d4, floorTint: 0xffeede,
      bg: 0x1b2230, exposure: 1.02, warmth: 0.75, lampIntensity: 0.35
    },
    cyber: {
      preset: 'cyber', label: 'Киберпанк',
      wall: 0x1a1030, wallCap: 0x2a1a4a, wood: 0x5d4a7a, woodDark: 0x3a2c52,
      sofa: 0x7a2f8a, chair: 0x2f3a5a, floorTint: 0x9a8cff,
      bg: 0x04040c, exposure: 0.8, warmth: 0.15, lampIntensity: 1.1
    },
    modern: {
      preset: 'modern', label: 'Современный офис',
      wall: 0xEDE9E0, wallCap: 0xD9D3C6, wood: 0xC79B66, woodDark: 0x9A7248,
      sofa: 0xE0721F, chair: 0x4E7F86, floorTint: 0xEFE4D2,
      bg: 0x1c2023, exposure: 1.02, warmth: 0.72, lampIntensity: 0.62
    }
  };

  const SUN_WARM = new THREE.Color(0xffdfae), SUN_COLD = new THREE.Color(0xc9dcff);
  const LAMP_WARM = new THREE.Color(0xffc98a), LAMP_COLD = new THREE.Color(0xdcecff);

  let theme = Object.assign({}, DEFAULT_THEME);
  let applied = Object.assign({}, DEFAULT_THEME);

  function applyTheme(next, save = true) {
    theme = Object.assign({}, theme, next);

    if (applied.wood !== theme.wood) recolor(applied.wood, theme.wood);
    if (applied.woodDark !== theme.woodDark) recolor(applied.woodDark, theme.woodDark);
    if (applied.sofa !== theme.sofa) recolor(applied.sofa, theme.sofa);
    if (applied.chair !== theme.chair) recolor(applied.chair, theme.chair);

    wallMat.color.setHex(theme.wall);
    wallTopMat.color.setHex(theme.wallCap);
    FLOORS.forEach(m => m.color.setHex(theme.floorTint));

    scene.background.setHex(theme.bg);
    scene.fog.color.setHex(theme.bg);

    const w = Math.max(0, Math.min(1, theme.warmth));
    sun.color.copy(SUN_COLD).lerp(SUN_WARM, w);
    LAMPS.forEach(l => {
      l.color.copy(LAMP_COLD).lerp(LAMP_WARM, w);
      l.intensity = theme.lampIntensity;
    });

    renderer.toneMappingExposure = theme.exposure;
    applied = Object.assign({}, theme);

    if (save) {
      try { localStorage.setItem('airoom.theme', JSON.stringify(theme)); } catch (e) { /* приватный режим */ }
    }
    syncThemeInputs();
  }

  function syncThemeInputs() {
    document.querySelectorAll('[data-theme-color]').forEach(inp => {
      const hex = theme[inp.getAttribute('data-theme-color')];
      if (typeof hex === 'number') inp.value = '#' + hex.toString(16).padStart(6, '0');
    });
    document.querySelectorAll('[data-theme-range]').forEach(inp => {
      const v = theme[inp.getAttribute('data-theme-range')];
      if (typeof v === 'number') inp.value = String(v);
    });
    document.querySelectorAll('.chip').forEach(b => {
      b.classList.toggle('active', b.dataset.preset === theme.preset);
    });
  }

  // ------------------------------------------------------- агенты: имя и цвет
  function saveAgents() {
    persistAgents();
  }

  function setAgent(i, name, color) {
    const a = agents[i];
    if (!a) return;
    if (typeof name === 'string' && name.trim()) {
      const clean = name.trim().slice(0, 16);
      CUSTOM[i] = Object.assign({}, CUSTOM[i], { n: clean });
      a.cfg.name = clean;
      a.label.setName(clean);
      if (rows[i]) {
        const cell = rows[i].row.querySelector('.an');
        if (cell) cell.textContent = clean;
      }
    }
    if (typeof color === 'number' && isFinite(color)) {
      CUSTOM[i] = Object.assign({}, CUSTOM[i], { c: color });
      a.cfg.shirt = color;
      a.shirtMat.color.setHex(color);
      a.label.setColor(color);
      if (rows[i]) rows[i].dot.style.background = '#' + color.toString(16).padStart(6, '0');
    }
    persistAgents();
  }

  function loadAgents() {
    agents.forEach((a, i) => {
      const saved = CUSTOM[i];
      if (!saved) return;
      if (saved.n) { a.cfg.name = saved.n; a.label.setName(saved.n); }
      if (typeof saved.c === 'number') {
        a.cfg.shirt = saved.c;
        a.shirtMat.color.setHex(saved.c);
        a.label.setColor(saved.c);
      }
    });
  }

  // ------------------------------------------------------------- конструктор UI
  function buildDesignUI() {
    const body = document.getElementById('designBody');
    if (!body) return;
    body.innerHTML = '';

    function section(title) {
      const s = document.createElement('div');
      s.className = 'dsec';
      if (title) {
        const l = document.createElement('div');
        l.className = 'dlabel';
        l.textContent = title;
        s.appendChild(l);
      }
      body.appendChild(s);
      return s;
    }

    // расположение офисов
    const layoutSec = section('Расположение офисов');
    const lchips = document.createElement('div');
    lchips.className = 'chips';
    [['building', 'Здание: этажи'], ['horizontal', 'Офисы рядом']].forEach(([key, label]) => {
      const b = document.createElement('button');
      b.className = 'chip' + ((BUILDING ? key === 'building' : key === 'horizontal') ? ' active' : '');
      b.textContent = label;
      b.onclick = () => {
        try {
          if (key === 'horizontal') localStorage.setItem(LAYOUT_KEY, 'horizontal');
          else localStorage.removeItem(LAYOUT_KEY);
        } catch (e) { /* приватный режим */ }
        location.reload();
      };
      lchips.appendChild(b);
    });
    layoutSec.appendChild(lchips);
    const lhint = document.createElement('div');
    lhint.className = 'drow';
    lhint.style.opacity = '0.65';
    lhint.textContent = 'Каждый новый отдел — этаж выше. Выбор офиса в панели открывает его этаж.';
    layoutSec.appendChild(lhint);

    // версия офиса (переключение с перезагрузкой — так гарантирован откат)
    const vs = section('Версия офиса');
    const vchips = document.createElement('div');
    vchips.className = 'chips';
    [['modern', 'Современный офис'], ['classic', 'Классический офис']].forEach(([key, label]) => {
      const b = document.createElement('button');
      b.className = 'chip' + ((MODERN ? key === 'modern' : key === 'classic') ? ' active' : '');
      b.textContent = label;
      b.onclick = () => {
        try {
          if (key === 'classic') localStorage.setItem(VARIANT_KEY, 'classic');
          else localStorage.removeItem(VARIANT_KEY);
        } catch (e) { /* приватный режим */ }
        location.reload();
      };
      vchips.appendChild(b);
    });
    vs.appendChild(vchips);
    const vhint = document.createElement('div');
    vhint.className = 'drow';
    vhint.style.opacity = '0.65';
    vhint.textContent = 'Классический — исходный офис. Переключение в любой момент.';
    vs.appendChild(vhint);

    // пресеты
    const ps = section('Тема интерьера');
    const chips = document.createElement('div');
    chips.className = 'chips';
    Object.entries(PRESETS).forEach(([key, preset]) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.preset = key;
      b.textContent = preset.label;
      b.onclick = () => applyTheme(Object.assign({}, preset), true);
      chips.appendChild(b);
    });
    ps.appendChild(chips);

    // цвета
    const cs = section('Цвета');
    function colorRow(labelText, key, setter) {
      const row = document.createElement('label');
      row.className = 'drow';
      const span = document.createElement('span');
      span.textContent = labelText;
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.setAttribute('data-theme-color', key);
      inp.value = '#' + theme[key].toString(16).padStart(6, '0');
      inp.oninput = () => {
        setter(parseInt(inp.value.slice(1), 16));
      };
      row.appendChild(span);
      row.appendChild(inp);
      cs.appendChild(row);
    }
    colorRow('Стены', 'wall', v => applyTheme({ wall: v, preset: 'custom' }, true));
    colorRow('Дерево мебели', 'wood', v => applyTheme({ wood: v, preset: 'custom' }, true));
    colorRow('Диван и кресла', 'sofa', v => applyTheme({ sofa: v, preset: 'custom' }, true));
    colorRow('Оттенок пола', 'floorTint', v => applyTheme({ floorTint: v, preset: 'custom' }, true));
    colorRow('Фон сцены', 'bg', v => applyTheme({ bg: v, preset: 'custom' }, true));

    // свет
    const ls = section('Свет');
    function rangeRow(labelText, key, min, max, step, fmt) {
      const row = document.createElement('label');
      row.className = 'drow dcol';
      const head = document.createElement('div');
      head.className = 'dhead-row';
      const span = document.createElement('span');
      span.textContent = labelText;
      const val = document.createElement('b');
      val.textContent = fmt(theme[key]);
      head.appendChild(span);
      head.appendChild(val);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = String(min); inp.max = String(max); inp.step = String(step);
      inp.setAttribute('data-theme-range', key);
      inp.value = String(theme[key]);
      inp.oninput = () => {
        const v = parseFloat(inp.value);
        val.textContent = fmt(v);
        applyTheme({ [key]: v, preset: 'custom' }, true);
      };
      row.appendChild(head);
      row.appendChild(inp);
      ls.appendChild(row);
    }
    rangeRow('Яркость', 'exposure', 0.35, 1.3, 0.01, v => Math.round(v * 100) + '%');
    rangeRow('Тепло света', 'warmth', 0, 1, 0.01, v => Math.round(v * 100) + '%');
    rangeRow('Лампы', 'lampIntensity', 0, 1.8, 0.01, v => Math.round(v / 1.8 * 100) + '%');

    // агенты
    const as = section('Агенты');
    agents.forEach((a, i) => {
      const row = document.createElement('div');
      row.className = 'arow';

      const nameInp = document.createElement('input');
      nameInp.type = 'text';
      nameInp.className = 'aname';
      nameInp.maxLength = 16;
      nameInp.value = a.cfg.name;
      nameInp.oninput = () => { setAgent(i, nameInp.value, null); saveAgents(); };

      const colInp = document.createElement('input');
      colInp.type = 'color';
      colInp.className = 'acolor';
      colInp.value = '#' + a.cfg.shirt.toString(16).padStart(6, '0');
      colInp.oninput = () => {
        const c = parseInt(colInp.value.slice(1), 16);
        setAgent(i, null, c);
        saveAgents();
      };

      row.appendChild(nameInp);
      row.appendChild(colInp);
      as.appendChild(row);
    });

    // сброс
    const rs = section('');
    rs.style.paddingTop = '4px';
    const reset = document.createElement('button');
    reset.className = 'chip wide';
    reset.textContent = 'Сбросить оформление';
    reset.onclick = () => {
      applyTheme(Object.assign({}, MODERN ? PRESETS.modern : PRESETS.warm), true);
    };
    rs.appendChild(reset);

    syncThemeInputs();
  }

  function loadTheme() {
    try {
      const saved = JSON.parse(localStorage.getItem('airoom.theme') || 'null');
      if (MODERN) {
        const base = Object.assign({}, PRESETS.modern);
        if (saved && saved.preset === 'modern') Object.assign(base, saved);
        applyTheme(base, false);
        return;
      }
      if (saved && typeof saved === 'object') applyTheme(saved, false);
      else applyTheme({}, false);
    } catch (e) {
      applyTheme(MODERN ? Object.assign({}, PRESETS.modern) : {}, false);
    }
  }

  spawnTeam(3);
  loadTheme();
  loadAgents();
  buildDesignUI();

  const designPanel = document.getElementById('design');
  const designBtn = document.getElementById('designBtn');
  if (designBtn && designPanel) {
    designBtn.addEventListener('click', () => {
      designPanel.classList.toggle('open');
      designBtn.classList.toggle('on', designPanel.classList.contains('open'));
    });
  }
  const designDone = document.getElementById('designDone');
  if (designDone && designPanel) {
    designDone.addEventListener('click', () => {
      designPanel.classList.remove('open');
      if (designBtn) designBtn.classList.remove('on');
    });
  }
  if (designPanel) {
    designPanel.addEventListener('click', (ev) => {
      if (ev.target === designPanel) {
        designPanel.classList.remove('open');
        if (designBtn) designBtn.classList.remove('on');
      }
    });
  }

  const designClose = document.getElementById('designClose');
  if (designClose && designPanel) {
    designClose.addEventListener('click', () => {
      designPanel.classList.remove('open');
      if (designBtn) designBtn.classList.remove('on');
    });
  }
  // ------------------------------------------------------------------ resize
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(pixelMode ? 0.28 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // на узких экранах отодвигаем камеру, чтобы офис не обрезался
    const narrow = w < 640;
    const minDist = narrow ? 34 : 23;
    if (goal.dist < minDist) goal.dist = minDist;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // -------------------------------------------------------------------- loop
  const clock = new THREE.Clock();
  let uiTimer = 0, tvTimer = 0;

  let boardData = null; // { running, title, step, counts:{queued,running,done,waiting_approval,...} }

  function drawTV(t) {
    if (!tvScreenCtx) return;
    const g = tvScreenCtx, W = 512, H = 288;

    g.fillStyle = '#0b1522'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#101f30'; g.fillRect(0, 0, W, 46);
    g.fillStyle = '#e9f2ff'; g.font = 'bold 26px Segoe UI, sans-serif';
    g.fillText('ПУЛЬТ КОМАНДЫ', 16, 32);
    g.fillStyle = '#7dbe6a'; g.font = 'bold 18px Segoe UI, sans-serif';
    g.textAlign = 'right';
    g.fillText(new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }), W - 16, 31);
    g.textAlign = 'left';

    const b = boardData || {};
    const counts = b.counts || {};
    const cols = [
      { k: 'queued', t: 'В ОЧЕРЕДИ', c: '#ffb454' },
      { k: 'running', t: 'В РАБОТЕ', c: '#5bc0eb' },
      { k: 'done', t: 'ГОТОВО', c: '#7dbe6a' },
      { k: 'waiting_approval', t: 'ЖДУТ', c: '#c792ea' }
    ];
    const x0 = 16, y0 = 66, gap = 8, cw = (W - x0 * 2 - gap * 3) / 4, ch = 148;
    cols.forEach(function (col, i) {
      const x = x0 + i * (cw + gap);
      g.fillStyle = '#152538'; g.fillRect(x, y0, cw, ch);
      g.fillStyle = col.c; g.fillRect(x, y0, cw, 5);
      g.fillStyle = '#9fb3c8'; g.font = 'bold 13px Segoe UI, sans-serif';
      g.fillText(col.t, x + 8, y0 + 26);
      const n = counts[col.k] || 0;
      g.fillStyle = col.c; g.font = 'bold 46px Segoe UI, sans-serif';
      g.fillText(String(n), x + 10, y0 + 80);
      const rows = Math.min(3, n);
      for (let r = 0; r < rows; r++) {
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(x + 8, y0 + 96 + r * 15, cw - 16, 10);
      }
    });

    g.fillStyle = '#0f2033'; g.fillRect(0, H - 62, W, 62);
    g.fillStyle = '#7dbe6a'; g.font = 'bold 13px Segoe UI, sans-serif';
    g.fillText('СЕЙЧАС', 16, H - 40);
    g.fillStyle = '#e8f1fb'; g.font = '16px Segoe UI, sans-serif';
    const main = b.running ? (b.title || 'Задача выполняется') : 'Агенты свободны — дайте задачу';
    g.fillText(String(main).slice(0, 46), 16, H - 14);
    if (b.step) {
      g.fillStyle = 'rgba(125,190,106,0.95)'; g.font = '13px Segoe UI, sans-serif';
      g.fillText(String(b.step).slice(0, 58), 262, H - 14);
    }
    tvScreenTex.needsUpdate = true;
  }

  let isActive = false; // включается из ui.js, когда открыт экран офиса

  function animate() {
    requestAnimationFrame(animate);
    if (!isActive) { clock.getDelta(); return; }
    const dtReal = Math.min(clock.getDelta(), 0.06);
    const dt = paused ? 0 : dtReal * speed;
    const t = clock.elapsedTime;

    agents.forEach(a => a.update(dt, t, dtReal));

    // часы
    const now = new Date();
    const hourA = ((now.getHours() % 12) + now.getMinutes() / 60) * (Math.PI / 6);
    const minA = now.getMinutes() * (Math.PI / 30);
    if (clockHands) {
      clockHands[0].rotation.z = -hourA;
      clockHands[1].rotation.z = -minA;
    }

    // ТВ
    tvTimer += dtReal;
    if (tvTimer > 0.12) { drawTV(t); tvTimer = 0; }

    // ночные частицы
    if (nightFx.visible && nightFx.userData.pts) {
      const arr = nightFx.userData.pts.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dtReal * 0.22;
        if (arr[i + 1] > 4.4) arr[i + 1] = 0.4;
      }
      nightFx.userData.pts.geometry.attributes.position.needsUpdate = true;
    }

    // камера
    if (camLock) {
      if (typeof camLock.az === 'number') goal.az = camLock.az;
      if (typeof camLock.pol === 'number') goal.pol = camLock.pol;
      if (typeof camLock.dist === 'number') goal.dist = camLock.dist;
      if (typeof camLock.x === 'number') goal.target.set(camLock.x, camLock.y, camLock.z);
    }
    CAM.az += (goal.az - CAM.az) * Math.min(1, dtReal * 6);
    CAM.pol += (goal.pol - CAM.pol) * Math.min(1, dtReal * 6);
    CAM.dist += (goal.dist - CAM.dist) * Math.min(1, dtReal * 6);
    CAM.target.lerp(goal.target, Math.min(1, dtReal * 6));
    const sp = Math.sin(CAM.pol);
    camera.position.set(
      CAM.target.x + CAM.dist * sp * Math.sin(CAM.az),
      CAM.target.y + CAM.dist * Math.cos(CAM.pol),
      CAM.target.z + CAM.dist * sp * Math.cos(CAM.az)
    );
    camera.lookAt(CAM.target);

    // UI
    uiTimer += dtReal;
    if (uiTimer > 0.25) {
      uiTimer = 0;
      agents.forEach((a, i) => { if (rows[i]) rows[i].status.textContent = a.status; });
      let working = 0;
      agents.forEach(a => { if (a.workMode) working++; });
      const act = document.getElementById('activity');
      if (act) {
        act.innerHTML = '<span class="act-work">⌨ работают <b>' + working + '</b></span>' +
          '<span class="act-sep">·</span>' +
          '<span class="act-idle">🚶 свободны <b>' + Math.max(0, agents.length - working) + '</b></span>';
      }
    }

    renderer.render(scene, camera);
  }

  resize();


  // ---------------------------------------------------------- экран лаунжа
  function drawMediaScreen(level, stateKey) {
    const m = MEDIA[level];
    if (!m) return;
    m.state = stateKey || m.state;
    const ctx = m.canvas.getContext('2d');
    const w = m.canvas.width, h = m.canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (m.state === 'ambient') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#12202A');
      grad.addColorStop(1, '#2C4A46');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#F2EEE3';
      ctx.font = '700 74px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('AI-ОФИС', 48, 150);
      ctx.fillStyle = '#9FC7C0';
      ctx.font = '400 24px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('перерыв · этаж ' + (level + 1), 50, 196);
      ctx.strokeStyle = 'rgba(159,199,192,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w - 100, 92, 42, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.state === 'slides') {
      ctx.fillStyle = '#F4F1E8';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#22302A';
      ctx.font = '700 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('Итоги недели', 36, 66);
      [0.4, 0.62, 0.5, 0.78].forEach((v, i) => {
        ctx.fillStyle = ['#7C9A7A', '#4E7F86', '#E0721F', '#8A6FC0'][i];
        ctx.fillRect(52 + i * 108, 230 - v * 140, 64, v * 140);
      });
      ctx.fillStyle = '#5C685F';
      ctx.font = '400 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('план · факт · рост', 36, 262);
    } else if (m.state === 'race') {
      ctx.fillStyle = '#1B2430';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#303D4C';
      ctx.beginPath();
      ctx.moveTo(190, h); ctx.lineTo(322, h); ctx.lineTo(276, 96); ctx.lineTo(236, 96);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#F0C060';
      ctx.lineWidth = 6;
      ctx.setLineDash([24, 20]);
      ctx.beginPath(); ctx.moveTo(256, h); ctx.lineTo(256, 96); ctx.stroke();
      ctx.setLineDash([]);
      [[200, 220, '#E0721F'], [286, 172, '#5AA9E6'], [232, 128, '#F0C060']].forEach(([x, y, col]) => {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 34, 46);
      });
      ctx.fillStyle = '#F2EEE3';
      ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('ГОНКИ', 32, 48);
    } else if (m.state === 'pong') {
      ctx.fillStyle = '#0E141A';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#7C9A7A';
      ctx.fillRect(34, 104, 12, 74);
      ctx.fillRect(w - 46, 148, 12, 74);
      ctx.beginPath();
      ctx.arc(300, 132, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(242,238,227,0.14)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 10]);
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#F2EEE3';
      ctx.font = '700 30px "Consolas", monospace';
      ctx.fillText('3 : 2', 216, 46);
    } else if (m.state === 'tanks') {
      ctx.fillStyle = '#2C3B2E';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(124,154,122,0.25)';
      for (let i = 0; i < 12; i++) ctx.fillRect((i * 71) % w, (i * 53) % h, 46, 30);
      [[120, 190, '#9FC7C0'], [368, 120, '#E0721F']].forEach(([x, y, col]) => {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 54, 30);
        ctx.fillRect(x + 18, y - 12, 18, 12);
        ctx.fillStyle = '#22302A';
        ctx.fillRect(x + 26, y - 24, 6, 14);
      });
      ctx.fillStyle = '#F2EEE3';
      ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('ТАНКИ', 32, 48);
    }
    m.tex.needsUpdate = true;
  }

  function showMediaPanel(level) {
    const m = MEDIA[level];
    if (!m) return;
    let html = '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">' +
      '<div><div style="font:600 15px/1.2 \'Segoe UI\',system-ui,sans-serif;color:#f2f4f7">Экран лаунжа</div>' +
      '<div style="margin-top:2px;font:11px/1.3 Consolas,monospace;color:#8fa39a">этаж ' + (level + 1) + ' · нажмите, чтобы сменить</div></div>' +
      '<button id="zone-panel-close" style="all:unset;cursor:pointer;color:#8fa39a;font-size:16px;line-height:1">×</button></div>';
    html += '<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px">';
    MEDIA_STATES.forEach(s => {
      const active = s.key === m.state;
      html += '<button class="media-pick" data-state="' + s.key + '" style="all:unset;cursor:pointer;padding:6px 10px;border-radius:8px;' +
        'font:12px/1 \'Segoe UI\',system-ui,sans-serif;color:' + (active ? '#12201c' : '#d7e0dc') + ';' +
        'background:' + (active ? '#9FC7C0' : 'rgba(255,255,255,.07)') + ';border:1px solid ' + (active ? '#9FC7C0' : 'rgba(255,255,255,.12)') + '">' +
        s.label + '</button>';
    });
    html += '</div>';
    zonePanel.innerHTML = html;
    zonePanel.style.display = 'block';
    const closeBtn = document.getElementById('zone-panel-close');
    if (closeBtn) closeBtn.onclick = closeZonePanel;
    zonePanel.querySelectorAll('.media-pick').forEach(btn => {
      btn.onclick = () => {
        drawMediaScreen(level, btn.getAttribute('data-state'));
        showMediaPanel(level);
      };
    });
  }

  // ------------------------------------------------------------ клик по зоне
  const zonePanel = document.createElement('div');
  zonePanel.id = 'zone-panel';
  zonePanel.style.cssText = 'position:fixed;right:18px;bottom:88px;width:290px;padding:14px 16px 12px;' +
    'border-radius:14px;background:rgba(14,18,24,.95);border:1px solid rgba(255,255,255,.14);' +
    'color:#e8ecf1;font:13px/1.45 "Segoe UI",system-ui,sans-serif;z-index:70;display:none;' +
    'box-shadow:0 18px 44px rgba(0,0,0,.5);backdrop-filter:blur(12px)';
  document.body.appendChild(zonePanel);

  const raycaster = new THREE.Raycaster();
  const pointerVec = new THREE.Vector2();
  let downX = 0, downY = 0;

  function chainVisible(obj) {
    let o = obj;
    while (o) {
      if (o.visible === false) return false;
      o = o.parent;
    }
    return true;
  }

  function levelOf(obj) {
    let o = obj;
    while (o) {
      if (o.userData && typeof o.userData.level === 'number') return o.userData.level;
      if (o.userData && typeof o.userData.agent !== 'undefined') return o.userData.level || 0;
      o = o.parent;
    }
    return 0;
  }

  function agentIndexOf(obj) {
    let o = obj;
    while (o) {
      if (o.userData && typeof o.userData.agent !== 'undefined') return o.userData.agent;
      o = o.parent;
    }
    return null;
  }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function closeZonePanel() {
    zonePanel.style.display = 'none';
  }

  function renderZonePanel(title, subtitle, rows) {
    let html = '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">' +
      '<div><div style="font:600 15px/1.2 \'Segoe UI\',system-ui,sans-serif;color:#f2f4f7">' + esc(title) + '</div>' +
      '<div style="margin-top:2px;font:11px/1.3 Consolas,monospace;color:#8fa39a">' + esc(subtitle) + '</div></div>' +
      '<button id="zone-panel-close" style="all:unset;cursor:pointer;color:#8fa39a;font-size:16px;line-height:1">×</button></div>';
    if (!rows.length) {
      html += '<div style="margin-top:10px;color:#8b98a3;font-size:12px">пока никого — зона свободна</div>';
    } else {
      html += '<div style="margin-top:10px;display:flex;flex-direction:column;gap:7px">';
      rows.forEach(r => {
        html += '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">' +
          '<span style="font-size:12.5px;color:#e8ecf1">' + esc(r.name) + '</span>' +
          '<span style="font:11px/1.2 Consolas,monospace;color:#8fa39a;text-align:right">' + esc(r.status) + '</span></div>';
      });
      html += '</div>';
    }
    zonePanel.innerHTML = html;
    zonePanel.style.display = 'block';
    const btn = document.getElementById('zone-panel-close');
    if (btn) btn.onclick = closeZonePanel;
  }

  function agentsInZone(level, x0, x1, z0, z1) {
    const out = [];
    agents.forEach(a => {
      if ((a.cfg.zone || 0) !== level) return;
      const x = a.root.position.x, z = a.root.position.z;
      if (x >= x0 - 0.3 && x <= x1 + 0.3 && z >= z0 - 0.3 && z <= z1 + 0.3) {
        out.push({ name: a.cfg.name, status: a.status });
      }
    });
    return out;
  }

  function zoneAt(level, x, z) {
    let hit = null;
    ZONE_AREAS.forEach(zn => {
      if ((zn.lvl || 0) !== level) return;
      if (x < zn.x0 || x > zn.x1 || z < zn.z0 || z > zn.z1) return;
      const area = (zn.x1 - zn.x0) * (zn.z1 - zn.z0);
      if (!hit || area < hit.area) hit = { zone: zn, area: area };
    });
    return hit ? hit.zone : null;
  }

  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointerVec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerVec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerVec, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    for (let i = 0; i < hits.length; i++) {
      if (!chainVisible(hits[i].object)) continue;
      if (hits[i].object.userData && hits[i].object.userData.skipPick) continue;
      return hits[i];
    }
    return null;
  }

  canvas.addEventListener('pointerdown', e => {
    downX = e.clientX; downY = e.clientY;
  });
  // клик по монитору → ближайший сотрудник (его «ПК»)
  function pickPcAt(clientX, clientY) {
    if (!MONITORS.length || !agents.length) return null;
    const vec = new THREE.Vector2();
    const rect = canvas.getBoundingClientRect();
    vec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    vec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(vec, camera);
    const hits = raycaster.intersectObjects(MONITORS, true);
    if (!hits.length) return null;
    let g = hits[0].object;
    while (g && !(g.userData && g.userData.isMonitor)) g = g.parent;
    if (!g) return null;
    const seat = g.userData.seat;
    const best = agents.find(a => a.cfg.seat === seat) || null;
    if (!best) return null;
    const p = new THREE.Vector3();
    g.getWorldPosition(p);
    return { agent: best, point: p, dist: hits[0].distance };
  }

  // клик по сотруднику — приоритетный луч только по агентам (сквозь мебель)
  function pickAgentAt(clientX, clientY) {
    if (!agents.length) return null;
    const vec = new THREE.Vector2();
    const rect = canvas.getBoundingClientRect();
    vec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    vec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(vec, camera);
    const roots = agents.map(a => a.root);
    const hits = raycaster.intersectObjects(roots, true);
    if (!hits.length) return null;
    let o = hits[0].object, root = null;
    while (o) {
      if (roots.indexOf(o) !== -1) { root = o; break; }
      o = o.parent;
    }
    if (!root) return null;
    const a = agents.find(x => x.root === root) || null;
    return a ? { agent: a, dist: hits[0].distance } : null;
  }

  canvas.addEventListener('pointerup', e => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return;
    const agentHit = pickAgentAt(e.clientX, e.clientY);
    const pcHit = pickPcAt(e.clientX, e.clientY);
    const ag = (agentHit && (!pcHit || agentHit.dist <= pcHit.dist + 0.15)) ? agentHit.agent : null;
    if (!ag && pcHit) {
      const a = pcHit.agent;
      // Камеру не уводим: окно ПК откроется прямо над монитором, по которому кликнули.
      closeZonePanel();
      try {
        window.dispatchEvent(new CustomEvent('airoom:pc-click', {
          detail: { index: a.index, name: a.cfg.name, role: a.cfg.role, working: !!a.workMode, step: a.workStep || '' }
        }));
      } catch (err) {}
      return;
    }
    if (ag) {
      const lvl = ag.cfg.zone || 0;
      focusAgentByRoot(ag, 8.2);
      closeZonePanel();
      try {
        window.dispatchEvent(new CustomEvent('airoom:agent-click', {
          detail: {
            index: ag.index, name: ag.cfg.name, role: ag.cfg.role, status: ag.status,
            step: ag.workStep || '', working: !!ag.workMode, floor: lvl + 1
          }
        }));
      } catch (err) {}
      return;
    }

    const hit = pickAt(e.clientX, e.clientY);
    if (!hit) { closeZonePanel(); return; }
    // экран/приставка в лаунже
    let mediaLevel = null;
    {
      let mo = hit.object;
      while (mo) {
        if (mo.userData && typeof mo.userData.media !== 'undefined') { mediaLevel = mo.userData.media; break; }
        mo = mo.parent;
      }
    }
    if (mediaLevel !== null) { showMediaPanel(mediaLevel); return; }

    const agentIdx = agentIndexOf(hit.object);
    if (agentIdx !== null) {
      const a = agents.find(x => x.index === agentIdx || String(x.index) === String(agentIdx));
      if (a) {
        const lvl = a.cfg.zone || 0;
        focusAgentByRoot(a, 8.2);
        closeZonePanel();
        try {
          window.dispatchEvent(new CustomEvent('airoom:agent-click', {
            detail: {
              index: a.index,
              name: a.cfg.name,
              role: a.cfg.role,
              status: a.status,
              step: a.workStep || '',
              working: !!a.workMode,
              floor: lvl + 1
            }
          }));
        } catch (e) {}
        return;
      }
    }
    const level = levelOf(hit.object);
    const zone = zoneAt(level, hit.point.x, hit.point.z);
    if (zone && zone.name === 'Медиазона') { showMediaPanel(level); return; }
    if (!zone) {
      renderZonePanel('Офис', 'Этаж ' + (level + 1), agentsInZone(level, -12.2, 12.2, -6, 6)
        .map(r => ({ name: r.name, status: r.status })));
      return;
    }
    const rows = agentsInZone(level, zone.x0, zone.x1, zone.z0, zone.z1);
    renderZonePanel(zone.name, 'Этаж ' + (level + 1) + ' · ' + rows.length + ' в зоне', rows);
  });

  animate();

  // ------------------------------------------------------- API для интерфейса
  window.AIRoom = {
    setPixelMode(on) { applyPixelMode(on); },
    setBoard(d) { boardData = d || null; },
    setNightFx(on) { nightFx.visible = !!on; },
    setTeamSize(n, withLead) {
      spawnTeam(n, Boolean(withLead), activeZone);
      if (typeof buildDesignUI === 'function') buildDesignUI();
    },
    setOffice(index, size, withLead, officeKey, styleKey) {
      const maxLevel = BUILDING ? FLOOR_GROUPS.length : WINGS.length;
      const i = Math.max(0, Math.min(index, maxLevel));
      if (BUILDING) {
        if (i > 0) {
          const fg = FLOOR_GROUPS[i - 1];
          if (!fg || (styleKey && fg.userData.style !== styleKey)) buildFloorByStyle(i, styleKey);
        }
        // открыто только помещение выбранного офиса: остальные этажи и базовый зал скрыты
        room.visible = i === 0;
        FLOOR_GROUPS.forEach((fg, k) => { if (fg) fg.visible = (k + 1) === i; });
      } else {
        room.visible = i === 0;
        WINGS.forEach((w, k) => { w.visible = (k + 1) === i; });
      }
      const zone = ZONES[i] || ZONES[0];
      const lvlY = zone.y || 0;
      if (officeKey) { activeOfficeKey = String(officeKey); CUSTOM = loadCustom(activeOfficeKey); }
      spawnTeam(size || agents.length, Boolean(withLead) && i === 0, i);
      goal.target.set(zone.center.x, lvlY + 0.75, zone.center.z);
      goal.dist = i === 0 ? 23 : 25;
      goal.pol = i === 0 ? 0.8 : 0.82;
      goal.az = -0.62;
      if (typeof buildDesignUI === 'function') buildDesignUI();
    },
    fitView() {
      const zone = ZONES[activeZone] || ZONES[0];
      const lvlY = zone.y || 0;
      goal.target.set((zone.center.x + (-1.5)) / 2, lvlY + 0.8, 0);
      goal.dist = BUILDING ? 23 : 23 + activeZone * 5;
      goal.pol = 0.82;
    },
    getZone() { return activeZone; },
    mediaState(level, state) {
      const lvl = typeof level === 'number' ? level : activeZone;
      if (state) drawMediaScreen(lvl, state);
      return MEDIA[lvl] ? MEDIA[lvl].state : null;
    },
    mediaPanel(level) {
      showMediaPanel(typeof level === 'number' ? level : activeZone);
    },
    demoWalk(x, z, tx, tz) {
      const a = agents[0];
      if (!a) return null;
      a.root.position.x = x;
      a.root.position.z = z;
      a.goTo([{ x: tx, z: tz }], null);
      a.setStatus('идёт');
      return { from: { x: x, z: z }, to: { x: tx, z: tz } };
    },
    demoAgent(x, z, poseMode, facePlusZ) {
      const a = agents[0];
      if (!a) return null;
      a.root.position.x = x;
      a.root.position.z = z;
      if (facePlusZ) a.root.rotation.y = 0;
      a.state = 'act';
      a.timer = 999;
      a.next = null;
      a.pose(poseMode || 'stand');
      a.setStatus('позирует');
      return { x: x, z: z };
    },
    lockCamera(opts) {
      if (!opts) { camLock = null; return null; }
      camLock = opts;
      goal.az = opts.az; goal.pol = opts.pol; goal.dist = opts.dist;
      goal.target.set(opts.x, opts.y, opts.z);
      CAM.az = opts.az; CAM.pol = opts.pol; CAM.dist = opts.dist;
      CAM.target.copy(goal.target);
      return camLock;
    },
    snapCamera() {
      CAM.az = goal.az; CAM.pol = goal.pol; CAM.dist = goal.dist;
      CAM.target.copy(goal.target);
      const sp = Math.sin(CAM.pol);
      camera.position.set(
        CAM.target.x + CAM.dist * sp * Math.sin(CAM.az),
        CAM.target.y + CAM.dist * Math.cos(CAM.pol),
        CAM.target.z + CAM.dist * sp * Math.cos(CAM.az)
      );
      camera.lookAt(CAM.target);
      renderer.render(scene, camera);
    },
    cameraState() {
      return { az: CAM.az, pol: CAM.pol, dist: CAM.dist, tx: CAM.target.x, ty: CAM.target.y, tz: CAM.target.z, gdist: goal.dist };
    },
    camera(opts) {
      const o = opts || {};
      if (typeof o.az === 'number') goal.az = o.az;
      if (typeof o.pol === 'number') goal.pol = o.pol;
      if (typeof o.dist === 'number') goal.dist = o.dist;
      if (typeof o.x === 'number' && typeof o.z === 'number') {
        const zone = ZONES[typeof o.level === 'number' ? o.level : activeZone] || ZONES[0];
        goal.target.set(o.x, (zone.y || 0) + (typeof o.y === 'number' ? o.y : 1.0), o.z);
      }
    },
    // прилёт из города: камера стартует высоко и издалека, затем плавно опускается в рабочий ракурс
    arriveFromCity() {
      const zone = ZONES[activeZone] || ZONES[0];
      const yBase = zone.y || 0;
      const center = zone.center || { x: -2, z: 0 };
      const dest = {
        az: -0.62,
        pol: 0.82,
        dist: BUILDING ? 23 + activeZone * 3 : 23 + activeZone * 5,
        tx: center.x / 2,
        ty: Math.max(0.8, yBase * 0.6 + 0.8),
        tz: 0
      };
      camLock = null;
      CAM.az = dest.az + 0.55;
      CAM.pol = 0.5;
      CAM.dist = Math.min(46, dest.dist * 1.85);
      CAM.target.set(dest.tx, dest.ty, dest.tz);
      goal.az = dest.az; goal.pol = dest.pol; goal.dist = dest.dist;
      goal.target.set(dest.tx, dest.ty, dest.tz);
      try {
        document.querySelectorAll('[data-view-cam]').forEach(b => b.classList.toggle('active', b.getAttribute('data-view-cam') === 'all'));
      } catch (e) {}
      return dest;
    },
    tick(seconds) {
      const step = 1 / 30;
      const n = Math.max(1, Math.round((seconds || 1) / step));
      for (let k = 0; k < n; k++) {
        const t = k * step;
        agents.forEach(a => a.update(step, t, step));
        if (leadAgent) leadAgent.update(step, t, step);
      }
      return agents.length;
    },
    blockedTest(x, z, lvl) {
      return blockedAt(x, z, typeof lvl === 'number' ? lvl : activeZone);
    },
    obstaclesNear(x, z, lvl) {
      const L = typeof lvl === 'number' ? lvl : activeZone;
      return OBST.filter(o => (o.lvl || 0) === L && Math.abs(o.x - x) < 2.2 && Math.abs(o.z - z) < 2.2)
        .map(o => ({ x: o.x, z: o.z, hx: o.hx, hz: o.hz, lvl: o.lvl }));
    },
    pathTest(sx, sz, tx, tz, lvl) {
      return !!findPath(sx, sz, tx, tz, typeof lvl === 'number' ? lvl : activeZone);
    },
    anchors(level) {
      const z = ZONES[typeof level === 'number' ? level : activeZone] || ZONES[0];
      return { seats: z.seats, coffee: z.coffee, sofa: z.sofa, chat: z.chat, wander: z.wander, media: z.media, center: z.center };
    },
    animSnapshot() {
      const a = agents[0];
      if (!a || !a.animState) return null;
      const S = a.animState;
      return {
        state: a.state, phase: Math.round(S.phase * 100) / 100,
        thighL: Math.round(S.thighL * 100) / 100, thighR: Math.round(S.thighR * 100) / 100,
        kneeL: Math.round(S.kneeL * 100) / 100, kneeR: Math.round(S.kneeR * 100) / 100,
        armL: Math.round(S.armL * 100) / 100, armR: Math.round(S.armR * 100) / 100,
        x: Math.round(a.root.position.x * 100) / 100, z: Math.round(a.root.position.z * 100) / 100
      };
    },
    debugAgents() {
      return agents.map(a => ({
        name: a.cfg.name, status: a.status, state: a.state, stuck: a.stuckEvents || 0,
        lvl: a.level, cfgZone: a.cfg.zone,
        x: Math.round(a.root.position.x * 100) / 100,
        z: Math.round(a.root.position.z * 100) / 100,
        lvl: a.cfg.zone || 0
      }));
    },
    teamFor(officeKey, size) {
      const custom = loadCustom(officeKey);
      const count = Math.max(0, Math.min(Number(size) || 0, TEAM_CFG.length));
      const out = [];
      for (let i = 0; i < count; i++) {
        const tpl = TEAM_CFG[i];
        const c = custom[i] || {};
        out.push({
          name: c.n || defaultNameFor(officeKey, i),
          role: c.r || tpl.role,
          color: (typeof c.c === 'number') ? c.c : tpl.shirt
        });
      }
      return out;
    },
    getTeamSize() { return agents.length; },
    getTeam() {
      return agents.map(a => ({
        name: a.cfg.name, role: a.cfg.role, color: a.cfg.shirt, status: a.status,
        working: !!a.workMode, step: a.workStep || ''
      }));
    },
    getAgent(i) {
      const a = agents[i];
      if (!a) return null;
      return {
        name: a.cfg.name, role: a.cfg.role, status: a.status,
        working: !!a.workMode, step: a.workStep || '',
        floor: (a.cfg.zone || 0) + 1
      };
    },
    focusAgent(i, dist) {
      return focusAgentByRoot(agents[i], dist);
    },
    hitTestAt(x, y) {
      try {
        const ag = pickAgentAt(x, y);
        const pc = pickPcAt(x, y);
        return {
          agent: ag ? { index: ag.agent.index, dist: Math.round(ag.dist * 100) / 100 } : null,
          pc: pc ? { index: pc.agent.index, dist: Math.round(pc.dist * 100) / 100 } : null,
          monitors: MONITORS.length
        };
      } catch (e) { return { error: String(e && e.message || e) }; }
    },
    monitorsScreenPos() {
      const rect = canvas.getBoundingClientRect();
      return MONITORS.map((g, i) => {
        const p = new THREE.Vector3();
        g.getWorldPosition(p);
        p.y += 0.5;
        p.project(camera);
        const x = rect.left + (p.x * 0.5 + 0.5) * rect.width;
        const y = rect.top + (-p.y * 0.5 + 0.5) * rect.height;
        let best = -1;
        agents.forEach(a => { if (a.cfg.seat === g.userData.seat) best = a.index; });
        return { i: i, x: Math.round(x), y: Math.round(y), agent: best, visible: p.z < 1, inView: x > 0 && x < rect.width && y > 0 && y < rect.height };
      });
    },
    monitorScreenPosOfAgent(i) {
      const a = agents[i];
      if (!a) return null;
      const g = agentMonitor(a);
      if (!g) return this.screenPosOfAgent(i);
      const p = new THREE.Vector3();
      g.getWorldPosition(p);
      p.y += 0.56; // чуть выше экрана монитора — окно откроется над рабочим столом
      p.project(camera);
      const rect = canvas.getBoundingClientRect();
      const x = rect.left + (p.x * 0.5 + 0.5) * rect.width;
      const y = rect.top + (-p.y * 0.5 + 0.5) * rect.height;
      return {
        x: x, y: y, visible: p.z < 1,
        inView: x > 0 && x < rect.width && y > 0 && y < rect.height
      };
    },
    screenPosOfAgent(i) {
      const a = agents[i];
      if (!a) return null;
      const v = a.root.position.clone();
      v.y += 0.8;
      v.project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z < 1
      };
    },
    assignTask(i, text, seconds) {
      const a = agents[i];
      if (!a) return;
      const label = String(text || '').slice(0, 34);
      const seat = a.cfg.seat >= 0 ? P.seats[a.cfg.seat] : null;
      if (!seat) { a.setStatus(label); return; }
      a.goTo(buildRoute(a.root.position, { x: seat.x, z: seat.z }), () => {
        a.pose('type');
        a.root.rotation.y = Math.PI;
        a.setStatus(label);
        a.timer = Math.max(8, seconds || 25);
        a.state = 'act';
        a.next = () => decide(a);
      });
    },
    setAgentRole(i, role) {
      const a = agents[i];
      if (!a) return;
      const clean = String(role || '').trim().slice(0, 32);
      if (!clean) return;
      CUSTOM[i] = Object.assign({}, CUSTOM[i], { r: clean });
      a.cfg.role = clean;
      persistAgents();
      if (typeof rebuildAgentRows === 'function') rebuildAgentRows();
    },
    setAgentName(i, name) { setAgent(i, name, null); },
    setAgentColor(i, hex) { setAgent(i, null, Number(hex)); },
    setStatus(i, text) { if (agents[i]) agents[i].setStatus(String(text || '').slice(0, 34)); },
    setWorkStatus(i, text) {
      const a = agents[i];
      if (!a) return;
      a.workStatus = String(text || '').slice(0, 34);
      if (a.workStatus) a.setStatus(a.workStatus);
    },
    clearWorkStatus(i) { const a = agents[i]; if (a) a.workStatus = ''; },
    setWorking(i, text) { const a = agents[i]; if (a) a.setWorking(text); },
    clearWorking(i) { const a = agents[i]; if (a) a.clearWorking(); },
    setActive(v) { isActive = !!v; if (isActive) resize(); },
    resize() { resize(); }
  };

  // приветственная подсказка
  const hint = document.getElementById('hint');
  setTimeout(() => { if (hint) hint.classList.add('fade'); }, 6000);
})();

































































