/* =========================================================
   Walid Orkhis · Matchday portfolio
   One procedural 3D stadium. Native scroll drives the camera.
   Three.js + custom GLSL + UnrealBloom · GSAP ScrollTrigger · Lenis
   ========================================================= */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = matchMedia('(max-width: 760px)').matches;
function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch { return false; }
}
const USE3D = hasWebGL() && !REDUCED;
if (!USE3D) document.body.classList.add('no3d');

/* =========================================================
   DOM layer: smooth scroll, HUD, timeline, reveals
   ========================================================= */
let lenis = null;
if (!REDUCED && window.Lenis) {
  lenis = new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.4 });
}
$$('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const t = $(a.getAttribute('href'));
    if (!t) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(t, { duration: 1.8 });
    else t.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
  });
});

// Split hero name into characters for the intro animation
const heroName = $('#heroName');
heroName.innerHTML = heroName.innerHTML
  .split(/<br\s*\/?>/i)
  .map((w) => [...w.trim()].map((c) => `<span class="ch">${c}</span>`).join(''))
  .join('<br>');

// Club crests: show images/logos/<key>.svg|.png if the file exists, otherwise keep the coloured crest
$$('.crest[data-logo]').forEach((el) => {
  const key = el.dataset.logo;
  const tryExt = (exts) => {
    if (!exts.length) return;
    const img = new Image();
    img.alt = el.dataset.logo + ' logo';
    img.onload = () => { el.textContent = ''; el.appendChild(img); el.hidden = false; };
    img.onerror = () => tryExt(exts.slice(1));
    img.src = `images/logos/${key}.${exts[0]}`;
  };
  tryExt(['svg', 'png', 'webp']);
});

const CHAPTERS = [
  ['kickoff', 'Kick-off'], ['journey', 'Journey'], ['setpieces', 'Projects'],
  ['formation', 'Skills'], ['profile', 'Profile'], ['others', 'Side projects'], ['contact', 'Contact'],
];
const tlMarks = $('#tlMarks');
const markEls = CHAPTERS.map(([id, label]) => {
  const m = document.createElement('button');
  m.className = 'tl-mark'; m.setAttribute('aria-label', label);
  m.innerHTML = `<span>${label}</span>`;
  m.addEventListener('click', () => { const t = $('#' + id); lenis ? lenis.scrollTo(t, { duration: 2 }) : t.scrollIntoView(); });
  tlMarks.appendChild(m);
  return m;
});
const navLinks = $$('.nav a');
const clockEl = $('#clock'), chapterEl = $('#chapter'), tlFill = $('#tlFill');
const scoreHome = $('#scoreHome');

/* shot elements: every [data-shot] in DOM order */
let shots = [];
let chapterTops = [];
let maxScroll = 1;
function measure() {
  const sy = window.scrollY;
  shots = $$('[data-shot]').map((el) => {
    const r = el.getBoundingClientRect();
    return { el, type: el.dataset.shot, proj: +(el.dataset.proj || 0), top: r.top + sy, h: r.height, title: el.dataset.title || '' };
  });
  maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  chapterTops = CHAPTERS.map(([id]) => $('#' + id).getBoundingClientRect().top + sy);
  CHAPTERS.forEach((_, i) => { markEls[i].style.left = `${clamp(chapterTops[i] / maxScroll) * 100}%`; });
}
const steps = $$('.step');

function currentShot() {
  const probe = window.scrollY + innerHeight * 0.5;
  let k = 0;
  for (let i = 0; i < shots.length; i++) if (shots[i].top <= probe) k = i;
  const s = shots[k];
  return { k, p: clamp((probe - s.top) / s.h) };
}
function journeyState() {
  const probe = window.scrollY + innerHeight * 0.5;
  let i = 0;
  for (let j = 0; j < steps.length; j++) if (steps[j].getBoundingClientRect().top + window.scrollY <= probe) i = j;
  const r = steps[i].getBoundingClientRect();
  return { i, q: clamp((innerHeight * 0.5 - r.top) / r.height) };
}

let lastChapterTitle = '';
function updateHUD() {
  const prog = clamp(window.scrollY / maxScroll);
  const min = Math.round(prog * 90);
  clockEl.textContent = min >= 90 ? "90+'" : `${min}'`;
  tlFill.style.width = `${prog * 100}%`;
  const { k } = currentShot();
  const title = shots[k] ? shots[k].title : '';
  if (title !== lastChapterTitle) { chapterEl.textContent = title; lastChapterTitle = title; }
  const y = window.scrollY + innerHeight * 0.5;
  let c = 0; chapterTops.forEach((t, i) => { if (t <= y) c = i; });
  markEls.forEach((m, i) => m.classList.toggle('passed', i <= c));
  const id = CHAPTERS[c][0];
  navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
  // journey step focus
  const js = journeyState();
  // card appears as the ball reaches the player (ball travels in during the first ~45% of each step)
  steps.forEach((s, i) => s.classList.toggle('is-active', i === js.i && (shots[k]?.type === 'journey') && (i === 0 || js.q > 0.36)));
}

// FUT card tilt
const fut = $('#futCard');
fut.addEventListener('pointermove', (e) => {
  const r = fut.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  fut.style.transform = `perspective(900px) rotateY(${x * 18}deg) rotateX(${-y * 18}deg)`;
});
fut.addEventListener('pointerleave', () => { fut.style.transform = ''; });

// GSAP reveals
function setupGSAP() {
  const gsap = window.gsap, ST = window.ScrollTrigger;
  if (!gsap || !ST || REDUCED) return;
  gsap.registerPlugin(ST);
  if (lenis) lenis.on('scroll', ST.update);
  gsap.from('.hero-name .ch', { yPercent: 110, opacity: 0, rotate: 6, stagger: 0.045, duration: 1.1, ease: 'power4.out', delay: 0.15 });
  gsap.from(['.eyebrow', '.hero-role', '.hero-lede', '.hero-cta'], { y: 30, opacity: 0, stagger: 0.1, duration: 1, ease: 'power3.out', delay: 0.55 });
  $$('.reveal').forEach((el) => {
    gsap.from(el, { y: 60, opacity: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 85%' } });
  });
  $$('.project-panel').forEach((el) => {
    gsap.from(el, { x: -50, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el.parentElement, start: 'top 70%' } });
    gsap.from($$('.move li', el), { x: -16, opacity: 0, stagger: 0.08, duration: 0.6, ease: 'power2.out', scrollTrigger: { trigger: el.parentElement, start: 'top 55%' } });
  });
  $$('.fut-stats b').forEach((b) => {
    const n = +b.dataset.count; const o = { v: 0 };
    gsap.to(o, { v: n, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: b, start: 'top 90%' }, onUpdate: () => { b.textContent = Math.round(o.v); } });
  });
}

const loader = $('#loader'), loaderPct = $('#loaderPct');
function hideLoader() {
  if (loader.classList.contains('done')) return;
  loader.classList.add('done');
  setupGSAP();
  measure();
}

window.addEventListener('resize', () => { measure(); if (USE3D) resize3D(); });

/* =========================================================
   Fallback (no WebGL / reduced motion): DOM only
   ========================================================= */
if (!USE3D) {
  measure();
  hideLoader();
  const loop = (t) => { lenis?.raf(t); updateHUD(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

/* =========================================================
   3D WORLD
   ========================================================= */
let renderer, scene, camera, composer, bloom;
let lastW = innerWidth, lastH = innerHeight;
function resize3D() {
  if (!renderer) return;
  // Mobile URL bars change the height while scrolling: resizing the canvas then clears it (black flash).
  const c = renderer.domElement, w = c.clientWidth, h = c.clientHeight;
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
}

if (USE3D) init3D();

function init3D() {
  loaderPct.textContent = ' 10%';
  const canvas = $('#scene');
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); document.body.classList.add('no3d'); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.3 : 1.75));
  lastW = canvas.clientWidth; lastH = canvas.clientHeight;
  renderer.setSize(lastW, lastH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03060c);
  scene.fog = new THREE.FogExp2(0x060b16, 0.0058);

  camera = new THREE.PerspectiveCamera(42, lastW / lastH, 0.1, 900);
  camera.position.set(0, 120, 30);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Guard: a single NaN/Inf pixel gets spread by bloom into a black flash. Replace them before bloom.
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0,0.0,0.0,1.0);
        gl_FragColor = vec4(clamp(c.rgb, 0.0, 64.0), 1.0); }`,
  }));
  composer.setSize(lastW, lastH);
  bloom = new UnrealBloomPass(new THREE.Vector2(lastW, lastH), 0.75, 0.5, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const FOG = { color: new THREE.Color(0x060b16), density: 0.0058 };

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0x8aa4ff, 0x0b160b, 0.55));
  const TOWERS = [V(-66, 0, -50), V(66, 0, -50), V(-66, 0, 50), V(66, 0, 50)];
  TOWERS.forEach((t) => {
    const s = new THREE.SpotLight(0xf4f6ff, 2.5, 0, 0.62, 0.65, 0);
    s.position.set(t.x, 48, t.z);
    s.target.position.set(-t.x * 0.15, 0, -t.z * 0.15);
    scene.add(s, s.target);
  });
  const fill = new THREE.DirectionalLight(0xbfd0ff, 0.35);
  fill.position.set(0, 50, 30);
  scene.add(fill);

  /* ---------- sky ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vP; void main(){ float h = clamp(vP.y,0.,1.);
        vec3 c = mix(vec3(0.045,0.075,0.14), vec3(0.008,0.014,0.03), pow(h,0.55));
        gl_FragColor = vec4(c,1.); }`,
    })
  );
  scene.add(sky);
  {
    const n = 1600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.85 + 0.12);
      pos.set([Math.cos(th) * Math.sin(ph) * 500, Math.cos(ph) * 500, Math.sin(th) * Math.sin(ph) * 500], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaac0ee, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
  }

  /* ---------- pitch ---------- */
  function pitchTexture() {
    const M = 5, L = 105 + 2 * M, W = 68 + 2 * M, s = MOBILE ? 12 : 18;
    const c = document.createElement('canvas'); c.width = L * s; c.height = W * s;
    const g = c.getContext('2d');
    const N = 22;
    for (let i = 0; i < N; i++) { g.fillStyle = i % 2 ? '#1c5626' : '#22672e'; g.fillRect((i * c.width) / N, 0, c.width / N + 1, c.height); }
    for (let i = 0; i < 70000; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * 0.07})` : `rgba(120,200,90,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2 + Math.random() * 3);
    }
    const X = (x) => (x + L / 2) * s, Y = (z) => (z + W / 2) * s;
    g.strokeStyle = 'rgba(225,232,225,0.62)'; g.fillStyle = 'rgba(225,232,225,0.62)'; g.lineWidth = 0.13 * s;
    const rect = (x0, z0, x1, z1) => g.strokeRect(X(x0), Y(z0), X(x1) - X(x0), Y(z1) - Y(z0));
    const arc = (x, z, r, a0, a1) => { g.beginPath(); g.arc(X(x), Y(z), r * s, a0, a1); g.stroke(); };
    const dot = (x, z) => { g.beginPath(); g.arc(X(x), Y(z), 0.25 * s, 0, Math.PI * 2); g.fill(); };
    rect(-52.5, -34, 52.5, 34);
    g.beginPath(); g.moveTo(X(0), Y(-34)); g.lineTo(X(0), Y(34)); g.stroke();
    arc(0, 0, 9.15, 0, Math.PI * 2); dot(0, 0);
    for (const sd of [-1, 1]) {
      const gx = sd * 52.5;
      rect(Math.min(gx, gx - sd * 16.5), -20.16, Math.max(gx, gx - sd * 16.5), 20.16);
      rect(Math.min(gx, gx - sd * 5.5), -9.16, Math.max(gx, gx - sd * 5.5), 9.16);
      const px = gx - sd * 11; dot(px, 0);
      const a = Math.acos(5.5 / 9.15);
      if (sd === 1) arc(px, 0, 9.15, Math.PI - a, Math.PI + a); else arc(px, 0, 9.15, -a, a);
    }
    arc(-52.5, -34, 1, 0, Math.PI / 2); arc(52.5, -34, 1, Math.PI / 2, Math.PI);
    arc(-52.5, 34, 1, -Math.PI / 2, 0); arc(52.5, 34, 1, Math.PI, Math.PI * 1.5);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    return t;
  }
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(115, 78), new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.92, metalness: 0 }));
  pitch.rotation.x = -Math.PI / 2;
  scene.add(pitch);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(320, 280), new THREE.MeshStandardMaterial({ color: 0x0b1410, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.04;
  scene.add(apron);
  // advertising boards (LED ribbon) around the pitch
  {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 64;
    const g = c.getContext('2d');
    const words = ['AI ENGINEER', 'LLMs', 'AGENTS', 'RAG', 'MACHINE LEARNING', 'GCP', 'TEXT-TO-SQL', 'COMPUTER VISION', 'MLOps', 'OPEN TO CDI'];
    g.fillStyle = '#05090f'; g.fillRect(0, 0, 2048, 64);
    g.font = '700 38px Arial, sans-serif'; g.textBaseline = 'middle';
    let x = 20; let i = 0;
    while (x < 2048) { const w = words[i++ % words.length]; g.fillStyle = i % 2 ? '#c8ff3e' : '#5ee0ff'; g.fillText(w, x, 34); x += g.measureText(w).width + 30; g.fillStyle = '#ffffff'; g.fillText('•', x - 22, 34); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.6, 1.6, 1.6) });
    const mk = (len, x, z, ry) => {
      const t2 = tex.clone(); t2.needsUpdate = true; t2.repeat.set(len / 60, 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.9), mat.clone()); m.material.map = t2;
      m.position.set(x, 0.45, z); m.rotation.y = ry; scene.add(m); return t2;
    };
    window.__boards = [mk(110, 0, -38, 0), mk(110, 0, 38, Math.PI), mk(70, -57, 0, Math.PI / 2), mk(70, 57, 0, -Math.PI / 2)];
  }

  loaderPct.textContent = ' 35%';

  /* ---------- stands + crowd ---------- */
  const D = 26, H = 19, FRONT = 1.6;
  const standMat = new THREE.MeshStandardMaterial({ color: 0x171e2b, roughness: 0.95 });
  const STANDS = [
    { len: 122, mapf: (u, v, a) => V(a, v, -(42 + u)), ry: Math.PI / 2, pos: V(0, 0, -42) },
    { len: 122, mapf: (u, v, a) => V(a, v, 42 + u), ry: -Math.PI / 2, pos: V(0, 0, 42) },
    { len: 84, mapf: (u, v, a) => V(-(60 + u), v, a), ry: Math.PI, pos: V(-60, 0, 0) },
    { len: 84, mapf: (u, v, a) => V(60 + u, v, a), ry: 0, pos: V(60, 0, 0) },
  ];
  const crowdPos = [];
  const lightStrip = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 4.6) });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0d121b, roughness: 0.8, metalness: 0.3 });
  STANDS.forEach((st) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(0, FRONT); shape.lineTo(D, FRONT + H); shape.lineTo(D + 2, FRONT + H); shape.lineTo(D + 2, 0); shape.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: st.len, bevelEnabled: false });
    geo.translate(0, 0, -st.len / 2); geo.rotateY(st.ry);
    const m = new THREE.Mesh(geo, standMat); m.position.copy(st.pos); scene.add(m);
    // roof + light strip
    const roofH = FRONT + H + 9;
    const roofC = st.mapf(D * 0.62, roofH, 0), stripC = st.mapf(D * 0.3, roofH - 0.4, 0);
    const along = st.ry === 0 || st.ry === Math.PI ? 'z' : 'x';
    const roof = new THREE.Mesh(new THREE.BoxGeometry(along === 'x' ? st.len : 18, 0.6, along === 'x' ? 18 : st.len), roofMat);
    roof.position.copy(roofC); scene.add(roof);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(along === 'x' ? st.len : 0.35, 0.25, along === 'x' ? 0.35 : st.len), lightStrip);
    strip.position.copy(stripC); scene.add(strip);
    for (let a = -st.len / 2 + 6; a < st.len / 2; a += 20) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, roofH), roofMat);
      col.position.copy(st.mapf(D + 1.5, roofH / 2, a)); scene.add(col);
    }
    const rows = MOBILE ? 13 : 22, sp = MOBILE ? 1.25 : 0.95;
    for (let r = 0; r < rows; r++) {
      const u = ((r + 0.5) / rows) * D, v = FRONT + H * (u / D) + 0.5;
      for (let a = -st.len / 2 + 0.8; a < st.len / 2 - 0.8; a += sp) {
        if (Math.random() < 0.1) continue;
        crowdPos.push(st.mapf(u + (Math.random() - 0.5) * 0.2, v, a + (Math.random() - 0.5) * 0.25));
      }
    }
  });
  // corner fillers
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(26, 20, 26), standMat);
    b.position.set(sx * 74, 10, sz * 56); scene.add(b);
  });

  const crowdGeo = new THREE.BoxGeometry(0.55, 0.95, 0.42);
  const crowdMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHype: { value: 0.15 }, uFogColor: { value: FOG.color }, uFogDensity: { value: FOG.density } },
    vertexShader: `
      attribute vec3 aColor; attribute float aPhase;
      uniform float uTime, uHype;
      varying vec3 vColor; varying float vShade; varying float vDepth;
      void main(){
        vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0);
        float sp = 3.5 + fract(aPhase*7.31)*3.0;
        float j = max(0.0, sin(uTime*sp + aPhase*6.2831));
        wp.y += j*j*(0.05 + 0.6*uHype) * step(0.35 - uHype*0.3, fract(aPhase*3.7));
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        vColor = aColor; vShade = normal.y*0.35 + 0.65 + normal.z*0.1; vDepth = -mv.z;
      }`,
    fragmentShader: `
      uniform vec3 uFogColor; uniform float uFogDensity;
      varying vec3 vColor; varying float vShade; varying float vDepth;
      void main(){
        vec3 c = vColor * vShade;
        float f = 1.0 - exp(-uFogDensity*uFogDensity*vDepth*vDepth);
        gl_FragColor = vec4(mix(c, uFogColor, f), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdPos.length);
  {
    const col = new Float32Array(crowdPos.length * 3), ph = new Float32Array(crowdPos.length);
    const pal = [new THREE.Color('#b8ef3a'), new THREE.Color('#c8ff3e'), new THREE.Color('#e9eef2'), new THREE.Color('#15233b'), new THREE.Color('#5ee0ff')];
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    crowdPos.forEach((p, i) => {
      const s = 0.85 + Math.random() * 0.3;
      m4.makeScale(1, s, 1); m4.setPosition(p.x, p.y + (s - 1) * 0.45, p.z);
      crowd.setMatrixAt(i, m4);
      const r = Math.random();
      if (r < 0.42) c.copy(pal[Math.floor(Math.random() * pal.length)]);
      else c.setHSL(Math.random(), 0.25 + Math.random() * 0.3, 0.12 + Math.random() * 0.25);
      c.multiplyScalar(r < 0.42 ? 0.32 : 0.5);
      col.set([c.r, c.g, c.b], i * 3); ph[i] = Math.random();
    });
    crowdGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
    crowdGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
  }
  crowd.frustumCulled = false;
  scene.add(crowd);

  // photographer flashes
  const flashMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uHype: { value: 0.15 }, uPR: { value: renderer.getPixelRatio() } },
    vertexShader: `
      attribute float aSeed; uniform float uTime, uHype, uPR; varying float vOn;
      void main(){
        float t = uTime*(0.6 + uHype*2.0) + aSeed*37.0;
        float f = fract(t);
        float pick = step(0.9 - uHype*0.25, fract(sin(floor(t)*12.9898 + aSeed*78.233)*43758.5453));
        vOn = pick * smoothstep(0.0, 0.02, f) * (1.0 - smoothstep(0.03, 0.11, f));
        vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, 0.9, 0.0), 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(vOn * 260.0 * uPR / max(-mv.z, 0.5), 0.0, 64.0);
      }`,
    fragmentShader: `varying float vOn; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(vec3(4.0), a*vOn); }`,
  });
  {
    const n = Math.min(900, crowdPos.length), pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = crowdPos[Math.floor(Math.random() * crowdPos.length)]; pos.set([p.x, p.y, p.z], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const pts = new THREE.Points(g, flashMat); pts.frustumCulled = false; scene.add(pts);
  }

  loaderPct.textContent = ' 60%';

  /* ---------- floodlight towers ---------- */
  const lampTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#111'; g.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
      const gr = g.createRadialGradient(18 + x * 31, 18 + y * 31, 0, 18 + x * 31, 18 + y * 31, 14);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#e8eeff'); gr.addColorStop(1, '#222');
      g.fillStyle = gr; g.beginPath(); g.arc(18 + x * 31, 18 + y * 31, 13, 0, 7); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const coneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 0.085 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uOpacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = pow(vUv.y, 2.2) * edge * uOpacity; gl_FragColor = vec4(vec3(0.85,0.9,1.0), a); }`,
  });
  TOWERS.forEach((t) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.0, 48, 10), roofMat);
    mast.position.set(t.x, 24, t.z); scene.add(mast);
    const head = new THREE.Group(); head.position.set(t.x, 49, t.z); head.lookAt(0, 0, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 0.8), roofMat); head.add(back);
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 5), new THREE.MeshBasicMaterial({ map: lampTex, color: new THREE.Color(6, 6, 5.6) }));
    lamp.position.z = 0.42; head.add(lamp);
    scene.add(head);
    // volumetric cone
    const target = V(-t.x * 0.15, 0, -t.z * 0.15);
    const from = V(t.x, 49, t.z);
    const dir = from.clone().sub(target); const len = dir.length(); dir.normalize();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(34, len, 40, 1, true), coneMat);
    cone.position.copy(target).addScaledVector(dir, len / 2);
    cone.quaternion.setFromUnitVectors(UP, dir);
    scene.add(cone);
  });

  /* ---------- goals ---------- */
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.08, roughness: 0.5 });
  const netMat = new THREE.MeshBasicMaterial({ color: 0xdfe8f2, wireframe: true, transparent: true, opacity: 0.45 });
  let backNet = null, backNetBase = null;
  [-1, 1].forEach((sd) => {
    const g = new THREE.Group(); g.position.x = sd * 52.5;
    const postG = new THREE.CylinderGeometry(0.07, 0.07, 2.44, 10);
    [-3.66, 3.66].forEach((z) => { const p = new THREE.Mesh(postG, postMat); p.position.set(0, 1.22, z); g.add(p); });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 7.46, 10), postMat); bar.rotation.x = Math.PI / 2; bar.position.y = 2.44; g.add(bar);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(7.32, 2.44, 26, 9), netMat);
    back.rotation.y = Math.PI / 2; back.position.set(sd * 2.0, 1.22, 0); g.add(back);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 7.32, 7, 26), netMat);
    top.rotation.x = -Math.PI / 2; top.position.set(sd * 1.0, 2.44, 0); g.add(top);
    [-3.66, 3.66].forEach((z) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.44, 7, 9), netMat); s.position.set(sd * 1.0, 1.22, z); g.add(s); });
    scene.add(g);
    if (sd === 1) { backNet = back; backNetBase = back.geometry.attributes.position.array.slice(); }
  });
  let netAmp = 0, netT = 0;
  function updateNet(dt) {
    if (netAmp < 0.002) return;
    netT += dt; netAmp *= Math.exp(-dt * 1.6);
    const pa = backNet.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = backNetBase[i * 3], y = backNetBase[i * 3 + 1];
      const dx = x - 0.8, dy = y + 0.4, r = Math.sqrt(dx * dx + dy * dy);
      pa.array[i * 3 + 2] = -netAmp * 0.9 * Math.exp(-r * r * 0.25) * Math.cos(netT * 14 - r * 3);
    }
    pa.needsUpdate = true;
  }

  /* ---------- shared textures ---------- */
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const shadowGeo = new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2);

  /* ---------- ball ---------- */
  const ballTex = (() => {
    const W = 1024, Hh = 512; const c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d');
    g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, W, Hh);
    const phi = (1 + Math.sqrt(5)) / 2;
    const verts = [[0, 1, phi], [0, 1, -phi], [0, -1, phi], [0, -1, -phi], [1, phi, 0], [1, -phi, 0], [-1, phi, 0], [-1, -phi, 0], [phi, 0, 1], [phi, 0, -1], [-phi, 0, 1], [-phi, 0, -1]];
    g.fillStyle = '#10141a';
    verts.forEach(([x, y, z]) => {
      const l = Math.hypot(x, y, z); const lat = Math.asin(y / l), lon = Math.atan2(z / l, x / l);
      const r = 0.36;
      for (const off of [-2 * Math.PI, 0, 2 * Math.PI]) {
        g.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const la = lat + r * Math.sin(a), lo = lon + off + (r * Math.cos(a)) / Math.max(0.25, Math.cos(la));
          const px = ((lo + Math.PI) / (2 * Math.PI)) * W, py = ((Math.PI / 2 - la) / Math.PI) * Hh;
          k ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.closePath(); g.fill();
      }
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const BALL_R = 0.14;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshStandardMaterial({ map: ballTex, color: 0xd8dde2, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.05 }));
  ball.position.set(0, BALL_R, 0);
  scene.add(ball);
  const ballShadow = new THREE.Mesh(shadowGeo, shadowMat); ballShadow.scale.setScalar(0.4); scene.add(ballShadow);
  const ballTrail = (() => {
    const n = 40; const g = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color(1.5, 2.6, 0.6), transparent: true, opacity: 0.0 }));
    l.frustumCulled = false; scene.add(l); return { line: l, pos, n };
  })();

  /* ---------- players ---------- */
  const G = {
    torso: new THREE.CapsuleGeometry(0.24, 0.42, 4, 12),
    shorts: new THREE.CylinderGeometry(0.25, 0.28, 0.26, 12),
    leg: new THREE.CapsuleGeometry(0.085, 0.62, 4, 8),
    sock: new THREE.CapsuleGeometry(0.092, 0.26, 4, 8),
    arm: new THREE.CapsuleGeometry(0.07, 0.46, 4, 8),
    head: new THREE.SphereGeometry(0.15, 16, 12),
    hair: new THREE.SphereGeometry(0.158, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.1),
    ring: new THREE.RingGeometry(0.62, 0.78, 48).rotateX(-Math.PI / 2),
    disc: new THREE.CircleGeometry(0.62, 48).rotateX(-Math.PI / 2),
  };
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x0c0a09, roughness: 0.9 });
  const kitCache = {};
  const kit = (hex) => (kitCache[hex] ||= new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8 }));
  const CLUB = {
    prepa: { text: 'JEAN MOULIN' },
    telecom: { logo: 'images/logos/telecom.svg', text: 'TÉLÉCOM SE' },
    total: { logo: 'images/logos/total.svg', text: 'TOTALENERGIES' },
    akwa: { logo: 'images/logos/akwa.png', text: 'AKWA GROUP' },
    slb: { logo: 'images/logos/slb.svg', text: 'SLB' },
  };
  // Procedural stand-in body; replaced by an animated, rigged mannequin (Xbot) once it has loaded
  const players = [];
  function makePlayer({ shirt = 0xc9d0d8, shorts = 0x0f1a2e, ring = '#c8ff3e', club = null } = {}) {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    const add = (geo, mat, x, y, z, rz = 0, sx = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.scale.set(sx, 1, sz); body.add(m); return m; };
    add(G.torso, kit(shirt), 0, 1.28, 0, 0, 1.15, 0.8);
    add(G.shorts, kit(shorts), 0, 0.92, 0);
    add(G.leg, skinMat, -0.12, 0.5, 0); add(G.leg, skinMat, 0.12, 0.5, 0);
    add(G.sock, kit(shorts), -0.12, 0.2, 0); add(G.sock, kit(shorts), 0.12, 0.2, 0);
    add(G.arm, kit(shirt), -0.37, 1.26, 0, 0.14); add(G.arm, kit(shirt), 0.37, 1.26, 0, -0.14);
    add(G.head, skinMat, 0, 1.76, 0); add(G.hair, hairMat, 0, 1.79, -0.01);
    const rc = new THREE.Color(ring).multiplyScalar(2.4);
    const ringM = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: rc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    ringM.position.y = 0.03; g.add(ringM);
    const disc = new THREE.Mesh(G.disc, new THREE.MeshBasicMaterial({ color: new THREE.Color(ring).multiplyScalar(0.5), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    disc.position.y = 0.025; g.add(disc);
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.position.y = 0.02; g.add(sh);
    g.userData.ring = ringM;
    players.push({ g, body, club });
    return g;
  }

  // Club badge printed on the chest: official logo file, or the club name in text
  const badgeCache = {};
  function badgeMat(club) {
    const key = (club.logo || '') + '|' + club.text;
    if (badgeCache[key]) return badgeCache[key];
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const drawText = () => {
      g.clearRect(0, 0, 512, 256); g.fillStyle = '#13233b'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${club.text.length > 10 ? 56 : 72}px Arial Black, Arial, sans-serif`; g.fillText(club.text, 256, 128, 500); t.needsUpdate = true;
    };
    if (club.logo) {
      const img = new Image();
      img.onload = () => { const w = img.naturalWidth || 400, h = img.naturalHeight || 280, sc = Math.min(500 / w, 250 / h); g.clearRect(0, 0, 512, 256); g.drawImage(img, 256 - (w * sc) / 2, 128 - (h * sc) / 2, w * sc, h * sc); t.needsUpdate = true; };
      img.onerror = drawText; img.src = club.logo;
    } else drawText();
    return (badgeCache[key] = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.9, transparent: true, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false }));
  }
  const badgeGeo = new THREE.PlaneGeometry(0.26, 0.13);
  const mixers = [];
  // Anime-style head (replaces the mannequin's egg head): lathe skull with chin, painted face, spiky hair
  const animeHead = (() => {
    // face texture wrapped around the lathe (u = around, front at canvas centre; v = bottom→top of profile)
    const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const skin = '#c98d63';
    g.fillStyle = skin; g.fillRect(0, 0, W, H);
    const cx = W / 2, ex = W * 0.062, ey = H * 0.52;
    // soft cheek blush
    for (const sx of [-1, 1]) {
      const gr = g.createRadialGradient(cx + sx * W * 0.075, H * 0.62, 0, cx + sx * W * 0.075, H * 0.62, 70);
      gr.addColorStop(0, 'rgba(220,110,90,0.35)'); gr.addColorStop(1, 'rgba(220,110,90,0)');
      g.fillStyle = gr; g.fillRect(cx + sx * W * 0.075 - 80, H * 0.62 - 80, 160, 160);
    }
    for (const sx of [-1, 1]) {
      const x = cx + sx * ex;
      // eye white
      g.fillStyle = '#fbf7f2'; g.beginPath(); g.ellipse(x, ey, 50, 62, 0, 0, Math.PI * 2); g.fill();
      // iris with gradient
      const ir = g.createLinearGradient(0, ey - 52, 0, ey + 52);
      ir.addColorStop(0, '#2a160b'); ir.addColorStop(0.55, '#6b3b1c'); ir.addColorStop(1, '#c07a3a');
      g.fillStyle = ir; g.beginPath(); g.ellipse(x + sx * -4, ey + 4, 36, 50, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#120a06'; g.beginPath(); g.ellipse(x + sx * -4, ey + 6, 16, 24, 0, 0, Math.PI * 2); g.fill();
      // highlights
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x + sx * -4 + 14, ey - 18, 12, 15, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x + sx * -4 - 12, ey + 24, 6, 0, Math.PI * 2); g.fill();
      // upper lash line (thick, winged outward)
      g.strokeStyle = '#140c08'; g.lineCap = 'round'; g.lineWidth = 13;
      g.beginPath(); g.ellipse(x, ey + 4, 56, 66, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
      g.beginPath(); g.moveTo(x + sx * 54, ey - 22); g.lineTo(x + sx * 72, ey - 34); g.stroke();
      // lower lid hint
      g.lineWidth = 4; g.strokeStyle = 'rgba(60,30,20,0.6)';
      g.beginPath(); g.ellipse(x, ey, 46, 58, 0, Math.PI * 0.25, Math.PI * 0.75); g.stroke();
      // brow
      g.strokeStyle = '#1b110b'; g.lineWidth = 12;
      g.beginPath(); g.moveTo(x - sx * 50, ey - 98); g.quadraticCurveTo(x, ey - 120, x + sx * 58, ey - 96); g.stroke();
    }
    // nose (small anime shadow) and mouth
    g.strokeStyle = 'rgba(120,64,38,0.8)'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx + 4, H * 0.645); g.lineTo(cx - 8, H * 0.665); g.stroke();
    g.strokeStyle = '#5a2418'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(cx - 38, H * 0.735); g.quadraticCurveTo(cx, H * 0.765, cx + 38, H * 0.735); g.stroke();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.offset.x = 0.5; tex.anisotropy = 8;
    const headMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    const skinMatH = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.6 });
    const hairMat2 = new THREE.MeshStandardMaterial({ color: '#1a120d', roughness: 0.85, metalness: 0 });
    // skull profile (r, y) from chin to crown
    const prof = [[0.001, -0.135], [0.028, -0.13], [0.058, -0.112], [0.082, -0.08], [0.098, -0.04], [0.108, 0.0], [0.114, 0.04], [0.112, 0.08], [0.098, 0.115], [0.068, 0.14], [0.03, 0.152], [0.001, 0.155]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const skullGeo = new THREE.LatheGeometry(prof, 48); skullGeo.scale(1, 1, 0.94);
    const earGeo = new THREE.SphereGeometry(0.026, 12, 10); earGeo.scale(0.55, 1, 0.8);
    // hair: cap + spikes
    const capGeo = new THREE.SphereGeometry(0.122, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.44); capGeo.scale(1.02, 1, 1.02);
    const backGeo2 = new THREE.SphereGeometry(0.121, 24, 16, Math.PI, Math.PI, 0, Math.PI * 0.66); backGeo2.scale(1.02, 1, 1.04);
    const neckGeo = new THREE.CylinderGeometry(0.044, 0.055, 0.18, 16);
    const spikeGeo = new THREE.ConeGeometry(0.035, 0.12, 6);
    const spikes = [];
    for (let i = 0; i < 16; i++) { // crown and back
      const a = (i / 16) * Math.PI * 2, tilt = 0.75 + (i % 2) * 0.25;
      if (Math.cos(a) > 0.55) continue; // keep the forehead clear for the fringe
      spikes.push({ pos: [Math.sin(a) * 0.08, 0.125, Math.cos(a) * 0.08], rot: [Math.cos(a) * tilt, 0, -Math.sin(a) * tilt], s: 0.8 });
    }
    for (let i = -2; i <= 2; i++) // short fringe lying on the forehead
      spikes.push({ pos: [i * 0.03, 0.1, 0.098], rot: [1.8, 0, i * 0.22], s: 0.62 });
    return () => {
      const h = new THREE.Group();
      h.add(new THREE.Mesh(skullGeo, headMat));
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(earGeo, skinMatH); e.position.set(sx * 0.106, 0.005, -0.005); h.add(e); }
      const cap = new THREE.Mesh(capGeo, hairMat2); cap.position.set(0, 0.046, -0.006); h.add(cap);
      const bk = new THREE.Mesh(backGeo2, hairMat2); bk.position.set(0, 0.03, -0.004); h.add(bk);
      const nk = new THREE.Mesh(neckGeo, skinMatH); nk.position.set(0, -0.165, -0.018); h.add(nk);
      for (const sp of spikes) { const m = new THREE.Mesh(spikeGeo, hairMat2); m.position.set(...sp.pos); m.rotation.set(...sp.rot); m.scale.setScalar(sp.s); h.add(m); }
      return h;
    };
  })();
  const backGeo = new THREE.PlaneGeometry(0.3, 0.3);
  const backMat = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#13233b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 40px Arial, sans-serif'; g.fillText('ORKHIS', 128, 46);
    g.font = '900 150px Arial Black, Arial, sans-serif'; g.fillText('10', 128, 158);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
  })();
  new GLTFLoader().load('https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Xbot.glb', (gltf) => {
    const idle = gltf.animations.find((a) => a.name === 'idle') || gltf.animations[0];
    // Paint a football kit onto the mannequin from its bind-pose position (T-pose, metres, Y up)
    const lin = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
    const kitGLSL = `
      vec3 kitColor(vec3 p){
        vec3 SKIN=${lin('#8a5a3c')}, HAIR=${lin('#16110e')}, SHIRT=${lin('#e4e8ec')}, NAVY=${lin('#13233b')};
        vec3 SOCK=${lin('#e4e8ec')}, LIME=${lin('#a8e03a')}, BOOT=${lin('#111418')};
        float ax = abs(p.x);
        if (p.y < 0.025) return LIME;
        if (p.y < 0.11) return BOOT;
        if (ax > 0.2 && p.y > 1.2) {            // arms (T-pose)
          if (ax > 0.42) return SKIN;
          if (ax > 0.395) return NAVY;          // sleeve cuff
          return SHIRT;
        }
        if (p.y > 1.70 && (p.z < 0.06 || p.y > 1.725)) return HAIR;
        if (p.y > 1.66 && p.z < 0.0) return HAIR;
        if (p.y > 1.49 && ax > 0.1 && p.y < 1.58) return SHIRT;   // shoulders
        if (p.y > 1.49) return SKIN;
        if (p.y > 1.45 && ax < 0.14) return NAVY;  // collar
        if (p.y > 1.0) return SHIRT;
        if (p.y > 0.70) return NAVY;            // shorts
        if (p.y > 0.50) return SKIN;            // knees
        if (p.y > 0.41 && p.y < 0.45) return LIME;
        return SOCK;
      }`;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const m = o.material;
      m.color.set('#ffffff'); m.metalness = 0; m.roughness = 0.82;
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;\n' + kitGLSL)
          .replace('#include <color_fragment>', '#include <color_fragment>\nif (vBind.y > 1.5 && abs(vBind.x) < 0.11) discard;\ndiffuseColor.rgb = kitColor(vBind);');
      };
      m.needsUpdate = true;
    });
    for (const P of players) {
      const model = SkeletonUtils.clone(gltf.scene);
      if (P.club) {
        model.updateMatrixWorld(true);
        const spine = model.getObjectByName('mixamorigSpine2');
        if (spine) {
          const badge = new THREE.Mesh(badgeGeo, badgeMat(P.club));
          const sp = new THREE.Vector3().setFromMatrixPosition(spine.matrixWorld);
          badge.position.set(0, sp.y + 0.03, sp.z + 0.165);
          badge.updateMatrixWorld(true);
          spine.attach(badge);
        }
      }
      { // anime head on the head bone
        model.updateMatrixWorld(true);
        const hb = model.getObjectByName('mixamorigHead');
        if (hb) {
          const head = animeHead();
          const hp = new THREE.Vector3().setFromMatrixPosition(hb.matrixWorld);
          head.position.set(0, hp.y + 0.105, hp.z + 0.012);
          head.updateMatrixWorld(true);
          hb.attach(head);
        }
      }
      { // name + number on the back
        model.updateMatrixWorld(true);
        const spine = model.getObjectByName('mixamorigSpine2');
        if (spine) {
          const back = new THREE.Mesh(backGeo, backMat);
          const sp = new THREE.Vector3().setFromMatrixPosition(spine.matrixWorld);
          back.position.set(0, sp.y - 0.02, sp.z - 0.13); back.rotation.y = Math.PI;
          back.updateMatrixWorld(true);
          spine.attach(back);
        }
      }
      P.g.remove(P.body);
      P.g.add(model);
      const mixer = new THREE.AnimationMixer(model);
      const act = mixer.clipAction(idle); act.play(); act.time = Math.random() * idle.duration; act.timeScale = 0.85 + Math.random() * 0.3;
      mixers.push({ mixer, root: P.g });
    }
  }, undefined, () => { /* keep procedural players if the model can't load */ });

  /* ---------- labels projected from 3D ---------- */
  const labelLayer = $('#labels');
  const labels = [];
  function addLabel(html, pos, group, cls = '') {
    const el = document.createElement('div');
    el.className = 'tag3d ' + cls; el.innerHTML = html;
    labelLayer.appendChild(el);
    const L = { el, pos: pos.clone(), group, shown: false };
    labels.push(L); return L;
  }

  /* ---------- groups with animated presence ---------- */
  const groups = {}; // name -> { obj, target, cur }
  function regGroup(name, obj, start = 0) { obj.scale.setScalar(Math.max(start, 0.001)); groups[name] = { obj, target: start, cur: start }; scene.add(obj); }

  /* ---------- journey ---------- */
  const STATIONS = [
    { name: 'Prépa MPSI / MP', sub: '2020–23', p: V(-40, 0, 10) },
    { name: 'Télécom Saint-Étienne', sub: '2023–26', p: V(-23, 0, -12) },
    { name: 'TotalEnergies', sub: '2023', p: V(-6, 0, 13) },
    { name: 'Akwa Group', sub: '2025', p: V(13, 0, -10) },
    { name: 'SLB', sub: '2025–26', p: V(31, 0, 6) },
  ];
  const GOAL_PT = V(53.5, 1.0, 0.9);
  const journeyGroup = new THREE.Group();
  STATIONS.forEach((s, i) => {
    const next = i < STATIONS.length - 1 ? STATIONS[i + 1].p : V(52.5, 0, 0);
    s.dir = next.clone().sub(s.p).setY(0).normalize();
    s.side = V().crossVectors(UP, s.dir).normalize();
    const pl = makePlayer({ ring: i === 4 ? '#c8ff3e' : '#5ee0ff', club: [CLUB.prepa, CLUB.telecom, CLUB.total, CLUB.akwa, CLUB.slb][i] });
    pl.position.copy(s.p).addScaledVector(s.dir, -0.55);
    pl.rotation.y = Math.atan2(s.dir.x, s.dir.z);
    journeyGroup.add(pl);
    s.ballAt = s.p.clone().addScaledVector(s.dir, 0.25).setY(BALL_R);
    addLabel(`<span class="t-no">0${i + 1}</span><span class="t-name">${s.name}<small>${s.sub}</small></span>`, s.p.clone().setY(2.55), 'journey');
  });
  regGroup('journey', journeyGroup, 1);
  // chalk route on the pitch
  {
    const pts = [...STATIONS.map((s) => s.ballAt.clone().setY(0.04)), GOAL_PT.clone().setY(0.04)];
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.8, gapSize: 0.7, transparent: true, opacity: 0.35 }));
    l.computeLineDistances(); journeyGroup.add(l);
  }

  function restPose(i) {
    if (i >= STATIONS.length) return { p: V(43.5, 2.3, -7.5), t: V(52.5, 1.2, 0.4), ball: GOAL_PT.clone() };
    const s = STATIONS[i];
    return {
      p: s.p.clone().addScaledVector(s.dir, 6.2).addScaledVector(s.side, 4.2).setY(2.1),
      t: s.p.clone().addScaledVector(s.dir, 0.3).setY(1.05),
      ball: s.ballAt.clone(),
    };
  }
  function arcPoint(a, b, t, h) { return a.clone().lerp(b, t).setY(lerp(a.y, b.y, t) + Math.sin(Math.PI * t) * h); }
  // Each step: the ball travels IN during the first half (from the previous stop), then rests at this stop.
  // So the card of step i is on screen exactly while the ball is with player i.
  const TRAVEL = 0.45;
  function journeyPose(i, q) {
    if (i === 0) return restPose(0);
    if (q >= TRAVEL) {
      const r = restPose(Math.min(i, 5));
      if (i >= 5) r.p.lerp(V(46.5, 1.9, -4.5), ease((q - TRAVEL) / (1 - TRAVEL)));
      return r;
    }
    const t = ease(q / TRAVEL), from = i - 1;
    const a = STATIONS[from].ballAt, b = i < 5 ? STATIONS[i].ballAt : GOAL_PT;
    const d = a.distanceTo(b);
    const bp = arcPoint(a, b, t, d * (i < 5 ? 0.13 : 0.06));
    const dir = b.clone().sub(a).setY(0).normalize();
    const chase = { p: bp.clone().addScaledVector(dir, -7.5).add(V(0, 2.4, 0)), t: bp.clone().addScaledVector(dir, 7).add(V(0, 0.4, 0)) };
    const r0 = restPose(from), r1 = restPose(i);
    const w = Math.pow(Math.sin(Math.PI * t), 0.6);
    return {
      p: r0.p.clone().lerp(r1.p, t).lerp(chase.p, w),
      t: r0.t.clone().lerp(r1.t, t).lerp(chase.t, w),
      ball: bp, flying: true, shotT: i === 5 ? t : -1,
    };
  }

  /* ---------- project graphs (set pieces) ---------- */
  const TYPE_RING = { io: '#ffffff', ai: '#c8ff3e', data: '#5ee0ff', guard: '#ffc53d', human: '#ff8fa3' };
  const PROJECTS = [
    { nodes: [
        ['Question', 'io', -14, 1], ['Router agent', 'ai', -9, -4], ['Schema scout', 'ai', -4, 2], ['Gemini · SQL', 'ai', 1, -4],
        ['Guardrails', 'guard', 6, 2], ['BigQuery', 'data', 10, -4], ['Answer · charts', 'io', 14, 1],
        ['Knowledge graph', 'data', -4, 8], ['A2A · AI platform', 'ai', -9, 6] ],
      path: [0, 1, 2, 3, 4, 5, 6], extra: [[7, 2], [8, 1]] },
    { nodes: [
        ['Shared mailbox', 'io', -14, 1], ['Mistral OCR', 'ai', -9, -4], ['Gemini extract', 'ai', -4, 2], ['OpenCV ticks', 'ai', 1, -4],
        ['Human check', 'human', 6, 2], ['PostgreSQL', 'data', 10, -4], ['Power BI', 'io', 14, 1], ['Failed → retry', 'guard', 1, 7] ],
      path: [0, 1, 2, 3, 4, 5, 6], extra: [[3, 7], [7, 0]] },
    { nodes: [
        ['BigQuery history', 'data', -14, 1], ['Features', 'data', -9, -4], ['10 models', 'ai', -4, 2], ['Backtest', 'guard', 1, -4],
        ['sMAPE ranking', 'guard', 6, 2], ['Forecast ± σ', 'ai', 10, -4], ['Streamlit app', 'io', 14, 1] ],
      path: [0, 1, 2, 3, 4, 5, 6], extra: [] },
    { nodes: [
        ['Documents', 'io', -14, 1], ['Semantic chunks', 'data', -9, -4], ['Embeddings', 'ai', -4, 2], ['FAISS index', 'data', 1, -4],
        ['Retriever', 'ai', 6, 2], ['LLM answer', 'ai', 10, -4], ['A2A agents', 'io', 14, 1], ['User question', 'io', 1, 7] ],
      path: [0, 1, 2, 3, 4, 5, 6], extra: [[7, 4]] },
    { nodes: [
        ['Auth & app logs', 'io', -14, 1], ['Features', 'data', -9, -4], ['ML models', 'ai', -3, -6], ['Suspicious events', 'guard', 3, 0],
        ['LLM analysis', 'ai', 8, -5], ['Candidate rules', 'io', 13, 2], ['Heuristic rules', 'guard', -3, 5] ],
      path: [0, 1, 2, 3, 4, 5, 6, 3], extra: [[1, 6]] },
  ];
  const projGroups = PROJECTS.map((P, k) => {
    const grp = new THREE.Group();
    P.world = P.nodes.map(([, , x, z]) => V(x, 0, z));
    P.ballPts = P.world.map((w) => w.clone().setY(BALL_R));
    P.labels = [];
    P.nodes.forEach(([name, type, x, z], i) => {
      const pl = makePlayer({ ring: TYPE_RING[type], shorts: 0x13233b, club: [CLUB.slb, CLUB.slb, CLUB.slb, CLUB.akwa, CLUB.telecom][k] });
      pl.position.set(x, 0, z);
      const nxt = P.path.indexOf(i) >= 0 && P.path.indexOf(i) < P.path.length - 1 ? P.world[P.path[P.path.indexOf(i) + 1]] : V(x + 1, 0, z);
      pl.rotation.y = Math.atan2(nxt.x - x, nxt.z - z);
      grp.add(pl);
      P.labels.push(addLabel(`<span class="t-no">${i + 1}</span><span class="t-name">${name}</span>`, V(x, 2.5, z), 'proj' + k, 'node'));
    });
    // passing arcs (drawn progressively)
    P.tubes = [];
    for (let e = 0; e < P.path.length - 1; e++) {
      const a = P.world[P.path[e]], b = P.world[P.path[e + 1]];
      const mid = a.clone().lerp(b, 0.5).setY(a.distanceTo(b) * 0.16 + 0.3);
      const curve = new THREE.QuadraticBezierCurve3(a.clone().setY(0.3), mid, b.clone().setY(0.3));
      const geo = new THREE.TubeGeometry(curve, 48, 0.11, 6, false);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 2.6, 3.2) }));
      geo.setDrawRange(0, 0); grp.add(m);
      P.tubes.push({ geo, count: geo.index.count });
      // chalk ground line
      const lg = new THREE.BufferGeometry().setFromPoints([a.clone().setY(0.05), b.clone().setY(0.05)]);
      const ln = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.5, gapSize: 0.45, transparent: true, opacity: 0.4 }));
      ln.computeLineDistances(); grp.add(ln);
    }
    P.extra.forEach(([i, j]) => {
      const lg = new THREE.BufferGeometry().setFromPoints([P.world[i].clone().setY(0.05), P.world[j].clone().setY(0.05)]);
      const ln = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0xc8ff3e, dashSize: 0.35, gapSize: 0.35, transparent: true, opacity: 0.55 }));
      ln.computeLineDistances(); grp.add(ln);
    });
    regGroup('proj' + k, grp, 0);
    return grp;
  });
  function projBall(k, p) {
    const P = PROJECTS[k]; const nE = P.path.length - 1;
    const pp = clamp((p - 0.12) / 0.74) * nE;
    const e = Math.min(nE - 1, Math.floor(pp)); const f = pp - e;
    P.tubes.forEach((tb, i) => {
      const fr = clamp(pp - i);
      tb.geo.setDrawRange(0, Math.floor((tb.count / 6) * fr) * 6);
    });
    const reached = Math.floor(pp + 0.02);
    P.labels.forEach((L, i) => { const idx = P.path.indexOf(i); L.el.classList.toggle('on', idx >= 0 && idx <= reached); });
    const a = P.ballPts[P.path[e]], b = P.ballPts[P.path[e + 1]];
    const t = ease(clamp((f - 0.15) / 0.85));
    return arcPoint(a, b, t, a.distanceTo(b) * 0.16);
  }
  function tacticalPose(k, p) {
    const C = V(0, 0, 0);
    const aspect = innerWidth / innerHeight;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    if (aspect >= 1) {
      const halfW = 16 / 0.56; // graph half-span occupies 60% of half-screen
      const d = halfW / (tanV * aspect);
      const shiftX = -0.3 * halfW;
      const t = C.clone().add(V(shiftX + (p - 0.5) * 2, 0, 1.2));
      return { p: t.clone().add(V(0, d * 0.86, d * 0.5)), t };
    }
    const d = 17.5 / (tanV * 0.62);
    const t = C.clone().add(V(11.5 + (p - 0.5) * 2, 0, 0.5));
    return { p: t.clone().add(V(d * 0.5, d * 0.86, 0)), t };
  }

  /* ---------- formation 4-3-3 ---------- */
  const FORM = [
    ['1', 'MLOps · Docker · CI/CD', 'gk', -48, 0],
    ['2', 'Python · SQL', 'def', -36, 21], ['5', 'GCP · Vertex AI', 'def', -37, 7], ['4', 'BigQuery', 'def', -37, -7], ['3', 'PostgreSQL · Vector DB', 'def', -36, -21],
    ['8', 'scikit-learn · XGBoost', 'mid', -23, 13], ['6', 'PyTorch · TensorFlow', 'mid', -25, 0], ['10', 'Forecasting · Vision', 'mid', -23, -13],
    ['7', 'RAG · Embeddings', 'att', -9, 17], ['9', 'Agents · LangGraph · A2A', 'att', -7, 0], ['11', 'Text-to-SQL · MCP', 'att', -9, -17],
  ];
  const LINE_RING = { gk: '#ffc53d', def: '#5ee0ff', mid: '#c8ff3e', att: '#ff5a6e' };
  const formGroup = new THREE.Group();
  FORM.forEach(([no, name, line, x, z]) => {
    const pl = makePlayer({ ring: LINE_RING[line] });
    pl.position.set(x, 0, z); pl.rotation.y = Math.PI / 2;
    formGroup.add(pl);
    addLabel(`<span class="t-no">${no}</span><span class="t-name">${name}</span>`, V(x, 2.5, z), 'formation', 'pos-' + line);
  });
  regGroup('formation', formGroup, 0);

  /* ---------- AI particles ---------- */
  const aiMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAmt: { value: 0.3 }, uPR: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute float aSeed; uniform float uTime, uAmt, uPR; varying float vA;
      void main(){ vec3 p = position; p.y = mod(p.y + uTime*(0.25 + aSeed*0.5), 18.0) + 0.3;
        p.x += sin(uTime*0.3 + aSeed*20.0)*1.6; p.z += cos(uTime*0.25 + aSeed*13.0)*1.2;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
        gl_PointSize = clamp(55.0*uPR*(0.4 + aSeed)/max(-mv.z, 0.5), 0.0, 40.0);
        vA = uAmt*(0.35 + 0.65*(0.5 + 0.5*sin(uTime*2.0 + aSeed*40.0))) * smoothstep(18.3, 14.0, p.y); }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(vec3(0.45,1.1,1.4)*1.6, a*vA); }`,
  });
  {
    const n = MOBILE ? 700 : 1600, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * 110, Math.random() * 18, (Math.random() - 0.5) * 72], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const pts = new THREE.Points(g, aiMat); pts.frustumCulled = false; scene.add(pts);
  }

  loaderPct.textContent = ' 90%';

  /* =========================================================
     DIRECTOR: scroll → camera, ball, groups, labels
     ========================================================= */
  const BLEND = { 'kickoff': 0, 'journey-intro': 0.9, 'journey': 0, 'setpieces-intro': 0.85, 'proj': 0.3, 'formation': 0.45, 'profile': 0.4, 'others': 0.4, 'contact': 0.45 };
  function poseFor(shot, p) {
    switch (shot.type) {
      case 'kickoff': {
        const a = -0.55 + clock * 0.02 + p * 0.5;
        return { p: V(Math.sin(a) * 58, 27 - p * 9, Math.cos(a) * 36), t: V(MOBILE ? 0 : 10, 0, 0), ball: V(0, BALL_R, 0) };
      }
      case 'journey-intro': return restPose(0);
      case 'journey': { const js = journeyState(); return journeyPose(js.i, js.q); }
      case 'setpieces-intro': { const tp = tacticalPose(0, 0); tp.ball = PROJECTS[0].ballPts[0].clone(); return tp; }
      case 'proj': { const tp = tacticalPose(shot.proj, p); tp.ball = projBall(shot.proj, p); return tp; }
      case 'formation': return { p: V(-76, 19, 12).lerp(V(-70, 14, -8), ease(p)), t: V(-26, 0, MOBILE ? 0 : 15), ball: V(-6.4, BALL_R, 0.4) };
      case 'profile': return { p: V(-9, 1.4, 25).lerp(V(7, 1.6, 24), ease(p)), t: V(6, 9, -40), ball: V(0, BALL_R, 0) };
      case 'others': return { p: V(20, 9, 34).lerp(V(34, 5.5, 28), ease(p)), t: V(52, 1.5, 0), ball: V(44, BALL_R, -2) };
      case 'contact': return { p: V(59, 1.7, 1.2).lerp(V(58.5, 2.2, -0.6), ease(p)), t: V(24, 3.5, 0), ball: V(53.9, BALL_R, -0.9) };
    }
    return { p: V(0, 40, 80), t: V(), ball: V(0, BALL_R, 0) };
  }

  window.__dbg = { camera, scene, lenis };
  const camPos = camera.position.clone(), camTgt = V(0, 0, 0);
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', (e) => { mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = (e.clientY / innerHeight) * 2 - 1; });

  let clock = 0, hype = 0.15, hypeKick = 0, goalScored = false;
  const prevBall = ball.position.clone();
  const trailPts = Array.from({ length: ballTrail.n }, () => ball.position.clone());
  const goalFlash = $('#goalFlash');
  const tmp = V();

  function update(dt) {
    clock += dt;
    if (!shots.length) return;
    const { k, p } = currentShot();
    const shot = shots[k];
    let pose = poseFor(shot, p);
    const bl = BLEND[shot.type] || 0;
    if (k > 0 && bl > 0 && p < bl) {
      const prev = poseFor(shots[k - 1], 1);
      const w = ease(p / bl);
      pose = { ...pose, p: prev.p.clone().lerp(pose.p, w), t: prev.t.clone().lerp(pose.t, w), ball: (prev.ball || pose.ball).clone().lerp(pose.ball, w) };
    }

    // mouse parallax (camera-relative)
    mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 3); mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 3);
    const fwd = pose.t.clone().sub(pose.p); const dist = fwd.length(); fwd.normalize();
    const right = V().crossVectors(fwd, UP).normalize();
    const par = Math.min(2.2, dist * 0.04);
    pose.p.addScaledVector(right, mouse.sx * par).addScaledVector(UP, -mouse.sy * par * 0.5);

    const damp = 1 - Math.exp(-dt * (shot.type === 'journey' ? 5.5 : 3.2));
    camPos.lerp(pose.p, damp); camTgt.lerp(pose.t, damp);
    camera.position.copy(camPos); camera.lookAt(camTgt);
    if (window.__dbg.camOverride) { camera.position.copy(window.__dbg.camOverride.p); camera.lookAt(window.__dbg.camOverride.t); }

    // ball
    const bdamp = shot.type === 'journey' || shot.type === 'proj' ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 4);
    prevBall.copy(ball.position);
    ball.position.lerp(pose.ball, bdamp);
    const mv = tmp.copy(ball.position).sub(prevBall); mv.y = 0;
    const ml = mv.length();
    if (ml > 1e-5) { const axis = V().crossVectors(UP, mv).normalize(); ball.rotateOnWorldAxis(axis, ml / BALL_R); }
    ballShadow.position.set(ball.position.x, 0.02, ball.position.z);
    ballShadow.scale.setScalar(0.4 + ball.position.y * 0.08);
    // trail
    trailPts.pop(); trailPts.unshift(ball.position.clone());
    trailPts.forEach((v, i) => ballTrail.pos.set([v.x, v.y, v.z], i * 3));
    ballTrail.line.geometry.attributes.position.needsUpdate = true;
    const speed = ml / Math.max(dt, 1e-3);
    ballTrail.line.material.opacity += ((speed > 3 ? 0.7 : 0) - ballTrail.line.material.opacity) * Math.min(1, dt * 6);

    // goal event
    const js = shot.type === 'journey' ? journeyState() : null;
    const scoredNow = (js && js.i >= 5 && (js.q >= TRAVEL || pose.shotT > 0.96)) || ['setpieces-intro', 'proj', 'formation', 'profile', 'others', 'contact'].includes(shot.type);
    if (js && !goalScored && scoredNow) {
      goalScored = true; scoreHome.textContent = '1'; netAmp = 1; netT = 0; hypeKick = 1;
      goalFlash.classList.remove('play'); void goalFlash.offsetWidth; goalFlash.classList.add('play');
    } else if (!goalScored && scoredNow) { goalScored = true; scoreHome.textContent = '1'; }
    else if (goalScored && !scoredNow) { goalScored = false; scoreHome.textContent = '0'; }
    updateNet(dt);
    for (const m of mixers) { let o = m.root, vis = true; while (o) { if (!o.visible) { vis = false; break; } o = o.parent; } if (vis) m.mixer.update(dt); }

    // groups presence
    const T = shot.type;
    groups.journey.target = ['kickoff', 'journey-intro', 'journey', 'contact', 'others'].includes(T) ? 1 : 0;
    groups.formation.target = T === 'formation' ? 1 : 0;
    PROJECTS.forEach((_, i) => { groups['proj' + i].target = (T === 'proj' && shot.proj === i) || (T === 'setpieces-intro' && i === 0 && p > 0.5) ? 1 : 0; });
    for (const g of Object.values(groups)) {
      g.cur += (g.target - g.cur) * Math.min(1, dt * 5);
      const s = Math.max(0.02, ease(clamp(g.cur)));
      g.obj.scale.set(1, s, 1);
      g.obj.visible = g.cur > 0.01;
    }

    // atmosphere
    const hypeTarget = (js && js.i >= 5 && js.q >= TRAVEL) ? 1 : T === 'contact' ? 0.65 : T === 'kickoff' ? 0.3 : 0.14;
    hypeKick *= Math.exp(-dt * 0.6);
    hype += (Math.max(hypeTarget, hypeKick) - hype) * Math.min(1, dt * 2);
    crowdMat.uniforms.uTime.value = clock; crowdMat.uniforms.uHype.value = hype;
    flashMat.uniforms.uTime.value = clock; flashMat.uniforms.uHype.value = hype;
    aiMat.uniforms.uTime.value = clock;
    const aiT = T === 'proj' || T === 'setpieces-intro' ? 1 : T === 'formation' ? 0.6 : 0.28;
    aiMat.uniforms.uAmt.value += (aiT - aiMat.uniforms.uAmt.value) * Math.min(1, dt * 2);
    window.__boards.forEach((t) => { t.offset.x = (t.offset.x + dt * 0.03) % 1; });

    // labels
    const W = innerWidth, Hh = innerHeight;
    for (const L of labels) {
      const g = groups[L.group];
      let show = g && g.cur > 0.6;
      if (show) {
        tmp.copy(L.pos).project(camera);
        show = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
        if (show) {
          const d = camera.position.distanceTo(L.pos);
          if (L.group === 'journey' && T !== 'journey' && T !== 'journey-intro') show = false;
          if (show) {
            const sc = clamp(28 / d, 0.75, 1.15);
            L.el.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * W}px, ${(-tmp.y * 0.5 + 0.5) * Hh}px) translate(-50%, -100%) scale(${sc})`;
          }
        }
      }
      if (show !== L.shown) { L.el.classList.toggle('show', show); L.shown = show; }
    }
  }

  /* ---------- loop ---------- */
  let last = performance.now(), first = true;
  function frame(now) { tick(now); requestAnimationFrame(frame); }
  window.__dbg.step = (n = 60) => { for (let i = 0; i < n; i++) { last = performance.now() - 16.7; tick(performance.now()); } return 'stepped'; };
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    lenis?.raf(now);
    updateHUD();
    update(dt);
    composer.render();
    if (first) {
      first = false;
      loaderPct.textContent = ' 100%';
      Promise.race([document.fonts?.ready || Promise.resolve(), new Promise((r) => setTimeout(r, 2500))]).then(() => setTimeout(hideLoader, 250));
    }
  }
  measure();
  requestAnimationFrame(frame);
  // re-measure after fonts/images settle
  addEventListener('load', measure);
  setTimeout(measure, 1500);
}
