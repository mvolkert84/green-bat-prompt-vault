// Geometry in the 864 × 704 artwork coordinate system. The platter and sleeve
// stay separate so each track can use its own art without baking it into a scene.
const themes = ['vertigo','loose-change','pillars','4th-movement','state-of-tension',
  'enter-the-end','after-dark','ever-after','oblivion','alan-walker-band'];
export function arrange(groups) {
  const rank = g => themes.includes(g.id) ? themes.indexOf(g.id) : themes.length;
  return [...groups].sort((a,b) => rank(a) - rank(b));
}
export function distance(index,selected,n) {
  const diff = index - selected;
  return diff > n/2 ? diff-n : diff < -n/2 ? diff+n : diff;
}
export function scenery(id) {
  const root = document.getElementById('backdrop');
  const scene = themes.includes(id) ? id : 'vault';
  if (root.dataset.scene === scene) return;
  root.dataset.scene = scene;
  const layer = new Image();
  layer.alt = '';
  layer.onload = () => {
    if (root.dataset.scene !== scene) return;
    const old = root.lastElementChild;
    root.append(layer);
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('visible')));
    if (old) setTimeout(() => old.remove(),550);
  };
  layer.src = new URL('./' + scene + '.webp', import.meta.url).href;
}

export function swipe(el,move,drag=()=>{}) {
  let pointer, start, time, delta, block = false;
  el.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    start = e.clientX;
    time = performance.now();
    delta = 0;
    block = false;
  });
  el.addEventListener('pointermove',e=>{
    if (pointer !== e.pointerId) return;
    delta = e.clientX - start;
    if (Math.abs(delta)>6) {
      block = true;
      el.setPointerCapture(pointer);
      drag(Math.max(-1,Math.min(1,delta/(el.clientWidth*.52))));
    }
  });
  const finish = e => {
    if (pointer !== e.pointerId) return;
    pointer = null;
    if (!block) return;
    const snap = Math.abs(delta)>40 || (Math.abs(delta)>15 && performance.now()-time<220);
    if (e.type==='pointerup' && snap) move(delta<0 ? 1 : -1);
    else drag(0);
  };
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel',finish);
  el.addEventListener('click',e=>{
    if (block && e.detail) { e.preventDefault(); e.stopPropagation(); block=false; }
  },true);
  el.addEventListener('keydown',e=>{
    if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault();
      move(e.key==='ArrowLeft' ? -1 : 1);
    }
  });
}

export function deck(art) {
  return `<div class="gb-stage" aria-hidden="true">
    <div class="gb-jacket"><img src="${art}" alt=""></div>
    <img class="gb-base" src="./assets/twilight/plinth.webp" alt="">
    <div class="gb-flight"><div class="gb-plane">
      <div class="gb-groove"><img src="${art}" alt=""></div>
    </div></div>
    <div class="gb-pin"></div>
    <img class="gb-arm" src="./assets/twilight/arm.webp" alt="">
    <img class="gb-pivot" src="./assets/twilight/pivot.webp" alt="">
  </div>`;
}
