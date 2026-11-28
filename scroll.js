import { setupTracks, setupRoads } from './tracks.js';
// Scroll story. One number (scroll progress p) drives everything: the anime.js timeline is
// seeked to p, and the card/progress bar are derived from the same p, so they can't drift apart.
import { createTimeline, animate, svg, stagger } from 'https://cdn.jsdelivr.net/npm/animejs@4.5.0/+esm';

const NS = 'http://www.w3.org/2000/svg';
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent && parent.appendChild(e);
  return e;
};
const lerp = (a, b, t) => a + (b - a) * t;
const norm = (s) => s.toUpperCase().replace(/\s+/g, ' ').trim();

const data = await (await fetch('data.json')).json();
const ties = setupTracks(data, $('#tracks'));
const roads = setupRoads(data, $('#tracks'));

// ---- chapters ----
const TEXT = {
  ALL: ['The network', 'Six MRT lines as drawn on the LTA system map. Scroll on to see them on their actual alignments.'],
  NSL: ['North-South Line', 'Jurong East to Marina South Pier, by way of Woodlands. Drawn as a U; on the ground it sweeps around the Central Catchment.'],
  EWL: ['East-West Line', 'Pasir Ris to Tuas Link, with a branch from Tanah Merah to Changi Airport.'],
  NEL: ['North East Line', 'HarbourFront to Punggol Coast, heading north-east from the city.'],
  CCL: ['Circle Line', 'Drawn as a circle around the city. Here is the shape of the actual route.'],
  DTL: ['Downtown Line', 'Bukit Panjang to Expo, with a loop through the city centre.'],
  TEL: ['Thomson-East Coast Line', 'Woodlands North to Bayshore, through Thomson, the city and along the east coast.'],
  END: ['All together', 'Every line on its actual alignment. Scroll up to play it back.'],
};
const views = [{ id: 'ALL', color: '#1d1d1f' }, ...data.lines, { id: 'END', color: '#1d1d1f' }];
const N = views.length;

// ---- scene ----
const gL = $('#lines'), gS = $('#stations'), gT = $('#labels');
const items = [], lineEls = {}, seen = new Set();
for (const L of data.lines) {
  lineEls[L.id] = { paths: [], dots: [] };
  for (const b of L.branches) {
    const p = el('path', { stroke: L.color }, gL);
    items.push({ kind: 'path', el: p, a: b.sch, b: b.real });
    lineEls[L.id].paths.push(p);
    b.stations.forEach((s, i) => {
      const key = L.id + s; if (seen.has(key)) return; seen.add(key);
      const inter = data.interchanges.includes(norm(s));
      const dot = el('circle', { stroke: inter ? '#222' : L.color }, gS);
      const label = el('text', {}, gT); label.textContent = s;
      const it = { kind: 'dot', el: dot, label, inter, a: b.sst[i], b: b.gst[i] };
      items.push(it); lineEls[L.id].dots.push(it);
    });
  }
}

function bbox(ids) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const L of data.lines) if (ids.includes(L.id)) for (const b of L.branches) for (const p of [...b.sch, ...b.real]) {
    x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
  }
  // fit into the area below the card
  const W = innerWidth, H = innerHeight, cardH = $('#card').offsetHeight + 28;
  const availH = H - cardH - 70, ar = W / availH;
  let w = (x1 - x0) * 1.1, h = (y1 - y0) * 1.1;
  if (w / h > ar) h = w / ar; else w = h * ar;
  const scale = h / availH;                       // svg units per pixel
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - (cardH - 70) / 2 * scale; // shift content below card
  const fw = W * scale, fh = H * scale;
  return { x: cx - fw / 2, y: cy - fh / 2, w: fw, h: fh };
}
const allIds = data.lines.map((L) => L.id);

const S = { t: 0, x: 0, y: 0, w: 1000, h: 1000 };
// Strokes use vector-effect:non-scaling-stroke (set in CSS), so zooming never touches them.
// Everything else is only rewritten when the value it depends on actually changed.
let last = { t: -1, k: -1, vb: '', op: '' }, forceGeom = true;
function render() {
  const vb = `${S.x.toFixed(1)} ${S.y.toFixed(1)} ${S.w.toFixed(1)} ${S.h.toFixed(1)}`;
  if (vb !== last.vb) { $('#map').setAttribute('viewBox', vb); last.vb = vb; }
  const k = +(S.w / innerWidth).toFixed(3);      // svg units per css px
  const t = +S.t.toFixed(4);
  const tracks = $('#tracks');
  tracks.style.display = ties.style.display = t < 0.01 ? 'none' : '';
  tracks.style.opacity = ties.style.opacity = 0.9 * t;
  roads.style.display = tracks.style.display; roads.style.opacity = t;
  $('#legend').style.opacity = t;

  const zoomed = S.w < 700;
  const op = Object.keys(lineEls).map((id) => S['o' + id].toFixed(2)).join() + zoomed;
  if (op !== last.op) {
    for (const id in lineEls) {
      const o = S['o' + id];
      for (const p of lineEls[id].paths) p.style.opacity = 0.1 + 0.9 * o;
      for (const d of lineEls[id].dots) {
        d.el.style.opacity = 0.1 + 0.9 * o;
        const lo = zoomed ? Math.max(0, o * 2 - 1) : 0;
        d.label.style.opacity = lo;
        const on = lo > 0.01;
        d.label.style.display = on ? '' : 'none';
        if (on && !d.labelOn) forceGeom = true;
        d.labelOn = on;
      }
    }
    last.op = op;
  }
  const geom = t !== last.t || forceGeom, scale = k !== last.k;
  if (scale) { gT.style.fontSize = 11 * k + 'px'; gT.style.strokeWidth = 3 * k + 'px';
    const rl = $('#roadlabels'); if (rl) { rl.style.fontSize = 9 * k + 'px'; rl.style.strokeWidth = 3 * k + 'px'; } }
  if (geom || scale) {
    for (const it of items) {
      if (it.kind === 'path') {
        if (!geom) continue;
        let d = '';
        for (let i = 0; i < it.a.length; i++)
          d += (i ? 'L' : 'M') + lerp(it.a[i][0], it.b[i][0], t).toFixed(1) + ' ' + lerp(it.a[i][1], it.b[i][1], t).toFixed(1);
        it.el.setAttribute('d', d);
      } else {
        const x = lerp(it.a[0], it.b[0], t), y = lerp(it.a[1], it.b[1], t), r = (it.inter ? 3.4 : 2.1) * k;
        it.el.setAttribute('cx', x.toFixed(1)); it.el.setAttribute('cy', y.toFixed(1)); it.el.setAttribute('r', r.toFixed(2));
        if (it.labelOn) { it.label.setAttribute('x', (x + r + 3 * k).toFixed(1)); it.label.setAttribute('y', (y + 3.5 * k).toFixed(1)); }
      }
    }
  }
  last.t = t; last.k = k; forceGeom = false;
}

// Chapter layout (fractions of one chapter):
//  0.00–0.18 hold on the diagram  |  0.18–0.48 morph to track  |  0.48–0.70 hold on the track
//  0.70–1.00 morph back to the diagram while flying to the next line
const U = 1000, A = 0.18, B = 0.48, C = 0.70;
const SNAPS = [0.08, 0.59];  // resting points: diagram, track
let tl;
function build() {
  updateCard(true);
  const vbs = views.map((v) => bbox(v.id === 'ALL' || v.id === 'END' ? allIds : [v.id]));
  Object.assign(S, { t: 0, ...vbs[0] });
  for (const L of data.lines) S['o' + L.id] = 1;
  tl && tl.revert();
  tl = createTimeline({ autoplay: false, defaults: { ease: 'inOutSine' }, onUpdate: render });
  views.forEach((v, i) => {
    const t0 = i * U;
    tl.add(S, { t: 1, duration: (B - A) * U }, t0 + A * U);
    if (i < N - 1) {
      const nv = views[i + 1], focus = {};
      for (const L of data.lines) focus['o' + L.id] = nv.id === 'ALL' || nv.id === 'END' || nv.id === L.id ? 1 : 0;
      tl.add(S, { t: 0, duration: (1 - C) * U * 0.85 }, t0 + C * U);
      tl.add(S, { ...vbs[i + 1], ...focus, duration: (1 - C) * U }, t0 + C * U);
    }
  });
  tl.add(S, { t: 1, duration: 1 }, N * U - 1); // pad timeline to exactly N chapters
  // scroll length: 2.4 screens per chapter + one screen for the sticky stage
  $('#scroller').style.height = `calc(${N * 240}svh + 100svh)`;
  // snap anchors at each chapter's resting points
  const snaps = $('#snaps'); snaps.innerHTML = '';
  requestAnimationFrame(() => {
    const range = $('#scroller').offsetHeight - innerHeight;
    for (let i = 0; i < N; i++) for (const f of SNAPS) {
      const a = document.createElement('i'); a.style.top = ((i + f) / N) * range + 'px'; snaps.appendChild(a);
    }
    target = cur = progress(); tl.seek(cur * N * U); render(); updateCard(true);
  });
}

// ---- card, driven by the same progress ----
let shown = -1;
function updateCard(force) {
  const i = Math.min(N - 1, Math.floor(cur * N));
  const local = cur * N - i;
  $('#phase').textContent = local < (A + B) / 2 || local > (C + 1) / 2 ? 'System map' : 'Actual alignment';
  $('#progress i').style.width = cur * 100 + '%';
  if (i === shown && !force) return;
  shown = i;
  const card = $('#card');
  const swap = () => {            // always paint the chapter that is current *now*
    const j = shown, v = views[j], [h, p] = TEXT[v.id];
    card.style.setProperty('--c', v.color);
    card.querySelector('h3').textContent = h; card.querySelector('p').textContent = p;
    $('#count').textContent = `${j + 1} / ${N}`;
  };
  swap();                          // text changes immediately, so it can never lag the map
  if (force) return;
  cardAnim && cardAnim.pause();
  cardAnim = animate(card, { opacity: [0.2, 1], translateY: [6, 0], duration: 260, ease: 'outQuad' });
}
let cardAnim;

// ---- scroll → progress, smoothed ----
function progress() {
  const sc = $('#scroller'), r = sc.getBoundingClientRect();
  const range = sc.offsetHeight - innerHeight;
  return Math.min(1, Math.max(0, -r.top / range));
}
let target = 0, cur = 0;
addEventListener('scroll', () => { target = progress(); }, { passive: true });
let prevT = performance.now();
(function tick(now) {
  now = now || performance.now();
  const dt = Math.min(0.1, (now - prevT) / 1000); prevT = now;
  const d = target - cur;
  if (Math.abs(d) > 1e-5) {
    if (Math.abs(d) * N > 0.6) cur = target - Math.sign(d) * 0.6 / N;  // big jumps: catch up immediately
    cur += (target - cur) * Math.min(1, dt * 14);
    if (Math.abs(target - cur) < 1e-4) cur = target;
    tl.seek(cur * N * U);
    updateCard();
  }
  requestAnimationFrame(tick);
})();

build();
addEventListener('resize', () => { clearTimeout(build.t); build.t = setTimeout(build, 250); });

// intro: draw the lines on as the map first comes into view
const io = new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) return; io.disconnect();
  animate(svg.createDrawable('#lines path'), { draw: ['0 0', '0 1'], duration: 1500, delay: stagger(90), ease: 'inOutQuad' });
}, { threshold: 0.3 });
io.observe($('.stage'));
