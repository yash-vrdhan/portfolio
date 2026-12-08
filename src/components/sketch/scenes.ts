import { Chalk, COL } from '../../scripts/sketch/chalk';

export interface Scene { svg: string; caption: string; label: string; w: number; h: number }
const { ink, yel, blue, teal, red, org, grn, mute } = COL;

function sheetBase(c: Chalk, top: number, fuzzy: boolean) {
  const bottom = c.h - 22;
  // the sheet of paper, with a folded corner
  c.poly([[24, top], [800, top], [836, top + 34], [836, bottom], [24, bottom]], { close: true, w: 2.6 });
  c.poly([[800, top], [800, top + 34], [836, top + 34]], { w: 1.8 });
  const steps: [string, string][] = [['read invoice', 'PDF comes in'], ['extract fields', 'vendor, total, date'], ['validate', 'do the sums match?'], ['post to ERP', 'write one row']];
  const y = top + 78, bw = 156, bh = 64;
  steps.forEach(([t, sub], i) => {
    const x = 56 + i * 198;
    const hot = fuzzy && i === 1;
    c.box(x, y, bw, bh, { c: hot ? yel : ink, w: hot ? 3 : 2.4 });
    c.text(x + bw / 2, y + 38, t, { anchor: 'middle', size: 20 });
    c.text(x + bw / 2, y + bh + 26, sub, { anchor: 'middle', size: 14, c: mute, sans: true });
    if (i < 3) c.arrow(x + bw + 6, y + bh / 2, x + 198 - 6, y + bh / 2);
  });
  return { y, bw, bh };
}

export const scenes: Record<string, () => Scene> = {
  sheet() {
    const c = new Chalk(11, 860, 300);
    c.text(44, 70, 'every path fits on one sheet', { size: 22, c: yel, italic: true });
    sheetBase(c, 86, false);
    c.text(430, 276, 'so it is a workflow, and a workflow is plain code', { anchor: 'middle', size: 18, c: grn, pause: 0.2 });
    return { svg: c.svg('One sheet of paper with four boxes: read invoice, extract fields, validate, post to ERP'), caption: 'If you can draw every path on one sheet, write it as code.', label: 'sheet', w: 860, h: 300 };
  },
  'one-call'() {
    const c = new Chalk(12, 860, 360);
    c.text(44, 44, 'same sheet. one box is fuzzy.', { size: 22, c: ink, italic: true });
    const { y } = sheetBase(c, 110, true);
    const dx = 56 + 198 + 78;
    c.diamond(dx, 70, 96, 62, { c: yel, w: 2.8, pause: 0.2 });
    c.text(dx, 76, 'fuzzy?', { anchor: 'middle', size: 18, c: yel });
    c.line(dx, 102, dx, y - 4, { c: yel, w: 2.4 });
    c.arrow(dx + 54, 62, dx + 150, 40, { c: yel, w: 2 });
    c.text(dx + 158, 44, 'one LLM call,', { size: 19, c: yel });
    c.text(dx + 158, 66, 'only here', { size: 19, c: yel });
    c.text(430, 340, 'everything else stays boring and testable', { anchor: 'middle', size: 18, c: grn, pause: 0.2 });
    return { svg: c.svg('The same sheet with a yellow diamond over extract fields: one LLM call, only here'), caption: 'Add exactly one model call, exactly where the input is fuzzy.', label: 'one-call', w: 860, h: 360 };
  },
  loop() {
    const c = new Chalk(13, 860, 360);
    const cx = 215, cy = 180, R = 112;
    const nodes: [string, number][] = [['plan', -90], ['act', 30], ['observe', 150]];
    const pos = nodes.map(([, a]) => [cx + R * Math.cos((a * Math.PI) / 180), cy + R * Math.sin((a * Math.PI) / 180)] as [number, number]);
    c.text(cx, 30, 'the agent loop', { anchor: 'middle', size: 22, c: teal, italic: true });
    nodes.forEach(([t], i) => {
      const [x, y] = pos[i];
      c.ellipse(x, y, 54, 30, { c: teal, w: 2.6 });
      c.text(x, y + 6, t, { anchor: 'middle', size: 20 });
    });
    c.bow(pos[0][0] + 50, pos[0][1] + 22, pos[1][0] - 12, pos[1][1] - 32, 30, { c: teal });
    c.bow(pos[1][0] - 52, pos[1][1] + 12, pos[2][0] + 52, pos[2][1] + 12, 26, { c: teal });
    c.bow(pos[2][0] - 10, pos[2][1] - 32, pos[0][0] - 50, pos[0][1] + 22, 30, { c: teal });
    c.text(cx, cy + 8, 'goal', { anchor: 'middle', size: 18, c: mute, italic: true });
    // the sheet that cannot be drawn
    c.poly([[500, 70], [820, 70], [820, 300], [500, 300]], { close: true, w: 2, c: mute });
    c.smooth([[530, 250], [570, 120], [610, 230], [650, 110], [690, 200], [730, 150], [770, 215]], { c: ink, w: 2.2 });
    c.text(660, 108, '?', { anchor: 'middle', size: 44, c: yel });
    c.text(660, 330, "can't draw the path in advance?", { anchor: 'middle', size: 19, c: ink, pause: 0.15 });
    c.text(660, 354, 'now it is an agent', { anchor: 'middle', size: 19, c: yel });
    return { svg: c.svg('A plan, act, observe loop, next to a sheet whose path cannot be drawn in advance'), caption: 'Plan, act, observe. Reach for it only when you cannot draw the path in advance.', label: 'loop', w: 860, h: 360 };
  },
  'hnsw-layers'() {
    const c = new Chalk(14, 860, 440);
    const L = [{ y: 70, name: 'layer 2', note: 'few nodes, long hops' }, { y: 190, name: 'layer 1', note: '' }, { y: 320, name: 'layer 0', note: 'everyone, short hops' }];
    const xs0 = [140, 205, 270, 335, 400, 465, 530, 595, 660, 725];
    const yo = [4, -8, 6, -4, 8, -6, 4, -8, 6, -2];
    const l1 = [1, 3, 5, 8], l2 = [1, 5, 8];
    L.forEach((l, i) => {
      c.poly([[100, l.y + 40], [180, l.y - 40], [780, l.y - 40], [700, l.y + 40]], { close: true, w: 2.2, c: i === 2 ? ink : mute });
      c.text(40, l.y + 6, l.name, { size: 17, c: mute, italic: true });
    });
    const P = (layer: number, k: number): [number, number] => [xs0[k] + (2 - layer) * 4 + (layer === 0 ? 0 : 0), L[layer].y + yo[k]];
    const edges = (layer: number, ids: number[]) => ids.slice(0, -1).forEach((id, i) => { const a = P(layer, id), b = P(layer, ids[i + 1]); c.line(a[0], a[1], b[0], b[1], { w: 1.6, c: mute, fast: true }); });
    edges(2, l2); edges(1, l1); edges(0, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    [[0, 2], [2, 4], [3, 5], [6, 8], [5, 7]].forEach(([a, b]) => { const p = P(0, a), q = P(0, b); c.bow(p[0], p[1], q[0], q[1], 14, { w: 1.2, c: mute, head: false, fast: true }); });
    // vertical drops for nodes that exist on several layers
    l2.forEach((k) => { const a = P(2, k), b = P(1, k); c.line(a[0], a[1], b[0], b[1], { w: 1.2, c: mute, fast: true }); });
    l1.forEach((k) => { const a = P(1, k), b = P(0, k); c.line(a[0], a[1], b[0], b[1], { w: 1.2, c: mute, fast: true }); });
    (xs0.map((_, k) => k)).forEach((k) => c.dot(...P(0, k), 5, ink));
    l1.forEach((k) => c.dot(...P(1, k), 6, ink));
    l2.forEach((k) => c.dot(...P(2, k), 7, ink));
    // the search: enter at the top, hop greedily, drop, hop, drop, hop
    const path: [number, number][] = [P(2, 1), P(2, 5), P(1, 5), P(1, 8), P(0, 8), P(0, 7)];
    const q: [number, number] = [P(0, 7)[0] + 18, L[2].y - 30];
    c.wait(0.3);
    for (let i = 0; i < path.length - 1; i++) c.arrow(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], { c: yel, w: 3.4, j: 1 });
    c.text(P(2, 1)[0] - 20, L[0].y - 54, 'entry point', { size: 16, c: yel, anchor: 'start' });
    c.arrow(P(2, 1)[0] - 6, L[0].y - 48, P(2, 1)[0] - 2, L[0].y - 14, { c: yel, w: 1.8 });
    c.text(q[0] + 14, q[1] - 6, 'query', { size: 17, c: grn });
    c.circle(q[0], q[1], 8, { c: grn, w: 2.6 });
    c.text(430, 424, 'start sparse and far, finish dense and close', { anchor: 'middle', size: 19, c: ink });
    return { svg: c.svg('Three stacked layers of a navigable small-world graph with a search path descending from the sparse top layer to the dense bottom layer'), caption: 'HNSW: take long hops on the sparse top layers, then refine on the dense bottom one.', label: 'hnsw-layers', w: 860, h: 440 };
  },
  gossip() {
    const c = new Chalk(15, 860, 380);
    const N: Record<string, [number, number]> = { A: [110, 190], B: [270, 90], C: [270, 290], D: [470, 70], E: [470, 310], F: [650, 190], G: [780, 100], H: [780, 290] };
    const lines: [string, string][] = [['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'E'], ['D', 'F'], ['E', 'F'], ['B', 'C'], ['F', 'G'], ['F', 'H'], ['G', 'H']];
    lines.forEach(([a, b]) => c.line(N[a][0], N[a][1], N[b][0], N[b][1], { c: mute, w: 1.5, fast: true }));
    Object.entries(N).forEach(([k, [x, y]]) => { c.circle(x, y, 20, { c: ink, w: 2.4, fast: true }); c.text(x, y + 6, k, { anchor: 'middle', size: 18 }); });
    c.text(110, 238, 'sender', { anchor: 'middle', size: 15, c: mute, italic: true });
    c.wait(0.3);
    const hop = (a: string, b: string, ttl: number, col = yel) => {
      const [x1, y1] = N[a], [x2, y2] = N[b];
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
      c.arrow(x1 + (dx / L) * 24, y1 + (dy / L) * 24, x2 - (dx / L) * 26, y2 - (dy / L) * 26, { c: col, w: 3, j: 0.8 });
      c.text((x1 + x2) / 2 - (dy / L) * 20, (y1 + y2) / 2 + (dx / L) * 20 + 5, `TTL ${ttl}`, { anchor: 'middle', size: 15, c: col });
    };
    hop('A', 'B', 3); hop('A', 'C', 3);
    hop('B', 'D', 2); hop('C', 'E', 2);
    hop('D', 'F', 1); hop('E', 'F', 1);
    hop('F', 'G', 0); hop('F', 'H', 0);
    c.text(240, 190, 'B to C: already seen', { anchor: 'middle', size: 14, c: red, sans: true, pause: 0.2 });
    c.text(240, 210, '(LRU dedup drops it)', { anchor: 'middle', size: 14, c: red, sans: true });
    c.text(722, 238, 'TTL 0: stop', { anchor: 'middle', size: 16, c: yel });
    c.text(430, 362, 'each hop spends one TTL, each node forgets nothing it saw recently', { anchor: 'middle', size: 18, c: ink });
    return { svg: c.svg('Eight nodes passing one message; each hop lowers the time-to-live count and duplicates are dropped'), caption: 'Epidemic gossip: forward to a few neighbours, count down the TTL, drop what you have already seen.', label: 'gossip', w: 860, h: 380 };
  },
  'kg-time'() {
    const c = new Chalk(16, 860, 400);
    const ana: [number, number] = [150, 90], acme: [number, number] = [470, 55], beta: [number, number] = [700, 125];
    [[ana, 'Ana', 40], [acme, 'Acme', 44], [beta, 'Beta', 40]].forEach(([p, t, r]: any) => { c.ellipse(p[0], p[1], r + 14, 28, { c: teal, w: 2.6 }); c.text(p[0], p[1] + 7, t, { anchor: 'middle', size: 20 }); });
    c.arrow(ana[0] + 56, ana[1] - 12, acme[0] - 60, acme[1] + 4, { c: teal, w: 2.4 });
    c.text(300, 42, 'works at', { anchor: 'middle', size: 16, c: teal, italic: true });
    c.text(300, 62, '2019 to 2022', { anchor: 'middle', size: 15, c: mute, sans: true });
    c.arrow(ana[0] + 52, ana[1] + 16, beta[0] - 56, beta[1] + 8, { c: teal, w: 2.4 });
    c.text(440, 156, 'works at', { anchor: 'middle', size: 16, c: teal, italic: true });
    c.text(440, 176, '2022 to now', { anchor: 'middle', size: 15, c: mute, sans: true });
    // timeline
    const y0 = 290;
    c.arrow(60, y0, 810, y0, { c: ink, w: 2.2 });
    [2018, 2019, 2020, 2021, 2022, 2023, 2024].forEach((yr, i) => { const x = 100 + i * 110; c.line(x, y0 - 6, x, y0 + 6, { w: 1.8, c: ink, fast: true }); c.text(x, y0 + 28, String(yr), { anchor: 'middle', size: 15, c: mute, sans: true }); });
    c.line(210, 250, 430, 250, { c: teal, w: 7 });
    c.text(320, 238, 'Ana at Acme', { anchor: 'middle', size: 16, c: teal });
    c.line(430, 268, 760, 268, { c: teal, w: 7 });
    c.text(600, 256, 'Ana at Beta', { anchor: 'middle', size: 16, c: teal });
    c.wait(0.3);
    c.line(375, 200, 375, y0 + 8, { c: yel, w: 2.6 });
    c.text(375, 192, 'as of 2021', { anchor: 'middle', size: 18, c: yel });
    c.text(430, 380, 'every fact carries when it was true, so the graph can answer "who, then?"', { anchor: 'middle', size: 18, c: ink });
    return { svg: c.svg('A small knowledge graph whose edges have validity intervals, with a timeline and an as-of query line'), caption: 'A temporal graph stores when a fact was true, not only that it is.', label: 'kg-time', w: 860, h: 400 };
  },
  'rag-patterns'() {
    const c = new Chalk(17, 860, 460);
    const panel = (x: number, y: number, title: string, sub: string, col: string) => {
      c.group(); // each panel draws when it scrolls into view
      c.box(x, y, 390, 190, { c: mute, w: 2 });
      c.text(x + 16, y + 30, title, { size: 22, c: col });
      c.text(x + 16, y + 176, sub, { size: 15, c: mute, sans: true });
    };
    // 1 search
    panel(30, 20, 'search', 'a question, a pile of text: vector RAG', ink);
    c.dot(70, 110, 6, yel);
    for (let i = 0; i < 6; i++) c.box(190 + (i % 3) * 56, 66 + Math.floor(i / 3) * 52, 40, 38, { w: 1.8, c: i === 1 || i === 3 ? ink : mute, fast: true });
    c.arrow(84, 108, 180, 92, { c: yel, w: 2 });
    c.arrow(84, 112, 180, 142, { c: yel, w: 2 });
    // 2 relationships
    panel(440, 20, 'relationships', 'who is linked to what: Graph RAG', teal);
    const g: [number, number][] = [[520, 120], [610, 80], [700, 130], [630, 165]];
    [[0, 1], [1, 2], [2, 3], [0, 3], [1, 3]].forEach(([a, b]) => c.line(g[a][0], g[a][1], g[b][0], g[b][1], { c: teal, w: 2, fast: true }));
    g.forEach(([x, y]) => c.circle(x, y, 13, { c: teal, w: 2.2, fast: true }));
    // 3 workflow
    panel(30, 235, 'workflow', 'steps that depend on each other: agentic RAG', blue);
    [0, 1, 2].forEach((i) => { c.box(54 + i * 118, 295, 88, 44, { c: blue, w: 2.2, fast: true }); if (i < 2) c.arrow(146 + i * 118, 317, 168 + i * 118, 317, { c: blue, w: 2 }); });
    c.bow(272, 346, 98, 346, 24, { c: blue, w: 1.8 });
    // 4 assumptions
    panel(440, 235, 'assumptions', 'what the design takes for granted. look here.', yel);
    c.box(520, 290, 90, 60, { c: yel, w: 2.4 });
    c.box(610, 290, 90, 60, { c: yel, w: 2.4 });
    c.box(565, 345, 90, 60, { c: yel, w: 2.4 });
    c.poly([[600, 292], [590, 320], [606, 332], [596, 350]], { c: red, w: 2.4 });
    c.text(740, 350, '?', { size: 46, c: yel, anchor: 'middle' });
    c.group();
    c.text(430, 450, 'pick the pattern from the problem, then tune the model', { anchor: 'middle', size: 18, c: ink });
    return { svg: c.svg('Four small panels: search, relationships, workflow and assumptions, each paired with a kind of RAG'), caption: 'Four kinds of problem, four kinds of RAG. Most failures are a mismatch between the two.', label: 'rag-patterns', w: 860, h: 460 };
  },
  'naruto-curve'() {
    const c = new Chalk(18, 860, 400);
    c.arrow(70, 330, 70, 40, { w: 2.2 });
    c.arrow(70, 330, 820, 330, { w: 2.2 });
    c.text(48, 48, 'loss', { size: 18, c: mute, italic: true, anchor: 'end' });
    c.text(820, 358, 'attempts', { size: 18, c: mute, italic: true, anchor: 'end' });
    // noisy descent
    const pts: [number, number][] = [[100, 70], [150, 160], [190, 110], [250, 215], [300, 170], [360, 255], [415, 215], [480, 280], [540, 250], [610, 300], [680, 285], [740, 312]];
    c.smooth(pts, { c: org, w: 3.4 });
    [[190, 110], [300, 170], [415, 215], [540, 250], [680, 285]].forEach(([x, y]) => { c.line(x - 8, y - 22, x + 8, y - 6, { c: red, w: 2.2, fast: true }); c.line(x + 8, y - 22, x - 8, y - 6, { c: red, w: 2.2, fast: true }); });
    c.text(300, 130, 'failed. again.', { size: 18, c: red, italic: true, anchor: 'middle' });
    c.text(610, 232, 'failed. again.', { size: 18, c: red, italic: true, anchor: 'middle' });
    // a little runner at the start
    c.circle(112, 44, 10, { w: 2.2, c: ink });
    c.line(112, 54, 112, 76, { w: 2.2 }); c.line(112, 62, 98, 70, { w: 2.2, fast: true }); c.line(112, 62, 128, 58, { w: 2.2, fast: true });
    c.line(112, 76, 100, 92, { w: 2.2, fast: true }); c.line(112, 76, 126, 90, { w: 2.2, fast: true });
    c.text(130, 38, 'last in class', { size: 17, c: ink, italic: true });
    // the swirl at the end
    const sw: [number, number][] = [];
    for (let i = 0; i <= 22; i++) { const a = i * 0.55, r = 2 + i * 1.5; sw.push([770 + Math.cos(a) * r, 312 + Math.sin(a) * r]); }
    c.smooth(sw, { c: org, w: 2.6 });
    c.text(770, 270, 'Hokage', { size: 20, c: org, anchor: 'middle' });
    c.text(420, 380, 'growth is gradient descent: a noisy path, but always downhill on average', { size: 18, anchor: 'middle' });
    return { svg: c.svg('A noisy loss curve falling from last in class to Hokage, with failed attempts marked'), caption: 'Naruto, as gradient descent: thousands of failed steps, one direction.', label: 'naruto-curve', w: 860, h: 400 };
  },
  'aot-wall'() {
    const c = new Chalk(19, 860, 400);
    // the wall: courses of bricks
    const top = 190, bot = 340, left = 60, right = 800;
    c.poly([[left, top], [right, top], [right, bot], [left, bot]], { close: true, w: 2.8 });
    for (let r = 1; r < 5; r++) c.line(left, top + r * 30, right, top + r * 30, { w: 1.5, c: mute, fast: true });
    for (let r = 0; r < 5; r++) for (let k = 1; k < 12; k++) { const x = left + k * 62 + (r % 2 ? 31 : 0); if (x < right - 6) c.line(x, top + r * 30 + 2, x, top + r * 30 + 28, { w: 1.3, c: mute, fast: true }); }
    // small gate
    c.poly([[420, bot], [420, 285], [440, 268], [460, 285], [460, bot]], { c: org, w: 2.6 });
    // the horizon and sun beyond
    c.line(0, 130, left - 10, 130, { c: org, w: 2 }); c.line(right + 10, 130, 860, 130, { c: org, w: 2 });
    c.arc(700, 130, 40, Math.PI, Math.PI * 2, { c: org, w: 2.6 });
    for (let i = 0; i < 5; i++) { const a = Math.PI + 0.35 + i * 0.6; c.line(700 + Math.cos(a) * 50, 130 + Math.sin(a) * 50, 700 + Math.cos(a) * 68, 130 + Math.sin(a) * 68, { c: org, w: 2, fast: true }); }
    // a figure on the wall looking out
    c.circle(250, top - 54, 10, { w: 2.2 });
    c.line(250, top - 44, 250, top - 14, { w: 2.2 }); c.line(250, top - 34, 276, top - 40, { w: 2.2, fast: true });
    c.line(250, top - 14, 240, top, { w: 2.2, fast: true }); c.line(250, top - 14, 262, top, { w: 2.2, fast: true });
    // two birds
    [[560, 70], [610, 52]].forEach(([x, y]) => c.smooth([[x - 18, y + 4], [x - 8, y - 6], [x, y + 2], [x + 8, y - 6], [x + 18, y + 4]], { c: ink, w: 2.2 }));
    c.text(430, 60, 'freedom', { size: 52, c: ink, anchor: 'middle', pause: 0.2 });
    c.text(430, 378, 'room to choose the hard problem', { size: 20, c: org, anchor: 'middle' });
    return { svg: c.svg('A tall brick wall with a small gate, a figure standing on top looking out at the horizon and a rising sun, with the word freedom'), caption: 'Attack on Titan, in one picture: the wall, and the wish to see what is past it.', label: 'aot-wall', w: 860, h: 400 };
  },
  'lofi-ear-to-theory'() {
    const c = new Chalk(20, 860, 340);
    const lab = (x: number, t: string, s: string) => { c.text(x, 292, t, { anchor: 'middle', size: 20, c: org }); c.text(x, 316, s, { anchor: 'middle', size: 14, c: mute, sans: true }); };
    // 1 ear: a sound wave
    c.smooth(Array.from({ length: 14 }, (_, i) => [40 + i * 12, 130 + Math.sin(i * 0.9) * (30 - i)] as [number, number]), { c: org, w: 3 });
    c.circle(235, 130, 26, { w: 2.4 });
    c.arc(235, 130, 12, -2.4, 1, { w: 2, fast: true });
    lab(130, 'by ear', 'school: how is this made?');
    c.arrow(262, 130, 300, 130, { w: 2.2 });
    // 2 piano roll
    const gx = 310;
    c.box(gx, 80, 170, 100, { w: 2.2 });
    [[8, 20, 50], [60, 40, 40], [100, 20, 55], [120, 60, 45], [20, 60, 30]].forEach(([x, y, w]) => c.box(gx + x, 80 + y, w, 14, { c: yel, w: 2, fast: true }));
    lab(gx + 85, 'FL Studio', 'no theory, just trying notes');
    c.arrow(gx + 180, 130, gx + 218, 130, { w: 2.2 });
    // 3 MIDI keys
    const kx = 540;
    for (let i = 0; i < 6; i++) c.box(kx + i * 24, 90, 24, 80, { w: 2, fast: true, c: i === 1 || i === 3 ? org : ink });
    [0.7, 1.7, 3.7, 4.7].forEach((p) => c.box(kx + p * 24 + 3, 90, 14, 46, { w: 2, fast: true, c: mute }));
    lab(kx + 72, 'MIDI controller', 'hands on the keys');
    c.arrow(kx + 156, 130, kx + 190, 130, { w: 2.2 });
    // 4 staff + chord
    const sx = 740;
    for (let i = 0; i < 5; i++) c.line(sx - 40, 100 + i * 12, sx + 80, 100 + i * 12, { w: 1.6, c: mute, fast: true });
    [0, 1, 2, 3].forEach((i) => { c.ellipse(sx + 20, 148 - i * 12 - (i % 2 ? 6 : 0), 8, 6, { c: org, w: 2.4, fast: true }); });
    c.line(sx + 28, 140, sx + 28, 90, { c: org, w: 2, fast: true });
    lab(sx + 20, 'theory', 'one chord at a time');
    c.text(430, 40, 'from ear to theory', { size: 24, c: ink, italic: true, anchor: 'middle', pause: 0.1 });
    return { svg: c.svg('A path from a sound wave and an ear, to a piano roll, to a MIDI keyboard, to a chord on a staff'), caption: 'My lo-fi path: by ear first, theory second, one chord at a time.', label: 'lofi-ear-to-theory', w: 860, h: 340 };
  },
};

scenes['wall-gap'] = () => {
  const c = new Chalk(21, 860, 360);
  const L = 300, R = 560, T = 150, B = 300;
  c.poly([[L, T], [R, T], [R, B], [L, B]], { close: true, w: 2.8 });
  [['the tool everyone uses', 1], ['a design you may not question', 2], ['never asking "why this way?"', 3]].forEach(([t, k]: any) => {
    c.line(L, T + k * 37.5, R, T + k * 37.5, { w: 1.6, c: mute, fast: true });
    c.text((L + R) / 2, T + k * 37.5 - 12, t, { anchor: 'middle', size: 16, c: ink });
  });
  // ladder and a figure looking over
  c.line(236, B, 292, T - 40, { w: 2.2 }); c.line(262, B, 318, T - 40, { w: 2.2 });
  [0.2, 0.4, 0.6, 0.8].forEach((k) => c.line(236 + 26 * 0 + (292 - 236) * k, B + (T - 40 - B) * k, 262 + (318 - 262) * k, B + (T - 40 - B) * k, { w: 1.8, fast: true }));
  c.circle(318, T - 74, 11, { w: 2.2 });
  c.line(318, T - 63, 318, T - 40, { w: 2.2, fast: true });
  c.ellipse(430, 60, 92, 30, { c: yel, w: 2.6, pause: 0.2 });
  c.text(430, 66, 'why this way?', { anchor: 'middle', size: 20, c: yel });
  c.line(350, 82, 332, T - 86, { c: yel, w: 1.8, fast: true });
  // beyond the wall
  c.line(600, T + 40, 840, T + 40, { c: org, w: 2.4 });
  c.arc(740, T + 40, 40, Math.PI, Math.PI * 2, { c: org, w: 2.6 });
  c.text(430, 340, 'freedom: being able to look over it', { anchor: 'middle', size: 20, c: org });
  return { svg: c.svg('A wall made of three bricks labelled with habits an engineer is handed, and a figure on a ladder looking over it'), caption: 'A wall can be a tool, a design, a habit. Freedom is being able to look over it.', label: 'wall-gap', w: 860, h: 360 };
};
scenes['rabbit-hole'] = () => {
  const c = new Chalk(22, 860, 340);
  const tabs = ['one sentence', 'a link', 'a paper', 'midnight'];
  tabs.forEach((t, i) => {
    const x = 36 + i * 126, y = 40 + i * 46;
    c.box(x, y, 150, 44, { w: 2.2, c: i === 3 ? yel : ink });
    c.text(x + 75, y + 28, t, { anchor: 'middle', size: 18, c: i === 3 ? yel : ink });
    if (i < 3) c.arrow(x + 120, y + 48, x + 142, y + 82, { w: 2, c: mute });
  });
  [[110, 30], [80, 22], [52, 14], [26, 8]].forEach(([rx, ry], i) => c.ellipse(700, 150 + i * 28, rx, ry, { c: org, w: 2.4, fast: true }));
  c.arrow(520, 190, 640, 200, { c: org, w: 2.4 });
  c.text(700, 258, 'Lattice', { anchor: 'middle', size: 26, c: org, pause: 0.2 });
  c.text(430, 322, 'read until it clicks, not until the page ends', { anchor: 'middle', size: 19, c: ink });
  return { svg: c.svg('A chain of browser tabs from one sentence to a paper at midnight, falling into a spiral hole that ends at Lattice'), caption: 'One unclear sentence, three tabs later: a paper, and then a project.', label: 'rabbit-hole', w: 860, h: 340 };
};
scenes['freedom-wall'] = scenes['aot-wall'];
scenes['ear-to-theory'] = scenes['lofi-ear-to-theory'];

export const SKETCH_NAMES = Object.keys(scenes);
