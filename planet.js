/* AI-ОФИС 3D — планета: фон экрана входа и интерактивный глобус (Three.js r149, UMD).
   Текстуры Земли рисуются на canvas из planet-data.js (контуры суши Natural Earth 110m). */
(function () {
  'use strict';

  var COUNTRIES = [
    {
      key: 'russia', name: 'Россия', city: 'Москва', flag: '🇷🇺', lat: 55.75, lon: 37.62, accent: '#7fb2ff',
      style: 'Стеклянные супервысотки Москва-Сити: белая спираль «Эволюции», бирюзовая «Федерация» со шпилем, медная «Меркурий», серповидный «Парус» и «Город столиц».',
      fact: 'Башня «Федерация» — 374 м, самое высокое здание Москвы.',
      landmarks: [
        { n: 'Башня «Федерация»', h: '374 м' }, { n: 'ОКО', h: '354 м' },
        { n: 'Меркурий Сити', h: '339 м' }, { n: 'Евразия', h: '309 м' },
        { n: 'Город столиц', h: '302 м' }, { n: 'Эволюция', h: '255 м' }
      ]
    },
    {
      key: 'china', name: 'Китай', city: 'Шанхай', flag: '🇨🇳', lat: 31.23, lon: 121.47, accent: '#e2534b',
      style: 'Крутящиеся супервысотки, «штопор» Шанхайского ВФЦ, ступенчатая пагода Цзинь Мао, гиперболоид Кантонской башни и «петля» CCTV.',
      fact: 'Шанхайская башня — 632 м, вторая по высоте в мире.',
      landmarks: [
        { n: 'Шанхайская башня', h: '632 м' }, { n: 'Кантонская башня', h: '604 м' },
        { n: 'Тайбэй 101', h: '508 м' }, { n: 'Шанхайский ВФЦ', h: '492 м' },
        { n: 'Цзинь Мао', h: '420 м' }, { n: 'CCTV («петля»)', h: '234 м' }
      ]
    },
    {
      key: 'usa', name: 'США', city: 'Нью-Йорк', flag: '🇺🇸', lat: 40.71, lon: -74.01, accent: '#4f86e8',
      style: 'Арт-деко с уступами и шпилями (Эмпайр-стейт, Крайслер), стеклянные супервысотки (One WTC, 432 Park Avenue), ступенчатый Уиллис-тауэр.',
      fact: 'One World Trade Center — 541 м, самое высокое здание США.',
      landmarks: [
        { n: 'One World Trade Center', h: '541 м' }, { n: 'Уиллис-тауэр', h: '442 м' },
        { n: '432 Park Avenue', h: '426 м' }, { n: 'Эмпайр-стейт-билдинг', h: '381 м' },
        { n: 'Крайслер-билдинг', h: '319 м' }, { n: 'US Bank Tower', h: '310 м' }
      ]
    },
    {
      key: 'france', name: 'Франция', city: 'Париж', flag: '🇫🇷', lat: 48.86, lon: 2.35, accent: '#5a7be6',
      style: 'Ажурная Эйфелева башня, Большая арка Дефанс, тёмный монолит Монпарнаса, скрученная Tour First и османские кварталы с мансардами.',
      fact: 'Эйфелева башня — 330 м, построена в 1889 году.',
      landmarks: [
        { n: 'Эйфелева башня', h: '330 м' }, { n: 'Tour First', h: '231 м' },
        { n: 'Tour Hekla', h: '220 м' }, { n: 'Tour Montparnasse', h: '210 м' },
        { n: 'Большая арка Дефанс', h: '110 м' }, { n: 'Триумфальная арка', h: '50 м' }
      ]
    },
    {
      key: 'spain', name: 'Испания', city: 'Мадрид', flag: '🇪🇸', lat: 40.42, lon: -3.70, accent: '#e0a23a',
      style: 'Наклонные башни Puerta de Europa, скрученная Torre de Cristal, «пуля» Torre Glòries, Куатро Торрес и шпили Саграда Фамилии.',
      fact: 'Torre de Cristal — 250 м, самая высокая башня Испании.',
      landmarks: [
        { n: 'Torre de Cristal', h: '250 м' }, { n: 'Torre Cepsa', h: '248 м' },
        { n: 'Torre PwC', h: '236 м' }, { n: 'Torre Sevilla', h: '180 м' },
        { n: 'Torre Glòries', h: '144 м' }, { n: 'Puerta de Europa', h: '114 м' },
        { n: 'Саграда Фамилия', h: 'выше 170 м' }
      ]
    }
  ];

  var TILT = 0.34;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function latLonToVec3(lat, lon, r) {
    var phi = (lon + 180) * Math.PI / 180;
    var la = lat * Math.PI / 180;
    return new THREE.Vector3(-Math.cos(phi) * Math.cos(la) * r, Math.sin(la) * r, Math.sin(phi) * Math.cos(la) * r);
  }

  // ------------------------------------------------------------ текстуры Земли
  var texCache = null;
  function makeTextures() {
    if (texCache) return texCache;
    var W = 2048, H = 1024;
    var land = (window.AIRoomPlanetData && window.AIRoomPlanetData.land) || [];
    function ll2xy(lon, lat) { return [ (lon + 180) / 360 * W, (90 - lat) / 180 * H ]; }
    function ringPath(g, ring, sx, sy) {
      g.beginPath();
      for (var i = 0; i < ring.length; i++) {
        var x = (ring[i][0] + 180) / 360 * sx, y = (90 - ring[i][1]) / 180 * sy;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    }
    // маска суши
    var mask = document.createElement('canvas'); mask.width = W; mask.height = H;
    var mg = mask.getContext('2d');
    mg.fillStyle = '#fff';
    for (var a = 0; a < land.length; a++) { ringPath(mg, land[a], W, H); mg.fill(); }
    // цвет суши
    var lc = document.createElement('canvas'); lc.width = W; lc.height = H;
    var lg = lc.getContext('2d');
    var grad = lg.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.00, '#e9f1f4');
    grad.addColorStop(0.08, '#b9c8bd');
    grad.addColorStop(0.14, '#6f8f6a');
    grad.addColorStop(0.24, '#4c7a50');
    grad.addColorStop(0.36, '#6f9247');
    grad.addColorStop(0.46, '#3f7a43');
    grad.addColorStop(0.56, '#3f7a43');
    grad.addColorStop(0.66, '#a8925f');
    grad.addColorStop(0.77, '#6f8a58');
    grad.addColorStop(0.88, '#c2d1d4');
    grad.addColorStop(1.00, '#eef4f7');
    lg.fillStyle = grad; lg.fillRect(0, 0, W, H);
    lg.globalCompositeOperation = 'source-atop';
    function blob(lon, lat, rx, ry, color, alpha) {
      var p = ll2xy(lon, lat);
      var rw = rx / 180 * W / 2, rh = ry / 90 * H / 2;
      var g2 = lg.createRadialGradient(p[0], p[1], 0, p[0], p[1], Math.max(rw, rh));
      g2.addColorStop(0, 'rgba(' + color + ',' + alpha + ')');
      g2.addColorStop(0.6, 'rgba(' + color + ',' + (alpha * 0.6) + ')');
      g2.addColorStop(1, 'rgba(' + color + ',0)');
      lg.save(); lg.translate(p[0], p[1]); lg.scale(rw / Math.max(rw, rh), rh / Math.max(rw, rh));
      lg.fillStyle = g2; lg.beginPath(); lg.arc(0, 0, Math.max(rw, rh), 0, Math.PI * 2); lg.fill(); lg.restore();
    }
    // пустыни и горы
    blob(10, 22, 34, 14, '206,176,112', 0.95);   // Сахара
    blob(48, 24, 16, 11, '206,176,112', 0.95);   // Аравия
    blob(132, -25, 22, 13, '196,150,96', 0.9);   // Австралия
    blob(105, 42, 22, 9, '184,166,124', 0.75);   // Гоби
    blob(24, -24, 12, 9, '186,150,96', 0.8);     // Калахари
    blob(-70, -22, 6, 13, '190,160,110', 0.7);   // Анды/Атакама
    blob(88, 34, 16, 8, '158,142,112', 0.8);     // Тибет
    blob(-112, 38, 10, 10, '168,150,112', 0.55); // Скалистые горы
    blob(-62, -5, 15, 11, '38,104,58', 0.85);    // Амазония
    blob(22, 0, 11, 9, '38,104,58', 0.8);        // Конго
    blob(108, 4, 14, 11, '38,104,58', 0.8);      // Юго-Восточная Азия
    blob(100, 60, 40, 10, '58,104,78', 0.7);     // Сибирь
    blob(-95, 55, 35, 10, '58,104,78', 0.65);    // Канада
    blob(-42, 72, 16, 10, '232,240,244', 0.95);  // Гренландия
    // текстура поверхности: крапинки и «рельеф»
    for (var i = 0; i < 5000; i++) {
      var x = Math.random() * W, y = Math.random() * H;
      var dark = Math.random() < 0.5;
      lg.fillStyle = dark ? 'rgba(20,40,25,' + (0.03 + Math.random() * 0.06) + ')' : 'rgba(230,240,210,' + (0.02 + Math.random() * 0.05) + ')';
      var s = 1 + Math.random() * 3.2;
      lg.fillRect(x, y, s, s);
    }
    // лёгкая береговая линия
    lg.strokeStyle = 'rgba(235,245,250,0.22)'; lg.lineWidth = 2;
    for (var b = 0; b < land.length; b++) { ringPath(lg, land[b], W, H); lg.stroke(); }
    // оставить только сушу (по маске)
    lg.globalCompositeOperation = 'destination-in';
    lg.drawImage(mask, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    // океан
    var ec = document.createElement('canvas'); ec.width = W; ec.height = H;
    var eg = ec.getContext('2d');
    var og = eg.createLinearGradient(0, 0, 0, H);
    og.addColorStop(0.00, '#dce9f0');
    og.addColorStop(0.07, '#6f97b8');
    og.addColorStop(0.16, '#1b4d79');
    og.addColorStop(0.36, '#12467a');
    og.addColorStop(0.50, '#0f4d86');
    og.addColorStop(0.68, '#12467a');
    og.addColorStop(0.84, '#1d4f7a');
    og.addColorStop(0.93, '#7fa5bf');
    og.addColorStop(1.00, '#e6f0f4');
    eg.fillStyle = og; eg.fillRect(0, 0, W, H);
    // течения/блики океана
    for (var k = 0; k < 900; k++) {
      var ox = Math.random() * W, oy = Math.random() * H;
      eg.strokeStyle = 'rgba(190,225,250,' + (0.02 + Math.random() * 0.05) + ')';
      eg.lineWidth = 1 + Math.random() * 1.5;
      var lw = 20 + Math.random() * 90;
      eg.beginPath(); eg.moveTo(ox, oy); eg.bezierCurveTo(ox + lw * 0.3, oy - 6, ox + lw * 0.6, oy + 6, ox + lw, oy); eg.stroke();
    }
    eg.drawImage(lc, 0, 0);
    // полярные шапки поверх океана
    var iceTop = eg.createLinearGradient(0, 0, 0, H * 0.075);
    iceTop.addColorStop(0, 'rgba(240,247,250,0.96)'); iceTop.addColorStop(1, 'rgba(240,247,250,0)');
    eg.fillStyle = iceTop; eg.fillRect(0, 0, W, H * 0.075);
    var iceBot = eg.createLinearGradient(0, H, 0, H * 0.915);
    iceBot.addColorStop(0, 'rgba(240,247,250,0.97)'); iceBot.addColorStop(1, 'rgba(240,247,250,0)');
    eg.fillStyle = iceBot; eg.fillRect(0, H * 0.915, W, H * 0.085);

    var earthTex = new THREE.CanvasTexture(ec);
    if (earthTex.encoding !== undefined) earthTex.encoding = THREE.sRGBEncoding;
    earthTex.anisotropy = 4;

    // ночные огни
    var nc = document.createElement('canvas'); nc.width = 1024; nc.height = 512;
    var ng = nc.getContext('2d');
    ng.fillStyle = '#000'; ng.fillRect(0, 0, 1024, 512);
    var nctxMask = mask.getContext('2d');
    var mdata = nctxMask.getImageData(0, 0, W, H).data;
    var tries = 0, placed = 0;
    while (placed < 1500 && tries < 12000) {
      tries++;
      var lon = Math.random() * 360 - 180, lat = Math.random() * 130 - 60;
      var px = Math.floor((lon + 180) / 360 * W), py = Math.floor((90 - lat) / 180 * H);
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      if (mdata[(py * W + px) * 4 + 3] < 128) continue;
      // плотность: Европа, Китай, Индия, США, Япония, Ближний Восток
      var w = 0.35;
      if (lon > -10 && lon < 45 && lat > 35 && lat < 62) w = 1.6;
      if (lon > 100 && lon < 125 && lat > 20 && lat < 42) w = 1.7;
      if (lon > 68 && lon < 92 && lat > 8 && lat < 32) w = 1.5;
      if (lon > -100 && lon < -70 && lat > 25 && lat < 48) w = 1.5;
      if (lon > 125 && lon < 145 && lat > 30 && lat < 44) w = 1.5;
      if (lon > 32 && lon < 60 && lat > 12 && lat < 34) w = 1.0;
      if (Math.random() > w) continue;
      var nx = (lon + 180) / 360 * 1024, ny = (90 - lat) / 180 * 512;
      var r = 0.7 + Math.random() * 1.5;
      var rg = ng.createRadialGradient(nx, ny, 0, nx, ny, r * 2.6);
      rg.addColorStop(0, 'rgba(255,220,150,' + (0.55 + Math.random() * 0.4) + ')');
      rg.addColorStop(0.4, 'rgba(255,190,110,0.35)');
      rg.addColorStop(1, 'rgba(255,170,80,0)');
      ng.fillStyle = rg; ng.beginPath(); ng.arc(nx, ny, r * 2.6, 0, Math.PI * 2); ng.fill();
      placed++;
    }
    var nightTex = new THREE.CanvasTexture(nc);
    if (nightTex.encoding !== undefined) nightTex.encoding = THREE.sRGBEncoding;

    // облака
    var cc = document.createElement('canvas'); cc.width = 1024; cc.height = 512;
    var cg = cc.getContext('2d');
    cg.clearRect(0, 0, 1024, 512);
    function cloud(lon, lat, rx, ry, alpha) {
      var x = (lon + 180) / 360 * 1024, y = (90 - lat) / 180 * 512;
      var rw = rx / 180 * 512, rh = ry / 90 * 256;
      cg.save(); cg.translate(x, y); cg.scale(1, rh / Math.max(1, rw));
      var g2 = cg.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, rw));
      g2.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
      g2.addColorStop(0.45, 'rgba(250,252,255,' + (alpha * 0.55) + ')');
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      cg.fillStyle = g2; cg.beginPath(); cg.arc(0, 0, Math.max(1, rw), 0, Math.PI * 2); cg.fill(); cg.restore();
    }
    // полосы облачности: экватор, средние широты, циклоны
    for (var ci = 0; ci < 90; ci++) {
      var clon = Math.random() * 360 - 180;
      var clat = (Math.random() < 0.5) ? (Math.random() * 10 - 5) : (Math.random() * 30 + 38) * (Math.random() < 0.5 ? 1 : -1);
      cloud(clon, clat, 8 + Math.random() * 22, 3 + Math.random() * 6, 0.1 + Math.random() * 0.16);
    }
    for (var cj = 0; cj < 7; cj++) {
      var slon = Math.random() * 360 - 180, slat = 45 + Math.random() * 12;
      for (var ck = 0; ck < 12; ck++) cloud(slon + Math.cos(ck * 0.9) * (4 + ck * 1.3), slat + Math.sin(ck * 0.9) * (2 + ck * 1.1), 5 + Math.random() * 7, 3 + Math.random() * 4, 0.14);
    }
    var cloudTex = new THREE.CanvasTexture(cc);
    if (cloudTex.encoding !== undefined) cloudTex.encoding = THREE.sRGBEncoding;

    texCache = { earth: earthTex, cloud: cloudTex, night: nightTex };
    return texCache;
  }

  function glowSpriteTex() {
    if (glowSpriteTex._t) return glowSpriteTex._t;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.22, 'rgba(255,255,255,0.9)');
    rg.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c);
    glowSpriteTex._t = t;
    return t;
  }

  function createGlobeScene(canvas, opts) {
    opts = opts || {};
    var tex = makeTextures();
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) {
      try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, alpha: true }); } catch (e2) { return null; }
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
    camera.position.set(0, 0.32, 3.2);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xbfd4ee, 0.62));
    var sun = new THREE.DirectionalLight(0xfff3df, 1.35);
    sun.position.set(2.6, 1.4, 2.6);
    scene.add(sun);
    var rim = new THREE.DirectionalLight(0x4f8fe0, 0.5);
    rim.position.set(-2.4, -0.6, -1.8);
    scene.add(rim);

    // звёзды
    var starGeo = new THREE.BufferGeometry();
    var starN = opts.stars || 1500;
    var pos = new Float32Array(starN * 3);
    for (var i = 0; i < starN; i++) {
      var u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rad = 22 + Math.random() * 46;
      var sq = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(th) * sq * rad;
      pos[i * 3 + 1] = u * rad;
      pos[i * 3 + 2] = Math.sin(th) * sq * rad;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe4ff, size: 0.22, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
    scene.add(stars);

    var tiltGroup = new THREE.Group();
    tiltGroup.rotation.x = TILT;
    scene.add(tiltGroup);
    var globe = new THREE.Group();
    tiltGroup.add(globe);

    var earthGeo = new THREE.SphereGeometry(1, 72, 48);
    var earthMat = new THREE.MeshStandardMaterial({
      map: tex.earth, roughness: 0.86, metalness: 0.02,
      emissive: new THREE.Color(0xffc27a), emissiveMap: tex.night, emissiveIntensity: 0.42
    });
    var earth = new THREE.Mesh(earthGeo, earthMat);
    globe.add(earth);

    var cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(1.012, 56, 36), new THREE.MeshStandardMaterial({
      map: tex.cloud, transparent: true, opacity: 0.5, depthWrite: false, roughness: 1, metalness: 0
    }));
    globe.add(cloudMesh);

    // атмосфера
    var atmoMat = new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color(0x4f9dff) } },
      vertexShader: 'varying vec3 vNormal; void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vNormal; uniform vec3 glowColor; void main(){ float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2); gl_FragColor = vec4(glowColor, 1.0) * clamp(intensity, 0.0, 1.6); }',
      side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
    });
    var atmo = new THREE.Mesh(new THREE.SphereGeometry(1.16, 48, 32), atmoMat);
    scene.add(atmo);

    // орбитальное кольцо
    var ringMat = new THREE.MeshBasicMaterial({ color: 0x69b7ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    var ring = new THREE.Mesh(new THREE.RingGeometry(1.46, 1.475, 128), ringMat);
    ring.rotation.x = Math.PI / 2.25;
    ring.rotation.z = 0.3;
    scene.add(ring);

    // маркеры стран
    var markerObjs = {};
    var pinMat;
    if (opts.markers) {
      COUNTRIES.forEach(function (c) {
        var dir = latLonToVec3(c.lat, c.lon, 1);
        var spMat = new THREE.SpriteMaterial({ map: glowSpriteTex(), color: new THREE.Color(c.accent), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
        var sp = new THREE.Sprite(spMat);
        sp.position.copy(dir.clone().multiplyScalar(1.025));
        sp.scale.set(0.17, 0.17, 1);
        globe.add(sp);
        // точка-ядро
        var dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        dot.position.copy(dir.clone().multiplyScalar(1.03));
        globe.add(dot);
        markerObjs[c.key] = { sprite: sp, dir: dir, country: c, dot: dot };
      });
    }

    function resize() {
      var w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      var rw = Math.max(1, Math.floor(w * renderer.getPixelRatio()));
      var rh = Math.max(1, Math.floor(h * renderer.getPixelRatio()));
      if (canvas.width !== rw || canvas.height !== rh) { renderer.setSize(w, h, false); }
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    return {
      renderer: renderer, scene: scene, camera: camera, earth: earth, cloudMesh: cloudMesh,
      stars: stars, ring: ring, tiltGroup: tiltGroup, globe: globe, markerObjs: markerObjs,
      resize: resize
    };
  }

  // ============================================================ фон экрана входа
  var auth = null;
  function startAuth(canvasId) {
    if (auth && auth.running) return;
    var canvas = typeof canvasId === 'string' ? document.getElementById(canvasId) : canvasId;
    if (!canvas || !window.THREE) return;
    if (!auth || auth.canvas !== canvas) {
      var sc = createGlobeScene(canvas, { markers: false, stars: 1500 });
      if (!sc) return;
      auth = { canvas: canvas, sc: sc, running: false, raf: 0, spin: 2.4, t0: performance.now(), onResize: null };
      auth.onResize = function () {
        if (!auth) return;
        auth.sc.resize();
        layoutAuthCamera(auth.sc, canvas);
      };
      window.addEventListener('resize', auth.onResize);
    }
    var sc = auth.sc;
    sc.resize();
    layoutAuthCamera(sc, canvas);
    auth.running = true;
    auth.t0 = performance.now();
    var step = function () {
      if (!auth || !auth.running) return;
      var now = performance.now();
      var dt = Math.min(0.05, (now - auth.t0) / 1000 || 0.016);
      auth.t0 = now;
      sc.globe.rotation.y += 0.085 * dt;
      sc.cloudMesh.rotation.y += 0.014 * dt;
      sc.stars.rotation.y += 0.004 * dt;
      if (sc.ring) sc.ring.rotation.z += 0.02 * dt;
      sc.renderer.render(sc.scene, sc.camera);
      auth.raf = requestAnimationFrame(step);
    };
    step();
  }
  function layoutAuthCamera(sc, canvas) {
    var w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    var aspect = w / Math.max(1, h);
    sc.camera.aspect = aspect;
    if (aspect > 1.05) {
      sc.camera.position.set(0, 0.22, 5.0);
      sc.camera.lookAt(-1.78, -0.26, 0);
    } else {
      sc.camera.position.set(0, 0.1, 5.6);
      sc.camera.lookAt(0, -0.85, 0);
    }
    sc.camera.updateProjectionMatrix();
  }
  function stopAuth() {
    if (auth) { auth.running = false; cancelAnimationFrame(auth.raf); }
  }

  // ============================================================ интерактивная планета
  function mount(container, opts) {
    opts = opts || {};
    if (!container || !window.THREE) return null;
    var canvas = container.querySelector('canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'planet-canvas';
      container.insertBefore(canvas, container.firstChild);
    }
    var sc = createGlobeScene(canvas, { markers: true, stars: 1800 });
    if (!sc) return null;
    var self = {
      running: false, raf: 0, t0: performance.now(), spin: 2.6, focused: false, focusKey: null,
      drag: null, auto: true, lastInteract: 0, onSelect: opts.onSelect || null,
      camDist: 3.7, baseCam: new THREE.Vector3(0, 0.34, 3.7),
      markersEl: null, markerEls: {}, hoverKey: null, focusAnim: null, onResize: null, disposed: false
    };
    sc.camera.position.copy(self.baseCam);
    sc.camera.lookAt(0, 0, 0);

    // DOM-метки стран
    var wrap = container.querySelector('.planet-markers');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'planet-markers';
      container.appendChild(wrap);
    }
    self.markersEl = wrap;
    wrap.innerHTML = '';
    COUNTRIES.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'planet-marker';
      b.setAttribute('data-country', c.key);
      b.style.setProperty('--ac', c.accent);
      b.innerHTML = '<span class="pm-pin"></span><span class="pm-card"><span class="flag flag-' + c.key + '"></span><span class="pm-txt"><b>' + c.name + '</b><small>' + c.city + '</small></span></span>';
      b.addEventListener('mouseenter', function () { if (!self.focused) self.hoverKey = c.key; });
      b.addEventListener('mouseleave', function () { if (self.hoverKey === c.key) self.hoverKey = null; });
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (self.focused) return;
        select(c.key);
      });
      wrap.appendChild(b);
      self.markerEls[c.key] = b;
    });

    function select(key) {
      if (self.focused) return;
      var mk = sc.markerObjs[key];
      if (!mk) return;
      self.focused = true;
      self.focusKey = key;
      self.auto = false;
      var d = mk.dir.clone(); // локальное направление маркера
      var tiltNow = sc.tiltGroup.rotation.x;
      // целевой поворот по Y: маркер уходит в плоскость YZ (x=0, z>0), затем наклон X
      var targetYaw = Math.atan2(-d.x, d.z);
      var curYaw = sc.globe.rotation.y;
      while (targetYaw - curYaw > Math.PI) targetYaw -= Math.PI * 2;
      while (targetYaw - curYaw < -Math.PI) targetYaw += Math.PI * 2;
      var worldDir = d.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), targetYaw).applyAxisAngle(new THREE.Vector3(1, 0, 0), tiltNow);
      self.focusAnim = {
        t0: performance.now(), dur: 1350,
        fromYaw: curYaw, toYaw: targetYaw,
        fromCam: sc.camera.position.clone(),
        toCam: worldDir.clone().multiplyScalar(2.15),
        key: key, done: false
      };
      COUNTRIES.forEach(function (c) { var el = self.markerEls[c.key]; if (el) el.classList.toggle('pm-active', c.key === key); });
    }

    function reset() {
      self.focused = false; self.focusKey = null; self.focusAnim = null; self.auto = true;
      sc.tiltGroup.rotation.x = TILT;
      sc.camera.position.copy(self.baseCam);
      sc.camera.lookAt(0, 0, 0);
      COUNTRIES.forEach(function (c) { var el = self.markerEls[c.key]; if (el) el.classList.remove('pm-active'); });
    }

    // взаимодействие: перетаскивание и зум
    canvas.addEventListener('pointerdown', function (e) {
      if (self.focused) return;
      self.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      self.auto = false;
      self.lastInteract = performance.now();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!self.drag || self.focused) return;
      var dx = e.clientX - self.drag.x, dy = e.clientY - self.drag.y;
      self.drag.x = e.clientX; self.drag.y = e.clientY;
      self.drag.moved += Math.abs(dx) + Math.abs(dy);
      sc.globe.rotation.y += dx * 0.0058;
      sc.tiltGroup.rotation.x = clamp(sc.tiltGroup.rotation.x + dy * 0.0042, -0.95, 1.05);
      self.lastInteract = performance.now();
    });
    function endDrag(e) {
      if (self.drag) {
        self.drag = null;
        self.lastInteract = performance.now();
        canvas.style.cursor = 'grab';
      }
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', function (e) {
      if (self.focused) return;
      e.preventDefault();
      self.camDist = clamp(self.camDist + e.deltaY * 0.0016, 2.15, 5.2);
      self.baseCam.set(0, 0.34 * (self.camDist / 3.7), self.camDist);
      sc.camera.position.copy(self.baseCam);
      sc.camera.lookAt(0, 0, 0);
      self.lastInteract = performance.now();
    }, { passive: false });
    canvas.style.cursor = 'grab';

    self.onResize = function () { if (!self.running) sc.resize(); };
    window.addEventListener('resize', self.onResize);

    function projectMarkers() {
      var w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      var tmp = new THREE.Vector3();
      COUNTRIES.forEach(function (c) {
        var mk = sc.markerObjs[c.key]; var el = self.markerEls[c.key];
        if (!mk || !el) return;
        mk.sprite.getWorldPosition(tmp);
        var n = tmp.clone().normalize();
        var toCam = sc.camera.position.clone().sub(tmp).normalize();
        var facing = n.dot(toCam);
        var v = tmp.clone().project(sc.camera);
        var x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
        var vis = facing > 0.06 && v.z < 1;
        el.style.left = x.toFixed(1) + 'px';
        el.style.top = y.toFixed(1) + 'px';
        el.classList.toggle('pm-hidden', !vis);
        el.classList.toggle('pm-hover', self.hoverKey === c.key);
        var s = 1 + (facing > 0.75 ? 0.16 : 0);
        el.style.setProperty('--sc', String(self.hoverKey === c.key ? 1.12 : s));
        // пульсация маркера
        var pulse = 0.17 + 0.035 * Math.sin(performance.now() * 0.004 + c.lat);
        mk.sprite.scale.set(pulse, pulse, 1);
      });
    }

    function frame() {
      if (!self.running) return;
      var now = performance.now();
      var dt = Math.min(0.05, (now - self.t0) / 1000 || 0.016);
      self.t0 = now;
      if (self.focusAnim) {
        var fa = self.focusAnim;
        var t = clamp((now - fa.t0) / fa.dur, 0, 1);
        var k = ease(t);
        sc.globe.rotation.y = fa.fromYaw + (fa.toYaw - fa.fromYaw) * k;
        sc.camera.position.lerpVectors(fa.fromCam, fa.toCam, k);
        sc.camera.lookAt(0, 0, 0);
        if (t >= 1 && !fa.done) {
          fa.done = true;
          setTimeout(function () {
            if (self.onSelect) { try { self.onSelect(fa.key); } catch (e) { /* ignore */ } }
            self.focusAnim = null;
          }, 420);
        }
      } else if (!self.focused) {
        var idle = now - self.lastInteract > 1800;
        if (self.auto && idle) sc.globe.rotation.y += 0.075 * dt;
      }
      sc.cloudMesh.rotation.y += 0.01 * dt;
      sc.stars.rotation.y += 0.003 * dt;
      if (sc.ring) sc.ring.rotation.z += 0.02 * dt;
      projectMarkers();
      sc.renderer.render(sc.scene, sc.camera);
      self.raf = requestAnimationFrame(frame);
    }

    self.start = function () {
      if (self.running) return;
      sc.resize();
      self.t0 = performance.now();
      self.running = true;
      self.raf = requestAnimationFrame(frame);
    };
    self.stop = function () {
      self.running = false;
      cancelAnimationFrame(self.raf);
    };
    self.reset = reset;
    self.resize = function () { sc.resize(); if (!self.focused) { sc.camera.position.copy(self.baseCam); sc.camera.lookAt(0, 0, 0); } };
    self.select = select;
    self.dispose = function () {
      self.stop();
      window.removeEventListener('resize', self.onResize);
      try { sc.renderer.dispose(); } catch (e) { /* ignore */ }
      self.disposed = true;
    };
    // старт по умолчанию
    sc.resize();
    self.start();
    return self;
  }

  window.AIRoomPlanet = {
    COUNTRIES: COUNTRIES,
    startAuth: startAuth,
    stopAuth: stopAuth,
    mount: mount
  };
})();
