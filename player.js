import { setupTracks, setupRoads } from './tracks.js';
import { animate, createTimeline, svg, stagger, utils } from 'https://cdn.jsdelivr.net/npm/animejs@4.5.0/+esm';

const NS = 'http://www.w3.org/2000/svg';
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent && parent.appendChild(e);
  return e;
};
const lerp = (a, b, t) => a + (b - a) * t;
const pathD = (A, B, t) => {
  let d = '';
  for (let i = 0; i < A.length; i++)
    d += (i ? 'L' : 'M') + lerp(A[i][0], B[i][0], t).toFixed(1) + ' ' + lerp(A[i][1], B[i][1], t).toFixed(1);
  return d;
};
const polyLen = (P) => P.reduce((s, p, i) => i ? s + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0, 0);
const norm = (s) => s.toUpperCase().replace(/\s+/g, ' ').trim();

const data = await (await fetch('data.json')).json();
const svgEl = $('#map');
const ties = setupTracks(data, $('#tracks'));
const roads = setupRoads(data, $('#tracks'));

// ---- tabs ----
const views = [{ id: 'ALL', name: 'All lines', color: '#1d1d1f' }, ...data.lines];
const tabs = $('#tabs');
for (const v of views) {
  const b = document.createElement('button');
  b.innerHTML = `<i style="background:${v.color}"></i>${v.id === 'ALL' ? 'All' : v.id.slice(0, 2)}`;
  b.onclick = () => show(v.id);
  b.dataset.id = v.id;
  tabs.appendChild(b);
}

let state = { t: 0 }, items = [], loop, intro;

function bbox(lines) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const L of lines) for (const b of L.branches) for (const p of [...b.sch, ...b.real]) {
    x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.06;
  const extra = lines.length === 1 ? (x1 - x0) * 0.22 : 0; // room for labels
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad + extra, y1 - y0 + 2 * pad];
}

function render(t) {
  for (const it of items) {
    if (it.path) it.path.setAttribute('d', pathD(it.a, it.b, t));
    else {
      const x = lerp(it.a[0], it.b[0], t), y = lerp(it.a[1], it.b[1], t);
      it.dot.setAttribute('cx', x); it.dot.setAttribute('cy', y);
      if (it.label) { it.label.setAttribute('x', x + it.r + 3); it.label.setAttribute('y', y + 3); }
    }
  }
  $('#tracks').style.opacity = ties.style.opacity = 0.9 * t;
  roads.style.opacity = t;
  $('#phase .a').style.opacity = 1 - t;
  $('#phase .b').style.opacity = t;
  $('#scrub').value = Math.round(t * 1000);
}

function show(id) {
  loop && loop.pause(); intro && intro.pause();
  [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.id === id));
  const lines = id === 'ALL' ? data.lines : data.lines.filter((L) => L.id === id);
  const vb = bbox(lines);
  svgEl.setAttribute('viewBox', vb.join(' '));
  const k = vb[2] / 1000; // scale strokes to zoom
  $('#tracks').style.strokeWidth = 0.8 * k;
  const rl = $('#roadlabels'); if (rl) { rl.style.fontSize = 8 * k + 'px'; rl.style.strokeWidth = 2.5 * k + 'px'; }
  roads.querySelectorAll('path').forEach((e) => e.style.strokeWidth = (e.classList.contains('major') ? 1.6 : 0.7) * k);
  ties.style.strokeWidth = 4 * k; ties.style.strokeDasharray = `${0.7 * k} ${6 * k}`;
  const gL = $('#lines'), gS = $('#stations'), gT = $('#labels');
  gL.innerHTML = gS.innerHTML = gT.innerHTML = '';
  gT.style.fontSize = 9 * k + 'px';
  items = [];
  const single = id !== 'ALL', seen = new Set();
  let schLen = 0, realLen = 0, nst = 0;
  for (const L of lines) for (const b of L.branches) {
    const p = el('path', { stroke: L.color, 'stroke-width': (single ? 5 : 3.2) * k }, gL);
    items.push({ path: p, a: b.sch, b: b.real });
    schLen += polyLen(b.sch); realLen += polyLen(b.real);
    b.stations.forEach((s, i) => {
      const key = L.id + s; if (seen.has(key)) return; seen.add(key); nst++;
      const inter = data.interchanges.includes(norm(s));
      const r = (inter ? (single ? 4.2 : 3) : (single ? 2.6 : 1.7)) * k;
      const dot = el('circle', { r, stroke: inter ? '#222' : L.color, 'stroke-width': (single ? 1.8 : 1.2) * k }, gS);
      const label = single ? el('text', {}, gT) : null;
      if (label) label.textContent = s;
      items.push({ dot, label, r, a: b.sst[i], b: b.gst[i] });
    });
  }
  render(state.t = 0);
  $('#stat').textContent = single
    ? `${lines[0].name}: ${nst} stations. Same stations, same order, very different shape.`
    : `${data.lines.length} lines, drawn the way LTA draws them, then pulled onto the actual track.`;

  // ---- intro: draw lines on, pop stations ----
  const drawables = svg.createDrawable('#lines path');
  intro = createTimeline({ onComplete: startLoop })
    .add(drawables, { draw: ['0 0', '0 1'], duration: 1400, ease: 'inOutQuad', delay: stagger(120) })
    .add('#stations circle', { scale: [0, 1], duration: 400, ease: 'outBack(3)', delay: stagger(8) }, '-=500')
    .add('#labels text', { opacity: [0, 1], duration: 300, delay: stagger(6) }, '-=400');
  utils.set('#stations circle', { transformOrigin: 'center', transformBox: 'fill-box' });
}

function startLoop() {
  loop = createTimeline({ loop: true, onUpdate: () => render(state.t) })
    .add(state, { t: [0, 1], duration: 3200, ease: 'inOutCubic' }, 1500)
    .add(state, { t: [1, 0], duration: 3200, ease: 'inOutCubic' }, '+=2500');
  setPlay(true);
}

// ---- controls ----
const setPlay = (on) => { $('#play').textContent = on ? '❚❚' : '▶'; };
$('#play').onclick = () => {
  if (!loop) return;
  if (loop.paused) { loop.play(); setPlay(true); } else { loop.pause(); setPlay(false); }
};
$('#scrub').oninput = (e) => { loop && loop.pause(); setPlay(false); render(state.t = e.target.value / 1000); };
$('#flip').onclick = () => {
  loop && loop.pause(); setPlay(false);
  animate(state, { t: state.t > 0.5 ? 0 : 1, duration: 1800, ease: 'inOutCubic', onUpdate: () => render(state.t) });
};

show(location.hash.slice(1).toUpperCase() || 'ALL');
window.addEventListener('hashchange', () => show(location.hash.slice(1).toUpperCase() || 'ALL'));
