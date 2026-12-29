/* Software section: Wolff's own optimiser scene, moved by a slider. It loads the viewer of the app itself, so there is one copy of everything. */
import { Viewer } from './wolff/src/viewer.js';
import { carving } from './wolff/src/demo.js';

export async function wolffLive(el, bar, calm) {
  const view = new Viewer(el); view.scene.background.set(0); view.scene.fog.color.set(0); // the panel is black
  const phone = matchMedia('(pointer:coarse)').matches; view.ctl.enableZoom = false; view.ctl.enablePan = false; view.still = calm;
  if (phone) view.r.domElement.style.touchAction = 'pan-y'; // the page still scrolls under a finger, sideways turns the part
  const at = await carving(view), ease = x => x * x * (3 - 2 * x); let want = calm ? 1 : 0, shown = -1, auto = calm ? -1 : 0, cost = 0, last = 0;
  const put = x => { shown = x; at(1.12 * x - 0.12); };
  put(want); view.show('live'); view.spin = !calm; bar.value = want * 1000;
  view.on.frame = dt => {
    if (auto >= 0) { auto += Math.min(dt, 0.05); want = ease(Math.min(1, Math.max(0, (auto - 0.9) / 6))); bar.value = want * 1000; if (want >= 1) auto = -1; }
    if (want === shown) return false; const c = performance.now(); if (want < 1 && want > 0 && c - last < 1.7 * cost) return false;
    put(want); last = performance.now(); cost += 0.2 * (last - c - cost); return true;
  };
  bar.addEventListener('input', () => { auto = -1; want = bar.value / 1000; }); bar.disabled = false;
  return { on(v) { view.r.setAnimationLoop(v ? t => view.tick(t) : null); view.clock = performance.now(); view.dirty = 6; } };
}
