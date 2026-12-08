import * as THREE from 'three';
import { CLUSTER_HEX, damp, disposeRenderer, disposeScene, hasWebGL, isSmallScreen, makeRenderer, prefersReducedMotion, rng, smooth } from './common';
import { loss } from './surface';

const VERT = /* glsl */ `
attribute vec3 posB; attribute vec3 posC;
attribute vec3 colA; attribute vec3 colB; attribute vec3 colC;
attribute vec2 seed;
uniform float uM; uniform float uTime; uniform float uPx; uniform float uAssemble; uniform vec3 uOrigin; uniform float uSpark;
varying vec3 vCol; varying float vA;
void main(){
  float m1 = smoothstep(0.0, 1.0, clamp(uM, 0.0, 1.0));
  float m2 = smoothstep(0.0, 1.0, clamp(uM - 1.0, 0.0, 1.0));
  vec3 p = mix(mix(position, posB, m1), posC, m2);
  vec3 c = mix(mix(colA, colB, m1), colC, m2);
  float wob = 0.06 + 0.05 * (1.0 - m2);
  p += wob * vec3(sin(uTime * 0.5 + seed.x * 40.0), cos(uTime * 0.43 + seed.y * 37.0), sin(uTime * 0.37 + seed.x * 23.0 + seed.y * 11.0));
  float asmb = smoothstep(0.0, 1.0, clamp(uAssemble * 1.25 - seed.x * 0.25, 0.0, 1.0));
  p = mix(uOrigin, p, asmb);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = 1.4 + seed.y * 1.8;
  gl_PointSize = s * uPx * (9.0 / -mv.z) * (1.0 + uSpark * 1.5 * (1.0 - asmb));
  vCol = c;
  vA = (0.35 + 0.65 * seed.y) * smoothstep(0.0, 0.15, uAssemble);
}`;
const FRAG = /* glsl */ `
precision mediump float;
varying vec3 vCol; varying float vA; uniform float uOpacity;
void main(){
  vec2 d = gl_PointCoord - 0.5; float r = length(d);
  float a = smoothstep(0.5, 0.18, r);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol, a * vA * uOpacity);
}`;

export function initBackground(): void {
  const canvas = document.getElementById('bg-canvas') as HTMLCanvasElement | null;
  if (!canvas || canvas.dataset.ready) return;
  if (!hasWebGL()) { canvas.style.display = 'none'; return; }
  canvas.dataset.ready = '1';

  const reduced = prefersReducedMotion();
  const small = isSmallScreen();
  const side = small ? 9 : 12;
  const N = side * side * side;
  const rand = rng(20260101);

  const renderer = makeRenderer(canvas, { antialias: false });
  const dpr = 1; // a soft backdrop: one canvas pixel per CSS pixel keeps the fill cost low
  renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 12);

  const A = new Float32Array(N * 3), B = new Float32Array(N * 3), C = new Float32Array(N * 3);
  const cA = new Float32Array(N * 3), cB = new Float32Array(N * 3), cC = new Float32Array(N * 3);
  const seed = new Float32Array(N * 2);

  const clusters = Object.values(CLUSTER_HEX);
  const centers = clusters.map((_, i) => {
    const a = (i / clusters.length) * Math.PI * 2 + 0.6;
    return new THREE.Vector3(Math.cos(a) * 4.2, (rand() - 0.5) * 3.4, Math.sin(a) * 3);
  });
  const gauss = () => (rand() + rand() + rand() - 1.5) * 1.4;
  const col = new THREE.Color();
  const w = Math.ceil(Math.sqrt(N));
  for (let i = 0; i < N; i++) {
    const k = Math.floor(rand() * clusters.length);
    const ctr = centers[k];
    A.set([ctr.x + gauss() * 1.5, ctr.y + gauss() * 1.2, ctr.z + gauss() * 1.4], i * 3);
    col.setHex(clusters[k]); cA.set([col.r, col.g, col.b], i * 3);

    const gx = (i % w) / (w - 1), gz = Math.floor(i / w) / (w - 1);
    const x = (gx - 0.5) * 12.5, z = (gz - 0.5) * 10;
    const L = loss((gx - 0.5) * 8, (gz - 0.5) * 8);
    B.set([x, 1.6 - L * 1.5, z], i * 3);
    const lowness = 1 - smooth(0.4, 4.5, L);
    col.setHex(0xfc6255).lerp(new THREE.Color(0x58c4dd), Math.min(1, lowness * 1.4)).lerp(new THREE.Color(0xf7d96f), smooth(0.8, 1, lowness));
    cB.set([col.r, col.g, col.b], i * 3);

    const ix = i % side, iy = Math.floor(i / side) % side, iz = Math.floor(i / (side * side));
    const sp = small ? 1.25 : 1.05;
    C.set([(ix - side / 2) * sp, (iy - side / 2) * sp * 0.85, (iz - side / 2) * sp], i * 3);
    col.setHex(0xb9c4d4).lerp(new THREE.Color(0x58c4dd), (ix + iy + iz) % 5 === 0 ? 0.7 : 0);
    cC.set([col.r, col.g, col.b], i * 3);
    seed.set([rand(), rand()], i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(A, 3));
  geo.setAttribute('posB', new THREE.BufferAttribute(B, 3));
  geo.setAttribute('posC', new THREE.BufferAttribute(C, 3));
  geo.setAttribute('colA', new THREE.BufferAttribute(cA, 3));
  geo.setAttribute('colB', new THREE.BufferAttribute(cB, 3));
  geo.setAttribute('colC', new THREE.BufferAttribute(cC, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 2));
  const uniforms = {
    uM: { value: 0 }, uTime: { value: 0 }, uPx: { value: dpr * 2.2 }, uAssemble: { value: 1 },
    uOrigin: { value: new THREE.Vector3() }, uSpark: { value: 0 }, uOpacity: { value: 0.7 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  // ---- state
  let home = false;
  let mTarget = 0, opTarget = 0.5;
  let assembleTarget = 1;
  let sparkT = 0;
  let sections: { map: number; descent: number; writing: number } | null = null;
  let docH = 1;
  let px = 0, py = 0, tx = 0, ty = 0;
  let width = 0, height = 0;

  function resize() {
    width = window.innerWidth; height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = camera.aspect < 0.8 ? 15 : 12;
    camera.updateProjectionMatrix();
  }

  function measure() {
    const top = (id: string) => {
      const el = document.getElementById(id);
      return el ? el.getBoundingClientRect().top + window.scrollY : null;
    };
    const map = top('map'), descent = top('descent'), writing = top('writing');
    home = !!document.querySelector('[data-hero]') && map !== null && descent !== null && writing !== null;
    sections = home ? { map: map!, descent: descent!, writing: writing! } : null;
    docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }

  function readScroll() {
    const y = window.scrollY;
    if (home && sections) {
      const vh = window.innerHeight;
      const yc = y + vh * 0.5;
      const s1 = smooth(sections.descent - vh * 0.9, sections.descent + vh * 0.05, yc);
      const s2 = smooth(sections.writing - vh * 0.9, sections.writing + vh * 0.05, yc);
      mTarget = s1 + s2;
      opTarget = y < vh * 0.9 ? 0.65 : 0.4;
    } else {
      mTarget = Math.min(2, (y / docH) * 2);
      opTarget = 0.2;
    }
  }

  function setAssemble(v: number) { assembleTarget = v; }
  let assemble = 1;

  const onBurst = (e: Event) => {
    const d = (e as CustomEvent).detail || {};
    const ndcX = typeof d.x === 'number' ? d.x * 2 - 1 : 0;
    const ndcY = typeof d.y === 'number' ? -(d.y * 2 - 1) : 0;
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    uniforms.uOrigin.value.set(ndcX * halfH * camera.aspect, ndcY * halfH, 0);
    assemble = 0; sparkT = 1;
    setAssemble(1);
    wake();
  };
  const onPageLoad = () => {
    measure(); readScroll();
    if (home && !reduced) {
      // wait for the hero to release the cloud; fall back if it never does
      assemble = 0; assembleTarget = 0;
      uniforms.uAssemble.value = 0;
      window.setTimeout(() => { if (assembleTarget === 0) { assembleTarget = 1; wake(); } }, 5500);
    } else { assemble = 1; assembleTarget = 1; }
    wake();
  };

  // ---- loop
  // 30 fps while the scroll/morph is settling, a slow ~8 fps drift when nothing changes, none when hidden.
  const ACTIVE_MS = 1000 / 30, IDLE_MS = 125;
  let raf = 0, timer = 0, last = 0, running = false, hidden = document.hidden, tSec = 0, lastDraw = 0;
  function frame(now: number) {
    raf = 0;
    if (hidden) { running = false; return; }
    if (now - lastDraw < ACTIVE_MS - 2) { raf = requestAnimationFrame(frame); return; }
    lastDraw = now;
    const dt = Math.min(0.25, (now - last) / 1000 || 0.033); last = now;
    tSec += reduced ? 0 : dt;
    // scroll-driven morph
    uniforms.uM.value = damp(uniforms.uM.value, mTarget, reduced ? 100 : 3.2, dt);
    uniforms.uOpacity.value = damp(uniforms.uOpacity.value, opTarget, 3, dt);
    assemble = assembleTarget > assemble ? Math.min(1, assemble + dt / 2.2) : assemble;
    uniforms.uAssemble.value = 1 - Math.pow(1 - assemble, 3);
    sparkT = Math.max(0, sparkT - dt * 0.9);
    uniforms.uSpark.value = sparkT;
    uniforms.uTime.value = tSec;
    px = damp(px, tx, 2, dt); py = damp(py, ty, 2, dt);
    const m = uniforms.uM.value;
    const sheet = Math.max(0, 1 - Math.abs(m - 1));
    pts.rotation.y = tSec * 0.045 * (1 - sheet * 0.8) + px * 0.25;
    pts.rotation.x = 0.08 + sheet * 0.75 + py * 0.15;
    pts.position.y = 0;
    renderer.render(scene, camera);
    const settled = Math.abs(uniforms.uM.value - mTarget) < 0.002 && Math.abs(uniforms.uOpacity.value - opTarget) < 0.002
      && assemble >= 1 && assembleTarget >= 1 && sparkT === 0 && Math.abs(px - tx) < 0.002 && Math.abs(py - ty) < 0.002;
    if (reduced && settled) { running = false; return; }
    if (settled) timer = window.setTimeout(() => { timer = 0; raf = requestAnimationFrame(frame); }, IDLE_MS);
    else raf = requestAnimationFrame(frame);
  }
  function wake() {
    if (hidden) return;
    if (timer) { clearTimeout(timer); timer = 0; } // leave the idle drift for the 30 fps path
    if (raf) return;
    running = true; last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  const onScroll = () => { readScroll(); wake(); };
  const onResize = () => { resize(); measure(); readScroll(); wake(); };
  const onVis = () => { hidden = document.hidden; if (!hidden) wake(); };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    tx = (e.clientX / window.innerWidth - 0.5) * 2; ty = (e.clientY / window.innerHeight - 0.5) * 2;
  };

  resize(); measure(); readScroll();
  // The home page releases the cloud from the hero dot; everywhere else it is simply there.
  if (home && !reduced) { assemble = 0; assembleTarget = 0; uniforms.uAssemble.value = 0; window.setTimeout(() => { if (assembleTarget === 0) { assembleTarget = 1; wake(); } }, 5500); }
  uniforms.uM.value = mTarget;
  uniforms.uOpacity.value = opTarget;

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('hero:burst', onBurst);
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('astro:page-load', onPageLoad);
  // the page height changes as images and fonts settle
  const ro = new ResizeObserver(() => { measure(); readScroll(); });
  ro.observe(document.body);
  wake();

  // The background is persisted across navigations, so it is only torn down with the page itself.
  // A page entering the back/forward cache is kept alive and simply paused; it resumes on pageshow.
  window.addEventListener('pagehide', (e) => {
    cancelAnimationFrame(raf); raf = 0; clearTimeout(timer); timer = 0; running = false;
    if (e.persisted) return;
    ro.disconnect();
    disposeScene(scene); disposeRenderer(renderer);
  });
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    hidden = document.hidden; resize(); measure(); readScroll(); wake();
  });
}
