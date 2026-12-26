function startJungle() {
  'use strict';
  var errorBox = document.getElementById('error');
  function showError(msg) { errorBox.style.display = 'block'; errorBox.textContent = msg; }
  window.addEventListener('error', function (e) { showError('Something failed while growing the jungle: ' + (e.message || e.type)); });
  window.addEventListener('unhandledrejection', function (e) { var m = e.reason && e.reason.message || e.reason; if (/pointer lock/i.test(String(m))) return; showError('Something failed while growing the jungle: ' + m); });

  /* ---------------- seeded rng + value noise ---------------- */
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rand = mulberry32(20261227);
  function hash2(x, y) {
    var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct) {
    var s = 0, amp = 0.5, f = 1, norm = 0;
    for (var i = 0; i < (oct || 4); i++) { s += amp * vnoise(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  }
  function ridged(x, y, oct) {
    var s = 0, amp = 0.55, f = 1, norm = 0;
    for (var i = 0; i < (oct || 5); i++) {
      var n = 1 - Math.abs(2 * vnoise(x * f, y * f) - 1);
      s += amp * n * n; norm += amp; amp *= 0.52; f *= 2.11;
    }
    return s / norm;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sstep(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------------- jungle height field ----------------
     Clearing + camp at (0,34). A river curves down the east side.
     Ruins plateau north-west. Jungle rim hills close the world in. */
  var CAMP = { x: 0, z: 34 };
  var RUINS = { x: -40, z: -34 };
  function riverCenterX(z) { return 26 + Math.sin(z * 0.021) * 13 + Math.sin(z * 0.007 + 2.0) * 7; }
  function riverDist(x, z) { return Math.abs(x - riverCenterX(z)); }
  function heightAt(x, z) {
    var r = Math.hypot(x, z);
    var h = 2.4
      + (fbm(x * 0.02 + 11, z * 0.02 - 5, 4) - 0.5) * 5.4
      + (fbm(x * 0.075, z * 0.075, 3) - 0.5) * 1.5;
    // rim hills: dense jungle walls
    var rim = sstep(64, 118, r);
    h += Math.pow(rim, 1.5) * (17 + ridged(x * 0.009 + 21, z * 0.009 - 8, 5) * 40);
    h += Math.pow(rim, 1.2) * (fbm(x * 0.05, z * 0.05, 3) - 0.5) * 7;
    // river channel carved to below water level (y=0)
    var rd = riverDist(x, z);
    var bed = -1.7 + (fbm(z * 0.09, 3.3, 2) - 0.5) * 0.7;
    h = lerp(h, bed, sstep(9.5, 4.2, rd));
    h = lerp(h, Math.min(h, 0.55), sstep(13, 8, rd) * 0.65); // soft banks
    // camp clearing
    var cd = Math.hypot(x - CAMP.x, z - CAMP.z);
    h = lerp(2.0, h, sstep(8, 19, cd));
    // ruins plateau
    var ud = Math.hypot(x - RUINS.x, z - RUINS.z);
    h = lerp(3.4, h, sstep(11, 22, ud));
    return h;
  }
  function slopeAt(x, z) {
    var e = 1.4;
    var dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    var dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  /* ---------------- canvas textures (all drawn in code) ---------------- */
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  var GREENS = ['#173d1e', '#1e4d24', '#26602c', '#2f7034', '#3a823e', '#4a9448', '#5da653'];
  function leafShape(g, x, y, len, ang, wid, col) {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(wid, -len * 0.42, 0, -len);
    g.quadraticCurveTo(-wid, -len * 0.42, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(12,40,16,0.55)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len * 0.96); g.stroke();
    g.restore();
  }
  // Canopy leaf-cluster card: hundreds of overlapping broad leaves.
  var canopyTex = canvasTex(256, 256, function (g) {
    g.clearRect(0, 0, 256, 256);
    for (var i = 0; i < 340; i++) {
      var a = rand() * Math.PI * 2, d = Math.pow(rand(), 0.6) * 108;
      var x = 128 + Math.cos(a) * d, y = 132 + Math.sin(a) * d * 0.92;
      leafShape(g, x, y, 20 + rand() * 34, rand() * Math.PI * 2, 6 + rand() * 8,
        GREENS[(rand() * GREENS.length) | 0]);
    }
  });
  // Palm frond: central rib with many thin leaflets.
  var frondTex = canvasTex(256, 256, function (g) {
    g.clearRect(0, 0, 256, 256);
    for (var f = 0; f < 7; f++) {
      var baseAng = -Math.PI / 2 + (f / 6 - 0.5) * 1.9;
      var len = 118 + rand() * 30 - Math.abs(f / 6 - 0.5) * 44;
      var bx = 128, by = 250;
      var ex = bx + Math.cos(baseAng) * len, ey = by + Math.sin(baseAng) * len + len * 0.34;
      var mx = bx + Math.cos(baseAng) * len * 0.55, my = by + Math.sin(baseAng) * len * 0.55;
      g.strokeStyle = 'rgba(70,84,34,0.95)'; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      for (var i = 0; i < 40; i++) {
        var t = 0.08 + 0.92 * (i / 40);
        var px = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * mx + t * t * ex;
        var py = (1 - t) * (1 - t) * by + 2 * (1 - t) * t * my + t * t * ey;
        var ll = (26 - t * 15) * (0.8 + rand() * 0.4);
        for (var k = -1; k <= 1; k += 2) {
          var la = baseAng + k * (0.95 + rand() * 0.3) + 0.5;
          g.strokeStyle = GREENS[2 + ((rand() * 5) | 0)];
          g.globalAlpha = 0.8 + rand() * 0.2; g.lineWidth = 2.4;
          g.beginPath(); g.moveTo(px, py);
          g.lineTo(px + Math.cos(la) * ll, py + Math.sin(la) * ll + ll * 0.42);
          g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
  });
  // Fern / understory fan.
  var fernTex = canvasTex(256, 256, function (g) {
    g.clearRect(0, 0, 256, 256);
    for (var f = 0; f < 15; f++) {
      var ang = -Math.PI / 2 + (f / 14 - 0.5) * 2.3 + (rand() - 0.5) * 0.14;
      var len = 96 + rand() * 96 - Math.abs(f / 14 - 0.5) * 70;
      var bx = 128 + (rand() - 0.5) * 30, by = 252;
      var ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len + len * 0.30;
      var mx = bx + Math.cos(ang) * len * 0.5, my = by + Math.sin(ang) * len * 0.5;
      g.strokeStyle = 'rgba(46,74,30,0.9)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      for (var i = 0; i < 34; i++) {
        var t = 0.1 + 0.9 * (i / 34);
        var px = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * mx + t * t * ex;
        var py = (1 - t) * (1 - t) * by + 2 * (1 - t) * t * my + t * t * ey;
        var ll = (17 - t * 10) * (0.75 + rand() * 0.5);
        for (var k = -1; k <= 1; k += 2) {
          var la = ang + k * (0.9 + rand() * 0.35) + 0.42;
          g.strokeStyle = GREENS[1 + ((rand() * 6) | 0)];
          g.globalAlpha = 0.78 + rand() * 0.22; g.lineWidth = 2.6;
          g.beginPath(); g.moveTo(px, py);
          g.lineTo(px + Math.cos(la) * ll, py + Math.sin(la) * ll + ll * 0.36);
          g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
  });
  // Banana / elephant-ear leaf cluster.
  var bananaTex = canvasTex(256, 256, function (g) {
    g.clearRect(0, 0, 256, 256);
    for (var i = 0; i < 9; i++) {
      var ang = -Math.PI / 2 + (i / 8 - 0.5) * 2.1 + (rand() - 0.5) * 0.2;
      var len = 130 + rand() * 92 - Math.abs(i / 8 - 0.5) * 66;
      leafShape(g, 128 + (rand() - 0.5) * 24, 252, len, ang + Math.PI / 2 + Math.PI, 20 + rand() * 15,
        GREENS[2 + ((rand() * 5) | 0)]);
    }
  });
  // Hanging vine strand.
  var vineTex = canvasTex(128, 256, function (g) {
    g.clearRect(0, 0, 128, 256);
    for (var s = 0; s < 5; s++) {
      var x = 18 + s * 24 + (rand() - 0.5) * 8;
      g.strokeStyle = 'rgba(52,80,36,0.95)'; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(x, 0);
      g.bezierCurveTo(x + 9, 70, x - 9, 150, x + (rand() - 0.5) * 14, 256);
      g.stroke();
      for (var i = 0; i < 15; i++) {
        var y = 12 + i * 16 + rand() * 7;
        var lx = x + Math.sin(y * 0.045 + s) * 7;
        leafShape(g, lx, y, 15 + rand() * 13, (rand() - 0.5) * 2.4, 5 + rand() * 4,
          GREENS[1 + ((rand() * 6) | 0)]);
      }
    }
  });
  var grassTex = canvasTex(128, 128, function (g) {
    g.clearRect(0, 0, 128, 128);
    for (var i = 0; i < 130; i++) {
      var bx = 8 + rand() * 112, len = 44 + rand() * 76;
      var bend = (rand() - 0.5) * 36;
      g.strokeStyle = GREENS[1 + ((rand() * 6) | 0)];
      g.globalAlpha = 0.75 + rand() * 0.25;
      g.lineWidth = 2 + rand() * 1.8;
      g.beginPath(); g.moveTo(bx, 128);
      g.quadraticCurveTo(bx + bend * 0.3, 128 - len * 0.6, bx + bend, 128 - len);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
  function makeFlowerTex(petal, centre) {
    return canvasTex(128, 128, function (g) {
      g.clearRect(0, 0, 128, 128);
      for (var i = 0; i < 42; i++) {
        var bx = 10 + rand() * 108, len = 40 + rand() * 66;
        g.strokeStyle = GREENS[2 + ((rand() * 4) | 0)];
        g.globalAlpha = 0.8; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(bx, 128);
        g.quadraticCurveTo(bx + (rand() - 0.5) * 14, 128 - len * 0.6, bx + (rand() - 0.5) * 22, 128 - len);
        g.stroke();
      }
      g.globalAlpha = 1;
      for (var f = 0; f < 26; f++) {
        var fx = 8 + rand() * 112, fy = 18 + rand() * 78, fr = 4.5 + rand() * 5.5;
        for (var p = 0; p < 6; p++) {
          var pa = (p / 6) * Math.PI * 2;
          g.fillStyle = petal;
          g.beginPath();
          g.ellipse(fx + Math.cos(pa) * fr * 0.72, fy + Math.sin(pa) * fr * 0.72, fr * 0.62, fr * 0.4, pa, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = centre;
        g.beginPath(); g.arc(fx, fy, fr * 0.42, 0, Math.PI * 2); g.fill();
      }
    });
  }
  var flowerTexes = [
    makeFlowerTex('#e85d75', '#ffd94d'),
    makeFlowerTex('#f2f0e6', '#ffb02e'),
    makeFlowerTex('#b478e8', '#ffe27a'),
    makeFlowerTex('#ff8c42', '#8a3b12')
  ];
  // Mossy cut stone for the ruins.
  var stoneTex = canvasTex(256, 256, function (g) {
    g.fillStyle = '#6d6a5e'; g.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 2600; i++) {
      var x = rand() * 256, y = rand() * 256, s = 2 + rand() * 9;
      var v = 86 + rand() * 62;
      g.fillStyle = 'rgba(' + (v | 0) + ',' + ((v * 0.98) | 0) + ',' + ((v * 0.86) | 0) + ',0.5)';
      g.fillRect(x, y, s, s * 0.7);
    }
    g.strokeStyle = 'rgba(40,38,30,0.65)'; g.lineWidth = 3;
    for (var r = 0; r <= 4; r++) { g.beginPath(); g.moveTo(0, r * 64); g.lineTo(256, r * 64); g.stroke(); }
    for (var r2 = 0; r2 < 4; r2++) {
      for (var cx = 0; cx < 3; cx++) {
        var ox = ((r2 % 2) * 42 + cx * 86) % 256;
        g.beginPath(); g.moveTo(ox, r2 * 64); g.lineTo(ox, r2 * 64 + 64); g.stroke();
      }
    }
    for (var m = 0; m < 420; m++) { // moss
      var mx2 = rand() * 256, my2 = rand() * 256, ms = 3 + rand() * 13;
      g.fillStyle = 'rgba(' + (34 + rand() * 30 | 0) + ',' + (86 + rand() * 52 | 0) + ',34,0.5)';
      g.beginPath(); g.ellipse(mx2, my2, ms, ms * 0.55, rand() * 3, 0, Math.PI * 2); g.fill();
    }
    for (var c = 0; c < 26; c++) { // cracks
      g.strokeStyle = 'rgba(34,32,26,0.5)'; g.lineWidth = 1.2;
      var px = rand() * 256, py = rand() * 256;
      g.beginPath(); g.moveTo(px, py);
      for (var s2 = 0; s2 < 5; s2++) { px += (rand() - 0.5) * 42; py += rand() * 30; g.lineTo(px, py); }
      g.stroke();
    }
  });
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  var barkTex = canvasTex(128, 256, function (g) {
    g.fillStyle = '#4a3826'; g.fillRect(0, 0, 128, 256);
    for (var i = 0; i < 90; i++) {
      var x = rand() * 128;
      g.strokeStyle = 'rgba(' + (28 + rand() * 44 | 0) + ',' + (20 + rand() * 30 | 0) + ',14,0.8)';
      g.lineWidth = 2 + rand() * 5;
      g.beginPath(); g.moveTo(x, -6);
      g.bezierCurveTo(x + (rand() - 0.5) * 16, 80, x + (rand() - 0.5) * 16, 170, x + (rand() - 0.5) * 10, 262);
      g.stroke();
    }
    for (var m = 0; m < 130; m++) {
      g.fillStyle = 'rgba(44,92,40,' + (0.16 + rand() * 0.3) + ')';
      g.beginPath(); g.ellipse(rand() * 128, rand() * 256, 4 + rand() * 12, 7 + rand() * 18, 0, 0, Math.PI * 2); g.fill();
    }
  });
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  var softTex = canvasTex(128, 128, function (g) {
    var grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });

  /* ---------------- renderer / scene ---------------- */
  var container = document.getElementById('scene');
  var isSoftware = false;
  try {
    var probeCanvas = document.createElement('canvas');
    var probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    var dbg = probeGl && probeGl.getExtension('WEBGL_debug_renderer_info');
    var rendererName = dbg ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    isSoftware = /swiftshader|llvmpipe|software rasterizer/i.test(rendererName);
  } catch (e) { isSoftware = false; }
  var renderer = new THREE.WebGLRenderer({ antialias: !isSoftware, powerPreference: 'high-performance' });
  renderer.setPixelRatio(isSoftware ? 0.55 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9db98f, 42, 260);
  var camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.4, 1400);

  var timeU = { value: 0 };
  var sunDirU = { value: new THREE.Vector3(0.45, 0.62, -0.4).normalize() };
  var sssU = { value: 0.8 };

  var sun = new THREE.DirectionalLight(0xfff0d0, 3.1);
  sun.castShadow = true;
  var smallScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
  var shadowSize = isSoftware ? 1024 : (smallScreen ? 2048 : 4096);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -105; sun.shadow.camera.right = 105;
  sun.shadow.camera.top = 105; sun.shadow.camera.bottom = -105;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.9; sun.shadow.radius = 2;
  scene.add(sun); scene.add(sun.target);
  var hemi = new THREE.HemisphereLight(0xbfe0c0, 0x2e4028, 0.62);
  scene.add(hemi);
  var bounce = new THREE.DirectionalLight(0xd8ffc8, 0.24);
  bounce.position.set(-60, 40, 80);
  scene.add(bounce);
  var moon = new THREE.DirectionalLight(0x8fb4e8, 0);
  moon.position.set(-50, 90, -40);
  scene.add(moon);

  var NOISE_GLSL = [
    'float vhash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);',
    '  return mix(mix(vhash(i), vhash(i+vec2(1,0)), u.x), mix(vhash(i+vec2(0,1)), vhash(i+vec2(1,1)), u.x), u.y); }',
    'float fbm2(vec2 p){ return (vnoise(p) * 0.667 + vnoise(p * 2.03) * 0.333); }',
    'float fbm3(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s/0.9375; }',
    'vec3 srgb3(vec3 c){ return c * c * (0.82 + 0.18 * c); }'
  ].join('\n');

  function injectWorldPos(shader) {
    shader.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWNormal;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', [
      '#include <worldpos_vertex>',
      ' vec4 wp4 = vec4(transformed, 1.0);',
      '#ifdef USE_INSTANCING',
      ' wp4 = instanceMatrix * wp4;',
      '#endif',
      ' vWPos = (modelMatrix * wp4).xyz;',
      ' vWNormal = normalize(mat3(modelMatrix) * objectNormal);'
    ].join('\n'));
    shader.fragmentShader = 'varying vec3 vWPos;\nvarying vec3 vWNormal;\n' + NOISE_GLSL + '\n' + shader.fragmentShader;
  }
  function injectSSS(shader, strength) {
    shader.uniforms.uSunDir = sunDirU;
    shader.uniforms.uSSS = sssU;
    shader.fragmentShader = 'uniform vec3 uSunDir;\nuniform float uSSS;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n' +
      ' vec3 viewDirW = normalize(cameraPosition - vWPos);\n' +
      ' float backlit = pow(max(dot(-viewDirW, normalize(uSunDir)), 0.0), 3.0);\n' +
      ' totalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.3, 0.5) * backlit * uSSS * ' + strength.toFixed(2) + ';');
  }
  function injectSway(shader, amount) {
    shader.uniforms.uTime = timeU;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n' +
      '#ifdef USE_INSTANCING\n' +
      ' float swayPhase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;\n' +
      ' transformed.x += sin(uTime * 1.5 + swayPhase) * ' + amount.toFixed(3) + ' * uv.y;\n' +
      ' transformed.z += cos(uTime * 1.15 + swayPhase * 1.7) * ' + (amount * 0.6).toFixed(3) + ' * uv.y;\n' +
      '#endif\n');
  }

  /* ---------------- sky ---------------- */
  var skyUniforms = {
    uTime: timeU,
    uSunDir: sunDirU,
    uZenith: { value: new THREE.Color(0x2f6fae) },
    uHorizon: { value: new THREE.Color(0xcfe6c8) },
    uSunColor: { value: new THREE.Color(0xfff0c8) },
    uCloud: { value: new THREE.Color(0xf4f8ee) },
    uNight: { value: 0 }
  };
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(700, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: skyUniforms,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform float uTime, uNight; uniform vec3 uSunDir, uZenith, uHorizon, uSunColor, uCloud;',
        NOISE_GLSL,
        'void main(){',
        ' vec3 d = normalize(vDir);',
        ' float h = clamp(d.y, -0.08, 1.0);',
        ' vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.52, h), 0.72));',
        ' float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);',
        ' col += uSunColor * (pow(sunAmt, 650.0) * 3.0 + pow(sunAmt, 28.0) * 0.4 + pow(sunAmt, 4.0) * 0.13) * (1.0 - uNight * 0.92);',
        // moon
        ' vec3 moonDir = normalize(vec3(-0.42, 0.62, -0.35));',
        ' float moonAmt = max(dot(d, moonDir), 0.0);',
        ' col += vec3(0.82, 0.88, 1.0) * (pow(moonAmt, 1400.0) * 2.2 + pow(moonAmt, 60.0) * 0.16) * uNight;',
        // stars
        ' if (uNight > 0.02 && d.y > 0.02) {',
        '   vec2 sp = d.xz / (d.y + 0.35) * 34.0;',
        '   float star = step(0.992, vhash(floor(sp))) * (0.55 + 0.45 * sin(uTime * 2.6 + vhash(floor(sp) + 7.0) * 40.0));',
        '   col += vec3(0.9, 0.94, 1.0) * star * uNight * smoothstep(0.02, 0.3, d.y);',
        ' }',
        ' col = mix(col, uHorizon * 1.05, pow(1.0 - abs(d.y), 9.0) * 0.5);',
        ' if (d.y > 0.015) {',
        '   vec2 cp = d.xz / (d.y + 0.18);',
        '   float cl = fbm2(cp * 1.2 + vec2(uTime * 0.007, 0.0));',
        '   float cl2 = fbm2(cp * 3.0 - vec2(uTime * 0.01, 3.7));',
        '   float cover = smoothstep(0.62, 0.92, cl * 0.72 + cl2 * 0.38);',
        '   float band = smoothstep(0.015, 0.14, d.y) * smoothstep(0.85, 0.34, d.y);',
        '   vec3 cloudCol = mix(uCloud * 0.72, uCloud * 1.1 + uSunColor * 0.3, pow(sunAmt, 2.0));',
        '   col = mix(col, cloudCol, cover * band * 0.38 * (1.0 - uNight * 0.55));',
        ' }',
        ' gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    })
  );
  sky.renderOrder = -10;
  scene.add(sky);

  /* ---------------- terrain (displacement + procedural moss/dirt/rock) ---------------- */
  var terrainMat = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 });
  terrainMat.onBeforeCompile = function (shader) {
    injectWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
      '#include <map_fragment>',
      ' vec3 P = vWPos;',
      ' float slope = 1.0 - clamp(vWNormal.y, 0.0, 1.0);',
      ' float nLarge = fbm2(P.xz * 0.03);',
      ' float nMid = fbm2(P.xz * 0.18 + 13.1);',
      ' float nFine = fbm2(P.xz * 1.5 + 47.7);',
      ' float nMicro = vnoise(P.xz * 6.5);',
      // jungle floor: deep moss, leaf litter, dirt
      ' vec3 moss = mix(srgb3(vec3(0.07,0.19,0.08)), srgb3(vec3(0.16,0.33,0.13)), nLarge);',
      ' moss *= 0.72 + nFine * 0.55;',
      ' vec3 litter = mix(srgb3(vec3(0.24,0.17,0.09)), srgb3(vec3(0.38,0.27,0.14)), nMid);',
      ' litter *= 0.7 + nMicro * 0.55;',
      ' vec3 ground = mix(moss, litter, smoothstep(0.48, 0.78, nMid + (nLarge - 0.5) * 0.35) * 0.75);',
      ' ground = mix(ground, srgb3(vec3(0.20,0.36,0.15)) * (0.8 + nFine * 0.4), smoothstep(0.6, 0.9, nLarge) * 0.5);',
      // exposed rock on steep ground and rim hills, moss creeping over it
      ' vec3 rock = mix(srgb3(vec3(0.30,0.29,0.26)), srgb3(vec3(0.48,0.46,0.40)), nMid);',
      ' rock *= 0.6 + nFine * 0.8;',
      ' rock = mix(rock, srgb3(vec3(0.13,0.28,0.13)), smoothstep(0.45, 0.8, nFine) * 0.55);',
      ' float rockW = smoothstep(0.34, 0.62, slope + (nLarge - 0.5) * 0.16);',
      ' ground = mix(ground, rock, rockW);',
      // sandy mud at the river banks, dark bed below water
      ' float bankW = smoothstep(1.5, 0.25, P.y);',
      ' vec3 mud = mix(srgb3(vec3(0.36,0.29,0.18)), srgb3(vec3(0.24,0.19,0.12)), nFine);',
      ' ground = mix(ground, mud * (0.75 + nMicro * 0.45), bankW * 0.85);',
      ' ground = mix(ground, srgb3(vec3(0.10,0.14,0.10)), smoothstep(0.05, -1.6, P.y));',
      ' diffuseColor.rgb = ground;'
    ].join('\n'));
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.97, 0.42, smoothstep(1.1, 0.0, vWPos.y));');
  };
  terrainMat.customProgramCacheKey = function () { return 'jungle-terrain'; };

  (function buildTerrain() {
    var SIZE = 430, SEG = isSoftware ? 190 : 290;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var k = 1.3, sinhK = Math.sinh(k);
    for (var i = 0; i < pos.count; i++) {
      var ux = pos.getX(i) / (SIZE / 2), uz = pos.getZ(i) / (SIZE / 2);
      var x = (SIZE / 2) * Math.sinh(k * ux) / sinhK;
      var z = (SIZE / 2) * Math.sinh(k * uz) / sinhK;
      pos.setXYZ(i, x, heightAt(x, z), z);
    }
    geo.computeVertexNormals();
    var terrain = new THREE.Mesh(geo, terrainMat);
    terrain.castShadow = true;
    terrain.receiveShadow = true;
    scene.add(terrain);
  })();

  /* ---------------- river: planar reflection + animated normals ---------------- */
  var reflRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType });
  var waterUniforms = {
    uTime: timeU,
    uSunDir: sunDirU,
    uReflect: { value: reflRT.texture },
    uTexMatrix: { value: new THREE.Matrix4() },
    uDeep: { value: new THREE.Color(0x10342c) },
    uShallow: { value: new THREE.Color(0x2a6650) },
    uSunColor: { value: new THREE.Color(0xfff0d0) },
    uFogColor: { value: new THREE.Color(0x9db98f) },
    uFogNear: { value: 42 }, uFogFar: { value: 260 }
  };
  var water = (function () {
    // ribbon geometry following the river curve
    var SEG = 90, HALF = 8.5, verts = [], idx = [];
    for (var i = 0; i <= SEG; i++) {
      var z = -150 + (i / SEG) * 300;
      var cx = riverCenterX(z);
      verts.push(cx - HALF, 0.02, z, cx + HALF, 0.02, z);
      if (i < SEG) {
        var a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    var mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      uniforms: waterUniforms,
      vertexShader: [
        'uniform mat4 uTexMatrix;',
        'varying vec4 vProj; varying vec3 vW;',
        'void main(){',
        ' vec4 wp = modelMatrix * vec4(position, 1.0);',
        ' vW = wp.xyz;',
        ' vProj = uTexMatrix * vec4(position, 1.0);',
        ' gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uReflect;',
        'uniform float uTime, uFogNear, uFogFar;',
        'uniform vec3 uSunDir, uDeep, uShallow, uSunColor, uFogColor;',
        'varying vec4 vProj; varying vec3 vW;',
        NOISE_GLSL,
        'void main(){',
        ' vec2 p = vW.xz;',
        // flow: noise scrolling downstream (+z)
        ' float n1 = fbm2(vec2(p.x * 0.5, p.y * 0.22 - uTime * 0.32));',
        ' float n2 = fbm2(vec2(p.x * 1.7 + 4.0, p.y * 0.8 - uTime * 0.75));',
        ' float n3 = vnoise(vec2(p.x * 5.0, p.y * 2.4 - uTime * 1.7));',
        ' float hC = n1 * 0.55 + n2 * 0.32 + n3 * 0.13;',
        ' vec3 N = normalize(vec3((n1 - 0.5) * 0.36 + (n3 - 0.5) * 0.18, 1.0,',
        '                         (n2 - 0.5) * 0.30 + (n1 - n3) * 0.14));',
        ' vec3 V = normalize(cameraPosition - vW);',
        ' float fres = 0.028 + 0.972 * pow(1.0 - max(dot(V, N), 0.0), 5.0);',
        ' vec2 ruv = vProj.xy / max(vProj.w, 0.0001);',
        ' ruv += N.xz * 0.05;',
        ' vec3 refl = texture2D(uReflect, clamp(ruv, 0.001, 0.999)).rgb;',
        ' vec3 body = mix(uDeep, uShallow, hC * 0.4);',
        ' vec3 col = mix(body, refl * 1.02, clamp(fres * 1.5, 0.10, 0.88));',
        ' col = mix(col, uFogColor * 0.5 + uShallow * 0.45, fres * 0.36);',
        // foam streaks in the current
        ' float foam = smoothstep(0.78, 0.95, fbm2(vec2(p.x * 2.6, p.y * 0.55 - uTime * 1.15))) * 0.35;',
        ' col += vec3(0.9, 0.97, 0.92) * foam;',
        ' vec3 H = normalize(V + normalize(uSunDir));',
        ' float spec = pow(max(dot(N, H), 0.0), 240.0) * 2.4 + pow(max(dot(N, H), 0.0), 36.0) * 0.2;',
        ' col += uSunColor * spec;',
        ' float fogF = smoothstep(uFogNear, uFogFar, length(cameraPosition - vW));',
        ' col = mix(col, uFogColor, fogF * 0.85);',
        ' gl_FragColor = vec4(col, 0.96);',
        '}'
      ].join('\n')
    }));
    mesh.renderOrder = 2;
    scene.add(mesh);
    return mesh;
  })();

  /* ---------------- mist + god-ray shafts ---------------- */
  var reflHide = [water];
  var mistUniforms = { uTime: timeU, uOpacity: { value: 0.34 }, uColor: { value: new THREE.Color(0xdceccf) } };
  (function buildMist() {
    var spots = [];
    for (var i = 0; i < 7; i++) {
      var z = -70 + i * 22;
      spots.push([riverCenterX(z), z, 34, 20]);
    }
    spots.push([CAMP.x, CAMP.z - 14, 46, 30], [RUINS.x, RUINS.z, 40, 30], [-14, -6, 52, 34]);
    [0.7, 1.5].forEach(function (y, idx) {
      spots.forEach(function (s, si) {
        var mist = new THREE.Mesh(
          new THREE.PlaneGeometry(s[2], s[3]),
          new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, fog: false,
            uniforms: mistUniforms,
            vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
            fragmentShader: [
              'varying vec2 vUv; uniform float uTime, uOpacity; uniform vec3 uColor;',
              NOISE_GLSL,
              'void main(){',
              ' vec2 c = (vUv - 0.5) * 2.0;',
              ' float fall = smoothstep(1.0, 0.3, length(c));',
              ' float n = fbm2(vUv * vec2(4.5, 3.0) + vec2(uTime * 0.02, uTime * 0.006) + ' + (idx * 7.3 + si * 3.1).toFixed(1) + ');',
              ' float n2 = fbm2(vUv * vec2(10.0, 6.5) - vec2(uTime * 0.026, 0.0) + ' + (idx * 3.1 + si).toFixed(1) + ');',
              ' float a = fall * smoothstep(0.4, 0.85, n * 0.7 + n2 * 0.45) * uOpacity;',
              ' gl_FragColor = vec4(uColor, a);',
              '}'
            ].join('\n')
          })
        );
        mist.rotation.x = -Math.PI / 2;
        mist.rotation.z = si * 0.7;
        mist.position.set(s[0], Math.max(heightAt(s[0], s[1]), 0) + y, s[1]);
        mist.renderOrder = 6 + idx;
        scene.add(mist);
        reflHide.push(mist);
      });
    });
  })();
  var rayMats = [];
  (function buildRays() {
    // slanted additive shafts through canopy gaps
    var rayTex = canvasTex(64, 256, function (g) {
      var grad = g.createLinearGradient(0, 0, 64, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.85)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 256);
      var fade = g.createLinearGradient(0, 0, 0, 256);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = fade; g.fillRect(0, 0, 64, 256);
    });
    var spots = [[-8, 18], [10, 6], [-22, -12], [16, -26], [-34, -24], [2, -44], [24, 30], [-16, 44]];
    spots.forEach(function (s, i) {
      var mat = new THREE.MeshBasicMaterial({
        map: rayTex, transparent: true, opacity: 0.10, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: 0xffe9b0
      });
      rayMats.push(mat);
      for (var k = 0; k < 2; k++) {
        var ray = new THREE.Mesh(new THREE.PlaneGeometry(4.5 + (i % 3) * 1.6, 34), mat);
        ray.position.set(s[0], heightAt(s[0], s[1]) + 13, s[1]);
        ray.rotation.set(0.22, k * Math.PI / 2 + i * 0.6, 0.34);
        ray.renderOrder = 8;
        scene.add(ray);
        reflHide.push(ray);
      }
    });
  })();

  /* ---------------- vegetation (alpha-cut cards + instancing) ---------------- */
  function crossedPlanes(n) {
    var parts = [];
    for (var i = 0; i < n; i++) {
      var p = new THREE.PlaneGeometry(1, 1);
      p.translate(0, 0.5, 0);
      p.rotateY((i / n) * Math.PI);
      parts.push(p);
    }
    return THREE.BufferGeometryUtils.mergeGeometries(parts);
  }
  function scatter(count, accept) {
    var out = [], tries = 0;
    while (out.length < count && tries < count * 60) {
      tries++;
      var p = accept();
      if (p) out.push(p);
    }
    return out;
  }
  var dummy = new THREE.Object3D(), tmpCol = new THREE.Color();
  function cardMaterial(tex, key, sss, sway) {
    var mat = new THREE.MeshStandardMaterial({
      map: tex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, metalness: 0
    });
    mat.onBeforeCompile = function (shader) { injectWorldPos(shader); injectSSS(shader, sss); injectSway(shader, sway); };
    mat.customProgramCacheKey = function () { return key; };
    return mat;
  }
  function instancedCards(tex, key, spots, sss, sway, shadow) {
    var geo = crossedPlanes(2);
    var mat = cardMaterial(tex, key, sss, sway);
    var mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.4 });
    spots.forEach(function (s, i) {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.tilt || 0, s.rot || 0, 0);
      dummy.scale.set(s.w, s.h, s.w);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      var t = s.tint || 1;
      mesh.setColorAt(i, tmpCol.setRGB(t * 0.94, t, t * 0.9));
    });
    mesh.castShadow = !!shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function jungleSpot(minR, maxR) {
    var a = rand() * Math.PI * 2, d = minR + Math.pow(rand(), 0.8) * (maxR - minR);
    return { x: Math.cos(a) * d, z: Math.sin(a) * d };
  }
  function groundOK(x, z, minH) {
    var h = heightAt(x, z);
    if (h < (minH === undefined ? 0.35 : minH)) return null;
    if (riverDist(x, z) < 7.5) return null;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < 7) return null;
    if (Math.hypot(x - RUINS.x, z - RUINS.z) < 9) return null;
    if (slopeAt(x, z) > 1.15) return null;
    return h;
  }

  var treeColliders = [];
  (function buildCanopy() {
    var trees = scatter(isSoftware ? 150 : 300, function () {
      var p = jungleSpot(9, 108);
      var h = groundOK(p.x, p.z, 0.3);
      if (h === null) return null;
      var density = 0.3 + 0.7 * sstep(16, 52, Math.hypot(p.x, p.z));
      if (rand() > density) return null;
      return { x: p.x, y: h - 0.3, z: p.z, s: 0.85 + rand() * 0.85, rot: rand() * Math.PI * 2, tint: 0.8 + rand() * 0.45 };
    });
    var trunkGeo = new THREE.CylinderGeometry(0.32, 0.62, 11, 7);
    trunkGeo.translate(0, 5.5, 0);
    var trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 1 });
    var trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    // buttress roots: flattened cones at the base
    var rootGeo = new THREE.ConeGeometry(1.5, 2.6, 7);
    rootGeo.translate(0, 1.1, 0);
    var roots = new THREE.InstancedMesh(rootGeo, trunkMat, trees.length);
    var canopySpots = [];
    trees.forEach(function (t, i) {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set((rand() - 0.5) * 0.06, t.rot, (rand() - 0.5) * 0.06);
      dummy.scale.set(t.s, t.s * (0.95 + rand() * 0.5), t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      roots.setMatrixAt(i, dummy.matrix);
      if (Math.hypot(t.x, t.z) < 86) treeColliders.push({ x: t.x, z: t.z, r: 0.85 * t.s });
      var topY = t.y + 10.6 * t.s;
      var blobs = isSoftware ? 4 : 6;
      for (var b = 0; b < blobs; b++) {
        var ba = (b / blobs) * Math.PI * 2 + t.rot;
        var bd = b === 0 ? 0 : (2.2 + rand() * 2.4) * t.s;
        canopySpots.push({
          x: t.x + Math.cos(ba) * bd, y: topY - 1.6 + rand() * 3.2 - (b === 0 ? -1.4 : 0), z: t.z + Math.sin(ba) * bd,
          w: (8.5 + rand() * 5) * t.s, h: (6 + rand() * 3.4) * t.s,
          rot: rand() * Math.PI, tint: t.tint * (0.85 + rand() * 0.3)
        });
      }
    });
    trunks.castShadow = true; trunks.receiveShadow = true;
    roots.castShadow = true; roots.receiveShadow = true;
    scene.add(trunks); scene.add(roots);
    instancedCards(canopyTex, 'canopy', canopySpots, 0.6, 0.03, true);
    // hanging vines from canopy edges
    var vines = scatter(isSoftware ? 260 : 620, function () {
      var t = trees[(rand() * trees.length) | 0];
      if (!t) return null;
      var a = rand() * Math.PI * 2, d = (2 + rand() * 4.5) * t.s;
      return {
        x: t.x + Math.cos(a) * d, y: t.y + (6.5 + rand() * 4) * t.s, z: t.z + Math.sin(a) * d,
        w: 1.1 + rand() * 1.3, h: -(4 + rand() * 6.5), rot: rand() * Math.PI, tint: 0.85 + rand() * 0.35
      };
    });
    instancedCards(vineTex, 'vine', vines, 0.5, 0.05, false);
  })();

  (function buildPalms() {
    var palms = scatter(isSoftware ? 42 : 86, function () {
      var z = -88 + rand() * 176;
      var side = rand() < 0.5 ? -1 : 1;
      var x = riverCenterX(z) + side * (8.5 + rand() * 9);
      if (rand() < 0.3) { var p = jungleSpot(14, 80); x = p.x; z = p.z; }
      var h = groundOK(x, z, 0.25);
      if (h === null) return null;
      return { x: x, y: h - 0.2, z: z, s: 0.8 + rand() * 0.55, rot: rand() * Math.PI * 2, lean: (rand() - 0.5) * 0.34, tint: 0.85 + rand() * 0.35 };
    });
    var trunkGeo = new THREE.CylinderGeometry(0.17, 0.3, 8.6, 7, 6);
    trunkGeo.translate(0, 4.3, 0);
    (function bend() {
      var p = trunkGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i);
        p.setX(i, p.getX(i) + Math.pow(y / 8.6, 2) * 1.7);
      }
      trunkGeo.computeVertexNormals();
    })();
    var trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0xcbb59a, roughness: 1 });
    var trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palms.length);
    var frondSpots = [];
    palms.forEach(function (t, i) {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rot, t.lean);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      if (Math.hypot(t.x, t.z) < 86) treeColliders.push({ x: t.x, z: t.z, r: 0.55 });
      var topX = t.x + Math.cos(t.rot) * 1.7 * t.s, topZ = t.z - Math.sin(t.rot) * 1.7 * t.s;
      frondSpots.push({
        x: topX, y: t.y + 8.1 * t.s, z: topZ,
        w: 7.6 * t.s, h: 4.6 * t.s, rot: rand() * Math.PI, tint: t.tint
      });
    });
    trunks.castShadow = true; trunks.receiveShadow = true;
    scene.add(trunks);
    instancedCards(frondTex, 'frond', frondSpots, 0.75, 0.05, true);
  })();

  (function buildUnderstory() {
    var ferns = scatter(isSoftware ? 900 : 2600, function () {
      var p = jungleSpot(4, 96);
      var h = groundOK(p.x, p.z, 0.2);
      if (h === null) return null;
      var s = 0.9 + rand() * 1.7;
      return { x: p.x, y: h - 0.06, z: p.z, w: s * 1.5, h: s, rot: rand() * Math.PI, tint: 0.75 + rand() * 0.55 };
    });
    instancedCards(fernTex, 'fern', ferns, 0.8, 0.035, false);
    var bananas = scatter(isSoftware ? 220 : 560, function () {
      var p = jungleSpot(6, 92);
      var h = groundOK(p.x, p.z, 0.25);
      if (h === null) return null;
      var s = 1.3 + rand() * 1.9;
      return { x: p.x, y: h - 0.06, z: p.z, w: s * 1.45, h: s * 1.25, rot: rand() * Math.PI, tint: 0.8 + rand() * 0.5 };
    });
    instancedCards(bananaTex, 'banana', bananas, 0.85, 0.04, false);
    var grass = scatter(isSoftware ? 2600 : 12000, function () {
      var p = jungleSpot(2, 94);
      if (rand() < 0.4) { var z = -80 + rand() * 160; p = { x: riverCenterX(z) + (rand() < 0.5 ? -1 : 1) * (6.5 + rand() * 7), z: z }; }
      var h = heightAt(p.x, p.z);
      if (h < 0.12 || slopeAt(p.x, p.z) > 1.2) return null;
      var s = 0.55 + rand() * 0.95;
      return { x: p.x, y: h - 0.05, z: p.z, w: s * 1.35, h: s, rot: rand() * Math.PI, tint: 0.75 + rand() * 0.6 };
    });
    instancedCards(grassTex, 'grass', grass, 0.85, 0.05, false);
    flowerTexes.forEach(function (tex, fi) {
      var flowers = scatter(isSoftware ? 320 : 1100, function () {
        var p = jungleSpot(3, 88);
        var h = groundOK(p.x, p.z, 0.2);
        if (h === null) return null;
        if (fbm(p.x * 0.045 + fi * 17, p.z * 0.045, 2) < 0.52) return null; // colour drifts
        var s = 0.6 + rand() * 0.8;
        return { x: p.x, y: h - 0.04, z: p.z, w: s * 1.3, h: s, rot: rand() * Math.PI, tint: 0.9 + rand() * 0.3 };
      });
      instancedCards(tex, 'flower' + fi, flowers, 0.9, 0.045, false);
    });
    // mossy rocks
    var rocks = scatter(isSoftware ? 130 : 340, function () {
      var p = jungleSpot(4, 100);
      if (rand() < 0.45) { var z = -90 + rand() * 180; p = { x: riverCenterX(z) + (rand() < 0.5 ? -1 : 1) * (4.5 + rand() * 6), z: z }; }
      var h = heightAt(p.x, p.z);
      if (h < -0.4) return null;
      return { x: p.x, y: h, z: p.z, s: 0.35 + Math.pow(rand(), 2) * 1.9, rot: rand() * Math.PI * 2 };
    });
    var rockGeo = new THREE.DodecahedronGeometry(1, 0);
    var rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7668, roughness: 0.95, flatShading: true });
    rockMat.onBeforeCompile = function (shader) {
      injectWorldPos(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
        '#include <map_fragment>',
        ' float mossN = fbm2(vWPos.xz * 1.6 + vWPos.y);',
        ' diffuseColor.rgb = mix(diffuseColor.rgb, srgb3(vec3(0.14,0.30,0.13)), smoothstep(0.42, 0.75, mossN) * 0.75);',
        ' diffuseColor.rgb *= 0.72 + fbm2(vWPos.xz * 4.2) * 0.55;'
      ].join('\n'));
    };
    rockMat.customProgramCacheKey = function () { return 'rock'; };
    var rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rocks.forEach(function (r, i) {
      dummy.position.set(r.x, r.y + r.s * 0.25, r.z);
      dummy.rotation.set(rand() * 0.6, r.rot, rand() * 0.6);
      dummy.scale.set(r.s, r.s * (0.62 + rand() * 0.4), r.s);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
      var t = 0.8 + rand() * 0.4;
      rockMesh.setColorAt(i, tmpCol.setRGB(t, t, t * 0.96));
    });
    rockMesh.castShadow = true; rockMesh.receiveShadow = true;
    scene.add(rockMesh);
  })();

  /* ---------------- ancient ruins landmark ---------------- */
  var ruinColliders = [];
  (function buildRuins() {
    var grp = new THREE.Group();
    var stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.96 });
    var darkStone = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x9a968a, roughness: 0.98 });
    function block(w, h, d, x, y, z, ry, mat) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || stoneMat);
      m.position.set(x, y, z);
      m.rotation.y = ry || 0;
      m.castShadow = true; m.receiveShadow = true;
      grp.add(m);
      return m;
    }
    var baseY = heightAt(RUINS.x, RUINS.z);
    // stepped pyramid platform
    block(19, 1.1, 19, 0, 0.55, 0, 0.12);
    block(15, 1.1, 15, 0, 1.6, 0, 0.12);
    block(11, 1.1, 11, 0, 2.65, 0, 0.12);
    // temple chamber: back + side walls, lintel over the door
    block(8.5, 4.6, 1.1, 0, 5.4, -3.4, 0.12);
    block(1.1, 4.6, 7.6, -3.9, 5.4, 0, 0.12);
    block(1.1, 4.2, 7.6, 3.9, 5.2, 0, 0.12);
    block(2.6, 4.6, 1.1, -2.9, 5.4, 3.4, 0.12);
    block(2.6, 3.4, 1.1, 2.9, 4.8, 3.4, 0.12); // broken right jamb
    block(8.8, 1.15, 1.3, 0, 7.9, 3.4, 0.12);  // lintel
    block(9.4, 0.9, 8.6, 0, 8.6, 0, 0.12, darkStone); // roof slab, partly slid
    var roof2 = block(5.5, 0.8, 4.5, 2.4, 9.3, -1.2, 0.3, darkStone);
    roof2.rotation.z = 0.06;
    // idol inside the doorway: stacked carved blocks with glowing eyes
    block(1.7, 2.6, 1.2, 0, 4.5, 0.6, 0.12, darkStone);
    block(1.25, 1.15, 1.05, 0, 6.35, 0.6, 0.12, darkStone);
    block(2.3, 0.55, 1.5, 0, 3.45, 0.6, 0.12);
    var eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a0f04, emissive: 0xffb02e, emissiveIntensity: 2.6, roughness: 0.4 });
    [-0.3, 0.3].forEach(function (ex) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), eyeMat);
      eye.position.set(ex, 6.45, 1.16);
      grp.add(eye);
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softTex, color: 0xffb02e, transparent: true, opacity: 0.5,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      glow.scale.set(0.85, 0.85, 1);
      glow.position.copy(eye.position);
      grp.add(glow);
      reflHide.push(glow);
    });
    // broken columns around the platform
    var colGeo = new THREE.CylinderGeometry(0.55, 0.65, 1, 10);
    [[-8.5, 7.5, 5.2], [8.5, 7.5, 3.1], [-8.5, -7.5, 6.4], [8.5, -7.5, 1.6], [-11, 0, 2.2], [11, 1, 4.4]].forEach(function (c) {
      var col = new THREE.Mesh(colGeo, stoneMat);
      col.scale.y = c[2];
      col.position.set(c[0], c[2] / 2, c[1]);
      col.rotation.z = (rand() - 0.5) * 0.05;
      col.castShadow = true; col.receiveShadow = true;
      grp.add(col);
      ruinColliders.push({ x: RUINS.x + c[0], z: RUINS.z + c[1], r: 0.95 });
      block(1.6, 0.55, 1.6, c[0], c[2] + 0.28, c[1], rand() * 0.6);
    });
    // fallen blocks + a toppled column drum trail
    for (var i = 0; i < 14; i++) {
      var a = rand() * Math.PI * 2, d = 9 + rand() * 7;
      var bx = Math.cos(a) * d, bz = Math.sin(a) * d;
      var s = 0.8 + rand() * 1.7;
      var b = block(s, s * (0.55 + rand() * 0.5), s, bx, s * 0.3, bz, rand() * Math.PI, rand() < 0.5 ? stoneMat : darkStone);
      b.rotation.x = (rand() - 0.5) * 0.35;
      b.rotation.z = (rand() - 0.5) * 0.35;
      ruinColliders.push({ x: RUINS.x + bx, z: RUINS.z + bz, r: s * 0.75 });
    }
    grp.position.set(RUINS.x, baseY - 0.15, RUINS.z);
    grp.rotation.y = 0.12;
    scene.add(grp);
    ruinColliders.push({ x: RUINS.x, z: RUINS.z, r: 6.4 });
    // vines + ferns reclaiming the stone
    var vineSpots = [], fernSpots = [];
    for (var v = 0; v < (isSoftware ? 60 : 130); v++) {
      var va = rand() * Math.PI * 2, vd = 3 + rand() * 8.5;
      vineSpots.push({
        x: RUINS.x + Math.cos(va) * vd, y: baseY + 3.4 + rand() * 5.4, z: RUINS.z + Math.sin(va) * vd,
        w: 1 + rand() * 1.4, h: -(2.6 + rand() * 4.6), rot: rand() * Math.PI, tint: 0.9 + rand() * 0.35
      });
    }
    for (var f = 0; f < (isSoftware ? 90 : 200); f++) {
      var fa = rand() * Math.PI * 2, fd = 6 + rand() * 9;
      var fx = RUINS.x + Math.cos(fa) * fd, fz = RUINS.z + Math.sin(fa) * fd;
      var fs = 0.9 + rand() * 1.5;
      fernSpots.push({ x: fx, y: Math.max(heightAt(fx, fz), baseY) - 0.05, z: fz, w: fs * 1.5, h: fs, rot: rand() * Math.PI, tint: 0.85 + rand() * 0.4 });
    }
    instancedCards(vineTex, 'vine', vineSpots, 0.5, 0.05, false);
    instancedCards(fernTex, 'fern', fernSpots, 0.8, 0.035, false);
  })();

  /* ---------------- gatherable props ---------------- */
  var interactables = []; // {kind,x,z,r,label,grp,readyAt,berries?}
  function findSpot(minD, maxD, nearRiver) {
    for (var i = 0; i < 400; i++) {
      var x, z;
      if (nearRiver) {
        z = -72 + rand() * 144;
        x = riverCenterX(z) + (rand() < 0.5 ? -1 : 1) * (8 + rand() * 8);
      } else {
        var p = jungleSpot(minD, maxD); x = p.x; z = p.z;
      }
      var h = groundOK(x, z, 0.3);
      if (h === null) continue;
      var clear = true;
      for (var j = 0; j < interactables.length; j++) {
        if (Math.hypot(x - interactables[j].x, z - interactables[j].z) < 9) { clear = false; break; }
      }
      if (clear) return { x: x, z: z, y: h };
    }
    return null;
  }
  var berryMat = new THREE.MeshStandardMaterial({ color: 0x7a1030, emissive: 0xd92650, emissiveIntensity: 0.55, roughness: 0.35 });
  (function buildGatherables() {
    var i, spot, grp;
    // berry bushes
    for (i = 0; i < 14; i++) {
      spot = findSpot(8, 72, i % 3 === 0);
      if (!spot) continue;
      grp = new THREE.Group();
      var bushCards = [];
      for (var b = 0; b < 5; b++) {
        bushCards.push({
          x: (rand() - 0.5) * 1.5, y: 0, z: (rand() - 0.5) * 1.5,
          w: 2.3 + rand() * 0.9, h: 1.6 + rand() * 0.7, rot: rand() * Math.PI, tint: 0.95 + rand() * 0.3
        });
      }
      var bushMesh = (function () {
        var geo = crossedPlanes(2);
        var mesh = new THREE.InstancedMesh(geo, cardMaterial(canopyTex, 'canopy', 0.7, 0.03), bushCards.length);
        bushCards.forEach(function (s, bi) {
          dummy.position.set(s.x, s.y, s.z);
          dummy.rotation.set(0, s.rot, 0);
          dummy.scale.set(s.w, s.h, s.w);
          dummy.updateMatrix();
          mesh.setMatrixAt(bi, dummy.matrix);
          mesh.setColorAt(bi, tmpCol.setRGB(s.tint * 0.9, s.tint, s.tint * 0.85));
        });
        mesh.castShadow = true; mesh.receiveShadow = true;
        return mesh;
      })();
      grp.add(bushMesh);
      var berries = new THREE.Group();
      var berryGeo = new THREE.SphereGeometry(0.11, 10, 8);
      for (var bb = 0; bb < 26; bb++) {
        var berry = new THREE.Mesh(berryGeo, berryMat);
        var ba = rand() * Math.PI * 2, bd = 0.55 + rand() * 0.85;
        berry.position.set(Math.cos(ba) * bd, 0.55 + rand() * 1.15, Math.sin(ba) * bd);
        berries.add(berry);
      }
      grp.add(berries);
      grp.position.set(spot.x, spot.y - 0.05, spot.z);
      scene.add(grp);
      interactables.push({ kind: 'berries', x: spot.x, z: spot.z, r: 3.1, label: 'Gather berries', grp: grp, berries: berries, readyAt: 0 });
    }
    // fallen logs -> wood
    var logMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 1 });
    var cutMat = new THREE.MeshStandardMaterial({ color: 0xc9a876, roughness: 0.9 });
    for (i = 0; i < 11; i++) {
      spot = findSpot(7, 74, i % 4 === 0);
      if (!spot) continue;
      grp = new THREE.Group();
      var logGeo = new THREE.CylinderGeometry(0.34, 0.42, 4.6, 9);
      var log = new THREE.Mesh(logGeo, logMat);
      log.rotation.z = Math.PI / 2;
      log.position.y = 0.36;
      log.castShadow = true; log.receiveShadow = true;
      grp.add(log);
      [-2.31, 2.31].forEach(function (ex) {
        var cap = new THREE.Mesh(new THREE.CircleGeometry(0.36, 12), cutMat);
        cap.position.set(ex, 0.36, 0);
        cap.rotation.y = ex < 0 ? -Math.PI / 2 : Math.PI / 2;
        grp.add(cap);
      });
      for (var br = 0; br < 3; br++) {
        var branch = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 1.5, 6), logMat);
        branch.position.set(-1.6 + br * 1.5, 0.75, (rand() - 0.5) * 0.5);
        branch.rotation.z = 0.7 + rand() * 0.5;
        branch.castShadow = true;
        grp.add(branch);
      }
      grp.position.set(spot.x, spot.y - 0.04, spot.z);
      grp.rotation.y = rand() * Math.PI;
      scene.add(grp);
      interactables.push({ kind: 'wood', x: spot.x, z: spot.z, r: 3.4, label: 'Gather wood', grp: grp, readyAt: 0 });
    }
    // stone piles
    var pileMat = new THREE.MeshStandardMaterial({ color: 0x837e6f, roughness: 0.95, flatShading: true });
    for (i = 0; i < 11; i++) {
      spot = findSpot(7, 74, i % 3 === 0);
      if (!spot) continue;
      grp = new THREE.Group();
      for (var s = 0; s < 7; s++) {
        var stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + rand() * 0.42, 0), pileMat);
        var sa = rand() * Math.PI * 2, sd = rand() * 0.85;
        stone.position.set(Math.cos(sa) * sd, 0.22 + rand() * 0.34, Math.sin(sa) * sd);
        stone.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        stone.castShadow = true; stone.receiveShadow = true;
        grp.add(stone);
      }
      grp.position.set(spot.x, spot.y - 0.05, spot.z);
      scene.add(grp);
      interactables.push({ kind: 'stone', x: spot.x, z: spot.z, r: 3.1, label: 'Gather stone', grp: grp, readyAt: 0 });
    }
    // banana plants -> leaves
    for (i = 0; i < 10; i++) {
      spot = findSpot(7, 70, i % 3 === 0);
      if (!spot) continue;
      grp = new THREE.Group();
      var leafCards = [];
      for (var lc = 0; lc < 4; lc++) {
        leafCards.push({
          x: (rand() - 0.5) * 0.9, y: 0, z: (rand() - 0.5) * 0.9,
          w: 3.1 + rand() * 0.8, h: 2.7 + rand() * 0.8, rot: rand() * Math.PI, tint: 1.0 + rand() * 0.3
        });
      }
      var leafMesh = (function () {
        var mesh = new THREE.InstancedMesh(crossedPlanes(2), cardMaterial(bananaTex, 'banana', 0.85, 0.04), leafCards.length);
        leafCards.forEach(function (s2, li) {
          dummy.position.set(s2.x, s2.y, s2.z);
          dummy.rotation.set(0, s2.rot, 0);
          dummy.scale.set(s2.w, s2.h, s2.w);
          dummy.updateMatrix();
          mesh.setMatrixAt(li, dummy.matrix);
          mesh.setColorAt(li, tmpCol.setRGB(s2.tint * 0.92, s2.tint, s2.tint * 0.88));
        });
        mesh.castShadow = true; mesh.receiveShadow = true;
        return mesh;
      })();
      grp.add(leafMesh);
      grp.position.set(spot.x, spot.y - 0.05, spot.z);
      scene.add(grp);
      interactables.push({ kind: 'leaves', x: spot.x, z: spot.z, r: 3.2, label: 'Gather leaves', grp: grp, readyAt: 0 });
    }
  })();

  /* ---------------- campfire + shelter builders ---------------- */
  var fires = [];    // {x,z,grp,light,flames[],embers,fuel}
  var shelters = []; // {x,z,grp}
  var flameTex = canvasTex(128, 128, function (g) {
    g.clearRect(0, 0, 128, 128);
    function tongue(cx, w, h, col) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(cx - w, 126);
      g.quadraticCurveTo(cx - w * 0.9, 126 - h * 0.55, cx, 126 - h);
      g.quadraticCurveTo(cx + w * 0.9, 126 - h * 0.55, cx + w, 126);
      g.closePath(); g.fill();
    }
    tongue(64, 34, 118, 'rgba(255,110,26,0.85)');
    tongue(50, 24, 92, 'rgba(255,160,40,0.9)');
    tongue(78, 22, 84, 'rgba(255,140,30,0.9)');
    tongue(64, 17, 70, 'rgba(255,214,110,0.95)');
    tongue(64, 9, 44, 'rgba(255,246,200,0.98)');
  });
  function buildCampfire(x, z) {
    var y = heightAt(x, z);
    var grp = new THREE.Group();
    var stoneMat = new THREE.MeshStandardMaterial({ color: 0x7d786a, roughness: 0.95, flatShading: true });
    for (var i = 0; i < 9; i++) {
      var a = (i / 9) * Math.PI * 2;
      var st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24 + rand() * 0.14, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.85, 0.16, Math.sin(a) * 0.85);
      st.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      st.castShadow = true; st.receiveShadow = true;
      grp.add(st);
    }
    var logMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0x8a6a4a, roughness: 1 });
    for (var l = 0; l < 5; l++) {
      var log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.25, 7), logMat);
      var la = (l / 5) * Math.PI * 2;
      log.position.set(Math.cos(la) * 0.3, 0.22, Math.sin(la) * 0.3);
      log.rotation.set(Math.sin(la) * 0.85, 0, Math.cos(la) * 0.85);
      log.castShadow = true;
      grp.add(log);
    }
    var emberMat = new THREE.MeshStandardMaterial({ color: 0x2a1206, emissive: 0xff5a14, emissiveIntensity: 2.4, roughness: 0.8 });
    var embers = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), emberMat);
    embers.scale.y = 0.42;
    embers.position.y = 0.18;
    grp.add(embers);
    var flames = [];
    for (var f = 0; f < 3; f++) {
      var flame = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 1.7),
        new THREE.MeshBasicMaterial({
          map: flameTex, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
        })
      );
      flame.position.y = 0.95;
      flame.rotation.y = (f / 3) * Math.PI;
      flame.renderOrder = 9;
      grp.add(flame);
      flames.push(flame);
      reflHide.push(flame);
    }
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softTex, color: 0xff9a3d, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    glow.scale.set(4.6, 4.6, 1);
    glow.position.y = 1.0;
    grp.add(glow);
    reflHide.push(glow);
    var light = new THREE.PointLight(0xff8f3d, 30, 26, 1.8);
    light.position.y = 1.4;
    grp.add(light);
    // rising sparks
    var sparkN = 46, sparkPos = new Float32Array(sparkN * 3), sparkSeed = [];
    for (var sp = 0; sp < sparkN; sp++) sparkSeed.push(rand());
    var sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    var sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
      map: softTex, color: 0xffc46b, size: 0.16, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    }));
    grp.add(sparks);
    reflHide.push(sparks);
    grp.position.set(x, y - 0.03, z);
    scene.add(grp);
    var fire = { x: x, z: z, y: y, grp: grp, light: light, flames: flames, glow: glow, embers: embers, sparks: sparks, sparkSeed: sparkSeed, fuel: 150 };
    fires.push(fire);
    return fire;
  }
  function buildShelter(x, z, yaw) {
    var y = heightAt(x, z);
    var grp = new THREE.Group();
    var poleMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0xa8895e, roughness: 1 });
    function pole(px, py, pz, len, rx, rz) {
      var p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, len, 7), poleMat);
      p.position.set(px, py, pz);
      p.rotation.set(rx, 0, rz);
      p.castShadow = true; p.receiveShadow = true;
      grp.add(p);
    }
    pole(-1.7, 1.15, 0.9, 2.6, 0.32, 0.1);
    pole(1.7, 1.15, 0.9, 2.6, 0.32, -0.1);
    pole(-1.7, 0.75, -1.5, 1.7, -0.2, 0.08);
    pole(1.7, 0.75, -1.5, 1.7, -0.2, -0.08);
    pole(0, 2.32, 0.62, 4.1, 0, Math.PI / 2);
    // leaf-thatch roof: sloped plane with banana-leaf cards layered on it
    var roof = new THREE.Mesh(
      new THREE.PlaneGeometry(4.3, 3.6),
      new THREE.MeshStandardMaterial({ map: bananaTex, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 1, color: 0xb9d69a })
    );
    roof.position.set(0, 1.72, -0.28);
    roof.rotation.x = -Math.PI / 2 + 0.52;
    roof.castShadow = true; roof.receiveShadow = true;
    grp.add(roof);
    var roof2 = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 3.4),
      new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1, color: 0x9fc184 })
    );
    roof2.position.set(0, 1.86, -0.22);
    roof2.rotation.x = -Math.PI / 2 + 0.52;
    roof2.castShadow = true; roof2.receiveShadow = true;
    grp.add(roof2);
    // leaf bed
    var bed = new THREE.Mesh(
      new THREE.CircleGeometry(1.35, 18),
      new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.3, roughness: 1, color: 0xaac98e })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(0, 0.09, -0.3);
    bed.receiveShadow = true;
    grp.add(bed);
    grp.position.set(x, y - 0.03, z);
    grp.rotation.y = yaw;
    scene.add(grp);
    var shelter = { x: x, z: z, y: y, grp: grp };
    shelters.push(shelter);
    return shelter;
  }

  /* ---------------- predator + snakes + fireflies ---------------- */
  var predator = (function () {
    var grp = new THREE.Group();
    var fur = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.95 });
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), fur);
    body.scale.set(1.65, 0.82, 0.78);
    body.position.y = 0.78;
    body.castShadow = true;
    grp.add(body);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), fur);
    head.scale.set(1.15, 0.9, 0.9);
    head.position.set(1.05, 0.92, 0);
    head.castShadow = true;
    grp.add(head);
    [-0.16, 0.16].forEach(function (ez) {
      var ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 6), fur);
      ear.position.set(0.94, 1.24, ez);
      grp.add(ear);
      var eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x140a02, emissive: 0xffc21f, emissiveIntensity: 5 })
      );
      eye.position.set(1.34, 0.98, ez * 0.82);
      grp.add(eye);
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softTex, color: 0xffc21f, transparent: true, opacity: 0.75,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      glow.scale.set(0.6, 0.6, 1);
      glow.position.copy(eye.position);
      grp.add(glow);
      reflHide.push(glow);
    });
    var legs = [];
    [[0.62, 0.3], [0.62, -0.3], [-0.66, 0.3], [-0.66, -0.3]].forEach(function (lp) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.78, 7), fur);
      leg.position.set(lp[0], 0.39, lp[1]);
      leg.castShadow = true;
      grp.add(leg);
      legs.push(leg);
    });
    var tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 1.15, 6), fur);
    tail.position.set(-1.25, 0.95, 0);
    tail.rotation.z = 1.05;
    grp.add(tail);
    grp.visible = false;
    scene.add(grp);
    return { grp: grp, legs: legs, tail: tail, x: 0, z: 0, yaw: 0, state: 'gone', lungeAt: 0, hitCooldown: 0, circleDir: 1, speed: 0 };
  })();

  var snakes = [];
  (function buildSnakes() {
    var snakeMat = new THREE.MeshStandardMaterial({ color: 0x4d6b24, roughness: 0.6 });
    var bellyMat = new THREE.MeshStandardMaterial({ color: 0x8aa64d, roughness: 0.6 });
    for (var i = 0; i < 6; i++) {
      var spot = findSpot(12, 66, i % 2 === 0);
      if (!spot) continue;
      var grp = new THREE.Group();
      var segs = [];
      for (var s = 0; s < 9; s++) {
        var seg = new THREE.Mesh(new THREE.SphereGeometry(0.17 - s * 0.011, 10, 8), s % 2 ? bellyMat : snakeMat);
        seg.scale.y = 0.62;
        seg.castShadow = true;
        grp.add(seg);
        segs.push(seg);
      }
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), snakeMat);
      head.scale.set(1.35, 0.6, 0.95);
      grp.add(head);
      scene.add(grp);
      snakes.push({ grp: grp, segs: segs, head: head, cx: spot.x, cz: spot.z, phase: rand() * 9, cooldown: 0 });
    }
  })();

  var fireflies = (function () {
    var N = isSoftware ? 90 : 220;
    var posArr = new Float32Array(N * 3), seeds = [];
    for (var i = 0; i < N; i++) {
      var p = jungleSpot(3, 78);
      posArr[i * 3] = p.x;
      posArr[i * 3 + 1] = Math.max(heightAt(p.x, p.z), 0.2) + 0.5 + rand() * 2.6;
      posArr[i * 3 + 2] = p.z;
      seeds.push(rand() * 20);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    var mat = new THREE.PointsMaterial({
      map: softTex, color: 0xcfff7a, size: 0.3, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    var pts = new THREE.Points(geo, mat);
    scene.add(pts);
    reflHide.push(pts);
    return { pts: pts, mat: mat, base: posArr.slice(), seeds: seeds };
  })();
  var pollen = (function () {
    var N = isSoftware ? 140 : 340;
    var posArr = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var p = jungleSpot(2, 70);
      posArr[i * 3] = p.x;
      posArr[i * 3 + 1] = Math.max(heightAt(p.x, p.z), 0.2) + 0.5 + rand() * 5;
      posArr[i * 3 + 2] = p.z;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    var pts = new THREE.Points(geo, new THREE.PointsMaterial({
      map: softTex, color: 0xeaffc8, size: 0.3, transparent: true, opacity: 0.4,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    }));
    scene.add(pts);
    reflHide.push(pts);
    return pts;
  })();

  /* ---------------- post: bloom for fire / eyes / fireflies ---------------- */
  var composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.65, 0.82);
  composer.addPass(bloom);
  composer.addPass(new THREE.OutputPass());

  /* ---------------- day / night lighting cycle ---------------- */
  function lightStop(t, o) {
    return {
      t: t,
      sunPos: new THREE.Vector3(o.sun[0], o.sun[1], o.sun[2]),
      sunColor: new THREE.Color(o.sunColor), sunI: o.sunI,
      hemiSky: new THREE.Color(o.hemiSky), hemiGround: new THREE.Color(o.hemiGround), hemiI: o.hemiI,
      fog: new THREE.Color(o.fog), fogNear: o.fogNear, fogFar: o.fogFar,
      zenith: new THREE.Color(o.zenith), horizon: new THREE.Color(o.horizon),
      skySun: new THREE.Color(o.skySun), cloud: new THREE.Color(o.cloud),
      deep: new THREE.Color(o.deep), shallow: new THREE.Color(o.shallow),
      mistColor: new THREE.Color(o.mistColor),
      exposure: o.exposure, bloom: o.bloom, sss: o.sss, mist: o.mist,
      night: o.night, rays: o.rays, moonI: o.moonI
    };
  }
  var DAY_STOPS = [
    lightStop(0.00, { sun: [120, 16, -60], sunColor: 0xffa860, sunI: 2.2, hemiSky: 0x8fa8c8, hemiGround: 0x33402c, hemiI: 0.5, fog: 0xb8c4a4, fogNear: 36, fogFar: 240, zenith: 0x3a5f92, horizon: 0xf2c48d, skySun: 0xffc98a, cloud: 0xf7e3c8, deep: 0x123a30, shallow: 0x2c6a52, mistColor: 0xf0e2c8, exposure: 1.12, bloom: 0.4, sss: 0.95, mist: 0.5, night: 0.08, rays: 0.16, moonI: 0 }),
    lightStop(0.12, { sun: [95, 74, -52], sunColor: 0xfff0d0, sunI: 3.1, hemiSky: 0xbfe0c0, hemiGround: 0x2e4028, hemiI: 0.62, fog: 0x9db98f, fogNear: 42, fogFar: 260, zenith: 0x2f6fae, horizon: 0xcfe6c8, skySun: 0xfff0c8, cloud: 0xf4f8ee, deep: 0x10342c, shallow: 0x2a6650, mistColor: 0xdceccf, exposure: 1.1, bloom: 0.3, sss: 0.8, mist: 0.34, night: 0, rays: 0.12, moonI: 0 }),
    lightStop(0.30, { sun: [36, 150, 30], sunColor: 0xfff6e2, sunI: 3.3, hemiSky: 0xc8e8c8, hemiGround: 0x36482e, hemiI: 0.72, fog: 0xa8c49a, fogNear: 50, fogFar: 300, zenith: 0x2a6cb4, horizon: 0xd4ecd2, skySun: 0xfff6e0, cloud: 0xffffff, deep: 0x12403a, shallow: 0x31755c, mistColor: 0xe4f2da, exposure: 1.04, bloom: 0.2, sss: 0.45, mist: 0.18, night: 0, rays: 0.09, moonI: 0 }),
    lightStop(0.48, { sun: [-84, 66, -44], sunColor: 0xffe3ae, sunI: 2.9, hemiSky: 0xaecfae, hemiGround: 0x33402c, hemiI: 0.58, fog: 0xa9bc92, fogNear: 42, fogFar: 262, zenith: 0x35699e, horizon: 0xe8dcb2, skySun: 0xffe0a8, cloud: 0xf2ecd8, deep: 0x10382f, shallow: 0x2c6a52, mistColor: 0xe2ecca, exposure: 1.1, bloom: 0.3, sss: 0.85, mist: 0.26, night: 0, rays: 0.14, moonI: 0 }),
    lightStop(0.60, { sun: [-128, 15, -58], sunColor: 0xff8f52, sunI: 2.0, hemiSky: 0x6a7aa8, hemiGround: 0x2c3428, hemiI: 0.44, fog: 0x8d9a84, fogNear: 34, fogFar: 230, zenith: 0x2c4472, horizon: 0xe88a5c, skySun: 0xffab66, cloud: 0xd8a894, deep: 0x0e2c28, shallow: 0x224e40, mistColor: 0xe0c8ae, exposure: 1.08, bloom: 0.52, sss: 1.0, mist: 0.4, night: 0.25, rays: 0.07, moonI: 0.06 }),
    lightStop(0.70, { sun: [-130, -26, -58], sunColor: 0xff8f52, sunI: 0.0, hemiSky: 0x2c3c5e, hemiGround: 0x14200f, hemiI: 0.44, fog: 0x22382c, fogNear: 26, fogFar: 185, zenith: 0x0a1428, horizon: 0x2c3c4c, skySun: 0xffab66, cloud: 0x3c4a5e, deep: 0x081c1c, shallow: 0x14342c, mistColor: 0x8fa8a0, exposure: 1.02, bloom: 0.62, sss: 0.15, mist: 0.44, night: 1, rays: 0, moonI: 0.7 }),
    lightStop(0.88, { sun: [60, -60, 40], sunColor: 0xffa860, sunI: 0.0, hemiSky: 0x24344e, hemiGround: 0x101c0d, hemiI: 0.4, fog: 0x1d3026, fogNear: 24, fogFar: 175, zenith: 0x070f22, horizon: 0x24344a, skySun: 0xffc98a, cloud: 0x34445a, deep: 0x071818, shallow: 0x112e28, mistColor: 0x84a094, exposure: 1.0, bloom: 0.66, sss: 0.1, mist: 0.5, night: 1, rays: 0, moonI: 0.75 }),
    lightStop(1.00, { sun: [120, 16, -60], sunColor: 0xffa860, sunI: 2.2, hemiSky: 0x8fa8c8, hemiGround: 0x33402c, hemiI: 0.5, fog: 0xb8c4a4, fogNear: 36, fogFar: 240, zenith: 0x3a5f92, horizon: 0xf2c48d, skySun: 0xffc98a, cloud: 0xf7e3c8, deep: 0x123a30, shallow: 0x2c6a52, mistColor: 0xf0e2c8, exposure: 1.12, bloom: 0.4, sss: 0.95, mist: 0.5, night: 0.08, rays: 0.16, moonI: 0 })
  ];
  var COLOR_KEYS = ['sunColor', 'hemiSky', 'hemiGround', 'fog', 'zenith', 'horizon', 'skySun', 'cloud', 'deep', 'shallow', 'mistColor'];
  var NUM_KEYS = ['sunI', 'hemiI', 'fogNear', 'fogFar', 'exposure', 'bloom', 'sss', 'mist', 'night', 'rays', 'moonI'];
  var lightCur = lightStop(0.12, { sun: [95, 74, -52], sunColor: 0xfff0d0, sunI: 3.1, hemiSky: 0xbfe0c0, hemiGround: 0x2e4028, hemiI: 0.62, fog: 0x9db98f, fogNear: 42, fogFar: 260, zenith: 0x2f6fae, horizon: 0xcfe6c8, skySun: 0xfff0c8, cloud: 0xf4f8ee, deep: 0x10342c, shallow: 0x2a6650, mistColor: 0xdceccf, exposure: 1.1, bloom: 0.3, sss: 0.8, mist: 0.34, night: 0, rays: 0.12, moonI: 0 });
  var shadowDirty = true;
  function applyLighting() {
    sun.position.copy(lightCur.sunPos);
    sun.color.copy(lightCur.sunColor);
    sun.intensity = lightCur.sunI;
    sunDirU.value.copy(lightCur.sunPos).normalize();
    hemi.color.copy(lightCur.hemiSky);
    hemi.groundColor.copy(lightCur.hemiGround);
    hemi.intensity = lightCur.hemiI;
    bounce.intensity = 0.24 * (1 - lightCur.night);
    moon.intensity = lightCur.moonI;
    scene.fog.color.copy(lightCur.fog);
    scene.fog.near = lightCur.fogNear;
    scene.fog.far = lightCur.fogFar;
    skyUniforms.uZenith.value.copy(lightCur.zenith);
    skyUniforms.uHorizon.value.copy(lightCur.horizon);
    skyUniforms.uSunColor.value.copy(lightCur.skySun);
    skyUniforms.uCloud.value.copy(lightCur.cloud);
    skyUniforms.uNight.value = lightCur.night;
    waterUniforms.uDeep.value.copy(lightCur.deep);
    waterUniforms.uShallow.value.copy(lightCur.shallow);
    waterUniforms.uSunColor.value.copy(lightCur.sunColor);
    waterUniforms.uFogColor.value.copy(lightCur.fog);
    waterUniforms.uFogNear.value = lightCur.fogNear;
    waterUniforms.uFogFar.value = lightCur.fogFar;
    mistUniforms.uOpacity.value = lightCur.mist * 0.72;
    mistUniforms.uColor.value.copy(lightCur.mistColor);
    renderer.toneMappingExposure = lightCur.exposure;
    bloom.strength = lightCur.bloom;
    sssU.value = lightCur.sss;
    rayMats.forEach(function (m) { m.opacity = lightCur.rays; });
    fireflies.mat.opacity = lightCur.night * 0.8;
    pollen.material.opacity = 0.4 * (1 - lightCur.night * 0.85);
  }
  function setDayLighting(t) {
    var a = DAY_STOPS[0], b = DAY_STOPS[DAY_STOPS.length - 1];
    for (var i = 0; i < DAY_STOPS.length - 1; i++) {
      if (t >= DAY_STOPS[i].t && t <= DAY_STOPS[i + 1].t) { a = DAY_STOPS[i]; b = DAY_STOPS[i + 1]; break; }
    }
    var f = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    f = f * f * (3 - 2 * f);
    lightCur.sunPos.lerpVectors(a.sunPos, b.sunPos, f);
    COLOR_KEYS.forEach(function (k) { lightCur[k].lerpColors(a[k], b[k], f); });
    NUM_KEYS.forEach(function (k) { lightCur[k] = lerp(a[k], b[k], f); });
    applyLighting();
  }
  function phaseName(t) {
    if (t < 0.06) return 'Dawn';
    if (t < 0.24) return 'Morning';
    if (t < 0.42) return 'Midday';
    if (t < 0.55) return 'Afternoon';
    if (t < 0.66) return 'Dusk';
    if (t < 0.92) return 'Night';
    return 'Before dawn';
  }

  /* ---------------- tiny synth audio (no files) ---------------- */
  var audio = { ctx: null, master: null, muted: false, fireGain: null, ambTimer: 0 };
  function initAudio() {
    if (audio.ctx) { if (audio.ctx.resume) audio.ctx.resume(); return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio.ctx = new AC();
      audio.master = audio.ctx.createGain();
      audio.muted = !!settings.muted;
      audio.master.gain.value = audio.muted ? 0 : 0.5;
      els.muteBtn.textContent = audio.muted ? '🔇' : '🔊';
      audio.master.connect(audio.ctx.destination);
      // campfire crackle: filtered noise loop, gain set by proximity
      var len = audio.ctx.sampleRate * 2;
      var buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
      var data = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        last = (last + 0.04 * white) / 1.04;
        var crackle = Math.random() < 0.0016 ? (Math.random() * 1.6 - 0.8) : 0;
        data[i] = last * 2.6 + crackle;
      }
      var src = audio.ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      var filter = audio.ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 900;
      audio.fireGain = audio.ctx.createGain();
      audio.fireGain.gain.value = 0;
      src.connect(filter); filter.connect(audio.fireGain); audio.fireGain.connect(audio.master);
      src.start();
    } catch (e) { audio.ctx = null; }
  }
  function tone(freq, dur, type, vol, slideTo) {
    if (!audio.ctx || audio.muted) return;
    try {
      var t = audio.ctx.currentTime;
      var osc = audio.ctx.createOscillator(), g = audio.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), t + dur);
      g.gain.setValueAtTime(vol || 0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g); g.connect(audio.master);
      osc.start(t); osc.stop(t + dur + 0.02);
    } catch (e) { /* ignore */ }
  }
  function sfx(name) {
    if (!audio.ctx) return;
    if (name === 'gather') { tone(620, 0.12, 'sine', 0.14, 940); }
    else if (name === 'eat') { tone(300, 0.16, 'triangle', 0.18, 190); setTimeout(function () { tone(260, 0.14, 'triangle', 0.15, 170); }, 130); }
    else if (name === 'drink') { tone(480, 0.3, 'sine', 0.13, 240); }
    else if (name === 'craft') { tone(180, 0.14, 'square', 0.1, 120); setTimeout(function () { tone(220, 0.16, 'square', 0.1, 150); }, 140); }
    else if (name === 'hurt') { tone(160, 0.28, 'sawtooth', 0.2, 80); }
    else if (name === 'growl') { tone(72, 0.9, 'sawtooth', 0.24, 54); tone(96, 0.9, 'square', 0.08, 64); }
    else if (name === 'hiss') { tone(2400, 0.35, 'sawtooth', 0.045, 1700); }
    else if (name === 'win') { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.4, 'triangle', 0.16); }, i * 170); }); }
    else if (name === 'lose') { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { tone(f, 0.45, 'triangle', 0.15); }, i * 200); }); }
    else if (name === 'bird') { var f0 = 1900 + Math.random() * 1400; tone(f0, 0.13, 'sine', 0.05, f0 * 1.35); setTimeout(function () { tone(f0 * 1.15, 0.11, 'sine', 0.045, f0 * 0.9); }, 150); }
    else if (name === 'cricket') { tone(4200 + Math.random() * 600, 0.07, 'sine', 0.028); }
  }

  /* ---------------- settings / difficulty / achievements ---------------- */
  var settings = { quality: 'auto', sensitivity: 1, muted: false, difficulty: 'normal', name: '' };
  try {
    var savedSettings = JSON.parse(localStorage.getItem('jungle-survival-settings') || '{}');
    ['quality','sensitivity','muted','difficulty','name'].forEach(function (k) {
      if (savedSettings[k] !== undefined) settings[k] = savedSettings[k];
    });
  } catch (e) { /* private mode */ }
  function saveSettings() {
    try { localStorage.setItem('jungle-survival-settings', JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }
  var DIFF = {
    easy:   { drain: 0.7,  jagDmg: 8,  jagSpeed: 0.85, mult: 0.8 },
    normal: { drain: 1,    jagDmg: 13, jagSpeed: 1,    mult: 1 },
    hard:   { drain: 1.35, jagDmg: 19, jagSpeed: 1.2,  mult: 1.5 }
  };
  function diff() { return DIFF[settings.difficulty] || DIFF.normal; }
  var ACHIEVEMENTS = [
    { id: 'first_fire', icon: '🔥', name: 'First Flame', desc: 'Build your first campfire' },
    { id: 'shelter', icon: '⛺', name: 'Roof Overhead', desc: 'Build a shelter' },
    { id: 'cook', icon: '🍳', name: 'Jungle Chef', desc: 'Cook berries over a fire' },
    { id: 'forager', icon: '🧺', name: 'Forager', desc: 'Gather 20 times in one run' },
    { id: 'night_owl', icon: '🦉', name: 'Night Owl', desc: 'Survive your first night' },
    { id: 'survivor', icon: '🏆', name: 'Three Nights', desc: 'Survive all 3 days' }
  ];
  var achievements = {};
  try { achievements = JSON.parse(localStorage.getItem('jungle-survival-achievements') || '{}'); } catch (e) { achievements = {}; }
  var achQueue = [], achShowing = false;
  function unlock(id) {
    if (achievements[id]) return;
    achievements[id] = Date.now();
    try { localStorage.setItem('jungle-survival-achievements', JSON.stringify(achievements)); } catch (e) { /* ignore */ }
    var a = ACHIEVEMENTS.filter(function (x) { return x.id === id; })[0];
    if (a) { achQueue.push(a); showNextAchievement(); renderAchievements(); }
  }
  function showNextAchievement() {
    if (achShowing || !achQueue.length) return;
    var a = achQueue.shift();
    achShowing = true;
    var el = document.getElementById('achToast');
    el.textContent = a.icon + ' Achievement unlocked: ' + a.name;
    el.hidden = false;
    setTimeout(function () { el.hidden = true; achShowing = false; showNextAchievement(); }, 3400);
  }
  function renderAchievements() {
    var panel = document.getElementById('achPanel');
    var list = document.getElementById('achList');
    var count = document.getElementById('achCount');
    if (!panel || !list) return;
    var got = ACHIEVEMENTS.filter(function (a) { return achievements[a.id]; }).length;
    panel.hidden = false;
    count.textContent = got + ' / ' + ACHIEVEMENTS.length;
    list.innerHTML = ACHIEVEMENTS.map(function (a) {
      var has = !!achievements[a.id];
      return '<li class="' + (has ? 'got' : '') + '"><b>' + a.icon + ' ' + a.name + '</b>' + a.desc + '</li>';
    }).join('');
  }
  function applyQuality() {
    var dpr = window.devicePixelRatio || 1;
    var ratio = settings.quality === 'low' ? 0.75
      : settings.quality === 'high' ? Math.min(dpr, 2)
      : (isSoftware ? 0.55 : Math.min(dpr, 1.5));
    renderer.setPixelRatio(ratio);
    onResize();
  }

  /* ---------------- game state ---------------- */
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  var DAY_LENGTH = 180; // seconds per full day/night cycle
  var player = { x: CAMP.x, z: CAMP.z + 6, yaw: 0.35, pitch: -0.03, eyeSmooth: 0, bobPhase: 0, moving: 0 };
  var game = {
    state: 'menu', // menu | playing | won | lost
    day: 1, dayTime: 0.09, elapsed: 0,
    health: 100, hunger: 82, thirst: 76, stamina: 100,
    inv: { wood: 0, stone: 0, berries: 0, leaves: 0 },
    gathered: 0, firesBuilt: 0, sheltersBuilt: 0, predatorHits: 0,
    toastUntil: 0, shadowTimer: 0, warnFlags: {}, best: 0,
    promptTarget: null, hurtCooldown: 0
  };
  try {
    var savedBest = parseInt(localStorage.getItem('jungle-survival-best-days'), 10);
    if (isFinite(savedBest) && savedBest > 0) game.best = savedBest;
  } catch (e) { /* private mode */ }

  var els = {};
  ['hud', 'barHealth', 'barHunger', 'barThirst', 'barStamina', 'dayIcon', 'dayText',
   'invWood', 'invStone', 'invBerries', 'invLeaves', 'craftFire', 'craftShelter', 'eatBtn',
   'muteBtn', 'crosshair', 'prompt', 'toast', 'flash', 'hurtFlash', 'startScreen', 'endScreen',
   'startBtn', 'againBtn', 'joystick', 'stick', 'actionBtn', 'sprintBtn', 'startBest',
   'endEyebrow', 'endTitle', 'endSub', 'endStats', 'endBest', 'pauseBtn', 'pauseScreen',
   'resumeBtn', 'restartBtn', 'nameInput', 'endNameInput', 'submitScoreBtn', 'submitStatus',
   'endScore', 'endBoard', 'endLbList', 'shareBtn', 'sensRange', 'sensVal', 'muteCheck'].forEach(function (id) {
    els[id] = document.getElementById(id);
  });

  function toast(msg, now) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    game.toastUntil = now + 3.0;
  }
  function flashEl(el) {
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go');
  }
  function refreshBestUI() {
    var bestScore = 0;
    try { bestScore = parseInt(localStorage.getItem('jungle-survival-best-score'), 10) || 0; } catch (e) { /* ignore */ }
    if (game.best > 0 || bestScore > 0) {
      els.startBest.hidden = false;
      els.startBest.textContent = 'Best: survived ' + game.best + (game.best === 1 ? ' day' : ' days') +
        (bestScore > 0 ? ' · best score ' + bestScore.toLocaleString('en-IN') : '');
    }
  }
  refreshBestUI();
  function refreshHUD() {
    var bars = [
      [els.barHealth, game.health], [els.barHunger, game.hunger],
      [els.barThirst, game.thirst], [els.barStamina, game.stamina]
    ];
    bars.forEach(function (b) {
      b[0].style.width = clamp(b[1], 0, 100) + '%';
      b[0].classList.toggle('low', b[1] < 26);
    });
    els.invWood.textContent = game.inv.wood;
    els.invStone.textContent = game.inv.stone;
    els.invBerries.textContent = game.inv.berries;
    els.invLeaves.textContent = game.inv.leaves;
    els.craftFire.disabled = !(game.inv.wood >= 3 && game.inv.stone >= 2);
    els.craftShelter.disabled = !(game.inv.wood >= 6 && game.inv.leaves >= 4);
    els.eatBtn.disabled = game.inv.berries < 1;
    var phase = phaseName(game.dayTime);
    els.dayText.textContent = 'Day ' + game.day + ' · ' + phase;
    els.dayIcon.textContent = lightCur.night > 0.55 ? '🌙' : (phase === 'Dusk' || phase === 'Dawn' ? '🌇' : '☀');
  }

  function resetGame() {
    player.x = CAMP.x; player.z = CAMP.z + 6; player.yaw = 0.35; player.pitch = -0.03;
    player.eyeSmooth = heightAt(player.x, player.z) + 1.7;
    game.day = 1; game.dayTime = 0.09; game.elapsed = 0;
    game.health = 100; game.hunger = 82; game.thirst = 76; game.stamina = 100;
    game.inv = { wood: 0, stone: 0, berries: 0, leaves: 0 };
    game.gathered = 0; game.firesBuilt = 0; game.sheltersBuilt = 0; game.predatorHits = 0;
    game.warnFlags = {}; game.hurtCooldown = 0;
    fires.forEach(function (f) { scene.remove(f.grp); });
    fires.length = 0;
    shelters.forEach(function (s) { scene.remove(s.grp); });
    shelters.length = 0;
    interactables.forEach(function (it) {
      it.readyAt = 0;
      it.grp.visible = true;
      if (it.berries) it.berries.visible = true;
    });
    predator.state = 'gone';
    predator.grp.visible = false;
    snakes.forEach(function (s) { s.cooldown = 0; });
    setDayLighting(game.dayTime);
    shadowDirty = true;
    refreshHUD();
  }
  function lockPointer() {
    if (isTouch || !renderer.domElement.requestPointerLock) return;
    try {
      var pr = renderer.domElement.requestPointerLock();
      if (pr && pr.catch) pr.catch(function () { /* drag-look still works */ });
    } catch (e) { /* drag-look still works */ }
  }
  function startGame() {
    initAudio();
    if (els.nameInput && els.nameInput.value.trim()) { settings.name = els.nameInput.value.trim().slice(0, 20); saveSettings(); }
    game.submitted = false;
    resetGame();
    els.pauseScreen.hidden = true;
    game.state = 'playing';
    els.startScreen.hidden = true;
    els.endScreen.hidden = true;
    els.hud.hidden = false;
    els.crosshair.hidden = false;
    if (isTouch) { els.joystick.hidden = false; els.actionBtn.hidden = false; els.sprintBtn.hidden = false; }
    toast('Survive 3 days. Gather wood + stone and build a fire before dark.', performance.now() / 1000);
    lockPointer();
  }
  function endGame(won) {
    game.state = won ? 'won' : 'lost';
    var daysSurvived = won ? 3 : Math.max(0, game.day - 1);
    if (daysSurvived > game.best) {
      game.best = daysSurvived;
      try { localStorage.setItem('jungle-survival-best-days', String(daysSurvived)); } catch (e) { /* ignore */ }
    }
    refreshBestUI();
    els.endEyebrow.textContent = won ? 'Dawn of day 4' : 'The jungle wins this time';
    els.endTitle.textContent = won ? 'You survived' : 'You didn\'t make it';
    els.endSub.textContent = won
      ? 'Rescue rotors over the canopy. Three nights in the jungle, and you walked out.'
      : 'You lasted ' + daysSurvived + (daysSurvived === 1 ? ' day' : ' days') + '. The fire, the river and the berries were all there — try a different first day.';
    els.endStats.innerHTML =
      'Days survived <strong>' + daysSurvived + ' / 3</strong><br>' +
      'Gathered <strong>' + game.gathered + '</strong> · Campfires <strong>' + game.firesBuilt +
      '</strong> · Shelters <strong>' + game.sheltersBuilt + '</strong>';
    els.endBest.textContent = game.best > 0 ? 'Best: survived ' + game.best + (game.best === 1 ? ' day' : ' days') : '';
    game.lastResult = {
      days: daysSurvived, seconds: Math.floor(game.elapsed), won: won,
      difficulty: settings.difficulty
    };
    game.lastScore = window.JungleLeaderboard
      ? window.JungleLeaderboard.scoreFor(daysSurvived, game.elapsed, won, settings.difficulty)
      : Math.round((daysSurvived * 1000 + Math.floor(game.elapsed) + (won ? 5000 : 0)) * diff().mult);
    try {
      var prevBestScore = parseInt(localStorage.getItem('jungle-survival-best-score'), 10) || 0;
      if (game.lastScore > prevBestScore) localStorage.setItem('jungle-survival-best-score', String(game.lastScore));
    } catch (e) { /* ignore */ }
    els.endScore.textContent = 'Score ' + game.lastScore.toLocaleString('en-IN') +
      (settings.difficulty !== 'normal' ? ' (' + settings.difficulty + ' ' + diff().mult + '×)' : '');
    if (els.endNameInput) els.endNameInput.value = settings.name || '';
    els.submitStatus.textContent = '';
    els.submitScoreBtn.disabled = false;
    els.submitScoreBtn.textContent = 'Submit score';
    els.endBoard.hidden = true;
    if (won) unlock('survivor');
    els.hud.hidden = true;
    els.crosshair.hidden = true;
    els.prompt.hidden = true;
    els.joystick.hidden = true;
    els.actionBtn.hidden = true;
    els.sprintBtn.hidden = true;
    els.toast.hidden = true;
    els.endScreen.hidden = false;
    if (document.exitPointerLock) document.exitPointerLock();
    sfx(won ? 'win' : 'lose');
  }
  els.startBtn.addEventListener('click', startGame);
  els.againBtn.addEventListener('click', startGame);

  /* pause + settings */
  function pauseGame() {
    if (game.state !== 'playing') return;
    game.state = 'paused';
    els.pauseScreen.hidden = false;
    els.prompt.hidden = true;
    if (document.exitPointerLock) document.exitPointerLock();
  }
  function resumeGame() {
    if (game.state !== 'paused') return;
    game.state = 'playing';
    els.pauseScreen.hidden = true;
    lockPointer();
  }
  els.pauseBtn.addEventListener('click', pauseGame);
  els.resumeBtn.addEventListener('click', resumeGame);
  els.restartBtn.addEventListener('click', startGame);
  document.addEventListener('pointerlockchange', function () {
    if (game.state === 'playing' && !document.pointerLockElement && !isTouch && game.lockedOnce) pauseGame();
    if (document.pointerLockElement) game.lockedOnce = true;
  });
  function segWire(id, attr, apply) {
    var seg = document.getElementById(id);
    if (!seg) return;
    seg.querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        seg.querySelectorAll('button').forEach(function (b) { b.classList.remove('is-active'); b.setAttribute('aria-pressed', 'false'); });
        btn.classList.add('is-active');
        btn.setAttribute('aria-pressed', 'true');
        apply(btn.getAttribute(attr));
      });
    });
  }
  function segSet(id, attr, value) {
    var seg = document.getElementById(id);
    if (!seg) return;
    seg.querySelectorAll('button').forEach(function (btn) {
      var on = btn.getAttribute(attr) === value;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  segWire('diffSeg', 'data-diff', function (v) { settings.difficulty = v; saveSettings(); });
  segWire('qualitySeg', 'data-quality', function (v) { settings.quality = v; saveSettings(); applyQuality(); });
  segSet('diffSeg', 'data-diff', settings.difficulty);
  segSet('qualitySeg', 'data-quality', settings.quality);
  if (els.nameInput) els.nameInput.value = settings.name || '';
  if (els.sensRange) {
    els.sensRange.value = settings.sensitivity;
    els.sensVal.textContent = Number(settings.sensitivity).toFixed(1) + '×';
    els.sensRange.addEventListener('input', function () {
      settings.sensitivity = parseFloat(els.sensRange.value) || 1;
      els.sensVal.textContent = settings.sensitivity.toFixed(1) + '×';
      saveSettings();
    });
  }
  if (els.muteCheck) {
    els.muteCheck.checked = !!settings.muted;
    els.muteCheck.addEventListener('change', function () {
      if (!!settings.muted !== els.muteCheck.checked) toggleMute();
    });
  }
  renderAchievements();

  /* leaderboard submit + share */
  var lastSubmitAt = 0;
  els.submitScoreBtn.addEventListener('click', function () {
    if (!game.lastResult || game.submitted) return;
    var name = (els.endNameInput.value || '').trim();
    if (name.length < 2) { els.submitStatus.textContent = 'Enter a name (2-20 characters) first.'; els.endNameInput.focus(); return; }
    if (Date.now() - lastSubmitAt < 15000) { els.submitStatus.textContent = 'Wait a few seconds between submissions.'; return; }
    settings.name = name.slice(0, 20); saveSettings();
    if (els.nameInput) els.nameInput.value = settings.name;
    els.submitScoreBtn.disabled = true;
    els.submitScoreBtn.textContent = 'Submitting…';
    window.JungleLeaderboard.submitScore({
      player_name: settings.name,
      days_survived: game.lastResult.days,
      survived_seconds: game.lastResult.seconds,
      won: game.lastResult.won,
      difficulty: game.lastResult.difficulty
    }).then(function (data) {
      lastSubmitAt = Date.now();
      game.submitted = true;
      els.submitScoreBtn.textContent = 'Score submitted ✓';
      els.submitStatus.textContent = data.rank
        ? 'You are #' + data.rank + ' on the leaderboard.'
        : 'Score saved.';
      els.endBoard.hidden = false;
      els.endLbList.innerHTML = window.JungleLeaderboard.renderRows(data.top || [], data.entry && data.entry.id);
    }).catch(function (err) {
      els.submitScoreBtn.disabled = false;
      els.submitScoreBtn.textContent = 'Submit score';
      els.submitStatus.textContent = 'Could not submit: ' + err.message;
    });
  });
  els.shareBtn.addEventListener('click', function () {
    var r = game.lastResult || { days: 0, won: false };
    var text = (r.won
      ? 'I survived all 3 days in Jungle Survival 🏆'
      : 'I survived ' + r.days + (r.days === 1 ? ' day' : ' days') + ' in Jungle Survival 🌴') +
      ' Score: ' + (game.lastScore || 0).toLocaleString('en-IN') +
      '. Think you can last longer? https://jungle-survival-cyan.vercel.app';
    function done() { els.shareBtn.textContent = 'Copied ✓'; setTimeout(function () { els.shareBtn.textContent = 'Share score'; }, 2200); }
    if (navigator.share) {
      navigator.share({ title: 'Jungle Survival', text: text }).catch(function () { /* user cancelled */ });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { els.submitStatus.textContent = text; });
    } else {
      els.submitStatus.textContent = text;
    }
  });

  /* ---------------- input ---------------- */
  var keys = {};
  var joy = { active: false, id: null, x: 0, y: 0 };
  var touchSprint = false;
  window.addEventListener('keydown', function (ev) {
    keys[ev.code] = true;
    if (ev.code === 'Escape' || ev.code === 'KeyP') {
      if (game.state === 'playing') pauseGame();
      else if (game.state === 'paused') resumeGame();
      return;
    }
    if (game.state === 'playing') {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(ev.code) >= 0) ev.preventDefault();
      if (ev.code === 'KeyE') doInteract();
      else if (ev.code === 'KeyQ') eatBerry();
      else if (ev.code === 'Digit1') craftCampfire();
      else if (ev.code === 'Digit2') craftShelter();
      else if (ev.code === 'KeyM') toggleMute();
    }
  });
  window.addEventListener('keyup', function (ev) { keys[ev.code] = false; });
  window.addEventListener('blur', function () { keys = {}; joy.active = false; joy.x = 0; joy.y = 0; });

  var lookPointers = new Map();
  var el2 = renderer.domElement;
  el2.addEventListener('pointerdown', function (ev) {
    if (game.state !== 'playing') return;
    lookPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { el2.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (!isTouch && document.pointerLockElement !== el2) lockPointer();
  });
  el2.addEventListener('pointermove', function (ev) {
    if (game.state !== 'playing') return;
    if (document.pointerLockElement === el2) {
      player.yaw -= ev.movementX * 0.0021 * settings.sensitivity;
      player.pitch = clamp(player.pitch - ev.movementY * 0.0021 * settings.sensitivity, -1.25, 1.25);
      return;
    }
    if (!lookPointers.has(ev.pointerId)) return;
    var prev = lookPointers.get(ev.pointerId);
    lookPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    player.yaw -= (ev.clientX - prev.x) * 0.0042 * settings.sensitivity;
    player.pitch = clamp(player.pitch - (ev.clientY - prev.y) * 0.0042 * settings.sensitivity, -1.25, 1.25);
  });
  function endLook(ev) { lookPointers.delete(ev.pointerId); }
  el2.addEventListener('pointerup', endLook);
  el2.addEventListener('pointercancel', endLook);

  function joyMove(ev) {
    var rect = els.joystick.getBoundingClientRect();
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var dx = ev.clientX - cx, dy = ev.clientY - cy;
    var max = rect.width / 2 - 8;
    var len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    joy.x = dx / max; joy.y = dy / max;
    els.stick.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
  }
  els.joystick.addEventListener('pointerdown', function (ev) {
    joy.active = true; joy.id = ev.pointerId;
    try { els.joystick.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    joyMove(ev);
    ev.preventDefault();
  });
  els.joystick.addEventListener('pointermove', function (ev) {
    if (joy.active && ev.pointerId === joy.id) joyMove(ev);
  });
  function joyEnd(ev) {
    if (ev.pointerId !== joy.id) return;
    joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
    els.stick.style.transform = 'translate(-50%,-50%)';
  }
  els.joystick.addEventListener('pointerup', joyEnd);
  els.joystick.addEventListener('pointercancel', joyEnd);
  els.sprintBtn.addEventListener('pointerdown', function (ev) {
    touchSprint = !touchSprint;
    els.sprintBtn.setAttribute('aria-pressed', touchSprint ? 'true' : 'false');
    ev.preventDefault();
  });
  els.actionBtn.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    doInteract();
  });
  function toggleMute() {
    audio.muted = !audio.muted;
    settings.muted = audio.muted; saveSettings();
    if (els.muteCheck) els.muteCheck.checked = audio.muted;
    if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
    els.muteBtn.textContent = audio.muted ? '🔇' : '🔊';
    els.muteBtn.setAttribute('aria-pressed', audio.muted ? 'true' : 'false');
  }
  els.muteBtn.addEventListener('click', toggleMute);
  els.craftFire.addEventListener('click', craftCampfire);
  els.craftShelter.addEventListener('click', craftShelter);
  els.eatBtn.addEventListener('click', eatBerry);

  function walkable(x, z) {
    if (Math.hypot(x, z) > 84) return false;
    var h = heightAt(x, z);
    if (h < -0.55) return false;              // deep river
    if (slopeAt(x, z) > 1.7) return false;    // rim hills / steep banks
    for (var i = 0; i < treeColliders.length; i++) {
      var c = treeColliders[i];
      var dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r) return false;
    }
    for (var j = 0; j < ruinColliders.length; j++) {
      var rc = ruinColliders[j];
      var rdx = x - rc.x, rdz = z - rc.z;
      if (rdx * rdx + rdz * rdz < rc.r * rc.r) return false;
    }
    return true;
  }
  function nearFire(x, z, radius) {
    for (var i = 0; i < fires.length; i++) {
      if (fires[i].fuel > 0 && Math.hypot(x - fires[i].x, z - fires[i].z) < radius) return fires[i];
    }
    return null;
  }
  function nearShelter(x, z, radius) {
    for (var i = 0; i < shelters.length; i++) {
      if (Math.hypot(x - shelters[i].x, z - shelters[i].z) < radius) return shelters[i];
    }
    return null;
  }

  /* ---------------- interact / gather / craft ---------------- */
  function currentPrompt(now) {
    // fire interactions first (cook / stoke)
    var fire = nearFire(player.x, player.z, 3.4);
    if (fire) {
      if (game.inv.berries > 0) return { kind: 'cook', label: (isTouch ? '✋' : 'E') + ' — Cook & eat berry (+38 hunger)', fire: fire };
      if (game.inv.wood > 0 && fire.fuel < 110) return { kind: 'stoke', label: (isTouch ? '✋' : 'E') + ' — Add wood to fire', fire: fire };
    }
    if (game.thirst < 55 && riverDist(player.x, player.z) < 9.5 && heightAt(player.x, player.z) < 1.6) {
      return { kind: 'drink', label: (isTouch ? '✋' : 'E') + ' — Drink from the river' };
    }
    var best = null, bestD = 1e9;
    interactables.forEach(function (it) {
      if (now < it.readyAt) return;
      var d = Math.hypot(player.x - it.x, player.z - it.z);
      if (d < it.r && d < bestD) { best = it; bestD = d; }
    });
    if (best) return { kind: 'gather', label: (isTouch ? '✋' : 'E') + ' — ' + best.label, item: best };
    if (riverDist(player.x, player.z) < 9.5 && heightAt(player.x, player.z) < 1.6) {
      return { kind: 'drink', label: (isTouch ? '✋' : 'E') + ' — Drink from the river' };
    }
    return null;
  }
  function doInteract() {
    if (game.state !== 'playing') return;
    var now = performance.now() / 1000;
    var p = currentPrompt(now);
    if (!p) return;
    if (p.kind === 'drink') {
      game.thirst = clamp(game.thirst + 48, 0, 100);
      sfx('drink');
      toast('You drink deep from the river. Thirst restored.', now);
    } else if (p.kind === 'cook') {
      game.inv.berries--;
      game.hunger = clamp(game.hunger + 38, 0, 100);
      unlock('cook');
      game.health = clamp(game.health + 3, 0, 100);
      sfx('eat');
      toast('Cooked berries over the fire. Much better.', now);
    } else if (p.kind === 'stoke') {
      game.inv.wood--;
      p.fire.fuel = Math.min(p.fire.fuel + 75, 180);
      sfx('craft');
      toast('Fire stoked. It will burn longer tonight.', now);
    } else if (p.kind === 'gather') {
      var it = p.item;
      it.readyAt = now + 55; // regrows / replenishes
      game.gathered++;
      if (game.gathered >= 20) unlock('forager');
      if (it.kind === 'berries') {
        game.inv.berries += 3;
        if (it.berries) it.berries.visible = false;
        setTimeout(function () { if (it.berries) it.berries.visible = true; }, 55000);
        toast('+3 berries — press Q to eat, or cook them at a fire', now);
      } else if (it.kind === 'wood') {
        game.inv.wood += 2;
        toast('+2 wood', now);
      } else if (it.kind === 'stone') {
        game.inv.stone += 2;
        toast('+2 stone', now);
      } else if (it.kind === 'leaves') {
        game.inv.leaves += 3;
        toast('+3 leaves', now);
      }
      sfx('gather');
      flashEl(els.flash);
    }
    refreshHUD();
  }
  function eatBerry() {
    if (game.state !== 'playing' || game.inv.berries < 1) return;
    game.inv.berries--;
    game.hunger = clamp(game.hunger + 17, 0, 100);
    sfx('eat');
    toast('Raw berries. Better cooked, but they help.', performance.now() / 1000);
    refreshHUD();
  }
  function placeInFront(dist) {
    var x = player.x - Math.sin(player.yaw) * dist;
    var z = player.z - Math.cos(player.yaw) * dist;
    return { x: x, z: z };
  }
  function craftCampfire() {
    if (game.state !== 'playing') return;
    var now = performance.now() / 1000;
    if (game.inv.wood < 3 || game.inv.stone < 2) {
      toast('Campfire needs 3 wood + 2 stone. Logs and stone piles are scattered around.', now);
      return;
    }
    if (fires.length >= 5) { toast('You already have enough fires burning.', now); return; }
    var spot = placeInFront(2.6);
    if (heightAt(spot.x, spot.z) < 0.25 || riverDist(spot.x, spot.z) < 6) {
      toast('Too wet here — build the fire on dry ground.', now);
      return;
    }
    game.inv.wood -= 3;
    game.inv.stone -= 2;
    buildCampfire(spot.x, spot.z);
    game.firesBuilt++;
    unlock('first_fire');
    sfx('craft');
    flashEl(els.flash);
    toast('Campfire built. Stay near it at night — and keep it fed.', now);
    refreshHUD();
  }
  function craftShelter() {
    if (game.state !== 'playing') return;
    var now = performance.now() / 1000;
    if (game.inv.wood < 6 || game.inv.leaves < 4) {
      toast('Shelter needs 6 wood + 4 leaves (banana plants).', now);
      return;
    }
    var spot = placeInFront(3.4);
    if (heightAt(spot.x, spot.z) < 0.3 || riverDist(spot.x, spot.z) < 7) {
      toast('Too wet here — build the shelter on dry ground.', now);
      return;
    }
    game.inv.wood -= 6;
    game.inv.leaves -= 4;
    buildShelter(spot.x, spot.z, player.yaw + Math.PI);
    game.sheltersBuilt++;
    unlock('shelter');
    sfx('craft');
    flashEl(els.flash);
    toast('Shelter built. Rest near it to recover health.', now);
    refreshHUD();
  }
  function hurt(amount, cause, now) {
    if (game.state !== 'playing' || now < game.hurtCooldown) return;
    game.hurtCooldown = now + 0.7;
    game.health = clamp(game.health - amount, 0, 100);
    flashEl(els.hurtFlash);
    sfx('hurt');
    if (cause) toast(cause, now);
    refreshHUD();
    if (game.health <= 0) endGame(false);
  }

  /* ---------------- per-frame updates ---------------- */
  function updateFires(dt, now) {
    var nearest = 1e9;
    fires.forEach(function (fire) {
      if (fire.fuel > 0) fire.fuel -= dt;
      var lit = fire.fuel > 0;
      var flicker = 0.86 + Math.sin(now * 11 + fire.x) * 0.09 + Math.sin(now * 23 + fire.z) * 0.07;
      var strength = lit ? clamp(fire.fuel / 22, 0.25, 1) : 0;
      fire.light.intensity = 32 * flicker * strength * (0.55 + lightCur.night * 0.75);
      fire.glow.material.opacity = 0.55 * flicker * strength;
      fire.embers.material.emissiveIntensity = 2.4 * strength * flicker;
      fire.flames.forEach(function (flame, fi) {
        flame.visible = lit;
        flame.scale.set(1, (0.85 + Math.sin(now * 9 + fi * 2.1 + fire.x) * 0.16) * strength, 1);
        flame.rotation.y += dt * (0.7 + fi * 0.23);
      });
      var posAttr = fire.sparks.geometry.attributes.position;
      for (var i = 0; i < fire.sparkSeed.length; i++) {
        var t = (now * 0.32 + fire.sparkSeed[i]) % 1;
        posAttr.setXYZ(i,
          Math.sin(fire.sparkSeed[i] * 40 + t * 5) * 0.34 * (1 + t),
          0.5 + t * 2.6,
          Math.cos(fire.sparkSeed[i] * 31 + t * 4) * 0.34 * (1 + t));
      }
      posAttr.needsUpdate = true;
      fire.sparks.material.opacity = lit ? 0.9 * strength : 0;
      if (lit) nearest = Math.min(nearest, Math.hypot(player.x - fire.x, player.z - fire.z));
    });
    if (audio.fireGain) {
      var target = (game.state === 'playing' && nearest < 16) ? clamp(1 - nearest / 16, 0, 1) * 0.5 : 0;
      audio.fireGain.gain.value = lerp(audio.fireGain.gain.value, target, 0.08);
    }
  }
  function updatePredator(dt, now) {
    var night = lightCur.night;
    if (game.state !== 'playing' || night < 0.55) {
      if (predator.state !== 'gone') { predator.state = 'gone'; predator.grp.visible = false; }
      return;
    }
    var safe = nearFire(player.x, player.z, 9.5) || nearShelter(player.x, player.z, 5.5);
    if (predator.state === 'gone') {
      var a = rand() * Math.PI * 2;
      predator.x = clamp(player.x + Math.cos(a) * 34, -80, 80);
      predator.z = clamp(player.z + Math.sin(a) * 34, -80, 80);
      predator.state = 'stalk';
      predator.lungeAt = now + 6 + rand() * 5;
      predator.grp.visible = true;
      sfx('growl');
      toast('Something is watching from the dark. Get to firelight!', now);
    }
    var dx = player.x - predator.x, dz = player.z - predator.z;
    var dist = Math.hypot(dx, dz) || 0.001;
    var ux = dx / dist, uz = dz / dist;
    var vx = 0, vz = 0;
    if (safe) {
      // circle at the edge of the light, unwilling to enter it
      var want = 15;
      var radial = clamp((dist - want) * 0.55, -3.4, 3.4);
      vx = ux * radial + -uz * predator.circleDir * 2.6;
      vz = uz * radial + ux * predator.circleDir * 2.6;
      if (rand() < dt * 0.05) predator.circleDir *= -1;
      predator.lungeAt = Math.max(predator.lungeAt, now + 3);
    } else if (now >= predator.lungeAt && dist < 21) {
      // lunge
      vx = ux * 13.5 * diff().jagSpeed; vz = uz * 13.5 * diff().jagSpeed;
      if (dist < 3.1 && now >= predator.hitCooldown) {
        predator.hitCooldown = now + 2.6;
        predator.lungeAt = now + 5 + rand() * 4;
        game.predatorHits++;
        predator.x -= ux * 5; predator.z -= uz * 5;
        hurt(diff().jagDmg, 'The jaguar slashes you! Run for the fire!', now);
        sfx('growl');
      } else if (dist > 23) {
        predator.lungeAt = now + 2;
      }
    } else {
      var stalkSpeed = (dist > 17 ? 6.4 : 3.1) * diff().jagSpeed;
      vx = ux * stalkSpeed + -uz * predator.circleDir * 1.5;
      vz = uz * stalkSpeed + ux * predator.circleDir * 1.5;
      if (dist < 6.5) { vx = -ux * 2.4; vz = -uz * 2.4; } // keeps its distance until the lunge
    }
    predator.x = clamp(predator.x + vx * dt, -84, 84);
    predator.z = clamp(predator.z + vz * dt, -84, 84);
    predator.speed = Math.hypot(vx, vz);
    var targetYaw = Math.atan2(-(player.z - predator.z), player.x - predator.x);
    predator.yaw = targetYaw;
    predator.grp.position.set(predator.x, Math.max(heightAt(predator.x, predator.z), 0.1), predator.z);
    predator.grp.rotation.y = -predator.yaw;
    var stride = now * (4 + predator.speed * 1.6);
    predator.legs.forEach(function (leg, li) {
      leg.rotation.x = Math.sin(stride + (li % 2) * Math.PI + (li > 1 ? 0.6 : 0)) * clamp(predator.speed / 9, 0.15, 0.75);
    });
    predator.tail.rotation.x = Math.sin(now * 2.2) * 0.35;
    predator.grp.position.y += Math.abs(Math.sin(stride)) * 0.05 * clamp(predator.speed / 8, 0, 1);
  }
  function updateSnakes(dt, now) {
    snakes.forEach(function (snake) {
      var t = now * 0.55 + snake.phase;
      var cx = snake.cx + Math.sin(t * 0.37) * 3.4;
      var cz = snake.cz + Math.cos(t * 0.29) * 3.4;
      snake.segs.forEach(function (seg, si) {
        var st = t - si * 0.34;
        var sx = cx + Math.sin(st * 2.1) * 0.55 - si * 0.3 * Math.cos(t * 0.37);
        var sz = cz + Math.cos(st * 2.1) * 0.55 - si * 0.3 * Math.sin(t * 0.29);
        seg.position.set(sx, Math.max(heightAt(sx, sz), 0.1) + 0.13, sz);
      });
      var hx = cx + Math.sin(t * 2.1) * 0.55 + 0.34 * Math.cos(t * 0.37);
      var hz = cz + Math.cos(t * 2.1) * 0.55 + 0.34 * Math.sin(t * 0.29);
      snake.head.position.set(hx, Math.max(heightAt(hx, hz), 0.1) + 0.16, hz);
      snake.x = hx; snake.z = hz;
      if (game.state === 'playing' && now >= snake.cooldown &&
          Math.hypot(player.x - hx, player.z - hz) < 1.7) {
        snake.cooldown = now + 6;
        sfx('hiss');
        hurt(7, 'Snake bite! Watch the ground near the river.', now);
        game.stamina = clamp(game.stamina - 22, 0, 100);
      }
    });
  }
  function warnOnce(key, msg, now) {
    if (game.warnFlags[key]) return;
    game.warnFlags[key] = true;
    toast(msg, now);
  }
  function updateGame(dt, now, rawDt) {
    if (game.state === 'paused') return;
    updateFires(dt, now);
    updateSnakes(dt, now);
    // fireflies drift
    (function () {
      var attr = fireflies.pts.geometry.attributes.position;
      for (var i = 0; i < fireflies.seeds.length; i++) {
        var s = fireflies.seeds[i];
        attr.setXYZ(i,
          fireflies.base[i * 3] + Math.sin(now * 0.5 + s) * 1.6,
          fireflies.base[i * 3 + 1] + Math.sin(now * 0.9 + s * 2.2) * 0.5,
          fireflies.base[i * 3 + 2] + Math.cos(now * 0.42 + s * 1.4) * 1.6);
      }
      attr.needsUpdate = true;
    })();
    if (els.toast.hidden === false && now > game.toastUntil) els.toast.hidden = true;
    if (game.state !== 'playing') {
      if (game.state === 'menu') setDayLighting(0.14 + Math.sin(now * 0.02) * 0.03);
      return;
    }

    game.elapsed += rawDt;
    var prevDayTime = game.dayTime;
    game.dayTime += rawDt / DAY_LENGTH;
    if (game.dayTime >= 1) {
      game.dayTime -= 1;
      game.day++;
      game.warnFlags = {};
      if (game.day >= 4) { setDayLighting(0.02); endGame(true); return; }
      unlock('night_owl');
      toast('Dawn of day ' + game.day + '. ' + (4 - game.day) + ' more night' + (4 - game.day === 1 ? '' : 's') + ' to survive.', now);
      sfx('bird');
    }
    if (prevDayTime < 0.58 && game.dayTime >= 0.58) {
      toast('Dusk. Build or stoke a fire — the jungle hunts at night.', now);
    }
    setDayLighting(game.dayTime);
    game.shadowTimer += dt;
    if (game.shadowTimer > 2.5) { game.shadowTimer = 0; shadowDirty = true; }

    /* survival stats */
    var sprinting = false;
    game.hunger = clamp(game.hunger - rawDt * 0.30 * diff().drain, 0, 100);
    game.thirst = clamp(game.thirst - rawDt * 0.44 * diff().drain, 0, 100);
    if (game.hunger <= 0) { game.health -= rawDt * 1.15; warnOnce('starve', 'You are starving — eat berries (Q) or cook them at a fire.', now); }
    else if (game.hunger < 24) warnOnce('hungry', 'Hunger is low. Berry bushes glow red.', now);
    if (game.thirst <= 0) { game.health -= rawDt * 1.5; warnOnce('dehydrate', 'You are dehydrating — get to the river and drink (E).', now); }
    else if (game.thirst < 24) warnOnce('thirsty', 'Thirst is low. The river is to the east.', now);
    var resting = nearFire(player.x, player.z, 6.5) || nearShelter(player.x, player.z, 4.5);
    if (resting && game.hunger > 26 && game.thirst > 26 && game.health > 0) {
      game.health = clamp(game.health + rawDt * (nearShelter(player.x, player.z, 4.5) ? 2.1 : 1.4), 0, 100);
    }
    if (game.health <= 0) { game.health = 0; refreshHUD(); endGame(false); return; }

    /* movement */
    var fwdIn = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
    var strafeIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    var len = Math.hypot(fwdIn, strafeIn);
    player.moving = len > 0.08 ? Math.min(len, 1) : 0;
    if (len > 0.08) {
      fwdIn /= Math.max(len, 1); strafeIn /= Math.max(len, 1);
      var wantSprint = keys.ShiftLeft || keys.ShiftRight || touchSprint;
      sprinting = wantSprint && game.stamina > 2;
      if (sprinting) game.stamina = clamp(game.stamina - rawDt * 17, 0, 100);
      var speed = (sprinting ? 13.6 : 7.6) * Math.min(len, 1);
      if (heightAt(player.x, player.z) < 0.1) speed *= 0.55; // wading
      var sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
      var vx = (-sinY * fwdIn + cosY * strafeIn) * speed;
      var vz = (-cosY * fwdIn - sinY * strafeIn) * speed;
      var nx = player.x + vx * dt, nz = player.z + vz * dt;
      if (walkable(nx, nz)) { player.x = nx; player.z = nz; }
      else if (walkable(nx, player.z)) { player.x = nx; }
      else if (walkable(player.x, nz)) { player.z = nz; }
      player.bobPhase += dt * (sprinting ? 11 : 8);
    }
    if (!sprinting) game.stamina = clamp(game.stamina + rawDt * (player.moving ? 9 : 16), 0, 100);

    updatePredator(dt, now);

    /* prompt */
    var prompt = currentPrompt(now);
    game.promptTarget = prompt;
    if (prompt) {
      els.prompt.textContent = prompt.label;
      els.prompt.hidden = false;
    } else {
      els.prompt.hidden = true;
    }

    /* ambience */
    audio.ambTimer -= rawDt;
    if (audio.ctx && audio.ambTimer <= 0) {
      audio.ambTimer = 2.2 + Math.random() * 4.5;
      if (lightCur.night > 0.55) { sfx('cricket'); setTimeout(function () { sfx('cricket'); }, 180); }
      else if (Math.random() < 0.75) sfx('bird');
    }
    refreshHUD();
  }

  var camTarget = new THREE.Vector3(4, 3, 2);
  function placeCamera(now) {
    if (game.state === 'playing' || game.state === 'paused' || game.state === 'won' || game.state === 'lost') {
      var groundY = Math.max(heightAt(player.x, player.z), 0.05);
      var eyeTarget = groundY + 1.7;
      player.eyeSmooth = lerp(player.eyeSmooth || eyeTarget, eyeTarget, 0.16);
      var bob = reducedMotion ? 0 : Math.sin(player.bobPhase) * 0.055 * player.moving;
      camera.position.set(player.x, player.eyeSmooth + bob, player.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(player.pitch, player.yaw, 0);
      return;
    }
    // menu backdrop: slow orbit over the clearing toward river + ruins
    var a = 0.62 + (reducedMotion ? 0 : Math.sin(now * 0.04) * 0.12);
    var dist = window.innerWidth / window.innerHeight < 0.8 ? 92 : 74;
    camera.position.set(
      camTarget.x + dist * Math.sin(a),
      47 + Math.sin(now * 0.03) * 2.5,
      camTarget.z + dist * Math.cos(a)
    );
    var minY = heightAt(camera.position.x, camera.position.z) + 2.2;
    if (camera.position.y < minY) camera.position.y = minY;
    camera.lookAt(camTarget);
  }
  function frameCamera() {
    var aspect = window.innerWidth / window.innerHeight;
    camera.fov = aspect < 0.8 ? 74 : (aspect < 1.2 ? 64 : 58);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  /* test / debug hook (not shown in UI) */
  window.JungleSurvival = {
    game: game, player: player, predator: predator, fires: fires, shelters: shelters,
    interactables: interactables, heightAt: heightAt, walkable: walkable,
    start: startGame, interact: doInteract, eat: eatBerry, pause: pauseGame, resume: resumeGame,
    settings: settings, achievements: achievements, unlock: unlock,
    craftFire: craftCampfire, craftShelter: craftShelter,
    teleport: function (x, z) { player.x = x; player.z = z; player.eyeSmooth = Math.max(heightAt(x, z), 0.05) + 1.7; },
    setDayTime: function (t) { game.dayTime = t; setDayLighting(t); },
    setDay: function (d) { game.day = d; },
    give: function (wood, stone, berries, leaves) {
      game.inv.wood += wood || 0; game.inv.stone += stone || 0;
      game.inv.berries += berries || 0; game.inv.leaves += leaves || 0;
      refreshHUD();
    }
  };

  /* ---------------- planar reflection pass ---------------- */
  var virtualCam = new THREE.PerspectiveCamera();
  var clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.04);
  var bias = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1
  );
  var tmpV = new THREE.Vector3(), tmpUp = new THREE.Vector3();
  function renderReflection() {
    virtualCam.fov = camera.fov; virtualCam.aspect = camera.aspect;
    virtualCam.near = camera.near; virtualCam.far = camera.far;
    virtualCam.updateProjectionMatrix();
    virtualCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    camera.getWorldDirection(tmpV).add(camera.position);
    tmpV.y = -tmpV.y;
    tmpUp.setFromMatrixColumn(camera.matrixWorld, 1);
    tmpUp.y = -tmpUp.y;
    virtualCam.up.copy(tmpUp);
    virtualCam.lookAt(tmpV);
    virtualCam.updateMatrixWorld();
    waterUniforms.uTexMatrix.value
      .copy(bias)
      .multiply(virtualCam.projectionMatrix)
      .multiply(virtualCam.matrixWorldInverse)
      .multiply(water.matrixWorld);
    var hidden = [];
    reflHide.forEach(function (o) { if (o.visible) { o.visible = false; hidden.push(o); } });
    renderer.clippingPlanes = [clipPlane];
    renderer.setRenderTarget(reflRT);
    renderer.render(scene, virtualCam);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    hidden.forEach(function (o) { o.visible = true; });
  }

  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    var rw = Math.min(isSoftware ? 512 : 1024, Math.max(384, (w * 0.6) | 0));
    reflRT.setSize(rw, Math.max(384, (rw * h / w) | 0));
    frameCamera();
  }
  window.addEventListener('resize', onResize);
  onResize();
  applyQuality();
  setDayLighting(game.dayTime);
  refreshHUD();

  /* ---------------- main loop ---------------- */
  var startMs = performance.now(), lastMs = startMs;
  var firstFrame = true, frameCount = 0, lastRenderMs = 0;
  function tick() {
    requestAnimationFrame(tick);
    var nowMs = performance.now();
    if (isSoftware && nowMs - lastRenderMs < 90) return;
    lastRenderMs = nowMs;
    var rawDt = Math.min((nowMs - lastMs) / 1000, 0.5);
    var dt = Math.min(rawDt, 0.2);
    lastMs = nowMs;
    var now = (nowMs - startMs) / 1000;
    timeU.value = reducedMotion ? now * 0.35 : now;
    updateGame(dt, now, rawDt);
    placeCamera(now);
    pollen.position.y = Math.sin(now * 0.4) * 0.35;
    pollen.position.x = Math.sin(now * 0.11) * 1.6;
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    frameCount++;
    try {
      var lowQ = settings.quality === 'low';
      if ((!isSoftware && !lowQ) || frameCount % 10 === 1) renderReflection();
      if (isSoftware || lowQ) renderer.render(scene, camera);
      else composer.render();
    } catch (err) {
      showError('The jungle hit a rendering problem: ' + err.message);
      throw err;
    }
    if (firstFrame) {
      firstFrame = false;
      document.getElementById('loading').classList.add('done');
      els.startBtn.disabled = false;
      els.startBtn.textContent = 'Survive';
    }
  }
  tick();
}
window.addEventListener('DOMContentLoaded', function () { setTimeout(startJungle, 40); });
