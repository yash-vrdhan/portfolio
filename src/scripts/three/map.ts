import * as THREE from 'three';
import { CLUSTER_HEX, damp, disposeRenderer, disposeScene, hasWebGL, makeRenderer, mountOnPages, prefersReducedMotion, rng, smooth, emit } from './common';
import type { MapMode, MapQueryDone, MapQueryDetail } from './events';

interface GNode { id: string; collection: string; kind: 'node' | 'entity'; title: string; summary: string; cluster: string; url: string; date: string | null; tags: string[]; priority: string }
interface GEdge { from: string; rel: string; to: string; date?: string }

const FLOOR = -4.3;
const CLUSTER_LABEL: Record<string, string> = JSON.parse(document.getElementById('map-cluster-labels')?.textContent || '{}');

const POINT_VERT = /* glsl */ `
attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aFlag;
uniform float uPx; uniform float uTime; uniform float uThink;
varying vec3 vCol; varying float vA; varying float vFlag; varying float vDepth;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float pulse = aFlag > 2.5 && aFlag < 3.5 ? 1.0 + 0.12 * sin(uTime * 5.0) : 1.0;
  float hov = (aFlag > 0.5 && aFlag < 1.5) || (aFlag > 1.5 && aFlag < 2.5) ? 1.35 : 1.0;
  gl_PointSize = aSize * uPx * (11.0 / -mv.z) * pulse * hov;
  vCol = aColor; vFlag = aFlag;
  float think = 1.0 - uThink * (0.5 + 0.5 * sin(uTime * 4.0 + position.x * 1.3 + position.z));
  vDepth = clamp(1.25 - (-mv.z - 6.0) / 14.0, 0.35, 1.0);
  vA = aAlpha * vDepth * (aFlag > 3.5 ? 0.28 : 1.0) * mix(1.0, think, uThink * 0.7);
}`;
const POINT_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vCol; varying float vA; varying float vFlag; varying float vDepth;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0 || vA < 0.01) discard;
  float disc = smoothstep(0.62, 0.5, r);
  float ring = (vFlag > 0.5 && vFlag < 3.5) ? smoothstep(0.7, 0.8, r) * smoothstep(1.0, 0.92, r) : 0.0;
  vec3 rc = vFlag > 0.5 && vFlag < 1.5 ? vec3(1.0) : vec3(0.97, 0.85, 0.44);
  float halo = (1.0 - smoothstep(0.5, 1.0, r)) * 0.16;
  vec3 c = mix(vCol, rc, ring);
  float a = max(max(disc, ring), halo) * vA;
  gl_FragColor = vec4(c, a);
}`;

function makePointMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({ vertexShader: POINT_VERT, fragmentShader: POINT_FRAG, uniforms, transparent: true, depthWrite: false, depthTest: false });
}

interface Label {
  el: HTMLElement; p: THREE.Vector3; prio: number; base: number; cur: number; w: number; h: number;
  kind: 'node' | 'entity' | 'cluster' | 'axis' | 'query' | 'score' | 'rel'; idx?: number; dy: number; placed?: boolean;
}

export function initMap() {
  mountOnPages(() => {
    const root = document.querySelector<HTMLElement>('[data-map]');
    if (!root || root.dataset.mounted) return null;
    root.dataset.mounted = '1';
    const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    const canvas = $<HTMLCanvasElement>('.map-canvas');
    const stage = $('.map-stage');
    const labelsEl = $('.map-labels');
    const tip = $('.map-tip');
    const card = $('.map-card');
    const hint = $('.map-hint');
    const badge = $('.map-badge');
    const list = $('.map-list');
    const status = $('.map-status');
    const reduced = prefersReducedMotion();
    const coarse = matchMedia('(pointer: coarse)').matches;

    const cleanups: (() => void)[] = [];
    const on = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, ev: string, fn: (e: any) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(ev, fn, o);
      cleanups.push(() => t.removeEventListener(ev, fn, o));
    };

    let started = false, dead = false;
    let teardown3d: (() => void) | null = null;

    const start = async () => {
      if (started) return;
      started = true;
      let graph: { nodes: GNode[]; edges: GEdge[] }, layout: Record<string, [number, number, number]>;
      try {
        const [g, l] = await Promise.all([fetch('/index/graph.json'), fetch('/index/layout.json')]);
        if (!g.ok || !l.ok) throw new Error('missing index');
        graph = await g.json(); layout = await l.json();
      } catch {
        root.classList.add('is-fallback'); status.textContent = 'The map data is not available right now. Browse the list instead.';
        return;
      }
      if (dead) return;
      buildFallbackList(list, graph.nodes);
      if (!hasWebGL()) { root.classList.add('is-fallback'); return; }
      try { teardown3d = run(graph, layout); } catch (err) { console.warn('[map] webgl failed', err); root.classList.add('is-fallback'); }
    };

    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { start(); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(root);
    cleanups.push(() => io.disconnect());

    function run(graph: { nodes: GNode[]; edges: GEdge[] }, layout: Record<string, [number, number, number]>) {
      const nodes = graph.nodes.filter((n) => layout[n.id] || n.kind === 'entity');
      const N = nodes.length;
      const idxOf = new Map(nodes.map((n, i) => [n.id, i]));
      const edges = graph.edges.filter((e) => idxOf.has(e.from) && idxOf.has(e.to));
      const adj: number[][] = nodes.map(() => []);
      edges.forEach((e) => { adj[idxOf.get(e.from)!].push(idxOf.get(e.to)!); adj[idxOf.get(e.to)!].push(idxOf.get(e.from)!); });

      // ---- layouts
      const rand = rng(77);
      const vec = new Float32Array(N * 3), gra = new Float32Array(N * 3);
      nodes.forEach((n, i) => {
        const l = layout[n.id];
        if (l) vec.set(l, i * 3);
      });
      // centre and scale the embedding layout so the cloud always fills the same volume
      const lc = [0, 0, 0]; let lk = 0;
      nodes.forEach((n) => { const l = layout[n.id]; if (l) { lc[0] += l[0]; lc[1] += l[1]; lc[2] += l[2]; lk++; } });
      lc.forEach((_, a) => (lc[a] /= Math.max(1, lk)));
      let lmax = 0.001;
      nodes.forEach((n) => { const l = layout[n.id]; if (l) lmax = Math.max(lmax, Math.hypot(l[0] - lc[0], l[1] - lc[1], l[2] - lc[2])); });
      const lscale = 4 / lmax;
      const toMap = (p: number[]) => new THREE.Vector3((p[0] - lc[0]) * lscale, (p[1] - lc[1]) * lscale, (p[2] - lc[2]) * lscale);
      nodes.forEach((n, i) => { const l = layout[n.id]; if (l) vec.set(toMap(l).toArray(), i * 3); });
      nodes.forEach((n, i) => { // entities sit among their neighbours in vector space (hidden there)
        if (layout[n.id]) return;
        let c = [0, 0, 0], k = 0;
        adj[i].forEach((j) => { if (layout[nodes[j].id]) { c[0] += vec[j * 3]; c[1] += vec[j * 3 + 1]; c[2] += vec[j * 3 + 2]; k++; } });
        vec.set(k ? c.map((v) => v / k + (rand() - 0.5) * 0.6) : [0, 0, 0], i * 3);
      });
      forceLayout(vec, gra, N, edges.map((e) => [idxOf.get(e.from)!, idxOf.get(e.to)!]), rand);

      // bounding radius of the force layout: the camera fit blends from the vector view to this
      let graR = 1;
      for (let i = 0; i < N; i++) graR = Math.max(graR, Math.hypot(gra[i * 3], gra[i * 3 + 1], gra[i * 3 + 2]));
      const VEC_EXTENT = 5.4; // axes + labels
      const graFit = (graR + 0.9) / VEC_EXTENT;

      // birth time for the "replay by date" feature
      const born = nodes.map((n) => (n.date ? Date.parse(n.date) : NaN));
      nodes.forEach((n, i) => { if (isNaN(born[i])) { const ds = adj[i].map((j) => born[j]).filter((v) => !isNaN(v)); born[i] = ds.length ? Math.min(...ds) : 0; } });
      const tMin = Math.min(...born.filter((v) => v > 0)), tMax = Math.max(...born);

      // ---- three
      const renderer = makeRenderer(canvas, { antialias: true });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      const uniforms = { uPx: { value: dpr * 1.0 }, uTime: { value: 0 }, uThink: { value: 0 } };

      const pos = new Float32Array(N * 3);
      const aColor = new Float32Array(N * 3), aSize = new Float32Array(N), aAlpha = new Float32Array(N), aFlag = new Float32Array(N);
      const tmpC = new THREE.Color();
      const baseSize = (n: GNode) => (n.kind === 'entity' ? 12 : n.priority === 'high' ? 28 : n.priority === 'low' ? 18 : 22);
      nodes.forEach((n, i) => {
        tmpC.setHex(n.kind === 'entity' ? 0xd9dee6 : CLUSTER_HEX[n.cluster] ?? 0xe8e3d6);
        aColor.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
        aSize[i] = baseSize(n) * 0.9;
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(aAlpha, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aFlag', new THREE.BufferAttribute(aFlag, 1).setUsage(THREE.DynamicDrawUsage));
      const points = new THREE.Points(geo, makePointMaterial(uniforms));
      points.frustumCulled = false; points.renderOrder = 5;
      scene.add(points);

      const lineMat = (opacity: number, vertexColors = false) => new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity, vertexColors, depthWrite: false, depthTest: false });
      const chalk = new THREE.Color(0xece9e1);

      // axes with ticks and arrowheads
      const axisPts: number[] = [];
      const R = 5;
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      axes.forEach((a, k) => {
        const v = new THREE.Vector3(...(a as [number, number, number]));
        axisPts.push(...v.clone().multiplyScalar(-R), ...v.clone().multiplyScalar(R));
        const side = new THREE.Vector3(...(axes[(k + 1) % 3] as [number, number, number]));
        const tip = v.clone().multiplyScalar(R);
        [1, -1].forEach((s) => axisPts.push(...tip, ...tip.clone().addScaledVector(v, -0.35).addScaledVector(side, 0.14 * s)));
        for (let t = -4; t <= 4; t++) if (t) {
          const c = v.clone().multiplyScalar(t);
          axisPts.push(...c.clone().addScaledVector(side, -0.07), ...c.clone().addScaledVector(side, 0.07));
        }
      });
      const axesGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(axisPts, 3));
      const axesObj = new THREE.LineSegments(axesGeo, lineMat(0.55));
      axesObj.material.color.copy(chalk);
      // floor grid
      const gridPts: number[] = [];
      for (let i = -5; i <= 5; i++) gridPts.push(-5, FLOOR, i, 5, FLOOR, i, i, FLOOR, -5, i, FLOOR, 5);
      const gridObj = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3)), lineMat(0.13));
      gridObj.material.color.copy(chalk);
      // drop lines + floor shadows
      const dropPos = new Float32Array(N * 6), dropCol = new Float32Array(N * 6);
      nodes.forEach((n, i) => { for (let k = 0; k < 2; k++) dropCol.set([aColor[i * 3], aColor[i * 3 + 1], aColor[i * 3 + 2]], i * 6 + k * 3); });
      const dropGeo = new THREE.BufferGeometry();
      dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3).setUsage(THREE.DynamicDrawUsage));
      dropGeo.setAttribute('color', new THREE.BufferAttribute(dropCol, 3));
      const dropObj = new THREE.LineSegments(dropGeo, lineMat(0.3, true));
      const shadowPos = new Float32Array(N * 3);
      const shadowGeo = new THREE.BufferGeometry();
      shadowGeo.setAttribute('position', new THREE.BufferAttribute(shadowPos, 3).setUsage(THREE.DynamicDrawUsage));
      shadowGeo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
      shadowGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N).fill(7), 1));
      const shadowAlpha = new Float32Array(N);
      shadowGeo.setAttribute('aAlpha', new THREE.BufferAttribute(shadowAlpha, 1).setUsage(THREE.DynamicDrawUsage));
      shadowGeo.setAttribute('aFlag', new THREE.BufferAttribute(new Float32Array(N), 1));
      const shadowObj = new THREE.Points(shadowGeo, makePointMaterial({ uPx: { value: dpr }, uTime: uniforms.uTime, uThink: { value: 0 } }));
      shadowObj.frustumCulled = false;
      const vecGroup = new THREE.Group();
      vecGroup.add(gridObj, axesObj, dropObj, shadowObj);
      scene.add(vecGroup);

      // knowledge graph edges
      const edgePos = new Float32Array(edges.length * 6);
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3).setUsage(THREE.DynamicDrawUsage));
      const edgeObj = new THREE.LineSegments(edgeGeo, lineMat(0.0));
      edgeObj.material.color.setHex(0x5cd0b3);
      edgeObj.frustumCulled = false;
      scene.add(edgeObj);

      // query overlays
      const hot = new THREE.Color(0xf7d96f);
      const dynLines = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat(1));
      dynLines.material.color.copy(hot);
      const dynCap = Math.max(40, edges.length + nodes.length) * 2;
      const dynPos = new Float32Array(dynCap * 3);
      dynLines.geometry.setAttribute('position', new THREE.BufferAttribute(dynPos, 3).setUsage(THREE.DynamicDrawUsage));
      dynLines.geometry.setDrawRange(0, 0);
      dynLines.frustumCulled = false; dynLines.renderOrder = 4;
      scene.add(dynLines);
      const arrowCone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 14), new THREE.MeshBasicMaterial({ color: hot, depthTest: false, transparent: true }));
      arrowCone.visible = false; arrowCone.renderOrder = 4; scene.add(arrowCone);
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ color: hot, transparent: true, opacity: 0.045, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i < 72; i++) ringPts.push(new THREE.Vector3(Math.cos((i / 72) * Math.PI * 2), Math.sin((i / 72) * Math.PI * 2), 0));
      const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      const ringMat = new THREE.LineBasicMaterial({ color: hot, transparent: true, opacity: 0.5, depthTest: false });
      [new THREE.Euler(0, 0, 0), new THREE.Euler(Math.PI / 2, 0, 0), new THREE.Euler(0, Math.PI / 2, 0)].forEach((e) => { const r = new THREE.LineLoop(ringGeo, ringMat); r.rotation.copy(e); bubble.add(r); });
      bubble.visible = false; bubble.renderOrder = 3; scene.add(bubble);
      const qGeo = new THREE.BufferGeometry();
      qGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3).setUsage(THREE.DynamicDrawUsage));
      qGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array([hot.r, hot.g, hot.b]), 3));
      qGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array([22]), 1));
      qGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array([1]), 1).setUsage(THREE.DynamicDrawUsage));
      qGeo.setAttribute('aFlag', new THREE.BufferAttribute(new Float32Array([3]), 1));
      const qPoint = new THREE.Points(qGeo, makePointMaterial(uniforms));
      qPoint.visible = false; qPoint.frustumCulled = false; qPoint.renderOrder = 6; scene.add(qPoint);

      // ---- labels
      const labels: Label[] = [];
      const addLabel = (text: string, kind: Label['kind'], p: THREE.Vector3, prio: number, cls = '', idx?: number, dy = -14): Label => {
        const el = document.createElement('span');
        el.className = `ml ml-${kind} ${cls}`.trim();
        el.textContent = text;
        labelsEl.appendChild(el);
        const l: Label = { el, p, prio, base: 0, cur: 0, w: 0, h: 0, kind, idx, dy };
        labels.push(l);
        l.w = el.offsetWidth || text.length * 7; l.h = kind === 'cluster' ? 22 : 16;
        return l;
      };
      const nodePos = nodes.map((_, i) => new THREE.Vector3());
      const prioOf = (n: GNode) => (n.kind === 'entity' ? 1 : n.priority === 'high' ? 6 : n.priority === 'low' ? 3 : 4.5);
      const short = (t: string) => (t.length > 30 ? t.slice(0, 28).trimEnd() + '...' : t);
      const nodeLabels = nodes.map((n, i) => addLabel(short(n.title), n.kind === 'entity' ? 'entity' : 'node', nodePos[i], prioOf(n), n.kind === 'node' ? `c-${n.cluster}` : '', i));
      const clusterKeys = Object.keys(CLUSTER_LABEL).filter((k) => nodes.some((n) => n.kind === 'node' && n.cluster === k));
      const clusterPos = clusterKeys.map(() => new THREE.Vector3());
      const clusterLabels = clusterKeys.map((k, i) => addLabel(CLUSTER_LABEL[k], 'cluster', clusterPos[i], 10, `c-${k}`));
      const axisLabels = [['dimension 1', 5.3, 0, 0], ['dimension 2', 0, 5.3, 0], ['dimension 3', 0, 0, 5.3]].map(([t, x, y, z]) => addLabel(t as string, 'axis', new THREE.Vector3(x as number, y as number, z as number), 2, '', undefined, 0));
      const queryLabel = addLabel('your question', 'query', new THREE.Vector3(), 20, '', undefined, -16);

      // ---- state
      type St = { mode: MapMode; m: number; mT: number; theta: number; thetaT: number; phi: number; phiT: number; zoom: number; zoomT: number; tgt: THREE.Vector3; tgtT: THREE.Vector3 };
      const st: St = { mode: 'vector', m: 0, mT: 0, theta: 0.65, thetaT: 0.65, phi: 1.12, phiT: 1.12, zoom: 1, zoomT: 1, tgt: new THREE.Vector3(), tgtT: new THREE.Vector3() };
      let fitR = 11.5, fitBase = 11.5, w = 1, h = 1;
      let hover = -1, selected = -1, thinking = false;
      // reduced motion renders on demand: every input/event kicks a short burst of frames, then the loop idles
      let visible = true, hidden = document.hidden, last = performance.now(), tSec = 0;
      let burst = 0, rafId = 0, frameFn: ((now: number) => void) | null = null;
      function kick(n = 40) {
        if (!reduced) return;
        burst = Math.max(burst, n);
        if (!rafId && visible && !hidden && frameFn) { last = performance.now() - 16; rafId = requestAnimationFrame(tick); }
      }
      function tick(now: number) {
        rafId = 0;
        frameFn!(now);
        if (--burst > 0 || replay) rafId = requestAnimationFrame(tick);
      }
      let idleT = 0, active = false, dragging = false, hintShown = 0;
      let cutoff = 1; // 0..1 of the replay-by-date window; 1 shows everything
      let replay = 0;
      const nodeA = new Float32Array(N).fill(1);
      const scr = nodes.map(() => ({ x: 0, y: 0, z: 0, vis: false }));
      type Q = { t: number; mode: MapMode; qp: THREE.Vector3; hits: { i: number; score: number }[]; edges: { a: number; b: number; rel: string; hop: number; t0: number; label: Label }[]; links: { i: number; t0: number; label: Label }[]; R: number; hitSet: Set<number>; touched: Set<number> } | null;
      let query: Q = null;
      const tmpV = new THREE.Vector3();

      function setMode(mode: MapMode) {
        st.mode = mode; st.mT = mode === 'graph' ? 1 : 0;
        badge.textContent = mode === 'graph' ? 'knowledge graph · follow the connections' : 'embedding space · nearest by meaning';
        root.dataset.mode = mode;
        root.querySelectorAll<HTMLButtonElement>('[data-set-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setMode === mode)));
        if (reduced) st.m = st.mT;
        if (query && query.mode !== mode) clearQuery();
      }
      function clearQuery() {
        if (!query && !thinking) return;
        query?.edges.forEach((e) => e.label.el.remove());
        query?.links.forEach((e) => e.label.el.remove());
        [...labels].forEach((l) => { if (l.kind === 'score' || l.kind === 'rel') { l.el.remove(); labels.splice(labels.indexOf(l), 1); } });
        query = null; thinking = false; uniforms.uThink.value = 0;
        queryLabel.base = 0; qPoint.visible = false; bubble.visible = false; arrowCone.visible = false; dynLines.geometry.setDrawRange(0, 0);
        aFlag.forEach((_, i) => { aFlag[i] = i === selected ? 2 : 0; });
        st.tgtT.copy(selected >= 0 ? nodePos[selected].clone().multiplyScalar(0.5) : tmpV.set(0, 0, 0));
        status.textContent = '';
      }
      function onQuery(d: MapQueryDetail) {
        if (d.phase === 'start') {
          clearQuery(); thinking = true; if (d.mode && d.mode !== st.mode) setMode(d.mode);
          status.textContent = 'Searching the map';
          return;
        }
        const done = d as MapQueryDone;
        if (done.mode && done.mode !== st.mode) setMode(done.mode);
        clearQuery();
        thinking = false; uniforms.uThink.value = 0;
        const hits = (done.hits || []).map((h) => ({ i: idxOf.get(h.id) ?? -1, score: h.score })).filter((h) => h.i >= 0);
        const hitSet = new Set(hits.map((h) => h.i));
        const q: NonNullable<Q> = { t: 0, mode: st.mode, qp: new THREE.Vector3(), hits, edges: [], links: [], R: 1, hitSet, touched: new Set() };
        if (st.mode === 'vector') {
          if (done.queryPoint) q.qp.copy(toMap(done.queryPoint));
          else { hits.forEach((h) => q.qp.add(tmpV.fromArray(vec, h.i * 3))); q.qp.multiplyScalar(1 / Math.max(1, hits.length)).multiplyScalar(0.9); }
          q.R = Math.min(3.6, Math.max(0.9, ...hits.map((h) => q.qp.distanceTo(tmpV.fromArray(vec, h.i * 3)))) * 1.08);
          hits.forEach((h, k) => {
            const lab = addLabel(h.score.toFixed(2), 'score', new THREE.Vector3(), 15, '', undefined, -4);
            q.links.push({ i: h.i, t0: 1.25 + k * 0.2, label: lab });
          });
          queryLabel.el.textContent = done.query ? `“${done.query.length > 38 ? done.query.slice(0, 36) + '…' : done.query}”` : 'your question';
          queryLabel.w = queryLabel.el.offsetWidth || queryLabel.el.textContent!.length * 7; // the text just changed
          queryLabel.base = 1;
          st.tgtT.copy(q.qp).multiplyScalar(0.45);
        } else {
          const perHop: Record<number, number> = {};
          (done.edges || []).forEach((e) => {
            const a = idxOf.get(e.from), b = idxOf.get(e.to);
            if (a === undefined || b === undefined) return;
            const hop = e.hop ?? 1; const k = (perHop[hop] = (perHop[hop] ?? 0) + 1) - 1;
            const lab = addLabel(e.rel.replace(/-/g, ' '), 'rel', new THREE.Vector3(), 14 - (hop - 1) * 0.8 - k * 0.05, '', undefined, -2);
            q.edges.push({ a, b, rel: e.rel, hop, t0: 0.3 + (hop - 1) * 0.9 + k * 0.16, label: lab });
          });
          const c = new THREE.Vector3(); let k = 0;
          hits.forEach((h) => { c.add(nodePos[h.i]); k++; }); if (k) st.tgtT.copy(c.multiplyScalar(0.4 / k));
        }
        for (let i = 0; i < N; i++) aFlag[i] = hitSet.has(i) ? 3 : i === selected ? 2 : 4;
        query = q;
        status.textContent = `${hits.length} closest ${hits.length === 1 ? 'match' : 'matches'}: ${hits.map((h) => nodes[h.i].title).join(', ')}`;
      }

      // ---- events from the bot panel
      on(window, 'map:mode', (e: CustomEvent) => { const m = e.detail?.mode; if (m === 'vector' || m === 'graph') setMode(m); });
      on(window, 'map:query', (e: CustomEvent) => e.detail && onQuery(e.detail));
      on(window, 'map:clear', () => { clearQuery(); closeCard(); });

      // ---- UI: card + tooltip
      function openCard(i: number) {
        const n = nodes[i];
        card.hidden = false;
        card.style.setProperty('--c', '#' + new THREE.Color(n.kind === 'entity' ? 0xd9dee6 : CLUSTER_HEX[n.cluster]).getHexString());
        card.querySelector('.card-kicker')!.textContent = n.kind === 'entity' ? 'Graph entity' : CLUSTER_LABEL[n.cluster] ?? n.cluster;
        card.querySelector('.card-title')!.textContent = n.title;
        const near = [...new Set(adj[i])].map((j) => nodes[j]).filter((x) => x.kind === 'node').slice(0, 4);
        card.querySelector('.card-body')!.textContent = n.summary ? n.summary : near.length ? `Connected to ${near.map((x) => x.title).join(', ')}.` : 'A shared idea or tool that several pieces of work point at.';
        const a = card.querySelector<HTMLAnchorElement>('.card-open')!;
        if (n.kind === 'node' && n.url) { a.hidden = false; a.href = n.url; a.setAttribute('aria-label', `Open ${n.title}`); } else a.hidden = true;
      }
      function closeCard() { card.hidden = true; if (selected >= 0) { aFlag[selected] = 0; selected = -1; st.tgtT.set(0, 0, 0); } }
      function select(i: number) {
        if (selected >= 0 && !query) aFlag[selected] = 0;
        selected = i;
        if (!query) aFlag[i] = 2;
        openCard(i); idleT = 0;
        st.tgtT.copy(nodePos[i]).multiplyScalar(0.5);
        emit('map:select', { id: nodes[i].id });
      }
      card.querySelector('.card-close')!.addEventListener('click', () => closeCard());

      // ---- camera + input
      const cam = () => {
        const r = fitR * st.zoom;
        const sp = Math.sin(st.phi);
        camera.position.set(st.tgt.x + r * sp * Math.sin(st.theta), st.tgt.y + r * Math.cos(st.phi), st.tgt.z + r * sp * Math.cos(st.theta));
        camera.lookAt(st.tgt);
      };
      const resetView = () => { st.thetaT = 0.65; st.phiT = 1.12; st.zoomT = 1; st.tgtT.set(0, 0, 0); if (reduced) { st.theta = st.thetaT; st.phi = st.phiT; st.zoom = 1; st.tgt.set(0, 0, 0); } closeCard(); clearQuery(); idleT = 0; };
      const zoomBy = (k: number) => { st.zoomT = Math.min(1.7, Math.max(0.35, st.zoomT * k)); idleT = 0; if (reduced) st.zoom = st.zoomT; };
      root.querySelector('[data-zoom="in"]')!.addEventListener('click', () => zoomBy(0.78));
      root.querySelector('[data-zoom="out"]')!.addEventListener('click', () => zoomBy(1.28));
      root.querySelector('[data-zoom="reset"]')!.addEventListener('click', resetView);
      root.querySelectorAll<HTMLButtonElement>('[data-set-mode]').forEach((b) => b.addEventListener('click', () => { const m = b.dataset.setMode as MapMode; setMode(m); emit('map:mode', { mode: m, source: 'map' }); }));
      const replayBtn = root.querySelector<HTMLButtonElement>('[data-replay]');
      replayBtn?.addEventListener('click', () => { replay = 1; cutoff = 0; replayBtn.setAttribute('aria-pressed', 'true'); });

      const pointers = new Map<number, { x: number; y: number }>();
      let downAt = { x: 0, y: 0, t: 0 }, pinchD = 0, moved = 0;
      const rectOf = () => canvas.getBoundingClientRect();
      on(canvas, 'pointerdown', (e: PointerEvent) => {
        canvas.setPointerCapture?.(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        active = true; dragging = true; idleT = 0; hint.classList.remove('on');
        if (pointers.size === 1) { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; }
        if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
        root.classList.add('is-active');
      });
      on(canvas, 'pointermove', (e: PointerEvent) => {
        const p = pointers.get(e.pointerId);
        if (p) {
          const dx = e.clientX - p.x, dy = e.clientY - p.y;
          p.x = e.clientX; p.y = e.clientY;
          if (pointers.size === 1) {
            moved += Math.abs(dx) + Math.abs(dy);
            st.thetaT -= dx * 0.0065; st.phiT = Math.min(Math.PI - 0.25, Math.max(0.25, st.phiT - dy * 0.0055));
            if (reduced) { st.theta = st.thetaT; st.phi = st.phiT; }
          } else if (pointers.size === 2) {
            const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinchD) zoomBy(pinchD / d); pinchD = d; moved += 10;
          }
          idleT = 0;
        } else if (e.pointerType === 'mouse') {
          const r = rectOf(); pointerXY.x = e.clientX - r.left; pointerXY.y = e.clientY - r.top; pointerXY.in = true;
        }
      });
      const endPtr = (e: PointerEvent) => {
        const had = pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchD = 0;
        if (!pointers.size) dragging = false;
        if (had && e.type === 'pointerup' && moved < 6 && performance.now() - downAt.t < 500) {
          const r = rectOf();
          const i = pick(e.clientX - r.left, e.clientY - r.top, coarse ? 26 : 16);
          if (i >= 0) select(i); else if (selected >= 0) closeCard();
        }
      };
      on(canvas, 'pointerup', endPtr); on(canvas, 'pointercancel', endPtr);
      const pointerXY = { x: 0, y: 0, in: false };
      on(canvas, 'pointerleave', () => { pointerXY.in = false; active = false; hover = -1; root.classList.remove('is-active'); hint.classList.remove('on'); });
      on(canvas, 'pointerenter', (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && !active && !hintShown) { hint.classList.add('on'); hintShown = 1; setTimeout(() => hint.classList.remove('on'), 3200); }
      });
      on(canvas, 'wheel', (e: WheelEvent) => {
        if (active || e.ctrlKey || e.metaKey) { e.preventDefault(); zoomBy(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0012))); }
        else { hint.classList.add('on'); clearTimeout(hintTimer); hintTimer = window.setTimeout(() => hint.classList.remove('on'), 1800); }
      }, { passive: false });
      let hintTimer = 0;
      on(canvas, 'focus', () => { active = true; root.classList.add('is-active'); });
      on(canvas, 'blur', () => { active = false; root.classList.remove('is-active'); });
      on(canvas, 'keydown', (e: KeyboardEvent) => {
        const k = e.key; idleT = 0;
        if (k === 'ArrowLeft') st.thetaT -= 0.18; else if (k === 'ArrowRight') st.thetaT += 0.18;
        else if (k === 'ArrowUp') st.phiT = Math.max(0.25, st.phiT - 0.14); else if (k === 'ArrowDown') st.phiT = Math.min(Math.PI - 0.25, st.phiT + 0.14);
        else if (k === '+' || k === '=') zoomBy(0.8); else if (k === '-' || k === '_') zoomBy(1.25);
        else if (k === '0' || k === 'Home') resetView(); else if (k === 'Escape') { closeCard(); clearQuery(); canvas.blur(); }
        else return;
        e.preventDefault();
      });

      function pick(x: number, y: number, maxD: number) {
        let best = -1, bd = maxD;
        for (let i = 0; i < N; i++) {
          const s = scr[i]; if (!s.vis || nodeA[i] < 0.5 || (query && aFlag[i] === 4 && !labels[i].cur)) continue;
          const d = Math.hypot(s.x - x, s.y - y) - aSize[i] * 0.12;
          if (d < bd) { bd = d; best = i; }
        }
        return best;
      }

      // ---- sizing
      const resize = () => {
        const r = stage.getBoundingClientRect(); w = Math.max(50, r.width); h = Math.max(50, r.height);
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
        fitBase = 12.4 * Math.max(1, Math.pow(1.3 / camera.aspect, 0.9)); fitR = fitBase * (1 + (graFit - 1) * (st.m * st.m * (3 - 2 * st.m)));
        kick();
        uniforms.uPx.value = dpr * Math.min(1.25, Math.max(0.7, h / 560));
      };
      const ro = new ResizeObserver(resize); ro.observe(stage); resize();
      labels.forEach((l) => { l.w = l.el.offsetWidth || l.el.textContent!.length * 7; l.h = l.kind === 'cluster' ? 22 : 16; });

      // ---- frame
      const ease = (x: number) => x * x * (3 - 2 * x);
      const boxes: number[][] = [];
      const order: number[] = [];
      function frame(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000); last = now; tSec += dt; uniforms.uTime.value = tSec;
        // morph + camera smoothing
        st.m = reduced ? st.mT : damp(st.m, st.mT, 2.6, dt); if (Math.abs(st.m - st.mT) < 0.0005) st.m = st.mT;
        const me = ease(st.m);
        fitR = fitBase * (1 + (graFit - 1) * me);
        idleT += dt;
        if (!reduced && !dragging && hover < 0 && idleT > 3.5 && !query && selected < 0 && !thinking) st.thetaT += dt * 0.07;
        const kk = reduced ? 100 : 7;
        st.theta = damp(st.theta, st.thetaT, kk, dt); st.phi = damp(st.phi, st.phiT, kk, dt); st.zoom = damp(st.zoom, st.zoomT, kk, dt);
        st.tgt.x = damp(st.tgt.x, st.tgtT.x, 4, dt); st.tgt.y = damp(st.tgt.y, st.tgtT.y, 4, dt); st.tgt.z = damp(st.tgt.z, st.tgtT.z, 4, dt);
        cam(); camera.updateMatrixWorld();

        // replay-by-date
        if (replay) { cutoff = Math.min(1, cutoff + dt / 7); if (cutoff >= 1) { replay = 0; replayBtn?.setAttribute('aria-pressed', 'false'); } }
        const cutT = tMin + (tMax - tMin) * cutoff;

        for (let i = 0; i < N; i++) {
          const o = i * 3;
          pos[o] = vec[o] + (gra[o] - vec[o]) * me; pos[o + 1] = vec[o + 1] + (gra[o + 1] - vec[o + 1]) * me; pos[o + 2] = vec[o + 2] + (gra[o + 2] - vec[o + 2]) * me;
          nodePos[i].set(pos[o], pos[o + 1], pos[o + 2]);
          const isEnt = nodes[i].kind === 'entity';
          const bornA = cutoff >= 1 ? 1 : smooth(0, 1, (cutT - born[i]) / ((tMax - tMin) * 0.06) + 0.0);
          const target = (isEnt ? smooth(0.25, 0.9, st.m) * 0.75 : 1) * bornA;
          nodeA[i] = target; aAlpha[i] += (target - aAlpha[i]) * Math.min(1, dt * 8);
          aSize[i] = baseSize(nodes[i]) * (isEnt ? 0.9 : 0.9) * (1 + (i === selected ? 0.2 : 0));
          const bi = i * 6; dropPos[bi] = pos[o]; dropPos[bi + 1] = pos[o + 1]; dropPos[bi + 2] = pos[o + 2]; dropPos[bi + 3] = pos[o]; dropPos[bi + 4] = FLOOR; dropPos[bi + 5] = pos[o + 2];
          shadowPos[o] = pos[o]; shadowPos[o + 1] = FLOOR; shadowPos[o + 2] = pos[o + 2]; shadowAlpha[i] = aAlpha[i] * (isEnt ? 0 : 0.55);
        }
        if (hover >= 0 && !(query && aFlag[hover] >= 3)) { /* hover flag handled below */ }
        for (let i = 0; i < N; i++) if (aFlag[i] === 1) aFlag[i] = 0;
        if (hover >= 0 && aFlag[hover] === 0) aFlag[hover] = 1;
        geo.attributes.position.needsUpdate = true; geo.attributes.aAlpha.needsUpdate = true; geo.attributes.aSize.needsUpdate = true; geo.attributes.aFlag.needsUpdate = true;
        dropGeo.attributes.position.needsUpdate = true; shadowGeo.attributes.position.needsUpdate = true; shadowGeo.attributes.aAlpha.needsUpdate = true;
        const vecA = 1 - smooth(0, 0.55, st.m);
        vecGroup.visible = vecA > 0.01;
        (axesObj.material as THREE.LineBasicMaterial).opacity = 0.55 * vecA; (gridObj.material as THREE.LineBasicMaterial).opacity = 0.13 * vecA; (dropObj.material as THREE.LineBasicMaterial).opacity = 0.3 * vecA;
        (shadowObj.material as THREE.ShaderMaterial).uniforms.uThink.value = 0;
        const graA = smooth(0.45, 1, st.m);
        edgeObj.visible = graA > 0.01; (edgeObj.material as THREE.LineBasicMaterial).opacity = 0.5 * graA * (query && query.mode === 'graph' ? 0.5 : 1);
        for (let e = 0; e < edges.length; e++) {
          const a = idxOf.get(edges[e].from)! * 3, b = idxOf.get(edges[e].to)! * 3;
          edgePos[e * 6] = pos[a]; edgePos[e * 6 + 1] = pos[a + 1]; edgePos[e * 6 + 2] = pos[a + 2]; edgePos[e * 6 + 3] = pos[b]; edgePos[e * 6 + 4] = pos[b + 1]; edgePos[e * 6 + 5] = pos[b + 2];
        }
        edgeGeo.attributes.position.needsUpdate = true;
        uniforms.uThink.value = thinking ? Math.min(1, uniforms.uThink.value + dt * 4) : 0;

        // query animation
        let dyn = 0;
        if (query) {
          const q = query; q.t += dt; const t = q.t;
          if (q.mode === 'vector') {
            const g = reduced ? 1 : Math.min(1, t / 0.8);
            const ge = 1 - Math.pow(1 - g, 3);
            const end = tmpV.copy(q.qp).multiplyScalar(ge);
            const dir = q.qp.clone().normalize(); const len = q.qp.length();
            const shaftEnd = end.clone().addScaledVector(dir, -Math.min(0.34, len * ge));
            dynPos.set([0, 0, 0, shaftEnd.x, shaftEnd.y, shaftEnd.z], 0); dyn = 2;
            arrowCone.visible = len > 0.05; arrowCone.position.copy(end).addScaledVector(dir, -0.17);
            arrowCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
            qPoint.visible = t > 0.7 || reduced; (qGeo.attributes.position as THREE.BufferAttribute).setXYZ(0, q.qp.x, q.qp.y, q.qp.z); qGeo.attributes.position.needsUpdate = true;
            queryLabel.p.copy(q.qp);
            const bt = reduced ? 1 : smooth(0.8, 1.6, t);
            bubble.visible = bt > 0.01; bubble.position.copy(q.qp); bubble.scale.setScalar(Math.max(0.001, q.R * bt));
            q.links.forEach((l) => {
              const f = reduced ? 1 : smooth(l.t0, l.t0 + 0.5, t);
              if (f > 0.001) {
                const p = nodePos[l.i]; tmpV.copy(q.qp).lerp(p, f);
                dynPos.set([q.qp.x, q.qp.y, q.qp.z, tmpV.x, tmpV.y, tmpV.z], dyn * 3); dyn += 2;
              }
              l.label.p.copy(q.qp).lerp(nodePos[l.i], 0.5); l.label.base = f > 0.95 ? 1 : 0;
            });
          } else {
            q.edges.forEach((e) => {
              const f = reduced ? 1 : smooth(e.t0, e.t0 + 0.55, t);
              if (f > 0.001 && dyn < dynCap - 2) {
                const A = nodePos[e.a], B = nodePos[e.b]; tmpV.copy(A).lerp(B, f);
                dynPos.set([A.x, A.y, A.z, tmpV.x, tmpV.y, tmpV.z], dyn * 3); dyn += 2;
                if (f > 0.98) { q.touched.add(e.a); q.touched.add(e.b); }
              }
              e.label.p.copy(nodePos[e.a]).lerp(nodePos[e.b], 0.5); e.label.base = f > 0.98 ? 1 : 0;
            });
            q.touched.forEach((i) => { if (aFlag[i] !== 2 && aFlag[i] < 3) aFlag[i] = 3; });
            const hid = q.edges.length ? 0 : 1; if (hid) qPoint.visible = false;
          }
          dynLines.geometry.setDrawRange(0, dyn); dynLines.geometry.attributes.position.needsUpdate = true;
        }
        dynLines.visible = dyn > 0;

        // projection for labels / hover
        const half = h / 2, halfW = w / 2;
        for (let i = 0; i < N; i++) {
          tmpV.copy(nodePos[i]).project(camera);
          scr[i].x = tmpV.x * halfW + halfW; scr[i].y = -tmpV.y * half + half; scr[i].z = tmpV.z; scr[i].vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.05 && Math.abs(tmpV.y) < 1.05;
        }
        // cluster label anchors (centroid of nodes, nudged up)
        clusterKeys.forEach((k, ci) => {
          let c = 0; clusterPos[ci].set(0, 0, 0);
          nodes.forEach((n, i) => { if (n.kind === 'node' && n.cluster === k) { clusterPos[ci].add(nodePos[i]); c++; } });
          if (c) clusterPos[ci].multiplyScalar(1 / c); clusterPos[ci].y += 1.5;
        });
        // label bases
        const showEntities = st.m > 0.6;
        nodeLabels.forEach((l, i) => {
          const n = nodes[i];
          let b = n.kind === 'entity' ? (showEntities ? 0.75 : 0) : 1;
          if (n.kind === 'entity' && query?.mode === 'graph' && !query.touched.has(i)) b *= 0.5;
          if (query && aFlag[i] === 4) b *= 0.3;
          if (i === hover || i === selected) b = 1;
          l.base = b * Math.min(1, nodeA[i] * 1.4);
          l.prio = i === selected ? 30 : i === hover ? 29 : query && aFlag[i] >= 3 ? 12 : prioOf(n);
        });
        clusterLabels.forEach((l) => { l.base = (1 - smooth(0, 0.4, st.m)) * (query ? 0.45 : 0.9); });
        axisLabels.forEach((l) => { l.base = (1 - smooth(0, 0.4, st.m)) * 0.7; });
        // project all labels, run collision
        for (const l of labels) {
          if (l.kind === 'node' || l.kind === 'entity') { const s = scr[l.idx!]; (l as any)._x = s.x; (l as any)._y = s.y; (l as any)._z = s.z; (l as any)._d = camera.position.distanceTo(nodePos[l.idx!]); (l as any)._v = s.vis; }
          else { tmpV.copy(l.p).project(camera); (l as any)._x = tmpV.x * halfW + halfW; (l as any)._y = -tmpV.y * half + half; (l as any)._z = tmpV.z; (l as any)._d = camera.position.distanceTo(l.p); (l as any)._v = tmpV.z < 1; }
        }
        order.length = 0; for (let i = 0; i < labels.length; i++) order.push(i);
        order.sort((a, b) => labels[b].prio - labels[a].prio);
        boxes.length = 0;
        const pad = 4;
        for (const oi of order) {
          const l = labels[oi]; const L = l as any;
          let target = l.base;
          const isNode = l.kind === 'node' || l.kind === 'entity';
          const nodeOff = isNode ? aSize[l.idx!] * 0.06 : 0;
          if (target > 0.02 && L._v) {
            const collides = l.kind !== 'query' && l.prio < 29;
            const nudges = l.kind === 'score' || l.kind === 'rel' ? [0, -15, 15, -30, 30] : [0];
            let placed = false;
            for (const ny of nudges) {
              // keep the whole label inside the stage so edge labels are never clipped
              const x0 = Math.min(w - l.w - pad, Math.max(pad, L._x - l.w / 2));
              const y0 = Math.min(h - l.h - pad, Math.max(pad, L._y + l.dy + ny - nodeOff - l.h));
              const x1 = x0 + l.w, y1 = y0 + l.h;
              let hit = false;
              if (collides) for (const b of boxes) { if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) { hit = true; break; } }
              if (!hit) { boxes.push([x0 - 3, y0 - 2, x1 + 3, y1 + 2]); L._x0 = x0; L._y0 = y0; placed = true; break; }
            }
            if (!placed) target = 0;
            target *= Math.max(0.6, Math.min(1, 1 - (L._d - (fitR * st.zoom - 4)) / 9));
          } else target = 0;
          l.cur += (target - l.cur) * Math.min(1, dt * 9);
          if (l.cur < 0.015) { if (l.el.style.opacity !== '0') l.el.style.opacity = '0'; continue; }
          l.el.style.opacity = l.cur.toFixed(2);
          if (L._x0 !== undefined) l.el.style.transform = `translate3d(${L._x0.toFixed(1)}px, ${L._y0.toFixed(1)}px, 0)`;
        }
        // hover
        if (!dragging && pointerXY.in && !coarse) {
          const i = pick(pointerXY.x, pointerXY.y, 16);
          if (i !== hover) { hover = i; canvas.style.cursor = i >= 0 ? 'pointer' : active ? 'grabbing' : 'grab'; showTip(i); }
        } else if (dragging && hover >= 0) { hover = -1; showTip(-1); }
        if (hover >= 0) { tip.style.transform = `translate3d(${Math.min(scr[hover].x + 14, w - tip.offsetWidth - 8)}px, ${Math.max(8, Math.min(scr[hover].y + 14, h - tip.offsetHeight - 8))}px, 0)`; }

        renderer.render(scene, camera);
      }
      function showTip(i: number) {
        if (i < 0) { tip.classList.remove('on'); return; }
        const n = nodes[i];
        tip.querySelector('.tip-k')!.textContent = n.kind === 'entity' ? 'entity' : CLUSTER_LABEL[n.cluster] ?? '';
        (tip.querySelector('.tip-k') as HTMLElement).style.color = '#' + new THREE.Color(n.kind === 'entity' ? 0xd9dee6 : CLUSTER_HEX[n.cluster]).getHexString();
        tip.querySelector('.tip-t')!.textContent = n.title;
        tip.querySelector('.tip-s')!.textContent = n.summary ? (n.summary.length > 120 ? n.summary.slice(0, 118) + '…' : n.summary) : '';
        tip.classList.add('on');
      }

      frameFn = frame;
      const syncLoop = () => {
        if (reduced) { renderer.setAnimationLoop(null); if (visible && !hidden) kick(); return; }
        renderer.setAnimationLoop(visible && !hidden ? frame : null);
      };
      if (reduced) {
        ['pointerdown', 'pointermove', 'pointerup', 'pointerleave', 'wheel', 'keydown', 'click', 'focusin'].forEach((ev) => on(root, ev, () => kick(), { passive: true }));
        ['map:mode', 'map:query', 'map:clear'].forEach((ev) => on(window, ev, () => kick()));
      }
      const vio = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible) last = performance.now(); syncLoop(); }, { rootMargin: '80px' });
      vio.observe(stage);
      on(document, 'visibilitychange', () => { hidden = document.hidden; last = performance.now(); syncLoop(); });
      setMode('vector');
      root.classList.add('is-3d');
      cutoff = 1;
      status.textContent = '';
      syncLoop();
      return () => {
        cancelAnimationFrame(rafId); vio.disconnect(); ro.disconnect();
        disposeScene(scene); disposeRenderer(renderer);
        labelsEl.replaceChildren();
      };
    }

    return () => {
      dead = true;
      cleanups.forEach((c) => c());
      teardown3d?.();
      delete root.dataset.mounted;
    };
  });
}

function buildFallbackList(list: HTMLElement, nodes: GNode[]) {
  list.replaceChildren();
  const groups = new Map<string, GNode[]>();
  nodes.filter((n) => n.kind === 'node').forEach((n) => { (groups.get(n.cluster) ?? groups.set(n.cluster, []).get(n.cluster)!).push(n); });
  groups.forEach((ns, k) => {
    const li = document.createElement('li');
    const h = document.createElement('strong'); h.textContent = CLUSTER_LABEL[k] ?? k; h.style.color = '#' + (CLUSTER_HEX[k] ?? 0xe8e3d6).toString(16).padStart(6, '0');
    const ul = document.createElement('ul');
    ns.forEach((n) => { const l = document.createElement('li'); const a = document.createElement('a'); a.href = n.url; a.textContent = n.title; l.append(a); ul.append(l); });
    li.append(h, ul); list.append(li);
  });
}

/** Small 3D force layout seeded from the embedding layout so the morph reads as the points relaxing. */
function forceLayout(seed: Float32Array, out: Float32Array, N: number, E: number[][], rand: () => number) {
  const p = new Float32Array(seed);
  const v = new Float32Array(N * 3);
  for (let i = 0; i < p.length; i++) p[i] += (rand() - 0.5) * 0.4;
  const iters = 320;
  for (let it = 0; it < iters; it++) {
    const cool = 1 - it / iters;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      let dx = p[i * 3] - p[j * 3], dy = p[i * 3 + 1] - p[j * 3 + 1], dz = p[i * 3 + 2] - p[j * 3 + 2];
      const d2 = dx * dx + dy * dy + dz * dz + 0.05; const f = 1.6 / d2 / Math.sqrt(d2);
      dx *= f; dy *= f; dz *= f;
      v[i * 3] += dx; v[i * 3 + 1] += dy; v[i * 3 + 2] += dz; v[j * 3] -= dx; v[j * 3 + 1] -= dy; v[j * 3 + 2] -= dz;
    }
    for (const [a, b] of E) {
      const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4; const f = 0.05 * (d - 1.7) / d;
      v[a * 3] += dx * f; v[a * 3 + 1] += dy * f; v[a * 3 + 2] += dz * f; v[b * 3] -= dx * f; v[b * 3 + 1] -= dy * f; v[b * 3 + 2] -= dz * f;
    }
    for (let i = 0; i < N * 3; i++) { v[i] -= p[i] * 0.012; p[i] += Math.max(-0.4, Math.min(0.4, v[i] * 0.5 * cool)); v[i] *= 0.6; }
  }
  // normalise to radius ~4.4 and centre
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < N; i++) { cx += p[i * 3]; cy += p[i * 3 + 1]; cz += p[i * 3 + 2]; }
  cx /= N; cy /= N; cz /= N;
  let mx = 0;
  for (let i = 0; i < N; i++) { p[i * 3] -= cx; p[i * 3 + 1] -= cy; p[i * 3 + 2] -= cz; mx = Math.max(mx, Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); }
  const k = 4.4 / (mx || 1);
  for (let i = 0; i < p.length; i++) out[i] = p[i] * k;
}
