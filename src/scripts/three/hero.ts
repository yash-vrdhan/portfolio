import { emit, mountOnPages, prefersReducedMotion } from './common';

const BURST_COLORS = ['#58c4dd', '#5cd0b3', '#fc6255', '#ff9f43', '#e8e3d6', '#f7d96f'];

export function initHero() {
  mountOnPages(() => {
    const root = document.querySelector<HTMLElement>('[data-hero]');
    if (!root) return null;
    const svg = root.querySelector<SVGSVGElement>('.hello-svg');
    const text = root.querySelector<SVGTextElement>('.hello-text');
    const dot = root.querySelector<SVGCircleElement>('.hello-dot');
    const burstBox = root.querySelector<HTMLElement>('.burst');
    const label = root.querySelector<HTMLElement>('.yhat');
    if (!svg || !text || !dot || !burstBox || !label) return null;
    const reduced = prefersReducedMotion();
    let dead = false;
    const timers: number[] = [];

    const place = () => {
      if (dead) return;
      // getBBox() on SVG text is unreliable in Safari (it can report a tiny box before or after the web font
      // loads), and a tiny box here used to shrink the viewBox so far that the SVG grew taller than the screen,
      // pushing the hero text out of view and blowing the dot up. Use the advance width instead, and only
      // accept a sane value; otherwise keep the static layout from the markup.
      let w = 0;
      try {
        // end of the last glyph, which includes the dx gaps between words
        const n = text.getNumberOfChars();
        w = n ? text.getEndPositionOfChar(n - 1).x : 0;
        if (!(w > 300 && w < 1400)) w = text.getComputedTextLength() + 0.6 * 124;
      } catch { w = 0; }
      if (!(w > 300 && w < 1400)) return;
      const r = 11;
      const cx = w + r + 6;
      const cy = 118 - r - 1;
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', String(r));
      const vbW = Math.min(1400, Math.max(600, cx + r + 24));
      svg.setAttribute('viewBox', `-6 0 ${vbW + 6} 150`);
      // the label hangs under the dot
      const box = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const k = box.width / vb.width;
      if (!(k > 0) || !Number.isFinite(k)) return;
      const host = root.querySelector<HTMLElement>('.hello-wrap')!.getBoundingClientRect();
      label.style.left = `${box.left - host.left + (cx - vb.x) * k}px`;
      label.style.top = `${box.top - host.top + (cy - vb.y) * k + 22}px`;
    };
    const fontsReady = (document.fonts?.load('120px KaTeX_Main') ?? Promise.resolve()).catch(() => {});
    place();
    fontsReady.then(place);
    // If the letters never filled in (Safari ignores CSS animations on <tspan>), just show them.
    timers.push(window.setTimeout(() => {
      const last = text.querySelector<SVGTSpanElement>('.l:last-of-type') ?? text.querySelector<SVGTSpanElement>('.l');
      const fill = last ? getComputedStyle(last).fill : '';
      if (!fill || fill === 'transparent' || fill === 'none' || /rgba\(.*,\s*0\)$/.test(fill)) document.documentElement.classList.add('no-tspan-anim');
    }, reduced ? 0 : 2600));
    window.addEventListener('resize', place);

    const burst = () => {
      if (dead) return;
      const r = dot.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const host = burstBox.getBoundingClientRect();
      emit('hero:burst', { x: cx / window.innerWidth, y: cy / window.innerHeight });
      if (reduced) return;
      for (let i = 0; i < 34; i++) {
        const p = document.createElement('i');
        const size = 3 + Math.random() * 5;
        p.style.cssText = `left:${cx - host.left}px;top:${cy - host.top}px;width:${size}px;height:${size}px;background:${BURST_COLORS[i % BURST_COLORS.length]}`;
        burstBox.appendChild(p);
        const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 320;
        const anim = p.animate(
          [
            { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
            { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d * 0.7}px)) scale(.4)`, opacity: 0 },
          ],
          { duration: 900 + Math.random() * 900, easing: 'cubic-bezier(.12,.8,.3,1)', fill: 'forwards' },
        );
        anim.onfinish = () => p.remove();
      }
      dot.classList.add('boom');
    };

    if (reduced) {
      burst();
    } else {
      timers.push(window.setTimeout(burst, 2700));
    }

    return () => {
      dead = true;
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', place);
    };
  });
}
