// Background rail network: drop short depot/siding fragments, and draw it in the
// cartographic railway style (thin line + cross-ties) so it doesn't read as roads.
export function setupTracks(data, svgTracks, minLen = 6) {
  const keep = [];
  for (const sub of data.tracks.split('M').slice(1)) {
    const pts = sub.split('L').map((p) => p.trim().split(/\s+/).map(Number));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (len >= minLen) keep.push('M' + sub);
  }
  const d = keep.join('');
  svgTracks.setAttribute('d', d);
  const ties = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  ties.id = 'ties'; ties.setAttribute('d', d);
  svgTracks.after(ties);
  return ties;
}

// Major roads (OpenStreetMap) as faint orientation context, with expressway labels.
export function setupRoads(data, svgTracks) {
  const NS = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(NS, 'g'); g.id = 'roads';
  if (!data.roads) return g;
  for (const [cls, key] of [['minor', 'minor'], ['major', 'major']]) {
    const p = document.createElementNS(NS, 'path'); p.setAttribute('class', cls); p.setAttribute('d', data.roads[key]); g.appendChild(p);
  }
  const lg = document.createElementNS(NS, 'g'); lg.id = 'roadlabels';
  for (const [name, [x, y]] of data.roads.labels) {
    const t = document.createElementNS(NS, 'text'); t.setAttribute('x', x); t.setAttribute('y', y); t.textContent = name; lg.appendChild(t);
  }
  g.appendChild(lg);
  svgTracks.before(g);
  return g;
}
