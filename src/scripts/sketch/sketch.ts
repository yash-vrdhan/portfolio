import { armSketches, injectSketches, wireZoom } from './chalk';

/** Runs on first load and after every view-transition navigation. */
function init() {
  document.querySelectorAll<HTMLElement>('[data-sketch-host]').forEach((host) => {
    if (host.dataset.sketchDone) return;
    host.dataset.sketchDone = '1';
    // names already drawn elsewhere on the page (e.g. a hero) are not repeated by markers
    const skip = new Set<string>((host.dataset.sketchSkip ?? '').split(',').filter(Boolean));
    const used = injectSketches(host, skip);
    const auto = host.dataset.sketchAuto;
    if (auto && !used.has(auto) && !skip.has(auto)) {
      const tpl = document.querySelector<HTMLTemplateElement>(`template[data-sketch-name="${auto}"]`);
      const h2 = host.querySelector('h2');
      if (tpl && h2) h2.before(tpl.content.firstElementChild!.cloneNode(true));
    }
  });
  armSketches();
  wireZoom();
}
document.addEventListener('astro:page-load', init);
if (document.readyState !== 'loading') init();
