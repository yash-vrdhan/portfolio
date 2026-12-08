import * as THREE from 'three';
import { MILESTONES, type Milestone } from '../../data/story';
import { damp, disposeRenderer, disposeScene, hasWebGL, makeRenderer, mountOnPages, prefersReducedMotion, smooth } from './common';
import { DEFAULT_LR, DOMAIN, grad, loss, simulate } from './surface';

const H = 0.62; // vertical scale of the surface
const Y0 = 1.5; // loss level drawn at y = 0
const surfY = (l: number) => (l - Y0) * H;
const BLUE = new THREE.Color(0x58c4dd), GRN = new THREE.Color(0x83c167), YEL = new THREE.Color(0xf7d96f);
// Where each pin sits along the path. The data's `at` values bunch up where the momentum run circles the
// minimum, so the eight-step story uses fractions that keep neighbouring pins visibly apart.
const SPREAD_AT = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.62, 1];
const AT = MILESTONES.map((m, i) => (MILESTONES.length === SPREAD_AT.length ? SPREAD_AT[i] : m.at));
const progressColor = (t: number, out = new THREE.Color()) => (t < 0.55 ? out.copy(BLUE).lerp(GRN, smooth(0, 0.55, t)) : out.copy(GRN).lerp(YEL, smooth(0.55, 1, t)));

export function initStory() {
  mountOnPages(() => {
    const roots = [...document.querySelectorAll<HTMLElement>('[data-story]')].filter((r) => !r.dataset.mounted);
    if (!roots.length) return null;
    const cleanups = roots.map((r) => mountStory(r));
    return () => cleanups.forEach((c) => c());
  });
}

function mountStory(root: HTMLElement): () => void {
  root.dataset.mounted = '1';
  const mode = (root.dataset.storyMode as 'panel' | 'scroll') || 'panel';
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  const canvas = q<HTMLCanvasElement>('.story-canvas')!;
  const stage = q('.story-stage')!;
  const labelsEl = q('.story-labels')!;
  const dotsEl = q('.story-dots')!;
  const lossEl = q('.story-loss b')!;
  const lossBar = q('.story-loss i')!;
  const stepEl = q('.story-step');
  const reduced = prefersReducedMotion();
  const cleanups: (() => void)[] = [];
  const on = (t: Window | Document | HTMLElement, ev: string, fn: (e: any) => void, o?: AddEventListenerOptions) => {
    t.addEventListener(ev, fn, o); cleanups.push(() => t.removeEventListener(ev, fn, o));
  };

  // ---- panel (also drives the dots in both modes)
  let index = 0;
  const panel = q('.story-panel');
  const dots = MILESTONES.map((m, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sdot';
    b.setAttribute('aria-label', `Step ${i + 1} of ${MILESTONES.length}: ${m.when}, ${m.title}`);
    b.innerHTML = '<span></span>';
    b.addEventListener('click', () => { if (mode === 'scroll') document.getElementById(m.id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' }); else goTo(i); });
    dotsEl.appendChild(b);
    return b;
  });
  const playBtn = q<HTMLButtonElement>('[data-story-play]');
  let playing = false;
  function setPanel(i: number) {
    const m: Milestone = MILESTONES[i];
    dots.forEach((d, k) => { d.classList.toggle('done', k < i); if (k === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
    if (stepEl) stepEl.textContent = `Step ${i + 1} of ${MILESTONES.length}`;
    if (!panel) return;
    panel.querySelector('.sp-when')!.textContent = m.when;
    panel.querySelector('.sp-title')!.textContent = m.title;
    panel.querySelector('.sp-body')!.textContent = m.body;
    const chips = panel.querySelector('.sp-chips')!; chips.replaceChildren(...m.learned.map((c) => Object.assign(document.createElement('li'), { textContent: c })));
    const a = panel.querySelector<HTMLAnchorElement>('.sp-link')!; a.href = m.href; a.firstChild!.textContent = m.linkLabel + ' ';
    panel.querySelector<HTMLButtonElement>('[data-story-prev]')!.disabled = i === 0;
    panel.querySelector<HTMLButtonElement>('[data-story-next]')!.disabled = i === MILESTONES.length - 1;
    (panel as HTMLElement).style.setProperty('--pc', '#' + progressColor(AT[i]).getHexString());
  }
  function goTo(i: number, fromUser = true) {
    index = Math.max(0, Math.min(MILESTONES.length - 1, i));
    tTarget = AT[index];
    setPanel(index);
    if (fromUser && playing && index === MILESTONES.length - 1) setPlaying(false);
    else schedulePlay();
  }
  // Playback is a timer, not part of the render loop, so it also works without WebGL or while the loop is paused.
  function schedulePlay() {
    clearTimeout(playTimer);
    if (!playing) return;
    playTimer = window.setTimeout(() => {
      if (index < MILESTONES.length - 1) goTo(index + 1, false); else setPlaying(false);
    }, 3800);
  }
  function setPlaying(p: boolean) {
    playing = p; schedulePlay();
    if (playBtn) { playBtn.setAttribute('aria-pressed', String(p)); playBtn.querySelector('.lbl')!.textContent = p ? 'Pause' : 'Play'; playBtn.dataset.state = p ? 'pause' : 'play'; }
  }
  let tTarget = 0, tCur = 0, playTimer = 0;
  cleanups.push(() => clearTimeout(playTimer));
  panel?.querySelector('[data-story-prev]')!.addEventListener('click', () => { goTo(index - 1); });
  panel?.querySelector('[data-story-next]')!.addEventListener('click', () => { goTo(index + 1); });
  playBtn?.addEventListener('click', () => {
    if (!playing && index === MILESTONES.length - 1) goTo(0);
    setPlaying(!playing);
  });
  if (mode === 'panel') {
    on(root, 'keydown', (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('a')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') goTo(index + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') goTo(index - 1);
      else if (e.key === 'Home') goTo(0); else if (e.key === 'End') goTo(MILESTONES.length - 1);
      else return;
      e.preventDefault();
    });
  }
  setPanel(0);

  // ---- scroll mode: ball follows the timeline
  const articles = MILESTONES.map((m) => document.getElementById(m.id));
  const scrollSync = () => {
    if (mode !== 'scroll' || articles.some((a) => !a)) return;
    // on small screens the stage is a sticky strip: read the timeline below it
    const sb = stage.getBoundingClientRect().bottom;
    const mid = matchMedia('(max-width: 900px)').matches ? Math.max(window.innerHeight * 0.52, sb + (window.innerHeight - sb) * 0.3) : window.innerHeight * 0.52;
    const tops = articles.map((a) => a!.getBoundingClientRect().top + 24);
    let i = 0;
    for (let k = 0; k < tops.length; k++) if (tops[k] <= mid) i = k;
    let t: number;
    if (mid < tops[0]) t = 0;
    else if (i >= tops.length - 1) t = 1;
    else {
      const f = Math.min(1, Math.max(0, (mid - tops[i]) / (tops[i + 1] - tops[i])));
      t = AT[i] + (AT[i + 1] - AT[i]) * smooth(0.15, 0.85, f);
      if (f > 0.5) i++;
    }
    tTarget = t;
    if (i !== index) { index = i; setPanel(i); articles.forEach((a, k) => a!.classList.toggle('is-active', k === i)); }
  };
  if (mode === 'scroll') { articles[0]?.classList.add('is-active'); on(window, 'scroll', scrollSync, { passive: true }); on(window, 'resize', scrollSync); scrollSync(); }

  // ---- WebGL
  let teardown: (() => void) | null = null;
  if (hasWebGL()) {
    root.classList.add('is-3d'); // the stage must be laid out before the context is created
    try { teardown = run(); } catch (err) { console.warn('[story] webgl failed', err); root.classList.remove('is-3d'); }
  }

  function run() {
    let lr = DEFAULT_LR;
    let sim = simulate(lr);
    const baseSim = sim; // the default run, kept as a faint ghost on the loss plot
    let path = sim.path;
    let P = path.map((p) => new THREE.Vector3(p.x, surfY(p.l) + 0.05, p.z));
    const renderer = makeRenderer(canvas, { antialias: true });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x16181d, 16, 30);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);

    scene.add(new THREE.AmbientLight(0x8fa6c4, 0.9));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4); sun.position.set(-5, 9, 6); scene.add(sun);
    const rim = new THREE.DirectionalLight(0x58c4dd, 0.7); rim.position.set(6, 3, -7); scene.add(rim);

    // surface
    const SEG = 76;
    const sg = new THREE.PlaneGeometry(DOMAIN * 2, DOMAIN * 2, SEG, SEG); sg.rotateX(-Math.PI / 2);
    const sp = sg.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(sp.count * 3);
    const cLow = new THREE.Color(0x1f4a5e), cMid = new THREE.Color(0x2b3340), cHigh = new THREE.Color(0x6b3b3d), tc = new THREE.Color();
    for (let i = 0; i < sp.count; i++) {
      const l = loss(sp.getX(i), sp.getZ(i));
      sp.setY(i, surfY(l));
      const u = smooth(0.4, 4.8, l);
      tc.copy(cLow).lerp(cMid, smooth(0, 0.45, u)).lerp(cHigh, smooth(0.4, 1, u));
      colors.set([tc.r, tc.g, tc.b], i * 3);
    }
    sg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    sg.computeVertexNormals();
    const surface = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: false }));
    scene.add(surface);
    // chalk grid lines on the surface
    const gl: number[] = []; const LN = 18, SS = 72;
    const line = (f: (s: number) => [number, number]) => { for (let s = 0; s < SS; s++) { const [x0, z0] = f(s / SS), [x1, z1] = f((s + 1) / SS); gl.push(x0, surfY(loss(x0, z0)) + 0.012, z0, x1, surfY(loss(x1, z1)) + 0.012, z1); } };
    for (let i = 0; i <= LN; i++) { const c = -DOMAIN + (i / LN) * DOMAIN * 2; line((s) => [c, -DOMAIN + s * DOMAIN * 2]); line((s) => [-DOMAIN + s * DOMAIN * 2, c]); }
    const grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(gl, 3)), new THREE.LineBasicMaterial({ color: 0xece9e1, transparent: true, opacity: 0.16 }));
    scene.add(grid);

    // path: faint dots for the future, glowing tube for what has been travelled
    const TUBE_SEG = 300, RAD = 7;
    const buildTube = () => {
      const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
      const g = new THREE.TubeGeometry(curve, TUBE_SEG, 0.045, RAD, false);
      const tcol = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < g.attributes.position.count; i++) { const t = Math.floor(i / (RAD + 1)) / TUBE_SEG; progressColor(t, tc); tcol.set([tc.r, tc.g, tc.b], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
      return g;
    };
    const buildDots = () => {
      const dotPts: number[] = []; for (let i = 0; i < P.length; i += 3) dotPts.push(P[i].x, P[i].y + 0.02, P[i].z);
      return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(dotPts, 3));
    };
    let tube = buildTube();
    const tubeMesh = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ vertexColors: true }));
    scene.add(tubeMesh);
    const futureDots = new THREE.Points(buildDots(), new THREE.PointsMaterial({ color: 0xece9e1, size: 0.06, transparent: true, opacity: 0.55, sizeAttenuation: true, depthWrite: false }));
    scene.add(futureDots);

    // ball + glow
    const ballMat = new THREE.MeshStandardMaterial({ color: 0x58c4dd, emissive: 0x58c4dd, emissiveIntensity: 0.55, roughness: 0.35 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 18), ballMat);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshBasicMaterial({ color: 0x58c4dd, transparent: true, opacity: 0.16, depthWrite: false }));
    ball.add(glow); scene.add(ball);
    // gradient arrow: points down the slope
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0xf7d96f, 0.3, 0.17);
    scene.add(arrow);

    // milestone markers: pins stay attached to their fraction of the path, whatever the learning rate does to it
    const pinH = (i: number) => 0.7 + (i % 3) * 0.42;
    const markers = MILESTONES.map((m, i) => {
      const base = new THREE.Vector3(), top = new THREE.Vector3();
      const sg_ = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
      const stem = new THREE.Line(sg_, new THREE.LineBasicMaterial({ color: 0xece9e1, transparent: true, opacity: 0.5 }));
      stem.frustumCulled = false;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), new THREE.MeshBasicMaterial({ color: 0xece9e1 }));
      scene.add(stem, cap);
      return { m, i, base, top, stem, cap, h: pinH(i), hCur: pinH(i) };
    });
    const sampleP = (t: number, out: THREE.Vector3) => {
      const f = Math.min(1, Math.max(0, t)) * (P.length - 1); const i = Math.floor(f), j = Math.min(P.length - 1, i + 1);
      return out.copy(P[i]).lerp(P[j], f - i);
    };
    const shapeMarker = (mk_: (typeof markers)[number]) => {
      mk_.top.copy(mk_.base); mk_.top.y += mk_.hCur;
      const pa = mk_.stem.geometry.attributes.position as THREE.BufferAttribute;
      pa.setXYZ(0, mk_.base.x, mk_.base.y, mk_.base.z); pa.setXYZ(1, mk_.top.x, mk_.top.y, mk_.top.z); pa.needsUpdate = true;
      mk_.cap.position.copy(mk_.top);
    };
    const placeMarkers = () => markers.forEach((mk_) => { sampleP(AT[mk_.i], mk_.base); mk_.h = mk_.hCur = pinH(mk_.i); shapeMarker(mk_); });
    placeMarkers();

    // axes + labels
    const ay = surfY(0.3) - 0.25, ax = -DOMAIN - 0.35, az = DOMAIN + 0.35;
    const axisLines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
      ax, ay, az, ax + 3.2, ay, az, ax, ay, az, ax, ay, az - 3.2, ax, ay, az, ax, surfY(4.3), az,
    ], 3)), new THREE.LineBasicMaterial({ color: 0xece9e1, transparent: true, opacity: 0.5 }));
    scene.add(axisLines);

    // labels carry their CSS anchor (a fraction of their own size plus pixels) so they can be clamped inside the stage
    type Lab = { el: HTMLElement; p: THREE.Vector3; kind: string; ax: number; ay: number; ox: number; wd: number; ht: number; left: number; top: number; wasOn?: boolean };
    const labs: Lab[] = [];
    const measureLab = (l: Lab) => { l.wd = l.el.offsetWidth || 40; l.ht = l.el.offsetHeight || 20; };
    const mk = (text: string, kind: string, p: THREE.Vector3, html = false) => {
      const el = document.createElement('span'); el.className = `sl sl-${kind}`;
      if (html) el.innerHTML = text; else el.textContent = text;
      labelsEl.appendChild(el);
      const l: Lab = { el, p, kind, ax: kind === 'grad' ? 0.1 : 0.5, ay: kind === 'grad' ? 1 : 0.5, ox: 0, wd: 40, ht: 20, left: 0, top: 0 };
      measureLab(l); labs.push(l); return l;
    };
    mk('θ<sub>1</sub>', 'axis', new THREE.Vector3(-DOMAIN + 3.6, ay, az), true);
    mk('θ<sub>2</sub>', 'axis', new THREE.Vector3(ax, ay, az - 3.6), true);
    mk('loss <i>L</i>(θ)', 'axis', new THREE.Vector3(ax, surfY(4.6), az), true);
    const markLabs = markers.map((mk_) => {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'sl sl-mark';
      el.tabIndex = -1;
      el.innerHTML = `<b>${mk_.i + 1}</b><span><em>${mk_.m.when}</em> ${mk_.m.short}</span>`;
      el.setAttribute('aria-label', `Go to step ${mk_.i + 1}: ${mk_.m.title}`);
      el.addEventListener('click', () => { if (mode === 'scroll') document.getElementById(mk_.m.id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' }); else goTo(mk_.i); });
      labelsEl.appendChild(el);
      const l: Lab = { el, p: mk_.top, kind: 'mark', ax: 0, ay: 1, ox: 13, wd: 28, ht: 28, left: 0, top: 0 };
      measureLab(l); labs.push(l); return l;
    });
    const gradLab = mk('−η∇<i>L</i>', 'grad', new THREE.Vector3(), true);
    const gradOff = { x: 0, y: 0 };

    // ---- learning-rate lab (home story only): re-simulate the momentum descent and redraw the chalk loss plot
    const lab = mode === 'panel' ? q('.story-lab') : null;
    const lrInput = lab?.querySelector<HTMLInputElement>('[data-lr]') ?? null;
    const lrVal = lab?.querySelector<HTMLElement>('[data-lr-val]') ?? null;
    const lrLive = lab?.querySelector<HTMLElement>('[data-lr-live]') ?? null;
    const lrReset = lab?.querySelector<HTMLButtonElement>('[data-lr-reset]') ?? null;
    const plot = lab?.querySelector<HTMLCanvasElement>('.story-plot') ?? null;
    const pctx = plot?.getContext('2d') ?? null;
    let plotDirty = true, plotS = -1, pw = 1, ph = 1;
    const sOf = (t: number) => { const f = Math.min(1, Math.max(0, t)) * (path.length - 1); const i = Math.floor(f), j = Math.min(path.length - 1, i + 1); return path[i].s! + (path[j].s! - path[i].s!) * (f - i); };
    const sizePlot = () => {
      if (!plot) return;
      const r = plot.getBoundingClientRect(); pw = Math.max(40, r.width); ph = Math.max(40, r.height);
      const d = Math.min(window.devicePixelRatio || 1, 2);
      plot.width = Math.round(pw * d); plot.height = Math.round(ph * d); pctx?.setTransform(d, 0, 0, d, 0, 0); plotDirty = true;
    };
    const drawPlot = (sNow: number) => {
      if (!pctx) return;
      const g = pctx; g.clearRect(0, 0, pw, ph);
      const padL = 34, padR = 12, padT = 10, padB = 20;
      const x0 = padL, x1 = pw - padR, y0 = ph - padB, y1 = padT;
      const S = Math.max(40, sim.raw.length - 1, baseSim.raw.length - 1);
      const X = (s_: number) => x0 + (s_ / S) * (x1 - x0);
      const Y = (l_: number) => y0 - (Math.min(4.9, Math.max(0.3, l_)) - 0.3) / 4.6 * (y0 - y1);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(236,233,225,.5)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x0, y1); g.lineTo(x0, y0); g.lineTo(x1, y0); g.stroke();
      g.fillStyle = 'rgba(236,233,225,.62)'; g.font = 'italic 13px "Cooper Hewitt", Georgia, serif'; g.textBaseline = 'alphabetic';
      g.fillText('L', 12, y1 + 8); g.textAlign = 'right'; g.fillText('step', x1, ph - 5); g.textAlign = 'left';
      // the default run, faintly, for comparison
      if (Math.abs(lr - DEFAULT_LR) > 0.004) {
        g.setLineDash([3, 4]); g.strokeStyle = 'rgba(236,233,225,.28)'; g.lineWidth = 1.2; g.beginPath();
        baseSim.raw.forEach((p, i) => (i ? g.lineTo(X(i), Y(p.l)) : g.moveTo(X(i), Y(p.l)))); g.stroke(); g.setLineDash([]);
      }
      // this run: faint ahead of the ball, coloured behind it
      g.lineWidth = 1.8; g.strokeStyle = 'rgba(236,233,225,.32)'; g.beginPath();
      sim.raw.forEach((p, i) => (i ? g.lineTo(X(i), Y(p.l)) : g.moveTo(X(i), Y(p.l)))); g.stroke();
      const upto = Math.min(sim.raw.length - 1, Math.floor(sNow));
      for (let i = 1; i <= upto; i++) {
        progressColor(i / Math.max(1, sim.raw.length - 1), tc); g.strokeStyle = `#${tc.getHexString()}`; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(X(i - 1), Y(sim.raw[i - 1].l)); g.lineTo(X(i), Y(sim.raw[i].l)); g.stroke();
      }
      // pins on the curve
      markers.forEach((mk_) => { const sp_ = sOf(AT[mk_.i]); const i = Math.min(sim.raw.length - 1, Math.round(sp_)); g.fillStyle = mk_.i === index ? '#f7d96f' : 'rgba(236,233,225,.55)'; g.beginPath(); g.arc(X(sp_), Y(sim.raw[i].l), mk_.i === index ? 3.2 : 2, 0, 7); g.fill(); });
      const i0 = Math.min(sim.raw.length - 2, Math.max(0, Math.floor(sNow)));
      const ly = sim.raw[i0].l + (sim.raw[i0 + 1].l - sim.raw[i0].l) * (sNow - i0);
      g.fillStyle = '#f7d96f'; g.beginPath(); g.arc(X(sNow), Y(ly), 4, 0, 7); g.fill();
    };
    let lrRaf = 0;
    const applyLr = (v: number) => {
      lr = v;
      if (lrInput) lrInput.value = String(v);
      if (lrVal) lrVal.textContent = v.toFixed(2);
      cancelAnimationFrame(lrRaf);
      lrRaf = requestAnimationFrame(() => {
        sim = v === DEFAULT_LR ? baseSim : simulate(v);
        path = sim.path; P = path.map((p) => new THREE.Vector3(p.x, surfY(p.l) + 0.05, p.z));
        tube.dispose(); tube = buildTube(); tubeMesh.geometry = tube;
        futureDots.geometry.dispose(); futureDots.geometry = buildDots();
        placeMarkers();
        tCur = 0; // the ball rolls down the new run from the top
        plotDirty = true;
        if (lrLive) lrLive.textContent = `Learning rate ${v.toFixed(2)}. ${v > 0.14 ? 'The ball overshoots and oscillates.' : v < 0.04 ? 'A slow, steady roll.' : 'A smooth roll.'}`;
      });
    };
    if (lrInput) {
      lrInput.min = '0.02'; lrInput.max = '0.3'; lrInput.step = '0.01'; lrInput.value = String(DEFAULT_LR);
      on(lrInput, 'input', () => applyLr(Math.round(parseFloat(lrInput.value) * 100) / 100));
      on(lrReset!, 'click', () => applyLr(DEFAULT_LR));
    }
    cleanups.push(() => cancelAnimationFrame(lrRaf));

    // ---- camera
    let w = 1, h = 1;
    const view = { az: 0, azT: 0, el: 0, elT: 0, zoom: 1, look: new THREE.Vector3(0, 0.3, 0), lookT: new THREE.Vector3(0, 0.3, 0) };
    const LOOK_OFF = new THREE.Vector3(0.9, 0, 0.5);
    const BASE = new THREE.Vector3(7.9, 7.5, 9.7);
    const resize = () => {
      const r = stage.getBoundingClientRect(); w = Math.max(60, r.width); h = Math.max(60, r.height);
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      view.zoom = Math.max(1, 1.7 / camera.aspect) ** 0.55;
      labs.forEach(measureLab); sizePlot();
    };
    const ro = new ResizeObserver(resize); ro.observe(stage); if (plot) ro.observe(plot); resize();
    document.fonts?.ready.then(() => labs.forEach(measureLab));

    let dragging = false, lx = 0, ly = 0, idle = 0;
    on(canvas, 'pointerdown', (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture?.(e.pointerId); idle = 0; });
    on(canvas, 'pointermove', (e: PointerEvent) => {
      if (!dragging) return;
      view.azT = Math.max(-0.9, Math.min(0.9, view.azT - (e.clientX - lx) * 0.005)); view.elT = Math.max(-0.35, Math.min(0.45, view.elT + (e.clientY - ly) * 0.004));
      lx = e.clientX; ly = e.clientY; idle = 0;
    });
    const up = () => { dragging = false; };
    on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up);

    // ---- frame
    const dir = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), col = new THREE.Color();
    let visible = true, hidden = document.hidden, last = performance.now(), tSec = 0;
    const sample = sampleP;
    const idxCount = TUBE_SEG * RAD * 6;
    const clampLab = (l: Lab, x: number, y: number) => {
      const pad = 4;
      l.left = Math.min(w - l.wd - pad, Math.max(pad, x - l.ax * l.wd - l.ox));
      l.top = Math.min(h - l.ht - pad, Math.max(pad, y - l.ay * l.ht));
    };
    const hit = (a: Lab, b: { left: number; top: number; wd: number; ht: number }, dx = 0, dy = 0) =>
      a.left + dx < b.left + b.wd + 4 && a.left + dx + a.wd + 4 > b.left && a.top + dy < b.top + b.ht + 2 && a.top + dy + a.ht + 2 > b.top;
    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; tSec += dt;
      tCur = damp(tCur, tTarget, reduced ? 100 : 2.2, dt);
      sample(tCur, ball.position); ball.position.y += 0.12;
      progressColor(tCur, col); ballMat.color.copy(col); ballMat.emissive.copy(col); (glow.material as THREE.MeshBasicMaterial).color.copy(col);
      glow.scale.setScalar(1 + 0.08 * Math.sin(tSec * 3));
      tube.setDrawRange(0, Math.max(0, Math.floor(tCur * TUBE_SEG) * RAD * 6));
      if (tCur >= 0.999) tube.setDrawRange(0, idxCount);
      // gradient arrow
      const gp = path[Math.min(path.length - 1, Math.round(tCur * (path.length - 1)))];
      const [gx, gz] = grad(gp.x, gp.z);
      const mag = Math.hypot(gx, gz);
      dir.set(-gx, -(gx * gx + gz * gz) * H, -gz).normalize();
      const len = Math.min(1.5, 0.35 + mag * 1.6);
      arrow.visible = mag > 0.05;
      arrow.position.copy(ball.position).addScaledVector(dir, 0.22); arrow.setDirection(dir); arrow.setLength(len, 0.3, 0.17);
      gradLab.p.copy(arrow.position).addScaledVector(dir, len + 0.12).y += 0.22;
      // loss readout
      const L = gp.l; lossEl.textContent = L.toFixed(2); (lossBar as HTMLElement).style.width = `${Math.round(smooth(0.35, 4.7, L) * 100)}%`;
      if (pctx) { const sNow = sOf(tCur); if (plotDirty || Math.abs(sNow - plotS) > 0.05) { plotS = sNow; plotDirty = false; drawPlot(sNow); } }
      // markers
      markers.forEach((mk_, i) => {
        const reached = AT[i] <= tCur + 0.002;
        progressColor(AT[i], col);
        (mk_.cap.material as THREE.MeshBasicMaterial).color.set(reached ? col : 0x8b919b);
        const act = i === index; mk_.cap.scale.setScalar(act ? 1.5 + 0.12 * Math.sin(tSec * 4) : 1);
        (mk_.stem.material as THREE.LineBasicMaterial).opacity = act ? 0.95 : reached ? 0.7 : 0.35;
      });
      // camera
      idle += dt;
      if (!reduced && !dragging && idle > 2) { view.azT = damp(view.azT, Math.sin(tSec * 0.12) * 0.28, 0.4, dt); }
      view.az = damp(view.az, view.azT, 5, dt); view.el = damp(view.el, view.elT, 5, dt);
      view.lookT.copy(ball.position).multiplyScalar(0.28).setY(0.2).add(LOOK_OFF);
      view.look.lerp(view.lookT, 1 - Math.exp(-2 * dt));
      tmp.copy(BASE).multiplyScalar(view.zoom);
      const r = Math.hypot(tmp.x, tmp.z), a0 = Math.atan2(tmp.x, tmp.z) + view.az;
      camera.position.set(Math.sin(a0) * r, tmp.y * (1 + view.el), Math.cos(a0) * r).add(view.look);
      camera.lookAt(view.look); camera.updateMatrixWorld();
      // pins: raise a stem until its cap clears the others on screen (the active pin, with its pill, goes first)
      const caps: { l: number; t: number; r: number; b: number }[] = [];
      const pinOrder = markers.map((_, i) => i).sort((a_, b_) => (a_ === index ? -1 : b_ === index ? 1 : a_ - b_));
      for (const mi of pinOrder) {
        const mk_ = markers[mi];
        let hh = pinH(mi), x_ = 0, y_ = 0, bx = { l: 0, t: 0, r: 0, b: 0 };
        for (let k = 0; k < 6; k++) {
          tmp2.copy(mk_.base); tmp2.y += hh; tmp2.project(camera);
          x_ = tmp2.x * w / 2 + w / 2; y_ = -tmp2.y * h / 2 + h / 2;
          bx = { l: x_ - 16, t: y_ - 32, r: x_ + (mi === index ? markLabs[mi].wd - 10 : 16), b: y_ + 2 };
          if (!caps.some((c) => bx.l < c.r && bx.r > c.l && bx.t < c.b && bx.b > c.t)) break;
          hh += 0.45;
        }
        caps.push(bx);
        mk_.h = hh; mk_.hCur = damp(mk_.hCur, hh, 6, dt); shapeMarker(mk_);
      }
      renderer.render(scene, camera);
      // labels
      for (const l of labs) {
        tmp2.copy(l.p).project(camera);
        let op = tmp2.z < 1 ? 1 : 0;
        if (l.kind === 'mark') {
          const k = markLabs.indexOf(l); const near = Math.abs(k - index);
          const isOn = near === 0;
          if (l.wasOn !== isOn) { l.el.classList.toggle('on', isOn); l.wasOn = isOn; measureLab(l); }
          l.el.classList.toggle('mid', near === 1);
          l.el.classList.toggle('reached', AT[k] <= tCur + 0.002);
          l.el.tabIndex = isOn ? 0 : -1; // keep the tab order short
        }
        if (l.kind === 'grad') op = arrow.visible ? 1 : 0;
        clampLab(l, tmp2.x * w / 2 + w / 2, -tmp2.y * h / 2 + h / 2);
        l.el.dataset.op = String(op);
      }
      // the gradient label steps aside (or fades) when it would sit on a pin
      {
        const gl_ = gradLab; const pins = labs.filter((l) => l.kind === 'mark' && l.el.dataset.op === '1');
        const cands: [number, number][] = [[0, 0], [0, 34], [-60, 34], [46, -44], [-90, 0]];
        let pick: [number, number] | null = null;
        for (const [dx, dy] of cands) { if (!pins.some((p) => hit(gl_, p, dx, dy))) { pick = [dx, dy]; break; } }
        if (pick) { gradOff.x = damp(gradOff.x, pick[0], 12, dt); gradOff.y = damp(gradOff.y, pick[1], 12, dt); } else gl_.el.dataset.op = '0';
      }
      for (const l of labs) {
        const on_ = l.el.dataset.op === '1';
        const ox = l.kind === 'grad' ? gradOff.x : 0, oy = l.kind === 'grad' ? gradOff.y : 0;
        const x = Math.min(w - l.wd - 4, Math.max(4, l.left + ox)) + l.ax * l.wd + l.ox;
        const y = Math.min(h - l.ht - 4, Math.max(4, l.top + oy)) + l.ay * l.ht;
        l.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        l.el.style.visibility = on_ ? 'visible' : 'hidden';
      }
    }
    const sync = () => renderer.setAnimationLoop(visible && !hidden ? frame : null);
    const vio = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); last = performance.now(); sync(); }, { rootMargin: '60px' });
    vio.observe(stage);
    on(document, 'visibilitychange', () => { hidden = document.hidden; last = performance.now(); sync(); });
    tCur = tTarget; sync();
    return () => { vio.disconnect(); ro.disconnect(); disposeScene(scene); disposeRenderer(renderer); labelsEl.replaceChildren(); };
  }

  return () => {
    cleanups.forEach((c) => c());
    teardown?.();
    dotsEl.replaceChildren();
    delete root.dataset.mounted;
    root.classList.remove('is-3d');
  };
}
